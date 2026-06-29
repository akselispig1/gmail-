/**
 * Background worker — runs on a schedule and saves AI drafts to Gmail
 * even when the web app is closed.
 *
 * Start it alongside the Next.js server:
 *   npm run worker
 *
 * It runs every 30 minutes by default. Change WORKER_INTERVAL_MINUTES in
 * .env.local to adjust.
 */

import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import cron from "node-cron";
import { google } from "googleapis";
import { loadTokens, saveTokens } from "../src/lib/tokenStore";
import { fetchTodaysThreads } from "../src/lib/gmail";
import { analyzeEmailsStream } from "../src/lib/claude";
import type { AnalyzedEmail } from "../src/lib/claude";

const USER_CONTEXT = `
The user's name is Oliver. They are a professional who values concise, direct communication.
They prefer friendly but efficient replies. When responding to business emails, keep replies brief
and to the point. For personal emails, a warmer tone is fine.
`.trim();

const INTERVAL = parseInt(process.env.WORKER_INTERVAL_MINUTES ?? "30", 10);

function makeOAuth2() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
}

async function getFreshAccessToken(): Promise<string | null> {
  const stored = loadTokens();
  if (!stored) {
    console.log("[worker] No stored tokens — sign in to the app first.");
    return null;
  }

  const nowSecs = Math.floor(Date.now() / 1000);
  if (stored.expiresAt && stored.expiresAt - nowSecs > 300) {
    return stored.accessToken;
  }

  const oauth2 = makeOAuth2();
  oauth2.setCredentials({ refresh_token: stored.refreshToken });

  try {
    const { credentials } = await oauth2.refreshAccessToken();
    const newToken = {
      accessToken: credentials.access_token!,
      refreshToken: credentials.refresh_token ?? stored.refreshToken,
      expiresAt: Math.floor((credentials.expiry_date ?? 0) / 1000),
    };
    saveTokens(newToken);
    console.log("[worker] Access token refreshed.");
    return newToken.accessToken;
  } catch (err) {
    console.error("[worker] Token refresh failed:", err);
    return null;
  }
}

async function createDraft(
  accessToken: string,
  to: string,
  subject: string,
  body: string,
  threadId?: string
) {
  const oauth2 = makeOAuth2();
  oauth2.setCredentials({ access_token: accessToken });
  const gmail = google.gmail({ version: "v1", auth: oauth2 });

  const replySubject = subject.startsWith("Re:") ? subject : `Re: ${subject}`;
  const message = [
    `To: ${to}`,
    `Subject: ${replySubject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
  ].join("\r\n");

  await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: {
        raw: Buffer.from(message).toString("base64url"),
        ...(threadId ? { threadId } : {}),
      },
    },
  });
}

async function runJob() {
  console.log(`[worker] ${new Date().toISOString()} — running inbox job`);

  const accessToken = await getFreshAccessToken();
  if (!accessToken) return;

  let threads;
  try {
    threads = await fetchTodaysThreads(accessToken);
    console.log(`[worker] Fetched ${threads.length} threads`);
  } catch (err) {
    console.error("[worker] Failed to fetch threads:", err);
    return;
  }

  if (threads.length === 0) {
    console.log("[worker] No emails today, nothing to do.");
    return;
  }

  const analyzed: AnalyzedEmail[] = [];

  await analyzeEmailsStream(threads, USER_CONTEXT, (event) => {
    if (event.type === "email") {
      analyzed.push(event.payload);
      if (event.payload.needsReply) {
        console.log(`[worker]  → needs reply: "${event.payload.subject}"`);
      }
    }
  });

  const toSave = analyzed.filter((e) => e.needsReply && e.draftReply);
  console.log(`[worker] Saving ${toSave.length} draft(s) to Gmail…`);

  const results = await Promise.allSettled(
    toSave.map((e) => createDraft(accessToken, e.fromEmail, e.subject, e.draftReply!, e.id))
  );

  const saved = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.length - saved;
  console.log(`[worker] Done — ${saved} saved, ${failed} failed`);
}

// Run immediately on start, then on schedule
runJob();

const schedule = `*/${INTERVAL} * * * *`;
console.log(`[worker] Scheduled to run every ${INTERVAL} minutes (${schedule})`);
cron.schedule(schedule, runJob);

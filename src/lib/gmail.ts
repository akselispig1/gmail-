import { google } from "googleapis";

export function getGmailClient(accessToken: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  return google.gmail({ version: "v1", auth });
}

export interface EmailThread {
  id: string;
  subject: string;
  from: string;
  fromEmail: string;
  snippet: string;
  body: string;
  date: Date;
  isUnread: boolean;
}

function decodeBase64(str: string): string {
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");
}

function extractBody(payload: any): string {
  if (!payload) return "";

  if (payload.body?.data) {
    return decodeBase64(payload.body.data);
  }

  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === "text/plain" && part.body?.data) {
        return decodeBase64(part.body.data);
      }
    }
    for (const part of payload.parts) {
      if (part.mimeType === "text/html" && part.body?.data) {
        const html = decodeBase64(part.body.data);
        return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      }
      if (part.parts) {
        const nested = extractBody(part);
        if (nested) return nested;
      }
    }
  }

  return "";
}

function getHeader(headers: any[], name: string): string {
  return headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export async function fetchTodaysThreads(accessToken: string): Promise<EmailThread[]> {
  const gmail = getGmailClient(accessToken);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const after = Math.floor(today.getTime() / 1000);

  const listRes = await gmail.users.threads.list({
    userId: "me",
    q: `after:${after}`,
    maxResults: 50,
  });

  const threadItems = listRes.data.threads ?? [];
  if (threadItems.length === 0) return [];

  const threads: EmailThread[] = [];

  await Promise.all(
    threadItems.map(async (t) => {
      try {
        const threadRes = await gmail.users.threads.get({
          userId: "me",
          id: t.id!,
          format: "full",
        });

        const messages = threadRes.data.messages ?? [];
        const lastMsg = messages[messages.length - 1];
        if (!lastMsg?.payload) return;

        const headers = lastMsg.payload.headers ?? [];
        const subject = getHeader(headers, "Subject") || "(no subject)";
        const fromRaw = getHeader(headers, "From");
        const dateStr = getHeader(headers, "Date");

        const fromMatch = fromRaw.match(/^(.*?)\s*<(.+?)>$/) ?? [];
        const fromName = fromMatch[1]?.trim() || fromRaw;
        const fromEmail = fromMatch[2] || fromRaw;

        const body = extractBody(lastMsg.payload);
        const isUnread = (lastMsg.labelIds ?? []).includes("UNREAD");

        threads.push({
          id: t.id!,
          subject,
          from: fromName || fromEmail,
          fromEmail,
          snippet: lastMsg.snippet ?? "",
          body: body.slice(0, 3000),
          date: dateStr ? new Date(dateStr) : new Date(),
          isUnread,
        });
      } catch {
        // skip threads that fail to load
      }
    })
  );

  return threads.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export async function createDraft(
  accessToken: string,
  to: string,
  subject: string,
  body: string,
  threadId?: string
) {
  const gmail = getGmailClient(accessToken);

  const replySubject = subject.startsWith("Re:") ? subject : `Re: ${subject}`;
  const message = [
    `To: ${to}`,
    `Subject: ${replySubject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
  ].join("\r\n");

  const encoded = Buffer.from(message).toString("base64url");

  await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: {
        raw: encoded,
        ...(threadId ? { threadId } : {}),
      },
    },
  });
}

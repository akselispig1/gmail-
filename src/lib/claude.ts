import Anthropic from "@anthropic-ai/sdk";
import type { EmailThread } from "./gmail";

const client = new Anthropic();

export interface AnalyzedEmail extends EmailThread {
  needsReply: boolean;
  priority: "high" | "medium" | "low";
  draftReply?: string;
  verificationCode?: string;
  summaryNote: string;
}

export type StreamEvent =
  | { type: "email"; payload: AnalyzedEmail }
  | { type: "summary"; payload: { text: string } }
  | { type: "status"; payload: { message: string } };

const CODE_PATTERNS = [
  /\b(\d{4,8})\b(?=.*(?:code|otp|pin|verify|verification|security|one.?time|confirm|auth))/i,
  /(?:code|otp|pin|is)[:\s]+([A-Z0-9]{4,8})\b/i,
  /\b([A-Z0-9]{6,8})\b(?=.*(?:expire|valid|minutes|min))/i,
];

export function extractVerificationCode(subject: string, body: string): string | null {
  const text = `${subject} ${body}`;
  const looksLikeCodeEmail =
    /verif|otp|one.?time|security code|sign.?in|login|authenticat|confirm/i.test(text);

  if (!looksLikeCodeEmail) return null;

  for (const pattern of CODE_PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[1];
  }

  return null;
}

// Analyse emails one at a time, emitting each result immediately so the UI
// can render emails as they arrive rather than waiting for the full batch.
export async function analyzeEmailsStream(
  threads: EmailThread[],
  userContext: string,
  emit: (event: StreamEvent) => void
): Promise<void> {
  if (threads.length === 0) {
    emit({ type: "summary", payload: { text: "No emails today." } });
    return;
  }

  // Analyse all at once but stream the JSON parsing result per-email
  const emailsJson = threads.map((t) => ({
    id: t.id,
    subject: t.subject,
    from: t.from,
    fromEmail: t.fromEmail,
    snippet: t.snippet,
    body: t.body.slice(0, 800),
    date: t.date.toISOString(),
    isUnread: t.isUnread,
  }));

  // Use streaming so we can parse and emit emails as the JSON arrives
  const stream = client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `You are an intelligent email assistant helping manage Gmail for this user.

User context (use this to write personalized replies):
${userContext}

Today's emails:
${JSON.stringify(emailsJson, null, 2)}

Analyze each email and return a JSON object. For each email include:
- id: same as input
- needsReply: boolean
- priority: "high" | "medium" | "low"
- draftReply: ready-to-send reply text (only if needsReply is true)
- summaryNote: one short sentence describing the email

Also include a top-level "summary" field: 3-5 sentence daily digest.

Return ONLY valid JSON:
{
  "summary": "...",
  "emails": [ { "id": "...", "needsReply": true, "priority": "high", "draftReply": "...", "summaryNote": "..." } ]
}`,
      },
    ],
  });

  let fullText = "";
  const emittedIds = new Set<string>();

  // Parse and emit emails incrementally as the stream arrives
  stream.on("text", (chunk) => {
    fullText += chunk;

    // Try to extract complete email objects from the partial JSON as it streams
    const emailMatches = fullText.matchAll(
      /\{[^{}]*"id"\s*:\s*"([^"]+)"[^{}]*"needsReply"[^{}]*\}/g
    );

    for (const match of emailMatches) {
      const id = match[1];
      if (emittedIds.has(id)) continue;

      try {
        const obj = JSON.parse(match[0]);
        if (!obj.id) continue;

        const thread = threads.find((t) => t.id === id);
        if (!thread) continue;

        const code = extractVerificationCode(thread.subject, thread.body);
        const analyzed: AnalyzedEmail = {
          ...thread,
          needsReply: obj.needsReply ?? false,
          priority: obj.priority ?? "low",
          draftReply: obj.draftReply,
          verificationCode: code ?? undefined,
          summaryNote: obj.summaryNote ?? thread.snippet,
        };

        emittedIds.add(id);
        emit({ type: "email", payload: analyzed });
      } catch {
        // partial JSON — wait for more chunks
      }
    }
  });

  await stream.finalMessage();

  // Emit any emails that didn't get picked up during streaming
  try {
    const jsonMatch = fullText.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch?.[0] ?? "{}");

    for (const item of parsed.emails ?? []) {
      if (emittedIds.has(item.id)) continue;
      const thread = threads.find((t) => t.id === item.id);
      if (!thread) continue;

      const code = extractVerificationCode(thread.subject, thread.body);
      emit({
        type: "email",
        payload: {
          ...thread,
          needsReply: item.needsReply ?? false,
          priority: item.priority ?? "low",
          draftReply: item.draftReply,
          verificationCode: code ?? undefined,
          summaryNote: item.summaryNote ?? thread.snippet,
        },
      });
      emittedIds.add(item.id);
    }

    if (parsed.summary) {
      emit({ type: "summary", payload: { text: parsed.summary } });
    }
  } catch {
    emit({ type: "summary", payload: { text: "Unable to generate summary." } });
  }
}

export async function generateSingleDraft(
  thread: EmailThread,
  userContext: string
): Promise<string> {
  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: `Write a concise, natural reply to this email on behalf of the user. Match the tone of the original.

User context: ${userContext}

Email from: ${thread.from} <${thread.fromEmail}>
Subject: ${thread.subject}
Body:
${thread.body.slice(0, 1500)}

Return ONLY the reply text, no subject line, no "Here is a draft:" preamble.`,
      },
    ],
  });

  return response.content[0].type === "text" ? response.content[0].text : "";
}

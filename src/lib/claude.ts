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

export async function analyzeEmails(
  threads: EmailThread[],
  userContext: string
): Promise<{ analyzed: AnalyzedEmail[]; summary: string }> {
  if (threads.length === 0) {
    return { analyzed: [], summary: "No emails today." };
  }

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

  const response = await client.messages.create({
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

For each email, analyze and return a JSON array. Each item must have:
- id: same as input
- needsReply: boolean (true if the email is waiting for a human reply)
- priority: "high" | "medium" | "low"
- draftReply: string (a ready-to-send reply if needsReply is true, otherwise omit)
- summaryNote: one short sentence describing the email and any action needed

Also return a "summary" field: a brief (3-5 sentence) daily digest covering what came in today, what needs attention, and what can be ignored.

Return ONLY valid JSON in this exact shape:
{
  "summary": "...",
  "emails": [
    {
      "id": "...",
      "needsReply": true,
      "priority": "high",
      "draftReply": "...",
      "summaryNote": "..."
    }
  ]
}`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "";

  let parsed: { summary: string; emails: any[] };
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    parsed = JSON.parse(jsonMatch?.[0] ?? "{}");
  } catch {
    parsed = { summary: "Unable to analyze emails.", emails: [] };
  }

  const analyzedMap = new Map(parsed.emails?.map((e: any) => [e.id, e]) ?? []);

  const analyzed: AnalyzedEmail[] = threads.map((t) => {
    const ai = analyzedMap.get(t.id) ?? {};
    const code = extractVerificationCode(t.subject, t.body);
    return {
      ...t,
      needsReply: ai.needsReply ?? false,
      priority: ai.priority ?? "low",
      draftReply: ai.draftReply,
      verificationCode: code ?? undefined,
      summaryNote: ai.summaryNote ?? t.snippet,
    };
  });

  // codes always sort first
  analyzed.sort((a, b) => {
    if (a.verificationCode && !b.verificationCode) return -1;
    if (!a.verificationCode && b.verificationCode) return 1;
    const pOrder = { high: 0, medium: 1, low: 2 };
    return pOrder[a.priority] - pOrder[b.priority];
  });

  return { analyzed, summary: parsed.summary ?? "" };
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

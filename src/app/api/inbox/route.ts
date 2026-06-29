import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fetchTodaysThreads } from "@/lib/gmail";
import { analyzeEmails } from "@/lib/claude";

const USER_CONTEXT = `
The user's name is Oliver. They are a professional who values concise, direct communication.
They prefer friendly but efficient replies. When responding to business emails, keep replies brief
and to the point. For personal emails, a warmer tone is fine.
`.trim();

export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const threads = await fetchTodaysThreads(session.accessToken);
    const { analyzed, summary } = await analyzeEmails(threads, USER_CONTEXT);

    return NextResponse.json({ emails: analyzed, summary });
  } catch (err: any) {
    console.error("Inbox error:", err);
    return NextResponse.json({ error: err.message ?? "Failed to load inbox" }, { status: 500 });
  }
}

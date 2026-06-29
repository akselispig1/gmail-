import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createDraft } from "@/lib/gmail";
import type { AnalyzedEmail } from "@/lib/claude";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { emails }: { emails: AnalyzedEmail[] } = await req.json();
  const toSave = emails.filter((e) => e.needsReply && e.draftReply);

  const results = await Promise.allSettled(
    toSave.map((e) =>
      createDraft(session.accessToken!, e.fromEmail, e.subject, e.draftReply!, e.id)
    )
  );

  const saved = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.length - saved;

  return NextResponse.json({ saved, failed });
}

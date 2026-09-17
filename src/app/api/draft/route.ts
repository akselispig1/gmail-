import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createDraft } from "@/lib/gmail";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { to, subject, body, threadId } = await req.json();

  if (!to || !subject || !body) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  try {
    await createDraft(session.accessToken, to, subject, body, threadId);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Draft error:", err);
    return NextResponse.json({ error: err.message ?? "Failed to create draft" }, { status: 500 });
  }
}

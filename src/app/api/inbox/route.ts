import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fetchTodaysThreads } from "@/lib/gmail";
import { analyzeEmailsStream } from "@/lib/claude";

const USER_CONTEXT = `
The user's name is Oliver. They are a professional who values concise, direct communication.
They prefer friendly but efficient replies. When responding to business emails, keep replies brief
and to the point. For personal emails, a warmer tone is fine.
`.trim();

// Streaming SSE endpoint — sends events as each email is analysed
export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const encoder = new TextEncoder();

  function send(event: string, data: unknown) {
    return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // 1. Fetch threads
        controller.enqueue(send("status", { message: "Fetching emails…" }));
        const threads = await fetchTodaysThreads(session.accessToken!);
        controller.enqueue(send("status", { message: `Analysing ${threads.length} emails…` }));

        // 2. Stream analysis — emits each email as it's done
        await analyzeEmailsStream(threads, USER_CONTEXT, (event) => {
          controller.enqueue(send(event.type, event.payload));
        });

        controller.enqueue(send("done", {}));
      } catch (err: any) {
        controller.enqueue(send("error", { message: err.message ?? "Failed to load inbox" }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

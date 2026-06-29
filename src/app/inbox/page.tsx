"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, CheckCircle2, LogOut, Inbox, FileText } from "lucide-react";
import { signOut } from "next-auth/react";
import type { AnalyzedEmail } from "@/lib/claude";
import { CodeBanner } from "@/components/CodeBanner";
import { SummaryCard } from "@/components/SummaryCard";
import { EmailCard } from "@/components/EmailCard";

type DraftState = "idle" | "asking" | "saving" | "done";

export default function InboxPage() {
  const [emails, setEmails] = useState<AnalyzedEmail[]>([]);
  const [summary, setSummary] = useState("");
  const [statusMsg, setStatusMsg] = useState("Fetching emails…");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draftState, setDraftState] = useState<DraftState>("idle");
  const [draftResult, setDraftResult] = useState<{ saved: number; failed: number } | null>(null);
  const emailsRef = useRef<AnalyzedEmail[]>([]);
  const readerRef = useRef<ReadableStreamDefaultReader | null>(null);

  function sortEmails(list: AnalyzedEmail[]): AnalyzedEmail[] {
    return [...list].sort((a, b) => {
      if (a.verificationCode && !b.verificationCode) return -1;
      if (!a.verificationCode && b.verificationCode) return 1;
      const p = { high: 0, medium: 1, low: 2 };
      return p[a.priority] - p[b.priority];
    });
  }

  async function load() {
    // Cancel any existing stream
    readerRef.current?.cancel();
    setEmails([]);
    emailsRef.current = [];
    setSummary("");
    setStatusMsg("Fetching emails…");
    setLoading(true);
    setError("");
    setDraftState("idle");
    setDraftResult(null);

    try {
      const res = await fetch("/api/inbox");
      if (!res.ok || !res.body) throw new Error("Failed to connect");

      const reader = res.body.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";

        for (const part of parts) {
          const eventLine = part.match(/^event: (\w+)/m)?.[1];
          const dataLine = part.match(/^data: (.+)/m)?.[1];
          if (!eventLine || !dataLine) continue;

          try {
            const payload = JSON.parse(dataLine);

            if (eventLine === "status") {
              setStatusMsg(payload.message);
            } else if (eventLine === "email") {
              emailsRef.current = sortEmails([...emailsRef.current, payload]);
              setEmails([...emailsRef.current]);
            } else if (eventLine === "summary") {
              setSummary(payload.text);
            } else if (eventLine === "done") {
              setLoading(false);
              // Ask permission to save drafts if any exist
              const draftable = emailsRef.current.filter((e) => e.needsReply && e.draftReply);
              if (draftable.length > 0) {
                setDraftState("asking");
              }
            } else if (eventLine === "error") {
              throw new Error(payload.message);
            }
          } catch (parseErr) {
            // skip malformed events
          }
        }
      }
    } catch (e: any) {
      setError(e.message ?? "Failed to load inbox");
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    return () => { readerRef.current?.cancel(); };
  }, []);

  async function saveAllDrafts() {
    setDraftState("saving");
    try {
      const res = await fetch("/api/draft-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: emailsRef.current }),
      });
      const data = await res.json();
      setDraftResult(data);
    } finally {
      setDraftState("done");
    }
  }

  const codeBanners = emails.filter((e) => e.verificationCode);
  const replyNeeded = emails.filter((e) => !e.verificationCode && e.needsReply);
  const readOnly = emails.filter((e) => !e.verificationCode && !e.needsReply);
  const draftableCount = emails.filter((e) => e.needsReply && e.draftReply).length;

  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      <div className="max-w-2xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center">
              <Inbox size={16} />
            </div>
            <span className="text-lg font-bold tracking-tight">Inbox</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              disabled={loading}
              className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors disabled:opacity-40"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              onClick={() => signOut({ callbackUrl: "/" })}
              className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>

        {/* Loading status — shown while streaming but emails appear below */}
        {loading && (
          <div className="flex items-center gap-2 text-zinc-500 text-sm mb-6">
            <RefreshCw size={14} className="animate-spin flex-shrink-0" />
            {statusMsg}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-red-900/30 border border-red-700/40 p-4 text-red-300 text-sm mb-6">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-4">
          {/* Verification codes — always at the top */}
          {codeBanners.map((e) => (
            <CodeBanner key={e.id} email={e} />
          ))}

          {/* Daily summary */}
          {summary && <SummaryCard summary={summary} />}

          {/* Draft permission banner */}
          {draftState === "asking" && draftableCount > 0 && (
            <div className="rounded-2xl bg-zinc-800/80 border border-zinc-700 p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-white text-sm font-semibold">
                  Save {draftableCount} AI draft{draftableCount !== 1 ? "s" : ""} to Gmail?
                </p>
                <p className="text-zinc-500 text-xs mt-0.5">
                  Ready-to-send replies will appear in your Gmail drafts folder.
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <button
                  onClick={() => setDraftState("idle")}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-700 transition-colors"
                >
                  Skip
                </button>
                <button
                  onClick={saveAllDrafts}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
                >
                  <FileText size={12} />
                  Save all
                </button>
              </div>
            </div>
          )}

          {draftState === "saving" && (
            <div className="flex items-center gap-2 text-zinc-500 text-sm px-1">
              <RefreshCw size={13} className="animate-spin" />
              Saving drafts to Gmail…
            </div>
          )}

          {draftState === "done" && draftResult && (
            <div className="flex items-center gap-2 text-sm text-zinc-500 px-1">
              <CheckCircle2 size={14} className="text-green-500" />
              {draftResult.saved} draft{draftResult.saved !== 1 ? "s" : ""} saved to Gmail
              {draftResult.failed > 0 && ` · ${draftResult.failed} failed`}
            </div>
          )}

          {/* Needs reply */}
          {replyNeeded.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500 mb-3 px-1">
                Needs reply ({replyNeeded.length})
              </h2>
              <div className="flex flex-col gap-2">
                {replyNeeded.map((e) => (
                  <EmailCard key={e.id} email={e} />
                ))}
              </div>
            </div>
          )}

          {/* Read-only */}
          {readOnly.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500 mb-3 px-1 mt-2">
                No action needed ({readOnly.length})
              </h2>
              <div className="flex flex-col gap-2">
                {readOnly.map((e) => (
                  <EmailCard key={e.id} email={e} />
                ))}
              </div>
            </div>
          )}

          {!loading && emails.length === 0 && !error && (
            <div className="text-center py-16 text-zinc-600">
              <p className="text-sm">No emails today.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

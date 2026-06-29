"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, CheckCircle2, LogOut, Inbox } from "lucide-react";
import { signOut } from "next-auth/react";
import type { AnalyzedEmail } from "@/lib/claude";
import { CodeBanner } from "@/components/CodeBanner";
import { SummaryCard } from "@/components/SummaryCard";
import { EmailCard } from "@/components/EmailCard";

export default function InboxPage() {
  const [emails, setEmails] = useState<AnalyzedEmail[]>([]);
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draftsStatus, setDraftsStatus] = useState<"idle" | "saving" | "done">("idle");
  const [draftsResult, setDraftsResult] = useState<{ saved: number; failed: number } | null>(null);
  const autoSavedRef = useRef(false);

  async function saveAllDrafts(emailList: AnalyzedEmail[]) {
    setDraftsStatus("saving");
    try {
      const res = await fetch("/api/draft-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: emailList }),
      });
      const data = await res.json();
      setDraftsResult(data);
    } finally {
      setDraftsStatus("done");
    }
  }

  async function load() {
    setLoading(true);
    setError("");
    setDraftsStatus("idle");
    setDraftsResult(null);
    autoSavedRef.current = false;
    try {
      const res = await fetch("/api/inbox");
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error ?? "Failed to load");
      }
      const data = await res.json();
      setEmails(data.emails);
      setSummary(data.summary);
      // Auto-save drafts immediately after analysis
      const draftable = (data.emails as AnalyzedEmail[]).filter((e) => e.needsReply && e.draftReply);
      if (draftable.length > 0 && !autoSavedRef.current) {
        autoSavedRef.current = true;
        await saveAllDrafts(data.emails);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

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

        {loading && (
          <div className="flex flex-col items-center gap-3 py-20 text-zinc-500">
            <RefreshCw size={20} className="animate-spin" />
            <p className="text-sm">
              {draftsStatus === "saving"
                ? "Saving drafts to Gmail…"
                : "Analysing today's inbox…"}
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-red-900/30 border border-red-700/40 p-4 text-red-300 text-sm mb-6">
            {error}
          </div>
        )}

        {!loading && !error && (
          <div className="flex flex-col gap-4">
            {/* Verification codes */}
            {codeBanners.map((e) => (
              <CodeBanner key={e.id} email={e} />
            ))}

            {/* Daily summary */}
            {summary && <SummaryCard summary={summary} />}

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

            {/* Auto-draft status */}
            {draftableCount > 0 && draftsResult && (
              <div className="mt-2 pt-4 border-t border-zinc-800 flex items-center justify-center gap-2 text-sm text-zinc-500">
                <CheckCircle2 size={14} className="text-green-500" />
                {draftsResult.saved} draft{draftsResult.saved !== 1 ? "s" : ""} saved to Gmail automatically
                {draftsResult.failed > 0 && ` · ${draftsResult.failed} failed`}
              </div>
            )}

            {emails.length === 0 && (
              <div className="text-center py-16 text-zinc-600">
                <p className="text-sm">No emails today.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

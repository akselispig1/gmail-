"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Send, Pencil, Check } from "lucide-react";
import type { AnalyzedEmail } from "@/lib/claude";
import clsx from "clsx";

const priorityColors = {
  high: "bg-red-500/15 text-red-400 border-red-500/20",
  medium: "bg-amber-500/15 text-amber-400 border-amber-500/20",
  low: "bg-zinc-700/50 text-zinc-400 border-zinc-700",
};

interface Props {
  email: AnalyzedEmail;
  onDraftSaved?: (id: string) => void;
}

export function EmailCard({ email, onDraftSaved }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [editingReply, setEditingReply] = useState(false);
  const [reply, setReply] = useState(email.draftReply ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function saveDraft() {
    setSaving(true);
    try {
      const res = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: email.fromEmail,
          subject: email.subject,
          body: reply,
          threadId: email.id,
        }),
      });
      if (res.ok) {
        setSaved(true);
        onDraftSaved?.(email.id);
        setTimeout(() => setSaved(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={clsx(
        "rounded-2xl border transition-all",
        email.needsReply
          ? "bg-zinc-800/80 border-zinc-700/60"
          : "bg-zinc-800/30 border-zinc-800/50"
      )}
    >
      <button
        className="w-full text-left p-4 flex items-start gap-3"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="text-white text-sm font-semibold truncate">{email.from}</span>
            <span
              className={clsx(
                "text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                priorityColors[email.priority]
              )}
            >
              {email.priority}
            </span>
            {email.needsReply && (
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/20">
                Reply needed
              </span>
            )}
          </div>
          <p className="text-zinc-300 text-sm font-medium truncate">{email.subject}</p>
          <p className="text-zinc-500 text-xs mt-0.5">{email.summaryNote}</p>
        </div>
        <div className="flex-shrink-0 text-zinc-600 mt-0.5">
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t border-zinc-700/50 pt-3">
          <p className="text-zinc-400 text-xs leading-relaxed whitespace-pre-wrap mb-4">
            {email.body.slice(0, 600)}
            {email.body.length > 600 ? "…" : ""}
          </p>

          {email.needsReply && reply && (
            <div className="rounded-xl bg-zinc-900/80 border border-zinc-700/50 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-zinc-500 font-medium">AI draft reply</span>
                <button
                  onClick={() => setEditingReply((v) => !v)}
                  className="text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  <Pencil size={13} />
                </button>
              </div>

              {editingReply ? (
                <textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  rows={6}
                  className="w-full bg-transparent text-zinc-300 text-xs leading-relaxed resize-none outline-none"
                />
              ) : (
                <p className="text-zinc-300 text-xs leading-relaxed whitespace-pre-wrap">{reply}</p>
              )}

              <div className="flex justify-end mt-3">
                <button
                  onClick={saveDraft}
                  disabled={saving || saved}
                  className={clsx(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors",
                    saved
                      ? "bg-green-600/20 text-green-400"
                      : "bg-blue-600 hover:bg-blue-500 text-white"
                  )}
                >
                  {saved ? (
                    <>
                      <Check size={12} /> Saved to drafts
                    </>
                  ) : saving ? (
                    "Saving…"
                  ) : (
                    <>
                      <Send size={12} /> Save to Gmail drafts
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

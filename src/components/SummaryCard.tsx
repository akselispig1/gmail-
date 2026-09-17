"use client";

import { Sparkles } from "lucide-react";

export function SummaryCard({ summary }: { summary: string }) {
  return (
    <div className="rounded-2xl bg-zinc-800/60 border border-zinc-700/50 p-5">
      <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-widest mb-3">
        <Sparkles size={13} />
        Today&apos;s Summary
      </div>
      <p className="text-zinc-300 text-sm leading-relaxed">{summary}</p>
    </div>
  );
}

"use client";

import { useState } from "react";
import { Copy, Check, Shield } from "lucide-react";
import type { AnalyzedEmail } from "@/lib/claude";

export function CodeBanner({ email }: { email: AnalyzedEmail }) {
  const [copied, setCopied] = useState(false);
  const code = email.verificationCode!;

  async function copy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 p-px">
      <div className="rounded-2xl bg-zinc-900 p-5">
        <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold uppercase tracking-widest mb-3">
          <Shield size={13} />
          Verification Code
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-zinc-400 text-sm mb-1 truncate">
              {email.from} — {email.subject}
            </p>
            <p className="text-white font-mono text-4xl font-bold tracking-[0.35em]">{code}</p>
          </div>
          <button
            onClick={copy}
            className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}

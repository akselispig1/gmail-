"use client";

import { useSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Inbox } from "lucide-react";

export default function Home() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") {
      router.push("/inbox");
    }
  }, [status, router]);

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="w-5 h-5 border-2 border-zinc-700 border-t-blue-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center mx-auto mb-6">
          <Inbox size={26} className="text-white" />
        </div>
        <h1 className="text-2xl font-bold text-white mb-2 tracking-tight">Gmail</h1>
        <p className="text-zinc-500 text-sm mb-8 leading-relaxed">
          Your inbox, simplified. AI drafts replies, surfaces codes, and summarises your day.
        </p>
        <button
          onClick={() => signIn("google", { callbackUrl: "/inbox" })}
          className="w-full py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    </div>
  );
}

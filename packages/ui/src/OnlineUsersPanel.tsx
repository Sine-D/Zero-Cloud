import React, { useState } from "react";
import { AtSign, CheckCircle2, Lock, Send } from "lucide-react";

export interface OnlineUsersPanelProps {
  onSendDirectInvite: (targetUsername: string) => void;
  inviteFeedback?: { type: "success" | "error"; message: string } | null;
}

/**
 * Privacy-first direct invite card: sends an invite by exact @username
 * without exposing a public directory of online users.
 */
export const OnlineUsersPanel: React.FC<OnlineUsersPanelProps> = ({
  onSendDirectInvite,
  inviteFeedback = null,
}) => {
  const [usernameInput, setUsernameInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = usernameInput.trim().replace(/^@/, "");
    if (!clean) return;
    onSendDirectInvite(clean);
  };

  return (
    <section className="flex h-full flex-col justify-between rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5 shadow-2xl shadow-black/40 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-white">
              Send to @username or email
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/20">
              <Lock className="h-2.5 w-2.5" />
              Private
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Enter your receiver&apos;s username or email to send an instant
            in-app transfer invite. No public user list is ever exposed.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="Enter usernames or emails (comma-separated for bulk)"
            aria-label="Receiver usernames or emails"
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-4 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-indigo-400/60 focus:bg-white/[0.05] focus:ring-4 focus:ring-indigo-500/10"
          />
        </div>

        <button
          type="submit"
          disabled={!usernameInput.trim()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Send Invite
        </button>
      </form>

      {inviteFeedback ? (
        <p
          role="status"
          className={`mt-3 flex items-center gap-1.5 text-xs ${
            inviteFeedback.type === "success"
              ? "text-emerald-300"
              : "text-rose-300"
          }`}
        >
          {inviteFeedback.type === "success" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : null}
          {inviteFeedback.message}
        </p>
      ) : null}
    </section>
  );
};

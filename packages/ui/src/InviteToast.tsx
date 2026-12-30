import React from "react";
import { ArrowRight } from "lucide-react";
import { UserAvatar } from "./UserAvatar";

export interface InviteToastProps {
  fromUsername: string;
  roomId: string;
  onAccept: () => void;
  onDecline: () => void;
}

export const InviteToast: React.FC<InviteToastProps> = ({
  fromUsername,
  roomId,
  onAccept,
  onDecline,
}) => (
  <div
    role="alertdialog"
    aria-live="assertive"
    aria-label={`File invite from ${fromUsername}`}
    className="fixed bottom-5 right-5 z-50 w-[min(calc(100vw-2.5rem),380px)] overflow-hidden rounded-2xl border border-white/10 bg-[#0e0e14]/95 shadow-2xl shadow-black/70 backdrop-blur-xl motion-safe:animate-slide-in-up"
  >
    <div className="h-0.5 bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400" />
    <div className="p-4">
      <div className="flex items-start gap-3">
        <UserAvatar name={fromUsername} size="lg" online />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-zinc-200">
            <span className="font-semibold text-white">@{fromUsername}</span> wants to send you files
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Private room{" "}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-indigo-200">
              {roomId}
            </code>
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onAccept}
          className="group/btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-sm font-semibold text-white shadow-glow transition hover:brightness-110"
        >
          Accept
          <ArrowRight className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5" />
        </button>
        <button
          type="button"
          onClick={onDecline}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-white/[0.08]"
        >
          Decline
        </button>
      </div>
    </div>
  </div>
);

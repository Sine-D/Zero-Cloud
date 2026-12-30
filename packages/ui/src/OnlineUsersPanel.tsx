import React from "react";
import { Check, Radar, Send } from "lucide-react";
import type { OnlineUserSummary } from "@p2p-share/protocol";
import { UserAvatar } from "./UserAvatar";

export interface OnlineUsersPanelProps {
  currentUserId: string | null;
  users: OnlineUserSummary[];
  onSendDirectInvite: (targetUserId: string) => void;
  /** "grid" for wide landing layouts, "list" for narrow sidebars. */
  layout?: "grid" | "list";
  recentlyInvitedUserId?: string | null;
  actionLabel?: string;
}

export const OnlineUsersPanel: React.FC<OnlineUsersPanelProps> = ({
  currentUserId,
  users,
  onSendDirectInvite,
  layout = "grid",
  recentlyInvitedUserId = null,
  actionLabel = "Send",
}) => {
  const peers = users.filter((u) => u.userId !== currentUserId);

  return (
    <section className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-white">Online now</h3>
            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300 ring-1 ring-inset ring-emerald-400/20">
              {peers.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            Pick someone — they&apos;ll get an instant invite to your private room.
          </p>
        </div>
      </div>

      {peers.length === 0 ? (
        <div className="mt-5 flex flex-col items-center rounded-2xl border border-dashed border-white/[0.08] px-6 py-8 text-center">
          <span className="relative flex h-12 w-12 items-center justify-center">
            <span className="absolute inset-0 rounded-full border border-indigo-400/30 motion-safe:animate-pulse-ring" />
            <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/10 text-indigo-300 ring-1 ring-inset ring-indigo-400/20">
              <Radar className="h-5 w-5" />
            </span>
          </span>
          <p className="mt-4 text-sm font-medium text-zinc-200">Nobody else is online yet</p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500">
            Ask your receiver to sign in on their device, or share a room link instead.
          </p>
        </div>
      ) : (
        <ul
          className={`mt-5 grid gap-2.5 ${layout === "grid" ? "sm:grid-cols-2 lg:grid-cols-3" : ""}`}
        >
          {peers.map((peer) => {
            const invited = recentlyInvitedUserId === peer.userId;
            return (
              <li key={peer.userId}>
                <button
                  type="button"
                  onClick={() => onSendDirectInvite(peer.userId)}
                  disabled={invited}
                  className="group flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 text-left transition-all hover:-translate-y-0.5 hover:border-indigo-400/30 hover:bg-indigo-500/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/50 disabled:translate-y-0 disabled:cursor-default disabled:hover:border-white/[0.06] disabled:hover:bg-white/[0.02]"
                >
                  <UserAvatar name={peer.username} online />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-zinc-100">
                      @{peer.username}
                    </span>
                    <span className={`block text-xs ${invited ? "text-emerald-300" : "text-zinc-500"}`}>
                      {invited ? "Invite sent" : "Available"}
                    </span>
                  </span>
                  <span
                    className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                      invited
                        ? "bg-emerald-500/10 text-emerald-300"
                        : "bg-white/[0.05] text-zinc-300 group-hover:bg-indigo-500 group-hover:text-white"
                    }`}
                  >
                    {invited ? <Check className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
                    {invited ? "Sent" : actionLabel}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

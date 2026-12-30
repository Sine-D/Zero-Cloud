import React from "react";
import { Send, Users } from "lucide-react";
import type { OnlineUserSummary } from "@p2p-share/protocol";

export interface OnlineUsersPanelProps {
  currentUserId: string | null;
  users: OnlineUserSummary[];
  onSendDirectInvite: (targetUserId: string) => void;
}

export const OnlineUsersPanel: React.FC<OnlineUsersPanelProps> = ({
  currentUserId,
  users,
  onSendDirectInvite,
}) => {
  const peers = users.filter((u) => u.userId !== currentUserId);

  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 backdrop-blur-md">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-zinc-100">
            Online Peers ({peers.length})
          </h3>
        </div>
        <span className="text-[11px] text-zinc-400">
          Click to connect &amp; send directly
        </span>
      </div>

      {peers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 px-4 py-4 text-center text-xs text-zinc-500">
          No other signed-in users are online right now. Ask your receiver to
          sign in, or use a Room Link above.
        </p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {peers.map((peer) => (
            <div
              key={peer.userId}
              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                <span className="truncate text-xs font-medium text-zinc-200">
                  @{peer.username}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSendDirectInvite(peer.userId)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600/90 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-indigo-500"
              >
                <Send className="h-3 w-3" />
                Send
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

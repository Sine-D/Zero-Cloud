import React, { useState } from "react";
import {
  AtSign,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Plus,
  Send,
  Wifi,
  X,
} from "lucide-react";

export type InvitePeerState = "pending" | "accepted" | "connected";

export interface InvitedPeerStatus {
  username: string;
  state: InvitePeerState;
}

export interface OnlineUsersPanelProps {
  onSendDirectInvite: (targetUsernames: string) => void;
  onCheckUser?: (
    identifier: string
  ) => Promise<{ status: "online" | "offline" | "not_found"; username?: string }>;
  invitedPeers?: InvitedPeerStatus[];
  inviteFeedback?: { type: "success" | "error"; message: string } | null;
}

const PEER_BADGE: Record<
  InvitePeerState,
  { label: string; classes: string; icon: React.ReactNode }
> = {
  pending: {
    label: "Pending",
    classes: "bg-amber-500/10 text-amber-300 ring-amber-400/25",
    icon: <Clock className="h-3 w-3" />,
  },
  accepted: {
    label: "Accepted",
    classes: "bg-sky-500/10 text-sky-300 ring-sky-400/25",
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  connected: {
    label: "Connected",
    classes: "bg-emerald-500/10 text-emerald-300 ring-emerald-400/25",
    icon: <Wifi className="h-3 w-3" />,
  },
};

/**
 * Privacy-first direct invite card:
 * - Type a @username or email and press Enter / + Add to verify they are online
 *   and add them to the recipient chip box.
 * - Click Send Invites to invite all selected online peers at once.
 * - Tracks live Pending -> Accepted -> Connected status per invited peer.
 */
export const OnlineUsersPanel: React.FC<OnlineUsersPanelProps> = ({
  onSendDirectInvite,
  onCheckUser,
  invitedPeers = [],
  inviteFeedback = null,
}) => {
  const [usernameInput, setUsernameInput] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleAddUser = async () => {
    const clean = usernameInput.trim().replace(/^@/, "");
    if (!clean) return;
    setLocalError(null);

    if (
      selectedUsers.some((u) => u.toLowerCase() === clean.toLowerCase())
    ) {
      setUsernameInput("");
      return;
    }

    if (!onCheckUser) {
      setSelectedUsers((prev) => [...prev, clean]);
      setUsernameInput("");
      return;
    }

    setChecking(true);
    try {
      const res = await onCheckUser(clean);
      if (res.status === "online" && res.username) {
        if (
          !selectedUsers.some(
            (u) => u.toLowerCase() === res.username!.toLowerCase()
          )
        ) {
          setSelectedUsers((prev) => [...prev, res.username!]);
        }
        setUsernameInput("");
      } else if (res.status === "offline") {
        setLocalError(
          `User @${res.username ?? clean} is currently offline.`
        );
      } else {
        setLocalError(`User @${clean} not found.`);
      }
    } catch {
      setLocalError("Unable to check user status.");
    } finally {
      setChecking(false);
    }
  };

  const handleRemoveUser = (username: string) => {
    setSelectedUsers((prev) => prev.filter((u) => u !== username));
  };

  const handleSendAll = () => {
    if (selectedUsers.length > 0) {
      onSendDirectInvite(selectedUsers.join(","));
      setSelectedUsers([]);
      return;
    }
    const clean = usernameInput.trim().replace(/^@/, "");
    if (clean) {
      onSendDirectInvite(clean);
      setUsernameInput("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleAddUser();
    }
  };

  const activeError = localError ?? (inviteFeedback?.type === "error" ? inviteFeedback.message : null);

  return (
    <section className="flex h-full flex-col justify-between rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5 shadow-2xl shadow-black/40 sm:p-6">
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
          Type a username or email and press <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-[10px] text-zinc-200">Enter</kbd> to add online receivers, then send invites.
        </p>

        {/* Selected Online Recipients Chip Box */}
        {selectedUsers.length > 0 ? (
          <div className="mt-3.5 flex flex-wrap gap-2 rounded-2xl border border-white/[0.07] bg-black/30 p-3">
            {selectedUsers.map((user) => (
              <span
                key={user}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 py-1 pl-2.5 pr-1.5 text-xs font-medium text-emerald-200"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                @{user}
                <button
                  type="button"
                  onClick={() => handleRemoveUser(user)}
                  aria-label={`Remove ${user}`}
                  className="rounded-full p-0.5 text-emerald-300/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        {/* Live Invited Peers Status List (Pending -> Accepted -> Connected) */}
        {invitedPeers.length > 0 ? (
          <div className="mt-3.5 space-y-2 rounded-2xl border border-white/[0.07] bg-black/25 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Invited Receivers
            </p>
            <ul className="space-y-1.5">
              {invitedPeers.map((peer) => {
                const badge = PEER_BADGE[peer.state];
                return (
                  <li
                    key={peer.username}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-zinc-200">
                      @{peer.username}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${badge.classes}`}
                    >
                      {badge.icon}
                      {badge.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="mt-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => {
                setUsernameInput(e.target.value);
                if (localError) setLocalError(null);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Username or email (press Enter)"
              aria-label="Receiver username or email"
              className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-20 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-indigo-400/60 focus:bg-white/[0.05] focus:ring-4 focus:ring-indigo-500/10"
            />
            <button
              type="button"
              disabled={!usernameInput.trim() || checking}
              onClick={() => void handleAddUser()}
              className="absolute right-1.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-white/15 disabled:opacity-40"
            >
              {checking ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Plus className="h-3 w-3" />
              )}
              Add
            </button>
          </div>

          <button
            type="button"
            onClick={handleSendAll}
            disabled={selectedUsers.length === 0 && !usernameInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {selectedUsers.length > 1
              ? `Send Invites (${selectedUsers.length})`
              : "Send Invite"}
          </button>
        </div>

        {activeError ? (
          <p role="status" className="mt-2.5 text-xs text-rose-300">
            {activeError}
          </p>
        ) : inviteFeedback?.type === "success" ? (
          <p
            role="status"
            className="mt-2.5 flex items-center gap-1.5 text-xs text-emerald-300"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {inviteFeedback.message}
          </p>
        ) : null}
      </div>
    </section>
  );
};

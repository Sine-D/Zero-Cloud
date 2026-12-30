import React, { useEffect, useRef, useState } from "react";
import { Bell, Check, X } from "lucide-react";
import { UserAvatar } from "./UserAvatar";

export interface IncomingInviteNotification {
  id: string;
  fromUserId: string;
  fromUsername: string;
  roomId: string;
  receivedAt: number;
}

export interface NotificationBellProps {
  notifications: IncomingInviteNotification[];
  onAccept: (notification: IncomingInviteNotification) => void;
  onDecline: (id: string) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  onAccept,
  onDecline,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const count = notifications.length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications (${count})`}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
      >
        <Bell className="h-4 w-4" />
        {count > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 font-mono text-[10px] font-bold text-white ring-2 ring-[#07070b]">
            {count}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-white/10 bg-[#0e0e14]/95 shadow-2xl shadow-black/70 backdrop-blur-xl motion-safe:animate-fade-in-up">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <span className="text-xs font-semibold text-white">
              Incoming Requests
            </span>
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
              {count}
            </span>
          </div>

          {count === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-zinc-500">
              No pending transfer requests.
            </div>
          ) : (
            <ul className="max-h-72 divide-y divide-white/[0.05] overflow-y-auto">
              {notifications.map((item) => (
                <li key={item.id} className="flex items-center gap-3 p-3.5">
                  <UserAvatar name={item.fromUsername} size="sm" online />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-zinc-100">
                      <span className="font-semibold text-white">
                        @{item.fromUsername}
                      </span>{" "}
                      wants to send files
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      Room {item.roomId}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onAccept(item);
                      }}
                      title="Accept"
                      aria-label={`Accept from ${item.fromUsername}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 transition-colors hover:bg-emerald-500 hover:text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecline(item.id)}
                      title="Decline"
                      aria-label={`Decline from ${item.fromUsername}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.05] text-zinc-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
};

import React from "react";
import { AlertTriangle, HardDrive, MemoryStick, ShieldCheck } from "lucide-react";
import type { PeerConnectionStatus } from "@p2p-share/protocol";

export interface PeerStatusBadgeProps {
  status: PeerConnectionStatus;
  errorMessage?: string;
  diskStreamingSupported?: boolean;
  /** "compact" renders only the status pill (ideal for headers). */
  variant?: "default" | "compact";
}

interface StatusVisual {
  label: string;
  pill: string;
  dot: string;
  ping: boolean;
}

const STATUS_VISUALS: Record<PeerConnectionStatus, StatusVisual> = {
  idle: {
    label: "Ready",
    pill: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
    dot: "bg-emerald-400",
    ping: false,
  },
  waiting: {
    label: "Waiting for peer...",
    pill: "border-amber-400/20 bg-amber-400/[0.08] text-amber-200",
    dot: "bg-amber-400",
    ping: true,
  },
  connecting: {
    label: "Connecting (ICE)...",
    pill: "border-sky-400/20 bg-sky-400/[0.08] text-sky-200",
    dot: "bg-sky-400",
    ping: true,
  },
  connected: {
    label: "Connected (Direct P2P)",
    pill: "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-200 shadow-[0_0_24px_-6px_rgba(52,211,153,0.45)]",
    dot: "bg-emerald-400",
    ping: false,
  },
  disconnected: {
    label: "Disconnected",
    pill: "border-white/10 bg-white/[0.04] text-zinc-400",
    dot: "bg-zinc-500",
    ping: false,
  },
  error: {
    label: "Error",
    pill: "border-rose-400/25 bg-rose-500/[0.08] text-rose-200",
    dot: "bg-rose-500",
    ping: false,
  },
};

export const PeerStatusBadge: React.FC<PeerStatusBadgeProps> = ({
  status,
  errorMessage,
  diskStreamingSupported,
  variant = "default",
}) => {
  const visual = STATUS_VISUALS[status];
  const showExtras = variant === "default";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          role="status"
          aria-live="polite"
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-300 ${visual.pill}`}
        >
          <span className="relative flex h-2 w-2">
            {visual.ping ? (
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping ${visual.dot}`}
              />
            ) : null}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${visual.dot}`} />
          </span>
          {visual.label}
        </span>

        {showExtras && status === "connected" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-zinc-300">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-300" />
            End-to-end encrypted
          </span>
        ) : null}

        {showExtras && diskStreamingSupported !== undefined ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-zinc-400"
            title={
              diskStreamingSupported
                ? "Incoming files stream straight to disk via the File System Access API"
                : "This browser buffers incoming files in memory — best under 500 MB"
            }
          >
            {diskStreamingSupported ? (
              <HardDrive className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <MemoryStick className="h-3.5 w-3.5 text-amber-300" />
            )}
            {diskStreamingSupported ? "Disk streaming" : "Memory mode"}
          </span>
        ) : null}
      </div>

      {showExtras && status === "error" && errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-3.5 py-2.5 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      ) : null}
    </div>
  );
};

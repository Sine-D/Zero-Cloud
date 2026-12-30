import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Radio,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import type { PeerConnectionStatus } from "@p2p-share/protocol";

export interface PeerStatusBadgeProps {
  status: PeerConnectionStatus;
  errorMessage?: string;
  diskStreamingSupported?: boolean;
}

interface StatusVisualConfig {
  label: string;
  badgeClasses: string;
  dotClasses: string;
  icon: React.ReactNode;
}

function getStatusVisual(status: PeerConnectionStatus): StatusVisualConfig {
  switch (status) {
    case "waiting":
      return {
        label: "Waiting for peer...",
        badgeClasses:
          "border-amber-500/30 bg-amber-500/10 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.08)]",
        dotClasses: "bg-amber-400 animate-pulse",
        icon: <Radio className="h-3.5 w-3.5 text-amber-400" />,
      };

    case "connecting":
      return {
        label: "Connecting (ICE)...",
        badgeClasses:
          "border-sky-500/30 bg-sky-500/10 text-sky-300 shadow-[0_0_20px_rgba(14,165,233,0.12)]",
        dotClasses: "bg-sky-400 animate-ping",
        icon: <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />,
      };

    case "connected":
      return {
        label: "Connected (Direct P2P)",
        badgeClasses:
          "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.15)]",
        dotClasses: "bg-emerald-400",
        icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />,
      };

    case "disconnected":
      return {
        label: "Disconnected",
        badgeClasses: "border-zinc-700 bg-zinc-800/80 text-zinc-300",
        dotClasses: "bg-zinc-500",
        icon: <WifiOff className="h-3.5 w-3.5 text-zinc-400" />,
      };

    case "error":
      return {
        label: "Error",
        badgeClasses:
          "border-rose-500/40 bg-rose-500/10 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.12)]",
        dotClasses: "bg-rose-500",
        icon: <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />,
      };

    case "idle":
    default:
      return {
        label: "Ready to Create or Join Room",
        badgeClasses: "border-zinc-800 bg-zinc-900/80 text-zinc-400",
        dotClasses: "bg-zinc-600",
        icon: <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />,
      };
  }
}

export const PeerStatusBadge: React.FC<PeerStatusBadgeProps> = ({
  status,
  errorMessage,
  diskStreamingSupported,
}) => {
  const visual = getStatusVisual(status);

  return (
    <div className="flex flex-col gap-2" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2.5">
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium tracking-wide transition-colors ${visual.badgeClasses}`}
        >
          <span className="relative flex h-2 w-2 items-center justify-center">
            <span
              className={`inline-flex h-2 w-2 rounded-full ${visual.dotClasses}`}
            />
          </span>
          {visual.icon}
          <span>{visual.label}</span>
        </span>

        {status === "connected" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
            DTLS 1.3 Encrypted · Zero Server Storage
          </span>
        ) : null}

        {diskStreamingSupported !== undefined ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
              diskStreamingSupported
                ? "border-zinc-800 bg-zinc-900/70 text-zinc-300"
                : "border-amber-500/25 bg-amber-500/10 text-amber-300"
            }`}
            title={
              diskStreamingSupported
                ? "Incoming chunks stream straight to disk via File System Access API"
                : "Browser lacks File System Access API — incoming files buffer in memory as Blob"
            }
          >
            {diskStreamingSupported
              ? "Disk Stream: Enabled (10GB+ Ready)"
              : "Memory Fallback Mode (<500MB Recommended)"}
          </span>
        ) : null}
      </div>

      {status === "error" && errorMessage ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      ) : null}
    </div>
  );
};

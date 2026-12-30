import React, { useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  Copy,
  Hash,
  Laptop,
  Link2,
  LogOut,
  Monitor,
  QrCode,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { isValidRoomId, type PeerConnectionStatus } from "@p2p-share/protocol";

export interface RoomControlsProps {
  roomId: string | null;
  shareUrl: string | null;
  /** Drives the live connection visualizer inside the active room card. */
  connectionStatus?: PeerConnectionStatus;
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onLeaveRoom: () => void;
}

/**
 * Extracts a roomId whether the user pastes a bare room code ("k7m4-p9x2")
 * or a full invite link ("https://example.com/?room=k7m4-p9x2").
 */
function extractRoomCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";

  try {
    if (trimmed.includes("://") || trimmed.startsWith("?room=")) {
      const url = trimmed.startsWith("?")
        ? new URL(`http://localhost/${trimmed}`)
        : new URL(trimmed);
      const fromParam = url.searchParams.get("room");
      if (fromParam) return fromParam.trim();
    }
  } catch {
    // Fall back to direct code check
  }

  return trimmed;
}

const LINK_COPY: Record<PeerConnectionStatus, string> = {
  idle: "Not connected",
  waiting: "Waiting for someone to join…",
  connecting: "Negotiating a secure direct path…",
  connected: "Direct encrypted link established",
  disconnected: "Peer disconnected — waiting for them to return",
  error: "Connection failed",
};

const LINK_TONE: Record<PeerConnectionStatus, string> = {
  idle: "text-zinc-500",
  waiting: "text-amber-200/90",
  connecting: "text-sky-200",
  connected: "text-emerald-300",
  disconnected: "text-zinc-400",
  error: "text-rose-300",
};

interface DeviceNodeProps {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  pulsing?: boolean;
}

const DeviceNode: React.FC<DeviceNodeProps> = ({ label, icon, active, pulsing = false }) => (
  <div className="flex flex-col items-center gap-2">
    <span className="relative flex h-12 w-12 items-center justify-center">
      {pulsing ? (
        <span className="absolute inset-0 rounded-2xl border border-amber-300/40 motion-safe:animate-pulse-ring" />
      ) : null}
      <span
        className={`relative flex h-12 w-12 items-center justify-center rounded-2xl ring-1 ring-inset transition-all duration-500 ${
          active
            ? "bg-gradient-to-br from-indigo-500/25 to-violet-500/10 text-indigo-100 ring-indigo-400/30"
            : "bg-white/[0.03] text-zinc-500 ring-white/10"
        }`}
      >
        {icon}
      </span>
    </span>
    <span className="text-[11px] font-medium text-zinc-400">{label}</span>
  </div>
);

const ConnectionVisualizer: React.FC<{ status: PeerConnectionStatus }> = ({ status }) => {
  const connected = status === "connected";
  const connecting = status === "connecting";

  return (
    <div className="mt-5 rounded-2xl border border-white/[0.06] bg-black/25 px-4 py-5 sm:px-6">
      <div className="flex items-center gap-3 sm:gap-4">
        <DeviceNode label="You" icon={<Monitor className="h-5 w-5" />} active />

        <div className="relative -mt-6 h-[2px] flex-1 overflow-hidden rounded-full bg-white/[0.06]">
          {connected ? (
            <span className="absolute inset-0 bg-gradient-to-r from-emerald-400 via-cyan-300 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.7)]" />
          ) : null}
          {connecting ? (
            <span className="absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-sky-300 to-transparent motion-safe:animate-flow" />
          ) : null}
          {!connected && !connecting ? (
            <span className="absolute inset-0 bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.18)_0_6px,transparent_6px_12px)]" />
          ) : null}
        </div>

        <DeviceNode
          label="Peer"
          icon={<Laptop className="h-5 w-5" />}
          active={connected || connecting}
          pulsing={status === "waiting"}
        />
      </div>

      <p className={`mt-3 text-center text-xs font-medium ${LINK_TONE[status]}`}>
        {LINK_COPY[status]}
      </p>
    </div>
  );
};

export const RoomControls: React.FC<RoomControlsProps> = ({
  roomId,
  shareUrl,
  connectionStatus = "waiting",
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
}) => {
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<"url" | "code" | null>(null);
  const [showQr, setShowQr] = useState(false);

  const handleCopy = async (text: string, target: "url" | "code") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API unavailable in non-secure context
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const extracted = extractRoomCode(joinInput);
    if (!isValidRoomId(extracted)) {
      setJoinError("That doesn't look like a valid room code or link.");
      return;
    }
    setJoinError(null);
    setJoinInput("");
    onJoinRoom(extracted);
  };

  // ---------------------------------------------------------------------------
  // Idle state: unified launch card (Create ⟷ Join)
  // ---------------------------------------------------------------------------
  if (!roomId) {
    return (
      <section className="rounded-[28px] border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.01] p-2 shadow-2xl shadow-black/50">
        <div className="grid gap-2 md:grid-cols-2">
          {/* Send Files */}
          <div className="relative flex flex-col overflow-hidden rounded-[22px] bg-gradient-to-br from-indigo-600/25 via-violet-600/10 to-transparent p-6 ring-1 ring-inset ring-indigo-400/20 sm:p-7">
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-500/25 blur-3xl" />

            <span className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow ring-1 ring-white/20">
              <ArrowUpFromLine className="h-5 w-5" />
            </span>
            <h2 className="relative mt-5 text-lg font-semibold tracking-tight text-white">
              Send files
            </h2>
            <p className="relative mt-1.5 text-sm leading-relaxed text-zinc-300/80">
              Start a private transfer session and share your link, QR code, or
              invite an online peer.
            </p>

            <button
              type="button"
              onClick={onCreateRoom}
              className="group/btn relative mt-6 inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-3 text-sm font-semibold text-white shadow-glow transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 active:scale-[0.99] md:mt-auto"
            >
              Start sending
              <ArrowRight className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5" />
            </button>
          </div>

          {/* Receive Files */}
          <form
            onSubmit={handleJoinSubmit}
            className="relative flex flex-col overflow-hidden rounded-[22px] bg-gradient-to-br from-indigo-600/25 via-violet-600/10 to-transparent p-6 ring-1 ring-inset ring-indigo-400/20 sm:p-7"
          >
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-500/25 blur-3xl" />

            <span className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
              <ArrowDownToLine className="h-5 w-5" />
            </span>
            <h2 className="mt-5 text-lg font-semibold tracking-tight text-white">
              Receive files
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Enter the transfer code or paste an invite link from the sender to
              save straight to disk.
            </p>

            <div className="mt-6 md:mt-auto">
              <label htmlFor="join-room-input" className="sr-only">
                Transfer code or invite link
              </label>
              <div className="relative">
                <Hash className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="join-room-input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="Enter code (e.g. k7m4-p9x2)"
                  aria-invalid={joinError ? true : undefined}
                  aria-describedby={joinError ? "join-room-error" : undefined}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-3 pl-10 pr-28 font-mono text-sm text-zinc-100 outline-none transition placeholder:font-sans placeholder:text-zinc-600 focus:border-emerald-400/60 focus:bg-white/[0.05] focus:ring-4 focus:ring-emerald-500/10"
                />
                <button
                  type="submit"
                  disabled={!joinInput.trim()}
                  className="absolute right-1.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-900 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-zinc-500"
                >
                  Receive
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {joinError ? (
                <p id="join-room-error" className="mt-2 text-xs text-rose-400">
                  {joinError}
                </p>
              ) : null}
            </div>
          </form>
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------------------------
  // Active state: room session card
  // ---------------------------------------------------------------------------
  const displayShareValue = shareUrl ?? roomId;

  return (
    <section className="rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5 shadow-2xl shadow-black/40 sm:p-6 motion-safe:animate-fade-in-up">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Private room
          </p>
          <button
            type="button"
            onClick={() => void handleCopy(roomId, "code")}
            className="group mt-1.5 inline-flex max-w-full items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/50"
            title="Copy room code"
          >
            <span className="truncate font-mono text-2xl font-semibold tracking-[0.1em] text-white sm:text-[28px]">
              {roomId}
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-zinc-400 transition-colors group-hover:bg-white/10 group-hover:text-white">
              {copiedTarget === "code" ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowQr(false);
            onLeaveRoom();
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          Leave
        </button>
      </div>

      <ConnectionVisualizer status={connectionStatus} />

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-black/30 px-3.5 py-2.5">
          <Link2 className="h-4 w-4 shrink-0 text-zinc-500" />
          <span className="truncate font-mono text-xs text-zinc-300">{displayShareValue}</span>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(displayShareValue, "url")}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-zinc-900 transition hover:bg-zinc-200 sm:flex-none"
          >
            {copiedTarget === "url" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy link
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowQr((prev) => !prev)}
            aria-expanded={showQr}
            aria-label="Toggle QR code"
            className={`inline-flex h-[38px] w-[42px] items-center justify-center rounded-xl border transition-colors ${
              showQr
                ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
                : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]"
            }`}
          >
            <QrCode className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showQr ? (
        <div className="mt-3 flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-black/30 p-4 motion-safe:animate-fade-in-up">
          <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-lg">
            <QRCodeSVG value={displayShareValue} size={104} level="M" marginSize={0} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white">Scan to join</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Point a phone camera here, or enter{" "}
              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-indigo-200">
                {roomId}
              </code>{" "}
              in the desktop app. Max 2 people per room.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQr(false)}
            className="self-start rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
            aria-label="Close QR code"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </section>
  );
};

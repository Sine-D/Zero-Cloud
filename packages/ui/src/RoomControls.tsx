import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Link2,
  LogOut,
  Plus,
  QrCode,
  Sparkles,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { isValidRoomId } from "@p2p-share/protocol";

export interface RoomControlsProps {
  roomId: string | null;
  shareUrl: string | null;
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

export const RoomControls: React.FC<RoomControlsProps> = ({
  roomId,
  shareUrl,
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
      setJoinError(
        "Enter a valid room code (4–64 letters, numbers, hyphens) or paste a share link."
      );
      return;
    }
    setJoinError(null);
    setJoinInput("");
    onJoinRoom(extracted);
  };

  if (!roomId) {
    return (
      <div className="grid gap-6 md:grid-cols-2">
        {/* Create Instant Room Card */}
        <div className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-6 backdrop-blur-md transition-all hover:border-indigo-500/40">
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-indigo-500/10 blur-3xl transition-opacity group-hover:opacity-100" />

          <div>
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-100">
              Start an Instant Transfer Room
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Generate an ephemeral 1-to-1 room link. Stream 10GB+ 4K videos and
              archives directly device-to-device with zero cloud uploads.
            </p>
          </div>

          <button
            type="button"
            onClick={onCreateRoom}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition-all hover:bg-indigo-500 active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" />
            Create Room
          </button>
        </div>

        {/* Join Existing Room Card */}
        <form
          onSubmit={handleJoinSubmit}
          className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-6 backdrop-blur-md transition-all hover:border-zinc-700"
        >
          <div>
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700/80 bg-zinc-800/80 text-zinc-300">
              <Link2 className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-100">
              Join a Peer&apos;s Room
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Connect from any browser or the Tauri Desktop companion app using
              a room code or share link.
            </p>

            <div className="mt-4">
              <label htmlFor="join-room-input" className="sr-only">
                Room Code or Share Link
              </label>
              <input
                id="join-room-input"
                type="text"
                value={joinInput}
                onChange={(e) => {
                  setJoinInput(e.target.value);
                  if (joinError) setJoinError(null);
                }}
                placeholder="Paste room code (e.g. k7m4-p9x2) or link..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950/80 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition-colors focus:border-indigo-500"
              />
              {joinError ? (
                <p className="mt-1.5 text-xs text-rose-400">{joinError}</p>
              ) : null}
            </div>
          </div>

          <button
            type="submit"
            disabled={!joinInput.trim()}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-3 text-sm font-semibold text-zinc-100 transition-all hover:border-zinc-600 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Join Room
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    );
  }

  const displayShareValue = shareUrl ?? roomId;

  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/65 p-5 backdrop-blur-md">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Room Code & Share Link */}
        <div className="flex flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Active Room
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(roomId, "code")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-300 transition-colors hover:bg-indigo-500/20"
              title="Copy room code"
            >
              <span>{roomId}</span>
              {copiedTarget === "code" ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 opacity-75" />
              )}
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/90 px-3.5 py-2.5">
              <Link2 className="h-4 w-4 shrink-0 text-zinc-500" />
              <span className="truncate font-mono text-xs text-zinc-300">
                {displayShareValue}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(displayShareValue, "url")}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/25 transition-all hover:bg-indigo-500"
              >
                {copiedTarget === "url" ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Link
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowQr((prev) => !prev)}
                aria-expanded={showQr}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors ${
                  showQr
                    ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-300"
                    : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800"
                }`}
                title="Show QR Code"
              >
                <QrCode className="h-4 w-4" />
                <span className="hidden sm:inline">QR</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQr(false);
                  onLeaveRoom();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                title="Leave room"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Leave</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable QR Code Drawer */}
      {showQr ? (
        <div className="mt-4 flex flex-col items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 sm:flex-row">
          <div className="flex items-center gap-4">
            <div className="rounded-xl bg-white p-2.5 shadow-md">
              <QRCodeSVG
                value={displayShareValue}
                size={112}
                level="M"
                marginSize={0}
              />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Scan to Join Direct P2P Room
              </h3>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-400">
                Open this QR link on another device or enter room code{" "}
                <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-indigo-300">
                  {roomId}
                </code>{" "}
                in the Desktop Companion App. Maximum 2 peers per room.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowQr(false)}
            className="self-end rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 sm:self-start"
            aria-label="Close QR code panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
};

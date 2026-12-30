import React from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  Download,
  File as FileIcon,
  FileArchive,
  FileText,
  Film,
  Gauge,
  HardDrive,
  Hourglass,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import {
  formatBytes,
  formatEta,
  formatSpeed,
  type TransferProgressSnapshot,
  type TransferStatus,
  type TransferStorageMode,
} from "@p2p-share/protocol";

export interface TransferCardProps {
  transfer: TransferProgressSnapshot;
  diskStreamingSupported: boolean;
  onCancel: (id: string) => void;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
  onAcceptIncoming?: (id: string, mode?: TransferStorageMode) => void;
}

interface FileVisual {
  icon: React.ReactNode;
  tone: string;
}

const VIDEO_RE = /\.(mp4|mkv|mov|webm|avi|m4v)$/;
const IMAGE_RE = /\.(png|jpe?g|webp|gif|svg|avif|heic)$/;
const AUDIO_RE = /\.(mp3|wav|flac|aac|ogg|m4a)$/;
const ARCHIVE_RE = /\.(zip|tar|gz|7z|rar|bz2|xz|iso|dmg)$/;
const DOC_RE = /\.(pdf|docx?|md|json|csv|txt|ts|tsx|rs|py)$/;

function getFileVisual(mime: string, name: string): FileVisual {
  const lower = name.toLowerCase();
  if (mime.startsWith("video/") || VIDEO_RE.test(lower)) {
    return { icon: <Film className="h-5 w-5" />, tone: "bg-violet-500/10 text-violet-300 ring-violet-400/20" };
  }
  if (mime.startsWith("image/") || IMAGE_RE.test(lower)) {
    return { icon: <ImageIcon className="h-5 w-5" />, tone: "bg-sky-500/10 text-sky-300 ring-sky-400/20" };
  }
  if (mime.startsWith("audio/") || AUDIO_RE.test(lower)) {
    return { icon: <Music className="h-5 w-5" />, tone: "bg-fuchsia-500/10 text-fuchsia-300 ring-fuchsia-400/20" };
  }
  if (ARCHIVE_RE.test(lower)) {
    return { icon: <FileArchive className="h-5 w-5" />, tone: "bg-amber-500/10 text-amber-300 ring-amber-400/20" };
  }
  if (mime.startsWith("text/") || DOC_RE.test(lower)) {
    return { icon: <FileText className="h-5 w-5" />, tone: "bg-emerald-500/10 text-emerald-300 ring-emerald-400/20" };
  }
  return { icon: <FileIcon className="h-5 w-5" />, tone: "bg-white/[0.04] text-zinc-300 ring-white/10" };
}

const STATUS_CHIPS: Record<TransferStatus, { label: string; className: string; icon: React.ReactNode }> = {
  queued: {
    label: "Queued",
    className: "bg-amber-500/10 text-amber-200 ring-amber-400/20",
    icon: <Clock className="h-3 w-3" />,
  },
  "awaiting-accept": {
    label: "Awaiting",
    className: "bg-sky-500/10 text-sky-200 ring-sky-400/20",
    icon: <Hourglass className="h-3 w-3" />,
  },
  transferring: {
    label: "Streaming",
    className: "bg-indigo-500/10 text-indigo-200 ring-indigo-400/20",
    icon: <Gauge className="h-3 w-3" />,
  },
  paused: {
    label: "Paused",
    className: "bg-amber-500/10 text-amber-200 ring-amber-400/20",
    icon: <Pause className="h-3 w-3" />,
  },
  completed: {
    label: "Complete",
    className: "bg-emerald-500/10 text-emerald-300 ring-emerald-400/20",
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-white/[0.05] text-zinc-400 ring-white/10",
    icon: <XCircle className="h-3 w-3" />,
  },
  error: {
    label: "Failed",
    className: "bg-rose-500/10 text-rose-300 ring-rose-400/20",
    icon: <AlertTriangle className="h-3 w-3" />,
  },
};

function getBarClasses(status: TransferStatus, isSend: boolean): string {
  if (status === "completed") return "bg-emerald-400";
  if (status === "error") return "bg-rose-500";
  if (status === "cancelled") return "bg-zinc-600";
  return isSend
    ? "bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-400"
    : "bg-gradient-to-r from-emerald-400 to-cyan-400";
}

export const TransferCard: React.FC<TransferCardProps> = React.memo(
  ({
    transfer,
    diskStreamingSupported,
    onCancel,
    onPause,
    onResume,
    onAcceptIncoming,
  }: TransferCardProps) => {
    const isSend = transfer.direction === "send";
    const isStreaming = transfer.status === "transferring";
    const isPaused = transfer.status === "paused";
    const isActive =
      isStreaming ||
      isPaused ||
      transfer.status === "queued" ||
      transfer.status === "awaiting-accept";
    const isDone = transfer.status === "completed";

    const progress = isDone ? 100 : Math.min(100, Math.max(0, transfer.progress));
    const visual = getFileVisual(transfer.mime, transfer.name);
    const chip = STATUS_CHIPS[transfer.status];

    return (
      <article className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition-colors hover:border-white/[0.12] hover:bg-white/[0.03] sm:p-5 motion-safe:animate-fade-in-up">
        <div className="flex items-start gap-3.5">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${visual.tone}`}
          >
            {visual.icon}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="truncate text-sm font-medium text-zinc-100" title={transfer.name}>
                  {transfer.name}
                </h4>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      isSend ? "text-indigo-300" : "text-emerald-300"
                    }`}
                  >
                    {isSend ? (
                      <ArrowUpFromLine className="h-3 w-3" />
                    ) : (
                      <ArrowDownToLine className="h-3 w-3" />
                    )}
                    {isSend ? "Sending" : "Receiving"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {isDone
                      ? formatBytes(transfer.size)
                      : `${formatBytes(transfer.bytesTransferred)} / ${formatBytes(transfer.size)}`}
                  </span>
                  {!isSend && transfer.storageMode ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {transfer.storageMode === "disk-stream" ? "Disk stream" : "In memory"}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {isDone && transfer.verified === true ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/20">
                    <ShieldCheck className="h-3 w-3" />
                    Verified Intact
                  </span>
                ) : null}

                {isDone && transfer.verified === false ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300 ring-1 ring-inset ring-rose-400/20">
                    <AlertTriangle className="h-3 w-3" />
                    Hash mismatch
                  </span>
                ) : null}

                {isStreaming ? (
                  <span className="font-mono text-sm font-semibold tabular-nums text-white">
                    {progress.toFixed(progress >= 10 ? 0 : 1)}%
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${chip.className}`}
                  >
                    {chip.icon}
                    {chip.label}
                  </span>
                )}

                {isStreaming && onPause ? (
                  <button
                    type="button"
                    onClick={() => onPause(transfer.id)}
                    aria-label={`Pause ${transfer.name}`}
                    title="Pause transfer"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-amber-500/10 hover:text-amber-300"
                  >
                    <Pause className="h-4 w-4" />
                  </button>
                ) : null}

                {isPaused && onResume ? (
                  <button
                    type="button"
                    onClick={() => onResume(transfer.id)}
                    aria-label={`Resume ${transfer.name}`}
                    title="Resume transfer"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-300 transition-colors hover:bg-emerald-500/15"
                  >
                    <Play className="h-4 w-4" />
                  </button>
                ) : null}

                {isActive ? (
                  <button
                    type="button"
                    onClick={() => onCancel(transfer.id)}
                    aria-label={`Cancel ${transfer.name}`}
                    title="Cancel transfer"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Progress bar */}
            <div
              role="progressbar"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${transfer.name} progress`}
              className="relative mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]"
            >
              <div
                className={`relative h-full overflow-hidden rounded-full transition-[width] duration-300 ease-out ${getBarClasses(
                  transfer.status,
                  isSend
                )}`}
                style={{ width: `${progress}%` }}
              >
                {isDone && transfer.verified === true ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/20">
                    <ShieldCheck className="h-3 w-3" />
                    Verified Intact
                  </span>
                ) : null}

                {isDone && transfer.verified === false ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300 ring-1 ring-inset ring-rose-400/20">
                    <AlertTriangle className="h-3 w-3" />
                    Hash mismatch
                  </span>
                ) : null}

                {isStreaming ? (
                  <span className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.45),transparent)] bg-[length:50%_100%] bg-no-repeat motion-safe:animate-shimmer" />
                ) : null}
              </div>
            </div>

            {/* Live stats / status line */}
            {isStreaming ? (
              <div className="mt-2.5 flex items-center justify-between text-xs text-zinc-500">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-zinc-300">
                  <Gauge className="h-3.5 w-3.5 text-zinc-500" />
                  {formatSpeed(transfer.speedBytesPerSec)}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock className="h-3.5 w-3.5" />
                  {formatEta(transfer.etaSeconds)} left
                </span>
              </div>
            ) : null}

            {transfer.status === "queued" ? (
              <p className="mt-2.5 text-xs text-zinc-500">Starts automatically when your peer connects.</p>
            ) : null}

            {transfer.status === "awaiting-accept" && isSend ? (
              <p className="mt-2.5 text-xs text-sky-200/80">
                Waiting for the receiver to choose where to save…
              </p>
            ) : null}

            {transfer.status === "error" ? (
              <p className="mt-2.5 text-xs text-rose-300/90">
                {transfer.errorMessage ?? "Transfer failed."}
              </p>
            ) : null}

            {/* Live Image / Video Preview */}
            {transfer.previewUrl ? (
              <div className="mt-3.5 overflow-hidden rounded-xl border border-white/10 bg-black/40">
                {transfer.mime.startsWith("video/") ? (
                  <video
                    src={transfer.previewUrl}
                    controls
                    playsInline
                    className="max-h-56 w-full object-contain"
                  />
                ) : (
                  <img
                    src={transfer.previewUrl}
                    alt={transfer.name}
                    className="max-h-56 w-full object-contain"
                  />
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Large-file memory warning (no File System Access API) */}
        {transfer.largeFileWarning ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] px-3.5 py-3 text-xs text-amber-100/90">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <p className="leading-relaxed">
              <span className="font-semibold text-amber-200">Large file in memory mode.</span>{" "}
              This browser can&apos;t stream to disk, so the file is held in RAM until it
              finishes. For multi-GB files, use Chrome, Edge, or the desktop app.
            </p>
          </div>
        ) : null}

        {/* Receiver save prompt — must run inside a click gesture for showSaveFilePicker */}
        {!isSend && transfer.status === "awaiting-accept" && onAcceptIncoming ? (
          <div className="mt-4 rounded-xl border border-indigo-400/20 bg-indigo-500/[0.06] p-3.5">
            <p className="text-xs font-medium text-zinc-200">Incoming file — how should we save it?</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {diskStreamingSupported ? (
                <>
                  <button
                    type="button"
                    onClick={() => onAcceptIncoming(transfer.id, "disk-stream")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-2 text-xs font-semibold text-white shadow-glow transition hover:brightness-110"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    Save to disk
                    <span className="rounded bg-white/20 px-1.5 py-px text-[10px] font-semibold">
                      Zero-RAM
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAcceptIncoming(transfer.id, "memory-blob")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download in browser
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onAcceptIncoming(transfer.id, "memory-blob")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  Accept &amp; download
                </button>
              )}
            </div>
          </div>
        ) : null}
      </article>
    );
  }
);

TransferCard.displayName = "TransferCard";

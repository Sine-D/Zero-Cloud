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
  HardDrive,
  Image as ImageIcon,
  Music,
  X,
  XCircle,
} from "lucide-react";
import {
  formatBytes,
  formatEta,
  formatSpeed,
  type TransferProgressSnapshot,
  type TransferStorageMode,
} from "@p2p-share/protocol";

export interface TransferCardProps {
  transfer: TransferProgressSnapshot;
  diskStreamingSupported: boolean;
  onCancel: (id: string) => void;
  onAcceptIncoming?: (id: string, mode?: TransferStorageMode) => void;
}

function getFileIcon(mime: string, name: string): React.ReactNode {
  const lower = name.toLowerCase();
  if (
    mime.startsWith("video/") ||
    /\.(mp4|mkv|mov|webm|avi|m4v)$/.test(lower)
  ) {
    return <Film className="h-5 w-5 text-indigo-400" />;
  }
  if (
    mime.startsWith("image/") ||
    /\.(png|jpg|jpeg|webp|gif|svg|avif|heic)$/.test(lower)
  ) {
    return <ImageIcon className="h-5 w-5 text-sky-400" />;
  }
  if (mime.startsWith("audio/") || /\.(mp3|wav|flac|aac|ogg|m4a)$/.test(lower)) {
    return <Music className="h-5 w-5 text-purple-400" />;
  }
  if (/\.(zip|tar|gz|7z|rar|bz2|xz|iso|dmg)$/.test(lower)) {
    return <FileArchive className="h-5 w-5 text-amber-400" />;
  }
  if (
    mime.startsWith("text/") ||
    /\.(pdf|doc|docx|md|json|csv|ts|tsx|rs|py)$/.test(lower)
  ) {
    return <FileText className="h-5 w-5 text-emerald-400" />;
  }
  return <FileIcon className="h-5 w-5 text-zinc-400" />;
}

export const TransferCard: React.FC<TransferCardProps> = React.memo(
  ({
    transfer,
    diskStreamingSupported,
    onCancel,
    onAcceptIncoming,
  }: TransferCardProps) => {
    const isSend = transfer.direction === "send";
    const isActive =
      transfer.status === "transferring" ||
      transfer.status === "queued" ||
      transfer.status === "awaiting-accept";

    const clampedProgress = Math.min(100, Math.max(0, transfer.progress));

    return (
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-4 transition-colors hover:border-zinc-700/90">
        <div className="flex items-start justify-between gap-3">
          {/* File Icon + Metadata */}
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/90">
              {getFileIcon(transfer.mime, transfer.name)}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4
                  className="truncate text-sm font-semibold text-zinc-100"
                  title={transfer.name}
                >
                  {transfer.name}
                </h4>

                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    isSend
                      ? "bg-indigo-500/15 text-indigo-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {isSend ? (
                    <>
                      <ArrowUpFromLine className="h-3 w-3" />
                      Sending
                    </>
                  ) : (
                    <>
                      <ArrowDownToLine className="h-3 w-3" />
                      Receiving
                    </>
                  )}
                </span>

                {!isSend && transfer.storageMode ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/80 px-2 py-0.5 text-[11px] text-zinc-400">
                    <HardDrive className="h-3 w-3" />
                    {transfer.storageMode === "disk-stream"
                      ? "Direct Disk Stream"
                      : "Memory Blob"}
                  </span>
                ) : null}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                <span className="font-mono">
                  {formatBytes(transfer.bytesTransferred)} /{" "}
                  {formatBytes(transfer.size)}
                </span>

                {transfer.status === "transferring" ? (
                  <>
                    <span className="text-zinc-600">•</span>
                    <span className="font-mono font-medium text-indigo-300">
                      {formatSpeed(transfer.speedBytesPerSec)}
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="inline-flex items-center gap-1 font-mono text-zinc-300">
                      <Clock className="h-3 w-3 text-zinc-500" />
                      ETA {formatEta(transfer.etaSeconds)}
                    </span>
                  </>
                ) : null}

                {transfer.status === "queued" ? (
                  <span className="text-amber-300/90">Queued for P2P link</span>
                ) : null}

                {transfer.status === "awaiting-accept" && isSend ? (
                  <span className="text-sky-300">
                    Waiting for receiver to choose save location...
                  </span>
                ) : null}

                {transfer.status === "completed" ? (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Transfer complete
                  </span>
                ) : null}

                {transfer.status === "cancelled" ? (
                  <span className="inline-flex items-center gap-1 text-zinc-400">
                    <XCircle className="h-3.5 w-3.5" />
                    Cancelled
                  </span>
                ) : null}

                {transfer.status === "error" ? (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {transfer.errorMessage ?? "Transfer failed"}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Cancel Action */}
          {isActive ? (
            <button
              type="button"
              onClick={() => onCancel(transfer.id)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
              title="Cancel transfer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          ) : null}
        </div>

        {/* Large File Fallback Browser Warning (>500MB without File System Access API) */}
        {transfer.largeFileWarning ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-300">
                Large File Memory Warning (&gt;500 MB)
              </p>
              <p className="mt-0.5 leading-relaxed text-amber-200/85">
                This browser does not support{" "}
                <code className="font-mono">showSaveFilePicker</code> direct
                disk streaming, so incoming chunks will buffer in RAM as a{" "}
                <code className="font-mono">Blob</code>. For multi-gigabyte
                transfers with zero RAM usage, use Chrome, Edge, or the Desktop
                app.
              </p>
            </div>
          </div>
        ) : null}

        {/* Receiver Save Prompt (triggers showSaveFilePicker inside user click gesture) */}
        {!isSend &&
        transfer.status === "awaiting-accept" &&
        onAcceptIncoming ? (
          <div className="mt-3.5 flex flex-wrap items-center gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-950/25 p-3">
            {diskStreamingSupported ? (
              <>
                <button
                  type="button"
                  onClick={() => onAcceptIncoming(transfer.id, "disk-stream")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-600/25 transition-colors hover:bg-indigo-500"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  Save to Disk (Zero-RAM Stream)
                </button>
                <button
                  type="button"
                  onClick={() => onAcceptIncoming(transfer.id, "memory-blob")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/90 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Quick Browser Download
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onAcceptIncoming(transfer.id, "memory-blob")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-500"
              >
                <Download className="h-3.5 w-3.5" />
                Accept &amp; Buffer in Memory
              </button>
            )}
          </div>
        ) : null}

        {/* Animated Progress Bar */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span>
              {transfer.status === "completed"
                ? "100.0%"
                : `${clampedProgress.toFixed(1)}%`}
            </span>
            <span>
              {transfer.status === "transferring"
                ? "Direct WebRTC DataChannel"
                : transfer.status.replace("-", " ")}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={Math.round(clampedProgress)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${transfer.name} transfer progress`}
            className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-950"
          >
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                transfer.status === "completed"
                  ? "bg-emerald-500"
                  : transfer.status === "error"
                    ? "bg-rose-500"
                    : transfer.status === "cancelled"
                      ? "bg-zinc-600"
                      : "bg-gradient-to-r from-indigo-500 via-sky-400 to-indigo-500 bg-[length:200%_100%] animate-pulse"
              }`}
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
        </div>
      </div>
    );
  }
);

TransferCard.displayName = "TransferCard";

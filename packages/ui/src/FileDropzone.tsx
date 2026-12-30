import React, { useRef, useState } from "react";
import { UploadCloud, HardDriveDownload, Sparkles } from "lucide-react";
import type { PeerConnectionStatus } from "@p2p-share/protocol";

export interface FileDropzoneProps {
  connectionStatus: PeerConnectionStatus;
  onFilesSelected: (files: File[]) => void;
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  connectionStatus,
  onFilesSelected,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isDisabled =
    connectionStatus === "idle" || connectionStatus === "error";

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDisabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isDisabled) return;

    const droppedFiles = Array.from(e.dataTransfer.files);
    if (droppedFiles.length > 0) {
      onFilesSelected(droppedFiles);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onFilesSelected(files);
    }
    e.target.value = "";
  };

  const openPicker = () => {
    if (!isDisabled) {
      inputRef.current?.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openPicker();
    }
  };

  return (
    <div
      role="button"
      tabIndex={isDisabled ? -1 : 0}
      aria-disabled={isDisabled}
      onClick={openPicker}
      onKeyDown={handleKeyDown}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-all outline-none ${
        isDisabled
          ? "cursor-not-allowed border-zinc-800/70 bg-zinc-900/30 opacity-55"
          : isDragging
            ? "cursor-copy border-indigo-400 bg-indigo-500/10 shadow-[0_0_40px_rgba(99,102,241,0.18)]"
            : "cursor-pointer border-zinc-800 bg-zinc-900/50 hover:border-indigo-500/50 hover:bg-zinc-900/80 focus-visible:border-indigo-500"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        onChange={handleInputChange}
        className="hidden"
        disabled={isDisabled}
      />

      <div
        className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border transition-transform duration-200 ${
          isDragging
            ? "scale-110 border-indigo-400/50 bg-indigo-500/20 text-indigo-300"
            : "border-zinc-800 bg-zinc-950/80 text-indigo-400 group-hover:scale-105 group-hover:border-indigo-500/30"
        }`}
      >
        <UploadCloud className="h-7 w-7" />
      </div>

      <h3 className="text-base font-semibold text-zinc-100">
        {isDragging
          ? "Drop files to stream peer-to-peer"
          : "Drag & drop files or 4K videos here, or click to browse"}
      </h3>

      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
        {connectionStatus === "connected"
          ? "Peer connected! Selected files stream immediately in 64KB chunks with 4MB SCTP backpressure control."
          : "Queue multiple files anytime — streaming starts automatically the instant your peer connects."}
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-[11px] font-medium text-zinc-400">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1">
          <Sparkles className="h-3 w-3 text-indigo-400" />
          No Size Limit (10GB+ Tested)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1">
          <HardDriveDownload className="h-3 w-3 text-emerald-400" />
          64KB Zero-Copy Slicing
        </span>
      </div>
    </div>
  );
};

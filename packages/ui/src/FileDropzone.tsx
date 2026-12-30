import React, { useRef, useState } from "react";
import {
  FolderOpen,
  FolderUp,
  HardDrive,
  Infinity as InfinityIcon,
  Layers,
  MemoryStick,
  UploadCloud,
} from "lucide-react";
import type { PeerConnectionStatus } from "@p2p-share/protocol";

export interface FileDropzoneProps {
  connectionStatus: PeerConnectionStatus;
  onFilesSelected: (files: File[]) => void;
  diskStreamingSupported?: boolean;
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  file?: (cb: (file: File) => void, errCb?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: FileSystemEntryLike[]) => void) => void;
  };
}

async function readEntryFiles(entry: FileSystemEntryLike): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise<File[]>((resolve) => {
      entry.file!(
        (file) => resolve([file]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const entries = await new Promise<FileSystemEntryLike[]>((resolve) => {
      reader.readEntries(resolve);
    });
    const nested = await Promise.all(entries.map((child) => readEntryFiles(child)));
    return nested.flat();
  }
  return [];
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  connectionStatus,
  onFilesSelected,
  diskStreamingSupported,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isDisabled = connectionStatus === "idle" || connectionStatus === "error";
  const isConnected = connectionStatus === "connected";

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDisabled && !isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Ignore dragleave events fired when moving between child elements
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isDisabled) return;

    const items = Array.from(e.dataTransfer.items ?? []);
    const entries: FileSystemEntryLike[] = [];
    for (const item of items) {
      const fn = (item as unknown as { webkitGetAsEntry?: () => FileSystemEntryLike | null })
        .webkitGetAsEntry;
      const entry = fn?.call(item);
      if (entry) entries.push(entry);
    }

    if (entries.some((entry) => entry.isDirectory)) {
      const collected = (await Promise.all(entries.map(readEntryFiles))).flat();
      if (collected.length > 0) {
        onFilesSelected(collected);
      }
      return;
    }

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

  const stateClasses = isDisabled
    ? "cursor-not-allowed border-white/[0.06] bg-white/[0.01] opacity-50"
    : isDragging
      ? "cursor-copy border-indigo-400/70 bg-indigo-500/[0.07]"
      : "cursor-pointer border-white/[0.1] bg-white/[0.015] hover:border-indigo-400/40 focus-visible:border-indigo-400/70 focus-visible:ring-4 focus-visible:ring-indigo-500/15";

  return (
    <div
      role="button"
      tabIndex={isDisabled ? -1 : 0}
      aria-disabled={isDisabled}
      aria-label="Select files to send"
      onClick={openPicker}
      onKeyDown={handleKeyDown}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative isolate flex flex-col items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed px-6 py-12 text-center outline-none transition-all duration-300 sm:py-16 ${stateClasses}`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        onChange={handleInputChange}
        className="hidden"
        disabled={isDisabled}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={handleInputChange}
        className="hidden"
        disabled={isDisabled}
      />

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(99,102,241,0.2),transparent_65%)] transition-opacity duration-300 ${
          isDragging ? "opacity-100" : "opacity-0 group-hover:opacity-60"
        }`}
      />

      <span className="relative mb-5 flex h-16 w-16 items-center justify-center">
        {isDragging ? (
          <span className="absolute inset-0 rounded-2xl border border-indigo-300/60 motion-safe:animate-pulse-ring" />
        ) : null}
        <span
          className={`relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow ring-1 ring-white/20 transition-transform duration-300 ${
            isDragging ? "-rotate-6 scale-110" : "group-hover:-translate-y-1"
          }`}
        >
          <UploadCloud className="h-7 w-7" />
        </span>
      </span>

      <h3 className="text-lg font-semibold tracking-tight text-white">
        {isDragging ? "Release to start streaming" : "Drop files here to send"}
      </h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-zinc-400">
        {isConnected
          ? "Files stream instantly over your direct, encrypted connection."
          : "Add files now — they start streaming the moment your peer connects."}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-zinc-200 transition-colors group-hover:border-white/20 group-hover:bg-white/[0.08]">
          <FolderOpen className="h-4 w-4 text-zinc-400" />
          Browse files
        </span>
        <button
          type="button"
          disabled={isDisabled}
          onClick={(e) => {
            e.stopPropagation();
            if (!isDisabled) folderInputRef.current?.click();
          }}
          className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-4 py-2 text-sm font-medium text-indigo-200 transition-colors hover:bg-indigo-500/20 disabled:cursor-not-allowed"
        >
          <FolderUp className="h-4 w-4 text-indigo-300" />
          Browse folder
        </button>
      </div>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-500">
        <span className="inline-flex items-center gap-1.5">
          <InfinityIcon className="h-3.5 w-3.5 text-indigo-300" />
          No size limit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-violet-300" />
          Multiple files
        </span>
        {diskStreamingSupported !== undefined ? (
          <span className="inline-flex items-center gap-1.5">
            {diskStreamingSupported ? (
              <HardDrive className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <MemoryStick className="h-3.5 w-3.5 text-amber-300" />
            )}
            {diskStreamingSupported ? "Saves straight to disk" : "Memory mode · best < 500 MB"}
          </span>
        ) : null}
      </div>
    </div>
  );
};

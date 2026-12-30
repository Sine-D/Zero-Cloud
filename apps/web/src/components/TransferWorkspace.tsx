"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Cpu,
  HardDrive,
  Layers,
  Lock,
  Trash2,
  Zap,
} from "lucide-react";
import {
  formatBytes,
  generateRoomId,
  isValidRoomId,
  type PeerConnectionStatus,
  type TransferProgressSnapshot,
  type TransferStorageMode,
} from "@p2p-share/protocol";
import {
  FileDropzone,
  PeerStatusBadge,
  RoomControls,
  TransferCard,
} from "@p2p-share/ui";
import {
  P2PFileEngine,
  supportsDirectDiskStreaming,
} from "@/lib/p2p";

export function TransferWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomQuery = searchParams.get("room");

  const engineRef = useRef<P2PFileEngine | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [status, setStatus] = useState<PeerConnectionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [transfers, setTransfers] = useState<TransferProgressSnapshot[]>([]);
  const [diskSupported, setDiskSupported] = useState<boolean>(false);
  const [origin, setOrigin] = useState<string>("");

  // Detect browser File System Access API capability on client mount
  useEffect(() => {
    setDiskSupported(supportsDirectDiskStreaming());
    setOrigin(window.location.origin);
  }, []);

  // Instantiate P2P engine once per client lifecycle
  useEffect(() => {
    const engine = new P2PFileEngine({
      onStatusChange: (nextStatus, nextError) => {
        setStatus(nextStatus);
        setErrorMessage(nextError);
      },
      onTransfersChange: (nextTransfers) => {
        setTransfers(nextTransfers);
      },
    });
    engineRef.current = engine;

    return () => {
      engine.disconnect();
      engineRef.current = null;
    };
  }, []);

  // Automatically join room if URL contains valid ?room=<id>
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (roomQuery && isValidRoomId(roomQuery)) {
      if (engine.getRoomId() !== roomQuery) {
        setRoomId(roomQuery);
        engine.connect(roomQuery);
      }
    }
  }, [roomQuery]);

  const joinOrStartRoom = useCallback(
    (targetRoomId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      setRoomId(targetRoomId);
      engine.connect(targetRoomId);
      router.replace(`/?room=${encodeURIComponent(targetRoomId)}`, {
        scroll: false,
      });
    },
    [router]
  );

  const handleCreateRoom = useCallback(() => {
    const newRoomId = generateRoomId();
    joinOrStartRoom(newRoomId);
  }, [joinOrStartRoom]);

  const handleLeaveRoom = useCallback(() => {
    engineRef.current?.disconnect();
    setRoomId(null);
    setTransfers([]);
    router.replace("/", { scroll: false });
  }, [router]);

  const handleFilesSelected = useCallback((files: File[]) => {
    engineRef.current?.enqueueFiles(files);
  }, []);

  const handleCancelTransfer = useCallback((id: string) => {
    void engineRef.current?.cancelTransfer(id);
  }, []);

  const handleAcceptIncoming = useCallback(
    (id: string, mode?: TransferStorageMode) => {
      void engineRef.current?.acceptIncomingTransfer(id, mode);
    },
    []
  );

  const handleClearCompleted = useCallback(() => {
    engineRef.current?.clearCompletedTransfers();
  }, []);

  const shareUrl = useMemo(() => {
    if (!roomId) return null;
    const base = origin || "http://localhost:3000";
    return `${base}/?room=${encodeURIComponent(roomId)}`;
  }, [origin, roomId]);

  const hasCompletedTransfers = useMemo(
    () =>
      transfers.some(
        (t) =>
          t.status === "completed" ||
          t.status === "cancelled" ||
          t.status === "error"
      ),
    [transfers]
  );

  const totalBytesTransferred = useMemo(
    () => transfers.reduce((acc, item) => acc + item.bytesTransferred, 0),
    [transfers]
  );

  return (
    <div className="space-y-6">
      {/* Real-time Connection Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-5 py-3.5 backdrop-blur-md">
        <PeerStatusBadge
          status={status}
          errorMessage={errorMessage}
          diskStreamingSupported={diskSupported}
        />

        {totalBytesTransferred > 0 ? (
          <div className="text-xs font-mono text-zinc-400">
            Session Streamed:{" "}
            <span className="font-semibold text-zinc-200">
              {formatBytes(totalBytesTransferred)}
            </span>{" "}
            <span className="text-emerald-400">(0 B Cloud Storage)</span>
          </div>
        ) : null}
      </div>

      {/* Room Creation / Active Room Link + QR Controls */}
      <RoomControls
        roomId={roomId}
        shareUrl={shareUrl}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={joinOrStartRoom}
        onLeaveRoom={handleLeaveRoom}
      />

      {/* File Dropzone when inside an active room */}
      {roomId ? (
        <FileDropzone
          connectionStatus={status}
          onFilesSelected={handleFilesSelected}
        />
      ) : null}

      {/* Live Transfer Queue */}
      {transfers.length > 0 ? (
        <section aria-label="File Transfers" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              Transfer Queue ({transfers.length})
            </h3>
            {hasCompletedTransfers ? (
              <button
                type="button"
                onClick={handleClearCompleted}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear finished
              </button>
            ) : null}
          </div>

          <div className="space-y-3">
            {transfers.map((transfer) => (
              <TransferCard
                key={transfer.id}
                transfer={transfer}
                diskStreamingSupported={diskSupported}
                onCancel={handleCancelTransfer}
                onAcceptIncoming={handleAcceptIncoming}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Architectural Highlights Grid (shown when idle) */}
      {!roomId ? (
        <section className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/35 p-4">
            <Zap className="h-5 w-5 text-indigo-400" />
            <h3 className="mt-2.5 text-sm font-semibold text-zinc-200">
              Zero Cloud Bottleneck
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Files stream directly peer-to-peer at local LAN or ISP line speed
              with $0 S3/bucket costs.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/35 p-4">
            <HardDrive className="h-5 w-5 text-emerald-400" />
            <h3 className="mt-2.5 text-sm font-semibold text-zinc-200">
              Direct Disk Streaming
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Incoming 64KB chunks write straight to disk via{" "}
              <code className="font-mono text-zinc-300">
                FileSystemWritableFileStream
              </code>{" "}
              without RAM spikes.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/35 p-4">
            <Cpu className="h-5 w-5 text-sky-400" />
            <h3 className="mt-2.5 text-sm font-semibold text-zinc-200">
              SCTP Backpressure
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Deterministic 4MB send ceiling &amp; 512KB{" "}
              <code className="font-mono text-zinc-300">bufferedamountlow</code>{" "}
              flow control for 10GB+ 4K videos.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/35 p-4">
            <Lock className="h-5 w-5 text-amber-400" />
            <h3 className="mt-2.5 text-sm font-semibold text-zinc-200">
              End-to-End DTLS 1.3
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Mandatory WebRTC encryption. Signaling relays only ephemeral SDP
              &amp; ICE metadata in memory.
            </p>
          </div>
        </section>
      ) : null}

      {/* Cross-Platform Compatibility Banner */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/60 bg-zinc-900/30 px-4 py-3 text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-indigo-400" />
          <span>
            Compatible across <strong className="text-zinc-200">Web Browser</strong>{" "}
            and <strong className="text-zinc-200">Tauri v2 Desktop Companion</strong>{" "}
            using the shared <code className="font-mono text-zinc-300">@p2p-share/protocol</code>{" "}
            wire protocol.
          </span>
        </div>
      </div>
    </div>
  );
}

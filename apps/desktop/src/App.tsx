import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Laptop, Radio, Server, Trash2 } from "lucide-react";
import {
  formatBytes,
  generateRoomId,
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
  DesktopP2PEngine,
  supportsDesktopDiskStreaming,
} from "./lib/p2p";

interface DesktopRuntimeInfo {
  os: string;
  arch: string;
  version: string;
}

const DEFAULT_SIGNALING_URL =
  import.meta.env.VITE_SIGNALING_URL ?? "ws://localhost:8080";
const DEFAULT_WEB_ORIGIN =
  import.meta.env.VITE_WEB_APP_URL ?? "http://localhost:3000";

export function App() {
  const engineRef = useRef<DesktopP2PEngine | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [status, setStatus] = useState<PeerConnectionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [transfers, setTransfers] = useState<TransferProgressSnapshot[]>([]);
  const [signalingUrl, setSignalingUrl] = useState<string>(DEFAULT_SIGNALING_URL);
  const [runtimeInfo, setRuntimeInfo] = useState<DesktopRuntimeInfo | null>(null);
  const [diskSupported, setDiskSupported] = useState<boolean>(false);

  useEffect(() => {
    setDiskSupported(supportsDesktopDiskStreaming());

    // Query Tauri Rust shell metadata when running inside native Tauri window
    const isTauri =
      typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (isTauri) {
      void invoke<DesktopRuntimeInfo>("get_desktop_runtime")
        .then((info) => setRuntimeInfo(info))
        .catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const engine = new DesktopP2PEngine({
      signalingUrl: DEFAULT_SIGNALING_URL,
      onStatusChange: (nextStatus, nextErr) => {
        setStatus(nextStatus);
        setErrorMessage(nextErr);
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

  const handleCreateRoom = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setSignalingUrl(signalingUrl);
    const id = generateRoomId();
    setRoomId(id);
    engine.connect(id);
  }, [signalingUrl]);

  const handleJoinRoom = useCallback(
    (targetRoomId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.setSignalingUrl(signalingUrl);
      setRoomId(targetRoomId);
      engine.connect(targetRoomId);
    },
    [signalingUrl]
  );

  const handleLeaveRoom = useCallback(() => {
    engineRef.current?.disconnect();
    setRoomId(null);
    setTransfers([]);
  }, []);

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
    const base = DEFAULT_WEB_ORIGIN.replace(/\/$/, "");
    return `${base}/?room=${encodeURIComponent(roomId)}`;
  }, [roomId]);

  const totalBytes = useMemo(
    () => transfers.reduce((sum, item) => sum + item.bytesTransferred, 0),
    [transfers]
  );

  const hasFinished = useMemo(
    () =>
      transfers.some(
        (t) =>
          t.status === "completed" ||
          t.status === "cancelled" ||
          t.status === "error"
      ),
    [transfers]
  );

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-zinc-950 text-zinc-100">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-36 left-1/2 h-[420px] w-[700px] -translate-x-1/2 rounded-full bg-indigo-600/10 blur-[120px]" />
      </div>

      <main className="relative z-10 mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-5 py-7">
        <div className="space-y-6">
          {/* Desktop Window Header */}
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/40 bg-indigo-500/15">
                <Radio className="h-5 w-5 text-indigo-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-zinc-100">
                    ZeroCloud <span className="text-indigo-400">Desktop</span>
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                    <Laptop className="h-3 w-3 text-indigo-400" />
                    {runtimeInfo
                      ? `Tauri v2 · ${runtimeInfo.os}/${runtimeInfo.arch}`
                      : "Tauri v2 Companion"}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Interoperable with Web Browser peers over shared WebRTC protocol
                </p>
              </div>
            </div>

            {/* Editable Signaling Endpoint when not in an active room */}
            <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-1.5">
              <Server className="h-3.5 w-3.5 text-zinc-400" />
              <label htmlFor="signaling-url" className="text-[11px] text-zinc-400">
                Signaling:
              </label>
              <input
                id="signaling-url"
                type="text"
                disabled={Boolean(roomId)}
                value={signalingUrl}
                onChange={(e) => setSignalingUrl(e.target.value)}
                className="w-44 bg-transparent font-mono text-xs text-zinc-200 outline-none disabled:opacity-60"
              />
            </div>
          </header>

          {/* Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-5 py-3.5">
            <PeerStatusBadge
              status={status}
              errorMessage={errorMessage}
              diskStreamingSupported={diskSupported}
            />

            {totalBytes > 0 ? (
              <div className="font-mono text-xs text-zinc-400">
                Streamed:{" "}
                <span className="font-semibold text-zinc-200">
                  {formatBytes(totalBytes)}
                </span>
              </div>
            ) : null}
          </div>

          {/* Shared UI Room Controls */}
          <RoomControls
            roomId={roomId}
            shareUrl={shareUrl}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
          />

          {/* Shared UI Multi-File Dropzone */}
          {roomId ? (
            <FileDropzone
              connectionStatus={status}
              onFilesSelected={handleFilesSelected}
            />
          ) : null}

          {/* Shared UI Live Transfer Cards */}
          {transfers.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  Transfers ({transfers.length})
                </h3>
                {hasFinished ? (
                  <button
                    type="button"
                    onClick={handleClearCompleted}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear finished
                  </button>
                ) : null}
              </div>

              <div className="space-y-3">
                {transfers.map((item) => (
                  <TransferCard
                    key={item.id}
                    transfer={item}
                    diskStreamingSupported={diskSupported}
                    onCancel={handleCancelTransfer}
                    onAcceptIncoming={handleAcceptIncoming}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <footer className="mt-10 border-t border-zinc-900 pt-4 text-center text-xs text-zinc-500">
          ZeroCloud P2P Desktop Companion · Powered by Tauri v2, Rust, React &amp;{" "}
          <code className="font-mono">@p2p-share/protocol</code>
        </footer>
      </main>
    </div>
  );
}

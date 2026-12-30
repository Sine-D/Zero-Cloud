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
  parseSignalingMessage,
  serializeSignalingMessage,
  type InviteReceivedSignalingMessage,
  type OnlineUserSummary,
  type PeerConnectionStatus,
  type TransferProgressSnapshot,
  type TransferStorageMode,
} from "@p2p-share/protocol";
import {
  AuthPanel,
  FileDropzone,
  OnlineUsersPanel,
  PeerStatusBadge,
  RoomControls,
  TransferCard,
  type AuthUser,
} from "@p2p-share/ui";
import {
  P2PFileEngine,
  supportsDirectDiskStreaming,
} from "@/lib/p2p";

const TOKEN_STORAGE_KEY = "zerocloud_auth_token";

function getSignalingHttpBase(): string {
  const wsUrl = process.env.NEXT_PUBLIC_SIGNALING_URL ?? "ws://localhost:8080";
  return wsUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/$/, "");
}

export function TransferWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomQuery = searchParams.get("room");

  const engineRef = useRef<P2PFileEngine | null>(null);
  const presenceWsRef = useRef<WebSocket | null>(null);

  const [roomId, setRoomId] = useState<string | null>(null);
  const [status, setStatus] = useState<PeerConnectionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [transfers, setTransfers] = useState<TransferProgressSnapshot[]>([]);
  const [diskSupported, setDiskSupported] = useState<boolean>(false);
  const [origin, setOrigin] = useState<string>("");

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserSummary[]>([]);
  const [pendingInvite, setPendingInvite] =
    useState<InviteReceivedSignalingMessage | null>(null);

  // Detect browser File System Access API capability & restore saved auth session
  useEffect(() => {
    setDiskSupported(supportsDirectDiskStreaming());
    setOrigin(window.location.origin);

    const savedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (savedToken) {
      setAuthToken(savedToken);
      void fetch(`${getSignalingHttpBase()}/api/auth/me`, {
        headers: { Authorization: `Bearer ${savedToken}` },
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("Session expired");
          const data = (await res.json()) as { user: AuthUser };
          setAuthUser(data.user);
        })
        .catch(() => {
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
          setAuthToken(null);
          setAuthUser(null);
        });
    }
  }, []);

  // Maintain presence WebSocket when signed in for online peer discovery & direct invites
  useEffect(() => {
    if (!authToken || !authUser) {
      if (presenceWsRef.current) {
        presenceWsRef.current.close();
        presenceWsRef.current = null;
      }
      setOnlineUsers([]);
      return;
    }

    const wsUrl = process.env.NEXT_PUBLIC_SIGNALING_URL ?? "ws://localhost:8080";
    const ws = new WebSocket(wsUrl);
    presenceWsRef.current = ws;

    ws.onopen = () => {
      ws.send(serializeSignalingMessage({ type: "auth", token: authToken }));
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      const msg = parseSignalingMessage(event.data);
      if (!msg) return;
      if (msg.type === "online-users") {
        setOnlineUsers(msg.users);
      } else if (msg.type === "invite-received") {
        setPendingInvite(msg);
      }
    };

    return () => {
      ws.close();
      if (presenceWsRef.current === ws) {
        presenceWsRef.current = null;
      }
    };
  }, [authToken, authUser]);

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

  const handleLogin = useCallback(async (identifier: string, password: string) => {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch(`${getSignalingHttpBase()}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error ?? "Login failed.");
      }
      window.localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setAuthToken(data.token);
      setAuthUser(data.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setAuthSubmitting(false);
    }
  }, []);

  const handleRegister = useCallback(
    async (username: string, email: string, password: string) => {
      setAuthSubmitting(true);
      setAuthError(null);
      try {
        const res = await fetch(`${getSignalingHttpBase()}/api/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, email, password }),
        });
        const data = (await res.json()) as {
          user?: AuthUser;
          token?: string;
          error?: string;
        };
        if (!res.ok || !data.user || !data.token) {
          throw new Error(data.error ?? "Registration failed.");
        }
        window.localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
        setAuthToken(data.token);
        setAuthUser(data.user);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : "Registration failed."
        );
      } finally {
        setAuthSubmitting(false);
      }
    },
    []
  );

  const handleLogout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken(null);
    setAuthUser(null);
    setPendingInvite(null);
  }, []);

  const handleSendDirectInvite = useCallback(
    (targetUserId: string) => {
      const targetRoomId = roomId ?? generateRoomId();
      if (!roomId) {
        joinOrStartRoom(targetRoomId);
      }
      const ws = presenceWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          serializeSignalingMessage({
            type: "send-invite",
            targetUserId,
            roomId: targetRoomId,
          })
        );
      }
    },
    [roomId, joinOrStartRoom]
  );

  const handleAcceptInvite = useCallback(() => {
    if (!pendingInvite) return;
    const targetRoomId = pendingInvite.roomId;
    setPendingInvite(null);
    joinOrStartRoom(targetRoomId);
  }, [pendingInvite, joinOrStartRoom]);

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

      {/* Incoming Direct P2P Invite Banner */}
      {pendingInvite ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/40 bg-indigo-950/40 px-5 py-3.5 shadow-lg shadow-indigo-500/10">
          <p className="text-xs text-zinc-100">
            <strong className="text-indigo-300">
              @{pendingInvite.fromUsername}
            </strong>{" "}
            wants to send you files directly in room{" "}
            <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-indigo-300">
              {pendingInvite.roomId}
            </code>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAcceptInvite}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Accept &amp; Connect
            </button>
            <button
              type="button"
              onClick={() => setPendingInvite(null)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Decline
            </button>
          </div>
        </div>
      ) : null}

      {/* MongoDB Account Auth & Online Peers Discovery */}
      <AuthPanel
        user={authUser}
        isSubmitting={authSubmitting}
        errorMessage={authError}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onLogout={handleLogout}
      />

      {authUser ? (
        <OnlineUsersPanel
          currentUserId={authUser.userId}
          users={onlineUsers}
          onSendDirectInvite={handleSendDirectInvite}
        />
      ) : null}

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

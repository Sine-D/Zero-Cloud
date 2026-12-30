import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Laptop, Radio, Server, Trash2 } from "lucide-react";
import {
  formatBytes,
  generateRoomId,
  parseSignalingMessage,
  serializeSignalingMessage,
  type InviteReceivedSignalingMessage,
  type OnlineUserSummary,
  type PeerConnectionStatus,
  type TransferProgressSnapshot,
  type TransferStorageMode,
} from "@p2p-share/protocol";
import {
  AccountMenu,
  AuthPanel,
  FileDropzone,
  InviteToast,
  OnlineUsersPanel,
  PeerStatusBadge,
  RoomControls,
  TransferCard,
  type AuthMode,
  type AuthUser,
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
const TOKEN_STORAGE_KEY = "zerocloud_desktop_auth_token";

function toHttpBase(wsUrl: string): string {
  return wsUrl
    .trim()
    .replace(/^wss:/, "https:")
    .replace(/^ws:/, "http:")
    .replace(/\/$/, "");
}

export function App() {
  const engineRef = useRef<DesktopP2PEngine | null>(null);
  const presenceWsRef = useRef<WebSocket | null>(null);

  const [roomId, setRoomId] = useState<string | null>(null);
  const [status, setStatus] = useState<PeerConnectionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [transfers, setTransfers] = useState<TransferProgressSnapshot[]>([]);
  const [signalingUrl, setSignalingUrl] = useState<string>(DEFAULT_SIGNALING_URL);
  const [runtimeInfo, setRuntimeInfo] = useState<DesktopRuntimeInfo | null>(null);
  const [diskSupported, setDiskSupported] = useState<boolean>(false);

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserSummary[]>([]);
  const [recentlyInvitedUserId, setRecentlyInvitedUserId] = useState<string | null>(null);
  const [pendingInvite, setPendingInvite] =
    useState<InviteReceivedSignalingMessage | null>(null);

  useEffect(() => {
    setDiskSupported(supportsDesktopDiskStreaming());

    const isTauri =
      typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (isTauri) {
      void invoke<DesktopRuntimeInfo>("get_desktop_runtime")
        .then((info) => setRuntimeInfo(info))
        .catch(() => undefined);
    }

    const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (saved) {
      setAuthToken(saved);
      void fetch(`${toHttpBase(DEFAULT_SIGNALING_URL)}/api/auth/me`, {
        headers: { Authorization: `Bearer ${saved}` },
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("Expired");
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

  useEffect(() => {
    if (!authToken || !authUser) {
      presenceWsRef.current?.close();
      presenceWsRef.current = null;
      setOnlineUsers([]);
      return;
    }

    const ws = new WebSocket(signalingUrl);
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
  }, [authToken, authUser, signalingUrl]);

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

  const handleCreateRoom = useCallback(() => {
    handleJoinRoom(generateRoomId());
  }, [handleJoinRoom]);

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

  const openAuthModal = useCallback((mode: AuthMode) => {
    setAuthError(null);
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  const handleLogin = useCallback(
    async (identifier: string, password: string) => {
      setAuthSubmitting(true);
      setAuthError(null);
      try {
        const res = await fetch(`${toHttpBase(signalingUrl)}/api/auth/login`, {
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
        setAuthOpen(false);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : "Login failed.");
      } finally {
        setAuthSubmitting(false);
      }
    },
    [signalingUrl]
  );

  const handleRegister = useCallback(
    async (username: string, email: string, password: string) => {
      setAuthSubmitting(true);
      setAuthError(null);
      try {
        const res = await fetch(
          `${toHttpBase(signalingUrl)}/api/auth/register`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, email, password }),
          }
        );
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
        setAuthOpen(false);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : "Registration failed."
        );
      } finally {
        setAuthSubmitting(false);
      }
    },
    [signalingUrl]
  );

  const handleLogout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken(null);
    setAuthUser(null);
    setPendingInvite(null);
  }, []);

  const handleSendDirectInvite = useCallback(
    (targetUserId: string) => {
      const targetRoom = roomId ?? generateRoomId();
      if (!roomId) {
        handleJoinRoom(targetRoom);
      }
      const ws = presenceWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          serializeSignalingMessage({
            type: "send-invite",
            targetUserId,
            roomId: targetRoom,
          })
        );
        setRecentlyInvitedUserId(targetUserId);
        setTimeout(() => {
          setRecentlyInvitedUserId((prev) =>
            prev === targetUserId ? null : prev
          );
        }, 2500);
      }
    },
    [roomId, handleJoinRoom]
  );

  const handleAcceptInvite = useCallback(() => {
    if (!pendingInvite) return;
    const nextRoom = pendingInvite.roomId;
    setPendingInvite(null);
    handleJoinRoom(nextRoom);
  }, [pendingInvite, handleJoinRoom]);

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
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[#07070b] text-zinc-100">
      {/* Ambient Aurora + Grid Backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-72 left-1/2 h-[38rem] w-[66rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(99,102,241,0.22),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_50%_at_50%_0%,black,transparent)]" />
      </div>

      {/* Top Glass Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#07070b]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow ring-1 ring-white/20">
              <Radio className="h-4 w-4" />
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-white">
                ZeroCloud
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
                <Laptop className="h-3 w-3 text-indigo-300" />
                {runtimeInfo
                  ? `${runtimeInfo.os}/${runtimeInfo.arch}`
                  : "Desktop"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 md:flex">
              <Server className="h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                disabled={Boolean(roomId)}
                value={signalingUrl}
                onChange={(e) => setSignalingUrl(e.target.value)}
                aria-label="Signaling WebSocket URL"
                className="w-40 bg-transparent font-mono text-xs text-zinc-300 outline-none disabled:opacity-60"
              />
            </div>

            <PeerStatusBadge status={status} variant="compact" />

            {authUser ? (
              <AccountMenu user={authUser} onLogout={handleLogout} />
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.1]"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 space-y-6 px-5 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PeerStatusBadge
            status={status}
            errorMessage={errorMessage}
            diskStreamingSupported={diskSupported}
          />
          {totalBytes > 0 ? (
            <div className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1 font-mono text-xs text-zinc-400">
              Streamed{" "}
              <span className="font-semibold text-white">
                {formatBytes(totalBytes)}
              </span>
            </div>
          ) : null}
        </div>

        <RoomControls
          roomId={roomId}
          shareUrl={shareUrl}
          connectionStatus={status}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
        />

        {authUser ? (
          <OnlineUsersPanel
            currentUserId={authUser.userId}
            users={onlineUsers}
            layout="grid"
            recentlyInvitedUserId={recentlyInvitedUserId}
            onSendDirectInvite={handleSendDirectInvite}
          />
        ) : null}

        {roomId ? (
          <FileDropzone
            connectionStatus={status}
            diskStreamingSupported={diskSupported}
            onFilesSelected={handleFilesSelected}
          />
        ) : null}

        {transfers.length > 0 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
                Transfers ({transfers.length})
              </h3>
              {hasFinished ? (
                <button
                  type="button"
                  onClick={handleClearCompleted}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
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
      </main>

      <footer className="relative z-10 border-t border-white/[0.05] py-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-2.5 px-5 text-center text-xs text-zinc-500">
          <span>ZeroCloud P2P · End-to-end encrypted WebRTC DataChannels</span>
          <p className="text-xs text-zinc-400">
            &copy; {new Date().getFullYear()} ZeroCloud P2P &middot; Design &amp;
            Developed By{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-white to-violet-300 bg-clip-text font-semibold text-transparent">
              Sineth Dinsara
            </span>
          </p>
        </div>
      </footer>

      <AuthPanel
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        initialMode={authMode}
        isSubmitting={authSubmitting}
        errorMessage={authError}
        onLogin={handleLogin}
        onRegister={handleRegister}
      />

      {pendingInvite ? (
        <InviteToast
          fromUsername={pendingInvite.fromUsername}
          roomId={pendingInvite.roomId}
          onAccept={handleAcceptInvite}
          onDecline={() => setPendingInvite(null)}
        />
      ) : null}
    </div>
  );
}

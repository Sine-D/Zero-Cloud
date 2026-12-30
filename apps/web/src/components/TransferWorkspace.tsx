"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Cpu,
  HardDrive,
  Lock,
  Radio,
  ShieldCheck,
  Trash2,
  Users,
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
  P2PFileEngine,
  supportsDirectDiskStreaming,
} from "@/lib/p2p";

const TOKEN_STORAGE_KEY = "zerocloud_auth_token";

function getSignalingHttpBase(): string {
  const wsUrl = process.env.NEXT_PUBLIC_SIGNALING_URL ?? "ws://localhost:8080";
  return wsUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/$/, "");
}

const ARCHITECTURE_PILLARS = [
  {
    icon: Zap,
    tone: "text-indigo-300 bg-indigo-500/10 ring-indigo-400/20",
    title: "Zero Cloud Bottleneck",
    description:
      "Bytes stream straight peer-to-peer at full LAN or ISP line speed — never uploaded to S3 or intermediate buckets.",
  },
  {
    icon: HardDrive,
    tone: "text-emerald-300 bg-emerald-500/10 ring-emerald-400/20",
    title: "Zero-RAM Disk Stream",
    description:
      "Incoming 64 KB chunks flush directly to disk via FileSystemWritableFileStream without bloating browser memory.",
  },
  {
    icon: Cpu,
    tone: "text-sky-300 bg-sky-500/10 ring-sky-400/20",
    title: "4 MB SCTP Backpressure",
    description:
      "Deterministic bufferedAmount flow control pauses above 4 MB and resumes at 512 KB for rock-solid 10GB+ 4K transfers.",
  },
  {
    icon: Lock,
    tone: "text-violet-300 bg-violet-500/10 ring-violet-400/20",
    title: "End-to-End DTLS 1.3",
    description:
      "Mandatory WebRTC transport encryption. Our stateless signaling server relays only SDP & ICE handshake frames.",
  },
] as const;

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
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthMode>("login");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [onlineUsers, setOnlineUsers] = useState<OnlineUserSummary[]>([]);
  const [recentlyInvitedUserId, setRecentlyInvitedUserId] = useState<string | null>(null);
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

  const openAuthModal = useCallback((mode: AuthMode) => {
    setAuthError(null);
    setAuthModalMode(mode);
    setAuthModalOpen(true);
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
      setAuthModalOpen(false);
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
        setAuthModalOpen(false);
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
        setRecentlyInvitedUserId(targetUserId);
        setTimeout(() => {
          setRecentlyInvitedUserId((prev) =>
            prev === targetUserId ? null : prev
          );
        }, 2500);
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
    <div className="flex flex-1 flex-col">
      {/* Top Floating Glass Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#07070b]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={roomId ? handleLeaveRoom : undefined}
            className={`flex items-center gap-3 text-left ${
              roomId ? "cursor-pointer" : "cursor-default"
            }`}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow ring-1 ring-white/20">
              <Radio className="h-4 w-4" />
            </span>
            <span className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-white">
                ZeroCloud
              </span>
              <span className="rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                P2P
              </span>
            </span>
          </button>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <PeerStatusBadge
              status={status}
              diskStreamingSupported={diskSupported}
              variant="compact"
            />

            <div className="hidden h-4 w-px bg-white/10 sm:block" />

            {authUser ? (
              <AccountMenu user={authUser} onLogout={handleLogout} />
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAuthModal("login")}
                  className="rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal("register")}
                  className="hidden rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.1] sm:inline-flex"
                >
                  Create account
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {!roomId ? (
          /* ================================================================
             LANDING / IDLE STATE
             ================================================================ */
          <div className="space-y-10 motion-safe:animate-fade-in-up">
            {/* Editorial Hero */}
            <div className="mx-auto max-w-2xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1 text-xs font-medium text-zinc-300">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Zero Cloud Storage · Direct Device-to-Device</span>
              </div>

              <h1 className="mt-5 bg-gradient-to-b from-white via-white to-zinc-400 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-5xl sm:leading-[1.12]">
                Move 10GB+ files straight between devices.
              </h1>

              <p className="mt-4 text-sm leading-relaxed text-zinc-400 sm:text-base">
                Stream 4K videos and massive archives directly to disk over
                encrypted WebRTC. No cloud uploads, no size caps, and zero
                waiting twice.
              </p>
            </div>

            {/* Unified Create / Join Launch Card */}
            <div className="mx-auto max-w-4xl">
              <RoomControls
                roomId={null}
                shareUrl={null}
                connectionStatus={status}
                onCreateRoom={handleCreateRoom}
                onJoinRoom={joinOrStartRoom}
                onLeaveRoom={handleLeaveRoom}
              />
            </div>

            {/* Online Peers Directory OR Subtle Sign-In Prompt */}
            <div className="mx-auto max-w-4xl">
              {authUser ? (
                <OnlineUsersPanel
                  currentUserId={authUser.userId}
                  users={onlineUsers}
                  layout="grid"
                  recentlyInvitedUserId={recentlyInvitedUserId}
                  onSendDirectInvite={handleSendDirectInvite}
                />
              ) : (
                <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-white/[0.07] bg-white/[0.02] px-6 py-5 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-300 ring-1 ring-inset ring-indigo-400/20">
                      <Users className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Send directly to online contacts
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Sign in to discover online peers and trigger instant
                        in-app file invites without copying links.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openAuthModal("login")}
                    className="group inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.1]"
                  >
                    Sign in to directory
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Architectural Pillars Bento Grid */}
            <section
              aria-label="System Architecture Highlights"
              className="mx-auto grid max-w-5xl gap-3.5 pt-2 sm:grid-cols-2 lg:grid-cols-4"
            >
              {ARCHITECTURE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.015] p-5 transition-colors hover:border-white/[0.12] hover:bg-white/[0.03]"
                  >
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ring-1 ring-inset ${pillar.tone}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <h3 className="mt-4 text-sm font-semibold text-white">
                      {pillar.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      {pillar.description}
                    </p>
                  </div>
                );
              })}
            </section>
          </div>
        ) : (
          /* ================================================================
             ACTIVE ROOM TRANSFER STUDIO
             ================================================================ */
          <div className="mx-auto max-w-5xl space-y-6 motion-safe:animate-fade-in-up">
            {/* Detailed status pills + error banner */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <PeerStatusBadge
                status={status}
                errorMessage={errorMessage}
                diskStreamingSupported={diskSupported}
              />

              {totalBytesTransferred > 0 ? (
                <div className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1 font-mono text-xs text-zinc-400">
                  Streamed{" "}
                  <span className="font-semibold text-white">
                    {formatBytes(totalBytesTransferred)}
                  </span>{" "}
                  <span className="text-emerald-300">· $0 cloud</span>
                </div>
              ) : null}
            </div>

            <div
              className={`grid gap-6 ${
                authUser ? "lg:grid-cols-12" : "mx-auto max-w-3xl"
              }`}
            >
              <div className={`space-y-6 ${authUser ? "lg:col-span-7" : ""}`}>
                <RoomControls
                  roomId={roomId}
                  shareUrl={shareUrl}
                  connectionStatus={status}
                  onCreateRoom={handleCreateRoom}
                  onJoinRoom={joinOrStartRoom}
                  onLeaveRoom={handleLeaveRoom}
                />

                <FileDropzone
                  connectionStatus={status}
                  diskStreamingSupported={diskSupported}
                  onFilesSelected={handleFilesSelected}
                />
              </div>

              {authUser ? (
                <div className="lg:col-span-5">
                  <OnlineUsersPanel
                    currentUserId={authUser.userId}
                    users={onlineUsers}
                    layout="list"
                    actionLabel="Invite"
                    recentlyInvitedUserId={recentlyInvitedUserId}
                    onSendDirectInvite={handleSendDirectInvite}
                  />
                </div>
              ) : null}
            </div>

            {/* Live Transfer Queue */}
            {transfers.length > 0 ? (
              <section aria-label="File Transfers" className="space-y-3 pt-2">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
                      Transfers
                    </h3>
                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-300">
                      {transfers.length}
                    </span>
                  </div>

                  {hasCompletedTransfers ? (
                    <button
                      type="button"
                      onClick={handleClearCompleted}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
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
          </div>
        )}
      </main>

      {/* Subtle Minimal Footer */}
      <footer className="border-t border-white/[0.05] py-7">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 text-xs text-zinc-500 sm:px-6 lg:px-8">
          <div className="flex w-full flex-col items-center justify-between gap-2 sm:flex-row">
            <span>ZeroCloud P2P · End-to-end encrypted WebRTC DataChannels</span>
            <span>Compatible with Web Browser &amp; Tauri v2 Desktop</span>
          </div>
          <div className="h-px w-full max-w-xs bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />
          <p className="text-center text-xs text-zinc-400">
            &copy; <span suppressHydrationWarning>{new Date().getFullYear()}</span>{" "}
            ZeroCloud P2P &middot; Design &amp; Developed By{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-white to-violet-300 bg-clip-text font-semibold text-transparent">
              Sineth Dinsara
            </span>
          </p>
        </div>
      </footer>

      {/* Sign In / Sign Up Native Dialog Modal */}
      <AuthPanel
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalMode}
        isSubmitting={authSubmitting}
        errorMessage={authError}
        onLogin={handleLogin}
        onRegister={handleRegister}
      />

      {/* Incoming Peer Invite Floating Toast */}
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

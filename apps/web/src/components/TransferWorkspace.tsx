"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  Download,
  Radio,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import {
  formatBytes,
  generateRoomId,
  isValidRoomId,
  parseSignalingMessage,
  serializeSignalingMessage,
  type InviteReceivedSignalingMessage,
  type PeerConnectionStatus,
  type TransferProgressSnapshot,
  type TransferStorageMode,
} from "@p2p-share/protocol";
import {
  AccountMenu,
  AuthPanel,
  BackpressureChipIcon,
  CreatorCreditFooter,
  DiskStreamIcon,
  FileDropzone,
  InviteToast,
  NotificationBell,
  OnlineUsersPanel,
  PeerStatusBadge,
  RoomControls,
  ShieldLockIcon,
  SpeedBoltIcon,
  TransferCard,
  type AuthMode,
  type AuthUser,
  type IncomingInviteNotification,
  type InvitedPeerStatus,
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
    icon: SpeedBoltIcon,
    tone: "text-indigo-300 bg-indigo-500/10 ring-indigo-400/20",
    title: "Direct & Fast",
    description:
      "Files go straight from your device to your peer at full Wi-Fi or internet speed — no waiting for cloud uploads.",
  },
  {
    icon: DiskStreamIcon,
    tone: "text-emerald-300 bg-emerald-500/10 ring-emerald-400/20",
    title: "Saves Straight to Disk",
    description:
      "Received files write directly to your storage as they arrive, keeping your browser fast and memory free.",
  },
  {
    icon: BackpressureChipIcon,
    tone: "text-sky-300 bg-sky-500/10 ring-sky-400/20",
    title: "Built for 10GB+ Files",
    description:
      "Send full 4K videos, project folders, and huge archives smoothly without browser crashes or file size limits.",
  },
  {
    icon: ShieldLockIcon,
    tone: "text-violet-300 bg-violet-500/10 ring-violet-400/20",
    title: "Private & Encrypted",
    description:
      "Every transfer is end-to-end encrypted between you and your receiver. Nothing is ever saved on any server.",
  },
] as const;

export function TransferWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomQuery = searchParams.get("room");

  const engineRef = useRef<P2PFileEngine | null>(null);
  const presenceWsRef = useRef<WebSocket | null>(null);

  const [roomId, setRoomId] = useState<string | null>(null);
  const [roomRole, setRoomRole] = useState<"sender" | "receiver">("sender");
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

  const [inviteFeedback, setInviteFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [invitedPeers, setInvitedPeers] = useState<InvitedPeerStatus[]>([]);
  const [notifications, setNotifications] = useState<
    IncomingInviteNotification[]
  >([]);
  const [pendingInvite, setPendingInvite] =
    useState<InviteReceivedSignalingMessage | null>(null);

  // Detect browser File System Access API capability, pre-warm backend & restore auth session
  useEffect(() => {
    setDiskSupported(supportsDirectDiskStreaming());
    setOrigin(window.location.origin);

    // Pre-warm signaling server TLS/connection on page load
    void fetch(`${getSignalingHttpBase()}/health`, { keepalive: true }).catch(
      () => undefined
    );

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
      if (msg.type === "invite-sent") {
        toast.success(`Invite sent to @${msg.targetUsername}`);
        setInviteFeedback({
          type: "success",
          message: `Invite sent to @${msg.targetUsername}!`,
        });
        setInvitedPeers((prev) =>
          prev.some(
            (p) => p.username.toLowerCase() === msg.targetUsername.toLowerCase()
          )
            ? prev
            : [...prev, { username: msg.targetUsername, state: "pending" }]
        );
        if (engineRef.current?.getRoomId() !== msg.roomId) {
          joinOrStartRoom(msg.roomId, "sender");
        }
      } else if (msg.type === "invite-accepted") {
        setInvitedPeers((prev) =>
          prev.map((p) =>
            p.username.toLowerCase() === msg.username.toLowerCase()
              ? { ...p, state: status === "connected" ? "connected" : "accepted" }
              : p
          )
        );
      } else if (msg.type === "error") {
        setInviteFeedback({
          type: "error",
          message: msg.message,
        });
      } else if (msg.type === "invite-received") {
        toast.info(`@${msg.fromUsername} wants to send you files`);
        setPendingInvite(msg);
        setNotifications((prev) => [
          {
            id: `${msg.fromUserId}-${msg.roomId}-${Date.now()}`,
            fromUserId: msg.fromUserId,
            fromUsername: msg.fromUsername,
            roomId: msg.roomId,
            receivedAt: Date.now(),
          },
          ...prev.filter((n) => n.roomId !== msg.roomId),
        ]);
      }
    };

    return () => {
      ws.close();
      if (presenceWsRef.current === ws) {
        presenceWsRef.current = null;
      }
    };
  }, [authToken, authUser]);

  // Promote accepted peers to "connected" once WebRTC DataChannel opens
  useEffect(() => {
    if (status === "connected") {
      setInvitedPeers((prev) =>
        prev.map((p) =>
          p.state === "accepted" ? { ...p, state: "connected" } : p
        )
      );
    }
  }, [status]);

  // Instantiate P2P engine once per client lifecycle
  useEffect(() => {
    const engine = new P2PFileEngine({
      onStatusChange: (nextStatus, nextError) => {
        setStatus(nextStatus);
        setErrorMessage(nextError);
        if (nextStatus === "connected") {
          toast.success("Direct P2P connection established");
        } else if (nextStatus === "error" && nextError) {
          toast.error(nextError);
        }
      },
      onTransfersChange: (nextTransfers) => {
        setTransfers(nextTransfers);
      },
      onInviteAccepted: (acceptedUsername) => {
        setInvitedPeers((prev) =>
          prev.map((p) =>
            p.username.toLowerCase() === acceptedUsername.toLowerCase()
              ? { ...p, state: "accepted" }
              : p
          )
        );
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
        const savedRole = window.sessionStorage.getItem(
          `zerocloud_room_role_${roomQuery}`
        );
        setRoomRole(savedRole === "sender" ? "sender" : "receiver");
        setRoomId(roomQuery);
        engine.connect(roomQuery);
      }
    }
  }, [roomQuery]);

  const joinOrStartRoom = useCallback(
    (targetRoomId: string, role: "sender" | "receiver" = "receiver") => {
      const engine = engineRef.current;
      if (!engine) return;
      window.sessionStorage.setItem(`zerocloud_room_role_${targetRoomId}`, role);
      setRoomRole(role);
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
    joinOrStartRoom(newRoomId, "sender");
  }, [joinOrStartRoom]);

  const handleCheckUser = useCallback(async (identifier: string) => {
    const res = await fetch(
      `${getSignalingHttpBase()}/api/users/check?identifier=${encodeURIComponent(identifier)}`
    );
    return (await res.json()) as {
      status: "online" | "offline" | "not_found";
      username?: string;
    };
  }, []);

  const handleLeaveRoom = useCallback(() => {
    engineRef.current?.disconnect();
    setRoomId(null);
    setTransfers([]);
    setInvitedPeers([]);
    setInviteFeedback(null);
    router.replace("/", { scroll: false });
  }, [router]);

  const handleFilesSelected = useCallback((files: File[]) => {
    engineRef.current?.enqueueFiles(files);
  }, []);

  const handleCancelTransfer = useCallback((id: string) => {
    void engineRef.current?.cancelTransfer(id);
  }, []);

  const handlePauseTransfer = useCallback((id: string) => {
    engineRef.current?.pauseTransfer(id);
  }, []);

  const handleResumeTransfer = useCallback((id: string) => {
    engineRef.current?.resumeTransfer(id);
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

  const handleExportTelemetry = useCallback(() => {
    const csv = engineRef.current?.exportTelemetryCsv();
    if (!csv) return;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `zerocloud-telemetry-${Date.now()}.csv`;
    a.click();
    toast.success("Telemetry CSV exported");
    setTimeout(() => URL.revokeObjectURL(url), 5000);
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
    (rawTargets: string) => {
      setInviteFeedback(null);
      const targets = rawTargets
        .split(/[\s,]+/)
        .map((t) => t.trim().replace(/^@/, ""))
        .filter(Boolean);

      if (targets.length === 0) return;

      const targetRoomId = roomId ?? generateRoomId();
      const ws = presenceWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        for (const targetUsername of targets) {
          ws.send(
            serializeSignalingMessage({
              type: "send-invite",
              targetUsername,
              roomId: targetRoomId,
            })
          );
        }
      } else {
        setInviteFeedback({
          type: "error",
          message: "Not connected to signaling server yet.",
        });
      }
    },
    [roomId]
  );

  const notifyInviteAccepted = useCallback(
    (targetRoomId: string) => {
      const ws = presenceWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && authUser) {
        ws.send(
          serializeSignalingMessage({
            type: "invite-accepted",
            roomId: targetRoomId,
            username: authUser.username,
          })
        );
      }
    },
    [authUser]
  );

  const handleAcceptInvite = useCallback(() => {
    if (!pendingInvite) return;
    const targetRoomId = pendingInvite.roomId;
    setPendingInvite(null);
    setNotifications((prev) => prev.filter((n) => n.roomId !== targetRoomId));
    notifyInviteAccepted(targetRoomId);
    joinOrStartRoom(targetRoomId, "receiver");
  }, [pendingInvite, joinOrStartRoom, notifyInviteAccepted]);

  const handleAcceptNotification = useCallback(
    (item: IncomingInviteNotification) => {
      setPendingInvite((prev) =>
        prev?.roomId === item.roomId ? null : prev
      );
      setNotifications((prev) => prev.filter((n) => n.id !== item.id));
      notifyInviteAccepted(item.roomId);
      joinOrStartRoom(item.roomId, "receiver");
    },
    [joinOrStartRoom, notifyInviteAccepted]
  );

  const handleDeclineNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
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

  const hasActiveTransfers = useMemo(
    () =>
      transfers.some(
        (t) =>
          t.status === "transferring" ||
          t.status === "paused" ||
          t.status === "awaiting-accept"
      ),
    [transfers]
  );

  // Keep screen awake and warn before closing tab while a transfer is active
  useEffect(() => {
    if (!hasActiveTransfers) return;

    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock) {
      void nav.wakeLock
        .request("screen")
        .then((sentinel) => {
          wakeLock = sentinel;
        })
        .catch(() => undefined);
    }

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (wakeLock) {
        void wakeLock.release().catch(() => undefined);
      }
    };
  }, [hasActiveTransfers]);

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
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] p-1.5">
              <img
                src="/logo.png"
                alt="Zero Cloud"
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-base font-semibold tracking-tight text-white">
              Zero Cloud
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
              <>
                <NotificationBell
                  notifications={notifications}
                  onAccept={handleAcceptNotification}
                  onDecline={handleDeclineNotification}
                />
                <AccountMenu user={authUser} onLogout={handleLogout} />
              </>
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
                Send files of any size. Zero cloud, 100% private.
              </h1>

              <p className="mt-4 text-sm leading-relaxed text-zinc-400 sm:text-base">
                Your files travel straight from your device to your
                receiver&apos;s — encrypted end-to-end, never uploaded or stored
                on any server.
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

            {/* Private Send by @username or email (shown when signed in) */}
            {authUser ? (
              <div className="mx-auto max-w-4xl">
                <OnlineUsersPanel
                  onCheckUser={handleCheckUser}
                  inviteFeedback={inviteFeedback}
                  onSendDirectInvite={handleSendDirectInvite}
                />
              </div>
            ) : null}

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
              <div className={authUser ? "lg:col-span-7" : ""}>
                <RoomControls
                  roomId={roomId}
                  shareUrl={shareUrl}
                  connectionStatus={status}
                  onCreateRoom={handleCreateRoom}
                  onJoinRoom={joinOrStartRoom}
                  onLeaveRoom={handleLeaveRoom}
                />
              </div>

              {authUser ? (
                <div className="lg:col-span-5">
                  <OnlineUsersPanel
                    onCheckUser={handleCheckUser}
                    invitedPeers={invitedPeers}
                    inviteFeedback={inviteFeedback}
                    onSendDirectInvite={handleSendDirectInvite}
                  />
                </div>
              ) : null}
            </div>

            <div className={authUser ? "" : "mx-auto max-w-3xl"}>
              {roomRole === "sender" ? (
                <FileDropzone
                  connectionStatus={status}
                  diskStreamingSupported={diskSupported}
                  onFilesSelected={handleFilesSelected}
                />
              ) : transfers.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-3xl border border-white/[0.08] bg-white/[0.02] px-6 py-12 text-center">
                  <span className="relative flex h-12 w-12 items-center justify-center">
                    {status !== "connected" ? (
                      <span className="absolute inset-0 rounded-full border border-emerald-400/30 motion-safe:animate-pulse-ring" />
                    ) : null}
                    <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/20">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-white">
                    {status === "connected"
                      ? "Connected! Waiting for incoming files…"
                      : "Connecting to sender…"}
                  </h3>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400">
                    When the sender drops a file, you&apos;ll see a prompt right
                    here to save it straight to your disk.
                  </p>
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

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportTelemetry}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
                      title="Export real-time throughput & RAM telemetry CSV for research benchmarks"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Telemetry CSV
                    </button>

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
                </div>

                <div className="space-y-3">
                  {transfers.map((transfer) => (
                    <TransferCard
                      key={transfer.id}
                      transfer={transfer}
                      diskStreamingSupported={diskSupported}
                      onCancel={handleCancelTransfer}
                      onPause={handlePauseTransfer}
                      onResume={handleResumeTransfer}
                      onAcceptIncoming={handleAcceptIncoming}
                    />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </main>

      {/* Minimal Centered Footer with Social Popover */}
      <CreatorCreditFooter />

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

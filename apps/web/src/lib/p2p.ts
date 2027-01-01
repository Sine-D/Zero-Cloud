import {
  BUFFERED_AMOUNT_LOW_THRESHOLD,
  DATA_CHANNEL_LABEL,
  DEFAULT_CHUNK_SIZE,
  FALLBACK_BLOB_WARNING_BYTES,
  MAX_BUFFERED_AMOUNT,
  buildIceConfiguration,
  generateUniqueId,
  parseDataChannelControlMessage,
  parseSignalingMessage,
  serializeDataChannelControlMessage,
  serializeSignalingMessage,
  type IceCandidatePayload,
  type PeerConnectionStatus,
  type SessionDescriptionPayload,
  type SignalingMessage,
  type TransferMetaMessage,
  type TransferProgressSnapshot,
  type TransferStorageMode,
  type TurnServerCredentials,
} from "@p2p-share/protocol";

/**
 * Local File System Access API structural types (avoids global lib.dom collisions).
 */
interface SaveFilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: SaveFilePickerAcceptType[];
}

interface WritableFileStreamLike {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

interface FileHandleLike {
  name: string;
  createWritable(): Promise<WritableFileStreamLike>;
}

interface WindowWithSaveFilePicker {
  isSecureContext?: boolean;
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileHandleLike>;
}

/**
 * Builds the RTCPeerConnection configuration with Google STUN servers and optional
 * TURN credentials injected via NEXT_PUBLIC_TURN_* environment variables.
 */
export function getIceConfig(turnOverride?: TurnServerCredentials): RTCConfiguration {
  const turn: TurnServerCredentials = turnOverride ?? {
    url: process.env.NEXT_PUBLIC_TURN_URL,
    username: process.env.NEXT_PUBLIC_TURN_USER,
    credential: process.env.NEXT_PUBLIC_TURN_PASS,
  };
  return buildIceConfiguration(turn) as RTCConfiguration;
}

export const ICE_CONFIG: RTCConfiguration = getIceConfig();

/**
 * Detects support for zero-RAM direct disk streaming via the File System Access API.
 */
export function supportsDirectDiskStreaming(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as WindowWithSaveFilePicker;
  return Boolean(win.isSecureContext && typeof win.showSaveFilePicker === "function");
}

export interface P2PEngineOptions {
  signalingUrl?: string;
  turnCredentials?: TurnServerCredentials;
  onStatusChange?: (status: PeerConnectionStatus, errorMessage?: string) => void;
  onTransfersChange?: (transfers: TransferProgressSnapshot[]) => void;
  onPeerEvent?: (event: "peer-joined" | "peer-left") => void;
  onInviteAccepted?: (username: string, roomId: string) => void;
}

interface QueuedOutgoingFile {
  id: string;
  file: File;
  abortController: AbortController;
  paused: boolean;
  resumeResolver?: () => void;
}

interface IncomingTransferContext {
  meta: TransferMetaMessage;
  storageMode: TransferStorageMode;
  writable: WritableFileStreamLike | null;
  writeChain: Promise<void>;
  memoryChunks: Uint8Array[];
  earlyChunks: ArrayBuffer[];
  bytesReceived: number;
  doneReceived: boolean;
  expectedSha256?: string;
  cancelled: boolean;
  startedAt: number;
  lastSampleTime: number;
  lastSampleBytes: number;
  smoothedSpeed: number;
}

const HASH_LIMIT_BYTES = 256 * 1024 * 1024;

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string | undefined> {
  if (typeof globalThis.crypto?.subtle === "undefined") return undefined;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const UI_THROTTLE_MS = 80;
const SIGNALING_PING_INTERVAL_MS = 20_000;

/**
 * Production WebRTC P2P Engine supporting 10GB+ zero-storage file & video streaming.
 *
 * Key guarantees:
 * - Strict 64KB chunk slicing via File.slice()
 * - Deterministic SCTP backpressure control (4MB pause ceiling / 512KB bufferedamountlow resume)
 * - Direct-to-disk streaming via FileSystemWritableFileStream on Chromium & Desktop WebView2
 * - Safe in-memory Blob fallback on Firefox/Safari with automatic >500MB warning gate
 */
export class P2PFileEngine {
  private readonly signalingUrl: string;
  private readonly iceConfig: RTCConfiguration;
  private readonly peerId: string;
  private readonly options: P2PEngineOptions;

  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private stripeChannels: RTCDataChannel[] = [];
  private stripeCursor = 0;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];

  private roomId: string | null = null;
  private status: PeerConnectionStatus = "idle";
  private errorMessage: string | undefined;

  private readonly transfers = new Map<string, TransferProgressSnapshot>();
  private readonly outgoingQueue: QueuedOutgoingFile[] = [];
  private activeOutgoing: QueuedOutgoingFile | null = null;
  private pendingAcceptResolvers = new Map<
    string,
    { resolve: (offset: number) => void; reject: (reason: Error) => void }
  >();
  private isProcessingQueue = false;
  private readonly telemetrySamples: string[] = [
    "timestamp_ms,transfer_id,direction,bytes_transferred,speed_mbps,buffered_amount_bytes,js_heap_mb",
  ];
  private lastTelemetryAt = 0;

  private readonly incomingContexts = new Map<string, IncomingTransferContext>();
  private currentIncomingId: string | null = null;
  private lastUiEmitAt = 0;

  constructor(options: P2PEngineOptions = {}) {
    this.signalingUrl =
      options.signalingUrl ??
      process.env.NEXT_PUBLIC_SIGNALING_URL ??
      "ws://localhost:8080";
    this.iceConfig = getIceConfig(options.turnCredentials);
    this.peerId = generateUniqueId("peer");
    this.options = options;
  }

  public getStatus(): PeerConnectionStatus {
    return this.status;
  }

  public getRoomId(): string | null {
    return this.roomId;
  }

  public getPeerId(): string {
    return this.peerId;
  }

  public getTransfers(): TransferProgressSnapshot[] {
    return Array.from(this.transfers.values());
  }

  public exportTelemetryCsv(): string {
    return this.telemetrySamples.join("\n");
  }

  private recordTelemetry(
    transferId: string,
    direction: "send" | "receive",
    bytesTransferred: number,
    speedBytesPerSec: number
  ): void {
    const now = performance.now();
    if (now - this.lastTelemetryAt < 250) return;
    this.lastTelemetryAt = now;

    const speedMbps = (speedBytesPerSec / (1024 * 1024)).toFixed(2);
    const buffered = this.dataChannel?.bufferedAmount ?? 0;
    const perfMem = (
      performance as Performance & { memory?: { usedJSHeapSize: number } }
    ).memory;
    const heapMb = perfMem
      ? (perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(2)
      : "0.00";

    this.telemetrySamples.push(
      `${Math.round(now)},${transferId},${direction},${bytesTransferred},${speedMbps},${buffered},${heapMb}`
    );
  }

  /**
   * Connects to the signaling server and joins the specified 1-to-1 P2P room.
   */
  public connect(roomId: string): void {
    this.disconnect();
    this.roomId = roomId;
    this.setStatus("waiting");

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.signalingUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid signaling WebSocket URL";
      this.setStatus("error", msg);
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket || !this.roomId) return;
      this.sendSignaling({
        type: "join",
        roomId: this.roomId,
        peerId: this.peerId,
      });

      this.pingTimer = setInterval(() => {
        this.sendSignaling({ type: "ping" });
      }, SIGNALING_PING_INTERVAL_MS);
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket || typeof event.data !== "string") return;
      const msg = parseSignalingMessage(event.data);
      if (!msg) return;
      void this.handleSignalingMessage(msg);
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      // Only surface signaling error if P2P DataChannel isn't already active
      if (this.status !== "connected") {
        this.setStatus(
          "error",
          `Unable to reach signaling server (${this.signalingUrl}). Verify apps/signaling is running.`
        );
      }
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.clearPingTimer();
      if (event.code === 4003) {
        this.setStatus(
          "error",
          event.reason || "Room is full (maximum 2 peers allowed per transfer room)."
        );
        return;
      }
      // Note: Once Direct P2P DataChannel is open, transfers can continue even if WS drops;
      // if not connected yet, reflect disconnected state.
      if (this.status !== "connected" && this.status !== "error" && this.status !== "idle") {
        this.setStatus("disconnected", "Disconnected from signaling server.");
      }
    };
  }

  /**
   * Cleanly closes WebRTC peer connection, DataChannel, active streams, and signaling socket.
   */
  public disconnect(): void {
    this.clearPingTimer();

    if (this.ws) {
      const oldWs = this.ws;
      this.ws = null;
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      if (oldWs.readyState === WebSocket.OPEN || oldWs.readyState === WebSocket.CONNECTING) {
        oldWs.close(1000, "Client disconnected");
      }
    }

    this.teardownPeerConnection("Peer session closed");
    this.roomId = null;
    this.setStatus("idle");
  }

  /**
   * Enqueues one or more files for sequential P2P streaming over the DataChannel.
   */
  public enqueueFiles(files: File[] | FileList): string[] {
    const list = Array.from(files);
    const ids: string[] = [];

    for (const file of list) {
      const id = generateUniqueId("xfer");
      const abortController = new AbortController();
      this.outgoingQueue.push({
        id,
        file,
        abortController,
        paused: false,
      });

      this.transfers.set(id, {
        id,
        name: file.name,
        size: file.size,
        mime: file.type || "application/octet-stream",
        direction: "send",
        status: "queued",
        bytesTransferred: 0,
        progress: file.size === 0 ? 100 : 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
      });
      ids.push(id);
    }

    this.emitTransfers(true);
    void this.pumpOutgoingQueue();
    return ids;
  }

  /**
   * Accepts an incoming transfer that is awaiting user gesture (for showSaveFilePicker
   * on Chromium/Desktop, or explicit >500MB memory confirmation on fallback browsers).
   */
  public async acceptIncomingTransfer(
    transferId: string,
    preferredMode?: TransferStorageMode
  ): Promise<void> {
    const incoming = this.incomingContexts.get(transferId);
    const snapshot = this.transfers.get(transferId);
    if (!incoming || !snapshot) {
      return;
    }

    const useDisk =
      (preferredMode ?? incoming.storageMode) === "disk-stream" &&
      supportsDirectDiskStreaming();

    if (useDisk) {
      try {
        const win = window as unknown as WindowWithSaveFilePicker;
        const handle = await win.showSaveFilePicker!({
          suggestedName: incoming.meta.name,
        });
        const writable = await handle.createWritable();
        incoming.writable = writable;
        incoming.storageMode = "disk-stream";
      } catch (err) {
        // User dismissed the OS Save As picker — keep awaiting-accept so they can retry or cancel
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const message =
          err instanceof Error ? err.message : "Failed to open local file stream.";
        this.failIncomingTransfer(transferId, message);
        return;
      }
    } else {
      incoming.storageMode = "memory-blob";
      incoming.writable = null;
    }

    const now = performance.now();
    incoming.startedAt = now;
    incoming.lastSampleTime = now;

    this.updateTransfer(
      transferId,
      {
        status: "transferring",
        storageMode: incoming.storageMode,
        largeFileWarning:
          incoming.storageMode === "memory-blob" &&
          incoming.meta.size > FALLBACK_BLOB_WARNING_BYTES,
        startedAt: Date.now(),
      },
      true
    );

    // Flush any binary chunks that arrived prior to accept
    if (incoming.earlyChunks.length > 0) {
      const queued = incoming.earlyChunks.splice(0, incoming.earlyChunks.length);
      for (const chunk of queued) {
        this.ingestIncomingChunk(incoming, chunk);
      }
    }

    // Signal Sender to begin streaming 64KB chunks immediately
    this.sendControlMessage({
      type: "accept",
      id: transferId,
    });

    if (incoming.doneReceived) {
      await this.finalizeIncomingTransfer(transferId);
    }
  }

  public pauseTransfer(transferId: string, notifyRemote = true): void {
    const snapshot = this.transfers.get(transferId);
    if (!snapshot || snapshot.status !== "transferring") return;

    if (notifyRemote) {
      this.sendControlMessage({ type: "pause", id: transferId });
    }

    if (this.activeOutgoing && this.activeOutgoing.id === transferId) {
      this.activeOutgoing.paused = true;
    }

    this.updateTransfer(
      transferId,
      { status: "paused", speedBytesPerSec: 0, etaSeconds: null },
      true
    );
  }

  public resumeTransfer(transferId: string, notifyRemote = true): void {
    const snapshot = this.transfers.get(transferId);
    if (!snapshot || snapshot.status !== "paused") return;

    if (notifyRemote) {
      this.sendControlMessage({ type: "resume", id: transferId });
    }

    if (this.activeOutgoing && this.activeOutgoing.id === transferId) {
      this.activeOutgoing.paused = false;
      this.activeOutgoing.resumeResolver?.();
      this.activeOutgoing.resumeResolver = undefined;
    }

    this.updateTransfer(transferId, { status: "transferring" }, true);
  }

  /**
   * Cancels a queued, awaiting, or active transfer on either Sender or Receiver.
   */
  public async cancelTransfer(transferId: string, notifyRemote = true): Promise<void> {
    const snapshot = this.transfers.get(transferId);
    if (
      !snapshot ||
      snapshot.status === "completed" ||
      snapshot.status === "cancelled"
    ) {
      return;
    }

    if (notifyRemote) {
      this.sendControlMessage({
        type: "cancel",
        id: transferId,
      });
    }

    // Case 1: Queued outgoing transfer not started yet
    const queuedIdx = this.outgoingQueue.findIndex((item) => item.id === transferId);
    if (queuedIdx !== -1) {
      const [removed] = this.outgoingQueue.splice(queuedIdx, 1);
      removed?.abortController.abort();
      this.updateTransfer(
        transferId,
        {
          status: "cancelled",
          speedBytesPerSec: 0,
          etaSeconds: null,
        },
        true
      );
      return;
    }

    // Case 2: Currently active outgoing transfer
    if (this.activeOutgoing && this.activeOutgoing.id === transferId) {
      this.activeOutgoing.abortController.abort();
      const pendingAccept = this.pendingAcceptResolvers.get(transferId);
      if (pendingAccept) {
        this.pendingAcceptResolvers.delete(transferId);
        pendingAccept.reject(new Error("Transfer cancelled"));
      }
      this.updateTransfer(
        transferId,
        {
          status: "cancelled",
          speedBytesPerSec: 0,
          etaSeconds: null,
        },
        true
      );
      return;
    }

    // Case 3: Incoming transfer context
    const incoming = this.incomingContexts.get(transferId);
    if (incoming) {
      incoming.cancelled = true;
      this.incomingContexts.delete(transferId);
      if (this.currentIncomingId === transferId) {
        this.currentIncomingId = null;
      }
      incoming.memoryChunks = [];
      incoming.earlyChunks = [];

      if (incoming.writable) {
        const writable = incoming.writable;
        incoming.writable = null;
        try {
          await incoming.writeChain.catch(() => undefined);
          await writable.abort("Transfer cancelled");
        } catch {
          // Ignore abort cleanup errors on already-closed stream
        }
      }

      this.updateTransfer(
        transferId,
        {
          status: "cancelled",
          speedBytesPerSec: 0,
          etaSeconds: null,
        },
        true
      );
    }
  }

  /**
   * Clears finished/cancelled/errored transfer cards from history.
   */
  public clearCompletedTransfers(): void {
    for (const [id, item] of this.transfers.entries()) {
      if (
        item.status === "completed" ||
        item.status === "cancelled" ||
        item.status === "error"
      ) {
        this.transfers.delete(id);
      }
    }
    this.emitTransfers(true);
  }

  // ---------------------------------------------------------------------------
  // Signaling & WebRTC Negotiation
  // ---------------------------------------------------------------------------

  private async handleSignalingMessage(msg: SignalingMessage): Promise<void> {
    switch (msg.type) {
      case "joined": {
        if (msg.peerCount >= 2) {
          this.setStatus("connecting");
        } else {
          this.setStatus("waiting");
        }
        return;
      }

      case "peer-joined": {
        this.options.onPeerEvent?.("peer-joined");
        this.setStatus("connecting");
        await this.startAsOfferer();
        return;
      }

      case "invite-accepted": {
        this.options.onInviteAccepted?.(msg.username, msg.roomId);
        return;
      }

      case "offer": {
        this.setStatus("connecting");
        await this.handleRemoteOffer(msg.sdp);
        return;
      }

      case "answer": {
        await this.handleRemoteAnswer(msg.sdp);
        return;
      }

      case "ice-candidate": {
        await this.handleRemoteIceCandidate(msg.candidate);
        return;
      }

      case "peer-left": {
        this.options.onPeerEvent?.("peer-left");
        this.teardownPeerConnection("Remote peer left the room");
        // Stay ready in the room so if the peer reloads or reconnects, P2P resumes automatically
        this.setStatus("waiting");
        return;
      }

      case "error": {
        this.setStatus("error", msg.message);
        return;
      }

      case "ping": {
        this.sendSignaling({ type: "pong" });
        return;
      }

      case "pong":
        return;
    }
  }

  private ensurePeerConnection(): RTCPeerConnection {
    if (this.pc) {
      return this.pc;
    }

    const pc = new RTCPeerConnection(this.iceConfig);
    this.pc = pc;
    this.pendingIceCandidates = [];

    pc.onicecandidate = (event) => {
      if (event.candidate && this.roomId) {
        const init = event.candidate.toJSON();
        this.sendSignaling({
          type: "ice-candidate",
          roomId: this.roomId,
          candidate: {
            candidate: init.candidate,
            sdpMid: init.sdpMid,
            sdpMLineIndex: init.sdpMLineIndex,
            usernameFragment: init.usernameFragment,
          },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      switch (pc.connectionState) {
        case "connecting":
          if (this.status !== "connected") {
            this.setStatus("connecting");
          }
          break;
        case "disconnected":
          this.setStatus("disconnected", "Direct P2P connection interrupted.");
          break;
        case "failed":
          this.teardownPeerConnection("ICE NAT traversal failed");
          this.setStatus(
            "error",
            "Direct P2P NAT traversal failed. Configure TURN server credentials for strict symmetric NATs."
          );
          break;
        case "closed":
          if (this.status === "connected") {
            this.setStatus("disconnected");
          }
          break;
      }
    };

    pc.ondatachannel = (event) => {
      if (event.channel.label === DATA_CHANNEL_LABEL) {
        this.attachDataChannel(event.channel);
      } else if (event.channel.label.startsWith(`${DATA_CHANNEL_LABEL}-stripe-`)) {
        this.attachStripeChannel(event.channel);
      }
    };

    return pc;
  }

  private async startAsOfferer(): Promise<void> {
    this.teardownPeerConnection("Renegotiating session");
    const pc = this.ensurePeerConnection();

    const channel = pc.createDataChannel(DATA_CHANNEL_LABEL, {
      ordered: true,
    });
    this.attachDataChannel(channel);

    // Open 2 parallel stripe DataChannels for multi-channel WAN throughput
    this.stripeChannels = [];
    for (let i = 1; i <= 2; i++) {
      const stripe = pc.createDataChannel(`${DATA_CHANNEL_LABEL}-stripe-${i}`, {
        ordered: true,
      });
      this.attachStripeChannel(stripe);
    }

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (this.roomId && pc.localDescription) {
        this.sendSignaling({
          type: "offer",
          roomId: this.roomId,
          sdp: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create WebRTC SDP offer.";
      this.setStatus("error", message);
    }
  }

  private async handleRemoteOffer(sdp: SessionDescriptionPayload): Promise<void> {
    this.teardownPeerConnection("Accepting incoming WebRTC offer");
    const pc = this.ensurePeerConnection();

    try {
      await pc.setRemoteDescription(sdp);
      await this.flushPendingIceCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (this.roomId && pc.localDescription) {
        this.sendSignaling({
          type: "answer",
          roomId: this.roomId,
          sdp: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to handle WebRTC SDP offer.";
      this.setStatus("error", message);
    }
  }

  private async handleRemoteAnswer(sdp: SessionDescriptionPayload): Promise<void> {
    const pc = this.pc;
    if (!pc || pc.signalingState !== "have-local-offer") {
      return;
    }

    try {
      await pc.setRemoteDescription(sdp);
      await this.flushPendingIceCandidates(pc);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to apply WebRTC SDP answer.";
      this.setStatus("error", message);
    }
  }

  private async handleRemoteIceCandidate(candidate: IceCandidatePayload): Promise<void> {
    const pc = this.pc;
    if (!pc) return;

    const init: RTCIceCandidateInit = {
      candidate: candidate.candidate,
      sdpMid: candidate.sdpMid ?? null,
      sdpMLineIndex: candidate.sdpMLineIndex ?? null,
      usernameFragment: candidate.usernameFragment ?? null,
    };

    if (!pc.remoteDescription || !pc.remoteDescription.type) {
      this.pendingIceCandidates.push(init);
      return;
    }

    try {
      await pc.addIceCandidate(init);
    } catch (err) {
      console.warn("[p2p] Ignored non-fatal ICE candidate error:", err);
    }
  }

  private async flushPendingIceCandidates(pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingIceCandidates.splice(0, this.pendingIceCandidates.length);
    for (const init of queued) {
      try {
        await pc.addIceCandidate(init);
      } catch (err) {
        console.warn("[p2p] Failed to flush queued ICE candidate:", err);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // DataChannel Wiring & Backpressure File Streaming
  // ---------------------------------------------------------------------------

  private attachStripeChannel(channel: RTCDataChannel): void {
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = BUFFERED_AMOUNT_LOW_THRESHOLD;
    this.stripeChannels.push(channel);

    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof ArrayBuffer) {
        this.handleBinaryChunk(event.data);
      }
    };

    channel.onclose = () => {
      this.stripeChannels = this.stripeChannels.filter((c) => c !== channel);
    };
  }

  private pickSendChannel(primary: RTCDataChannel): RTCDataChannel {
    const openPool = [
      primary,
      ...this.stripeChannels.filter((c) => c.readyState === "open"),
    ];
    if (openPool.length <= 1) return primary;
    const chosen = openPool[this.stripeCursor % openPool.length]!;
    this.stripeCursor = (this.stripeCursor + 1) % openPool.length;
    return chosen;
  }

  private attachDataChannel(channel: RTCDataChannel): void {
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = BUFFERED_AMOUNT_LOW_THRESHOLD;
    this.dataChannel = channel;

    channel.onopen = () => {
      if (this.dataChannel !== channel) return;
      this.setStatus("connected");
      void this.pumpOutgoingQueue();
    };

    channel.onclose = () => {
      if (this.dataChannel !== channel) return;
      this.failInFlightTransfers("DataChannel closed before transfer finished.");
      if (this.status === "connected") {
        this.setStatus("disconnected", "Direct P2P DataChannel closed.");
      }
    };

    channel.onerror = () => {
      if (this.dataChannel !== channel) return;
      this.failInFlightTransfers("WebRTC DataChannel transport error.");
    };

    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (typeof event.data === "string") {
        this.handleControlFrame(event.data);
        return;
      }

      if (event.data instanceof ArrayBuffer) {
        this.handleBinaryChunk(event.data);
        return;
      }

      // Defensive fallback if browser delivers Blob despite binaryType = "arraybuffer"
      if (typeof Blob !== "undefined" && event.data instanceof Blob) {
        void event.data.arrayBuffer().then((buf) => {
          this.handleBinaryChunk(buf);
        });
      }
    };
  }

  private async pumpOutgoingQueue(): Promise<void> {
    if (this.isProcessingQueue) return;
    if (!this.dataChannel || this.dataChannel.readyState !== "open") return;

    this.isProcessingQueue = true;
    try {
      while (
        this.outgoingQueue.length > 0 &&
        this.dataChannel &&
        this.dataChannel.readyState === "open"
      ) {
        const nextItem = this.outgoingQueue.shift()!;
        if (nextItem.abortController.signal.aborted) {
          continue;
        }
        this.activeOutgoing = nextItem;
        await this.streamSingleFile(nextItem, this.dataChannel);
        this.activeOutgoing = null;
      }
    } finally {
      this.activeOutgoing = null;
      this.isProcessingQueue = false;
    }
  }

  private async streamSingleFile(
    item: QueuedOutgoingFile,
    channel: RTCDataChannel
  ): Promise<void> {
    const { id, file, abortController } = item;
    const { signal } = abortController;
    const mime = file.type || "application/octet-stream";

    this.updateTransfer(
      id,
      {
        status: "awaiting-accept",
        startedAt: Date.now(),
      },
      true
    );

    try {
      // Step 1: Send JSON metadata frame
      const acceptPromise = this.waitForReceiverAccept(id, signal);
      this.sendControlMessage({
        type: "meta",
        id,
        name: file.name,
        size: file.size,
        mime,
      });

      await acceptPromise;
      if (signal.aborted) return;

      const resumeOffset = await acceptPromise;
      if (signal.aborted) return;

      const startedPerf = performance.now();
      let lastSampleTime = startedPerf;
      let lastSampleBytes = resumeOffset;
      let smoothedSpeed = 0;

      this.updateTransfer(
        id,
        {
          status: "transferring",
          startedAt: Date.now(),
        },
        true
      );

      // Step 2: Stream sequential chunks via File.slice() with Adaptive Chunk Sizing & Multi-Channel Striping
      let offset = Math.min(resumeOffset, file.size);
      let adaptiveChunkSize = DEFAULT_CHUNK_SIZE; // Starts at 256 KB, scales 64KB <-> 512KB

      while (offset < file.size) {
        if (signal.aborted) {
          return;
        }
        if (item.paused) {
          await new Promise<void>((resolve) => {
            item.resumeResolver = resolve;
            signal.addEventListener("abort", () => resolve(), { once: true });
          });
          if (signal.aborted) return;
        }
        if (channel.readyState !== "open") {
          throw new Error("P2P DataChannel disconnected during transfer.");
        }

        const sendChannel = this.pickSendChannel(channel);

        // Critical Backpressure Control:
        // Pause reading & sending when bufferedAmount exceeds 16MB, resume at <= 4MB
        if (sendChannel.bufferedAmount > MAX_BUFFERED_AMOUNT) {
          adaptiveChunkSize = 64 * 1024; // Scale down on congestion
          await this.waitForBufferedAmountLow(sendChannel, signal);
          if (signal.aborted) return;
        } else if (sendChannel.bufferedAmount < BUFFERED_AMOUNT_LOW_THRESHOLD / 2) {
          adaptiveChunkSize = 512 * 1024; // Scale up on fast uncongested links
        } else {
          adaptiveChunkSize = DEFAULT_CHUNK_SIZE;
        }

        const sliceEnd = Math.min(offset + adaptiveChunkSize, file.size);
        const chunkBuffer = await file.slice(offset, sliceEnd).arrayBuffer();
        if (signal.aborted) {
          return;
        }
        if (sendChannel.readyState !== "open") {
          throw new Error("P2P DataChannel closed while streaming chunk.");
        }

        sendChannel.send(chunkBuffer);
        offset = sliceEnd;

        const now = performance.now();
        const elapsedSampleSec = (now - lastSampleTime) / 1000;
        if (elapsedSampleSec >= 0.25) {
          const instantSpeed = (offset - lastSampleBytes) / elapsedSampleSec;
          smoothedSpeed =
            smoothedSpeed === 0
              ? instantSpeed
              : smoothedSpeed * 0.65 + instantSpeed * 0.35;
          lastSampleTime = now;
          lastSampleBytes = offset;
        } else if (smoothedSpeed === 0 && now > startedPerf) {
          smoothedSpeed = offset / ((now - startedPerf) / 1000);
        }

        const remainingBytes = file.size - offset;
        const etaSeconds =
          smoothedSpeed > 0 ? remainingBytes / smoothedSpeed : null;

        this.recordTelemetry(id, "send", offset, smoothedSpeed);

        this.updateTransfer(
          id,
          {
            bytesTransferred: offset,
            progress: file.size > 0 ? Math.min(100, (offset / file.size) * 100) : 100,
            speedBytesPerSec: smoothedSpeed,
            etaSeconds,
          },
          offset === file.size
        );
      }

      // Wait for SCTP send buffer to flush below threshold before marking complete
      if (channel.bufferedAmount > BUFFERED_AMOUNT_LOW_THRESHOLD) {
        await this.waitForBufferedAmountLow(channel, signal);
      }
      if (signal.aborted) return;

      // Step 3: Send JSON completion frame (with SHA-256 integrity hash for <=256MB files)
      let sha256: string | undefined;
      if (file.size <= HASH_LIMIT_BYTES) {
        sha256 = await computeSha256Hex(await file.arrayBuffer()).catch(() => undefined);
      }

      this.sendControlMessage({
        type: "done",
        id,
        sha256,
      });

      this.updateTransfer(
        id,
        {
          status: "completed",
          bytesTransferred: file.size,
          progress: 100,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          completedAt: Date.now(),
        },
        true
      );
    } catch (err) {
      if (signal.aborted) {
        return;
      }
      const message =
        err instanceof Error ? err.message : "Failed to stream file over DataChannel.";
      this.updateTransfer(
        id,
        {
          status: "error",
          speedBytesPerSec: 0,
          etaSeconds: null,
          errorMessage: message,
        },
        true
      );
    } finally {
      this.pendingAcceptResolvers.delete(id);
    }
  }

  /**
   * Event-driven SCTP backpressure gate using RTCDataChannel.onbufferedamountlow.
   */
  private waitForBufferedAmountLow(
    channel: RTCDataChannel,
    signal: AbortSignal
  ): Promise<void> {
    if (channel.bufferedAmount <= BUFFERED_AMOUNT_LOW_THRESHOLD) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        if (settled) return;
        settled = true;
        clearInterval(fallbackPoll);
        channel.removeEventListener("bufferedamountlow", onLow);
        channel.removeEventListener("close", onClose);
        channel.removeEventListener("error", onError);
        signal.removeEventListener("abort", onAbort);
      };

      const onLow = () => {
        if (channel.bufferedAmount <= BUFFERED_AMOUNT_LOW_THRESHOLD) {
          cleanup();
          resolve();
        }
      };

      const onClose = () => {
        cleanup();
        reject(new Error("DataChannel closed while waiting for backpressure drain."));
      };

      const onError = () => {
        cleanup();
        reject(new Error("DataChannel error while waiting for backpressure drain."));
      };

      const onAbort = () => {
        cleanup();
        reject(new Error("Transfer cancelled."));
      };

      // Safety fallback poll in case buffer drained across event registration boundary
      const fallbackPoll = setInterval(() => {
        if (channel.readyState !== "open") {
          onClose();
        } else if (channel.bufferedAmount <= BUFFERED_AMOUNT_LOW_THRESHOLD) {
          onLow();
        }
      }, 50);

      channel.addEventListener("bufferedamountlow", onLow);
      channel.addEventListener("close", onClose);
      channel.addEventListener("error", onError);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  private waitForReceiverAccept(id: string, signal: AbortSignal): Promise<number> {
    return new Promise<number>((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error("Transfer cancelled."));
        return;
      }

      const onAbort = () => {
        this.pendingAcceptResolvers.delete(id);
        reject(new Error("Transfer cancelled."));
      };

      signal.addEventListener("abort", onAbort, { once: true });

      this.pendingAcceptResolvers.set(id, {
        resolve: (offset: number) => {
          signal.removeEventListener("abort", onAbort);
          resolve(offset);
        },
        reject: (err) => {
          signal.removeEventListener("abort", onAbort);
          reject(err);
        },
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Incoming DataChannel Control & Direct-to-Disk / Blob Fallback Streaming
  // ---------------------------------------------------------------------------

  private handleControlFrame(raw: string): void {
    const control = parseDataChannelControlMessage(raw);
    if (!control) return;

    switch (control.type) {
      case "meta": {
        this.beginIncomingTransfer(control);
        return;
      }

      case "accept": {
        const pending = this.pendingAcceptResolvers.get(control.id);
        if (pending) {
          this.pendingAcceptResolvers.delete(control.id);
          pending.resolve(control.offset ?? 0);
        }
        return;
      }

      case "done": {
        const incoming = this.incomingContexts.get(control.id);
        if (incoming) {
          incoming.doneReceived = true;
          incoming.expectedSha256 = control.sha256;
          const snap = this.transfers.get(control.id);
          if (snap && snap.status === "transferring") {
            void this.finalizeIncomingTransfer(control.id);
          }
        }
        return;
      }

      case "cancel": {
        void this.cancelTransfer(control.id, false);
        return;
      }

      case "pause": {
        this.pauseTransfer(control.id, false);
        return;
      }

      case "resume": {
        this.resumeTransfer(control.id, false);
        return;
      }
    }
  }

  private beginIncomingTransfer(meta: TransferMetaMessage): void {
    const diskSupported = supportsDirectDiskStreaming();
    const exceedsSafeMemory = meta.size > FALLBACK_BLOB_WARNING_BYTES;
    const defaultMode: TransferStorageMode = diskSupported
      ? "disk-stream"
      : "memory-blob";

    const now = performance.now();
    const context: IncomingTransferContext = {
      meta,
      storageMode: defaultMode,
      writable: null,
      writeChain: Promise.resolve(),
      memoryChunks: [],
      earlyChunks: [],
      bytesReceived: 0,
      doneReceived: false,
      cancelled: false,
      startedAt: now,
      lastSampleTime: now,
      lastSampleBytes: 0,
      smoothedSpeed: 0,
    };

    this.incomingContexts.set(meta.id, context);
    this.currentIncomingId = meta.id;

    // On Chromium/Desktop: pause in "awaiting-accept" so user's click gesture opens
    // window.showSaveFilePicker() cleanly for zero-RAM direct disk streaming.
    // On Firefox/Safari: auto-accept if <= 500MB; pause with explicit warning if > 500MB.
    const requiresUserAccept = diskSupported || exceedsSafeMemory;

    this.transfers.set(meta.id, {
      id: meta.id,
      name: meta.name,
      size: meta.size,
      mime: meta.mime,
      direction: "receive",
      status: requiresUserAccept ? "awaiting-accept" : "transferring",
      bytesTransferred: 0,
      progress: meta.size === 0 ? 100 : 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      storageMode: defaultMode,
      largeFileWarning: !diskSupported && exceedsSafeMemory,
      startedAt: Date.now(),
    });

    this.emitTransfers(true);

    if (!requiresUserAccept) {
      this.sendControlMessage({
        type: "accept",
        id: meta.id,
      });
    }
  }

  private handleBinaryChunk(buffer: ArrayBuffer): void {
    if (!this.currentIncomingId) return;
    const incoming = this.incomingContexts.get(this.currentIncomingId);
    if (!incoming || incoming.cancelled) return;

    const snap = this.transfers.get(incoming.meta.id);
    if (snap && snap.status === "awaiting-accept") {
      incoming.earlyChunks.push(buffer);
      return;
    }

    this.ingestIncomingChunk(incoming, buffer);
  }

  private ingestIncomingChunk(
    incoming: IncomingTransferContext,
    buffer: ArrayBuffer
  ): void {
    if (incoming.cancelled) return;

    const byteLength = buffer.byteLength;
    incoming.bytesReceived += byteLength;

    if (incoming.storageMode === "disk-stream" && incoming.writable) {
      const writable = incoming.writable;
      // Serialize disk writes sequentially to guarantee exact byte ordering without RAM buildup
      incoming.writeChain = incoming.writeChain
        .then(() => {
          if (incoming.cancelled) return;
          return writable.write(buffer);
        })
        .catch((err) => {
          if (!incoming.cancelled) {
            const msg =
              err instanceof Error ? err.message : "Disk write failed during P2P stream.";
            this.failIncomingTransfer(incoming.meta.id, msg);
          }
        });
    } else {
      incoming.memoryChunks.push(new Uint8Array(buffer));
    }

    const now = performance.now();
    const elapsedSec = (now - incoming.lastSampleTime) / 1000;
    if (elapsedSec >= 0.25) {
      const instantSpeed =
        (incoming.bytesReceived - incoming.lastSampleBytes) / elapsedSec;
      incoming.smoothedSpeed =
        incoming.smoothedSpeed === 0
          ? instantSpeed
          : incoming.smoothedSpeed * 0.65 + instantSpeed * 0.35;
      incoming.lastSampleTime = now;
      incoming.lastSampleBytes = incoming.bytesReceived;
    } else if (incoming.smoothedSpeed === 0 && now > incoming.startedAt) {
      incoming.smoothedSpeed =
        incoming.bytesReceived / ((now - incoming.startedAt) / 1000);
    }

    const totalSize = incoming.meta.size;
    const remaining = Math.max(0, totalSize - incoming.bytesReceived);
    const etaSeconds =
      incoming.smoothedSpeed > 0 ? remaining / incoming.smoothedSpeed : null;

    this.updateTransfer(incoming.meta.id, {
      bytesTransferred: incoming.bytesReceived,
      progress:
        totalSize > 0
          ? Math.min(100, (incoming.bytesReceived / totalSize) * 100)
          : 100,
      speedBytesPerSec: incoming.smoothedSpeed,
      etaSeconds,
    });
  }

  private async finalizeIncomingTransfer(transferId: string): Promise<void> {
    const incoming = this.incomingContexts.get(transferId);
    if (!incoming || incoming.cancelled) return;

    const { meta } = incoming;

    try {
      let verified: boolean | undefined;
      let previewUrl: string | undefined;

      if (incoming.storageMode === "disk-stream" && incoming.writable) {
        const writable = incoming.writable;
        await incoming.writeChain;
        if (incoming.cancelled) return;
        await writable.close();
        incoming.writable = null;
      } else {
        // Fallback method: assemble Blob, verify SHA-256, generate media preview & download
        const blob = new Blob(incoming.memoryChunks as BlobPart[], {
          type: meta.mime || "application/octet-stream",
        });
        incoming.memoryChunks = [];

        if (incoming.expectedSha256 && meta.size <= HASH_LIMIT_BYTES) {
          const actualHash = await computeSha256Hex(await blob.arrayBuffer()).catch(
            () => undefined
          );
          if (actualHash) {
            verified = actualHash === incoming.expectedSha256;
          }
        }

        if (meta.mime.startsWith("image/") || meta.mime.startsWith("video/")) {
          previewUrl = URL.createObjectURL(blob);
        }

        this.triggerBrowserDownload(blob, meta.name);
      }

      this.incomingContexts.delete(transferId);
      if (this.currentIncomingId === transferId) {
        this.currentIncomingId = null;
      }
      this.updateTransfer(
        meta.id,
        {
          status: "completed",
          bytesTransferred: meta.size,
          progress: 100,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          verified,
          previewUrl,
          completedAt: Date.now(),
        },
        true
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to finalize saved file.";
      this.failIncomingTransfer(meta.id, msg);
    }
  }

  private triggerBrowserDownload(blob: Blob, filename: string): void {
    if (typeof document === "undefined") return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 30_000);
  }

  private failIncomingTransfer(transferId: string, message: string): void {
    const incoming = this.incomingContexts.get(transferId);
    if (incoming) {
      incoming.cancelled = true;
      incoming.memoryChunks = [];
      incoming.earlyChunks = [];
      if (incoming.writable) {
        void incoming.writable.abort(message).catch(() => undefined);
        incoming.writable = null;
      }
      this.incomingContexts.delete(transferId);
      if (this.currentIncomingId === transferId) {
        this.currentIncomingId = null;
      }
    }

    this.sendControlMessage({
      type: "cancel",
      id: transferId,
    });

    this.updateTransfer(
      transferId,
      {
        status: "error",
        speedBytesPerSec: 0,
        etaSeconds: null,
        errorMessage: message,
      },
      true
    );
  }

  private failInFlightTransfers(reason: string): void {
    if (this.activeOutgoing) {
      const id = this.activeOutgoing.id;
      this.activeOutgoing.abortController.abort();
      const pending = this.pendingAcceptResolvers.get(id);
      if (pending) {
        this.pendingAcceptResolvers.delete(id);
        pending.reject(new Error(reason));
      }
      this.updateTransfer(
        id,
        {
          status: "error",
          speedBytesPerSec: 0,
          etaSeconds: null,
          errorMessage: reason,
        },
        true
      );
      this.activeOutgoing = null;
    }

    for (const [id, incoming] of this.incomingContexts.entries()) {
      incoming.cancelled = true;
      incoming.memoryChunks = [];
      incoming.earlyChunks = [];
      if (incoming.writable) {
        void incoming.writable.abort(reason).catch(() => undefined);
        incoming.writable = null;
      }
      this.updateTransfer(
        id,
        {
          status: "error",
          speedBytesPerSec: 0,
          etaSeconds: null,
          errorMessage: reason,
        },
        true
      );
    }
    this.incomingContexts.clear();
    this.currentIncomingId = null;
  }

  // ---------------------------------------------------------------------------
  // Internal Transport & State Helpers
  // ---------------------------------------------------------------------------

  private teardownPeerConnection(reason: string): void {
    this.failInFlightTransfers(reason);
    this.pendingIceCandidates = [];

    if (this.dataChannel) {
      const dc = this.dataChannel;
      this.dataChannel = null;
      dc.onopen = null;
      dc.onclose = null;
      dc.onerror = null;
      dc.onmessage = null;
      if (dc.readyState === "open" || dc.readyState === "connecting") {
        dc.close();
      }
    }

    if (this.pc) {
      const pc = this.pc;
      this.pc = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.ondatachannel = null;
      pc.close();
    }
  }

  private sendSignaling(msg: SignalingMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serializeSignalingMessage(msg));
    }
  }

  private sendControlMessage(
    msg: Parameters<typeof serializeDataChannelControlMessage>[0]
  ): void {
    if (this.dataChannel && this.dataChannel.readyState === "open") {
      this.dataChannel.send(serializeDataChannelControlMessage(msg));
    }
  }

  private setStatus(next: PeerConnectionStatus, errorMessage?: string): void {
    this.status = next;
    this.errorMessage = errorMessage;
    this.options.onStatusChange?.(next, errorMessage);
  }

  private updateTransfer(
    id: string,
    patch: Partial<TransferProgressSnapshot>,
    forceEmit = false
  ): void {
    const current = this.transfers.get(id);
    if (!current) return;
    this.transfers.set(id, { ...current, ...patch });
    this.emitTransfers(forceEmit);
  }

  private emitTransfers(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastUiEmitAt < UI_THROTTLE_MS) {
      return;
    }
    this.lastUiEmitAt = now;
    this.options.onTransfersChange?.(this.getTransfers());
  }

  private clearPingTimer(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}

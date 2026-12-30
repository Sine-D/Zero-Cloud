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
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
  }) => Promise<FileHandleLike>;
}

export function supportsDesktopDiskStreaming(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as WindowWithSaveFilePicker;
  return Boolean(
    win.isSecureContext && typeof win.showSaveFilePicker === "function"
  );
}

export interface DesktopP2POptions {
  signalingUrl?: string;
  turnCredentials?: TurnServerCredentials;
  onStatusChange?: (status: PeerConnectionStatus, errorMessage?: string) => void;
  onTransfersChange?: (transfers: TransferProgressSnapshot[]) => void;
}

interface QueuedOutgoingFile {
  id: string;
  file: File;
  abortController: AbortController;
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
  cancelled: boolean;
  startedAt: number;
  lastSampleTime: number;
  lastSampleBytes: number;
  smoothedSpeed: number;
}

const UI_THROTTLE_MS = 80;
const SIGNALING_PING_INTERVAL_MS = 20_000;

/**
 * Desktop Companion WebRTC P2P Engine.
 * Speaks the exact same @p2p-share/protocol signaling & DataChannel wire format
 * as apps/web so Desktop <-> Web and Desktop <-> Desktop transfers interoperate seamlessly.
 */
export class DesktopP2PEngine {
  private signalingUrl: string;
  private readonly iceConfig: RTCConfiguration;
  private readonly peerId: string;
  private readonly options: DesktopP2POptions;

  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];

  private roomId: string | null = null;
  private status: PeerConnectionStatus = "idle";

  private readonly transfers = new Map<string, TransferProgressSnapshot>();
  private readonly outgoingQueue: QueuedOutgoingFile[] = [];
  private activeOutgoing: QueuedOutgoingFile | null = null;
  private readonly pendingAcceptResolvers = new Map<
    string,
    { resolve: () => void; reject: (err: Error) => void }
  >();
  private isProcessingQueue = false;

  private readonly incomingContexts = new Map<string, IncomingTransferContext>();
  private currentIncomingId: string | null = null;
  private lastUiEmitAt = 0;

  constructor(options: DesktopP2POptions = {}) {
    this.signalingUrl =
      options.signalingUrl ??
      import.meta.env.VITE_SIGNALING_URL ??
      "ws://localhost:8080";

    const turn: TurnServerCredentials = options.turnCredentials ?? {
      url: import.meta.env.VITE_TURN_URL,
      username: import.meta.env.VITE_TURN_USER,
      credential: import.meta.env.VITE_TURN_PASS,
    };

    this.iceConfig = buildIceConfiguration(turn) as RTCConfiguration;
    this.peerId = generateUniqueId("desktop");
    this.options = options;
  }

  public setSignalingUrl(url: string): void {
    this.signalingUrl = url.trim() || "ws://localhost:8080";
  }

  public getSignalingUrl(): string {
    return this.signalingUrl;
  }

  public getRoomId(): string | null {
    return this.roomId;
  }

  public getTransfers(): TransferProgressSnapshot[] {
    return Array.from(this.transfers.values());
  }

  public connect(roomId: string): void {
    this.disconnect();
    this.roomId = roomId;
    this.setStatus("waiting");

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.signalingUrl);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Invalid signaling server URL";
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
      if (this.status !== "connected") {
        this.setStatus(
          "error",
          `Cannot reach signaling server at ${this.signalingUrl}. Start apps/signaling first.`
        );
      }
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.clearPingTimer();
      if (event.code === 4003) {
        this.setStatus(
          "error",
          event.reason || "Room is full (maximum 2 peers per room)."
        );
        return;
      }
      if (
        this.status !== "connected" &&
        this.status !== "error" &&
        this.status !== "idle"
      ) {
        this.setStatus("disconnected", "Signaling connection closed.");
      }
    };
  }

  public disconnect(): void {
    this.clearPingTimer();
    if (this.ws) {
      const oldWs = this.ws;
      this.ws = null;
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      if (
        oldWs.readyState === WebSocket.OPEN ||
        oldWs.readyState === WebSocket.CONNECTING
      ) {
        oldWs.close(1000, "Desktop client left room");
      }
    }
    this.teardownPeerConnection("Session closed");
    this.roomId = null;
    this.setStatus("idle");
  }

  public enqueueFiles(files: File[]): string[] {
    const ids: string[] = [];
    for (const file of files) {
      const id = generateUniqueId("xfer");
      this.outgoingQueue.push({
        id,
        file,
        abortController: new AbortController(),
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

  public async acceptIncomingTransfer(
    transferId: string,
    preferredMode?: TransferStorageMode
  ): Promise<void> {
    const incoming = this.incomingContexts.get(transferId);
    const snapshot = this.transfers.get(transferId);
    if (!incoming || !snapshot) return;

    const useDisk =
      (preferredMode ?? incoming.storageMode) === "disk-stream" &&
      supportsDesktopDiskStreaming();

    if (useDisk) {
      try {
        const win = window as unknown as WindowWithSaveFilePicker;
        const handle = await win.showSaveFilePicker!({
          suggestedName: incoming.meta.name,
        });
        incoming.writable = await handle.createWritable();
        incoming.storageMode = "disk-stream";
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const msg =
          err instanceof Error ? err.message : "Failed to open local file handle.";
        this.failIncomingTransfer(transferId, msg);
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

    if (incoming.earlyChunks.length > 0) {
      const queued = incoming.earlyChunks.splice(0, incoming.earlyChunks.length);
      for (const buf of queued) {
        this.ingestIncomingChunk(incoming, buf);
      }
    }

    this.sendControlMessage({ type: "accept", id: transferId });

    if (incoming.doneReceived) {
      await this.finalizeIncomingTransfer(transferId);
    }
  }

  public async cancelTransfer(
    transferId: string,
    notifyRemote = true
  ): Promise<void> {
    const snapshot = this.transfers.get(transferId);
    if (
      !snapshot ||
      snapshot.status === "completed" ||
      snapshot.status === "cancelled"
    ) {
      return;
    }

    if (notifyRemote) {
      this.sendControlMessage({ type: "cancel", id: transferId });
    }

    const queuedIdx = this.outgoingQueue.findIndex((q) => q.id === transferId);
    if (queuedIdx !== -1) {
      const [removed] = this.outgoingQueue.splice(queuedIdx, 1);
      removed?.abortController.abort();
      this.updateTransfer(
        transferId,
        { status: "cancelled", speedBytesPerSec: 0, etaSeconds: null },
        true
      );
      return;
    }

    if (this.activeOutgoing && this.activeOutgoing.id === transferId) {
      this.activeOutgoing.abortController.abort();
      const pending = this.pendingAcceptResolvers.get(transferId);
      if (pending) {
        this.pendingAcceptResolvers.delete(transferId);
        pending.reject(new Error("Transfer cancelled"));
      }
      this.updateTransfer(
        transferId,
        { status: "cancelled", speedBytesPerSec: 0, etaSeconds: null },
        true
      );
      return;
    }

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
          await writable.abort("Cancelled");
        } catch {
          // Ignore abort cleanup error
        }
      }

      this.updateTransfer(
        transferId,
        { status: "cancelled", speedBytesPerSec: 0, etaSeconds: null },
        true
      );
    }
  }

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

  private async handleSignalingMessage(msg: SignalingMessage): Promise<void> {
    switch (msg.type) {
      case "joined":
        this.setStatus(msg.peerCount >= 2 ? "connecting" : "waiting");
        return;

      case "peer-joined":
        this.setStatus("connecting");
        await this.startAsOfferer();
        return;

      case "offer":
        this.setStatus("connecting");
        await this.handleRemoteOffer(msg.sdp);
        return;

      case "answer":
        await this.handleRemoteAnswer(msg.sdp);
        return;

      case "ice-candidate":
        await this.handleRemoteIceCandidate(msg.candidate);
        return;

      case "peer-left":
        this.teardownPeerConnection("Remote peer left room");
        this.setStatus("waiting");
        return;

      case "error":
        this.setStatus("error", msg.message);
        return;

      case "ping":
        this.sendSignaling({ type: "pong" });
        return;

      case "pong":
        return;
    }
  }

  private ensurePeerConnection(): RTCPeerConnection {
    if (this.pc) return this.pc;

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
      if (pc.connectionState === "connecting" && this.status !== "connected") {
        this.setStatus("connecting");
      } else if (pc.connectionState === "disconnected") {
        this.setStatus("disconnected", "Direct P2P link disconnected.");
      } else if (pc.connectionState === "failed") {
        this.teardownPeerConnection("ICE traversal failed");
        this.setStatus(
          "error",
          "ICE NAT traversal failed. Configure TURN credentials if behind symmetric NAT."
        );
      }
    };

    pc.ondatachannel = (event) => {
      this.attachDataChannel(event.channel);
    };

    return pc;
  }

  private async startAsOfferer(): Promise<void> {
    this.teardownPeerConnection("Renegotiating");
    const pc = this.ensurePeerConnection();
    const channel = pc.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });
    this.attachDataChannel(channel);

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
      this.setStatus(
        "error",
        err instanceof Error ? err.message : "Failed to create WebRTC offer."
      );
    }
  }

  private async handleRemoteOffer(sdp: SessionDescriptionPayload): Promise<void> {
    this.teardownPeerConnection("Accepting offer");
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
      this.setStatus(
        "error",
        err instanceof Error ? err.message : "Failed to answer WebRTC offer."
      );
    }
  }

  private async handleRemoteAnswer(sdp: SessionDescriptionPayload): Promise<void> {
    if (!this.pc) return;
    try {
      await this.pc.setRemoteDescription(sdp);
      await this.flushPendingIceCandidates(this.pc);
    } catch (err) {
      this.setStatus(
        "error",
        err instanceof Error ? err.message : "Failed to set WebRTC answer."
      );
    }
  }

  private async handleRemoteIceCandidate(
    candidate: IceCandidatePayload
  ): Promise<void> {
    if (!this.pc) return;
    const init: RTCIceCandidateInit = {
      candidate: candidate.candidate,
      sdpMid: candidate.sdpMid ?? null,
      sdpMLineIndex: candidate.sdpMLineIndex ?? null,
      usernameFragment: candidate.usernameFragment ?? null,
    };
    if (!this.pc.remoteDescription || !this.pc.remoteDescription.type) {
      this.pendingIceCandidates.push(init);
      return;
    }
    try {
      await this.pc.addIceCandidate(init);
    } catch {
      // Ignore benign late candidate errors
    }
  }

  private async flushPendingIceCandidates(pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingIceCandidates.splice(
      0,
      this.pendingIceCandidates.length
    );
    for (const init of queued) {
      try {
        await pc.addIceCandidate(init);
      } catch {
        // Ignore non-fatal candidate error
      }
    }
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
      this.failInFlightTransfers("DataChannel closed.");
      if (this.status === "connected") {
        this.setStatus("disconnected", "Direct P2P DataChannel closed.");
      }
    };

    channel.onerror = () => {
      if (this.dataChannel !== channel) return;
      this.failInFlightTransfers("DataChannel transport error.");
    };

    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (typeof event.data === "string") {
        this.handleControlFrame(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        this.handleBinaryChunk(event.data);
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
        if (nextItem.abortController.signal.aborted) continue;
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

    this.updateTransfer(id, { status: "awaiting-accept", startedAt: Date.now() }, true);

    try {
      const acceptPromise = this.waitForReceiverAccept(id, signal);
      this.sendControlMessage({
        type: "meta",
        id,
        name: file.name,
        size: file.size,
        mime: file.type || "application/octet-stream",
      });

      await acceptPromise;
      if (signal.aborted) return;

      const startedPerf = performance.now();
      let lastSampleTime = startedPerf;
      let lastSampleBytes = 0;
      let smoothedSpeed = 0;

      this.updateTransfer(id, { status: "transferring", startedAt: Date.now() }, true);

      let offset = 0;
      while (offset < file.size) {
        if (signal.aborted) return;
        if (channel.readyState !== "open") {
          throw new Error("DataChannel closed mid-transfer.");
        }

        if (channel.bufferedAmount > MAX_BUFFERED_AMOUNT) {
          await this.waitForBufferedAmountLow(channel, signal);
          if (signal.aborted) return;
        }

        const sliceEnd = Math.min(offset + DEFAULT_CHUNK_SIZE, file.size);
        const chunkBuffer = await file.slice(offset, sliceEnd).arrayBuffer();
        if (signal.aborted) return;
        if (channel.readyState !== "open") {
          throw new Error("DataChannel closed mid-chunk.");
        }

        channel.send(chunkBuffer);
        offset = sliceEnd;

        const now = performance.now();
        const elapsedSec = (now - lastSampleTime) / 1000;
        if (elapsedSec >= 0.25) {
          const instant = (offset - lastSampleBytes) / elapsedSec;
          smoothedSpeed =
            smoothedSpeed === 0 ? instant : smoothedSpeed * 0.65 + instant * 0.35;
          lastSampleTime = now;
          lastSampleBytes = offset;
        } else if (smoothedSpeed === 0 && now > startedPerf) {
          smoothedSpeed = offset / ((now - startedPerf) / 1000);
        }

        const remaining = file.size - offset;
        this.updateTransfer(
          id,
          {
            bytesTransferred: offset,
            progress: file.size > 0 ? Math.min(100, (offset / file.size) * 100) : 100,
            speedBytesPerSec: smoothedSpeed,
            etaSeconds: smoothedSpeed > 0 ? remaining / smoothedSpeed : null,
          },
          offset === file.size
        );
      }

      if (channel.bufferedAmount > BUFFERED_AMOUNT_LOW_THRESHOLD) {
        await this.waitForBufferedAmountLow(channel, signal);
      }
      if (signal.aborted) return;

      this.sendControlMessage({ type: "done", id });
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
      if (signal.aborted) return;
      this.updateTransfer(
        id,
        {
          status: "error",
          speedBytesPerSec: 0,
          etaSeconds: null,
          errorMessage: err instanceof Error ? err.message : "Transfer failed.",
        },
        true
      );
    } finally {
      this.pendingAcceptResolvers.delete(id);
    }
  }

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
        clearInterval(poll);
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
        reject(new Error("DataChannel closed"));
      };
      const onError = () => {
        cleanup();
        reject(new Error("DataChannel error"));
      };
      const onAbort = () => {
        cleanup();
        reject(new Error("Cancelled"));
      };

      const poll = setInterval(() => {
        if (channel.readyState !== "open") onClose();
        else if (channel.bufferedAmount <= BUFFERED_AMOUNT_LOW_THRESHOLD) onLow();
      }, 50);

      channel.addEventListener("bufferedamountlow", onLow);
      channel.addEventListener("close", onClose);
      channel.addEventListener("error", onError);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  private waitForReceiverAccept(id: string, signal: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error("Cancelled"));
        return;
      }
      const onAbort = () => {
        this.pendingAcceptResolvers.delete(id);
        reject(new Error("Cancelled"));
      };
      signal.addEventListener("abort", onAbort, { once: true });
      this.pendingAcceptResolvers.set(id, {
        resolve: () => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        },
        reject: (err) => {
          signal.removeEventListener("abort", onAbort);
          reject(err);
        },
      });
    });
  }

  private handleControlFrame(raw: string): void {
    const control = parseDataChannelControlMessage(raw);
    if (!control) return;

    switch (control.type) {
      case "meta":
        this.beginIncomingTransfer(control);
        return;
      case "accept": {
        const pending = this.pendingAcceptResolvers.get(control.id);
        if (pending) {
          this.pendingAcceptResolvers.delete(control.id);
          pending.resolve();
        }
        return;
      }
      case "done": {
        const incoming = this.incomingContexts.get(control.id);
        if (incoming) {
          incoming.doneReceived = true;
          const snap = this.transfers.get(control.id);
          if (snap && snap.status === "transferring") {
            void this.finalizeIncomingTransfer(control.id);
          }
        }
        return;
      }
      case "cancel":
        void this.cancelTransfer(control.id, false);
        return;
    }
  }

  private beginIncomingTransfer(meta: TransferMetaMessage): void {
    const diskSupported = supportsDesktopDiskStreaming();
    const exceedsSafeMemory = meta.size > FALLBACK_BLOB_WARNING_BYTES;
    const defaultMode: TransferStorageMode = diskSupported
      ? "disk-stream"
      : "memory-blob";

    const now = performance.now();
    this.incomingContexts.set(meta.id, {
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
    });
    this.currentIncomingId = meta.id;

    const requiresAccept = diskSupported || exceedsSafeMemory;
    this.transfers.set(meta.id, {
      id: meta.id,
      name: meta.name,
      size: meta.size,
      mime: meta.mime,
      direction: "receive",
      status: requiresAccept ? "awaiting-accept" : "transferring",
      bytesTransferred: 0,
      progress: meta.size === 0 ? 100 : 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      storageMode: defaultMode,
      largeFileWarning: !diskSupported && exceedsSafeMemory,
      startedAt: Date.now(),
    });
    this.emitTransfers(true);

    if (!requiresAccept) {
      this.sendControlMessage({ type: "accept", id: meta.id });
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
    incoming.bytesReceived += buffer.byteLength;

    if (incoming.storageMode === "disk-stream" && incoming.writable) {
      const writable = incoming.writable;
      incoming.writeChain = incoming.writeChain
        .then(() => {
          if (incoming.cancelled) return;
          return writable.write(buffer);
        })
        .catch((err) => {
          if (!incoming.cancelled) {
            this.failIncomingTransfer(
              incoming.meta.id,
              err instanceof Error ? err.message : "Disk write failed."
            );
          }
        });
    } else {
      incoming.memoryChunks.push(new Uint8Array(buffer));
    }

    const now = performance.now();
    const elapsedSec = (now - incoming.lastSampleTime) / 1000;
    if (elapsedSec >= 0.25) {
      const instant =
        (incoming.bytesReceived - incoming.lastSampleBytes) / elapsedSec;
      incoming.smoothedSpeed =
        incoming.smoothedSpeed === 0
          ? instant
          : incoming.smoothedSpeed * 0.65 + instant * 0.35;
      incoming.lastSampleTime = now;
      incoming.lastSampleBytes = incoming.bytesReceived;
    } else if (incoming.smoothedSpeed === 0 && now > incoming.startedAt) {
      incoming.smoothedSpeed =
        incoming.bytesReceived / ((now - incoming.startedAt) / 1000);
    }

    const remaining = Math.max(0, incoming.meta.size - incoming.bytesReceived);
    this.updateTransfer(incoming.meta.id, {
      bytesTransferred: incoming.bytesReceived,
      progress:
        incoming.meta.size > 0
          ? Math.min(100, (incoming.bytesReceived / incoming.meta.size) * 100)
          : 100,
      speedBytesPerSec: incoming.smoothedSpeed,
      etaSeconds:
        incoming.smoothedSpeed > 0 ? remaining / incoming.smoothedSpeed : null,
    });
  }

  private async finalizeIncomingTransfer(transferId: string): Promise<void> {
    const incoming = this.incomingContexts.get(transferId);
    if (!incoming || incoming.cancelled) return;

    try {
      if (incoming.storageMode === "disk-stream" && incoming.writable) {
        await incoming.writeChain;
        if (incoming.cancelled) return;
        await incoming.writable.close();
        incoming.writable = null;
      } else {
        const blob = new Blob(incoming.memoryChunks as BlobPart[], {
          type: incoming.meta.mime || "application/octet-stream",
        });
        incoming.memoryChunks = [];
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = incoming.meta.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }

      this.incomingContexts.delete(transferId);
      if (this.currentIncomingId === transferId) {
        this.currentIncomingId = null;
      }
      this.updateTransfer(
        transferId,
        {
          status: "completed",
          bytesTransferred: incoming.meta.size,
          progress: 100,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          completedAt: Date.now(),
        },
        true
      );
    } catch (err) {
      this.failIncomingTransfer(
        transferId,
        err instanceof Error ? err.message : "Failed to close destination file."
      );
    }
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
    this.sendControlMessage({ type: "cancel", id: transferId });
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
        { status: "error", speedBytesPerSec: 0, etaSeconds: null, errorMessage: reason },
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
        { status: "error", speedBytesPerSec: 0, etaSeconds: null, errorMessage: reason },
        true
      );
    }
    this.incomingContexts.clear();
    this.currentIncomingId = null;
  }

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
    this.options.onStatusChange?.(next, errorMessage);
  }

  private updateTransfer(
    id: string,
    patch: Partial<TransferProgressSnapshot>,
    force = false
  ): void {
    const current = this.transfers.get(id);
    if (!current) return;
    this.transfers.set(id, { ...current, ...patch });
    this.emitTransfers(force);
  }

  private emitTransfers(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastUiEmitAt < UI_THROTTLE_MS) return;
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

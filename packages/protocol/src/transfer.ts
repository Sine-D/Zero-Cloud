import { DEFAULT_CHUNK_SIZE } from "./constants.js";

/**
 * DataChannel JSON control messages for P2P file streaming.
 *
 * Wire flow over ordered RTCDataChannel:
 * 1. Sender -> Receiver: { type: "meta", id, name, size, mime }
 * 2. Receiver -> Sender: { type: "accept", id } (once disk stream or fallback sink is ready)
 * 3. Sender -> Receiver: Sequential 64KB binary ArrayBuffer chunks
 * 4. Sender -> Receiver: { type: "done", id }
 * 5. Either direction:   { type: "cancel", id }
 */
export interface TransferMetaMessage {
  type: "meta";
  id: string;
  name: string;
  size: number;
  mime: string;
}

export interface TransferAcceptMessage {
  type: "accept";
  id: string;
  offset?: number;
}

export interface TransferDoneMessage {
  type: "done";
  id: string;
  sha256?: string;
}

export interface TransferCancelMessage {
  type: "cancel";
  id: string;
}

export interface TransferPauseMessage {
  type: "pause";
  id: string;
}

export interface TransferResumeMessage {
  type: "resume";
  id: string;
}

export type DataChannelControlMessage =
  | TransferMetaMessage
  | TransferAcceptMessage
  | TransferDoneMessage
  | TransferCancelMessage
  | TransferPauseMessage
  | TransferResumeMessage;

export type PeerConnectionStatus =
  | "idle"
  | "waiting"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

export type TransferDirection = "send" | "receive";

export type TransferStorageMode = "disk-stream" | "memory-blob";

export type TransferStatus =
  | "queued"
  | "awaiting-accept"
  | "transferring"
  | "paused"
  | "completed"
  | "cancelled"
  | "error";

export interface TransferProgressSnapshot {
  id: string;
  name: string;
  size: number;
  mime: string;
  direction: TransferDirection;
  status: TransferStatus;
  bytesTransferred: number;
  /** Progress percentage from 0 to 100 */
  progress: number;
  /** Smoothed transfer speed in bytes/sec */
  speedBytesPerSec: number;
  /** Estimated seconds remaining, or null when unknown/complete */
  etaSeconds: number | null;
  storageMode?: TransferStorageMode;
  largeFileWarning?: boolean;
  verified?: boolean;
  previewUrl?: string;
  errorMessage?: string;
  startedAt?: number;
  completedAt?: number;
}

/**
 * Binary chunk slice range descriptor for deterministic 64KB File.slice() reads.
 */
export interface ChunkSliceHeader {
  transferId: string;
  index: number;
  totalChunks: number;
  offset: number;
  byteLength: number;
}

export function calculateTotalChunks(
  fileSize: number,
  chunkSize: number = DEFAULT_CHUNK_SIZE
): number {
  if (fileSize <= 0) return 0;
  return Math.ceil(fileSize / chunkSize);
}

export function getChunkSliceHeader(
  transferId: string,
  fileSize: number,
  chunkIndex: number,
  chunkSize: number = DEFAULT_CHUNK_SIZE
): ChunkSliceHeader {
  const totalChunks = calculateTotalChunks(fileSize, chunkSize);
  const offset = chunkIndex * chunkSize;
  const end = Math.min(offset + chunkSize, fileSize);
  return {
    transferId,
    index: chunkIndex,
    totalChunks,
    offset,
    byteLength: Math.max(0, end - offset),
  };
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Validates and parses JSON control frames received on an RTCDataChannel.
 */
export function parseDataChannelControlMessage(
  raw: string
): DataChannelControlMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || typeof parsed.type !== "string" || typeof parsed.id !== "string" || parsed.id.length === 0) {
    return null;
  }

  switch (parsed.type) {
    case "meta": {
      if (
        typeof parsed.name !== "string" ||
        parsed.name.length === 0 ||
        typeof parsed.size !== "number" ||
        !Number.isFinite(parsed.size) ||
        parsed.size < 0 ||
        typeof parsed.mime !== "string"
      ) {
        return null;
      }
      return {
        type: "meta",
        id: parsed.id,
        name: sanitizeFileName(parsed.name),
        size: parsed.size,
        mime: parsed.mime || "application/octet-stream",
      };
    }

    case "accept":
      return {
        type: "accept",
        id: parsed.id,
        offset:
          typeof parsed.offset === "number" &&
          Number.isFinite(parsed.offset) &&
          parsed.offset >= 0
            ? parsed.offset
            : undefined,
      };

    case "done":
      return {
        type: "done",
        id: parsed.id,
        sha256: typeof parsed.sha256 === "string" ? parsed.sha256 : undefined,
      };

    case "cancel":
      return {
        type: "cancel",
        id: parsed.id,
      };

    case "pause":
      return {
        type: "pause",
        id: parsed.id,
      };

    case "resume":
      return {
        type: "resume",
        id: parsed.id,
      };

    default:
      return null;
  }
}

export function serializeDataChannelControlMessage(
  msg: DataChannelControlMessage
): string {
  return JSON.stringify(msg);
}

/**
 * Strips path traversal segments and dangerous control characters from untrusted peer filenames.
 */
export function sanitizeFileName(rawName: string): string {
  const baseName = rawName.replace(/^.*[\\/]/, "").replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim();
  return baseName.length > 0 ? baseName : "download.bin";
}

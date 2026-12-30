import { DEFAULT_STUN_SERVERS } from "./constants.js";

export interface TurnServerCredentials {
  url?: string;
  username?: string;
  credential?: string;
}

export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceConfiguration {
  iceServers: IceServerEntry[];
  iceCandidatePoolSize?: number;
}

/**
 * Builds an RTCPeerConnection ICE configuration using Google public STUN servers
 * and optional TURN credentials injected via environment variables.
 */
export function buildIceConfiguration(
  turn?: TurnServerCredentials
): IceConfiguration {
  const iceServers: IceServerEntry[] = [
    {
      urls: [...DEFAULT_STUN_SERVERS],
    },
  ];

  const trimmedUrl = turn?.url?.trim();
  if (trimmedUrl) {
    const urls = trimmedUrl
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);

    if (urls.length > 0) {
      const turnEntry: IceServerEntry = {
        urls: urls.length === 1 ? urls[0]! : urls,
      };
      if (turn?.username) {
        turnEntry.username = turn.username;
      }
      if (turn?.credential) {
        turnEntry.credential = turn.credential;
      }
      iceServers.push(turnEntry);
    }
  }

  return {
    iceServers,
    iceCandidatePoolSize: 4,
  };
}

const ROOM_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

interface WebCryptoLike {
  getRandomValues?: (array: Uint8Array) => Uint8Array;
  randomUUID?: () => string;
}

function getRuntimeCrypto(): WebCryptoLike | undefined {
  return (globalThis as { crypto?: WebCryptoLike }).crypto;
}

function fillRandomBytes(bytes: Uint8Array): Uint8Array {
  const runtimeCrypto = getRuntimeCrypto();
  if (runtimeCrypto && typeof runtimeCrypto.getRandomValues === "function") {
    return runtimeCrypto.getRandomValues(bytes);
  }
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

/**
 * Generates a short, human-readable, unambiguous room code (e.g. "k7m4-p9x2").
 */
export function generateRoomId(segmentLength = 4): string {
  const totalChars = segmentLength * 2;
  const random = fillRandomBytes(new Uint8Array(totalChars));
  let partA = "";
  let partB = "";

  for (let i = 0; i < segmentLength; i++) {
    partA += ROOM_ALPHABET[random[i]! % ROOM_ALPHABET.length];
    partB += ROOM_ALPHABET[random[i + segmentLength]! % ROOM_ALPHABET.length];
  }

  return `${partA}-${partB}`;
}

/**
 * Generates a unique identifier for peers or file transfers.
 */
export function generateUniqueId(prefix = "id"): string {
  const runtimeCrypto = getRuntimeCrypto();
  if (runtimeCrypto && typeof runtimeCrypto.randomUUID === "function") {
    return `${prefix}_${runtimeCrypto.randomUUID()}`;
  }
  const bytes = fillRandomBytes(new Uint8Array(12));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

/**
 * Formats byte counts into human-readable units (B, KB, MB, GB, TB).
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, idx);
  return `${value.toFixed(idx === 0 ? 0 : decimals)} ${units[idx]}`;
}

/**
 * Formats transfer throughput in bytes/second into human-readable speed (e.g. "68.4 MB/s").
 */
export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "0.0 MB/s";
  const mbPerSec = bytesPerSecond / (1024 * 1024);
  if (mbPerSec >= 1) {
    return `${mbPerSec.toFixed(1)} MB/s`;
  }
  const kbPerSec = bytesPerSecond / 1024;
  return `${kbPerSec.toFixed(1)} KB/s`;
}

/**
 * Formats remaining transfer duration into concise human-readable ETA (e.g. "1m 24s").
 */
export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return "--";
  }
  const rounded = Math.ceil(seconds);
  if (rounded === 0) return "< 1s";
  if (rounded < 60) return `${rounded}s`;
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
  }
  return `${minutes}m ${secs.toString().padStart(2, "0")}s`;
}

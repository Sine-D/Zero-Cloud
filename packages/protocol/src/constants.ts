/**
 * Core WebRTC DataChannel & Signaling protocol constants.
 * Tuned for 10GB+ zero-storage P2P file and video streaming without RAM spikes.
 */

/** 256 KB binary slice size — maximizes SCTP throughput on modern WebRTC stacks */
export const DEFAULT_CHUNK_SIZE = 256 * 1024;

/** Resume DataChannel pumping when buffered bytes drop at or below 4 MB */
export const BUFFERED_AMOUNT_LOW_THRESHOLD = 4 * 1024 * 1024;

/** Pause DataChannel pumping when buffered bytes exceed 16 MB */
export const MAX_BUFFERED_AMOUNT = 16 * 1024 * 1024;

/** Warn users on fallback browsers (no File System Access API) above 500 MB */
export const FALLBACK_BLOB_WARNING_BYTES = 500 * 1024 * 1024;

/** Unlimited P2P room capacity for 1-to-Many Swarm transfers */
export const MAX_PEERS_PER_ROOM = Number.POSITIVE_INFINITY;

/** Maximum allowed signaling JSON frame payload (64 KB) */
export const MAX_SIGNALING_PAYLOAD_BYTES = 64 * 1024;

/** Ordered, reliable WebRTC DataChannel label */
export const DATA_CHANNEL_LABEL = "p2p-file-stream";

/** Public STUN servers for NAT traversal */
export const DEFAULT_STUN_SERVERS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
  "stun:stun2.l.google.com:19302",
  "stun:stun.cloudflare.com:3478",
  "stun:global.stun.twilio.com:3478",
] as const;

/** Allowed room identifier format (4-64 URL-safe characters) */
export const ROOM_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

/** WebSocket keepalive interval in milliseconds */
export const SIGNALING_HEARTBEAT_MS = 25_000;

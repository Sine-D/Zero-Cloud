import { ROOM_ID_REGEX } from "./constants.js";

/**
 * Environment-agnostic WebRTC SDP payload (compatible with DOM RTCSessionDescriptionInit).
 */
export interface SessionDescriptionPayload {
  type: "offer" | "answer" | "pranswer" | "rollback";
  sdp?: string;
}

/**
 * Environment-agnostic WebRTC ICE candidate payload (compatible with DOM RTCIceCandidateInit).
 */
export interface IceCandidatePayload {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type SignalingErrorCode =
  | "ROOM_FULL"
  | "INVALID_ROOM"
  | "INVALID_MESSAGE"
  | "NOT_IN_ROOM";

export interface JoinSignalingMessage {
  type: "join";
  roomId: string;
  peerId: string;
}

export interface JoinedSignalingMessage {
  type: "joined";
  roomId: string;
  peerId: string;
  peerCount: number;
  peers?: string[];
}

export interface PeerJoinedSignalingMessage {
  type: "peer-joined";
  roomId: string;
  peerId: string;
}

export interface PeerLeftSignalingMessage {
  type: "peer-left";
  roomId: string;
  peerId?: string;
}

export interface OfferSignalingMessage {
  type: "offer";
  roomId: string;
  sdp: SessionDescriptionPayload;
  peerId?: string;
  targetPeerId?: string;
}

export interface AnswerSignalingMessage {
  type: "answer";
  roomId: string;
  sdp: SessionDescriptionPayload;
  peerId?: string;
  targetPeerId?: string;
}

export interface IceCandidateSignalingMessage {
  type: "ice-candidate";
  roomId: string;
  candidate: IceCandidatePayload;
  peerId?: string;
  targetPeerId?: string;
}

export interface ErrorSignalingMessage {
  type: "error";
  code: SignalingErrorCode;
  message: string;
}

export interface PingSignalingMessage {
  type: "ping";
}

export interface PongSignalingMessage {
  type: "pong";
}

export interface OnlineUserSummary {
  userId: string;
  username: string;
}

export interface PresenceAuthSignalingMessage {
  type: "auth";
  token: string;
}

export interface OnlineUsersSignalingMessage {
  type: "online-users";
  users: OnlineUserSummary[];
}

export interface SendInviteSignalingMessage {
  type: "send-invite";
  targetUserId?: string;
  targetUsername?: string;
  roomId: string;
}

export interface InviteSentSignalingMessage {
  type: "invite-sent";
  targetUsername: string;
  roomId: string;
}

export interface InviteReceivedSignalingMessage {
  type: "invite-received";
  fromUserId: string;
  fromUsername: string;
  roomId: string;
}

export interface InviteAcceptedSignalingMessage {
  type: "invite-accepted";
  username: string;
  roomId: string;
}

export type RelayedSignalingMessage =
  | OfferSignalingMessage
  | AnswerSignalingMessage
  | IceCandidateSignalingMessage;

export type SignalingMessage =
  | JoinSignalingMessage
  | JoinedSignalingMessage
  | PeerJoinedSignalingMessage
  | PeerLeftSignalingMessage
  | OfferSignalingMessage
  | AnswerSignalingMessage
  | IceCandidateSignalingMessage
  | ErrorSignalingMessage
  | PingSignalingMessage
  | PongSignalingMessage
  | PresenceAuthSignalingMessage
  | OnlineUsersSignalingMessage
  | SendInviteSignalingMessage
  | InviteSentSignalingMessage
  | InviteReceivedSignalingMessage
  | InviteAcceptedSignalingMessage;

export function isValidRoomId(value: unknown): value is string {
  return typeof value === "string" && ROOM_ID_REGEX.test(value);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidSdp(value: unknown): value is SessionDescriptionPayload {
  if (!isObjectRecord(value)) return false;
  const validTypes = ["offer", "answer", "pranswer", "rollback"];
  if (typeof value.type !== "string" || !validTypes.includes(value.type)) {
    return false;
  }
  if (value.sdp !== undefined && typeof value.sdp !== "string") {
    return false;
  }
  return true;
}

function isValidCandidate(value: unknown): value is IceCandidatePayload {
  if (!isObjectRecord(value)) return false;
  if (value.candidate !== undefined && typeof value.candidate !== "string") {
    return false;
  }
  if (
    value.sdpMid !== undefined &&
    value.sdpMid !== null &&
    typeof value.sdpMid !== "string"
  ) {
    return false;
  }
  if (
    value.sdpMLineIndex !== undefined &&
    value.sdpMLineIndex !== null &&
    typeof value.sdpMLineIndex !== "number"
  ) {
    return false;
  }
  return true;
}

/**
 * Safely parses and validates incoming JSON signaling messages.
 * Returns null if malformed or unrecognized.
 */
export function parseSignalingMessage(raw: string): SignalingMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isObjectRecord(parsed) || typeof parsed.type !== "string") {
    return null;
  }

  switch (parsed.type) {
    case "ping":
      return { type: "ping" };

    case "pong":
      return { type: "pong" };

    case "join":
      if (!isValidRoomId(parsed.roomId)) return null;
      if (typeof parsed.peerId !== "string" || parsed.peerId.length < 2 || parsed.peerId.length > 64) {
        return null;
      }
      return {
        type: "join",
        roomId: parsed.roomId,
        peerId: parsed.peerId,
      };

    case "joined":
      if (!isValidRoomId(parsed.roomId) || typeof parsed.peerId !== "string" || typeof parsed.peerCount !== "number") {
        return null;
      }
      return {
        type: "joined",
        roomId: parsed.roomId,
        peerId: parsed.peerId,
        peerCount: parsed.peerCount,
        peers: Array.isArray(parsed.peers)
          ? parsed.peers.filter((p): p is string => typeof p === "string")
          : undefined,
      };

    case "peer-joined":
      if (!isValidRoomId(parsed.roomId) || typeof parsed.peerId !== "string") {
        return null;
      }
      return {
        type: "peer-joined",
        roomId: parsed.roomId,
        peerId: parsed.peerId,
      };

    case "peer-left":
      if (!isValidRoomId(parsed.roomId)) return null;
      return {
        type: "peer-left",
        roomId: parsed.roomId,
        peerId: typeof parsed.peerId === "string" ? parsed.peerId : undefined,
      };

    case "offer":
      if (!isValidRoomId(parsed.roomId) || !isValidSdp(parsed.sdp)) {
        return null;
      }
      return {
        type: "offer",
        roomId: parsed.roomId,
        sdp: parsed.sdp,
        peerId: typeof parsed.peerId === "string" ? parsed.peerId : undefined,
        targetPeerId:
          typeof parsed.targetPeerId === "string"
            ? parsed.targetPeerId
            : undefined,
      };

    case "answer":
      if (!isValidRoomId(parsed.roomId) || !isValidSdp(parsed.sdp)) {
        return null;
      }
      return {
        type: "answer",
        roomId: parsed.roomId,
        sdp: parsed.sdp,
        peerId: typeof parsed.peerId === "string" ? parsed.peerId : undefined,
        targetPeerId:
          typeof parsed.targetPeerId === "string"
            ? parsed.targetPeerId
            : undefined,
      };

    case "ice-candidate":
      if (!isValidRoomId(parsed.roomId) || !isValidCandidate(parsed.candidate)) {
        return null;
      }
      return {
        type: "ice-candidate",
        roomId: parsed.roomId,
        candidate: parsed.candidate,
        peerId: typeof parsed.peerId === "string" ? parsed.peerId : undefined,
        targetPeerId:
          typeof parsed.targetPeerId === "string"
            ? parsed.targetPeerId
            : undefined,
      };

    case "error":
      if (typeof parsed.code !== "string" || typeof parsed.message !== "string") {
        return null;
      }
      return {
        type: "error",
        code: parsed.code as SignalingErrorCode,
        message: parsed.message,
      };

    case "auth":
      if (typeof parsed.token !== "string" || parsed.token.length < 10) {
        return null;
      }
      return {
        type: "auth",
        token: parsed.token,
      };

    case "online-users":
      if (!Array.isArray(parsed.users)) {
        return null;
      }
      return {
        type: "online-users",
        users: parsed.users.filter(
          (u): u is OnlineUserSummary =>
            isObjectRecord(u) &&
            typeof u.userId === "string" &&
            typeof u.username === "string"
        ),
      };

    case "send-invite":
      if (!isValidRoomId(parsed.roomId)) {
        return null;
      }
      if (
        typeof parsed.targetUserId !== "string" &&
        typeof parsed.targetUsername !== "string"
      ) {
        return null;
      }
      return {
        type: "send-invite",
        targetUserId:
          typeof parsed.targetUserId === "string"
            ? parsed.targetUserId
            : undefined,
        targetUsername:
          typeof parsed.targetUsername === "string"
            ? parsed.targetUsername
            : undefined,
        roomId: parsed.roomId,
      };

    case "invite-sent":
      if (
        typeof parsed.targetUsername !== "string" ||
        !isValidRoomId(parsed.roomId)
      ) {
        return null;
      }
      return {
        type: "invite-sent",
        targetUsername: parsed.targetUsername,
        roomId: parsed.roomId,
      };

    case "invite-received":
      if (
        typeof parsed.fromUserId !== "string" ||
        typeof parsed.fromUsername !== "string" ||
        !isValidRoomId(parsed.roomId)
      ) {
        return null;
      }
      return {
        type: "invite-received",
        fromUserId: parsed.fromUserId,
        fromUsername: parsed.fromUsername,
        roomId: parsed.roomId,
      };

    case "invite-accepted":
      if (
        typeof parsed.username !== "string" ||
        !isValidRoomId(parsed.roomId)
      ) {
        return null;
      }
      return {
        type: "invite-accepted",
        username: parsed.username,
        roomId: parsed.roomId,
      };

    default:
      return null;
  }
}

export function serializeSignalingMessage(message: SignalingMessage): string {
  return JSON.stringify(message);
}

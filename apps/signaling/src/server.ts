import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import {
  MAX_PEERS_PER_ROOM,
  MAX_SIGNALING_PAYLOAD_BYTES,
  SIGNALING_HEARTBEAT_MS,
  parseSignalingMessage,
  serializeSignalingMessage,
  type OnlineUserSummary,
  type SignalingMessage,
} from "@p2p-share/protocol";
import {
  closeMongoConnection,
  findUserByUsername,
  isMongoConfigured,
  loginUser,
  pingMongo,
  registerUser,
  verifyAuthToken,
} from "./auth.js";
import { getOpenApiSpec, getSwaggerUiHtml } from "./openapi.js";

interface PeerSession {
  roomId: string;
  peerId: string;
}

const PORT = Number.parseInt(process.env.PORT ?? "8080", 10);
const HOST = process.env.HOST ?? "0.0.0.0";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

/**
 * Zero-database room registry.
 * Maps active roomId -> Set of connected peer WebSockets (strictly capped at 2).
 */
const rooms = new Map<string, Set<WebSocket>>();

/**
 * Ephemeral socket session state (garbage-collected automatically when socket is closed).
 */
const peerSessions = new WeakMap<WebSocket, PeerSession>();
const aliveSockets = new WeakSet<WebSocket>();

/**
 * Authenticated online user presence registry (userId -> { ws, user }).
 */
const onlineUsers = new Map<
  string,
  { ws: WebSocket; user: OnlineUserSummary & { email?: string } }
>();
const socketToUserId = new WeakMap<WebSocket, string>();

function getOnlineUserList(): OnlineUserSummary[] {
  return Array.from(onlineUsers.values(), (entry) => entry.user);
}

function broadcastOnlineUsers(): void {
  const payload = serializeSignalingMessage({
    type: "online-users",
    users: getOnlineUserList(),
  });
  for (const { ws } of onlineUsers.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function removeOnlineUser(ws: WebSocket): void {
  const userId = socketToUserId.get(ws);
  if (!userId) return;
  socketToUserId.delete(ws);
  const entry = onlineUsers.get(userId);
  if (entry && entry.ws === ws) {
    onlineUsers.delete(userId);
    broadcastOnlineUsers();
  }
}

function sendSignaling(ws: WebSocket, message: SignalingMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(serializeSignalingMessage(message));
  }
}

function relayToRoomPeer(
  roomId: string,
  sender: WebSocket,
  message: SignalingMessage,
  targetPeerId?: string
): void {
  const roomPeers = rooms.get(roomId);
  if (!roomPeers) return;

  const serialized = serializeSignalingMessage(message);
  for (const client of roomPeers) {
    if (client === sender || client.readyState !== WebSocket.OPEN) continue;
    if (targetPeerId) {
      const targetSession = peerSessions.get(client);
      if (targetSession?.peerId !== targetPeerId) continue;
    }
    client.send(serialized);
  }
}

function leaveCurrentRoom(ws: WebSocket): void {
  const session = peerSessions.get(ws);
  if (!session) return;

  peerSessions.delete(ws);
  const { roomId, peerId } = session;
  const roomPeers = rooms.get(roomId);
  if (!roomPeers) return;

  roomPeers.delete(ws);

  if (roomPeers.size === 0) {
    // Auto-cleanup empty rooms immediately
    rooms.delete(roomId);
    console.log(`[signaling] Room "${roomId}" closed (0 peers remaining, active rooms: ${rooms.size})`);
  } else {
    relayToRoomPeer(roomId, ws, {
      type: "peer-left",
      roomId,
      peerId,
    });
    console.log(`[signaling] Peer "${peerId}" left room "${roomId}" (${roomPeers.size} peer remaining)`);
  }
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 32 * 1024) {
      throw new Error("Request body too large");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: Record<string, unknown>
): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
  res.end(JSON.stringify(body));
}

const authRateLimit = new Map<string, { count: number; resetAt: number }>();

function isAuthRateLimited(req: http.IncomingMessage): boolean {
  const ip =
    (typeof req.headers["x-forwarded-for"] === "string"
      ? req.headers["x-forwarded-for"].split(",")[0]?.trim()
      : undefined) ??
    req.socket.remoteAddress ??
    "unknown";
  const now = Date.now();
  const entry = authRateLimit.get(ip);
  if (!entry || entry.resetAt <= now) {
    authRateLimit.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 20;
}

const httpServer = http.createServer(async (req, res) => {
  const requestOrigin = req.headers.origin;
  if (ALLOWED_ORIGINS.length > 0 && requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) {
    res.setHeader("Access-Control-Allow-Origin", requestOrigin);
    res.setHeader("Vary", "Origin");
  } else if (ALLOWED_ORIGINS.length === 0) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "POST" && req.url === "/api/auth/register") {
    if (isAuthRateLimited(req)) {
      sendJson(res, 429, { error: "Too many requests. Please wait a minute." });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const result = await registerUser(
        String(body.username ?? ""),
        String(body.email ?? ""),
        String(body.password ?? "")
      );
      sendJson(res, 201, result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Registration failed.";
      sendJson(res, 400, { error: message });
    }
    return;
  }

  if (req.method === "POST" && req.url === "/api/auth/login") {
    if (isAuthRateLimited(req)) {
      sendJson(res, 429, { error: "Too many requests. Please wait a minute." });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const result = await loginUser(
        String(body.identifier ?? body.email ?? ""),
        String(body.password ?? "")
      );
      sendJson(res, 200, result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed.";
      sendJson(res, 401, { error: message });
    }
    return;
  }

  if (req.method === "GET" && req.url === "/api/auth/me") {
    const authHeader = req.headers.authorization ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const payload = verifyAuthToken(token);
    if (!payload) {
      sendJson(res, 401, { error: "Invalid or expired session token." });
      return;
    }
    sendJson(res, 200, {
      user: {
        userId: payload.sub,
        username: payload.username,
        email: payload.email,
      },
    });
    return;
  }

  if (req.method === "GET" && req.url === "/api/users/online") {
    sendJson(res, 200, { users: getOnlineUserList() });
    return;
  }

  if (req.method === "GET" && req.url?.startsWith("/api/users/check")) {
    const urlObj = new URL(req.url, "http://localhost");
    const raw = (urlObj.searchParams.get("identifier") ?? "")
      .trim()
      .replace(/^@/, "")
      .toLowerCase();
    if (!raw) {
      sendJson(res, 400, { status: "not_found", error: "Identifier required" });
      return;
    }

    for (const entry of onlineUsers.values()) {
      if (
        entry.user.username.toLowerCase() === raw ||
        entry.user.email?.toLowerCase() === raw
      ) {
        sendJson(res, 200, {
          status: "online",
          username: entry.user.username,
        });
        return;
      }
    }

    const dbUser = await findUserByUsername(raw).catch(() => null);
    sendJson(res, 200, {
      status: dbUser ? "offline" : "not_found",
      username: dbUser?.username,
    });
    return;
  }

  if (req.method === "GET" && req.url === "/openapi.json") {
    const hostHeader = req.headers.host ?? `localhost:${PORT}`;
    const proto = req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
    sendJson(res, 200, getOpenApiSpec(`${proto}://${hostHeader}`));
    return;
  }

  if (req.method === "GET" && (req.url === "/api-docs" || req.url === "/api-docs/")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(getSwaggerUiHtml());
    return;
  }

  if (req.url === "/health" || req.url === "/healthz") {
    const mongoAlive = await pingMongo();
    sendJson(res, 200, {
      status: "ok",
      service: "p2p-share-signaling",
      storage: "none",
      mongoConfigured: isMongoConfigured(),
      mongoAlive,
      activeRooms: rooms.size,
      onlineUsers: onlineUsers.size,
      uptimeSeconds: Math.floor(process.uptime()),
    });
    return;
  }

  sendJson(res, 200, {
    service: "Zero-Storage WebRTC Signaling Server",
    protocol: "ws",
    note: "Connect via WebSocket to exchange WebRTC SDP and ICE candidates. File payloads are never accepted.",
  });
});

const wss = new WebSocketServer({
  server: httpServer,
  maxPayload: MAX_SIGNALING_PAYLOAD_BYTES,
  verifyClient: ({ origin }, done) => {
    if (ALLOWED_ORIGINS.length === 0 || !origin) {
      done(true);
      return;
    }
    if (ALLOWED_ORIGINS.includes(origin)) {
      done(true);
    } else {
      done(false, 403, "Origin not allowed");
    }
  },
});

wss.on("connection", (ws) => {
  aliveSockets.add(ws);

  ws.on("pong", () => {
    aliveSockets.add(ws);
  });

  ws.on("message", (rawData, isBinary) => {
    // Strictly reject any binary payloads — file bytes must never pass through the signaling server
    if (isBinary) {
      sendSignaling(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message:
          "Binary payloads are strictly prohibited. Stream file data directly peer-to-peer via WebRTC DataChannel.",
      });
      ws.close(1003, "Binary data prohibited");
      return;
    }

    const text = Buffer.isBuffer(rawData)
      ? rawData.toString("utf-8")
      : Array.isArray(rawData)
        ? Buffer.concat(rawData).toString("utf-8")
        : Buffer.from(rawData).toString("utf-8");

    const message = parseSignalingMessage(text);
    if (!message) {
      sendSignaling(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Malformed or unsupported signaling JSON message.",
      });
      return;
    }

    switch (message.type) {
      case "ping": {
        aliveSockets.add(ws);
        sendSignaling(ws, { type: "pong" });
        return;
      }

      case "pong": {
        aliveSockets.add(ws);
        return;
      }

      case "auth": {
        const payload = verifyAuthToken(message.token);
        if (!payload) {
          sendSignaling(ws, {
            type: "error",
            code: "INVALID_MESSAGE",
            message: "Invalid or expired authentication token.",
          });
          return;
        }

        removeOnlineUser(ws);
        const user: OnlineUserSummary & { email?: string } = {
          userId: payload.sub,
          username: payload.username,
          email: payload.email,
        };
        onlineUsers.set(payload.sub, { ws, user });
        socketToUserId.set(ws, payload.sub);
        return;
      }

      case "send-invite": {
        const senderId = socketToUserId.get(ws);
        if (!senderId) {
          sendSignaling(ws, {
            type: "error",
            code: "INVALID_MESSAGE",
            message: "Sign in to send direct transfer invites.",
          });
          return;
        }
        const senderEntry = onlineUsers.get(senderId);
        let targetEntry = message.targetUserId
          ? onlineUsers.get(message.targetUserId)
          : undefined;

        if (!targetEntry && message.targetUsername) {
          const cleanTarget = message.targetUsername
            .trim()
            .replace(/^@/, "")
            .toLowerCase();
          for (const entry of onlineUsers.values()) {
            if (
              entry.user.username.toLowerCase() === cleanTarget ||
              entry.user.email?.toLowerCase() === cleanTarget
            ) {
              targetEntry = entry;
              break;
            }
          }
        }

        if (
          !senderEntry ||
          !targetEntry ||
          targetEntry.ws.readyState !== WebSocket.OPEN
        ) {
          const cleanName = message.targetUsername?.trim().replace(/^@/, "") ?? "";
          if (cleanName) {
            void findUserByUsername(cleanName)
              .then((dbUser) => {
                sendSignaling(ws, {
                  type: "error",
                  code: "INVALID_MESSAGE",
                  message: dbUser
                    ? `User @${dbUser.username} is currently offline.`
                    : `User @${cleanName} not found.`,
                });
              })
              .catch(() => {
                sendSignaling(ws, {
                  type: "error",
                  code: "INVALID_MESSAGE",
                  message: `User @${cleanName} is currently offline.`,
                });
              });
            return;
          }

          sendSignaling(ws, {
            type: "error",
            code: "INVALID_MESSAGE",
            message: "Target user is currently offline.",
          });
          return;
        }

        if (targetEntry.user.userId === senderEntry.user.userId) {
          sendSignaling(ws, {
            type: "error",
            code: "INVALID_MESSAGE",
            message: "You cannot send an invite to yourself.",
          });
          return;
        }

        sendSignaling(targetEntry.ws, {
          type: "invite-received",
          fromUserId: senderEntry.user.userId,
          fromUsername: senderEntry.user.username,
          roomId: message.roomId,
        });
        sendSignaling(ws, {
          type: "invite-sent",
          targetUsername: targetEntry.user.username,
          roomId: message.roomId,
        });
        return;
      }

      case "invite-accepted": {
        relayToRoomPeer(message.roomId, ws, {
          type: "invite-accepted",
          roomId: message.roomId,
          username: message.username,
        });
        return;
      }

      case "join": {
        // Clean up previous room membership if this socket was already in another room
        const existing = peerSessions.get(ws);
        if (existing && existing.roomId === message.roomId) {
          const currentSet = rooms.get(message.roomId);
          sendSignaling(ws, {
            type: "joined",
            roomId: message.roomId,
            peerId: existing.peerId,
            peerCount: currentSet?.size ?? 1,
          });
          return;
        }
        if (existing) {
          leaveCurrentRoom(ws);
        }

        let roomPeers = rooms.get(message.roomId);
        if (
          Number.isFinite(MAX_PEERS_PER_ROOM) &&
          roomPeers &&
          roomPeers.size >= MAX_PEERS_PER_ROOM
        ) {
          sendSignaling(ws, {
            type: "error",
            code: "ROOM_FULL",
            message: `Room "${message.roomId}" is full.`,
          });
          ws.close(4003, "Room full");
          return;
        }

        if (!roomPeers) {
          roomPeers = new Set<WebSocket>();
          rooms.set(message.roomId, roomPeers);
        }

        roomPeers.add(ws);
        peerSessions.set(ws, {
          roomId: message.roomId,
          peerId: message.peerId,
        });

        const existingPeerIds: string[] = [];
        for (const client of roomPeers) {
          if (client === ws) continue;
          const s = peerSessions.get(client);
          if (s) existingPeerIds.push(s.peerId);
        }

        // Acknowledge join to the joining client with existing peerIds in the room
        sendSignaling(ws, {
          type: "joined",
          roomId: message.roomId,
          peerId: message.peerId,
          peerCount: roomPeers.size,
          peers: existingPeerIds,
        });

        // Notify the existing peer in the same room so WebRTC negotiation starts immediately
        relayToRoomPeer(message.roomId, ws, {
          type: "peer-joined",
          roomId: message.roomId,
          peerId: message.peerId,
        });

        // If this joining socket is an authenticated user, notify the room that they accepted
        const authedUserId = socketToUserId.get(ws);
        const authedEntry = authedUserId ? onlineUsers.get(authedUserId) : undefined;
        if (authedEntry) {
          relayToRoomPeer(message.roomId, ws, {
            type: "invite-accepted",
            roomId: message.roomId,
            username: authedEntry.user.username,
          });
        }

        console.log(
          `[signaling] Peer "${message.peerId}" joined room "${message.roomId}" (${roomPeers.size}/${MAX_PEERS_PER_ROOM} peers)`
        );
        return;
      }

      case "offer":
      case "answer":
      case "ice-candidate": {
        const session = peerSessions.get(ws);
        if (!session || session.roomId !== message.roomId) {
          sendSignaling(ws, {
            type: "error",
            code: "NOT_IN_ROOM",
            message: "You must join this room before sending WebRTC signaling frames.",
          });
          return;
        }

        relayToRoomPeer(
          session.roomId,
          ws,
          {
            ...message,
            peerId: session.peerId,
          },
          message.targetPeerId
        );
        return;
      }

      default: {
        sendSignaling(ws, {
          type: "error",
          code: "INVALID_MESSAGE",
          message: "Unsupported client signaling message type.",
        });
      }
    }
  });

  ws.on("close", () => {
    leaveCurrentRoom(ws);
    removeOnlineUser(ws);
  });

  ws.on("error", (err) => {
    console.error("[signaling] WebSocket error:", err.message);
    leaveCurrentRoom(ws);
    removeOnlineUser(ws);
  });
});

// Transport-level keepalive sweep to evict silently dropped NAT connections
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (!aliveSockets.has(ws)) {
      leaveCurrentRoom(ws);
      ws.terminate();
      continue;
    }
    aliveSockets.delete(ws);
    ws.ping();
  }
}, SIGNALING_HEARTBEAT_MS);

heartbeatTimer.unref();

function shutdown(signal: string): void {
  console.log(`\n[signaling] Received ${signal}, shutting down cleanly...`);
  clearInterval(heartbeatTimer);

  for (const ws of wss.clients) {
    ws.close(1001, "Server shutting down");
  }

  rooms.clear();
  onlineUsers.clear();
  wss.close(() => {
    httpServer.close(() => {
      void closeMongoConnection().finally(() => {
        process.exit(0);
      });
    });
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

httpServer.listen(PORT, HOST, () => {
  console.log(
    `[signaling] Zero-Storage WebRTC Signaling Server listening on ws://${HOST}:${PORT}`
  );
  // Pre-warm MongoDB connection pool so first auth request has zero cold-start latency
  void pingMongo();
});

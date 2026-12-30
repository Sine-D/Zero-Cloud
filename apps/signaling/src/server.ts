import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import {
  MAX_PEERS_PER_ROOM,
  MAX_SIGNALING_PAYLOAD_BYTES,
  SIGNALING_HEARTBEAT_MS,
  parseSignalingMessage,
  serializeSignalingMessage,
  type SignalingMessage,
} from "@p2p-share/protocol";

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

function sendSignaling(ws: WebSocket, message: SignalingMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(serializeSignalingMessage(message));
  }
}

function relayToRoomPeer(
  roomId: string,
  sender: WebSocket,
  message: SignalingMessage
): void {
  const roomPeers = rooms.get(roomId);
  if (!roomPeers) return;

  const serialized = serializeSignalingMessage(message);
  for (const client of roomPeers) {
    if (client !== sender && client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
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

const httpServer = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/health" || req.url === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "p2p-share-signaling",
        storage: "none",
        activeRooms: rooms.size,
        uptimeSeconds: Math.floor(process.uptime()),
      })
    );
    return;
  }

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(
    JSON.stringify({
      service: "Zero-Storage WebRTC Signaling Server",
      protocol: "ws",
      note: "Connect via WebSocket to exchange WebRTC SDP and ICE candidates. File payloads are never accepted.",
    })
  );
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
        if (roomPeers && roomPeers.size >= MAX_PEERS_PER_ROOM) {
          sendSignaling(ws, {
            type: "error",
            code: "ROOM_FULL",
            message: `Room "${message.roomId}" is full. Maximum ${MAX_PEERS_PER_ROOM} peers are permitted for 1-to-1 P2P transfers.`,
          });
          ws.close(4003, "Room full (maximum 2 peers)");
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

        // Acknowledge join to the joining client
        sendSignaling(ws, {
          type: "joined",
          roomId: message.roomId,
          peerId: message.peerId,
          peerCount: roomPeers.size,
        });

        // Notify the existing peer in the same room so WebRTC negotiation starts immediately
        relayToRoomPeer(message.roomId, ws, {
          type: "peer-joined",
          roomId: message.roomId,
          peerId: message.peerId,
        });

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

        relayToRoomPeer(session.roomId, ws, {
          ...message,
          peerId: session.peerId,
        });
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
  });

  ws.on("error", (err) => {
    console.error("[signaling] WebSocket error:", err.message);
    leaveCurrentRoom(ws);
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
  wss.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

httpServer.listen(PORT, HOST, () => {
  console.log(
    `[signaling] Zero-Storage WebRTC Signaling Server listening on ws://${HOST}:${PORT}`
  );
});

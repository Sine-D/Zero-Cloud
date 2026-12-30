# ZeroCloud P2P — Zero-Storage File & Video Transfer

A production-ready, zero-storage **WebRTC Peer-to-Peer (P2P)** file and 4K video transfer platform built in a clean `pnpm` monorepo. Files stream directly between **Web Browsers** and the **Tauri v2 Desktop Companion App** with **$0 cloud storage cost**, **zero database**, and **direct-to-disk streaming** capable of handling **10GB+ files** without browser RAM spikes.

---

## Architecture Overview

```mermaid
sequenceDiagram
    participant Sender as Sender (Web / Desktop)
    participant Sig as Signaling Server (In-Memory Map)
    participant Receiver as Receiver (Web / Desktop)
    participant Disk as Receiver Disk (FileSystemWritableFileStream)

    Sender->>Sig: WS { type: "join", roomId, peerId }
    Sig-->>Sender: WS { type: "joined", peerCount: 1 }
    Receiver->>Sig: WS { type: "join", roomId, peerId }
    Sig-->>Receiver: WS { type: "joined", peerCount: 2 }
    Sig-->>Sender: WS { type: "peer-joined", peerId }

    Sender->>Sig: WS { type: "offer", sdp }
    Sig-->>Receiver: Relay SDP Offer
    Receiver->>Sig: WS { type: "answer", sdp }
    Sig-->>Sender: Relay SDP Answer
    Sender-->>Receiver: ICE Candidates (STUN / Optional TURN)

    Note over Sender,Receiver: Direct DTLS 1.3 Encrypted RTCDataChannel Open (Server Out of Path)

    Sender->>Receiver: DC JSON { type: "meta", id, name, size, mime }
    Receiver->>Disk: showSaveFilePicker() -> createWritable()
    Receiver->>Sender: DC JSON { type: "accept", id }
    loop 64KB File.slice() Chunks (Pause > 4MB / Resume <= 512KB)
        Sender->>Receiver: DC Binary ArrayBuffer (64 KB)
        Receiver->>Disk: Serialized writable.write(chunk)
    end
    Sender->>Receiver: DC JSON { type: "done", id }
    Receiver->>Disk: writable.close()
```

### Core Engineering Highlights

- **Zero Server Storage & Zero Database (`apps/signaling`)**: Lightweight Node.js + `ws` signaling server using an ephemeral `Map<string, Set<WebSocket>>`. Enforces a strict **2-peer maximum** per room (`4003 Room full` rejection for a 3rd peer), auto-deletes empty rooms immediately on disconnect, and rejects any binary WebSocket frames (`1003`) at the transport layer.
- **10GB+ Backpressure Engine (`apps/web/src/lib/p2p.ts`)**:
  - Slices files lazily in **`64 KB`** (`64 * 1024` bytes) increments via `File.slice()`.
  - Configures `RTCDataChannel` with `binaryType = "arraybuffer"` and `bufferedAmountLowThreshold = 512 * 1024` (`512 KB`).
  - Pauses reading/sending whenever `dataChannel.bufferedAmount > 4 * 1024 * 1024` (`4 MB`) and resumes cleanly on `bufferedamountlow` so sender memory usage stays flat (< 5 MB) regardless of file size.
- **Zero-RAM Receiver Disk Streaming**:
  - **Primary (Chrome, Edge, Tauri WebView2)**: Streams incoming binary chunks directly to disk via `window.showSaveFilePicker()` and serialized `FileSystemWritableFileStream` writes. Cancelled transfers invoke `writable.abort()` to discard partial swap files cleanly.
  - **Fallback (Firefox, Safari)**: Buffers chunks into an in-memory `Blob` and triggers an automatic download on `{ type: "done", id }`, displaying an explicit high-RAM warning gate when incoming files exceed **500 MB**.
- **Web ↔ Desktop Interoperability**: Both `apps/web` (Next.js App Router) and `apps/desktop` (Tauri v2 + Rust + Vite) consume `@p2p-share/protocol` and `@p2p-share/ui`, enabling seamless transfers between browser tabs and native desktop windows.

---

## Monorepo Structure

```text
.
├── packages/
│   ├── protocol/        # Shared TypeScript types, signaling schemas, chunk helpers, ICE config builder
│   └── ui/              # Shared React + Tailwind dark-mode UI (PeerStatusBadge, RoomControls, FileDropzone, TransferCard)
├── apps/
│   ├── signaling/       # Stateless Node.js + TypeScript WebSocket signaling server (in-memory Map)
│   ├── web/             # Next.js 15 (App Router, TypeScript, Tailwind CSS) — WebRTC + File System Access API
│   └── desktop/         # Tauri v2 + Rust + React/Vite — Desktop companion sharing @p2p-share/ui & @p2p-share/protocol
├── pnpm-workspace.yaml
└── package.json
```

---

## Prerequisites

- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9.0.0` (enable via `corepack enable` or `npm install -g pnpm`)
- **Rust & Cargo** *(optional — required only for building/running the native Tauri v2 window in `apps/desktop`; see [Tauri v2 Prerequisites](https://v2.tauri.app/start/prerequisites/))*

---

## Quick Start (Local Development)

### 1. Install Dependencies & Build Shared Packages

```bash
pnpm install
pnpm run build:packages
```

### 2. Configure Environment Variables (Optional for Localhost)

Default values work out-of-the-box on `localhost` (`ws://localhost:8080` and `http://localhost:3000`). To customize ports or add TURN server credentials:

```bash
cp apps/signaling/.env.example apps/signaling/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/desktop/.env.example apps/desktop/.env
```

### 3. Start the WebSocket Signaling Server (Terminal 1)

```bash
pnpm --filter @p2p-share/signaling dev
```

- Listens on `ws://localhost:8080`
- Health check endpoint: `http://localhost:8080/health`

### 4. Start the Next.js Web Application (Terminal 2)

```bash
pnpm --filter @p2p-share/web dev
```

- Open **`http://localhost:3000`** in Browser Window A and click **Create Room**.
- Copy the generated `http://localhost:3000/?room=<id>` share link (or scan the QR code) and open it in Browser Window B (or join the room code from the Desktop app).
- Drag and drop one or more files or multi-gigabyte videos to begin direct P2P streaming.

### 5. Start the Tauri v2 Desktop Companion App (Terminal 3)

To launch the native Tauri v2 + Rust desktop window:

```bash
pnpm --filter @p2p-share/desktop tauri:dev
```

*(You can also run the desktop frontend standalone in Vite without Rust installed via `pnpm --filter @p2p-share/desktop dev` on `http://localhost:1420`.)*

---

## Production Build & Typecheck Commands

```bash
# Build shared workspace packages (@p2p-share/protocol and @p2p-share/ui)
pnpm run build:packages

# Typecheck all packages and apps across the monorepo
pnpm run typecheck

# Build signaling server, Next.js web app, and Desktop Vite bundle for production
pnpm run build

# Build native OS installer/bundle for Tauri v2 Desktop app (requires Rust toolchain)
pnpm --filter @p2p-share/desktop tauri:build
```

---

## Environment Variables Reference

| Application | Variable | Default | Description |
| :--- | :--- | :--- | :--- |
| `apps/signaling` | `PORT` | `8080` | WebSocket & HTTP `/health` listening port |
| `apps/signaling` | `HOST` | `0.0.0.0` | Network interface bind address |
| `apps/signaling` | `ALLOWED_ORIGINS` | *(all)* | Optional comma-separated WebSocket origin allowlist |
| `apps/web` | `NEXT_PUBLIC_SIGNALING_URL` | `ws://localhost:8080` | Signaling server WebSocket endpoint (`wss://` in prod) |
| `apps/web` | `NEXT_PUBLIC_TURN_URL` | *(empty)* | Optional TURN URL(s), comma-separated |
| `apps/web` | `NEXT_PUBLIC_TURN_USER` | *(empty)* | Optional TURN username |
| `apps/web` | `NEXT_PUBLIC_TURN_PASS` | *(empty)* | Optional TURN credential / password |
| `apps/desktop` | `VITE_SIGNALING_URL` | `ws://localhost:8080` | Default signaling WebSocket URL in Desktop app |
| `apps/desktop` | `VITE_WEB_APP_URL` | `http://localhost:3000` | Web app base URL used for Desktop share links & QR codes |
| `apps/desktop` | `VITE_TURN_URL` | *(empty)* | Optional TURN URL(s), comma-separated |
| `apps/desktop` | `VITE_TURN_USER` | *(empty)* | Optional TURN username |
| `apps/desktop` | `VITE_TURN_PASS` | *(empty)* | Optional TURN credential / password |

<div align="center">

# ⚡ ZeroCloud P2P

**Zero-Storage, End-to-End Encrypted Peer-to-Peer File & 4K Video Transfer**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![WebRTC](https://img.shields.io/badge/WebRTC-DataChannel-333333?style=for-the-badge&logo=webrtc&logoColor=white)](https://webrtc.org/)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-FFC131?style=for-the-badge&logo=tauri&logoColor=black)](https://v2.tauri.app/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge)](./LICENSE)
[![Tests](https://img.shields.io/badge/Tests-Passing-10B981?style=for-the-badge&logo=checkmarx&logoColor=white)](#-automated-testing)

Stream **10GB+ files and 4K videos** directly from device to device with **$0 cloud storage cost**, **zero database**, and **direct-to-disk streaming**.

</div>

---

## ✨ Key Features

- 💸 **$0 Storage & Zero Database** — Files never touch a server or cloud bucket. The signaling server holds only ephemeral room pointers in an in-memory `Map`.
- 🚀 **10GB+ Large File Streaming** — Lazy `64 KB` `File.slice()` chunking paired with deterministic SCTP backpressure (`4 MB` pause ceiling / `512 KB` `bufferedamountlow` resume) keeps sender RAM flat.
- 💾 **Zero-RAM Direct Disk Writes** — Streams incoming chunks straight to disk via the **File System Access API** (`FileSystemWritableFileStream`) on Chrome, Edge, and Tauri WebView2.
- 🛡️ **Safe Browser Fallback** — Automatic `Blob` download fallback on Firefox/Safari with an explicit **>500 MB** memory warning gate.
- 🔐 **DTLS 1.3 End-to-End Encryption** — Mandatory WebRTC transport encryption; the signaling server relays only SDP & ICE candidates and strictly rejects binary frames.
- 🖥️ **Web ↔ Desktop Interoperability** — Seamless transfers between browser tabs (`apps/web`) and the native **Tauri v2 + Rust** desktop companion (`apps/desktop`) sharing `@p2p-share/protocol` and `@p2p-share/ui`.
- 🔗 **Instant Room Links & QR Codes** — One-click room creation, shareable `/?room=<id>` URLs, and scannable QR codes.

---

## 🏗️ Architecture & Data Flow

```mermaid
sequenceDiagram
    participant Sender as 🖥️ Sender (Web / Desktop)
    participant Sig as 📡 Signaling Server (In-Memory Map)
    participant Receiver as 💻 Receiver (Web / Desktop)
    participant Disk as 💾 Receiver Disk (WritableFileStream)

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

    Note over Sender,Receiver: 🔒 Direct DTLS 1.3 Encrypted RTCDataChannel Open (Server Out of Path)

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

---

## 📂 Monorepo Structure

```text
Zero-Cloud/
├── 📦 packages/
│   ├── protocol/        # Shared TypeScript types, signaling schemas, chunk helpers, ICE config
│   └── ui/              # Shared React + Tailwind dark-mode UI (Dropzone, RoomControls, TransferCard)
├── 🚀 apps/
│   ├── signaling/       # Stateless Node.js + ws signaling server (in-memory Map, 2-peer room cap)
│   ├── web/             # Next.js 15 (App Router, TypeScript, Tailwind CSS) web client
│   └── desktop/         # Tauri v2 + Rust + React/Vite desktop companion app
├── 📄 .env.example      # Root environment variable reference (no secrets committed)
├── 📄 pnpm-workspace.yaml
└── 📄 package.json
```

---

## 🛠️ Prerequisites

- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9.0.0`
- **Rust & Cargo** *(optional — required only for the native Tauri v2 desktop build in `apps/desktop`)*

---

## 🚀 Quick Start (Local Development)

### 1️⃣ Install Dependencies & Build Shared Packages

```bash
pnpm install
pnpm run build:packages
```

### 2️⃣ Configure Environment Variables *(Optional for Localhost)*

Default values work out-of-the-box on `localhost`. To customize ports or add your own TURN relay credentials locally, copy the example templates (never commit `.env` or `.env.local` files):

```bash
cp apps/signaling/.env.example apps/signaling/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/desktop/.env.example apps/desktop/.env
```

### 3️⃣ Start Services in Separate Terminals

- **Terminal 1 — Signaling Server (`ws://localhost:8080`, health at `/health`):**
  ```bash
  pnpm --filter @p2p-share/signaling dev
  ```
- **Terminal 2 — Next.js Web App (`http://localhost:3000`):**
  ```bash
  pnpm --filter @p2p-share/web dev
  ```
- **Terminal 3 — Tauri v2 Desktop Companion *(optional)*:**
  ```bash
  pnpm --filter @p2p-share/desktop tauri:dev
  ```
  *(Or run just the desktop Vite UI without Rust via `pnpm --filter @p2p-share/desktop dev` on `http://localhost:1420`.)*

---

## 🏗️ Build & Typecheck Commands

```bash
# Build shared workspace packages (@p2p-share/protocol & @p2p-share/ui)
pnpm run build:packages

# Typecheck all packages and apps across the monorepo
pnpm run typecheck

# Production build for signaling, web, and desktop frontend
pnpm run build

# Build native OS installer/bundle for Tauri v2 Desktop app (requires Rust)
pnpm --filter @p2p-share/desktop tauri:build
```

---

## ⚙️ Environment Variables Reference

| App | Variable | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `apps/signaling` | `PORT` | `8080` | WebSocket & HTTP `/health` listening port |
| `apps/signaling` | `HOST` | `0.0.0.0` | Network interface bind address |
| `apps/signaling` | `ALLOWED_ORIGINS` | *(all)* | Optional comma-separated WebSocket origin allowlist |
| `apps/web` | `NEXT_PUBLIC_SIGNALING_URL` | `ws://localhost:8080` | Signaling server WebSocket endpoint (`wss://` in prod) |
| `apps/web` | `NEXT_PUBLIC_TURN_URL` | *(empty)* | Optional TURN URL(s), comma-separated |
| `apps/web` | `NEXT_PUBLIC_TURN_USER` | *(empty)* | Optional TURN username |
| `apps/web` | `NEXT_PUBLIC_TURN_PASS` | *(empty)* | Optional TURN credential |
| `apps/desktop` | `VITE_SIGNALING_URL` | `ws://localhost:8080` | Default signaling WebSocket URL in Desktop app |
| `apps/desktop` | `VITE_WEB_APP_URL` | `http://localhost:3000` | Web app base URL for Desktop share links & QR codes |
| `apps/desktop` | `VITE_TURN_URL` | *(empty)* | Optional TURN URL(s), comma-separated |
| `apps/desktop` | `VITE_TURN_USER` | *(empty)* | Optional TURN username |
| `apps/desktop` | `VITE_TURN_PASS` | *(empty)* | Optional TURN credential |



---

## 📚 Interactive API Documentation (Swagger & Postman)

- **Swagger UI (Interactive):** Start `apps/signaling` and open **`http://localhost:8081/api-docs`** (or `https://your-signaling-url.onrender.com/api-docs` in production).
- **OpenAPI 3.0 Spec:** Available at **`/openapi.json`**.
- **Postman Collection:** Ready to import from [`docs/postman_collection.json`](./docs/postman_collection.json).

[![Import to Postman](https://img.shields.io/badge/Import%20to-Postman-FF6C37?style=for-the-badge&logo=postman&logoColor=white)](./docs/postman_collection.json)

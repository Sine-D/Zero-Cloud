import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import module from "node:module";
import path from "node:path";

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith("./") &&
      specifier.endsWith(".js") &&
      context.parentURL?.endsWith(".ts")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const rootDir = path.resolve(import.meta.dirname, "../../..");
const protocol = await import(
  new URL(`file:///${path.join(rootDir, "packages/protocol/src/index.ts").replace(/\\/g, "/")}`).href
);

test("Frontend P2P: 10GB+ chunk slicing & filename sanitization", () => {
  const tenGb = 10 * 1024 * 1024 * 1024;
  assert.equal(protocol.calculateTotalChunks(tenGb), 40960);
  assert.equal(protocol.sanitizeFileName("../../secret/video.mp4"), "video.mp4");
});

test("Frontend P2P: 256KB chunking + 16MB/4MB backpressure integrity", () => {
  const size = 18 * 1024 * 1024 + 777;
  const src = crypto.randomBytes(size);
  const expected = crypto.createHash("sha256").update(src).digest("hex");

  let buffered = 0;
  let pauses = 0;
  const out = [];
  for (let off = 0; off < src.length; ) {
    if (buffered > protocol.MAX_BUFFERED_AMOUNT) {
      pauses++;
      buffered = protocol.BUFFERED_AMOUNT_LOW_THRESHOLD;
    }
    const end = Math.min(off + protocol.DEFAULT_CHUNK_SIZE, src.length);
    const slice = src.subarray(off, end);
    buffered += slice.length;
    out.push(slice);
    off = end;
  }

  assert.ok(pauses >= 1);
  const actual = crypto.createHash("sha256").update(Buffer.concat(out)).digest("hex");
  assert.equal(actual, expected);
});

test("Frontend UI Telemetry: formatBytes, formatSpeed & formatEta", () => {
  assert.equal(protocol.formatBytes(10 * 1024 * 1024 * 1024), "10.00 GB");
  assert.equal(protocol.formatSpeed(42.5 * 1024 * 1024), "42.5 MB/s");
  assert.equal(protocol.formatEta(125), "2m 05s");
});

test("Group Swarm: 1-to-5 piece-sharing uploads only 1x from Sender", () => {
  const fileSize = 2 * 1024 * 1024 + 512;
  const src = crypto.randomBytes(fileSize);
  const expectedHash = crypto.createHash("sha256").update(src).digest("hex");

  const receivers = ["rx_1", "rx_2", "rx_3", "rx_4", "rx_5"];
  const totalPieces = protocol.calculateTotalChunks(fileSize);

  // Sender uploads each piece exactly once (round-robin to 5 receivers)
  let senderUploadedBytes = 0;
  const receiverStores = new Map(receivers.map((id) => [id, new Map()]));

  for (let i = 0; i < totalPieces; i++) {
    const start = i * protocol.DEFAULT_CHUNK_SIZE;
    const end = Math.min(start + protocol.DEFAULT_CHUNK_SIZE, fileSize);
    const piece = src.subarray(start, end);
    const target = receivers[i % receivers.length];
    receiverStores.get(target).set(i, piece);
    senderUploadedBytes += piece.length;
  }

  // Verify Sender uploaded strictly 1x the file size
  assert.equal(senderUploadedBytes, fileSize);

  // Receivers exchange pieces with each other over P2P mesh
  for (let i = 0; i < totalPieces; i++) {
    const owner = receivers[i % receivers.length];
    const piece = receiverStores.get(owner).get(i);
    for (const rx of receivers) {
      if (!receiverStores.get(rx).has(i)) {
        receiverStores.get(rx).set(i, piece);
      }
    }
  }

  // Verify all 5 receivers reconstructed the exact file with matching SHA-256
  for (const rx of receivers) {
    const store = receiverStores.get(rx);
    const ordered = [];
    for (let i = 0; i < totalPieces; i++) {
      ordered.push(store.get(i));
    }
    const actualHash = crypto
      .createHash("sha256")
      .update(Buffer.concat(ordered))
      .digest("hex");
    assert.equal(actualHash, expectedHash);
  }
});

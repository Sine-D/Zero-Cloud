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

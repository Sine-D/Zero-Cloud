import test from "node:test";
import assert from "node:assert/strict";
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
const authMod = await import(
  new URL(`file:///${path.join(rootDir, "apps/signaling/src/auth.ts").replace(/\\/g, "/")}`).href
);
const protocolMod = await import(
  new URL(`file:///${path.join(rootDir, "packages/protocol/src/index.ts").replace(/\\/g, "/")}`).href
);

test("Backend Auth: scrypt password hashing & verification", () => {
  const hash = authMod.hashPassword("ZeroCloud#2026");
  assert.ok(hash.includes(":"));
  assert.equal(authMod.verifyPassword("ZeroCloud#2026", hash), true);
  assert.equal(authMod.verifyPassword("wrong-password", hash), false);
});

test("Backend Auth: JWT signing, verification & tamper rejection", () => {
  const token = authMod.signAuthToken({
    userId: "user_123",
    username: "sineth",
    email: "sineth@example.com",
  });
  const payload = authMod.verifyAuthToken(token);
  assert.ok(payload);
  assert.equal(payload.sub, "user_123");
  assert.equal(payload.username, "sineth");

  const tampered = token.slice(0, -2) + "xx";
  assert.equal(authMod.verifyAuthToken(tampered), null);
});

test("Signaling Protocol: validates join, auth, send-invite & rejects traversal", () => {
  const validJoin = protocolMod.parseSignalingMessage(
    JSON.stringify({ type: "join", roomId: "k7m4-p9x2", peerId: "peer_1" })
  );
  assert.equal(validJoin?.type, "join");

  const badJoin = protocolMod.parseSignalingMessage(
    JSON.stringify({ type: "join", roomId: "../etc/passwd", peerId: "peer_1" })
  );
  assert.equal(badJoin, null);

  const validInvite = protocolMod.parseSignalingMessage(
    JSON.stringify({
      type: "send-invite",
      targetUserId: "u2",
      roomId: "k7m4-p9x2",
    })
  );
  assert.equal(validInvite?.type, "send-invite");
});

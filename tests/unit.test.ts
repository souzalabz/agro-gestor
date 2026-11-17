import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyPassword } from "../lib/password";
import {
  createSessionToken,
  hashToken,
  isSessionExpired,
} from "../lib/session";

test("senha: hash scrypt e verificação", async () => {
  const hash = await hashPassword("senha-forte-123");

  assert.match(hash, /^scrypt\$32768\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword("senha-forte-123", hash), true);
  assert.equal(await verifyPassword("senha-errada", hash), false);
});

test("senha: salt único por hash", async () => {
  const [a, b] = await Promise.all([
    hashPassword("mesma-senha-123"),
    hashPassword("mesma-senha-123"),
  ]);

  assert.notEqual(a, b);
  assert.equal(await verifyPassword("mesma-senha-123", a), true);
  assert.equal(await verifyPassword("mesma-senha-123", b), true);
});

test("senha: formato inválido não autentica", async () => {
  assert.equal(await verifyPassword("x", "lixo"), false);
  assert.equal(await verifyPassword("x", "scrypt$1$2$3$4"), false);
});

test("sessão: expira por tempo absoluto e por inatividade", () => {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  assert.equal(
    isSessionExpired(new Date(now + day), new Date(now), now),
    false,
  );
  assert.equal(
    isSessionExpired(new Date(now - day), new Date(now), now),
    true,
  );
  assert.equal(
    isSessionExpired(new Date(now + 30 * day), new Date(now - 15 * day), now),
    true,
  );
});

test("sessão: token opaco e hash determinístico", () => {
  const token = createSessionToken();

  assert.ok(token.length >= 40);
  assert.notEqual(token, createSessionToken());
  assert.equal(hashToken(token), hashToken(token));
  assert.notEqual(hashToken(token), hashToken(createSessionToken()));
  assert.match(hashToken(token), /^[0-9a-f]{64}$/);
});

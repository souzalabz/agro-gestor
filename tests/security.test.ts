import assert from "node:assert/strict";
import test from "node:test";
import { csvCell } from "../lib/reports";
import { databaseConfigError, databaseSslConfig } from "../lib/db-env";
import { databaseSslFromEnv } from "../lib/db-ssl";
import { checkRateLimit, resetRateLimit } from "../lib/rate-limit";
import { safeHost, safeIp, safeNextPath } from "../lib/safe-redirect";

test("segurança: impede open redirect e host header malicioso", () => {
  assert.equal(safeNextPath("/painel"), "/painel");
  assert.equal(safeNextPath("/fazendas/1?x=1#top"), "/fazendas/1?x=1#top");
  assert.equal(safeNextPath("//evil.example"), "/painel");
  assert.equal(safeNextPath("/\\evil.example"), "/painel");
  assert.equal(safeNextPath("https://evil.example"), "/painel");
  assert.equal(safeNextPath("javascript:alert(1)"), "/painel");
  assert.equal(safeNextPath("/ok\nLocation: //evil"), "/painel");
  assert.equal(safeNextPath(null), "/painel");

  assert.equal(safeHost("app.agrogestor.com.br"), "app.agrogestor.com.br");
  assert.equal(safeHost("localhost:3000"), "localhost:3000");
  assert.equal(safeHost("evil.com/path"), null);
  assert.equal(safeHost("user@evil.com"), null);
  assert.equal(safeHost("evil.com:999999"), null);
  assert.equal(safeHost(""), null);
});

test("segurança: produção exige Postgres e não aceita PGlite por acidente", () => {
  assert.equal(databaseConfigError({ NODE_ENV: "development" }), null);
  assert.equal(
    databaseConfigError({ NODE_ENV: "production", DATABASE_URL: "postgres://x" }),
    null,
  );
  assert.equal(
    databaseConfigError({
      NODE_ENV: "production",
      ALLOW_PGLITE_PRODUCTION: "1",
    }),
    null,
  );
  const error = databaseConfigError({ NODE_ENV: "production" });
  assert.ok(error);
  assert.match(error!, /DATABASE_URL/);
});

test("segurança: SSL do Postgres é explícito por ambiente", () => {
  assert.equal(databaseSslConfig({}), undefined);
  assert.equal(databaseSslConfig({ DATABASE_SSL: "disable" }), false);
  assert.deepEqual(databaseSslConfig({ DATABASE_SSL: "require" }), {
    rejectUnauthorized: false,
  });
  assert.deepEqual(databaseSslConfig({ DATABASE_SSL: "verify-full" }), {
    rejectUnauthorized: true,
  });
  assert.deepEqual(
    databaseSslConfig({
      DATABASE_SSL: "verify-full",
      DATABASE_CA_CERT: "-----BEGIN CERTIFICATE-----",
    }),
    { rejectUnauthorized: true, ca: "-----BEGIN CERTIFICATE-----" },
  );
  assert.throws(() => databaseSslConfig({ DATABASE_SSL: "banana" }));
});

test("segurança: CA do Postgres pode vir em base64 para a Vercel", () => {
  const pem = "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----";
  const config = databaseSslFromEnv({
    DATABASE_SSL: "verify-full",
    DATABASE_CA_CERT_BASE64: Buffer.from(pem).toString("base64"),
  });
  assert.deepEqual(config, { rejectUnauthorized: true, ca: pem });
  assert.throws(() => databaseSslFromEnv({ DATABASE_CA_CERT_BASE64: "x" }));
});

test("segurança: IP de cabeçalho é validado antes de ir ao banco", () => {
  assert.equal(safeIp("203.0.113.10"), "203.0.113.10");
  assert.equal(safeIp(" 198.51.100.7 "), "198.51.100.7");
  assert.equal(safeIp("2001:db8::1"), "2001:db8::1");
  assert.equal(safeIp("999.0.0.1"), null);
  assert.equal(safeIp("203.0.113"), null);
  assert.equal(safeIp("evil; drop table x"), null);
  assert.equal(safeIp(""), null);
  assert.equal(safeIp(null), null);
});

test("segurança: rate limit bloqueia e libera após a janela", () => {
  const key = `test:${Date.now()}:${Math.random()}`;
  resetRateLimit(key);
  const start = 1_000_000;

  assert.equal(checkRateLimit(key, 2, 60_000, start).allowed, true);
  assert.equal(checkRateLimit(key, 2, 60_000, start + 1).allowed, true);
  const blocked = checkRateLimit(key, 2, 60_000, start + 2);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  assert.equal(
    checkRateLimit(key, 2, 60_000, start + 60_001).allowed,
    true,
  );
  resetRateLimit(key);
});

test("segurança: CSV neutraliza fórmula em célula de texto", () => {
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("+1+1"), "'+1+1");
  assert.equal(csvCell("-2+3"), "'-2+3");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("texto normal"), "texto normal");
  assert.equal(csvCell(-2), "-2");
});

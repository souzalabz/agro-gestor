import { sql } from "drizzle-orm";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { createRequire } from "node:module";
import { Pool } from "pg";
import { databaseConfigError } from "../lib/db-env";
import { databaseSslFromEnv } from "../lib/db-ssl";
import * as schema from "./schema";

/**
 * Runtime do banco.
 *
 * - Runtime normal: Postgres via DATABASE_URL (obrigatório).
 * - Testes/exportação: PGlite, somente com AGRO_TEST_PGLITE=1.
 *
 * A conexão administrativa deve ser membro de `app_client` para que
 * `asUser()` consiga trocar de papel. Em produção, o role de conexão
 * precisa de BYPASSRLS (app_service) ou ser membro de app_client.
 */
export type Db = PgliteDatabase<typeof schema>;

export interface RawClient {
  exec(script: string): Promise<void>;
  query<T = Record<string, unknown>>(
    script: string,
    params?: unknown[],
  ): Promise<T[]>;
  close(): Promise<void>;
}

interface Runtime {
  db: Db;
  raw: RawClient;
}

const globalRef = globalThis as typeof globalThis & {
  __agroRuntime?: Runtime;
};

function assertDatabaseConfig() {
  const error = databaseConfigError(process.env);
  if (error) throw new Error(error);
}

function createPglite(): Runtime {
  // Carregamento tardio: produção/Postgres nunca importa o WASM do PGlite.
  const nodeRequire = createRequire(import.meta.url);
  const { PGlite } = nodeRequire("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = nodeRequire("drizzle-orm/pglite") as typeof import("drizzle-orm/pglite");

  const client = new PGlite(process.env.PGLITE_DIR ?? ".pglite");
  const database = drizzlePglite(client, { schema });

  return {
    db: database,
    raw: {
      exec: async (script) => {
        await client.exec(script);
      },
      query: async <T,>(script: string, params?: unknown[]) => {
        const result = await client.query(script, params);
        return result.rows as T[];
      },
      close: () => client.close(),
    },
  };
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function createPostgres(): Runtime {
  const ssl = databaseSslFromEnv(process.env);
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ...(ssl === undefined ? {} : { ssl }),
    max: positiveInteger(process.env.DATABASE_POOL_MAX, 10),
    connectionTimeoutMillis: positiveInteger(
      process.env.DATABASE_CONNECT_TIMEOUT_MS,
      10_000,
    ),
    idleTimeoutMillis: 30_000,
    application_name: "agrogestor",
  });

  return {
    db: drizzlePg(pool, { schema }) as unknown as Db,
    raw: {
      exec: async (script) => {
        await pool.query(script);
      },
      query: async <T,>(script: string, params?: unknown[]) => {
        const result = await pool.query(script, params as unknown[]);
        return result.rows as T[];
      },
      close: () => pool.end(),
    },
  };
}

export function getRuntime(): Runtime {
  assertDatabaseConfig();
  globalRef.__agroRuntime ??= process.env.DATABASE_URL
    ? createPostgres()
    : createPglite();
  return globalRef.__agroRuntime;
}

export function getDb(): Db {
  return getRuntime().db;
}

export function getRaw(): RawClient {
  return getRuntime().raw;
}

/**
 * Executa um bloco como usuário autenticado, com RLS ativa.
 * Sem `app.user_id`, todas as políticas negam acesso.
 */
export async function asUser<T>(
  userId: string,
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    await tx.execute(sql.raw("set local role app_client"));
    // tx expõe a mesma API de query do Db; o cast evita duplicar tipos do driver.
    return fn(tx as unknown as Db);
  });
}

export async function closeDb(): Promise<void> {
  const runtime = globalRef.__agroRuntime;
  if (runtime) {
    await runtime.raw.close();
    delete globalRef.__agroRuntime;
  }
}

import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/pg";

export const dynamic = "force-dynamic";

type HealthResult = {
  ok: boolean;
  stage: "env" | "database" | "schema" | "role" | "ready";
  code: string;
};

function errorCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      if ("code" in current) {
        const code = (current as { code?: unknown }).code;
        if (code) return String(code);
      }
      const message =
        "message" in current
          ? String((current as { message?: unknown }).message ?? "")
          : "";
      if (message.includes("self-signed certificate")) {
        return "SELF_SIGNED_CERT_IN_CHAIN";
      }
      if (message.includes("password authentication failed")) {
        return "28P01";
      }
      if (message.includes("timeout")) return "TIMEOUT";
      if (message.includes("ENOTFOUND")) return "ENOTFOUND";
      if (message.includes("ECONNREFUSED")) return "ECONNREFUSED";
      current = "cause" in current ? (current as { cause?: unknown }).cause : null;
      continue;
    }
    break;
  }
  if (error instanceof Error && error.name) return error.name;
  return "UNKNOWN";
}

async function checkDatabase(): Promise<HealthResult> {
  if (!process.env.DATABASE_URL?.trim()) {
    return { ok: false, stage: "env", code: "MISSING_DATABASE_URL" };
  }

  try {
    const db = getDb();
    await db.execute(sql`select 1`);

    const table = (await db.execute(
      sql`select to_regclass('public.app_user') as name`,
    )) as unknown as { rows?: Array<{ name: string | null }> };
    if (!table.rows?.[0]?.name) {
      return { ok: false, stage: "schema", code: "MIGRATIONS_MISSING" };
    }

    // O login precisa ler password_hash. Se o runtime estiver como app_client
    // (sem o papel padrão app_service), esta consulta falha e o login quebra.
    await db.execute(sql`select password_hash from app_user limit 1`);

    return { ok: true, stage: "ready", code: "OK" };
  } catch (error) {
    const code = errorCode(error);
    if (code === "42501") {
      return { ok: false, stage: "role", code: "ROLE_CANNOT_LOGIN" };
    }
    return { ok: false, stage: "database", code };
  }
}

export async function GET() {
  const result = await checkDatabase();
  return NextResponse.json(result, {
    status: result.ok ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}

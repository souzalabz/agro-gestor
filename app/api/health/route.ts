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
  if (error && typeof error === "object" && "code" in error) {
    return String((error as { code?: unknown }).code ?? "UNKNOWN");
  }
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

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { MAX_PULL_LIMIT, pullChanges } from "@/server/services/sync";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return fail("UNAUTHENTICATED", "Faça login para sincronizar.", 401);
  }

  const rate = checkRateLimit(
    `sync:pull:${session.user.id}`,
    180,
    60 * 1000,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Muitas leituras. Aguarde." } },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const url = new URL(request.url);
  const orgId =
    url.searchParams.get("org_id") ??
    session.active?.membership.orgId ??
    null;

  if (!orgId) {
    return fail("FORBIDDEN", "Nenhuma organização ativa.", 403);
  }

  const allowed = session.memberships.some(
    (item) => item.membership.orgId === orgId,
  );
  if (!allowed) {
    return fail("FORBIDDEN", "Sem acesso a esta organização.", 403);
  }

  const sinceRaw = url.searchParams.get("since") ?? "0";
  const since = Number(sinceRaw);
  if (!Number.isSafeInteger(since) || since < 0) {
    return fail("VALIDATION_ERROR", "Cursor inválido.", 400);
  }

  const limitRaw = Number(
    url.searchParams.get("limit") ?? String(MAX_PULL_LIMIT),
  );
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(Math.trunc(limitRaw), 1), MAX_PULL_LIMIT)
    : MAX_PULL_LIMIT;

  const farmId = url.searchParams.get("farm_id");
  if (farmId && !z.string().uuid().safeParse(farmId).success) {
    return fail("VALIDATION_ERROR", "Fazenda inválida.", 400);
  }

  try {
    const result = await pullChanges(
      session.user.id,
      orgId,
      since,
      farmId,
      limit,
    );
    return NextResponse.json({
      ...result,
      server_time: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Falha no pull de sincronização:", error);
    return fail("INTERNAL", "Não foi possível ler as mudanças.", 500);
  }
}

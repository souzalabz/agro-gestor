import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { bootstrapPackage } from "@/server/services/sync";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return fail("UNAUTHENTICATED", "Faça login para sincronizar.", 401);
  }

  const rate = checkRateLimit(
    `sync:bootstrap:${session.user.id}`,
    10,
    60 * 1000,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Aguarde para baixar de novo." } },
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

  try {
    const pkg = await bootstrapPackage(session.user.id, orgId);
    return NextResponse.json(pkg);
  } catch (error) {
    console.error("Falha no bootstrap de sincronização:", error);
    return fail("INTERNAL", "Não foi possível montar o pacote inicial.", 500);
  }
}

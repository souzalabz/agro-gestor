import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { pushMutations, pushSchema } from "@/server/services/sync";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return fail("UNAUTHENTICATED", "Faça login para sincronizar.", 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("VALIDATION_ERROR", "Corpo da requisição inválido.", 400);
  }

  const parsed = pushSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Lote de sincronização inválido.",
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            issue: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }

  const { device_id: deviceId, mutations } = parsed.data;
  const orgId = parsed.data.org_id ?? session.active?.membership.orgId ?? null;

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
    const results = await pushMutations(
      session.user.id,
      orgId,
      mutations,
      deviceId ?? null,
    );
    return NextResponse.json({ results }, { status: 207 });
  } catch (error) {
    console.error("Falha no push de sincronização:", error);
    return fail("INTERNAL", "Não foi possível aplicar o lote.", 500);
  }
}

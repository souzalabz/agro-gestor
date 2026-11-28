import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { pushMutations, pushSchema } from "@/server/services/sync";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const MAX_BODY_BYTES = 1_000_000;

class PayloadTooLargeError extends Error {}

async function readJsonLimited(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }

  if (!request.body) {
    return JSON.parse(await request.text());
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new PayloadTooLargeError();
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return JSON.parse(text);
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return fail("UNAUTHENTICATED", "Faça login para sincronizar.", 401);
  }

  const rate = checkRateLimit(
    `sync:push:${session.user.id}`,
    120,
    60 * 1000,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Muitos envios. Aguarde." } },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return fail("PAYLOAD_TOO_LARGE", "Lote maior que o permitido.", 413);
  }

  let body: unknown;
  try {
    body = await readJsonLimited(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return fail("PAYLOAD_TOO_LARGE", "Lote maior que o permitido.", 413);
    }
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

import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { asUser, type Db } from "@/db/pg";
import { farm, membership } from "@/db/schema";
import { ServiceError } from "@/lib/form";
import { canManageFarms } from "@/lib/rbac";
import { assertFarmLimit } from "@/server/services/plan-limits";
import type { FarmInput } from "@/lib/validation";

export type FarmMutationResult =
  | { ok: true; farmId: string }
  | { ok: false; error: string };

function messageOf(error: unknown): string {
  if (error instanceof ServiceError) return error.message;
  if (error instanceof Error && error.message.includes("farm_org_name_uq")) {
    return "Já existe uma fazenda com esse nome.";
  }
  console.error(error);
  return "Não foi possível salvar a fazenda.";
}

async function assertCanManage(
  db: Db,
  userId: string,
  orgId: string,
): Promise<void> {
  const [actor] = await db
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.userId, userId),
        eq(membership.orgId, orgId),
        isNull(membership.deletedAt),
      ),
    )
    .limit(1);

  if (!actor || !canManageFarms(actor.role)) {
    throw new ServiceError("Seu perfil não permite alterar fazendas.");
  }
}

export async function createFarm(
  userId: string,
  orgId: string,
  input: FarmInput,
): Promise<FarmMutationResult> {
  try {
    const farmId = await asUser(userId, async (db) => {
      await assertCanManage(db, userId, orgId);
      await assertFarmLimit(db, orgId);
      const id = randomUUID();
      await db.insert(farm).values({
        id,
        orgId,
        name: input.name,
        city: input.city,
        state: input.state,
        totalAreaHa: input.totalAreaHa === null ? null : String(input.totalAreaHa),
        notes: input.notes,
      });
      return id;
    });
    return { ok: true, farmId };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function updateFarm(
  userId: string,
  orgId: string,
  input: FarmInput & { farmId: string; rowVersion: number },
): Promise<FarmMutationResult> {
  try {
    const updated = await asUser(userId, async (db) => {
      await assertCanManage(db, userId, orgId);

      return db
        .update(farm)
        .set({
          name: input.name,
          city: input.city,
          state: input.state,
          totalAreaHa:
            input.totalAreaHa === null ? null : String(input.totalAreaHa),
          notes: input.notes,
        })
        .where(
          and(
            eq(farm.id, input.farmId),
            eq(farm.orgId, orgId),
            eq(farm.rowVersion, input.rowVersion),
            isNull(farm.deletedAt),
          ),
        )
        .returning({ id: farm.id });
    });

    if (updated.length === 0) {
      return {
        ok: false,
        error:
          "Este cadastro foi alterado em outro dispositivo. Recarregue a página e tente novamente.",
      };
    }

    return { ok: true, farmId: input.farmId };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function archiveFarm(
  userId: string,
  orgId: string,
  farmId: string,
): Promise<FarmMutationResult> {
  try {
    const updated = await asUser(userId, async (db) => {
      await assertCanManage(db, userId, orgId);
      return db
        .update(farm)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(farm.id, farmId),
            eq(farm.orgId, orgId),
            isNull(farm.deletedAt),
          ),
        )
        .returning({ id: farm.id });
    });

    if (updated.length === 0) {
      return { ok: false, error: "Fazenda não encontrada." };
    }
    return { ok: true, farmId };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

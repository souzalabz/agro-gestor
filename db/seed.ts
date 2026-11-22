import { randomUUID } from "node:crypto";
import { getRaw } from "./pg";
import { hashPassword } from "../lib/password";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "1") {
    console.error(
      "Seed de demonstração bloqueado em produção. Use ALLOW_DEMO_SEED=1 apenas em ambiente controlado.",
    );
    process.exit(1);
  }

  const raw = getRaw();

  const ownerEmail = "demo@agrogestor.app";
  const workerEmail = "capataz@agrogestor.app";

  const existing = await raw.query<{ id: string }>(
    "select id from app_user where email = $1",
    [ownerEmail],
  );

  if (existing.length > 0) {
    console.log("Seed já aplicado. Use:");
    console.log("  Proprietário: demo@agrogestor.app / demo12345");
    console.log("  Campo:        capataz@agrogestor.app / campo12345");
    await raw.close();
    return;
  }

  const ownerId = randomUUID();
  const workerId = randomUUID();
  const orgId = randomUUID();
  const farmSede = randomUUID();
  const farmRetiro = randomUUID();
  const ownerMembership = randomUUID();
  const workerMembership = randomUUID();
  const workerFarmLink = randomUUID();

  const ownerHash = await hashPassword("demo12345");
  const workerHash = await hashPassword("campo12345");

  await raw.exec("begin");
  try {
    await raw.query("select set_config('app.user_id', $1, true)", [ownerId]);

    await raw.query(
      `insert into app_user (id, email, password_hash, full_name, phone, is_platform_admin)
       values ($1, $2, $3, $4, $5, true)`,
      [ownerId, ownerEmail, ownerHash, "Maria Boa Vista", "(67) 99999-0001"],
    );

    await raw.query(
      `insert into app_user (id, email, password_hash, full_name)
       values ($1, $2, $3, $4)`,
      [workerId, workerEmail, workerHash, "João Capataz"],
    );

    await raw.query(
      `insert into organization (id, name, slug, plan_code, status, trial_ends_at)
       values ($1, $2, $3, 'trial', 'trial', now() + interval '14 days')`,
      [orgId, "Fazenda Boa Vista", "fazenda-boa-vista"],
    );

    await raw.query(
      `insert into farm (id, org_id, name, city, state, total_area_ha)
       values ($1, $2, $3, $4, $5, $6)`,
      [farmSede, orgId, "Sede", "Dourados", "MS", "820"],
    );

    await raw.query(
      `insert into farm (id, org_id, name, city, state, total_area_ha)
       values ($1, $2, $3, $4, $5, $6)`,
      [farmRetiro, orgId, "Retiro", "Dourados", "MS", "420"],
    );

    await raw.query(
      `insert into membership (id, org_id, user_id, role, status, joined_at)
       values ($1, $2, $3, 'owner', 'active', now())`,
      [ownerMembership, orgId, ownerId],
    );

    await raw.query(
      `insert into membership (id, org_id, user_id, role, status, joined_at)
       values ($1, $2, $3, 'field_worker', 'active', now())`,
      [workerMembership, orgId, workerId],
    );

    await raw.query(
      `insert into membership_farm (id, org_id, membership_id, farm_id)
       values ($1, $2, $3, $4)`,
      [workerFarmLink, orgId, workerMembership, farmSede],
    );

    await raw.exec("commit");
  } catch (error) {
    await raw.exec("rollback");
    throw error;
  }

  console.log("Seed aplicado.");
  console.log("  Organização:  Fazenda Boa Vista");
  console.log("  Proprietário: demo@agrogestor.app / demo12345");
  console.log("  Campo:        capataz@agrogestor.app / campo12345 (acesso só à Sede)");

  await raw.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

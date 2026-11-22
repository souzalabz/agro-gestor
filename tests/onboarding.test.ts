import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { createSessionToken, hashToken } from "../lib/session";

const dataDir = mkdtempSync(join(tmpdir(), "agro-onboarding-"));
process.env.PGLITE_DIR = dataDir;
process.env.AGRO_TEST_PGLITE = "1";

const OWNER = "00000000-0000-4000-8000-000000000001";
const ORG = "00000000-0000-4000-8000-000000000101";
const FARM = "00000000-0000-4000-8000-000000000201";
const MEMBERSHIP = "00000000-0000-4000-8000-000000000301";

const inviteToken = createSessionToken();
const mismatchToken = createSessionToken();

type AuthModule = typeof import("../server/services/auth");
type PgModule = typeof import("../db/pg");

let signup: AuthModule["signup"];
let closeDb: PgModule["closeDb"] | undefined;
let raw: ReturnType<PgModule["getRaw"]> | undefined;

before(async () => {
  const pg = await import("../db/pg");
  raw = pg.getRaw();
  closeDb = pg.closeDb;

  for (const file of readdirSync(join(process.cwd(), "docs", "db"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await raw.exec(
      readFileSync(join(process.cwd(), "docs", "db", file), "utf8"),
    );
  }

  await raw.exec(`
    insert into app_user (id, email, password_hash, full_name) values
      ('${OWNER}', 'dono@teste.local', 'x', 'Dono');

    insert into organization (id, name, slug, plan_code) values
      ('${ORG}', 'Fazenda Convite', 'fazenda-convite', 'trial');

    insert into farm (id, org_id, name) values
      ('${FARM}', '${ORG}', 'Sede');

    insert into membership (id, org_id, user_id, role, status) values
      ('${MEMBERSHIP}', '${ORG}', '${OWNER}', 'owner', 'active');

    insert into invitation
      (id, org_id, email, role, token_hash, invited_by, expires_at)
    values
      ('00000000-0000-4000-8000-000000000401', '${ORG}', 'novo@teste.local',
       'manager', '${hashToken(inviteToken)}', '${OWNER}', now() + interval '7 days'),
      ('00000000-0000-4000-8000-000000000402', '${ORG}', 'outro@teste.local',
       'field_worker', '${hashToken(mismatchToken)}', '${OWNER}', now() + interval '7 days');
  `);

  const auth = await import("../server/services/auth");
  signup = auth.signup;
});

after(async () => {
  if (closeDb) await closeDb();
  rmSync(dataDir, { recursive: true, force: true });
});

test("cadastro por convite entra na organização sem criar organização órfã", async () => {
  const result = await signup(
    {
      fullName: "Novo Membro",
      email: "novo@teste.local",
      password: "senha-forte-123",
    },
    inviteToken,
  );

  assert.equal(result.ok, true);

  const users = await raw!.query<{ id: string }>(
    "select id from app_user where email = $1",
    ["novo@teste.local"],
  );
  assert.equal(users.length, 1);

  const orgs = await raw!.query<{ count: number }>(
    "select count(*)::int as count from organization",
  );
  assert.equal(orgs[0].count, 1);

  const memberships = await raw!.query<{ role: string; org_id: string }>(
    "select role, org_id from membership where user_id = $1",
    [users[0].id],
  );
  assert.equal(memberships.length, 1);
  assert.equal(memberships[0].role, "manager");
  assert.equal(memberships[0].org_id, ORG);

  const invites = await raw!.query<{ status: string }>(
    "select status from invitation where id = $1",
    ["00000000-0000-4000-8000-000000000401"],
  );
  assert.equal(invites[0].status, "accepted");

  const sessions = await raw!.query<{ active_org_id: string }>(
    "select active_org_id from session where user_id = $1",
    [users[0].id],
  );
  assert.equal(sessions[0].active_org_id, ORG);
});

test("segurança: change feed de convite não guarda hash do token", async () => {
  const rows = await raw!.query<{ row_data: Record<string, unknown> | null }>(
    "select row_data from change_log where table_name = 'invitation' and row_id = $1",
    ["00000000-0000-4000-8000-000000000401"],
  );
  assert.ok(rows.length > 0);
  for (const row of rows) {
    if (row.row_data) {
      assert.equal(Object.hasOwn(row.row_data, "token_hash"), false);
    }
  }
});

test("cadastro com convite de outro e-mail é recusado", async () => {
  const result = await signup(
    {
      fullName: "Pessoa Errada",
      email: "errada@teste.local",
      password: "senha-forte-123",
    },
    mismatchToken,
  );

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /outro e-mail/i);
  }

  const users = await raw!.query<{ id: string }>(
    "select id from app_user where email = $1",
    ["errada@teste.local"],
  );
  assert.equal(users.length, 0);
});

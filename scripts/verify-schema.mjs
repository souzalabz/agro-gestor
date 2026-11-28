/**
 * Verificação do schema canônico (docs/db) em PGlite.
 *
 * Roda as migrations num banco efêmero e prova:
 *  - migrations aplicam sem erro;
 *  - isolamento entre organizações;
 *  - bloqueio de escrita cruzada;
 *  - leitura de auditoria pelo owner;
 *  - proteção do último owner;
 *  - change feed registrando alteração;
 *  - RLS habilitada em todas as tabelas de dados;
 *  - append-only em pesagem.
 *
 * Uso: npm run db:verify
 */
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'

const files = readdirSync('docs/db')
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => `docs/db/${file}`)
const db = new PGlite()

function ok(label) {
  console.log('  ok  ' + label)
}
function fail(label, detail) {
  console.error('FAIL  ' + label + ' :: ' + detail)
  process.exitCode = 1
}

for (const f of files) {
  try {
    await db.exec(readFileSync(f, 'utf8'))
    ok('migration ' + f)
  } catch (e) {
    fail('migration ' + f, e.message)
    process.exit(1)
  }
}

const U1 = '00000000-0000-0000-0000-000000000001'
const U2 = '00000000-0000-0000-0000-000000000002'
const O1 = '00000000-0000-0000-0000-000000000101'
const O2 = '00000000-0000-0000-0000-000000000102'
const F1 = '00000000-0000-0000-0000-000000000201'
const F2 = '00000000-0000-0000-0000-000000000202'
const M1 = '00000000-0000-0000-0000-000000000301'
const M2 = '00000000-0000-0000-0000-000000000302'

await db.exec(`
  insert into app_user (id, email, password_hash, full_name) values
    ('${U1}', 'a@teste.local', 'x', 'Usuario A'),
    ('${U2}', 'b@teste.local', 'x', 'Usuario B');

  insert into organization (id, name, slug, plan_code) values
    ('${O1}', 'Org A', 'org-a', 'trial'),
    ('${O2}', 'Org B', 'org-b', 'trial');

  insert into farm (id, org_id, name) values
    ('${F1}', '${O1}', 'Fazenda A'),
    ('${F2}', '${O2}', 'Fazenda B');

  insert into membership (id, org_id, user_id, role, status) values
    ('${M1}', '${O1}', '${U1}', 'owner', 'active'),
    ('${M2}', '${O2}', '${U2}', 'owner', 'active');
`)

async function asUser(uid) {
  await db.exec(`select set_config('app.user_id', '${uid}', false); set role app_client;`)
}
async function asService() {
  await db.exec('reset role')
}

// 1. isolamento entre organizações
await asUser(U1)
const farms = await db.query('select id from farm order by id')
if (farms.rows.length === 1 && farms.rows[0].id === F1) ok('RLS: A enxerga apenas a própria fazenda')
else fail('RLS: isolamento de fazenda', JSON.stringify(farms.rows))

const audits = await db.query('select count(*)::int as c from audit_log')
if (audits.rows[0].c > 0) ok('RLS: owner lê auditoria da própria org')
else fail('RLS: auditoria visível ao owner', '0 linhas')

// 2. não pode inserir em outra organização
try {
  await db.exec(`insert into farm (id, org_id, name) values
    ('00000000-0000-0000-0000-0000000009ff', '${O2}', 'Invasao')`)
  fail('RLS: escrita em outra org', 'insert foi aceito')
} catch {
  ok('RLS: escrita em outra organização bloqueada')
}

// 3. catálogo de planos legível
const plans = await db.query('select count(*)::int as c from plan')
if (plans.rows[0].c >= 3) ok('RLS: planos visíveis')
else fail('RLS: planos', JSON.stringify(plans.rows))

await asService()

// 4. último owner não pode ser removido
try {
  await db.exec(`delete from membership where id = '${M1}'`)
  fail('guard: último owner', 'delete foi aceito')
} catch {
  ok('guard: remoção do último owner bloqueada')
}

// 5. soft delete e tombstone no change log
await db.exec(`
  update farm set deleted_at = now(), row_version = row_version + 1 where id = '${F2}';
`)
const tomb = await db.query(
  `select count(*)::int as c from change_log where table_name = 'farm' and op = 'U'`,
)
if (tomb.rows[0].c >= 1) ok('sync: alteração registrada no change_log')
else fail('sync: change_log', 'sem registro')

// 6. tabelas de tenant com RLS
const noRls = await db.query(`
  select c.relname
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and not c.relrowsecurity
  order by c.relname
`)
const expectedWithout = ['app_migration']
const unexpected = noRls.rows
  .map((r) => r.relname)
  .filter((n) => !expectedWithout.includes(n))
if (unexpected.length === 0) ok('RLS: habilitada em todas as tabelas de dados')
else fail('RLS: tabelas sem RLS', unexpected.join(', '))

// 6.1 grants do app_service em tabelas criadas depois de 0002
await db.exec('set role app_service')
try {
  await db.query('select count(*)::int as c from billing_invoice')
  await db.query('select count(*)::int as c from finance_entry')
  ok('grants: app_service acessa tabelas novas')
} catch (e) {
  fail('grants: app_service sem acesso', e.message)
}
await db.exec('reset role')

// 7. append-only: cliente não pode alterar pesagem
await asService()
await db.exec(`
  insert into pasture (id, org_id, farm_id, name, area_ha) values
    ('00000000-0000-0000-0000-000000000401', '${O1}', '${F1}', 'Pasto 1', 10);
  insert into lot (id, org_id, farm_id, name) values
    ('00000000-0000-0000-0000-000000000402', '${O1}', '${F1}', 'Lote 1');
  insert into animal (id, org_id, farm_id, lot_id, tag, sex, category) values
    ('00000000-0000-0000-0000-000000000403', '${O1}', '${F1}', '00000000-0000-0000-0000-000000000402', 'B001', 'female', 'cow');
  insert into weighing (id, org_id, farm_id, animal_id, weight_kg, measured_at, client_mutation_id) values
    ('00000000-0000-0000-0000-000000000404', '${O1}', '${F1}', '00000000-0000-0000-0000-000000000403', 420, now(), '00000000-0000-0000-0000-000000000405');
`)
await asUser(U1)
try {
  await db.exec(
    `update weighing set weight_kg = 999 where id = '00000000-0000-0000-0000-000000000404'`,
  )
  const after = await db.query(
    `select weight_kg::text as w from weighing where id = '00000000-0000-0000-0000-000000000404'`,
  )
  if (after.rows[0].w === '999.00') fail('append-only: pesagem', 'update aplicado')
  else ok('append-only: atualização de pesagem não afeta dado')
} catch {
  ok('append-only: atualização de pesagem bloqueada')
}

await asService()
await db.close()
console.log(process.exitCode ? '\nRESULTADO: FALHOU' : '\nRESULTADO: TODOS OS CHECKS PASSARAM')

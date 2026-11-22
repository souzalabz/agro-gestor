/**
 * Valida o dump lógico em um PGlite efêmero: aplica as migrations, importa o
 * dump e confere contagens/integridade. É o ensaio local antes de rodar o
 * import na VPS.
 *
 * Uso: npm run db:verify-dump
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function argValue(name: string): string | null {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) return null;
  return value;
}

async function main() {
  const file = argValue("--file") ?? "tmp/agrogestor-data.sql";
  const dump = readFileSync(file, "utf8");
  const match = dump.match(/^-- counts: (\{.*\})$/m);
  if (!match) {
    console.error("Dump sem metadados de contagem. Gere com npm run db:export.");
    process.exit(1);
  }
  const expected = JSON.parse(match[1]) as Record<string, number>;

  const dataDir = mkdtempSync(join(tmpdir(), "agro-dump-"));
  process.env.PGLITE_DIR = dataDir;
  process.env.AGRO_TEST_PGLITE = "1";

  const pg = await import("../db/pg");
  const raw = pg.getRaw();

  try {
    for (const migration of readdirSync(join(process.cwd(), "docs", "db"))
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      await raw.exec(
        readFileSync(join(process.cwd(), "docs", "db", migration), "utf8"),
      );
    }

    const tables = await raw.query<{ table_name: string }>(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_type = 'BASE TABLE'
        and table_name <> 'app_migration'
      order by table_name
    `);
    const list = tables
      .map((row) => `public.${quoteIdent(row.table_name)}`)
      .join(", ");
    await raw.exec(`truncate table ${list} restart identity cascade`);

    await raw.exec("set session_replication_role = replica");
    await raw.exec(dump);
    await raw.exec("set session_replication_role = origin");

    let failures = 0;
    for (const [table, count] of Object.entries(expected)) {
      const rows = await raw.query<{ c: number }>(
        `select count(*)::int as c from public.${quoteIdent(table)}`,
      );
      if (rows[0].c !== count) {
        failures += 1;
        console.error(
          `DIVERGÊNCIA ${table}: esperado ${count}, encontrado ${rows[0].c}`,
        );
      }
    }

    const integrity = await raw.query<{
      membership_orphans: number;
      farm_orphans: number;
      change_orphans: number;
      rls_missing: number;
    }>(`
      select
        (select count(*)::int from membership m
          left join organization o on o.id = m.org_id where o.id is null) as membership_orphans,
        (select count(*)::int from farm f
          left join organization o on o.id = f.org_id where o.id is null) as farm_orphans,
        (select count(*)::int from change_log c
          left join organization o on o.id = c.org_id where o.id is null) as change_orphans,
        (select count(*)::int
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r'
            and not c.relrowsecurity and c.relname <> 'app_migration') as rls_missing
    `);

    const check = integrity[0];
    if (
      check.membership_orphans ||
      check.farm_orphans ||
      check.change_orphans ||
      check.rls_missing
    ) {
      failures += 1;
      console.error("Integridade:", check);
    }

    if (failures > 0) {
      console.error(`Dump reprovado (${failures} falha(s)).`);
      process.exitCode = 1;
    } else {
      const total = Object.values(expected).reduce((sum, n) => sum + n, 0);
      console.log(
        `Dump aprovado: ${Object.keys(expected).length} tabelas, ${total} linhas, sem órfãos e com RLS.`,
      );
    }
  } finally {
    await pg.closeDb();
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

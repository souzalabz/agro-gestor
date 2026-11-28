/**
 * Importa o dump lógico gerado por `npm run db:export` em um Postgres real.
 *
 * Pré-requisitos:
 *   1. banco vazio criado na VPS;
 *   2. migrations aplicadas com `DATABASE_URL=... npm run db:migrate`;
 *   3. usuário de importação owner das tabelas (ou superuser) para desligar
 *      triggers/constraints durante a carga.
 *
 * Uso:
 *   DATABASE_URL=postgres://... npm run db:import -- --file=tmp/agrogestor-data.sql
 *   DATABASE_URL=postgres://... npm run db:import -- --file=... --truncate
 *
 * `--truncate` é obrigatório se o destino já tiver organizações. Em banco
 * vazio, o script trunca apenas as tabelas de dados (não `app_migration`) para
 * alinhar o catálogo de planos com o dump.
 */
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { databaseSslFromEnv } from "../lib/db-ssl";

function argValue(name: string): string | null {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) {
    console.error(`${name} exige um valor.`);
    process.exit(1);
  }
  return value;
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function parseCounts(sql: string): Record<string, number> | null {
  const match = sql.match(/^-- counts: (\{.*\})$/m);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as Record<string, unknown>;
    const counts: Record<string, number> = {};
    for (const [table, value] of Object.entries(parsed)) {
      if (typeof value !== "number" || !Number.isSafeInteger(value)) return null;
      counts[table] = value;
    }
    return counts;
  } catch {
    return null;
  }
}

async function existingTables(client: Client, tables: string[]): Promise<Set<string>> {
  const result = await client.query<{ table_name: string }>(
    `select table_name
       from information_schema.tables
      where table_schema = 'public'
        and table_type = 'BASE TABLE'
        and table_name = any($1::text[])`,
    [tables],
  );
  return new Set(result.rows.map((row) => row.table_name));
}

async function main() {
  const file = argValue("--file") ?? "tmp/agrogestor-data.sql";
  const url = argValue("--url") ?? process.env.DATABASE_URL;
  const truncate = process.argv.includes("--truncate");

  if (!url) {
    console.error(
      "DATABASE_URL não definido. Use --url=... ou exporte DATABASE_URL.",
    );
    process.exit(1);
  }

  const dump = readFileSync(file, "utf8");
  const expected = parseCounts(dump);
  if (!expected) {
    console.error(
      "Dump sem metadados de contagem. Gere novamente com npm run db:export.",
    );
    process.exit(1);
  }

  const client = new Client({
    connectionString: url,
    ssl: databaseSslFromEnv(process.env),
    application_name: "agrogestor-import",
  });

  await client.connect();
  await client.query("set statement_timeout = 0");

  // Lista explícita: nunca trunca/desliga triggers de tabelas de outras
  // aplicações que eventualmente compartilhem o schema public (ex.: Supabase).
  const tables = [...new Set([...Object.keys(expected), "session"])].sort();
  const existing = await existingTables(client, tables);
  const missing = tables.filter((table) => !existing.has(table));
  if (missing.length > 0) {
    console.error(
      `Schema incompleto. Rode npm run db:migrate antes do import. Faltam: ${missing.join(", ")}`,
    );
    await client.end();
    process.exit(1);
  }

  const orgCount = await client.query<{ c: number }>(
    "select count(*)::int as c from organization",
  );
  const hasData = orgCount.rows[0].c > 0;
  if (hasData && !truncate) {
    console.error(
      "O destino já tem organizações. Use --truncate somente se for sobrescrever o banco.",
    );
    await client.end();
    process.exit(1);
  }

  console.log(`Importando ${file}`);
  console.log(`Tabelas: ${tables.length} · destino ${hasData ? "será truncado" : "vazio"}`);

  await client.query("begin");

  let triggersDisabled = false;
  await client.query("savepoint before_replication_role");
  try {
    await client.query("set local session_replication_role = replica");
  } catch {
    await client.query("rollback to savepoint before_replication_role");
    console.log(
      "Sem permissão para session_replication_role; desligando triggers por tabela.",
    );
    for (const table of tables) {
      await client.query(
        `alter table public.${quoteIdent(table)} disable trigger all`,
      );
    }
    triggersDisabled = true;
  }

  {
    const list = tables.map((table) => `public.${quoteIdent(table)}`).join(", ");
    await client.query(`truncate table ${list} restart identity cascade`);
  }

  await client.query(dump);

  if (triggersDisabled) {
    for (const table of tables) {
      await client.query(
        `alter table public.${quoteIdent(table)} enable trigger all`,
      );
    }
  }

  await client.query("commit");

  let failures = 0;
  if (expected) {
    for (const [table, count] of Object.entries(expected)) {
      const result = await client.query<{ c: number }>(
        `select count(*)::int as c from public.${quoteIdent(table)}`,
      );
      if (result.rows[0].c !== count) {
        failures += 1;
        console.error(
          `DIVERGÊNCIA ${table}: esperado ${count}, encontrado ${result.rows[0].c}`,
        );
      }
    }
  } else {
    console.log("Sem metadados de contagem no dump; pulando conferência.");
  }

  const integrity = await client.query<{
    membership_orphans: number;
    farm_orphans: number;
    change_orphans: number;
    rls_missing: number;
    migrations: number;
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
          and not c.relrowsecurity
          and c.relname = any($1::text[])) as rls_missing,
      (select count(*)::int from app_migration) as migrations
  `, [tables]);

  const check = integrity.rows[0];
  if (check.membership_orphans > 0) {
    failures += 1;
    console.error(`membership órfã: ${check.membership_orphans}`);
  }
  if (check.farm_orphans > 0) {
    failures += 1;
    console.error(`farm órfã: ${check.farm_orphans}`);
  }
  if (check.change_orphans > 0) {
    failures += 1;
    console.error(`change_log órfão: ${check.change_orphans}`);
  }
  if (check.rls_missing > 0) {
    failures += 1;
    console.error(`tabelas sem RLS: ${check.rls_missing}`);
  }

  const demo = await client.query<{ c: number }>(`
    select count(*)::int as c
    from app_user
    where email in ('demo@agrogestor.app', 'capataz@agrogestor.app')
  `);
  if (demo.rows[0].c > 0) {
    console.warn(
      "ATENÇÃO: contas demo foram importadas. Troque as senhas, remova o acesso " +
        "de teste e revise is_platform_admin antes de abrir o sistema ao público.",
    );
  }

  await client.end();

  console.log(
    `Migrations aplicadas: ${check.migrations} · órfãos: ${
      check.membership_orphans + check.farm_orphans + check.change_orphans
    } · tabelas sem RLS: ${check.rls_missing}`,
  );

  if (failures > 0) {
    console.error(`Import concluído com ${failures} falha(s) de conferência.`);
    process.exit(1);
  }

  console.log("Import concluído e conferido.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

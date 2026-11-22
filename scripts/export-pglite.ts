/**
 * Exporta o banco PGlite local para um dump lógico SQL, pronto para importar
 * em Postgres na VPS.
 *
 * Uso:
 *   npm run db:export
 *   npm run db:export -- --out=tmp/agrogestor-data.sql
 *
 * O dump contém INSERTs com literais gerados pelo próprio Postgres (via
 * format('%L', ...)), preservando uuid, numeric, jsonb, arrays, timestamps e
 * inet sem conversão manual. `app_migration` fica de fora: no destino as
 * migrations são aplicadas pelo runner.
 *
 * Pare o servidor (`npm run dev`/`npm start`) antes de exportar: o PGlite
 * aceita uma única conexão por diretório.
 */
import { PGlite } from "@electric-sql/pglite";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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

function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function main() {
  const dataDir = process.env.PGLITE_DIR ?? ".pglite";
  const outFile =
    argValue("--out") ??
    join(process.env.EXPORT_DIR ?? "tmp", "agrogestor-data.sql");
  const includeSessions = process.argv.includes("--include-sessions");

  const db = new PGlite(dataDir);
  const lines: string[] = [
    "-- ============================================================================",
    "-- AgroGestor — dump lógico do PGlite para Postgres",
    `-- Gerado em ${new Date().toISOString()}`,
    "--",
    "-- Importe com: npm run db:import -- --file=<este-arquivo>",
    includeSessions
      ? "-- Sessões incluídas por --include-sessions."
      : "-- Sessões não são migradas: todos farão login novamente.",
    "-- ============================================================================",
    "",
    "set client_encoding = 'UTF8';",
    "set standard_conforming_strings = on;",
    "",
  ];

  const tables = await db.query<{ table_name: string }>(`
    select table_name
    from information_schema.tables
    where table_schema = 'public'
      and table_type = 'BASE TABLE'
      and table_name <> 'app_migration'
      ${includeSessions ? "" : "and table_name <> 'session'"}
    order by table_name
  `);

  const counts: Record<string, number> = {};

  for (const { table_name } of tables.rows) {
    const columns = await db.query<{
      column_name: string;
      is_identity: string;
      is_generated: string;
    }>(
      `
        select column_name, is_identity, is_generated
        from information_schema.columns
        where table_schema = 'public' and table_name = $1
        order by ordinal_position
      `,
      [table_name],
    );

    const insertable = columns.rows.filter(
      (column) => column.is_generated !== "ALWAYS",
    );
    if (insertable.length === 0) continue;

    const hasIdentity = columns.rows.some(
      (column) => column.is_identity === "YES",
    );
    const columnList = insertable
      .map((column) => quoteIdent(column.column_name))
      .join(", ");
    const expressions = insertable
      .map((column) => `format('%L', ${quoteIdent(column.column_name)})`)
      .join(", ");

    const rows = await db.query<{ stmt: string }>(
      `select format(
         'INSERT INTO %I (${columnList})${
           hasIdentity ? " OVERRIDING SYSTEM VALUE" : ""
         } VALUES (%s);',
         $1::text,
         concat_ws(', ', ${expressions})
       ) as stmt
       from ${quoteIdent(table_name)}`,
      [table_name],
    );

    counts[table_name] = rows.rows.length;
    if (rows.rows.length === 0) continue;

    lines.push(`-- tabela: ${table_name} linhas=${rows.rows.length}`);
    for (const row of rows.rows) lines.push(row.stmt);
    lines.push("");
  }

  // Reposiciona sequences/identity após inserir IDs explícitos.
  const sequences = await db.query<{
    table_name: string;
    column_name: string;
    sequence_name: string;
  }>(`
    select t.relname as table_name,
           a.attname as column_name,
           s.relname as sequence_name
    from pg_class s
    join pg_namespace sn on sn.oid = s.relnamespace
    join pg_depend d
      on d.objid = s.oid
     and d.classid = 'pg_class'::regclass
     and d.refclassid = 'pg_class'::regclass
    join pg_class t on t.oid = d.refobjid
    join pg_namespace tn on tn.oid = t.relnamespace
    join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
    where s.relkind = 'S'
      and sn.nspname = 'public'
      and tn.nspname = 'public'
    order by t.relname, a.attname
  `);

  if (sequences.rows.length > 0) {
    lines.push("-- sequences");
    for (const sequence of sequences.rows) {
      const table = quoteIdent(sequence.table_name);
      const column = quoteIdent(sequence.column_name);
      const sequenceName = quoteLiteral(
        `public.${quoteIdent(sequence.sequence_name)}`,
      );
      lines.push(
        `select setval(${sequenceName}, coalesce((select max(${column}) from ${table}), 1), (select max(${column}) from ${table}) is not null);`,
      );
    }
    lines.push("");
  }

  lines.push(`-- counts: ${JSON.stringify(counts)}`);
  lines.push("-- fim");
  lines.push("");

  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, lines.join("\n"), "utf8");
  await db.close();

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  console.log(`Dump gerado: ${outFile}`);
  console.log(
    `Tabelas: ${Object.keys(counts).length} · linhas: ${total} · banco: ${dataDir}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

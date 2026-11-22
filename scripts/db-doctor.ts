/**
 * Diagnóstico do Postgres antes de migrar/deployar.
 *
 * Uso:
 *   DATABASE_URL='postgres://...' npm run db:doctor
 *   npm run db:doctor -- --url=postgres://...
 *
 * Útil para Supabase: mostra o papel conectado, atributos (BYPASSRLS/
 * CREATEROLE), SSL, se as migrations foram aplicadas e se as tabelas de tenant
 * têm RLS.
 */
import { Client } from "pg";
import { databaseSslFromEnv } from "../lib/db-ssl";

function argValue(name: string): string | null {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) return null;
  return value;
}

async function main() {
  const url = argValue("--url") ?? process.env.DATABASE_URL;
  if (!url) {
    console.error("Defina DATABASE_URL ou use --url=postgres://...");
    process.exit(1);
  }

  const client = new Client({
    connectionString: url,
    ssl: databaseSslFromEnv(process.env),
    application_name: "agrogestor-doctor",
  });
  await client.connect();

  const identity = await client.query<{
    current_user: string;
    session_user: string;
    current_database: string;
    version: string;
    ssl: boolean | null;
  }>(`
    select current_user,
           session_user,
           current_database(),
           version() as version,
           (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as ssl
  `);

  const roles = await client.query<{
    rolname: string;
    rolcanlogin: boolean;
    rolbypassrls: boolean;
    rolcreaterole: boolean;
    rolsuper: boolean;
  }>(`
    select rolname, rolcanlogin, rolbypassrls, rolcreaterole, rolsuper
    from pg_roles
    where rolname in ('postgres', 'app_client', 'app_service', 'agro_app')
    order by rolname
  `);

  const migrations = await client.query<{ count: number }>(`
    select case
      when to_regclass('public.app_migration') is null then 0
      else (select count(*)::int from app_migration)
    end as count
  `);

  const missingRls = await client.query<{ relname: string }>(`
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not c.relrowsecurity
      and c.relname <> 'app_migration'
    order by c.relname
  `);

  const row = identity.rows[0];
  console.log("Conexão");
  console.log(`  sessão:   ${row.session_user}`);
  console.log(`  papel:    ${row.current_user}`);
  console.log(`  banco:    ${row.current_database}`);
  console.log(`  SSL:      ${row.ssl === null ? "desconhecido" : row.ssl ? "sim" : "não"}`);
  console.log(`  versão:   ${row.version.split(",")[0]}`);

  console.log("Papéis");
  for (const role of roles.rows) {
    console.log(
      `  ${role.rolname}: login=${role.rolcanlogin} bypassrls=${role.rolbypassrls} ` +
        `createrole=${role.rolcreaterole} superuser=${role.rolsuper}`,
    );
  }

  console.log(`Migrations aplicadas: ${migrations.rows[0].count}`);
  console.log(
    missingRls.rows.length === 0
      ? "RLS: habilitada nas tabelas de dados"
      : `RLS ausente: ${missingRls.rows.map((r) => r.relname).join(", ")}`,
  );

  if (!roles.rows.some((role) => role.rolname === "app_client")) {
    console.warn(
      "Aviso: app_client não existe. Rode as migrations como postgres/agro_migrator.",
    );
  }
  if (!roles.rows.some((role) => role.rolname === "app_service")) {
    console.warn(
      "Aviso: app_service não existe. Rode as migrations como postgres/agro_migrator.",
    );
  } else if (
    roles.rows.find((role) => role.rolname === "app_service")?.rolbypassrls ===
    false
  ) {
    console.warn(
      "Aviso: app_service sem BYPASSRLS; o runtime atual depende disso.",
    );
  }

  const postgres = roles.rows.find((role) => role.rolname === "postgres");
  if (postgres && !postgres.rolcreaterole && !postgres.rolsuper) {
    console.warn(
      "Aviso: o papel postgres não tem CREATEROLE; o bootstrap de app_client/app_service pode falhar.",
    );
  }
  if (postgres && !postgres.rolsuper) {
    console.warn(
      "Aviso: postgres não é superuser. Confirme que o provedor permite CREATE ROLE ... BYPASSRLS (teste do guia Supabase).",
    );
  }
  if (row.ssl === false) {
    console.warn(
      "Aviso: conexão sem TLS. Use TLS para banco remoto (Vercel/Supabase).",
    );
  }

  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

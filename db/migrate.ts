import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { getRaw } from "./pg";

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

async function main() {
  const url =
    argValue("--url") ??
    process.env.DATABASE_URL_MIGRATOR ??
    null;
  if (url) process.env.DATABASE_URL = url;
  const checkOnly = process.argv.includes("--check");

  const raw = getRaw();

  await raw.exec(`
    create table if not exists app_migration (
      id text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const dir = join(process.cwd(), "docs", "db");
  const files = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const appliedRows = await raw.query<{ id: string }>(
    "select id from app_migration",
  );
  const applied = new Set(appliedRows.map((row) => row.id));
  const pending = files.filter((file) => !applied.has(file));

  if (checkOnly) {
    if (pending.length === 0) {
      console.log("Migrations em dia.");
    } else {
      console.log(`Migrations pendentes (${pending.length}):`);
      for (const file of pending) console.log(`  - ${file}`);
    }
    await raw.close();
    return;
  }

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`= ${file} (já aplicada)`);
      continue;
    }

    console.log(`> aplicando ${file}`);
    const script = readFileSync(join(dir, file), "utf8");
    await raw.exec(script);
    await raw.query("insert into app_migration (id) values ($1)", [file]);
  }

  console.log("Migrations em dia.");
  await raw.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

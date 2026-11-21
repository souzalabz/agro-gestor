import { getRaw } from "./pg";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error("Uso: npm run db:promote-admin -- email@exemplo.com");
    process.exit(1);
  }

  const raw = getRaw();
  const rows = await raw.query<{ id: string; email: string }>(
    `update app_user
     set is_platform_admin = true
     where lower(email) = $1
     returning id, email`,
    [email],
  );

  if (rows.length === 0) {
    console.error(`Usuário não encontrado: ${email}`);
    await raw.close();
    process.exit(1);
  }

  console.log(`Admin interno habilitado para ${rows[0].email}`);
  await raw.close();
}

void main();

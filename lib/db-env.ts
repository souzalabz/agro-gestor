/**
 * Regras de configuração de banco por ambiente.
 *
 * O runtime só aceita Postgres. O PGlite permanece apenas para a suíte de
 * testes e para exportar dados antigos, mediante AGRO_TEST_PGLITE=1.
 */
export function databaseConfigError(env: {
  DATABASE_URL?: string;
  AGRO_TEST_PGLITE?: string;
  [key: string]: string | undefined;
}): string | null {
  if (env.AGRO_TEST_PGLITE === "1") return null;
  if (env.DATABASE_URL && env.DATABASE_URL.trim().length > 0) return null;

  return (
    "DATABASE_URL é obrigatório. O PGlite foi desativado no runtime e existe " +
    "apenas para a suíte de testes (AGRO_TEST_PGLITE=1). Configure a conexão " +
    "do Postgres/Supabase em .env.local ou nas variáveis de ambiente."
  );
}

export type DatabaseSslConfig =
  | undefined
  | false
  | { rejectUnauthorized: boolean; ca?: string };

/**
 * Traduz DATABASE_SSL para a opção `ssl` do driver pg.
 *
 * - vazio: deixa o driver interpretar `sslmode` da DATABASE_URL;
 * - disable: loopback/rede privada sem TLS;
 * - require: criptografa sem validar o certificado (use só em rede confiável);
 * - verify-full: valida o certificado; aceita CA extra em DATABASE_CA_CERT.
 */
export function databaseSslConfig(env: {
  DATABASE_SSL?: string;
  DATABASE_CA_CERT?: string;
}): DatabaseSslConfig {
  const mode = (env.DATABASE_SSL ?? "").trim().toLowerCase();
  if (mode.length === 0) return undefined;
  if (mode === "disable" || mode === "off") return false;
  if (mode === "require" || mode === "true") {
    return { rejectUnauthorized: false };
  }
  if (mode === "verify-full" || mode === "verify") {
    const ca = (env.DATABASE_CA_CERT ?? "").trim();
    return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
  }

  throw new Error(
    "DATABASE_SSL inválido. Use disable, require ou verify-full.",
  );
}


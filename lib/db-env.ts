/**
 * Regras de configuração de banco por ambiente.
 *
 * PGlite é um banco embutido, com uma única conexão e sem backup gerenciado.
 * Em produção o runtime exige Postgres; a liberação abaixo existe apenas para
 * smoke tests locais do build de produção.
 */
export function databaseConfigError(env: {
  NODE_ENV?: string;
  DATABASE_URL?: string;
  ALLOW_PGLITE_PRODUCTION?: string;
}): string | null {
  if (env.NODE_ENV !== "production") return null;
  if (env.DATABASE_URL && env.DATABASE_URL.trim().length > 0) return null;
  if (env.ALLOW_PGLITE_PRODUCTION === "1") return null;

  return (
    "DATABASE_URL é obrigatório em produção. O PGlite é um banco embutido de " +
    "desenvolvimento, com uma única conexão e sem backup gerenciado. Para " +
    "testes locais de produção, defina ALLOW_PGLITE_PRODUCTION=1."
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


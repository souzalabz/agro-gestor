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

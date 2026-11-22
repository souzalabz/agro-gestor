import { readFileSync } from "node:fs";
import { databaseSslConfig, type DatabaseSslConfig } from "./db-env";

/**
 * Igual a databaseSslConfig, mas aceita DATABASE_CA_CERT_FILE para manter o
 * PEM fora do arquivo de ambiente (mais fácil de rotacionar e auditar).
 */
export function databaseSslFromEnv(env: {
  DATABASE_SSL?: string;
  DATABASE_CA_CERT?: string;
  DATABASE_CA_CERT_BASE64?: string;
  DATABASE_CA_CERT_FILE?: string;
  [key: string]: string | undefined;
}): DatabaseSslConfig {
  const base = databaseSslConfig(env);
  const file = (env.DATABASE_CA_CERT_FILE ?? "").trim();
  const base64 = (env.DATABASE_CA_CERT_BASE64 ?? "").trim();
  if (!file && !base64) return base;
  if (!base) {
    throw new Error(
      "DATABASE_CA_CERT_FILE/BASE64 exige DATABASE_SSL=verify-full.",
    );
  }

  if (file) return { ...base, ca: readFileSync(file, "utf8") };
  return { ...base, ca: Buffer.from(base64, "base64").toString("utf8") };
}

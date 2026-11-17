/**
 * Nome do cookie de sessão. Módulo sem dependências de Node
 * para poder ser importado pelo middleware (edge runtime).
 */
export const SESSION_COOKIE = "ag_session";
export const SESSION_COOKIE_PROD = "__Host-ag_session";

export function sessionCookieName(): string {
  return process.env.NODE_ENV === "production"
    ? SESSION_COOKIE_PROD
    : SESSION_COOKIE;
}

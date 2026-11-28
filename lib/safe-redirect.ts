import { isIP } from "node:net";

export function safeNextPath(
  value: string | null | undefined,
  fallback = "/painel",
): string {
  if (!value) return fallback;
  const raw = value.trim();
  if (raw.length === 0) return fallback;
  if (!raw.startsWith("/")) return fallback;
  if (raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;

  try {
    const url = new URL(raw, "https://app.local");
    if (url.origin !== "https://app.local") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function safeHost(value: string | null | undefined): string | null {
  const host = (value ?? "").trim();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return null;
  if (host.startsWith(".") || host.includes("..")) return null;
  return host;
}

export function safeIp(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw || raw.length > 45) return null;
  return isIP(raw) ? raw : null;
}

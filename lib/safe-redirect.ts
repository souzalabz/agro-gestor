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

  if (raw.includes(":")) {
    return /^[0-9a-f:.]+$/i.test(raw) ? raw : null;
  }

  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const valid = parts.every(
    (part) => /^\d{1,3}$/.test(part) && Number(part) <= 255,
  );
  return valid ? raw : null;
}

"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  endSessionCookie,
  getSession,
  startSessionCookie,
} from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { checkRateLimit } from "@/lib/rate-limit";
import { safeIp, safeNextPath } from "@/lib/safe-redirect";
import { loginSchema, signupSchema, inviteSignupSchema } from "@/lib/validation";
import { login, logout, signup } from "@/server/services/auth";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function databaseErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    return String((error as { code?: unknown }).code ?? "UNKNOWN");
  }
  return "UNKNOWN";
}

async function clientIp(): Promise<string> {
  const headerStore = await headers();
  const forwarded = headerStore.get("x-forwarded-for");
  const ip =
    safeIp(forwarded?.split(",")[0]) ??
    safeIp(headerStore.get("x-real-ip")) ??
    "unknown";
  return ip.slice(0, 120);
}

export async function signupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const inviteToken = text(formData, "inviteToken");
  const base = {
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    password: text(formData, "password"),
    orgName: text(formData, "orgName"),
  };

  const parsed = inviteToken
    ? inviteSignupSchema.safeParse(base)
    : signupSchema.safeParse(base);

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const ip = await clientIp();
  const signupLimit = checkRateLimit(
    `signup:ip:${ip}`,
    5,
    60 * 60 * 1000,
  );
  if (!signupLimit.allowed) {
    return {
      error: `Muitas contas criadas deste local. Tente novamente em ${Math.ceil(
        signupLimit.retryAfterSeconds / 60,
      )} minuto(s).`,
    };
  }

  const data = parsed.data as {
    fullName: string;
    email: string;
    password: string;
    orgName?: string;
  };

  const headerStore = await headers();
  let result: Awaited<ReturnType<typeof signup>>;
  try {
    result = await signup(data, inviteToken || undefined, {
      userAgent: headerStore.get("user-agent"),
      ip,
    });
  } catch (error) {
    console.error("Falha no cadastro: banco indisponível", databaseErrorCode(error));
    return {
      error:
        "Não foi possível conectar ao banco agora. Verifique a configuração e tente novamente.",
    };
  }
  if (!result.ok) return { error: result.error };

  await startSessionCookie(result.token);
  const next = text(formData, "next");
  redirect(next ? safeNextPath(next) : inviteToken ? "/painel" : "/comecar");
}

export async function loginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: text(formData, "email"),
    password: text(formData, "password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const headerStore = await headers();
  const ip = await clientIp();
  const ipLimit = checkRateLimit(`login:ip:${ip}`, 20, 10 * 60 * 1000);
  const emailLimit = checkRateLimit(
    `login:email:${parsed.data.email}`,
    5,
    10 * 60 * 1000,
  );
  if (!ipLimit.allowed || !emailLimit.allowed) {
    const seconds = Math.max(
      ipLimit.retryAfterSeconds,
      emailLimit.retryAfterSeconds,
    );
    return {
      error: `Muitas tentativas de login. Tente novamente em ${Math.ceil(
        seconds / 60,
      )} minuto(s).`,
    };
  }

  let result: Awaited<ReturnType<typeof login>>;
  try {
    result = await login(
      parsed.data,
      headerStore.get("user-agent"),
      ip,
    );
  } catch (error) {
    console.error("Falha no login: banco indisponível", databaseErrorCode(error));
    return {
      error:
        "Não foi possível conectar ao banco agora. Verifique a configuração e tente novamente.",
    };
  }

  if (!result.ok) return { error: result.error };

  await startSessionCookie(result.token);
  redirect(safeNextPath(text(formData, "next")));
}

export async function logoutAction(): Promise<void> {
  const session = await getSession();
  if (session) {
    await logout(session.sessionId);
  }
  await endSessionCookie();
  redirect("/login");
}

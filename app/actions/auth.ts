"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  endSessionCookie,
  getSession,
  startSessionCookie,
} from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { loginSchema, signupSchema } from "@/lib/validation";
import { login, logout, signup } from "@/server/services/auth";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function safeNext(value: string): string {
  return value.startsWith("/") && !value.startsWith("//") ? value : "/painel";
}

export async function signupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = signupSchema.safeParse({
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    password: text(formData, "password"),
    orgName: text(formData, "orgName"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const result = await signup(parsed.data);
  if (!result.ok) return { error: result.error };

  await startSessionCookie(result.token);
  redirect(safeNext(text(formData, "next")));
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
  const result = await login(parsed.data, headerStore.get("user-agent"));

  if (!result.ok) return { error: result.error };

  await startSessionCookie(result.token);
  redirect(safeNext(text(formData, "next")));
}

export async function logoutAction(): Promise<void> {
  const session = await getSession();
  if (session) {
    await logout(session.sessionId);
  }
  await endSessionCookie();
  redirect("/login");
}

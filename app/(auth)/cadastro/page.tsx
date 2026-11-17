import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Criar conta — AgroGestor" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Criar conta</h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        Crie a conta da sua fazenda. Você entra como proprietário e pode
        convidar a equipe depois.
      </p>
      <SignupForm next={params.next} />
    </div>
  );
}

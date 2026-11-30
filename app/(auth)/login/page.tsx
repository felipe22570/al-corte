import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert } from "@/components/alert";
import { LoginButtons } from "@/components/auth/login-buttons";
import { Field } from "@/components/field";
import { Input } from "@/components/input";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { appRoutes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Inicio de sesión" };

/** Sign in (login.html): the owner's only account, with password or a link by email. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(appRoutes.home);
  const { error, message } = await searchParams;
  return <div className="flex min-h-dvh items-center justify-center px-6 py-12">
    <main className="flex w-full max-w-95 flex-col gap-7">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 font-display text-amount-lg font-bold">{APP_NAME}</h1>
        <p className="m-0 text-text-2">{APP_TAGLINE}</p>
      </div>
      <form className="flex flex-col gap-4 rounded-panel bg-surface p-6">
        {error && <div role="alert"><Alert tone="danger" title={error} /></div>}
        {message && <div role="status"><Alert title={message} /></div>}
        <Field id="login-email" label="Correo"><Input id="login-email" name="email" type="email" autoComplete="email" required /></Field>
        <Field id="login-password" label="Contraseña"><Input id="login-password" name="password" type="password" autoComplete="current-password" /></Field>
        <LoginButtons />
      </form>
    </main>
  </div>;
}

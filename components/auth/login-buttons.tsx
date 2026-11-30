"use client";

import { useFormStatus } from "react-dom";
import { signIn, signInWithMagicLink } from "@/lib/actions/auth";
import { Button } from "../button";

/** "Ingresar" with the password and "Enviarme un enlace" by email: both submit the same form (login.html). */
export function LoginButtons() {
  const { pending } = useFormStatus();
  return <>
    <Button type="submit" variant="primary" formAction={signIn} disabled={pending} className="w-full">{pending ? "Procesando…" : "Ingresar"}</Button>
    <Button type="submit" variant="link" formAction={signInWithMagicLink} disabled={pending} className="self-center">Enviarme un enlace</Button>
  </>;
}

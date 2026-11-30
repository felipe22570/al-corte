"use client";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";

/** Loading error of the sign-in screen: one line and "Reintentar", without showing the error. */
export default function AuthError({ retry }: { error: unknown; retry: () => void }) {
  return <main role="alert" className="flex min-h-dvh items-center justify-center p-6">
    <EmptyState text="No pudimos cargar esta pantalla" action={<Button onClick={() => retry()}>Reintentar</Button>} className="w-full max-w-95" />
  </main>;
}

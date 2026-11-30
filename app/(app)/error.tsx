"use client";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";

/**
 * Loading error of any screen (estados.html, "Error de carga"): the navigation stays, one line and "Reintentar", which
 * fetches and renders the screen again. The error itself is not shown: it may carry data and the server logs it.
 */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return <div role="alert">
    <EmptyState text="No pudimos cargar esta pantalla" action={<Button onClick={() => retry()}>Reintentar</Button>} />
  </div>;
}

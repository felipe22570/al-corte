"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { unarchiveCard } from "@/lib/actions/cards";
import { Button } from "../button";

/** "Desarchivar" of an archived card. */
export function UnarchiveCardButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  return <span className="inline-flex flex-col items-end gap-1">
    <Button variant="link" disabled={pending} aria-label={`Desarchivar ${name}`} onClick={() => startTransition(async () => {
      setError("");
      const result = await unarchiveCard(id);
      if (!result.ok) setError(result.error); else router.refresh();
    })}>{pending ? "Guardando…" : "Desarchivar"}</Button>
    {error && <span role="alert" className="text-support text-danger">{error}</span>}
  </span>;
}

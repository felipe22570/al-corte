"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { undoInstallmentChange } from "@/lib/actions/installment-changes";
import { deleteTransaction } from "@/lib/actions/transactions";
import { v2Routes } from "@/lib/routes";
import { Button } from "../button";
import { Dialog, DialogClose } from "../dialog";

/** "Eliminar movimiento" with a confirmation dialog; afterwards Movimientos. */
export function DeleteMovementButton({ id, warning }: { id: string; warning: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    setError("");
    try {
      const result = await deleteTransaction(id);
      if (!result.ok) { setError(result.error); return; }
      setOpen(false);
      router.push(v2Routes.movements({ eliminado: 1 }));
    } catch {
      setError("No pudimos borrar el movimiento. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Button variant="danger-link" className="ui:self-start" onClick={() => { setError(""); setOpen(true); }}>Eliminar movimiento</Button>
    <Dialog title="Eliminar movimiento" open={open} onOpenChange={setOpen}
      footer={<><Button variant="danger" disabled={busy} onClick={() => void remove()}>{busy ? "Eliminando…" : "Eliminar"}</Button><DialogClose>Cancelar</DialogClose></>}>
      <p className="ui:m-0 ui:text-text-2">{warning}</p>
      {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    </Dialog>
  </>;
}

/** Undoes the latest installment change; the installments it replaced come back (last in, first out). */
export function UndoChangeButton({ changeId }: { changeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function undo() {
    setBusy(true);
    setError("");
    try {
      const result = await undoInstallmentChange(changeId);
      if (!result.ok) { setError(result.error); return; }
      router.refresh();
    } catch {
      setError("No pudimos deshacer el cambio. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  return <span className="ui:inline-flex ui:flex-col ui:items-end ui:gap-1">
    <Button variant="link" disabled={busy} onClick={() => void undo()}>{busy ? "Deshaciendo…" : "Deshacer"}</Button>
    {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
  </span>;
}

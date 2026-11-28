"use client";

import Decimal from "decimal.js";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { changeInstallmentsAction, previewInstallmentChange } from "@/lib/actions/installment-changes";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatMoney } from "@/lib/format";
import type { InstallmentChangePreview } from "@/lib/installment-change-types";
import { Button, buttonClasses } from "../button";
import { Chip } from "../chip";
import { Dialog, DialogClose } from "../dialog";
import { FieldGroup } from "../field";
import { Row, RowList } from "../row";
import { Skeleton } from "../skeleton";
import { Stepper } from "../stepper";
import { planEnd } from "./movement-model";

/**
 * "Cambiar cuotas" (F16, D40, D50): the installments left, from the next unbilled one, 1 to 36. Before saving it shows the
 * new installment against the current one, when the plan ends and the estimated interest against today's.
 */
export function InstallmentChangeDialog({ transactionId, label, currency, remaining, pending, firstUnbilledCutoff }: {
  transactionId: string; label: string; currency: Currency;
  /** Installments not billed yet (D40). */
  remaining: number;
  /** Principal still to bill, for the line under the title. */
  pending: string;
  firstUnbilledCutoff: IsoDate | null;
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(Math.min(36, Math.max(1, remaining)));
  const [preview, setPreview] = useState<{ count: number; value: InstallmentChangePreview } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await previewInstallmentChange(transactionId, { remaining: String(count) });
        if (!active) return;
        if (!result.ok) { setPreview(null); setError(result.error); return; }
        setError("");
        setPreview({ count, value: result.preview });
      } catch {
        if (active) { setPreview(null); setError("No pudimos calcular las cuotas. Revisa tu conexión."); }
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [open, count, transactionId]);

  const shown = preview?.count === count ? preview.value : null;
  async function save() {
    setBusy(true);
    setError("");
    try {
      const result = await changeInstallmentsAction(transactionId, { remaining: String(count) });
      if (!result.ok) { setError(result.error); return; }
      setOpen(false);
      router.refresh();
    } catch {
      setError("No pudimos cambiar las cuotas. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  const end = planEnd(firstUnbilledCutoff, count);
  const interestBefore = shown ? new Decimal(shown.interestBefore) : null;
  return <Dialog title="Cambiar cuotas" open={open} onOpenChange={(next) => { setOpen(next); if (next) { setCount(Math.min(36, Math.max(1, remaining))); setError(""); } }}
    trigger={<button type="button" className={buttonClasses("secondary")}>Cambiar cuotas</button>}
    footer={<><Button variant="primary" disabled={busy || !shown} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar"}</Button><DialogClose>Cancelar</DialogClose></>}>
    <p className="ui:m-0 ui:text-text-2">{label} · saldo <span className="ui:tabular-nums ui:text-text">{formatMoney(pending, currency)}</span></p>
    <FieldGroup label="Cuotas restantes" labelId={`${id}-label`}>
      <Stepper id={`${id}-count`} label="Cuotas restantes" min={1} max={36} value={count} onValueChange={setCount} />
    </FieldGroup>
    {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    <div className="ui:flex ui:flex-col ui:gap-2 ui:rounded-block ui:bg-surface-raised ui:p-4">
      {shown ? <span className="ui:inline-flex ui:items-baseline ui:gap-2"><span className="ui:font-display ui:text-amount ui:tabular-nums">{formatMoney(shown.nextInstallment, currency)}</span><span className="ui:text-text-2">al mes</span></span>
        : <Skeleton className="ui:h-7 ui:w-32" />}
      <RowList>
        <Row label="Antes" value={shown ? `${formatMoney(shown.previousInstallment, currency)} · ${remaining} ${remaining === 1 ? "cuota" : "cuotas"}` : "—"} />
        {end && <Row label="Termina" value={end} />}
        <Row label={<span className="ui:inline-flex ui:items-center ui:gap-2">Intereses<Chip variant="estimated">Estimado</Chip></span>}
          value={shown ? <>{formatMoney(shown.interestAfter, currency)}{interestBefore && !interestBefore.equals(shown.interestAfter) && <span className="ui:text-text-3"> · antes {formatMoney(interestBefore, currency)}</span>}</> : "—"} />
      </RowList>
    </div>
  </Dialog>;
}

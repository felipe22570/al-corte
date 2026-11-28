"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { markStatementPaid, unmarkStatementPaid } from "@/lib/actions/statements";
import type { Currency } from "@/lib/domain/money";
import { Button } from "../button";
import { Dialog, DialogClose } from "../dialog";
import { Field } from "../field";
import { Input } from "../input";
import { Menu, MenuItem } from "../menu";

const currencyNames: Record<Currency, string> = { COP: "pesos", USD: "dólares" };

/**
 * "···" of a statement: mark paid or undo it per currency (D26, D33). Marking never registers a payment nor frees credit;
 * it asks for the payment date, today by default.
 */
export function StatementMarkMenu({ statementId, marks, today, context }: {
  statementId: string; marks: Array<{ currency: Currency; paid: boolean }>; today: string;
  /** Card and cutoff, for the accessible names ("Visa · corte 15 nov"). */
  context: string;
}) {
  const router = useRouter();
  const fieldId = useId();
  const [marking, setMarking] = useState<Currency | null>(null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const several = marks.length > 1;
  const suffix = (currency: Currency) => several ? ` en ${currencyNames[currency]}` : "";

  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError("");
    const result = await action();
    setBusy(false);
    if (!result.ok) { setError(result.error ?? "No pudimos actualizar el extracto."); return false; }
    router.refresh();
    return true;
  }

  return <>
    <Menu label={`Más acciones del extracto ${context}`}>
      {marks.map(({ currency, paid }) => paid
        ? <MenuItem key={currency} onClick={() => void run(() => unmarkStatementPaid(statementId, currency))}>Deshacer pagado{suffix(currency)}</MenuItem>
        : <MenuItem key={currency} onClick={() => { setDate(today); setError(""); setMarking(currency); }}>Marcar pagado{suffix(currency)}</MenuItem>)}
    </Menu>
    <Dialog title={`Marcar pagado${marking ? suffix(marking) : ""}`} open={marking !== null} onOpenChange={(open) => { if (!open) setMarking(null); }}
      footer={<><Button variant="primary" disabled={busy} onClick={async () => { if (marking && await run(() => markStatementPaid(statementId, date, marking))) setMarking(null); }}>Marcar pagado</Button><DialogClose>Cancelar</DialogClose></>}>
      <p className="ui:m-0 ui:text-text-2">{context}</p>
      <Field id={fieldId} label="Fecha de pago" error={error || undefined}>
        <Input id={fieldId} type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${fieldId}-error` : undefined} />
      </Field>
    </Dialog>
    {error && marking === null && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
  </>;
}

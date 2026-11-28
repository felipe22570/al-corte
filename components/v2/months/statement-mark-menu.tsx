"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { markStatementPaid, reopenStatement, unmarkStatementPaid } from "@/lib/actions/statements";
import type { Currency } from "@/lib/domain/money";
import { Button } from "../button";
import { Dialog, DialogClose } from "../dialog";
import { Field } from "../field";
import { Input } from "../input";
import { Menu, MenuItem } from "../menu";

const currencyNames: Record<Currency, string> = { COP: "pesos", USD: "dólares" };

/**
 * Marking a statement paid, undoing it and reopening its reconciliation, per currency (D26, D33, D39). Marking never
 * registers a payment nor frees credit; it asks for the payment date, today by default.
 */
function useStatementMarks(statementId: string, today: string) {
  const router = useRouter();
  const [marking, setMarking] = useState<Currency | null>(null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError("");
    const result = await action();
    setBusy(false);
    if (!result.ok) { setError(result.error ?? "No pudimos actualizar el extracto."); return false; }
    router.refresh();
    return true;
  }
  return {
    marking, date, setDate, error, busy,
    startMarking: (currency: Currency) => { setDate(today); setError(""); setMarking(currency); },
    stopMarking: () => setMarking(null),
    confirm: async () => { if (marking && await run(() => markStatementPaid(statementId, date, marking))) setMarking(null); },
    undo: (currency: Currency) => void run(() => unmarkStatementPaid(statementId, currency)),
    reopen: (currencies: Currency[]) => void run(async () => {
      for (const currency of currencies) {
        const result = await reopenStatement(statementId, currency);
        if (!result.ok) return result;
      }
      return { ok: true };
    }),
  };
}

function MarkPaidDialog({ marks, title, context, today }: { marks: ReturnType<typeof useStatementMarks>; title: string; context: string; today: string }) {
  const fieldId = useId();
  return <Dialog title={title} open={marks.marking !== null} onOpenChange={(open) => { if (!open) marks.stopMarking(); }}
    footer={<><Button variant="primary" disabled={marks.busy} onClick={() => void marks.confirm()}>Marcar pagado</Button><DialogClose>Cancelar</DialogClose></>}>
    <p className="ui:m-0 ui:text-text-2">{context}</p>
    <Field id={fieldId} label="Fecha de pago" error={marks.error || undefined}>
      <Input id={fieldId} type="date" max={today} value={marks.date} onChange={(event) => marks.setDate(event.target.value)} aria-invalid={marks.error ? true : undefined} aria-describedby={marks.error ? `${fieldId}-error` : undefined} />
    </Field>
  </Dialog>;
}

/** "···" of a statement row (Mes): mark paid or undo it per currency. */
export function StatementMarkMenu({ statementId, marks: currencies, today, context }: {
  statementId: string; marks: Array<{ currency: Currency; paid: boolean }>; today: string;
  /** Card and cutoff, for the accessible names ("Visa · corte 15 nov"). */
  context: string;
}) {
  const marks = useStatementMarks(statementId, today);
  const several = currencies.length > 1;
  const suffix = (currency: Currency) => several ? ` en ${currencyNames[currency]}` : "";
  return <>
    <Menu label={`Más acciones del extracto ${context}`}>
      {currencies.map(({ currency, paid }) => paid
        ? <MenuItem key={currency} onClick={() => marks.undo(currency)}>Deshacer pagado{suffix(currency)}</MenuItem>
        : <MenuItem key={currency} onClick={() => marks.startMarking(currency)}>Marcar pagado{suffix(currency)}</MenuItem>)}
    </Menu>
    <MarkPaidDialog marks={marks} title={`Marcar pagado${marks.marking ? suffix(marks.marking) : ""}`} context={context} today={today} />
    {marks.error && marks.marking === null && <span role="alert" className="ui:text-support ui:text-danger">{marks.error}</span>}
  </>;
}

/** "Marcar pagado" or "Deshacer pagado" of one currency of a statement (Extracto). */
export function StatementMarkButton({ statementId, currency, paid, today, context, several }: {
  statementId: string; currency: Currency; paid: boolean; today: string; context: string; several: boolean;
}) {
  const marks = useStatementMarks(statementId, today);
  const suffix = several ? ` en ${currencyNames[currency]}` : "";
  return <span className="ui:inline-flex ui:flex-col ui:items-end ui:gap-1">
    {paid
      ? <Button variant="link" disabled={marks.busy} onClick={() => marks.undo(currency)} aria-label={`Deshacer pagado${suffix} · ${context}`}>Deshacer pagado</Button>
      : <Button variant="link" onClick={() => marks.startMarking(currency)} aria-label={`Marcar pagado${suffix} · ${context}`}>Marcar pagado</Button>}
    <MarkPaidDialog marks={marks} title={`Marcar pagado${suffix}`} context={context} today={today} />
    {marks.error && marks.marking === null && <span role="alert" className="ui:text-support ui:text-danger">{marks.error}</span>}
  </span>;
}

/** "Reabrir conciliación" of a reconciled statement (D39): removes the mark and keeps the bank values. */
export function ReopenReconciliationButton({ statementId, currencies, today }: { statementId: string; currencies: Currency[]; today: string }) {
  const marks = useStatementMarks(statementId, today);
  return <span className="ui:inline-flex ui:flex-col ui:items-end ui:gap-1">
    <Button disabled={marks.busy} onClick={() => marks.reopen(currencies)}>Reabrir conciliación</Button>
    {marks.error && <span role="alert" className="ui:text-support ui:text-danger">{marks.error}</span>}
  </span>;
}

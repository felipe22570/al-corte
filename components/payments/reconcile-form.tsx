"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { closeStatement } from "@/lib/actions/statements";
import type { Currency } from "@/lib/domain/money";
import { formatAmountInput } from "@/lib/money-input";
import { formatMoney, formatSignedMoney } from "@/lib/format";
import { FormActions } from "../form-actions";
import { Button } from "../button";
import { Chip } from "../chip";
import { cx } from "../cx";
import { Field } from "../field";
import { InfoTip } from "../info-tip";
import { AmountInput } from "../input";
import { ReopenReconciliationButton } from "../months/statement-mark-menu";
import { Panel } from "../panel";
import { Select } from "../select";
import { monthlyRateInput, parseAmountField, purchaseBalanceResult, rateEquivalent, reconcileRows, type ReconcileCalculated, type ReconcileInputs, type ReconcilePurchase, type ReconcileResult } from "./payment-model";

export type ReconcileCurrency = {
  currency: Currency;
  calculated: ReconcileCalculated;
  /** Bank values already saved for this currency (import or a previous close). */
  bank: { minimum: string | null; debt: string | null; interest: string | null; lateInterest: string | null };
  purchases: Array<ReconcilePurchase & { label: string; detail: string }>;
};

const currencyNames: Record<Currency, { title: string; name: string }> = { COP: { title: "Pesos", name: "pesos" }, USD: { title: "Dólares", name: "dólares" } };
const examples: Record<Currency, { amount: string; small: string }> = { COP: { amount: "1.234.567", small: "12.345" }, USD: { amount: "123,45", small: "1,23" } };
/** Purchases shown before "Ver las N compras". */
const PURCHASE_PREVIEW = 5;

function Result({ result, currency }: { result: ReconcileResult | null; currency: Currency }) {
  if (!result) return null;
  if (result.kind === "ok") return <Chip variant="paid">Cuadra</Chip>;
  if (result.kind === "adjusted") return <span className="text-support text-primary">Plan ajustado al saldo del banco</span>;
  return <Chip variant="warning">{formatSignedMoney(result.value, currency, result.value.gt(0) ? "credit" : "charge")}</Chip>;
}

const input = (value: string | null) => value === null ? "" : formatAmountInput(value);

/**
 * Conciliar (plan 50, F15): Al Corte against the bank per currency, the purchase rate in force and the bank balance of each
 * purchase (D39). The bank interest replaces the estimate; differences show only beyond the bank's rounding. One save
 * runs the monthly close of each currency in turn, the rate going with the first one.
 */
export function ReconcileForm({ statementId, today, backHref, currencies, rateEa, reconciled }: {
  statementId: string; today: string; backHref: string; currencies: ReconcileCurrency[];
  /** Purchase rate saved with this statement, effective annual. */
  rateEa: string | null;
  /** Every currency is reconciled: saving keeps the mark and the statement can be reopened. */
  reconciled: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [values, setValues] = useState<Record<string, ReconcileInputs>>(() => Object.fromEntries(currencies.map((item) => [item.currency, {
    minimum: input(item.bank.minimum), debt: input(item.bank.debt), interest: input(item.bank.interest), late: input(item.bank.lateInterest),
  }])));
  const [balances, setBalances] = useState<Record<string, string>>(() => Object.fromEntries(currencies.flatMap((item) => item.purchases.map((purchase) => [purchase.id, input(purchase.bankBalance)]))));
  const [rate, setRate] = useState(monthlyRateInput(rateEa));
  const [unit, setUnit] = useState<"mv" | "ea">("mv");
  const [allPurchases, setAllPurchases] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const several = currencies.length > 1;
  const tables = currencies.map((item) => ({ item, ...reconcileRows(item.calculated, values[item.currency]!, item.purchases, balances) }));
  const purchases = currencies.flatMap((item) => item.purchases.map((purchase) => ({ ...purchase, currency: item.currency })));
  const shownPurchases = allPurchases ? purchases : purchases.slice(0, PURCHASE_PREVIEW);
  const equivalent = rateEquivalent(rate, unit);
  const rateInvalid = !!rate.trim() && !equivalent;
  const invalid = rateInvalid || tables.some((table) => table.invalid);

  async function submit(reconcile: boolean) {
    setBusy(true);
    setError("");
    try {
      for (const [index, item] of currencies.entries()) {
        const current = values[item.currency]!;
        const result = await closeStatement(statementId, item.currency, {
          realMinimum: current.minimum, realTotal: current.debt, interest: current.interest, lateInterest: current.late,
          rate: index === 0 ? rate : "", rateUnit: unit, reconcile,
          balances: item.purchases.map((purchase) => ({ transactionId: purchase.id, bankBalance: balances[purchase.id] ?? "" })),
        });
        if (!result.ok) {
          const where = several ? `En ${currencyNames[item.currency].name}: ` : "";
          setError(index > 0 ? `Guardamos los ${currencyNames[currencies[0]!.currency].name}. ${where}${result.error}` : `${where}${result.error}`);
          if (index > 0) router.refresh();
          return;
        }
      }
      router.push(backHref);
    } catch {
      setError("No pudimos guardar la conciliación. Revisa tu conexión.");
    } finally {
      setBusy(false);
    }
  }

  const update = (currency: Currency, key: keyof ReconcileInputs, value: string) => setValues((current) => ({ ...current, [currency]: { ...current[currency]!, [key]: value } }));

  const secondary = reconciled
    ? <ReopenReconciliationButton statementId={statementId} currencies={currencies.map((item) => item.currency)} today={today} />
    : <Button disabled={busy || invalid} onClick={() => void submit(false)}>Guardar sin conciliar</Button>;
  return <>
    <Panel label="Valores del extracto">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse md:min-w-150">
          <caption className="sr-only">Al Corte frente al banco</caption>
          {tables.map(({ item, rows }, tableIndex) => <tbody key={item.currency}>
            <tr className="text-left text-label uppercase text-text-3">
              <th scope="col" className={cx("pr-3 pb-2.5 font-semibold", tableIndex > 0 && "pt-5.5")}>{currencyNames[item.currency].title}</th>
              {["Al Corte", "Banco", "Resultado"].map((label) => <th key={label} scope="col"
                className={cx("px-3 pb-2.5 text-right font-semibold last:pr-0", tableIndex > 0 && "pt-5.5", label === "Banco" ? "max-md:pr-0" : "max-md:hidden")}>{label}</th>)}
            </tr>
            {rows.map((row) => {
              const fieldLabel = `${row.label} según el banco${several ? ` en ${currencyNames[item.currency].name}` : ""}`;
              const value = values[item.currency]![row.key];
              const alCorte = <span className="inline-flex items-center gap-2">{row.estimated && <Chip variant="estimated">Estimado</Chip>}{row.alCorte ? formatMoney(row.alCorte, item.currency) : "—"}</span>;
              return <tr key={row.key} className="border-t border-line">
                <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                  {row.label}
                  {/* On a phone the Al Corte column folds under the concept. */}
                  <span className="block text-support tabular-nums text-text-3 md:hidden">Al Corte {alCorte}</span>
                </th>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-text-2 max-md:hidden">{alCorte}</td>
                <td className="w-45 py-2.5 pl-3 md:pr-3 max-md:w-37.5">
                  <AmountInput name={`${item.currency.toLowerCase()}-${row.key}`} aria-label={fieldLabel} placeholder={row.key === "late" ? examples[item.currency].small : examples[item.currency].amount} value={value} disabled={busy}
                    onChange={(event) => update(item.currency, row.key, event.target.value)} aria-invalid={parseAmountField(value) === undefined ? true : undefined} className="text-right" />
                  {row.result && <span className="mt-1.5 flex justify-end md:hidden"><Result result={row.result} currency={item.currency} /></span>}
                </td>
                <td className="whitespace-nowrap py-2.5 pl-3 text-right max-md:hidden"><Result result={row.result} currency={item.currency} /></td>
              </tr>;
            })}
          </tbody>)}
        </table>
      </div>
    </Panel>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21.25rem),1fr))] items-start gap-6 max-md:gap-3">
      <Panel title="Tasa de compras" titleId={`${id}-tasa`} actions={<InfoTip>Se usa solo en compras nuevas. Las compras registradas conservan su tasa.</InfoTip>}>
        <div className="flex items-end gap-3">
          <Field id={`${id}-rate`} label="Tasa" className="flex-1" error={rateInvalid ? "Hasta 4 decimales" : undefined}>
            <AmountInput id={`${id}-rate`} placeholder="2,1003" value={rate} disabled={busy} onChange={(event) => setRate(event.target.value)} aria-invalid={rateInvalid ? true : undefined} aria-describedby={rateInvalid ? `${id}-rate-error` : undefined} />
          </Field>
          <Field id={`${id}-unit`} label="Tipo" className="flex-1">
            <Select id={`${id}-unit`} value={unit} disabled={busy} onChange={(event) => setUnit(event.target.value as "mv" | "ea")}>
              <option value="mv">Mes vencido (M.V.)</option>
              <option value="ea">Efectiva anual (E.A.)</option>
            </Select>
          </Field>
        </div>
        {equivalent && <span className="text-support text-text-3">{equivalent}</span>}
      </Panel>
      {purchases.length > 0 && <Panel title="Saldo por compra" titleId={`${id}-saldos`} actions={<span className="text-support text-text-3">Opcional</span>} className="gap-1.5">
        {shownPurchases.map((purchase) => {
          const result = purchaseBalanceResult(purchase, balances[purchase.id] ?? "");
          return <div key={purchase.id} className="flex items-center justify-between gap-3 border-t border-line py-2.5">
          <span className="min-w-0">
            {purchase.label}
            <span className="block text-support tabular-nums text-text-3">{purchase.detail} · Al Corte {formatMoney(purchase.calculated, purchase.currency)}</span>
            {result && <span className="mt-1 block"><Result result={result} currency={purchase.currency} /></span>}
          </span>
          <span className="w-37.5 shrink-0">
            <AmountInput name={`saldo-${purchase.id}`} aria-label={`Saldo de ${purchase.label} según el banco`} placeholder={formatAmountInput(purchase.calculated)} value={balances[purchase.id] ?? ""} disabled={busy}
              onChange={(event) => setBalances((current) => ({ ...current, [purchase.id]: event.target.value }))} aria-invalid={parseAmountField(balances[purchase.id] ?? "") === undefined ? true : undefined}
              className="text-right" />
          </span>
        </div>;
        })}
        {purchases.length > shownPurchases.length && <Button variant="link" className="mt-2 self-start" onClick={() => setAllPurchases(true)}>Ver las {purchases.length} compras</Button>}
      </Panel>}
    </div>
    {/* On a phone only the main action and Cancelar stay fixed; the second action follows below. */}
    <FormActions>
      {reconciled
        ? <Button variant="primary" className="max-md:flex-1" disabled={busy || invalid} onClick={() => void submit(false)}>{busy ? "Guardando…" : "Guardar cambios"}</Button>
        : <Button variant="primary" className="max-md:flex-1" disabled={busy || invalid} onClick={() => void submit(true)}>{busy ? "Guardando…" : "Guardar conciliación"}</Button>}
      <span className="contents max-md:hidden">{secondary}</span>
      <Link href={backHref} className="text-support">Cancelar</Link>
      {invalid && !rateInvalid && <span role="alert" className="text-support text-danger">Escribe los valores como en el extracto, por ejemplo 1.234.567,89.</span>}
      {error && <span role="alert" className="text-support text-danger">{error}</span>}
    </FormActions>
    <span className="md:hidden">{secondary}</span>
  </>;
}

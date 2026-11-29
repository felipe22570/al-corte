"use client";

import Decimal from "decimal.js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { previewPayment, registerPayment } from "@/lib/actions/payments";
import { addDays, type IsoDate } from "@/lib/domain/dates";
import { rateFromPesos } from "@/lib/domain/fx-difference";
import type { Currency } from "@/lib/domain/money";
import type { PaymentKind, PrepaymentEffect } from "@/lib/domain/payments";
import { formatAmountInput } from "@/lib/money-input";
import { formatExchangeRate, formatMoney } from "@/lib/format";
import type { PaymentPreview } from "@/lib/payment-types";
import { FormActions } from "../form-actions";
import { Button } from "../button";
import { Chip } from "../chip";
import { cx } from "../cx";
import { describedBy, Field } from "../field";
import { InfoTip } from "../info-tip";
import { AmountInput, Input } from "../input";
import { Panel } from "../panel";
import { Switch } from "../switch";
import { parseAmountField } from "./payment-model";
import { PaymentOption } from "./payment-option";
import { distributionReady, PrepaymentTable } from "./prepayment-table";

type Props = {
  statementId: string; currency: Currency; today: IsoDate; cutoff: IsoDate;
  /** The statement page: where Cancelar and a saved payment go. */
  backHref: string;
  /** "Pesos · Dólares" when the statement has both currencies. */
  currencySwitch?: ReactNode;
};

const kinds: Array<{ value: PaymentKind; label: string }> = [{ value: "minimum", label: "Mínimo" }, { value: "total", label: "Total" }, { value: "other", label: "Otro valor" }];

/**
 * Registrar pago (plan 50, F14): one statement and currency, as the minimum, the total or another value (D37). The
 * server previews what covers the minimum and the proposed prepayment, which the owner can change (D38). Dollars paid
 * with pesos keep the pesos debited and show the bank's rate as text (D56).
 */
export function PaymentForm({ statementId, currency, today, cutoff, backHref, currencySwitch }: Props) {
  const ids = { kind: useId(), amount: useId(), date: useId(), pesos: useId() };
  const router = useRouter();
  const [kind, setKind] = useState<PaymentKind>("minimum");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [effect, setEffect] = useState<PrepaymentEffect>("reduce_term");
  const [preview, setPreview] = useState<{ key: string; value: PaymentPreview } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [loading, setLoading] = useState(true);
  const [distribution, setDistribution] = useState<Record<string, string>>({});
  const [withPesos, setWithPesos] = useState(false);
  const [pesos, setPesos] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const amountValue = parseAmountField(amount);
  const amountReady = amountValue?.gt(0) === true;
  const key = `${kind}|${date}|${amount}|${effect}`;
  // The server recomputes the plan on every change: pending minimum, proposal and rebuilt installments (D38).
  useEffect(() => {
    if (kind === "other" && !amountReady) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await previewPayment(statementId, currency, { kind, date, amount, effect });
        if (!active) return;
        if (!result.ok) { setPreview(null); setPreviewError(result.error); return; }
        setPreviewError("");
        setPreview({ key: `${kind}|${date}|${amount}|${effect}`, value: result.preview });
        setDistribution(Object.fromEntries(result.preview.candidates.map((candidate) => {
          const proposed = result.preview.prepayments.find((item) => item.transactionId === candidate.id)?.amount;
          return [candidate.id, proposed ? formatAmountInput(proposed) : ""];
        })));
      } catch {
        if (active) { setPreview(null); setPreviewError("No pudimos calcular el pago. Revisa tu conexión."); }
      } finally {
        if (active) setLoading(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [kind, date, amount, amountReady, effect, statementId, currency]);

  // The option amounts stay from the last preview while a new one is computed.
  const options = preview?.value;
  const shown = preview?.key === key ? preview.value : null;
  const distributes = kind === "other" && !!shown && new Decimal(shown.prepayable).gt(0) && shown.candidates.length > 0;
  const pesosValue = withPesos ? parseAmountField(pesos) : null;
  const pesosError = withPesos && pesos.trim() && !pesosValue?.gt(0) ? "Escribe los pesos como 31.500." : "";
  const rate = shown && pesosValue?.gt(0) && new Decimal(shown.amount).gt(0) ? rateFromPesos(new Decimal(shown.amount), pesosValue) : null;
  const amountError = kind === "other" && amount.trim() && !amountValue?.gt(0) ? "Escribe el valor como 2.000.000." : "";
  const canSave = !!shown && !loading && !busy && (!withPesos || pesosValue?.gt(0) === true) && (!distributes || distributionReady(shown, distribution));

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setError("");
    try {
      const result = await registerPayment(statementId, currency, {
        kind, date, amount, effect, copDebited: withPesos ? pesos : "",
        distribution: distributes ? Object.entries(distribution).map(([transactionId, value]) => ({ transactionId, amount: value })) : undefined,
      });
      if (!result.ok) { setError(result.error); return; }
      router.push(backHref);
    } catch {
      setError("No pudimos registrar el pago. Revisa tu conexión.");
    } finally {
      setBusy(false);
    }
  }

  const optionAmount = (value: PaymentKind) => {
    if (value === "other") return amountReady ? formatMoney(amountValue!, currency) : "—";
    const amount = value === "minimum" ? options?.minimumAmount : options?.totalAmount;
    return amount ? formatMoney(amount, currency) : "—";
  };
  const prepaid = shown ? new Decimal(kind === "total" ? shown.allocatable : shown.prepayable) : null;
  const settled = kind === "total" && shown ? shown.prepayments.filter((item) => item.remainingInstallments !== null).length : 0;

  return <>
    <Panel label="Pago" className="ui:gap-5.5">
      {currencySwitch}
      <div role="radiogroup" aria-labelledby={ids.kind} className="ui:flex ui:flex-wrap ui:gap-3">
        <span id={ids.kind} className="ui:sr-only">Cuánto pagaste</span>
        {kinds.map((option) => <PaymentOption key={option.value} name={ids.kind} value={option.value} label={option.label} amount={optionAmount(option.value)}
          checked={kind === option.value} loading={option.value !== "other" && !options && loading} disabled={busy} onSelect={() => setKind(option.value)} />)}
      </div>
      {currency === "USD" && <div className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:pt-2.5">
        <span aria-hidden="true">Pagué con pesos</span>
        <Switch label="Pagué con pesos" checked={withPesos} onCheckedChange={setWithPesos} disabled={busy} />
      </div>}
      <div className={cx("ui:grid ui:gap-4", [kind === "other", withPesos, withPesos && !!rate].filter(Boolean).length >= 2 ? "ui:sm:grid-cols-3" : "ui:sm:grid-cols-2")}>
        {kind === "other" && <Field id={ids.amount} label="Valor" error={amountError || undefined}>
          <AmountInput id={ids.amount} placeholder={currency === "COP" ? "2.000.000" : "150,00"} value={amount} disabled={busy} onChange={(event) => setAmount(event.target.value)}
            aria-invalid={amountError ? true : undefined} aria-describedby={describedBy(ids.amount, undefined, amountError || undefined)} />
        </Field>}
        {withPesos && <Field id={ids.pesos} label="Pesos debitados" error={pesosError || undefined}>
          <AmountInput id={ids.pesos} placeholder="31.500" value={pesos} disabled={busy} onChange={(event) => setPesos(event.target.value)}
            aria-invalid={pesosError ? true : undefined} aria-describedby={describedBy(ids.pesos, undefined, pesosError || undefined)} />
        </Field>}
        {withPesos && rate && <div className="ui:flex ui:min-w-0 ui:flex-col ui:gap-1.5">
          <span className="ui:text-support ui:text-text-2">Tasa del banco</span>
          <span role="status" className="ui:flex ui:h-10 ui:items-center ui:tabular-nums">{formatExchangeRate(rate)}</span>
        </div>}
        <Field id={ids.date} label="Fecha">
          <Input id={ids.date} type="date" min={addDays(cutoff, 1)} max={today} value={date} disabled={busy} onChange={(event) => setDate(event.target.value)} />
        </Field>
      </div>
      {previewError && <span role="alert" className="ui:text-support ui:text-danger">{previewError}</span>}
      {shown && <div className="ui:flex ui:flex-wrap ui:items-center ui:gap-x-4 ui:gap-y-2">
        {shown.coversMinimum
          ? <Chip variant="paid">Cubre el mínimo</Chip>
          : <span className="ui:inline-flex ui:items-center ui:gap-2"><Chip variant="warning">No cubre el mínimo</Chip><InfoTip>El extracto no quedará marcado como pagado.</InfoTip></span>}
        {prepaid?.gt(0) && <span className="ui:text-text-2">Abono a capital <span className="ui:font-semibold ui:tabular-nums ui:text-text">{formatMoney(prepaid, currency)}</span></span>}
        {new Decimal(shown.leftover).gt(1) && <span className="ui:text-text-2">Saldo a favor <span className="ui:font-semibold ui:tabular-nums ui:text-text">{formatMoney(shown.leftover, currency)}</span></span>}
        {settled > 0 && <span className="ui:text-text-2">Liquida {settled === 1 ? "1 compra a cuotas" : `${settled} compras a cuotas`}</span>}
      </div>}
    </Panel>
    {distributes && shown && <PrepaymentTable preview={shown} currency={currency} distribution={distribution} disabled={busy}
      onDistributionChange={(id, value) => setDistribution((current) => ({ ...current, [id]: value }))} effect={effect} onEffectChange={setEffect} />}
    <FormActions>
      <Button variant="primary" disabled={!canSave} onClick={() => void save()} className="ui:max-md:flex-1">{busy ? "Guardando…" : "Guardar pago"}</Button>
      <Link href={backHref} className="ui:text-support">Cancelar</Link>
      {loading && shown === null && !previewError && <span role="status" className="ui:text-support ui:text-text-3">Calculando…</span>}
      {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    </FormActions>
  </>;
}

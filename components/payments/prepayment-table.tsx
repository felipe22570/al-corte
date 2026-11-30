"use client";

import Decimal from "decimal.js";
import type { Currency } from "@/lib/domain/money";
import type { PrepaymentEffect } from "@/lib/domain/payments";
import { formatMoney } from "@/lib/format";
import type { PaymentPreview } from "@/lib/payment-types";
import { Chip } from "../chip";
import { InfoTip } from "../info-tip";
import { AmountInput } from "../input";
import { Panel } from "../panel";
import { Segmented } from "../segmented";
import { allocationHelp, candidateSublabel, parseAmountField, prepaymentOutcome } from "./payment-model";

const effects: Array<{ value: PrepaymentEffect; label: string }> = [{ value: "reduce_term", label: "Reducir plazo" }, { value: "reduce_installment", label: "Reducir cuota" }];

/**
 * Distribution of a prepayment (D38): one row per movement with its balance, the editable prepayment and what is left,
 * and the effect, chosen in each payment (D66). Assumptions of the bank's order are tagged "Supuesto" (R9).
 */
export function PrepaymentTable({ preview, currency, distribution, onDistributionChange, effect, onEffectChange, disabled }: {
  preview: PaymentPreview; currency: Currency; distribution: Record<string, string>; onDistributionChange: (id: string, value: string) => void;
  effect: PrepaymentEffect; onEffectChange: (effect: PrepaymentEffect) => void; disabled?: boolean;
}) {
  const proposal = new Map(preview.prepayments.map((item) => [item.transactionId, item]));
  const edited = preview.candidates.some((candidate) => !(parseAmountField(distribution[candidate.id] ?? "") ?? new Decimal(0)).equals(proposal.get(candidate.id)?.amount ?? 0));
  const rows = preview.candidates.map((candidate) => ({ candidate, entered: parseAmountField(distribution[candidate.id] ?? "") }));
  const invalid = rows.some((row) => row.entered === undefined);
  const distributed = rows.reduce((sum, row) => sum.plus(row.entered ?? 0), new Decimal(0));
  const difference = new Decimal(preview.allocatable).minus(distributed);
  const hasPlans = preview.candidates.some((candidate) => candidate.plan);
  return <Panel title="Abono a capital" titleId="pago-abono" actions={hasPlans && <Segmented label="Efecto del abono" options={effects} value={effect} onValueChange={onEffectChange} />}>
    <div className="overflow-x-auto">
      <table className="w-full border-collapse md:min-w-140">
        <caption className="sr-only">Reparto del abono por compra</caption>
        <thead><tr className="text-left text-label uppercase text-text-3">
          <th scope="col" className="pr-3 pb-2.5 font-semibold">Compra</th>
          <th scope="col" className="px-3 pb-2.5 text-right font-semibold max-md:hidden">Saldo</th>
          <th scope="col" className="pb-2.5 pl-3 text-right font-semibold md:pr-3">Abono</th>
          <th scope="col" className="pl-3 pb-2.5 text-right font-semibold max-md:hidden">Queda</th>
        </tr></thead>
        <tbody>
          {rows.map(({ candidate, entered }) => {
            const applied = proposal.get(candidate.id);
            const outcome = prepaymentOutcome({ candidate, entered, applied, edited, effect, currency });
            const left = <>{outcome.left ? formatMoney(outcome.left, currency) : "—"}{outcome.note && <span className="block text-support text-primary">{outcome.note}</span>}</>;
            return <tr key={candidate.id} className="border-t border-line">
              <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                <span className="inline-flex flex-wrap items-center gap-1.5">{candidate.label}
                  {applied?.assumed && !edited && <><Chip variant="estimated">Supuesto</Chip><InfoTip>Tu banco no publica el orden entre compras del mismo tipo. Se asume la más antigua.</InfoTip></>}
                </span>
                <span className="block text-support text-text-3">{candidateSublabel(candidate)}</span>
                {/* On a phone the balance folds under the purchase and what is left under the prepayment. */}
                <span className="block text-support tabular-nums text-text-3 md:hidden">Saldo {formatMoney(candidate.pending, currency)}</span>
              </th>
              <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-text-2 max-md:hidden">{formatMoney(candidate.pending, currency)}</td>
              <td className="w-40 py-2.5 pl-3 md:pr-3 max-md:w-37.5">
                <AmountInput name={`abono-${candidate.id}`} aria-label={`Abono a ${candidate.label}`} placeholder="0" value={distribution[candidate.id] ?? ""} disabled={disabled}
                  onChange={(event) => onDistributionChange(candidate.id, event.target.value)} aria-invalid={entered === undefined ? true : undefined} className="text-right" />
                <span className="mt-1.5 block text-right text-support tabular-nums md:hidden">Queda {left}</span>
              </td>
              <td className="whitespace-nowrap py-2.5 pl-3 text-right tabular-nums max-md:hidden">{left}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    {invalid ? <span role="alert" className="text-support text-danger">Escribe los abonos como 1.234,56.</span>
      : !difference.isZero() ? <span role="status" className="text-support text-warning">{difference.gt(0) ? `Falta repartir ${formatMoney(difference, currency)}.` : `Repartiste ${formatMoney(difference.negated(), currency)} de más.`}</span>
        : <span className="text-support text-text-3">{allocationHelp(preview.rule)}</span>}
  </Panel>;
}

/** Whether the typed distribution can be saved: every row valid and adding up to the prepayment (D38). */
export function distributionReady(preview: PaymentPreview, distribution: Record<string, string>): boolean {
  const values = preview.candidates.map((candidate) => parseAmountField(distribution[candidate.id] ?? ""));
  if (values.some((value) => value === undefined)) return false;
  return values.reduce<Decimal>((sum, value) => sum.plus(value ?? 0), new Decimal(0)).equals(preview.allocatable);
}

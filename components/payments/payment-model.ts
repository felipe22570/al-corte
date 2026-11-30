import Decimal from "decimal.js";
import { bankDifference } from "@/lib/domain/balances";
import type { Currency } from "@/lib/domain/money";
import type { PrepaymentEffect } from "@/lib/domain/payments";
import { monthlyRateFromEA } from "@/lib/domain/rates";
import { bankInterest, effectiveAnnualRate } from "@/lib/domain/reconciliation";
import { formatMoney, formatRate } from "@/lib/format";
import { parseColombianDecimal } from "@/lib/money-input";
import type { PaymentCandidateView, PaymentPrepaymentView } from "@/lib/payment-types";

/** An amount typed as the bank prints it: null when empty (an empty field is not a zero, D66), undefined when invalid. */
export function parseAmountField(value: string, decimalPlaces = 2): Decimal | null | undefined {
  if (!value.trim()) return null;
  try { return new Decimal(parseColombianDecimal(value, decimalPlaces)); } catch { return undefined; }
}

/** Second line of a purchase in the prepayment table: "Cuota 3 de 12" once billed, its date and terms otherwise. */
export function candidateSublabel(candidate: Pick<PaymentCandidateView, "detail" | "plan">): string {
  return candidate.plan && candidate.plan.billed > 0 ? `Cuota ${candidate.plan.billed} de ${candidate.plan.count}` : candidate.detail;
}

/**
 * "Queda" of a purchase: the balance left after the prepayment typed and what happens to its plan (R9). The plan note
 * comes from the server's proposal, so it is shown only while the owner has not changed the distribution.
 */
export function prepaymentOutcome(input: {
  candidate: Pick<PaymentCandidateView, "pending" | "plan">; entered: Decimal | null | undefined;
  applied: PaymentPrepaymentView | undefined; edited: boolean; effect: PrepaymentEffect; currency: Currency;
}): { left: Decimal | null; note: string | null } {
  const { candidate, entered, applied, edited, effect, currency } = input;
  const left = entered === undefined ? null : new Decimal(candidate.pending).minus(entered ?? 0);
  if (left?.isNegative()) return { left: null, note: null };
  if (left?.isZero()) return { left, note: "Termina" };
  if (edited || !applied) return { left, note: null };
  if (applied.remainingInstallments === null) return { left, note: "Baja el cargo en su extracto" };
  if (applied.remainingInstallments === 0) return { left, note: "Termina" };
  const remaining = applied.remainingInstallments;
  if (effect === "reduce_installment") return { left, note: applied.nextInstallment ? `${remaining} ${remaining === 1 ? "cuota" : "cuotas"} de ${formatMoney(applied.nextInstallment, currency)}` : null };
  const before = candidate.plan?.unbilled;
  if (before !== undefined && before !== remaining) return { left, note: `De ${before} a ${remaining} ${remaining === 1 ? "cuota" : "cuotas"}` };
  return { left, note: remaining === 1 ? "Queda 1 cuota" : `Quedan ${remaining} cuotas` };
}

/** Line under the prepayment table: whose order the proposal follows (D38). */
export function allocationHelp(rule: "bancolombia_priority" | "oldest_first" | "directed"): string {
  if (rule === "directed") return "Elige a qué compras abonas.";
  if (rule === "oldest_first") return "Primero la compra más antigua. Puedes cambiar cada abono.";
  return "Orden de tu banco. Puedes cambiar cada abono.";
}

export type ReconcileResult = { kind: "ok" } | { kind: "difference"; value: Decimal } | { kind: "adjusted" };
export type ReconcileRow = { key: "minimum" | "debt" | "interest" | "late"; label: string; alCorte: Decimal | null; estimated: boolean; result: ReconcileResult | null };

/** "Cuadra" within the bank's rounding (R8), the difference otherwise. */
function compare(calculated: Decimal, real: Decimal | null | undefined): ReconcileResult | null {
  if (!real) return null;
  const difference = bankDifference(calculated, real);
  return difference ? { kind: "difference", value: difference } : { kind: "ok" };
}

export type ReconcileCalculated = { minimum: string; debt: string; interest: string; estimated: boolean; lateRegistered: string | null };
export type ReconcileInputs = { minimum: string; debt: string; interest: string; late: string };
export type ReconcilePurchase = { id: string; calculated: string; bankBalance: string | null };

/**
 * Rows of one currency in Conciliar (F15, D39), with the arithmetic of the monthly close: the bank interest replaces the
 * calculated one (estimate or registered, late interest included) and the bank balances change the debt, so the
 * minimum and the debt of Al Corte are shown already adjusted. Current interest compares without late interest; late
 * interest has no calculated value and no result until a value is typed (D66).
 */
export function reconcileRows(calculated: ReconcileCalculated, inputs: ReconcileInputs, purchases: ReconcilePurchase[], balances: Record<string, string>): { rows: ReconcileRow[]; invalid: boolean } {
  const values = { minimum: parseAmountField(inputs.minimum), debt: parseAmountField(inputs.debt), interest: parseAmountField(inputs.interest), late: parseAmountField(inputs.late) };
  const enteredInterest = bankInterest(values.interest ?? null, values.late ?? null);
  const interestDelta = enteredInterest ? enteredInterest.minus(calculated.interest) : new Decimal(0);
  const balanceDelta = purchases.reduce((sum, purchase) => {
    const entered = parseAmountField(balances[purchase.id] ?? "");
    const current = new Decimal(purchase.bankBalance ?? purchase.calculated);
    return sum.plus((entered ?? new Decimal(purchase.calculated)).minus(current));
  }, new Decimal(0));
  const expectedMinimum = new Decimal(calculated.minimum).plus(interestDelta);
  const expectedDebt = new Decimal(calculated.debt).plus(interestDelta).plus(balanceDelta);
  const stillEstimated = calculated.estimated && enteredInterest === null;
  const currentInterest = calculated.estimated ? new Decimal(calculated.interest) : new Decimal(calculated.interest).minus(calculated.lateRegistered ?? 0);
  const invalid = Object.values(values).some((value) => value === undefined) || purchases.some((purchase) => parseAmountField(balances[purchase.id] ?? "") === undefined);
  return {
    invalid,
    rows: [
      { key: "minimum", label: "Pago mínimo", alCorte: expectedMinimum, estimated: stillEstimated, result: compare(expectedMinimum, values.minimum) },
      { key: "debt", label: "Deuda total", alCorte: expectedDebt, estimated: stillEstimated, result: compare(expectedDebt, values.debt) },
      { key: "interest", label: "Intereses", alCorte: currentInterest, estimated: calculated.estimated, result: compare(currentInterest, values.interest) },
      { key: "late", label: "Intereses de mora", alCorte: null, estimated: false, result: compare(new Decimal(0), values.late) },
    ],
  };
}

/** Result of the bank balance of one purchase: none while empty, "Plan ajustado" once saved, else "Cuadra" or the difference. */
export function purchaseBalanceResult(purchase: ReconcilePurchase, value: string): ReconcileResult | null {
  const entered = parseAmountField(value);
  if (!entered) return null;
  if (purchase.bankBalance !== null && entered.equals(purchase.bankBalance)) return { kind: "adjusted" };
  return compare(new Decimal(purchase.calculated), entered);
}

/** Rate in the form as the bank prints it: monthly (M.V.) percentage with up to 4 decimals. */
export function monthlyRateInput(rateEa: string | null): string {
  return rateEa ? monthlyRateFromEA(new Decimal(rateEa)).times(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed().replace(".", ",") : "";
}

/** "Equivale a 28,33% E.A." (or to the monthly rate when typed as E.A.); null while the rate is empty or invalid. */
export function rateEquivalent(value: string, unit: "mv" | "ea"): string | null {
  const parsed = parseAmountField(value, 4);
  if (!parsed?.gt(0)) return null;
  const rate = parsed.div(100);
  if (unit === "mv") return `Equivale a ${formatRate(effectiveAnnualRate(rate, "mv"))}`;
  return `Equivale a ${monthlyRateFromEA(rate).times(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed().replace(".", ",")}% M.V.`;
}

import Decimal from "decimal.js";
import { addMonths, compareIsoDates, monthKey, type IsoDate } from "./dates";
import { roundMoney, type Currency } from "./money";

/**
 * D75: habitual spending, only for the assistant and always apart from what is committed (D20). It estimates what the
 * projection cannot know: purchases and advances in one installment and advance fees, never what is already projected
 * (installments, subscriptions, handling fees, interest).
 */
export const HABITUAL_STATEMENTS = 6;
export const HABITUAL_MINIMUM = 3;

export type HabitualCharge = {
  cardId: string; statementCutoff: IsoDate; date: IsoDate;
  type: string; source?: string | null; installmentsCount: number;
  currency: Currency; amount: Decimal; amountCop: Decimal; categoryId: string | null;
};
export type HabitualRange = { median: Decimal; min: Decimal; max: Decimal };
export type CardHabitualSpending =
  | { cardId: string; status: "ok"; statements: IsoDate[]; byCurrency: Record<Currency, HabitualRange> }
  | { cardId: string; status: "insufficient"; statements: IsoDate[] };
export type CategoryHabitualSpending =
  | { categoryId: string | null; status: "ok"; months: string[]; range: HabitualRange }
  | { categoryId: string | null; status: "insufficient"; months: string[] };

const ZERO = new Decimal(0);

/** Median with its range; with an even count, the mean of the two middle values in cents. */
export function medianRange(values: Decimal[], currency: Currency): HabitualRange {
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle]! : roundMoney(sorted[middle - 1]!.plus(sorted[middle]!).div(2), currency);
  return { median, min: sorted[0]!, max: sorted.at(-1)! };
}

/** One-installment purchases (not subscription charges) and advances, and every advance fee. */
export function isHabitualCharge(charge: Pick<HabitualCharge, "type" | "source" | "installmentsCount">): boolean {
  if (charge.type === "advance_fee") return true;
  if (charge.installmentsCount !== 1) return false;
  return (charge.type === "purchase" && charge.source !== "subscription") || charge.type === "cash_advance";
}

/** What the card's statement already has of habitual charges, per currency. */
export function habitualRecorded(charges: HabitualCharge[], cardId: string, cutoffDate: IsoDate): Record<Currency, Decimal> {
  const totals: Record<Currency, Decimal> = { COP: ZERO, USD: ZERO };
  for (const charge of charges) {
    if (charge.cardId !== cardId || charge.statementCutoff !== cutoffDate || !isHabitualCharge(charge)) continue;
    totals[charge.currency] = totals[charge.currency].plus(charge.amount);
  }
  return totals;
}

/**
 * Per card: median and range of the habitual charges of its last 6 statements already cut (cutoff before today, R7),
 * per currency and never summed across them (D33). Fewer than 3 cut statements: "Sin datos suficientes".
 */
export function habitualSpendingByCard(input: { cardIds: string[]; statements: Array<{ cardId: string; cutoffDate: IsoDate }>; charges: HabitualCharge[]; today: IsoDate }): CardHabitualSpending[] {
  return input.cardIds.map((cardId) => {
    const cutoffs = [...new Set(input.statements.filter((statement) => statement.cardId === cardId && compareIsoDates(statement.cutoffDate, input.today) < 0).map((statement) => statement.cutoffDate))]
      .sort((a, b) => b.localeCompare(a)).slice(0, HABITUAL_STATEMENTS);
    if (cutoffs.length < HABITUAL_MINIMUM) return { cardId, status: "insufficient", statements: cutoffs };
    const totals = cutoffs.map((cutoff) => habitualRecorded(input.charges, cardId, cutoff));
    return {
      cardId, status: "ok", statements: cutoffs,
      byCurrency: { COP: medianRange(totals.map((total) => total.COP), "COP"), USD: medianRange(totals.map((total) => total.USD), "USD") },
    };
  });
}

/**
 * Per category, as a breakdown only: purchase month (D5) in pesos, over the last 6 complete calendar months since the
 * account has data. A category with spending in fewer than 3 of them: "Sin datos suficientes".
 */
export function habitualSpendingByCategory(input: { charges: HabitualCharge[]; today: IsoDate }): CategoryHabitualSpending[] {
  const current = monthKey(input.today);
  const first = input.charges.reduce<string | null>((earliest, charge) => {
    const month = monthKey(charge.date);
    return earliest === null || month < earliest ? month : earliest;
  }, null);
  const months = Array.from({ length: HABITUAL_STATEMENTS }, (_, index) => monthKey(addMonths(`${current}-01`, -(index + 1))))
    .filter((month) => first !== null && month >= first);
  const byCategory = new Map<string | null, Map<string, Decimal>>();
  for (const charge of input.charges) {
    const month = monthKey(charge.date);
    if (!months.includes(month)) continue;
    const sign = charge.type === "refund" ? -1 : charge.type === "purchase" || charge.type === "cash_advance" ? 1 : 0;
    if (sign === 0) continue;
    const values = byCategory.get(charge.categoryId) ?? new Map<string, Decimal>();
    values.set(month, (values.get(month) ?? ZERO).plus(charge.amountCop.times(sign)));
    byCategory.set(charge.categoryId, values);
  }
  return [...byCategory].map(([categoryId, values]) => {
    const active = months.filter((month) => !(values.get(month) ?? ZERO).isZero());
    if (months.length < HABITUAL_MINIMUM || active.length < HABITUAL_MINIMUM) return { categoryId, status: "insufficient" as const, months: active };
    return { categoryId, status: "ok" as const, months, range: medianRange(months.map((month) => values.get(month) ?? ZERO), "COP") };
  });
}

/** D75: the open statement only adds what is missing up to the median, never a negative value. */
export function habitualTopUp(median: Decimal, recorded: Decimal): Decimal {
  return Decimal.max(median.minus(recorded), 0);
}

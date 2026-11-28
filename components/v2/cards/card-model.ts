import Decimal from "decimal.js";
import type { CardColor } from "@/lib/card-colors";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatMonth, formatRate } from "@/lib/format";
import type { ActivePurchase } from "@/lib/queries/card-detail";
import type { StatementColumn } from "@/lib/queries/card-overview";
import type { StatementEntry } from "@/lib/queries/statement-detail";
import type { ChipState } from "../months/month-model";
import type { MonthColumn } from "../month-columns";

/** "···· 7788 · Corte 15 · Pago 2". */
export function cardTerms(card: { last4: string; cutoffDay: number; paymentDay: number }): string {
  return `···· ${card.last4} · Corte ${card.cutoffDay} · Pago ${card.paymentDay}`;
}

/** "14 cuotas en curso · 3 suscripciones": counts with a value only (docs/design-v2.md, rule 7). */
export function cardCounts(installments: number, subscriptions: number): string | null {
  return [
    installments ? `${installments} ${installments === 1 ? "cuota en curso" : "cuotas en curso"}` : null,
    subscriptions ? `${subscriptions} ${subscriptions === 1 ? "suscripción" : "suscripciones"}` : null,
  ].filter(Boolean).join(" · ") || null;
}

/** Second line of an installment purchase: date and what matters of its terms ("26 sep · Sin intereses"). */
export function purchaseTerms(purchase: ActivePurchase["purchase"], today: IsoDate): string {
  return [
    purchase.date ? formatDateShort(purchase.date, today) : null,
    purchase.subscription_id ? "Suscripción" : null,
    purchase.currency === "USD" ? "En dólares" : null,
    purchase.interest_free ? "Sin intereses" : purchase.rate_ea_applied ? formatRate(purchase.rate_ea_applied) : null,
  ].filter(Boolean).join(" · ");
}

/** Month and year of the last installment ("jun 2027"), or null for a plan without dated installments. */
export function purchaseEnd(lastCutoffDate: IsoDate | null): string | null {
  return lastCutoffDate ? formatMonth(lastCutoffDate.slice(0, 7)) : null;
}

/**
 * Statement columns of one card (Tarjeta): up to eight around the statement to pay (or the open one), two before it; solid
 * when cut, with the pattern while open or estimated (D65).
 */
export function cardMonthColumns(all: StatementColumn[], color: CardColor, href: (column: StatementColumn) => string | undefined, formatTotal: (column: StatementColumn) => string): MonthColumn[] {
  const highlighted = all.find((column) => column.state === "pending" || column.state === "overdue")?.cutoffDate;
  const anchor = Math.max(0, all.findIndex((column) => column.cutoffDate === highlighted || column.state === "open"));
  const start = Math.max(0, Math.min(anchor - 2, all.length - 8));
  const columns = all.slice(start, start + 8);
  const captions: Record<StatementColumn["state"], string> = { paid: "Pagado", pending: "Por pagar", overdue: "Vencido", open: "Abierto", estimated: "Estimado" };
  return columns.map((column) => ({
    key: column.cutoffDate, href: href(column),
    label: formatMonth(column.month, "month-only").replace(/^./, (letter) => letter.toUpperCase()),
    caption: column.cutoffDate === highlighted ? `${captions[column.state]} · ${Number(column.dueDate.slice(8))} ${formatMonth(column.dueDate.slice(0, 7), "month-only")}` : captions[column.state],
    captionTone: column.state === "paid" ? "paid" : "default",
    total: formatTotal(column), current: column.cutoffDate === highlighted, settled: column.state === "paid",
    segments: [{ key: "card", color, value: column.cop, estimated: column.state === "open" || column.state === "estimated" }],
  }));
}

/** What a charge of a statement is, for its row ("Cuota 1 de 3", "Una cuota", "Suscripción", "Interés"). */
export function entryKind(entry: StatementEntry, concept: string): string {
  if (entry.kind === "installment") return entry.installmentsCount === undefined ? `Cuota ${entry.number}` : `Cuota ${entry.number} de ${entry.installmentsCount}`;
  if (concept === "subscriptions") return "Suscripción";
  const labels: Record<string, string> = {
    purchase: "Una cuota", cash_advance: "Avance", advance_fee: "Comisión", interest: "Interés", late_interest: "Interés de mora",
    handling_fee: "Cuota de manejo", insurance: "Seguro", adjustment: "Ajuste", refund: "Devolución", payment: "Pago",
  };
  return labels[entry.type] ?? "Cargo";
}

/** Tag of a statement page (Extracto): paid, open, overdue, due soon or to pay. */
export function statementPageChip(input: { saved: boolean; closed: boolean; paidAt: string | null; dueDate: IsoDate; today: IsoDate; days: number }): ChipState {
  if (!input.saved || !input.closed) return { variant: "estimated", label: "Abierto" };
  if (input.paidAt) return { variant: "paid", label: "Pagado" };
  if (input.dueDate < input.today) return { variant: "danger", label: "Vencido" };
  if (input.days <= 5) return { variant: "warning", label: input.days === 0 ? "Vence hoy" : input.days === 1 ? "Vence mañana" : `Vence en ${input.days} días` };
  return { variant: "due", label: "Por pagar" };
}

/** Sum of a group of entries in the currency of the group. */
export function entriesSum(entries: StatementEntry[]): Decimal {
  return entries.reduce((sum, entry) => sum.plus(entry.amount), new Decimal(0));
}

/** Labels of payment kinds (D37). */
export const paymentKindLabels: Record<"minimum" | "total" | "other", string> = { minimum: "Mínimo", total: "Total", other: "Otro valor" };

export const currencyTitles: Record<Currency, string> = { COP: "Pesos", USD: "Dólares" };

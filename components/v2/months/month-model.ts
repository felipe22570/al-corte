import Decimal from "decimal.js";
import type { CardColor } from "@/lib/card-colors";
import { compareIsoDates, daysBetween, type IsoDate } from "@/lib/domain/dates";
import { currencyPaidAt, monthBreakdown, statementKnownTotal, statementUsdTotal, type MonthStatement, type PaymentMonthSummary } from "@/lib/domain/months";
import { formatCop, formatDateShort, formatDateWithWeekday, formatMonth } from "@/lib/format";
import type { ChipVariant } from "../chip";
import type { MonthColumn } from "../month-columns";

export type CardIdentity = { id: string; name: string; last4: string; color: CardColor; archived?: boolean };
export type ChipState = { variant: ChipVariant; label: string };

/** Payments due in this many days or fewer need attention (`AGENTS.md`). */
const DUE_SOON_DAYS = 5;

/** "Mié 2 dic": weekday with a capital, as the new interface writes it at the start of a line. */
export function weekdayDate(date: IsoDate, today: IsoDate): string {
  const text = formatDateWithWeekday(date, today);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "hoy", "mañana", "en 10 días" or "hace 3 días". */
export function relativeDays(date: IsoDate, today: IsoDate): string {
  const days = daysBetween(today, date);
  if (days === 0) return "hoy";
  if (days === 1) return "mañana";
  if (days === -1) return "ayer";
  return days > 0 ? `en ${days} días` : `hace ${-days} días`;
}

/** Due date of a month: the earliest one still to pay, or the earliest of all when everything is paid. */
export function monthDueDate(month: Pick<PaymentMonthSummary, "statements">): IsoDate | null {
  const dates = (statements: MonthStatement[]) => statements.map((statement) => statement.dueDate).sort();
  return dates(month.statements.filter((statement) => !statement.paidAt))[0] ?? dates(month.statements)[0] ?? null;
}

/** Earliest cutoff of the month's statements not cut yet ("corta 15 dic"). */
export function monthOpenCutoff(month: Pick<PaymentMonthSummary, "statements">, today: IsoDate): IsoDate | null {
  return month.statements.filter((statement) => compareIsoDates(statement.cutoffDate, today) >= 0).map((statement) => statement.cutoffDate).sort()[0] ?? null;
}

/** Tag of a month (D65), with its text in the new interface. */
export function monthChip(month: Pick<PaymentMonthSummary, "status">): ChipState {
  switch (month.status) {
    case "overdue": return { variant: "danger", label: "Vencido" };
    case "pending": return { variant: "due", label: "Por pagar" };
    case "open": return { variant: "estimated", label: "Abierto" };
    case "estimated": return { variant: "estimated", label: "Estimado" };
    case "paid": return { variant: "paid", label: "Pagado" };
    default: return { variant: "neutral", label: "Sin extractos" };
  }
}

/** Short line next to a month's state: "2 dic" to pay, "corta 15 dic" while open. */
export function monthStateDetail(month: PaymentMonthSummary, today: IsoDate): string | null {
  if (month.status === "pending" || month.status === "overdue") {
    const due = monthDueDate(month);
    return due ? formatDateShort(due, today) : null;
  }
  if (month.status === "open") {
    const cutoff = monthOpenCutoff(month, today);
    return cutoff ? `corta ${formatDateShort(cutoff, today)}` : null;
  }
  return null;
}

/** Tag of one statement in a month: overdue, due soon, to pay, paid, open or estimated. */
export function statementChip(statement: MonthStatement, today: IsoDate): ChipState {
  if (statement.origin === "virtual") return { variant: "estimated", label: "Estimado" };
  if (compareIsoDates(statement.cutoffDate, today) >= 0) return { variant: "estimated", label: "Abierto" };
  if (statement.paidAt) return { variant: "paid", label: "Pagado" };
  const days = daysBetween(today, statement.dueDate);
  if (days < 0) return { variant: "danger", label: "Vencido" };
  if (days <= DUE_SOON_DAYS) return { variant: "warning", label: days === 0 ? "Vence hoy" : days === 1 ? "Vence mañana" : `Vence en ${days} días` };
  return { variant: "due", label: "Por pagar" };
}

/** A payment can be registered for a real statement already cut with some currency not marked paid (D37). */
export function canRegisterPayment(statement: MonthStatement, today: IsoDate): boolean {
  return statement.origin === "real" && !!statement.id && compareIsoDates(statement.cutoffDate, today) < 0 && !statement.paidAt;
}

/** Currencies of a statement that carry charges, pesos always first (D33). */
export function statementCurrencies(statement: MonthStatement): Array<"COP" | "USD"> {
  return statementUsdTotal(statement).isZero() && !statement.debt?.USD.gt(0) ? ["COP"] : ["COP", "USD"];
}

/** Marks of each currency of a real statement, for "Marcar pagado" and "Deshacer pagado" (D26, D33). */
export function paymentMarks(statement: MonthStatement): Array<{ currency: "COP" | "USD"; paid: boolean }> {
  return statementCurrencies(statement).map((currency) => ({ currency, paid: !!currencyPaidAt(statement, currency) }));
}

/** The statement includes on-balance interest estimated by R8 (D66 "Estimado"). */
export function statementEstimated(statement: MonthStatement): boolean {
  return statement.charges?.some((charge) => charge.estimated) ?? false;
}

export type StatementGroups = {
  /** Real statements already cut: minimum, total debt, payment actions. */
  cut: Array<{ statement: MonthStatement; card: CardIdentity | undefined }>;
  /** Real statements not cut yet: registered and expected. */
  open: Array<{ statement: MonthStatement; card: CardIdentity | undefined }>;
  /** Statements that do not exist yet: no link and no payment action. */
  virtual: Array<{ statement: MonthStatement; card: CardIdentity | undefined }>;
};

/** Statements of a month split by what can be done with them, ordered by card name. */
export function groupMonthStatements(month: PaymentMonthSummary, cards: CardIdentity[], today: IsoDate): StatementGroups {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const rows = month.statements.map((statement) => ({ statement, card: byId.get(statement.cardId) }))
    .sort((a, b) => (a.card?.name ?? "").localeCompare(b.card?.name ?? "", "es") || a.statement.cutoffDate.localeCompare(b.statement.cutoffDate));
  return {
    cut: rows.filter(({ statement }) => statement.origin === "real" && compareIsoDates(statement.cutoffDate, today) < 0),
    open: rows.filter(({ statement }) => statement.origin === "real" && compareIsoDates(statement.cutoffDate, today) >= 0),
    virtual: rows.filter(({ statement }) => statement.origin === "virtual"),
  };
}

/** Projected subscription charges of the month: how many and how much per currency ("3 suscripciones"). */
export function projectedSubscriptions(month: Pick<PaymentMonthSummary, "statements">) {
  const charges = month.statements.flatMap((statement) => statement.charges ?? []).filter((charge) => charge.origin === "projected" && charge.concept === "subscriptions");
  return { count: charges.length };
}

const CONCEPT_ORDER = ["installments", "single_purchases", "subscriptions", "cash_advances", "interest", "handling_fees", "insurance", "adjustments", "refunds"] as const;
export type ChargeConcept = typeof CONCEPT_ORDER[number];
export const conceptLabels: Record<ChargeConcept, string> = {
  installments: "Cuotas", single_purchases: "Compras", subscriptions: "Suscripciones", cash_advances: "Avances y comisiones",
  interest: "Intereses", handling_fees: "Cuota de manejo", insurance: "Seguros", adjustments: "Ajustes", refunds: "Devoluciones",
};

export type ConceptRow = { key: ChargeConcept; label: string; amount: Decimal; estimated: boolean };

/** Concepts with a value in one currency (D28): refunds subtract; payments go apart as "Abonos registrados". */
export function conceptRows(breakdown: ReturnType<typeof monthBreakdown>): ConceptRow[] {
  return CONCEPT_ORDER.flatMap((key) => {
    const amount = breakdown.concepts[key];
    return amount.isZero() ? [] : [{ key, label: conceptLabels[key], amount, estimated: key === "interest" && breakdown.estimatedInterest }];
  });
}

export type CategoryRow = { id: string | null; name: string; amount: Decimal; share: number };

/**
 * Categories of the month in pesos with a value, largest first, with each bar as a share of the largest positive one.
 * "Sin categoría" goes apart, with the number of peso charges it groups.
 */
export function categoryRows(breakdown: ReturnType<typeof monthBreakdown>, categories: Array<{ id: string; name: string }>, statements: MonthStatement[]) {
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const rows = [...breakdown.categories].filter(([id, amount]) => id !== null && !amount.isZero())
    .map(([id, amount]) => ({ id, name: names.get(id!) ?? "Sin categoría", amount }))
    .sort((a, b) => b.amount.comparedTo(a.amount) || a.name.localeCompare(b.name, "es"));
  const max = Decimal.max(0, ...rows.map((row) => row.amount));
  const uncategorized = breakdown.categories.get(null);
  const uncategorizedCount = statements.flatMap((statement) => statement.charges ?? []).filter((charge) => charge.categoryId === null && charge.concept !== "payments" && (charge.currency ?? "COP") === "COP").length;
  return {
    rows: rows.map((row): CategoryRow => ({ ...row, share: max.isZero() || row.amount.lte(0) ? 0 : row.amount.div(max).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber() })),
    uncategorized: uncategorized && !uncategorized.isZero() ? { amount: uncategorized, count: uncategorizedCount } : null,
  };
}

/** Months of a list ordered by date: past and current ones, then the future ones. */
export function orderedMonths(overview: { current: PaymentMonthSummary; future: PaymentMonthSummary[]; history: PaymentMonthSummary[] }): PaymentMonthSummary[] {
  return [...overview.history, overview.current, ...overview.future].sort((a, b) => a.month.localeCompare(b.month));
}

/** Cards with charges in some of these months, active ones first, then by name; archived ones only when they appear. */
export function cardsInMonths(months: PaymentMonthSummary[], cards: CardIdentity[]): CardIdentity[] {
  const present = new Set(months.flatMap((month) => month.cards.map((card) => card.cardId)));
  return cards.filter((card) => present.has(card.id) || !card.archived)
    .sort((a, b) => Number(!!a.archived) - Number(!!b.archived) || a.name.localeCompare(b.name, "es"));
}

/** Pesos and dollars of one card in a month; null when the card has no statement in it. */
export function cardMonthAmount(month: PaymentMonthSummary, cardId: string) {
  const card = month.cards.find((item) => item.cardId === cardId);
  return card ? { cop: card.total, usd: card.totalUsd } : null;
}

/**
 * Month columns of Inicio: the highlighted month (the next payment, or the current one) with the two before it, up to
 * eight in total. Real statements already cut are solid; open and virtual ones carry the pattern.
 */
export function homeMonthColumns(input: { months: PaymentMonthSummary[]; cards: CardIdentity[]; highlighted: string; today: IsoDate; href: (month: string) => string }): MonthColumn[] {
  const months = [...input.months].sort((a, b) => a.month.localeCompare(b.month));
  const index = Math.max(0, months.findIndex((month) => month.month === input.highlighted));
  const start = Math.max(0, Math.min(index - 2, months.length - 8));
  const colors = new Map(input.cards.map((card) => [card.id, card.color]));
  return months.slice(start, start + 8).map((month): MonthColumn => {
    const chip = monthChip(month);
    const due = monthDueDate(month);
    const current = month.month === input.highlighted;
    return {
      key: month.month, href: input.href(month.month), label: formatMonth(month.month, "month-only").replace(/^./, (letter) => letter.toUpperCase()),
      caption: current && due && month.status === "pending" ? `Pagas el ${Number(due.slice(8))}` : chip.label,
      captionTone: month.status === "paid" ? "paid" : "default",
      total: formatCop(month.total), current, settled: month.status === "paid",
      segments: month.cards.map((card) => ({
        key: card.cardId, color: colors.get(card.cardId) ?? "card-6", value: card.total,
        estimated: card.statements.some(({ statement }) => statement.origin === "virtual" || compareIsoDates(statement.cutoffDate, input.today) >= 0),
      })),
    };
  });
}

/** Rows of the compact table under the columns: the highlighted month and up to two after it, then the one before it. */
export function homeMonthRows(months: PaymentMonthSummary[], highlighted: string): PaymentMonthSummary[] {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const index = sorted.findIndex((month) => month.month === highlighted);
  if (index < 0) return sorted.slice(0, 4);
  return [...sorted.slice(index, index + 3), ...sorted.slice(Math.max(0, index - 1), index)];
}

/** Calendar month of a statement cutoff, for "Extracto de noviembre". */
export function cutoffMonthName(cutoffDate: IsoDate): string {
  return formatMonth(cutoffDate.slice(0, 7), "name");
}

/** Month total shown in a statement row: pesos and dollars, registered plus expected (D33). */
export function statementTotals(statement: MonthStatement) {
  return { cop: statementKnownTotal(statement), usd: statementUsdTotal(statement), recordedCop: statement.recordedTotal, projectedCop: statement.projectedTotal, recordedUsd: statement.recordedUsd ?? new Decimal(0), projectedUsd: statement.projectedUsd ?? new Decimal(0) };
}

import Decimal from "decimal.js";
import { addMonths, type IsoDate } from "@/lib/domain/dates";
import type { MerchantHistoryRow } from "@/lib/domain/merchant-suggestions";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatDateWithWeekday, formatMonth } from "@/lib/format";
import type { HistoryRow } from "@/lib/history-types";
import type { SuggestionPatch } from "@/lib/merchant-suggestion-form";
import type { InstallmentState, PlanPosition } from "@/lib/queries/movement-view";
import type { DetailInstallment } from "@/lib/queries/transaction-detail";

export const typeLabels: Record<string, string> = {
  purchase: "Compra", cash_advance: "Avance", advance_fee: "Comisión", payment: "Pago", handling_fee: "Cuota de manejo",
  interest: "Interés", late_interest: "Interés de mora", insurance: "Seguro", refund: "Devolución", adjustment: "Ajuste",
};

/** Types a movement can be registered with; "Compra · Avance" is the visible choice and the rest go to "Más opciones" (D66). */
export const formTypes = ["purchase", "cash_advance", "payment", "refund", "adjustment", "interest", "insurance", "handling_fee"] as const;

export type Totals = Record<Currency, Decimal>;
export const noTotals = (): Totals => ({ COP: new Decimal(0), USD: new Decimal(0) });

/** Payments and refunds are credits: they subtract from a total (R5). */
export function isCredit(type: string): boolean {
  return type === "payment" || type === "refund";
}

/** Signed sums of movements per currency; pesos and dollars never add up (D33). */
export function movementTotals(rows: Array<Pick<HistoryRow, "type" | "amount" | "currency">>): Totals {
  return rows.reduce((totals, row) => {
    const amount = new Decimal(row.amount);
    return { ...totals, [row.currency]: totals[row.currency].plus(isCredit(row.type) ? amount.negated() : amount) };
  }, noTotals());
}

/** Movements grouped by day, newest first, each day with its totals. */
export function dayGroups<T extends Pick<HistoryRow, "date" | "type" | "amount" | "currency">>(rows: T[]): Array<{ date: IsoDate; totals: Totals; rows: T[] }> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(row.date, [...groups.get(row.date) ?? [], row]);
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => ({ date, totals: movementTotals(items), rows: items }));
}

/** "Sáb 21 nov". */
export function dayLabel(date: IsoDate, today: IsoDate): string {
  return formatDateWithWeekday(date, today).replace(/^./, (letter) => letter.toUpperCase());
}

/** "Noviembre 2026". */
export function monthTitle(month: string): string {
  return formatMonth(month, "long");
}

/** The month before or after (`YYYY-MM`). */
export function shiftMonth(month: string, delta: number): string {
  return addMonths(`${month}-01`, delta).slice(0, 7);
}

/**
 * What a movement is, for its row: "Una cuota", "Cuota 3 de 12" once an installment is billed, "3 cuotas" before,
 * "Suscripción", or the type of the other movements.
 */
export function movementKind(row: Pick<HistoryRow, "type" | "installments_count" | "subscription_id">, position?: PlanPosition): string {
  const installments = row.installments_count > 1
    ? position && position.billed > 0 ? `Cuota ${Math.min(position.billed, position.count)} de ${position.count}` : `${position?.count ?? row.installments_count} cuotas`
    : null;
  if (row.subscription_id) return installments ? `Suscripción · ${installments}` : "Suscripción";
  if (row.type === "purchase") return installments ?? "Una cuota";
  if (row.type === "cash_advance") return installments ? `Avance · ${installments}` : "Avance";
  return typeLabels[row.type] ?? "Movimiento";
}

export type InstallmentTableRow = {
  key: string;
  /** "3", or "1–2" for the installments paid before Al Corte, grouped (D31). */
  numbers: string;
  statement: string;
  principal: Decimal; interest: Decimal; total: Decimal; balanceAfter: Decimal | null; totalCop: Decimal;
  state: InstallmentState; dueDate: IsoDate | null;
  /** The installment of the current period. */
  current: boolean;
};

const stateOrder: InstallmentState[] = ["open", "future"];

/**
 * Rows of the installment table (Movimiento): the installments paid before Al Corte in one row, then one row each. Rows
 * after the open installment plus three stay behind "Ver las N restantes".
 */
export function installmentTableRows(items: DetailInstallment[], states: Array<{ number: number; state: InstallmentState; dueDate: IsoDate | null }>, today: IsoDate, extra = 3) {
  const byNumber = new Map(states.map((item) => [item.number, item]));
  const previous = items.filter((item) => item.beforeTracking);
  const rows: InstallmentTableRow[] = [];
  if (previous.length) {
    const sum = (pick: (item: DetailInstallment) => string) => previous.reduce((total, item) => total.plus(pick(item)), new Decimal(0));
    const first = previous[0]!.number;
    const last = previous.at(-1)!.number;
    rows.push({
      key: "previous", numbers: first === last ? String(first) : `${first}–${last}`, statement: "", principal: sum((item) => item.principal), interest: sum((item) => item.interest),
      total: sum((item) => item.total), balanceAfter: new Decimal(previous.at(-1)!.balanceAfter), totalCop: sum((item) => item.totalCop), state: "before_tracking", dueDate: null, current: false,
    });
  }
  for (const item of items.filter((entry) => !entry.beforeTracking)) {
    const state = byNumber.get(item.number);
    rows.push({
      key: String(item.number), numbers: String(item.number), statement: item.cutoffDate ? statementName(item.cutoffDate, today) : "",
      principal: new Decimal(item.principal), interest: new Decimal(item.interest), total: new Decimal(item.total), balanceAfter: new Decimal(item.balanceAfter), totalCop: new Decimal(item.totalCop),
      state: state?.state ?? "future", dueDate: state?.dueDate ?? null, current: state?.state === "open",
    });
  }
  const anchor = rows.findIndex((row) => stateOrder.includes(row.state));
  const limit = anchor === -1 ? rows.length : anchor + 1 + extra;
  return { rows, visible: rows.slice(0, limit), hidden: Math.max(0, rows.length - limit) };
}

/** Name of a statement by its cutoff month: "Noviembre", with the year when it is not the current one. */
export function statementName(cutoffDate: IsoDate, today: IsoDate): string {
  const name = formatMonth(cutoffDate.slice(0, 7), "name").replace(/^./, (letter) => letter.toUpperCase());
  return cutoffDate.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${cutoffDate.slice(0, 4)}`;
}

/** Text of an installment state (Pagada, Por pagar · 2 dic, Vencida, Abierto, Futura). */
export function installmentStateLabel(state: InstallmentState, dueDate: IsoDate | null, today: IsoDate): string {
  switch (state) {
    case "before_tracking": return "Pagada antes de Al Corte";
    case "paid": return "Pagada";
    case "overdue": return "Vencida";
    case "due": return dueDate ? `Por pagar · ${formatDateShort(dueDate, today)}` : "Por pagar";
    case "open": return "Abierto";
    default: return "Futura";
  }
}

/** Month and year a plan ends ("jun 2027"): installment k lands on the statement of the first one plus k − 1 months (R2). */
export function planEnd(firstCutoff: IsoDate | null, installments: number): string | null {
  if (!firstCutoff || installments < 1) return null;
  return formatMonth(addMonths(`${firstCutoff.slice(0, 7)}-01`, installments - 1).slice(0, 7));
}

/** What a merchant suggestion filled, for its line ("Como el 9 nov" · "Categoría y 2 cuotas"). */
export function suggestionParts(suggestion: Pick<MerchantHistoryRow, "date">, patch: SuggestionPatch, today: IsoDate, otherCardName?: string): { tag: string; fields: string } {
  const fields = [
    "categoryId" in patch ? "categoría" : null,
    "installmentsCount" in patch ? `${patch.installmentsCount} ${patch.installmentsCount === "1" ? "cuota" : "cuotas"}` : null,
    "currency" in patch ? (patch.currency === "USD" ? "dólares" : "pesos") : null,
    "interestFree" in patch ? (patch.interestFree ? "sin intereses" : "con intereses") : null,
    "isInternational" in patch && !("currency" in patch) ? (patch.isInternational ? "internacional" : "nacional") : null,
  ].filter((item): item is string => item !== null);
  const text = fields.length > 1 ? `${fields.slice(0, -1).join(", ")} y ${fields.at(-1)}` : fields[0] ?? "";
  return { tag: `Como el ${formatDateShort(suggestion.date, today)}${otherCardName ? ` en ${otherCardName}` : ""}`, fields: text.replace(/^./, (letter) => letter.toUpperCase()) };
}

export const effectLabels: Record<string, string> = { reduce_term: "reduce el plazo", reduce_installment: "reduce la cuota" };

/** What deleting takes with it: installments, the advance fee and the prepayments a payment made (R9). */
export function deleteWarning(input: { installments: number; childrenCount: number; prepayments: number }): string {
  const details = [
    input.installments ? `${input.installments} ${input.installments === 1 ? "cuota" : "cuotas"}` : "",
    input.childrenCount ? `${input.childrenCount} ${input.childrenCount === 1 ? "movimiento asociado" : "movimientos asociados"}` : "",
  ].filter(Boolean);
  const undo = input.prepayments ? ` Se deshacen ${input.prepayments === 1 ? "su abono" : `sus ${input.prepayments} abonos`} a capital y vuelven las cuotas que tenían esas compras.` : "";
  return `Se borra el movimiento${details.length ? ` con ${details.join(" y ")}` : ""}.${undo}`;
}

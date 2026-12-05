import "server-only";

import type Decimal from "decimal.js";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatMoney, formatMonth, formatRate } from "@/lib/format";
import { historyTypeLabels } from "@/lib/history-types";
import type { AssistantAccount } from "./account";

/** Money always as decimal text with its display (`$1.284.500`, `US$ 15,99`); never a JSON number. */
export type Money = { amount: string; display: string };
export type ByCurrency<T> = Partial<Record<Currency, T>>;

export function money(value: Decimal, currency: Currency): Money {
  return { amount: value.toFixed(2), display: formatMoney(value, currency) };
}

export function dateField(date: IsoDate, today: IsoDate) {
  return { date, display: formatDateShort(date, today) };
}

export function monthField(month: string) {
  return { month, display: formatMonth(month, "long") };
}

export function rateField(rateEa: Decimal) {
  return { rateEa: rateEa.toString(), display: formatRate(rateEa) };
}

/** Pesos and dollars side by side, never summed (D33); a currency without amounts is left out unless `keep` asks for it. */
export function byCurrency(values: Record<Currency, Decimal>, keep: Currency[] = ["COP"]): ByCurrency<Money> {
  const result: ByCurrency<Money> = {};
  for (const currency of ["COP", "USD"] as const) if (keep.includes(currency) || !values[currency].isZero()) result[currency] = money(values[currency], currency);
  return result;
}

export const typeLabels: Record<string, string> = historyTypeLabels;

/** Same names as the month and statement screens. */
export const conceptLabels: Record<string, string> = {
  installments: "Cuotas", single_purchases: "Compras", subscriptions: "Suscripciones", cash_advances: "Avances y comisiones",
  interest: "Intereses", handling_fees: "Cuota de manejo", insurance: "Seguros", adjustments: "Ajustes", refunds: "Devoluciones",
};

export const statusLabels: Record<string, string> = {
  overdue: "Vencido", pending: "Por pagar", open: "Abierto", estimated: "Estimado", paid: "Pagado",
  in_progress: "En curso", finished: "Terminada", active: "Activa", paused: "Pausada", cancelled: "Cancelada", archived: "Archivada",
};

/** Cards by name and last 4 digits, as the screens show them. */
export function cardLabel(account: AssistantAccount, cardId: string) {
  const card = account.cards.find((item) => item.id === cardId);
  return { id: cardId, name: card ? `${card.name} ···· ${card.last4}` : "Tarjeta" };
}

export function categoryLabel(account: AssistantAccount, categoryId: string | null) {
  if (categoryId === null) return { id: "none", name: "Sin categoría" };
  return { id: categoryId, name: account.categories.find((item) => item.id === categoryId)?.name ?? "Sin categoría" };
}

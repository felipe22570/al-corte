import { addDays, type IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatRate, formatUsd } from "@/lib/format";
import type { CardRecord } from "@/lib/settings-types";

/** "US$ 0,22 de 5,00": AI spending this month against the budget (D42). */
export function aiUsageText(spent: string, budget: string): { spent: string; budget: string } {
  return { spent: formatUsd(spent), budget: formatUsd(budget).replace("US$ ", "") };
}

/** The TRM with its cents, as the official rate is published: "$3.461,92". */
export function trmText(value: string): string {
  return formatUsd(value).replace("US$ ", "$");
}

/** A day relative to today, in lowercase inside a sentence: "hoy", "ayer" or "20 nov". */
export function relativeDay(date: IsoDate, today: IsoDate): string {
  return date === today ? "hoy" : date === addDays(today, -1) ? "ayer" : formatDateShort(date, today);
}

/** "Última alerta hoy, 12:27", or that none has arrived yet. */
export function lastAlertText(lastAlert: { date: IsoDate; time: string } | null, today: IsoDate): string {
  return lastAlert ? `Última alerta ${relativeDay(lastAlert.date, today)}, ${lastAlert.time}` : "Sin alertas todavía";
}

/** "Hoy, 22 nov" for the date of the TRM in force. */
export function rateDateText(date: IsoDate, today: IsoDate): string {
  const day = relativeDay(date, today);
  return date === today || date === addDays(today, -1) ? `${day[0]!.toUpperCase()}${day.slice(1)}, ${formatDateShort(date, today)}` : formatDateShort(date, today);
}

/** Terms of a card in its Ajustes row: "Corte 15 · Pago 2 · 28,33% E.A. · Intereses sobre saldo". */
export function cardTermsLine(card: Pick<CardRecord, "cutoffDay" | "paymentDay" | "purchaseRateEa" | "interestMode">): string {
  return `Corte ${card.cutoffDay} · Pago ${card.paymentDay} · ${formatRate(card.purchaseRateEa)} · ${card.interestMode === "on_balance" ? "Intereses sobre saldo" : "Intereses en cada cuota"}`;
}

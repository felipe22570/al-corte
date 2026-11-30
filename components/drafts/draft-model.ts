import Decimal from "decimal.js";
import { addDays, isValidIsoDate, type IsoDate } from "@/lib/domain/dates";
import { statementCutoffFor } from "@/lib/domain/statements";
import { formatDateShort, formatMoney } from "@/lib/format";
import { historyTypeLabels } from "@/lib/history-types";
import type { CapturedHistory } from "@/lib/draft-form";
import type { InboxDraft } from "@/lib/queries/drafts";
import type { TransactionInput } from "@/lib/validation/transaction";
import type { ChipVariant } from "../chip";

/** "Hoy, 12:27", "Ayer, 11:33" or "20 nov, 18:40"; the time only when the alert had one. */
export function draftMoment(date: IsoDate | null, time: string | null, today: IsoDate): string | null {
  if (!date) return time;
  const day = date === today ? "Hoy" : date === addDays(today, -1) ? "Ayer" : formatDateShort(date, today);
  return time ? `${day}, ${time}` : day;
}

export type DraftTag = { label: string; variant: ChipVariant };

/**
 * Tags of a draft, most important first: its type when it is not a purchase, a price change of its subscription, a possible duplicate, an unknown card, read
 * by AI, to review, and the merchant history that filled it ("Como el 10 nov").
 */
export function draftTags(draft: InboxDraft, history: CapturedHistory | null, today: IsoDate): DraftTag[] {
  const change = draft.subscription?.change;
  const difference = change ? new Decimal(change.charged).minus(change.expected) : null;
  const tags: Array<DraftTag | null> = [
    // "Confirmar" saves the type the alert says: anything other than a purchase is named, as in v1.
    draft.type && draft.type !== "purchase" ? { label: historyTypeLabels[draft.type] ?? "Movimiento", variant: "neutral" as const } : null,
    difference && !difference.isZero() ? { label: `${difference.gt(0) ? "Subió" : "Bajó"} ${formatMoney(difference.abs(), change!.currency)}`, variant: "warning" as const } : null,
    draft.candidates.length ? { label: "Ya lo registraste", variant: "neutral" as const } : null,
    draft.status === "unknown_card" ? { label: "Tarjeta no registrada", variant: "warning" as const } : null,
    draft.readByAi ? { label: "Leído con IA", variant: "estimated" as const } : null,
    draft.status === "needs_review" ? { label: "Revisar", variant: "warning" as const } : null,
    history ? { label: `Como el ${formatDateShort(history.suggestion.date, today)}`, variant: "neutral" as const } : null,
  ];
  return tags.filter((tag): tag is DraftTag => tag !== null);
}

/** Name shown for a draft: the AI's clean name, the merchant as it came, or a neutral label. */
export function draftName(draft: InboxDraft): string {
  return draft.suggestions?.merchantName ?? draft.merchantRaw ?? "Movimiento sin leer";
}

export type DraftEdits = { merchant: string; installmentsCount: number; categoryId: string; cardId: string };

/** The values "Confirmar" saves: the form's starting values with the name, installments, category and card on screen. */
export function confirmValues(values: TransactionInput, edits: DraftEdits): TransactionInput {
  const installments = values.type === "purchase" || values.type === "cash_advance" ? String(edits.installmentsCount) : "1";
  return { ...values, merchant: edits.merchant, installmentsCount: installments, categoryId: edits.categoryId, cardId: edits.cardId };
}

/** Whether one tap can confirm: the alert gave the amount and the date, and a card is chosen; otherwise "Editar todo". */
export function canConfirm(values: TransactionInput, cardId: string): boolean {
  return !!values.amount && !!cardId && isValidIsoDate(values.date ?? "");
}

/** The statement the movement would go to with the card on screen (R1); null without a card or a date. */
export function draftCutoff(cutoffDay: number | undefined, date: string | undefined): IsoDate | null {
  return cutoffDay && date && isValidIsoDate(date) ? statementCutoffFor(cutoffDay, date) : null;
}

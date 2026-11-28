import type { CardColor } from "@/lib/card-colors";
import type { IsoDate } from "@/lib/domain/dates";
import type { InterestMode } from "@/lib/domain/interest";
import type { Currency } from "@/lib/domain/money";
import { statementPeriod } from "@/lib/domain/statements";
import type { ServerClient } from "@/lib/supabase/require-user";
import { loadInterestEstimates, type InterestEstimate } from "./interest-estimates";
import { loadCloseContext, type CloseContext } from "./statement-close";
import { loadStatementBalances, summarizeStatementBalances, type CurrencySummary, type StatementBalancesData } from "./statement-balances";

type RawCard = { id: string; name: string; last4: string; color: CardColor; cutoff_day: number; payment_day: number; interest_mode: InterestMode };
type RawStatement = { id: string; period_start: IsoDate; cutoff_date: IsoDate; due_date: IsoDate };

/** Currencies a statement shows: those with charges, or pesos while there are none (D33), as the statement page does. */
export function visibleSummaries(summaries: CurrencySummary[]): CurrencySummary[] {
  return summaries.filter((summary) => summary.hasCharges || (summary.currency === "COP" && !summaries.some((item) => item.hasCharges)));
}

export type StatementFormBase = NonNullable<Awaited<ReturnType<typeof loadStatementFormBase>>>;

/**
 * What the payment and reconciliation pages of a statement share (plan 50): the card, the saved statement, whether it is
 * cut, its dates and the currencies it shows with their reconciliation marks. Null when the card does not exist or the
 * cutoff is neither a saved statement nor the open period (R1).
 */
export async function loadStatementFormBase(supabase: ServerClient, userId: string, cardId: string, cutoff: IsoDate, today: IsoDate) {
  const [cardResult, statementResult] = await Promise.all([
    supabase.from("cards").select("id,name,last4,color,cutoff_day,payment_day,interest_mode").eq("id", cardId).eq("user_id", userId).maybeSingle(),
    supabase.from("statements").select("id,period_start,cutoff_date,due_date").eq("card_id", cardId).eq("user_id", userId).eq("cutoff_date", cutoff).maybeSingle(),
  ]);
  if (cardResult.error || statementResult.error) throw new Error("No pudimos consultar el extracto.");
  const card = cardResult.data as unknown as RawCard | null;
  if (!card) return null;
  const current = statementPeriod({ cutoffDay: card.cutoff_day, paymentDay: card.payment_day }, today);
  const statement = statementResult.data as unknown as RawStatement | null;
  if (!statement && cutoff !== current.cutoffDate) return null;
  let balances: StatementBalancesData | undefined;
  let estimate: InterestEstimate | undefined;
  if (statement) {
    const [byStatement, estimates] = await Promise.all([
      loadStatementBalances(supabase, userId, [statement.id]),
      card.interest_mode === "on_balance" ? loadInterestEstimates(supabase, userId, [statement]) : Promise.resolve(new Map<string, InterestEstimate>()),
    ]);
    balances = byStatement.get(statement.id);
    estimate = estimates.get(statement.id);
  }
  const { summaries } = summarizeStatementBalances(balances, estimate);
  const reconciledByCurrency: Record<Currency, string | null> = { COP: balances?.marks.COP?.reconciled_at ?? null, USD: balances?.marks.USD?.reconciled_at ?? null };
  return {
    card: { id: card.id, name: card.name, last4: card.last4, color: card.color },
    statement: statement ? { id: statement.id } : null,
    cutoff,
    closed: cutoff < today,
    period: { periodStart: statement?.period_start ?? current.periodStart, dueDate: statement?.due_date ?? current.dueDate },
    visible: visibleSummaries(summaries),
    reconciledByCurrency,
  };
}

/** Registrar pago (plan 50): the shared base; amounts come from the payment preview (F14). */
export const loadPaymentPage = loadStatementFormBase;

export type ReconcilePage = NonNullable<Awaited<ReturnType<typeof loadReconcilePage>>>;

/** Conciliar (plan 50): the shared base plus the monthly close of each visible currency once the statement is cut (F15, D39). */
export async function loadReconcilePage(supabase: ServerClient, userId: string, cardId: string, cutoff: IsoDate, today: IsoDate) {
  const base = await loadStatementFormBase(supabase, userId, cardId, cutoff, today);
  if (!base) return null;
  const { statement } = base;
  const closes: CloseContext[] = statement && base.closed
    ? (await Promise.all(base.visible.map((summary) => loadCloseContext(supabase, userId, statement.id, summary.currency)))).flatMap((item) => item ? [item] : [])
    : [];
  return { ...base, closes };
}

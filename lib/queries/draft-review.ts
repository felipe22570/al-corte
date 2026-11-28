import type { CardColor } from "@/lib/card-colors";
import type { IsoDate } from "@/lib/domain/dates";
import { capturedWithHistory, type CapturedHistory } from "@/lib/draft-form";
import type { MerchantHistoryRow } from "@/lib/domain/merchant-suggestions";
import type { ServerClient } from "@/lib/supabase/require-user";
import type { TransactionCardOption, TransactionCategoryOption } from "@/lib/transaction-options";
import type { SuggestionField } from "@/lib/merchant-suggestion-form";
import type { TransactionInput } from "@/lib/validation/transaction";
import { loadOpenDrafts, type InboxDraft } from "./drafts";
import { loadMerchantHistory } from "./merchant-history";
import { capturedDraftStart, loadLatestFxRate, transactionCardOption } from "./transaction-form";

type RawCard = Parameters<typeof transactionCardOption>[0];
type CardLabel = { id: string; name: string; last4: string; color: CardColor };

/** A draft of the inbox with the values its form would start with: alert, AI suggestions and merchant history (D53, R10). */
export type ReviewDraft = { draft: InboxDraft; values: TransactionInput; touched: SuggestionField[]; history: CapturedHistory | null };

/** Values of each draft as "Editar todo" would prefill them; "Confirmar" saves these with the visible edits. */
export function reviewDrafts(drafts: InboxDraft[], context: { cards: TransactionCardOption[]; categories: TransactionCategoryOption[]; today: IsoDate; latestRate: string | null; history: readonly MerchantHistoryRow[] }): ReviewDraft[] {
  const ids = { cardIds: context.cards.map((card) => card.id), categoryIds: context.categories.map((category) => category.id), latestRate: context.latestRate };
  return drafts.map((draft) => {
    const start = capturedDraftStart(draft, context.cards, context.categories, context.today, context.latestRate);
    const { values, touched, history } = capturedWithHistory(start, context.history, ids);
    return { draft, values, touched, history };
  });
}

export type DraftReview = Awaited<ReturnType<typeof loadDraftReview>>;

/**
 * Por confirmar of the new interface (plan 52, F18): open drafts with their starting values, active cards (to assign an
 * unknown one and place the statement by R1), labels of every card, active categories and whether capture is on.
 */
export async function loadDraftReview(supabase: ServerClient, userId: string, today: IsoDate) {
  const [drafts, cardsResult, labelsResult, categoriesResult, captureResult, latestRate, history] = await Promise.all([
    loadOpenDrafts(supabase, userId),
    supabase.from("cards").select("id,name,last4,color,cutoff_day,payment_day,purchase_rate_ea::text,advance_rate_ea::text,advance_fee::text,amortization_method,interest_mode,usd_default_installments").eq("user_id", userId).is("archived_at", null).order("name"),
    supabase.from("cards").select("id,name,last4,color").eq("user_id", userId),
    supabase.from("categories").select("id,name,icon").eq("user_id", userId).is("archived_at", null).order("name"),
    supabase.from("capture_settings").select("enabled").eq("user_id", userId).maybeSingle(),
    loadLatestFxRate(supabase, userId),
    loadMerchantHistory(supabase, userId, today),
  ]);
  if (cardsResult.error || labelsResult.error || categoriesResult.error || captureResult.error) throw new Error("No pudimos cargar los movimientos por confirmar.");
  const cards = ((cardsResult.data ?? []) as RawCard[]).map(transactionCardOption);
  const categories = (categoriesResult.data ?? []) as TransactionCategoryOption[];
  return {
    drafts: reviewDrafts(drafts, { cards, categories, today, latestRate, history }),
    cards, categories,
    cardLabels: new Map(((labelsResult.data ?? []) as CardLabel[]).map((card) => [card.id, card])),
    captureEnabled: !!(captureResult.data as { enabled: boolean } | null)?.enabled,
  };
}

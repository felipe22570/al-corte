import { formatInTimeZone } from "date-fns-tz";
import Decimal from "decimal.js";
import { startOfBogotaMonth } from "@/lib/ai/budget";
import { DEFAULT_MONTHLY_BUDGET_USD, readAiConfig } from "@/lib/ai/config";
import { TIME_ZONE, type IsoDate } from "@/lib/domain/dates";
import { fetchAllPages } from "@/lib/paginate";
import type { CardColor } from "@/lib/card-colors";
import type { CardRecord } from "@/lib/settings-types";
import type { ServerClient } from "@/lib/supabase/require-user";
import { loadLastAlertAt } from "./drafts";
import { loadSettings, settingsCards } from "./settings";

/** A moment in Bogotá as the interface shows it: its business day and the time ("12:27"). */
export function bogotaMoment(timestamp: string): { date: IsoDate; time: string } {
  return { date: formatInTimeZone(timestamp, TIME_ZONE, "yyyy-MM-dd"), time: formatInTimeZone(timestamp, TIME_ZONE, "HH:mm") };
}

/** Movements per category, for the category tags of Ajustes. */
export function countByCategory(rows: Array<{ category_id: string | null }>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) if (row.category_id) counts[row.category_id] = (counts[row.category_id] ?? 0) + 1;
  return counts;
}

/** The monthly AI budget of the server (D42); a misconfigured value shows the default instead of breaking Ajustes. */
export function aiBudget(env: Record<string, string | undefined> = process.env): string {
  try { return readAiConfig(env).monthlyBudgetUsd.toFixed(); } catch { return DEFAULT_MONTHLY_BUDGET_USD; }
}

export type SettingsPage = Awaited<ReturnType<typeof loadSettingsPage>>;

/**
 * Ajustes (plan 53): the shared settings plus four new reads of data that already exists: movements
 * per category, the latest captured alert, AI spending of the capture this month in Bogotá against its budget (D69: the assistant has its own) and the TRM in force.
 */
export async function loadSettingsPage(supabase: ServerClient, userId: string, today: IsoDate, now: Date = new Date()) {
  const [settings, categoryRows, lastAlertAt, usageRows, rateResult] = await Promise.all([
    loadSettings(supabase, userId),
    fetchAllPages((from, to) => supabase.from("transactions").select("category_id").eq("user_id", userId).not("category_id", "is", null).order("id").range(from, to)),
    loadLastAlertAt(supabase, userId),
    fetchAllPages((from, to) => supabase.from("ai_usage").select("cost_usd::text").eq("user_id", userId).eq("scope", "capture").gte("created_at", startOfBogotaMonth(now).toISOString()).order("id").range(from, to)),
    supabase.from("fx_rates").select("date,usd_cop::text").lte("date", today).order("date", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (rateResult.error) throw new Error("No fue posible cargar los ajustes.");
  const rate = rateResult.data as { date: IsoDate; usd_cop: string } | null;
  const spent = (usageRows as Array<{ cost_usd: string }>).reduce((sum, row) => sum.plus(row.cost_usd), new Decimal(0));
  return {
    ...settings,
    categoryCounts: countByCategory(categoryRows as Array<{ category_id: string | null }>),
    lastAlert: lastAlertAt ? bogotaMoment(lastAlertAt) : null,
    aiUsage: { spent: spent.toFixed(), budget: aiBudget() },
    latestRate: rate ? { date: rate.date, usdCop: rate.usd_cop } : null,
  };
}

const cardFields = "id,name,bank,network,last4,color,archived_at,credit_limit::text,advance_fee::text,handling_fee::text,cutoff_day,payment_day,purchase_rate_ea::text,advance_rate_ea::text,amortization_method,interest_mode,usd_default_installments,payment_allocation_rule";

export type CardFormData = { card: CardRecord | null; usedColors: CardColor[] };

/**
 * The card form page (plan 53): an active card with whether it has purchases in several installments (D32 locks its
 * interest mode), or none for a new one, and the colors of the active cards so a new one starts with a free color.
 * Returns null when the card does not exist or is archived: archived cards are not edited.
 */
export async function loadCardForm(supabase: ServerClient, userId: string, id: string | null): Promise<CardFormData | null> {
  const [cardResult, installmentResult] = await Promise.all([
    supabase.from("cards").select(cardFields).eq("user_id", userId).order("name"),
    id ? supabase.from("transactions").select("id").eq("user_id", userId).eq("card_id", id).gt("installments_count", 1).limit(1) : Promise.resolve({ data: [], error: null }),
  ]);
  if (cardResult.error || installmentResult.error) throw new Error("No fue posible cargar la tarjeta.");
  const cards = settingsCards((cardResult.data ?? []) as never, new Set(id && (installmentResult.data ?? []).length ? [id] : []));
  const active = cards.filter((card) => !card.archivedAt);
  const usedColors = active.map((card) => card.color);
  if (!id) return { card: null, usedColors };
  const card = active.find((item) => item.id === id);
  return card ? { card, usedColors } : null;
}

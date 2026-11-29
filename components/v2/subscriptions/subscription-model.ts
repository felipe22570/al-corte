import Decimal from "decimal.js";
import { addDays, compareIsoDates, type IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { isTrialEndingSoon, nextChargeDate, subscriptionTotals } from "@/lib/domain/subscriptions";
import { formatDateShort } from "@/lib/format";
import type { SubscriptionChargeRow, SubscriptionListCard } from "@/lib/queries/subscription-list";
import type { SubscriptionRecord } from "@/lib/subscription-types";
import type { ChipVariant } from "../chip";

export type CurrencyAmounts = Record<Currency, Decimal>;

/**
 * F4 in the new interface: monthly and yearly cost of the active subscriptions, pesos and dollars apart (D33). Without
 * converting dollars the total needs no TRM.
 */
export function costByCurrency(subscriptions: SubscriptionRecord[]): { monthly: CurrencyAmounts; yearly: CurrencyAmounts } {
  const totals = (currency: Currency) => subscriptionTotals(subscriptions.filter((item) => item.currency === currency)
    .map((item) => ({ amountCop: new Decimal(item.amount), frequency: item.frequency, status: item.status })));
  const cop = totals("COP");
  const usd = totals("USD");
  return { monthly: { COP: cop.monthly, USD: usd.monthly }, yearly: { COP: cop.yearly, USD: usd.yearly } };
}

/** Next charge of an active subscription; a charge already registered today moves it to the next one (as in v1). */
export function nextCharge(subscription: SubscriptionRecord, charges: SubscriptionChargeRow[], today: IsoDate): IsoDate | null {
  const chargedToday = charges.some((charge) => charge.subscription_id === subscription.id && charge.date === today);
  return nextChargeDate(subscription, chargedToday ? addDays(today, 1) : today);
}

/** Tags of a row: a yearly charge, a trial that has not ended (amber within 7 days), its installments (D35) and a pause. */
export function subscriptionTags(subscription: SubscriptionRecord, today: IsoDate): Array<{ label: string; variant: ChipVariant }> {
  const tags: Array<{ label: string; variant: ChipVariant }> = [];
  // Monthly is the default; a yearly amount must not read as a monthly one.
  if (subscription.frequency === "yearly") tags.push({ label: "Anual", variant: "neutral" });
  if (subscription.status === "active" && subscription.trialEndsAt && compareIsoDates(subscription.trialEndsAt, today) >= 0) {
    tags.push({ label: `Prueba hasta el ${formatDateShort(subscription.trialEndsAt, today)}`, variant: isTrialEndingSoon(subscription.trialEndsAt, today) ? "warning" : "estimated" });
  }
  if (subscription.installmentsCount > 1) tags.push({ label: `${subscription.installmentsCount} cuotas`, variant: "neutral" });
  if (subscription.status === "paused") tags.push({ label: "Pausada", variant: "neutral" });
  return tags;
}

/** An active subscription still in its trial: nothing is charged yet, so its value is shown dimmed. */
export function inTrial(subscription: SubscriptionRecord, today: IsoDate): boolean {
  return subscription.status === "active" && !!subscription.trialEndsAt && compareIsoDates(subscription.trialEndsAt, today) > 0;
}

export type SubscriptionRow = { subscription: SubscriptionRecord; next: IsoDate | null };
export type SubscriptionGroup = { card: SubscriptionListCard | null; rows: SubscriptionRow[]; monthly: CurrencyAmounts };

/** Active and paused subscriptions by card, in the order of the cards; each group with its monthly cost by currency. */
export function subscriptionGroups(subscriptions: SubscriptionRecord[], cards: SubscriptionListCard[], charges: SubscriptionChargeRow[], today: IsoDate): SubscriptionGroup[] {
  const current = subscriptions.filter((item) => item.status !== "cancelled");
  const order = [...cards.map((card) => card.id), ...current.map((item) => item.cardId).filter((id) => !cards.some((card) => card.id === id))];
  return [...new Set(order)].flatMap((cardId) => {
    const items = current.filter((item) => item.cardId === cardId);
    if (!items.length) return [];
    return [{ card: cards.find((card) => card.id === cardId) ?? null, rows: items.map((subscription) => ({ subscription, next: nextCharge(subscription, charges, today) })), monthly: costByCurrency(items).monthly }];
  });
}

/** The soonest charge among all groups ("Próximo cobro · Spotify · 6 dic"). */
export function upcomingCharge(groups: SubscriptionGroup[]): SubscriptionRow | null {
  return groups.flatMap((group) => group.rows).filter((row) => row.next)
    .sort((first, second) => compareIsoDates(first.next!, second.next!) || first.subscription.name.localeCompare(second.subscription.name, "es"))[0] ?? null;
}

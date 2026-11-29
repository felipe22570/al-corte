import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SubscriptionList, SubscriptionListCard } from "@/lib/queries/subscription-list";
import type { SubscriptionRecord } from "@/lib/subscription-types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/v2/suscripciones" }));

import { subscriptionDefaults } from "../subscription-dialog";
import { SubscriptionListView } from "../subscription-list-view";
import { costByCurrency, inTrial, nextCharge, subscriptionGroups, subscriptionTags, upcomingCharge } from "../subscription-model";

const today = "2026-11-22";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const visa: SubscriptionListCard = { id: "visa", name: "Visa", last4: "4521", color: "card-1", archived_at: null, usdDefaultInstallments: 36 };
const master: SubscriptionListCard = { id: "master", name: "Mastercard", last4: "7788", color: "card-2", archived_at: null, usdDefaultInstallments: 1 };
const sub = (id: string, extra: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  id, name: id, cardId: "visa", categoryId: null, amount: "30500", currency: "COP", frequency: "monthly", billingDay: 6, startDate: "2026-01-06", trialEndsAt: null, status: "active", installmentsCount: 1, ...extra,
});
const subscriptions = [
  sub("Spotify"), sub("Netflix", { amount: "44900", billingDay: 7 }), sub("Crunchyroll", { amount: "19900", billingDay: 13, trialEndsAt: "2026-12-13" }),
  sub("Anual", { amount: "120000", frequency: "yearly", billingDay: 31, startDate: "2026-03-31" }), sub("Gimnasio", { status: "paused" }),
  sub("Proton", { cardId: "master", amount: "12.99", currency: "USD", billingDay: 16, installmentsCount: 36 }), sub("Revista", { status: "cancelled", cardId: "master" }),
];

describe("subscription model", () => {
  it("adds the monthly and yearly cost of active subscriptions in pesos and dollars apart (D33)", () => {
    const cost = costByCurrency(subscriptions);
    // 30.500 + 44.900 + 19.900 + 120.000 / 12; paused and cancelled ones do not count.
    expect(cost.monthly.COP.toFixed(0)).toBe("105300");
    expect(cost.monthly.USD.toFixed(2)).toBe("12.99");
    expect([cost.yearly.COP.toFixed(0), cost.yearly.USD.toFixed(2)]).toEqual(["1263600", "155.88"]);
  });

  it("finds the next charge, after today's when it was already registered", () => {
    expect(nextCharge(sub("Spotify", { billingDay: 22 }), [], today)).toBe("2026-11-22");
    expect(nextCharge(sub("Spotify", { billingDay: 22 }), [{ id: "t", subscription_id: "Spotify", date: today, amount: "1", currency: "COP" }], today)).toBe("2026-12-22");
    expect(nextCharge(sub("Gimnasio", { status: "paused" }), [], today)).toBeNull();
  });

  it("tags trials, installments and pauses", () => {
    expect(subscriptionTags(sub("a", { trialEndsAt: "2026-12-13" }), today)).toEqual([{ label: "Prueba hasta el 13 dic", variant: "estimated" }]);
    expect(subscriptionTags(sub("a", { trialEndsAt: "2026-11-25" }), today)).toEqual([{ label: "Prueba hasta el 25 nov", variant: "warning" }]);
    expect(subscriptionTags(sub("a", { trialEndsAt: "2026-11-01" }), today)).toEqual([]);
    expect(subscriptionTags(sub("a", { installmentsCount: 36, status: "paused", trialEndsAt: "2026-12-13" }), today)).toEqual([{ label: "36 cuotas", variant: "neutral" }, { label: "Pausada", variant: "neutral" }]);
    expect(subscriptionTags(sub("a", { frequency: "yearly" }), today)).toEqual([{ label: "Anual", variant: "neutral" }]);
    expect([inTrial(sub("a", { trialEndsAt: "2026-12-13" }), today), inTrial(sub("a", { trialEndsAt: today }), today), inTrial(sub("a"), today)]).toEqual([true, false, false]);
  });

  it("groups by card in card order with each card's monthly cost and the soonest charge", () => {
    const groups = subscriptionGroups(subscriptions, [master, visa], [], today);
    expect(groups.map((group) => [group.card?.id, group.rows.map((row) => row.subscription.id)])).toEqual([
      ["master", ["Proton"]], ["visa", ["Spotify", "Netflix", "Crunchyroll", "Anual", "Gimnasio"]],
    ]);
    expect(groups[1]!.monthly.COP.toFixed(0)).toBe("105300");
    expect(upcomingCharge(groups)?.subscription.id).toBe("Spotify");
    // A card that is not in the list still keeps its subscriptions.
    expect(subscriptionGroups([sub("x", { cardId: "gone" })], [visa], [], today)).toMatchObject([{ card: null, rows: [{ subscription: { id: "x" } }] }]);
    expect(upcomingCharge([])).toBeNull();
  });

  it("starts a new subscription active on the first card today, and an edit with its values", () => {
    expect(subscriptionDefaults([visa], today)).toMatchObject({ name: "", cardId: "visa", amount: "", currency: "COP", frequency: "monthly", startDate: today, installmentsCount: "1" });
    expect(subscriptionDefaults([visa], today, sub("Proton", { amount: "1234.5", currency: "USD", installmentsCount: 36 }))).toMatchObject({ amount: "1.234,5", currency: "USD", installmentsCount: "36" });
  });
});

const list = (extra: Partial<SubscriptionList> = {}): SubscriptionList => ({
  subscriptions, cards: [master, visa], activeCards: [master, visa], categories: [{ id: "c", name: "Suscripciones" }], rate: "4000",
  cost: { missingRate: false } as never, charges: [{ id: "t1", subscription_id: "Spotify", date: "2026-11-06", amount: "30500", currency: "COP" }], installments: { Proton: "0.36" }, ...extra,
});

describe("Suscripciones", () => {
  it("shows the cost by currency, the next charge, a panel per card and the cancelled ones folded", () => {
    const content = text(renderToStaticMarkup(<SubscriptionListView list={list()} today={today} />));
    expect(content).toContain("Al mes");
    expect(content).toContain("$105.300");
    expect(content).toContain("US$ 12,99");
    expect(content).toContain("Spotify · 6 dic");
    expect(content).toContain("Visa ···· 4521");
    expect(content).toContain("$105.300 al mes");
    expect(content).toContain("US$ 12,99 al mes");
    expect(content).toContain("Prueba hasta el 13 dic");
    expect(content).toContain("36 cuotas");
    expect(content).toContain("US$ 0,36 por cuota");
    expect(content).toContain("Pausada");
    expect(content).toContain("1 cancelada");
    expect(content).toContain("Agregar");
    expect(content).not.toContain("Subió");
  });

  it("offers Agregar in the empty state only, not twice", () => {
    const content = text(renderToStaticMarkup(<SubscriptionListView list={list({ subscriptions: [], charges: [] })} today={today} />));
    expect(content).toContain("Sin suscripciones");
    expect(content.match(/Agregar/g)).toHaveLength(1);
  });

  it("asks for an active card and shows the empty state", () => {
    const content = text(renderToStaticMarkup(<SubscriptionListView list={list({ subscriptions: [], activeCards: [], charges: [] })} today={today} />));
    expect(content).toContain("Sin tarjetas activas");
    expect(content).toContain("Ir a Ajustes");
    expect(content).toContain("Sin suscripciones");
    // Without an active card there is nothing to add yet.
    expect(content).not.toContain("Agregar");
  });
});

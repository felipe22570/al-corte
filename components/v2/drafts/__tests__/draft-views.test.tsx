import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { draftFormStart } from "@/lib/draft-form";
import type { MerchantHistoryRow } from "@/lib/domain/merchant-suggestions";
import type { InboxDraft } from "@/lib/queries/drafts";
import { reviewDrafts, type ReviewDraft } from "@/lib/queries/draft-review";
import { capturedDraftStart } from "@/lib/queries/transaction-form";
import { parseDraftSuggestions } from "@/lib/validation/transaction-draft";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/v2/por-confirmar" }));

import { ExpenseForm } from "../../movements/expense-form";
import { DraftCard } from "../draft-card";
import { canConfirm, confirmValues, draftCutoff, draftMoment, draftName, draftTags } from "../draft-model";

const today = "2026-11-28";
const visa = "11111111-0000-4000-8000-000000000001";
const master = "11111111-0000-4000-8000-000000000002";
const subscriptions = "91388d94-f517-456b-9579-cf374094175b";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const cardOption = (id: string, name: string, last4: string, cutoffDay: number) => ({ id, name, last4, color: "card-1" as const, cutoffDay, paymentDay: 2, purchaseRateEa: "0.285", advanceRateEa: "0.3", advanceFee: "6840", amortizationMethod: "fixed_principal" as const, interestMode: "on_balance" as const, usdDefaultInstallments: 36 });
const cards = [cardOption(visa, "Visa", "4521", 15), cardOption(master, "Mastercard", "7788", 25)];
const categories = [{ id: subscriptions, name: "Suscripciones", icon: "tv" }];
const labels = { [visa]: { id: visa, name: "Visa", last4: "4521", color: "card-1" as const }, [master]: { id: master, name: "Mastercard", last4: "7788", color: "card-2" as const } };
const draft = (extra: Partial<InboxDraft> = {}): InboxDraft => ({
  id: "d1", status: "pending", phrase: "Bancolombia: Compraste COP48.450,00 en STREAMING…", cardId: visa, last4: "4521", type: "purchase", amount: "48450.00", currency: "COP",
  merchantRaw: "STREAMING", occurredOn: today, occurredTime: "12:27", statementCutoff: "2026-12-15", suggestions: null, createdAt: "2026-11-28T17:27:00Z", readByAi: false,
  candidates: [], subscription: null, ...extra,
});
const history: MerchantHistoryRow[] = [{ id: "h", merchant: "Streaming", cardId: visa, date: "2026-11-05", createdAt: "x", type: "purchase", categoryId: subscriptions, installmentsCount: 1, currency: "COP", isInternational: false, interestFree: false }];
const review = (items: InboxDraft[]) => reviewDrafts(items, { cards, categories, today, latestRate: "4000", history });

describe("draft model", () => {
  it("says when the alert arrived", () => {
    expect([draftMoment(today, "12:27", today), draftMoment("2026-11-27", "11:33", today), draftMoment("2026-11-20", "18:40", today), draftMoment("2026-11-20", null, today), draftMoment(null, "9:05", today)])
      .toEqual(["Hoy, 12:27", "Ayer, 11:33", "20 nov, 18:40", "20 nov", "9:05"]);
  });

  it("tags price changes, duplicates, unknown cards, AI readings, reviews and merchant history", () => {
    const [item] = review([draft({ merchantRaw: "Streaming" })]);
    const tags = draftTags(draft({
      status: "needs_review", readByAi: true, subscription: { name: "Streaming", change: { charged: "48450", expected: "44900", currency: "COP" } },
      candidates: [{ id: "t", cardId: visa, amount: "48450", currency: "COP", date: today, merchant: "Streaming", linked: false }],
    }), item!.history, today);
    expect(tags.map((tag) => [tag.label, tag.variant])).toEqual([["Subió $3.550", "warning"], ["Ya lo registraste", "neutral"], ["Leído con IA", "estimated"], ["Revisar", "warning"], ["Como el 5 nov", "neutral"]]);
    expect(draftTags(draft({ status: "unknown_card", subscription: { name: "X", change: { charged: "10", expected: "12", currency: "COP" } } }), null, today).map((tag) => tag.label)).toEqual(["Bajó $2", "Tarjeta no registrada"]);
    expect(draftTags(draft({ type: "cash_advance" }), null, today).map((tag) => [tag.label, tag.variant])).toEqual([["Avance", "neutral"]]);
    expect(draftTags(draft({ type: "refund", candidates: [{ id: "t", cardId: visa, amount: "48450", currency: "COP", date: today, merchant: "X", linked: false }] }), null, today).map((tag) => tag.label)).toEqual(["Devolución", "Ya lo registraste"]);
    expect(draftName(draft({ suggestions: parseDraftSuggestions({ confidence: "alta", merchantName: "Streaming" }) }))).toBe("Streaming");
    expect(draftName(draft({ merchantRaw: null }))).toBe("Movimiento sin leer");
  });

  it("confirms the form's starting values with the edits on screen", () => {
    const start = draftFormStart({ cardId: visa, type: "purchase", amount: "81000", currency: "COP", merchantRaw: "GOOGLE *ChatGPT", occurredOn: "2026-11-27", suggestions: null }, { cardIds: [visa], categoryIds: [], today, latestRate: null });
    expect(confirmValues(start.values, { merchant: "ChatGPT", installmentsCount: 36, categoryId: subscriptions, cardId: master })).toMatchObject({ merchant: "ChatGPT", installmentsCount: "36", categoryId: subscriptions, cardId: master, amount: "81.000", currency: "COP" });
    expect(confirmValues({ ...start.values, type: "refund" }, { merchant: "x", installmentsCount: 12, categoryId: "", cardId: visa }).installmentsCount).toBe("1");
    expect([canConfirm(start.values, visa), canConfirm(start.values, ""), canConfirm({ ...start.values, amount: "" }, visa)]).toEqual([true, false, false]);
    expect([draftCutoff(15, "2026-11-20"), draftCutoff(25, "2026-11-20"), draftCutoff(undefined, "2026-11-20"), draftCutoff(15, "")]).toEqual(["2026-12-15", "2026-11-25", null, null]);
  });

  it("starts the inbox with the same values as Editar todo, merchant history included (D53)", () => {
    const items = [draft({ merchantRaw: "Streaming" })];
    const [item] = review(items);
    const start = capturedDraftStart(items[0]!, cards, categories, today, "4000");
    expect(start.values.categoryId).toBe("");
    expect(item!.values).toEqual({ ...start.values, categoryId: subscriptions });
    expect(item!.history?.suggestion.date).toBe("2026-11-05");
  });
});

const render = (item: ReviewDraft) => text(renderToStaticMarkup(<DraftCard item={item} cards={cards} categories={categories} labels={labels} today={today} onDone={() => {}} />));

describe("Por confirmar", () => {
  it("shows a draft with editable name, installments and category and one-tap Confirmar", () => {
    const content = render(review([draft({ merchantRaw: "Streaming", subscription: { name: "Streaming", change: { charged: "48450", expected: "44900", currency: "COP" } } })])[0]!);
    expect(content).toContain("Hoy, 12:27");
    expect(content).toContain("Visa ···· 4521");
    expect(content).toContain("Subió $3.550");
    expect(content).toContain("$48.450");
    expect(content).toContain("Nombre");
    expect(content).toContain("Cuotas");
    expect(content).toContain("Categoría");
    expect(content).toContain("Confirmar");
    expect(content).toContain("Extracto con corte 15 dic · suscripción Streaming");
    expect(content).toContain("Ver alerta");
    expect(content).not.toContain("Bancolombia: Compraste");
  });

  it("leads with Es el mismo for possible duplicates and lists several", () => {
    const candidate = (id: string, merchant: string) => ({ id, cardId: visa, amount: "48450", currency: "COP" as const, date: today, merchant, linked: false });
    const one = render(review([draft({ candidates: [candidate("t1", "Éxito Laureles")] })])[0]!);
    expect(one).toContain("Es el mismo");
    expect(one).toContain("Es otro");
    expect(one).toContain("Coincide con Éxito Laureles · 28 nov");
    const two = renderToStaticMarkup(<DraftCard item={review([draft({ candidates: [candidate("t1", "Éxito Laureles"), candidate("t2", "Éxito Poblado")] })])[0]!} cards={cards} categories={categories} labels={labels} today={today} onDone={() => {}} />);
    expect(two).toContain('role="radiogroup"');
    expect(text(two)).toContain("Éxito Poblado");
  });

  it("asks for the card of an unknown one and sends a draft without facts to Editar todo", () => {
    const unknown = render(review([draft({ status: "unknown_card", cardId: null, last4: "3310", type: "cash_advance", merchantRaw: "Avance virtual", suggestions: parseDraftSuggestions({ confidence: "media", reason: "Parece un avance." }) })])[0]!);
    expect(unknown).toContain("T.Cred ···· 3310");
    expect(unknown).toContain("Tarjeta no registrada");
    expect(unknown).toContain("Asignar tarjeta");
    expect(unknown).toContain("Es mi Mastercard ···· 7788");
    expect(unknown).toContain("Editar todo");
    expect(unknown).not.toContain("Extracto con corte");
    const empty = render(review([draft({ status: "needs_review", amount: null, currency: null, occurredOn: null, occurredTime: null })])[0]!);
    expect(empty).toContain("Revisar");
    expect(empty).toContain("Editar todo");
    expect(empty).not.toContain("Confirmar");
  });

  it("opens Editar todo with the alert, keeping the amount and currency it brought (R10)", () => {
    const captured = capturedDraftStart(draft({ merchantRaw: "GOOGLE *ChatGPT", amount: "81000", suggestions: parseDraftSuggestions({ confidence: "media", merchantName: "ChatGPT", billingCurrency: "USD", installmentsCount: 36 }), phrase: "Compraste COP81.000,00 en GOOGLE *ChatGPT" }), cards, categories, today, "4000");
    const html = renderToStaticMarkup(<ExpenseForm userId="u" cards={cards} categories={categories} today={today} latestRate="4000" captured={captured} />);
    const content = text(html);
    expect(content).toContain("Alerta del correo");
    expect(content).toContain("Compraste COP81.000,00 en GOOGLE *ChatGPT");
    expect(content).toContain("Se factura en dólares");
    expect(content).toContain("Confirmar");
    expect(content).toContain("Descartar");
    // The suggested billing currency is only a hint: the form starts with the alert's amount and currency.
    expect(captured.values).toMatchObject({ amount: "81.000", currency: "COP", fxRate: "", installmentsCount: "36" });
    expect(content).not.toContain("TRM");
  });
});

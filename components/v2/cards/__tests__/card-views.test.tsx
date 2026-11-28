import Decimal from "decimal.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CardList, CardListEntry } from "@/lib/queries/card-list";
import type { CardOverview } from "@/lib/queries/card-overview";
import type { MonthCardDetails } from "@/lib/queries/supabase-months";
import type { StatementView as StatementData } from "@/lib/queries/statement-view";
import type { StatementEntry } from "@/lib/queries/statement-detail";
import type { CurrencySummary } from "@/lib/queries/statement-balances";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/v2/tarjetas" }));

import { CardListView } from "../card-list-view";
import { cardCounts, cardMonthColumns, cardTerms, entryKind, purchaseEnd, purchaseTerms, statementPageChip } from "../card-model";
import { CardView } from "../card-view";
import { StatementView } from "../statement-view";

const d = (value: string | number) => new Decimal(value);
const today = "2026-11-27";
const credit: MonthCardDetails = {
  id: "master", name: "Mastercard", bank: "Banco ficticio", last4: "7788", color: "card-2", archived: false, cutoffDay: 25, paymentDay: 10, handlingFee: d(0),
  used: d(999726), available: d(14000274), utilization: d("0.07"), creditLimit: d(15000000), copUsed: d(836840), usdNet: d("40.62"), fxRate: d(4000), fxEstimated: false, purchaseRateEa: d("0.285"),
};
const entry = (id: string, extra: Partial<StatementEntry> = {}): StatementEntry => ({ id, transactionId: id, kind: "movement", type: "purchase", merchant: id, categoryId: null, date: "2026-11-20", currency: "COP", amount: "1000", amountCop: "1000", prepaid: false, ...extra });
const purchase = (id: string, extra: object = {}) => ({
  purchase: { id, merchant: id, currency: "COP" as const, installments_count: 3, type: "purchase" as const, date: "2026-09-26", interest_free: true, rate_ea_applied: null, subscription_id: null, ...extra },
  progress: { current: 3, count: 9, pendingPrincipal: d(685267) }, currentInstallment: { total: d(114211) } as never, lastCutoffDate: "2027-06-25",
});

describe("card model", () => {
  it("writes the terms, counts and installment lines of a card", () => {
    expect(cardTerms({ last4: "7788", cutoffDay: 15, paymentDay: 2 })).toBe("···· 7788 · Corte 15 · Pago 2");
    expect([cardCounts(14, 3), cardCounts(1, 1), cardCounts(0, 2), cardCounts(0, 0)]).toEqual(["14 cuotas en curso · 3 suscripciones", "1 cuota en curso · 1 suscripción", "2 suscripciones", null]);
    expect(purchaseTerms(purchase("a").purchase, today)).toBe("26 sep · Sin intereses");
    expect(purchaseTerms(purchase("b", { type: "cash_advance", interest_free: false, rate_ea_applied: "0.283", date: "2026-10-20" }).purchase, today)).toBe("20 oct · 28,30% E.A.");
    expect(purchaseTerms(purchase("c", { currency: "USD", subscription_id: "s", interest_free: false, rate_ea_applied: null, date: "2026-11-16" }).purchase, today)).toBe("16 nov · Suscripción · En dólares");
    expect([purchaseEnd("2027-06-25"), purchaseEnd(null)]).toEqual(["jun 2027", null]);
  });

  it("names each charge of a statement", () => {
    expect(entryKind(entry("a", { kind: "installment", number: 1, installmentsCount: 3 }), "installments")).toBe("Cuota 1 de 3");
    expect(entryKind(entry("a", { kind: "installment", number: 2 }), "installments")).toBe("Cuota 2");
    expect(entryKind(entry("a"), "subscriptions")).toBe("Suscripción");
    expect(["purchase", "interest", "advance_fee", "refund", "unknown"].map((type) => entryKind(entry("a", { type }), "x"))).toEqual(["Una cuota", "Interés", "Comisión", "Devolución", "Cargo"]);
  });

  it("gives a statement page its state", () => {
    const base = { saved: true, closed: true, paidAt: null, dueDate: "2026-12-10", today, days: 13 };
    expect(statementPageChip({ ...base, saved: false }).label).toBe("Abierto");
    expect(statementPageChip({ ...base, closed: false }).label).toBe("Abierto");
    expect(statementPageChip({ ...base, paidAt: "2026-11-20" }).label).toBe("Pagado");
    expect(statementPageChip({ ...base, dueDate: "2026-11-20", days: -7 }).label).toBe("Vencido");
    expect([0, 1, 4].map((days) => statementPageChip({ ...base, days }).label)).toEqual(["Vence hoy", "Vence mañana", "Vence en 4 días"]);
    expect(statementPageChip(base)).toEqual({ variant: "due", label: "Por pagar" });
  });

  it("frames the statement columns of a card around the one to pay", () => {
    const column = (month: number, state: "paid" | "pending" | "open" | "estimated") => ({ month: `2026-${String(month).padStart(2, "0")}`, cutoffDate: `2026-${String(month - 1).padStart(2, "0")}-25`, dueDate: `2026-${String(month).padStart(2, "0")}-10`, statementId: state === "estimated" ? null : `s${month}`, state, cop: d(100), usd: d(0), estimated: false });
    const all = [column(2, "paid"), column(3, "paid"), column(4, "paid"), column(5, "pending"), column(6, "open"), ...[7, 8, 9, 10, 11, 12].map((month) => column(month, "estimated"))];
    const columns = cardMonthColumns(all, "card-2", (item) => item.statementId ?? undefined, () => "$100");
    expect(columns).toHaveLength(8);
    expect(columns.map((item) => [item.label, item.caption])).toEqual([
      ["Mar", "Pagado"], ["Abr", "Pagado"], ["May", "Por pagar · 10 may"], ["Jun", "Abierto"], ["Jul", "Estimado"], ["Ago", "Estimado"], ["Sep", "Estimado"], ["Oct", "Estimado"],
    ]);
    expect(columns[2]!.current).toBe(true);
    expect(columns[3]!.segments[0]!.estimated).toBe(true);
    expect(columns[4]!.href).toBeUndefined();
  });
});

const listEntry = (extra: Partial<CardListEntry> = {}): CardListEntry => ({
  card: credit,
  nextPayment: { statementId: "m2", cardId: "master", cutoffDate: "2026-11-25", dueDate: "2026-12-10", month: "2026-12", cop: d(486840), usd: d("25.62"), estimated: false },
  debt: { cutoffDate: "2026-11-25", dueDate: "2026-12-10", cop: d(486840), usd: d("40.62"), estimated: false },
  open: { cutoffDate: "2026-12-25", dueDate: "2027-01-10", cop: d(120000), usd: d("25.31"), estimated: true },
  installmentsInProgress: [purchase("Curso")], pendingPrincipal: { COP: d(0), USD: d(15) }, subscriptions: 1, ...extra,
});

describe("Tarjetas", () => {
  it("shows the four figures of each card and the archived ones apart", () => {
    const list: CardList = { active: [listEntry()], archived: [listEntry({ card: { ...credit, id: "vieja", name: "Visa vieja", archived: true, used: d(0) } })] };
    const html = renderToStaticMarkup(<CardListView list={list} today={today} />);
    expect(html).toContain("Mastercard Banco ficticio");
    expect(html).toContain("···· 7788 · Corte 25 · Pago 10");
    expect(html).toContain("1 cuota en curso · 1 suscripción");
    for (const text of ["Próximo pago", "$486.840", "y US$ 25,62", "10 dic", "Cupo disponible", "$14.000.274", "7% usado de $15.000.000", "Deuda total", "y US$ 40,62", "Extracto abierto", "Corta el 25 dic", "Estimado"]) expect(html).toContain(text);
    expect(html).toContain("Archivadas");
    expect(html).toContain("sin saldo");
    expect(html).toContain('aria-label="Desarchivar Visa vieja"');
    expect(html).toContain('href="/v2/ajustes/tarjetas/nueva"');
  });

  it("asks for the first card when there are none and says a card is up to date", () => {
    expect(renderToStaticMarkup(<CardListView list={{ active: [], archived: [] }} today={today} />)).toContain("Agrega tu primera tarjeta");
    expect(renderToStaticMarkup(<CardListView list={{ active: [listEntry({ nextPayment: null, debt: null })], archived: [] }} today={today} />)).toContain("Al día");
  });
});

describe("Tarjeta", () => {
  const overview = (extra: Partial<CardOverview> = {}) => ({
    card: { id: "master", name: "Mastercard", bank: "Banco ficticio", last4: "7788", color: "card-2", cutoff_day: 25, payment_day: 10, interest_mode: "per_installment", archived_at: null },
    credit, nextPayment: listEntry().nextPayment, debt: listEntry().debt, openFigures: listEntry().open, pendingPrincipal: { COP: d(685267), USD: d(15) },
    reviews: [{ cardId: "master", cutoffDate: "2026-11-25" }],
    activePurchases: Array.from({ length: 7 }, (_, index) => purchase(`Compra ${index + 1}`)),
    openStatement: { periodStart: "2026-11-26", cutoffDate: "2026-12-25", dueDate: "2027-01-10", groups: [
      { currency: "COP", newPurchases: [entry("Gasolina", { date: "2026-11-26" })], installments: [entry("Vieja", { kind: "installment", number: 2, installmentsCount: 3 })], subscriptions: { charged: [], projected: [] }, interest: { total: d(0), estimated: false }, others: [], total: d(121000) },
      { currency: "USD", newPurchases: [], installments: [], subscriptions: { charged: [], projected: [{ subscriptionId: "s1", date: "2026-12-18", currency: "USD", amount: d("9.99") }] }, interest: { total: d("1.2"), estimated: true }, others: [], total: d("11.19") },
    ] },
    subscriptions: [{ subscription: { id: "s1", name: "Software nube", amount: d("9.99"), currency: "USD", frequency: "monthly", installmentsCount: 1, status: "active" }, nextCharge: "2026-12-18" }],
    monthlyCost: { COP: d(0), USD: d("9.99") },
    statementColumns: [{ month: "2026-12", cutoffDate: "2026-11-25", dueDate: "2026-12-10", statementId: "m2", state: "pending", cop: d(486840), usd: d("25.62"), estimated: false }],
    historyNextBefore: null, hasLaterCommitments: false, ...extra,
  }) as unknown as CardOverview;

  it("shows the summary with one primary action, the open statement grouped and the installments", () => {
    const html = renderToStaticMarkup(<CardView overview={overview()} today={today} allPurchases={false} historyHref={null} />);
    expect(html).toContain("Mastercard Banco ficticio");
    expect(html).toContain("···· 7788 · Corte 25 · Pago 10 · 28,50% E.A.");
    expect(html).toContain("Jue 10 dic · en 13 días");
    expect(html.match(/ui:bg-primary ui:text-on-primary/g)).toHaveLength(1);
    expect(html).toContain('href="/v2/tarjetas/master/extractos/2026-11-25/pago"');
    expect(html).toContain('href="/v2/ajustes/tarjetas/master"');
    expect(html).toContain("Compras nuevas");
    expect(html).toContain("Gasolina");
    expect(html).toContain("1 compra");
    expect(html).toContain("Previsto");
    expect(html).toContain("Software nube");
    expect(html).toContain("Al mes");
    expect(html).toContain("Extracto de noviembre");
    expect(html).toContain('href="/v2/tarjetas/master/extractos/2026-11-25/conciliar"');
    expect(html).toContain("Ver las 7");
    expect(html).toContain("Compra 6");
    expect(html).not.toContain("Compra 7");
    expect(html).toContain("26 sep · Sin intereses");
    expect(html).toContain("jun 2027");
    expect(html).toContain('role="tablist"');
  });

  it("lists every installment purchase on request and says a card without payments is up to date", () => {
    const html = renderToStaticMarkup(<CardView overview={overview({ nextPayment: null })} today={today} allPurchases historyHref="/v2/tarjetas/master?historial=2" />);
    expect(html).toContain("Compra 7");
    expect(html).toContain("Al día");
    expect(html).toContain("Ver anteriores");
    expect(html).not.toContain("ui:bg-primary ui:text-on-primary");
  });
});

describe("Extracto", () => {
  const summary = (currency: "COP" | "USD", extra: Partial<CurrencySummary> = {}): CurrencySummary => ({
    currency, hasCharges: true, minimum: d(currency === "COP" ? 486840 : "25.62"), debt: d(currency === "COP" ? 486840 : "40.62"), equivalentCop: d(currency === "COP" ? 486840 : 102480),
    estimatedInterest: d(0), realMinimum: null, realTotal: null, paidAt: null, ...extra,
  });
  const concepts = (currency: "COP" | "USD") => ["single_purchases", "installments", "subscriptions", "cash_advances", "interest", "handling_fees", "insurance", "adjustments", "refunds"].map((key) => ({
    key, estimated: false,
    total: currency === "COP" ? ({ cash_advances: "506840", refunds: "20000" } as Record<string, string>)[key] ?? "0" : ({ installments: "15.63", subscriptions: "9.99" } as Record<string, string>)[key] ?? "0",
    entries: currency === "COP"
      ? (key === "cash_advances" ? [entry("Avance cajero", { type: "cash_advance", amount: "500000" }), entry("Comisión", { type: "advance_fee", amount: "6840" })] : key === "refunds" ? [entry("Devolución tienda", { type: "refund", amount: "20000", date: "2026-11-15" })] : [])
      : key === "installments" ? [entry("Curso", { kind: "installment", number: 1, installmentsCount: 2, currency: "USD", amount: "15.63", date: "2026-11-03" })] : [],
  }));
  const data = (extra: Partial<StatementData> = {}) => ({
    card: { id: "master", name: "Mastercard", last4: "7788", color: "card-2", cutoff_day: 25, payment_day: 10, interest_mode: "per_installment", archived_at: null },
    statement: { id: "m2", period_start: "2026-10-26", cutoff_date: "2026-11-25", due_date: "2026-12-10" }, cutoff: "2026-11-25", closed: true,
    neighbors: { previous: "2026-10-25", next: "2026-12-25" }, reconciledByCurrency: { COP: null, USD: null },
    period: { periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-12-10" },
    summaries: [summary("COP"), summary("USD")], paidAt: null, headline: summary("COP"), secondary: summary("USD"), visible: [summary("COP"), summary("USD")], hasEstimatedInterest: false,
    breakdowns: [{ summary: summary("COP"), concepts: concepts("COP"), payments: { total: "0", entries: [] } }, { summary: summary("USD"), concepts: concepts("USD"), payments: { total: "0", entries: [] } }],
    paidFor: {}, paidWithPesos: { usd: d(0), cop: d(0) }, savings: { COP: d(12000) }, closeContexts: [], payments: [], categories: new Map(), ...extra,
  }) as unknown as StatementData;

  it("shows a statement to pay with its balances per currency, concepts and charges", () => {
    const html = renderToStaticMarkup(<StatementView data={data()} today={today} allEntries={false} moreHref="/x?movimientos=todos" />);
    expect(html).toContain("Extracto de noviembre");
    expect(html).toContain('aria-label="Extracto anterior"');
    expect(html.match(/ui:bg-primary ui:text-on-primary/g)).toHaveLength(1);
    expect(html).toContain('href="/v2/tarjetas/master/extractos/2026-11-25/pago"');
    expect(html).toContain('href="/v2/tarjetas/master/extractos/2026-11-25/conciliar"');
    expect(html).toContain("Por pagar");
    expect(html).toContain("Sin conciliar");
    expect(html).toContain("Mes de pago: diciembre");
    expect(html).toContain("≈ $102.480");
    expect(html).toContain("Ahorro al pagar el total");
    expect(html).toContain("Marcar pagado");
    expect(html).toContain("1 compra");
    expect(html).toContain("-$20.000");
    expect(html).toContain("Cuota 1 de 2");
    expect(html).toContain("Comisión");
  });

  it("shows a paid and reconciled statement with bank values, pesos paid and its payments", () => {
    const paid = summary("COP", { paidAt: "2026-11-30T05:00:00.000Z", realMinimum: d(486840), realTotal: d(486850) });
    const usd = summary("USD", { paidAt: "2026-11-30T05:00:00.000Z" });
    const html = renderToStaticMarkup(<StatementView today={today} allEntries moreHref="/x" data={data({
      paidAt: "2026-11-30", visible: [paid, usd], reconciledByCurrency: { COP: "x", USD: "y" }, paidFor: { COP: d(600000), USD: d("25.62") },
      paidWithPesos: { usd: d("25.62"), cop: d(105000) },
      payments: [
        { id: "p1", date: "2026-11-30", currency: "COP", amount: "600000", amountCop: "600000", kind: "other", copDebited: false, rate: null, prepayments: [{ transactionId: "t", merchant: "Televisor", type: "purchase", installmentsCount: 12, amount: "113160", effect: "reduce_term", assumed: true }] },
        { id: "p2", date: "2026-11-30", currency: "USD", amount: "25.62", amountCop: "105000", kind: "minimum", copDebited: true, rate: d("4098.36"), prepayments: [] },
      ],
    })} />);
    expect(html).toContain("Reabrir conciliación");
    expect(html).not.toContain("Registrar pago");
    expect(html).toContain("Conciliado");
    expect(html).toContain("Cuadra");
    expect(html).toContain("+$10");
    expect(html).toContain("Pagado");
    expect(html).toContain("Deshacer pagado");
    expect(html).toContain("tasa 4.098,3600");
    expect(html).toContain("Diferencia cambiaria");
    expect(html).toContain("+$2.520");
    expect(html).toContain("Cubre el mínimo · abono de $113.160 a Televisor");
    expect(html).toContain("Supuesto: compra más antigua");
    expect(html).toContain("En dólares, pagado con $105.000");
  });

  it("tells an open statement that payments come after the cutoff", () => {
    const html = renderToStaticMarkup(<StatementView data={data({ closed: false, cutoff: "2026-12-25", period: { periodStart: "2026-11-26", cutoffDate: "2026-12-25", dueDate: "2027-01-10" } })} today={today} allEntries={false} moreHref="/x" />);
    expect(html).toContain("Corta el 25 dic");
    expect(html).toContain("Podrás registrar pagos cuando corte");
    expect(html).not.toContain("Registrar pago");
    expect(html).not.toContain("Conciliar");
    expect(html).not.toContain("Marcar pagado");
  });
});

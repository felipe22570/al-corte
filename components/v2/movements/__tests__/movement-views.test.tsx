import Decimal from "decimal.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { HistoryRow } from "@/lib/history-types";
import type { MovementList, MovementView as MovementData } from "@/lib/queries/movement-view";
import type { DetailInstallment } from "@/lib/queries/transaction-detail";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/v2/movimientos" }));

import { DetailsForm } from "../details-form";
import { ExpenseForm } from "../expense-form";
import { ExpenseSummary, ExpenseSummaryLine, ExpenseSummaryNotes, type ExpenseSummaryData } from "../expense-summary";
import { MovementListView } from "../movement-list-view";
import {
  dayGroups, dayLabel, deleteWarning, installmentStateLabel, installmentTableRows, movementKind, movementTotals, planEnd, shiftMonth, statementName, suggestionParts,
} from "../movement-model";
import { MovementView } from "../movement-view";

const today = "2026-11-28";
const d = (value: string | number) => new Decimal(value);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const row = (id: string, extra: Partial<HistoryRow> = {}): HistoryRow => ({
  id, date: "2026-11-21", merchant: id, note: null, type: "purchase", amount: "1000", amount_cop: "1000", currency: "COP", card_id: "master", category_id: null, installments_count: 1, subscription_id: null, ...extra,
});
const installment = (number: number, cutoffDate: string | null, extra: Partial<DetailInstallment> = {}): DetailInstallment => ({
  number, cutoffDate, beforeTracking: cutoffDate === null, principal: "220000", interest: "0", total: "220000", balanceAfter: String(220000 * (11 - number)), principalCop: "220000", interestCop: "0", totalCop: "220000", ...extra,
});

describe("movement model", () => {
  it("adds pesos and dollars apart, payments and refunds subtracting (D33, R5)", () => {
    const rows = [row("a", { amount: "148300" }), row("b", { amount: "12.99", currency: "USD" }), row("c", { type: "refund", amount: "20000" }), row("d", { type: "payment", amount: "50000", date: "2026-11-20" })];
    expect(movementTotals(rows)).toEqual({ COP: d("78300"), USD: d("12.99") });
    expect(dayGroups(rows).map((group) => [group.date, group.rows.length, group.totals.COP.toString()])).toEqual([["2026-11-21", 3, "128300"], ["2026-11-20", 1, "-50000"]]);
    expect(dayLabel("2026-11-21", today)).toBe("Sáb 21 nov");
    expect([shiftMonth("2026-01", -1), shiftMonth("2026-12", 1), shiftMonth("2026-11", 1)]).toEqual(["2025-12", "2027-01", "2026-12"]);
  });

  it("says what each movement is in the list", () => {
    expect(movementKind(row("a"))).toBe("Una cuota");
    expect(movementKind(row("a", { installments_count: 2 }), { billed: 1, count: 2 })).toBe("Cuota 1 de 2");
    expect(movementKind(row("a", { installments_count: 3 }), { billed: 0, count: 3 })).toBe("3 cuotas");
    expect(movementKind(row("a", { installments_count: 36 }))).toBe("36 cuotas");
    expect(movementKind(row("a", { subscription_id: "s" }))).toBe("Suscripción");
    expect(movementKind(row("a", { subscription_id: "s", installments_count: 36 }), { billed: 2, count: 36 })).toBe("Suscripción · Cuota 2 de 36");
    expect([movementKind(row("a", { type: "cash_advance" })), movementKind(row("a", { type: "cash_advance", installments_count: 24 }))]).toEqual(["Avance", "Avance · 24 cuotas"]);
    expect(["advance_fee", "payment", "late_interest", "unknown"].map((type) => movementKind(row("a", { type })))).toEqual(["Comisión", "Pago", "Interés de mora", "Movimiento"]);
  });

  it("groups the installments paid before Al Corte and keeps the rest after the open one plus three", () => {
    const items = [installment(1, null), installment(2, null), ...[3, 4, 5, 6, 7, 8, 9, 10, 11].map((number) => installment(number, `${number <= 9 ? 2026 : 2027}-${String(number <= 9 ? number + 3 : number - 9).padStart(2, "0")}-25`))];
    const states = items.map((item) => ({ number: item.number, state: item.number <= 2 ? "before_tracking" as const : item.number <= 6 ? "paid" as const : item.number === 7 ? "due" as const : item.number === 8 ? "open" as const : "future" as const, dueDate: item.number === 7 ? "2026-11-10" : null }));
    const table = installmentTableRows(items, states, today);
    expect(table.rows[0]).toMatchObject({ numbers: "1–2", statement: "", state: "before_tracking" });
    expect(table.rows[0]!.principal.toString()).toBe("440000");
    expect(table.visible.map((item) => item.numbers)).toEqual(["1–2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]);
    expect(table.hidden).toBe(0);
    const longer = installmentTableRows([...items, installment(12, "2027-03-25"), installment(13, "2027-04-25")], [...states, { number: 12, state: "future", dueDate: null }, { number: 13, state: "future", dueDate: null }], today);
    expect(longer.visible.at(-1)!.numbers).toBe("11");
    expect(longer.hidden).toBe(2);
    expect(table.rows.find((item) => item.numbers === "8")!.current).toBe(true);
    expect(installmentTableRows([installment(1, "2026-12-25")], [{ number: 1, state: "open", dueDate: null }], today).hidden).toBe(0);
  });

  it("names statements, states and the end of a plan", () => {
    expect([statementName("2026-11-25", today), statementName("2027-01-25", today)]).toEqual(["Noviembre", "Enero 2027"]);
    expect(["before_tracking", "paid", "overdue", "open", "future"].map((state) => installmentStateLabel(state as never, null, today))).toEqual(["Pagada antes de Al Corte", "Pagada", "Vencida", "Abierto", "Futura"]);
    expect([installmentStateLabel("due", "2026-12-02", today), installmentStateLabel("due", null, today)]).toEqual(["Por pagar · 2 dic", "Por pagar"]);
    expect([planEnd("2026-12-25", 6), planEnd("2026-12-25", 1), planEnd(null, 3)]).toEqual(["may 2027", "dic 2026", null]);
  });

  it("describes what a merchant suggestion filled (D53)", () => {
    expect(suggestionParts({ date: "2026-11-09" }, { categoryId: "c", installmentsCount: "2" }, today)).toEqual({ tag: "Como el 9 nov", fields: "Categoría y 2 cuotas" });
    expect(suggestionParts({ date: "2026-10-20" }, { currency: "USD", fxRate: "4000", isInternational: true, installmentsCount: "1" }, today, "Visa")).toEqual({ tag: "Como el 20 oct en Visa", fields: "1 cuota y dólares" });
    expect(suggestionParts({ date: "2026-10-20" }, { interestFree: true, isInternational: false }, today).fields).toBe("Sin intereses y nacional");
  });

  it("warns what deleting takes with it", () => {
    expect(deleteWarning({ installments: 0, childrenCount: 0, prepayments: 0 })).toBe("Se borra el movimiento.");
    expect(deleteWarning({ installments: 3, childrenCount: 1, prepayments: 0 })).toBe("Se borra el movimiento con 3 cuotas y 1 movimiento asociado.");
    expect(deleteWarning({ installments: 0, childrenCount: 0, prepayments: 2 })).toContain("Se deshacen sus 2 abonos a capital");
  });
});

const cards = [{ id: "master", name: "Mastercard", last4: "7788", color: "card-2" as const }, { id: "visa", name: "Visa", last4: "4521", color: "card-1" as const }];
const categories = [{ id: "food", name: "Mercado", icon: "shopping-cart" }];
const filters = { mes: "2026-11", tarjeta: undefined, categoria: undefined, tipo: undefined, q: undefined, pagina: 1 };
const list = (rows: HistoryRow[], extra: Partial<MovementList> = {}): MovementList => ({
  cards, categories, filtered: rows, shown: rows, page: 1, pageCount: 1, hasFilters: false, positions: new Map([["farmatodo", { billed: 1, count: 2 }]]), ...extra,
});

describe("Movimientos", () => {
  it("lists the purchase month by day with totals per currency", () => {
    const rows = [row("Éxito", { amount: "148300", category_id: "food" }), row("farmatodo", { date: "2026-11-19", installments_count: 2, amount: "151400" }), row("Proton", { date: "2026-11-16", currency: "USD", amount: "12.99", installments_count: 36 }), row("Pago", { date: "2026-11-01", type: "payment", merchant: null, amount: "50000" })];
    const content = text(renderToStaticMarkup(<MovementListView data={list(rows)} filters={filters} today={today} />));
    expect(content).toContain("Mes de compra");
    expect(content).toContain("Noviembre 2026");
    expect(content).toContain("Sáb 21 nov");
    expect(content).toContain("Mercado");
    expect(content).toContain("Cuota 1 de 2");
    expect(content).toContain("36 cuotas");
    expect(content).toContain("+$50.000");
    expect(content).toContain("4 movimientos");
    expect(content).toContain("$249.700");
    expect(content).toContain("y US$ 12,99");
    expect(content).not.toContain("Mes siguiente");
    expect(content).not.toContain("Ver más");
    const past = renderToStaticMarkup(<MovementListView data={list(rows)} filters={{ ...filters, mes: "2026-10" }} today={today} />);
    expect(past).toContain('aria-label="Mes siguiente"');
  });

  it("offers more movements, clearing filters and a first expense", () => {
    const many = Array.from({ length: 101 }, (_, index) => row(`m${index}`));
    expect(renderToStaticMarkup(<MovementListView data={list(many)} filters={filters} today={today} />)).toContain("pagina=2");
    expect(text(renderToStaticMarkup(<MovementListView data={list([], { hasFilters: true })} filters={{ ...filters, q: "x" }} today={today} />))).toContain("Limpiar filtros");
    const empty = text(renderToStaticMarkup(<MovementListView data={list([])} filters={filters} today={today} />));
    expect(empty).toContain("Sin movimientos en noviembre");
    expect(empty).toContain("Nuevo gasto");
  });
});

const detail = (extra: Partial<MovementData> = {}): MovementData => ({
  transaction: { id: "tv", card_id: "master", category_id: "home", statement_id: "s7", parent_id: null, subscription_id: null, type: "purchase", date: "2026-07-14", merchant: "Televisor Samsung", note: null, currency: "COP", amount: "2640000", amount_cop: "2640000", fx_rate: null, source: "import", paid_statement_id: null, payment_kind: null, interest_free: false, rate_ea_applied: "0.281" },
  card: { name: "Mastercard", last4: "7788", color: "card-2", cutoff_day: 25, interest_mode: "on_balance" },
  category: { name: "Hogar", icon: "house" },
  statement: { id: "s11", cutoff_date: "2026-11-25", due_date: "2026-12-02" },
  statements: new Map([["s10", { id: "s10", cutoff_date: "2026-10-25", due_date: "2026-11-02" }], ["s11", { id: "s11", cutoff_date: "2026-11-25", due_date: "2026-12-02" }]]),
  items: [installment(1, null), installment(2, null), installment(3, "2026-10-25"), installment(4, "2026-11-25"), installment(5, "2026-12-25"), installment(6, "2027-01-25")],
  states: [{ number: 1, state: "before_tracking", dueDate: null }, { number: 2, state: "before_tracking", dueDate: null }, { number: 3, state: "paid", dueDate: "2026-11-02" }, { number: 4, state: "due", dueDate: "2026-12-02" }, { number: 5, state: "open", dueDate: null }, { number: 6, state: "future", dueDate: null }],
  prepayments: [
    { id: "p1", payment_id: "pay", statement_id: null, transaction_id: "tv", amount: "308000", effect: "reduce_term", assumed: true, bank_balance: null, remaining_installments: null, effective_date: null },
    { id: "c1", payment_id: null, statement_id: null, transaction_id: "tv", amount: "0", effect: "reduce_term", assumed: false, bank_balance: null, remaining_installments: 6, effective_date: "2026-11-20" },
  ],
  counterparts: new Map([["pay", { id: "pay", merchant: null, date: "2026-10-30", type: "payment", installments_count: 1, statement_id: "s10" }]]),
  childrenCount: 0, paidStatement: null, latestChangeId: "c1", unbilled: 2,
  deferral: { accrued: d(14700), pending: d(169100), total: d(183800), percent: d("0.26"), exceedsThreshold: true, copReference: null },
  editable: true, advanceFee: null, subscriptionName: null, currency: "COP",
  ...extra,
} as MovementData);

describe("Movimiento", () => {
  it("shows the plan, its installments, the cost of deferring, its history and data", () => {
    const content = text(renderToStaticMarkup(<MovementView data={detail()} today={today} allInstallments={false} moreHref="/x" />));
    expect(content).toContain("Televisor Samsung");
    expect(content).toContain("$2.640.000");
    expect(content).toContain("Mastercard ···· 7788 · 14 jul · 28,10% E.A.");
    expect(content).toContain("Cuota 5 de 6");
    expect(content).toContain("Termina ene 2027");
    expect(content).toContain("1–2");
    expect(content).toContain("Pagada antes de Al Corte");
    expect(content).toContain("Por pagar · 2 dic");
    expect(content).toContain("Costo de diferir");
    expect(content).toContain("26% más");
    expect(content).toContain("Hasta el último corte");
    expect(content).toContain("Cambio a 6 cuotas restantes");
    expect(content).toContain("Deshacer");
    expect(content).toContain("Abono a capital");
    expect(content).toContain("30 oct · reduce el plazo · supuesto: la más antigua · ver pago");
    expect(content).toContain("Importado");
    expect(content).toContain("Cambiar cuotas");
    expect(content).toContain("Editar");
    expect(content).toContain("Eliminar movimiento");
  });

  it("adds interest, total, balance and pesos columns when they apply, and keeps a payment's statement", () => {
    const usd = detail({
      transaction: { ...detail().transaction, currency: "USD", amount: "30", amount_cop: "120000", fx_rate: "4000" }, currency: "USD",
      items: [installment(1, "2026-11-25", { interest: "0.63", total: "15.63", principal: "15", balanceAfter: "15", totalCop: "62520" }), installment(2, "2026-12-25", { interest: "0.32", total: "15.32", principal: "15", balanceAfter: "0", totalCop: "61280" })],
      states: [{ number: 1, state: "due", dueDate: "2026-12-10" }, { number: 2, state: "open", dueDate: null }], prepayments: [], latestChangeId: null,
    });
    const content = text(renderToStaticMarkup(<MovementView data={usd} today={today} allInstallments={false} moreHref="/x" />));
    expect(content).toContain("Interés");
    expect(content).toContain("En pesos");
    expect(content).toContain("$62.520");
    expect(content).toContain("≈ $120.000 · TRM 4.000,0000");
    const payment = detail({
      transaction: { ...detail().transaction, type: "payment", merchant: null, payment_kind: "total", paid_statement_id: "s10" }, items: [], states: [], prepayments: [], deferral: null,
      paidStatement: { id: "s10", cutoff_date: "2026-10-25", due_date: "2026-11-02" }, latestChangeId: null, unbilled: 0,
    });
    const paid = text(renderToStaticMarkup(<MovementView data={payment} today={today} allInstallments={false} moreHref="/x" />));
    expect(paid).toContain("Cubre el extracto");
    expect(paid).toContain("Octubre · Pago total");
    expect(paid).not.toContain("Cambiar cuotas");
    const fee = text(renderToStaticMarkup(<MovementView data={detail({ editable: false, items: [], states: [], prepayments: [], deferral: null })} today={today} allInstallments={false} moreHref="/x" />));
    expect(fee).not.toContain("Editar");
    expect(fee).not.toContain("Eliminar movimiento");
  });
});

const card = { id: "11111111-0000-4000-8000-000000000001", name: "Visa", last4: "4521", color: "card-1" as const, cutoffDay: 15, paymentDay: 2, purchaseRateEa: "0.285", advanceRateEa: "0.3", advanceFee: "6840", amortizationMethod: "fixed_principal" as const, interestMode: "on_balance" as const, usdDefaultInstallments: 36 };

describe("Nuevo gasto", () => {
  it("shows Compra · Avance, the amount with its currency and the rest in Más opciones", () => {
    const content = text(renderToStaticMarkup(<ExpenseForm userId="u" cards={[card]} categories={categories} today={today} latestRate="4000" />));
    expect(content).toContain("Compra");
    expect(content).toContain("Avance");
    expect(content).toContain("Valor");
    expect(content).toContain("COP");
    expect(content).toContain("Tarjeta");
    expect(content).toContain("Comercio");
    expect(content).toContain("Cuotas");
    expect(content).toContain("Sin intereses");
    expect(content).toContain("Más opciones");
    expect(content).toContain("Compra internacional");
    expect(content).toContain("Guardar");
  });

  const summary: ExpenseSummaryData = {
    currency: "COP", firstInstallment: "74950", firstInstallmentCop: null, count: 2, firstCutoff: "2026-12-15", dueDate: "2027-01-02", interest: d(4700), amount: d(149900),
    percent: d("0.03"), exceedsThreshold: false, onBalance: true, tracking: null, advance: null,
  };
  it("says how the purchase stays: installment, cutoff, first payment, estimated interest and total", () => {
    const content = text(renderToStaticMarkup(<ExpenseSummary data={summary} today={today} />));
    expect(content).toContain("Así queda");
    expect(content).toContain("$74.950 al mes · 2 cuotas");
    expect(content).toContain("Primer pago 2 ene 2027");
    expect(content).toContain("Estimado");
    expect(content).toContain("Total $154.600");
    const line = text(renderToStaticMarkup(<ExpenseSummaryLine data={summary} today={today} />));
    expect(line).toContain("Intereses $4.700");
    expect(line).toContain("Corte 15 dic · primer pago 2 ene 2027");
    const tracked = text(renderToStaticMarkup(<ExpenseSummary data={{ ...summary, tracking: { current: 3, count: 5, original: 4, alone: true } }} today={today} />));
    expect(tracked).toContain("Cuota 3 de 5");
    expect(tracked).toContain("Te faltan 2 cuotas después de esta.");
    expect(tracked).toContain("en lugar de 4");
    expect(tracked).not.toContain("Total");
    const advance = text(renderToStaticMarkup(<ExpenseSummary data={{ ...summary, count: 1, interest: d(0), advance: { rateEa: "0.3", fee: "6840" }, exceedsThreshold: true, percent: d("0.25") }} today={today} />));
    expect(advance).toContain("Una cuota");
    expect(advance).toContain("Sin intereses");
    expect(advance).toContain("Comisión $6.840");
    expect(advance).toContain("Diferir cuesta un 25% más");
  });

  it("keeps the notes of the summary on phones, where \"Así queda\" is hidden (F10, F21)", () => {
    expect(renderToStaticMarkup(<ExpenseSummaryNotes data={summary} today={today} />)).toBe("");
    const costly = text(renderToStaticMarkup(<ExpenseSummaryNotes data={{ ...summary, exceedsThreshold: true, percent: d("0.25") }} today={today} />));
    expect(costly).toContain("Diferir cuesta un 25% más");
    const tracked = text(renderToStaticMarkup(<ExpenseSummaryNotes data={{ ...summary, tracking: { current: 3, count: 5, original: 4, alone: true } }} today={today} />));
    expect(tracked).toContain("Te faltan 2 cuotas después de esta.");
    expect(tracked).toContain("en lugar de 4");
    expect(tracked).toContain("solo tendrá esta cuota");
    expect(text(renderToStaticMarkup(<ExpenseSummaryLine data={{ ...summary, tracking: { current: 3, count: 5, original: null, alone: false } }} today={today} />))).toContain("Corte 15 dic · pago 2 ene 2027");
    const advance = text(renderToStaticMarkup(<ExpenseSummaryNotes data={{ ...summary, count: 1, interest: d(0), advance: { rateEa: "0.3", fee: "6840" } }} today={today} />));
    expect(advance).toContain("Tasa de avances 30,00% E.A.");
    expect(text(renderToStaticMarkup(<ExpenseSummaryNotes data={summary} today={today} rateNote />))).toContain("Tasa al editar");
  });

  it("edits only merchant, category and note when the amounts are fixed (R9)", () => {
    const html = renderToStaticMarkup(<DetailsForm id="tv" payment={false} categories={categories} initial={{ categoryId: "food", merchant: "Televisor", note: "" }}
      locked={{ amount: "2640000", currency: "COP", date: "2026-07-14", installmentsCount: 11, cardName: "Mastercard ···· 7788" }} today={today} />);
    expect(text(html)).toContain("Tiene abonos o cambios de cuotas");
    expect(text(html)).toContain("No se pueden cambiar");
    expect(html).toContain('value="$2.640.000"');
    expect(html).toContain('value="14 jul"');
    expect(html).toContain('value="Mastercard ···· 7788"');
    expect(text(renderToStaticMarkup(<DetailsForm id="p" payment categories={categories} initial={{}} locked={{ amount: "1", currency: "COP", date: "2026-07-14", installmentsCount: 1, cardName: null }} today={today} />))).toContain("Cubre un extracto");
  });
});

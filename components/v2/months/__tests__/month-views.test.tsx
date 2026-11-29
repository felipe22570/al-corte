import Decimal from "decimal.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildMonths, monthBreakdown, monthComparison, type MonthStatement } from "@/lib/domain/months";
import type { Home } from "@/lib/queries/home";
import type { MonthPage } from "@/lib/queries/month-page";
import type { MonthCardDetails } from "@/lib/queries/supabase-months";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/v2" }));

import { HomeView } from "../../home/home-view";
import { MonthView } from "../month-view";
import {
  canRegisterPayment, categoryRows, conceptRows, groupMonthStatements, homeMonthColumns, homeMonthRows, monthChip, monthDueDate, monthStateDetail,
  paymentMarks, projectedSubscriptions, relativeDays, statementChip, weekdayDate,
} from "../month-model";

const d = (value: string | number) => new Decimal(value);
/** Fictitious cards with cutoff 15 / payment 2 and cutoff 25 / payment 10, on 27 November 2026. */
const today = "2026-11-27";
const card = (id: string, name: string, color: MonthCardDetails["color"], extra: Partial<MonthCardDetails> = {}): MonthCardDetails => ({
  id, name, bank: "Banco ficticio", last4: id === "visa" ? "4521" : "7788", color, archived: false, cutoffDay: 15, paymentDay: 2, handlingFee: d(0),
  used: d(1000000), available: d(9000000), utilization: d("0.1"), creditLimit: d(10000000), copUsed: d(1000000), usdNet: d(0), fxRate: d(4000), fxEstimated: false, ...extra,
});
const cards = [card("visa", "Visa", "card-1"), card("master", "Mastercard", "card-3", { usdNet: d("40.62") })];
const charge = (id: string, concept: "installments" | "single_purchases" | "subscriptions" | "refunds" | "payments" | "interest", amount: string, extra: object = {}) =>
  ({ id, origin: "real" as const, concept, categoryId: null as string | null, amountCop: d(amount), amount: d(amount), currency: "COP" as const, ...extra });
const statements: MonthStatement[] = [
  { id: "v1", cardId: "visa", origin: "real", periodStart: "2026-09-16", cutoffDate: "2026-10-15", dueDate: "2026-11-02", paidAt: "2026-11-01", recordedTotal: d(194900), projectedTotal: d(0), unconvertedCharges: [], debt: { COP: d(194900), USD: d(0) } },
  { id: "v2", cardId: "visa", origin: "real", periodStart: "2026-10-16", cutoffDate: "2026-11-15", dueDate: "2026-12-02", paidAt: null, recordedTotal: d(429900), projectedTotal: d(0), unconvertedCharges: [], debt: { COP: d(1029900), USD: d(0) },
    charges: [charge("i", "installments", "300000", { categoryId: "hogar" }), charge("c", "single_purchases", "85000", { categoryId: "salud" }), charge("s", "subscriptions", "44900"), charge("e", "interest", "20000", { estimated: true }), charge("r", "refunds", "20000"), charge("p", "payments", "194900")] },
  { id: "m2", cardId: "master", origin: "real", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-12-10", paidAt: null, paidByCurrency: { COP: null, USD: null }, recordedTotal: d(486840), recordedUsd: d("25.62"), projectedTotal: d(0), unconvertedCharges: [], debt: { COP: d(486840), USD: d("40.62") },
    charges: [charge("u", "installments", "15.63", { amount: d("15.63"), currency: "USD", amountCop: d(62520) }), charge("u2", "subscriptions", "9.99", { amount: d("9.99"), currency: "USD", amountCop: d(39960) })] },
  { id: "v3", cardId: "visa", origin: "real", periodStart: "2026-11-16", cutoffDate: "2026-12-15", dueDate: "2027-01-02", paidAt: null, recordedTotal: d(557493), projectedTotal: d(44900), unconvertedCharges: [], debt: { COP: d(977493), USD: d(0) },
    charges: [charge("pp", "subscriptions", "44900", { origin: "projected", subscriptionId: "s1", date: "2026-12-05" })] },
  { cardId: "visa", origin: "virtual", cutoffDate: "2027-01-15", dueDate: "2027-02-02", paidAt: null, recordedTotal: d(0), projectedTotal: d(44900), projectedUsd: d("9.99"), recordedUsd: d(0), unconvertedCharges: [] },
];
const months = buildMonths(statements, today);
const [november, december, january, february] = months;
const overview = { current: november!, future: [december!, january!, february!], history: [], historyNextBefore: null, overdue: { months: new Map(), total: d(0), totalUsd: d(0) }, hasLaterCommitments: false, toReview: [], subscriptionNames: { s1: "Servicio" } };

describe("month model", () => {
  it("writes dates, due dates and states for the new interface", () => {
    expect(weekdayDate("2026-12-02", today)).toBe("Mié 2 dic");
    expect([relativeDays("2026-11-27", today), relativeDays("2026-11-28", today), relativeDays("2026-11-26", today), relativeDays("2026-12-02", today), relativeDays("2026-11-20", today)]).toEqual(["hoy", "mañana", "ayer", "en 5 días", "hace 7 días"]);
    expect(monthDueDate(december!)).toBe("2026-12-02");
    expect(monthDueDate(november!)).toBe("2026-11-02");
    expect(monthDueDate(buildMonths([], today)[0]!)).toBeNull();
    expect([november, december, january, february].map((month) => monthChip(month!).label)).toEqual(["Pagado", "Por pagar", "Abierto", "Estimado"]);
    expect(monthChip({ status: "overdue" })).toEqual({ variant: "danger", label: "Vencido" });
    expect(monthChip({ status: null }).label).toBe("Sin extractos");
    expect([monthStateDetail(december!, today), monthStateDetail(january!, today), monthStateDetail(november!, today)]).toEqual(["2 dic", "corta 15 dic", null]);
  });

  it("gives each statement its tag and its payment actions", () => {
    const [, v2, m2, v3, virtual] = statements;
    expect([statementChip(v2!, today), statementChip(m2!, today), statementChip(v3!, today), statementChip(virtual!, today), statementChip(statements[0]!, today)].map((chip) => chip.label))
      .toEqual(["Vence en 5 días", "Por pagar", "Abierto", "Estimado", "Pagado"]);
    expect(statementChip({ ...v2!, dueDate: "2026-11-27" }, today).label).toBe("Vence hoy");
    expect(statementChip({ ...v2!, dueDate: "2026-11-28" }, today).label).toBe("Vence mañana");
    expect(statementChip({ ...v2!, dueDate: "2026-11-20" }, today).label).toBe("Vencido");
    expect([canRegisterPayment(v2!, today), canRegisterPayment(v3!, today), canRegisterPayment(statements[0]!, today), canRegisterPayment(virtual!, today)]).toEqual([true, false, false, false]);
    expect(paymentMarks(m2!)).toEqual([{ currency: "COP", paid: false }, { currency: "USD", paid: false }]);
    expect(paymentMarks(statements[0]!)).toEqual([{ currency: "COP", paid: true }]);
  });

  it("splits statements, concepts and categories as the month shows them", () => {
    const identities = cards.map(({ id, name, last4, color }) => ({ id, name, last4, color }));
    expect(groupMonthStatements(december!, identities, today).cut.map(({ statement }) => statement.id)).toEqual(["m2", "v2"]);
    const jan = groupMonthStatements(january!, identities, today);
    expect([jan.cut.length, jan.open.length, jan.virtual.length]).toEqual([0, 1, 0]);
    expect(projectedSubscriptions(january!).count).toBe(1);
    const breakdown = monthBreakdown(december!.statements);
    expect(conceptRows(breakdown).map((row) => [row.label, row.amount.toString(), row.estimated])).toEqual([
      ["Cuotas", "300000", false], ["Compras", "85000", false], ["Suscripciones", "44900", false], ["Intereses", "20000", true], ["Devoluciones", "-20000", false],
    ]);
    const categories = categoryRows(breakdown, [{ id: "hogar", name: "Hogar" }, { id: "salud", name: "Salud" }], december!.statements);
    expect(categories.rows.map((row) => [row.name, row.share])).toEqual([["Hogar", 100], ["Salud", 28]]);
    expect(categories.uncategorized).toEqual({ amount: d(44900), count: 3 });
  });

  it("frames Inicio around the next payment month", () => {
    const identities = cards.map(({ id, name, last4, color }) => ({ id, name, last4, color }));
    const columns = homeMonthColumns({ months, cards: identities, highlighted: "2026-12", today, href: (month) => `/m/${month}` });
    expect(columns.map((column) => [column.label, column.caption, column.current ?? false])).toEqual([
      ["Nov", "Pagado", false], ["Dic", "Pagas el 2", true], ["Ene", "Abierto", false], ["Feb", "Estimado", false],
    ]);
    expect(columns[2]!.segments.every((segment) => segment.estimated)).toBe(true);
    expect(columns[1]!.segments.some((segment) => segment.estimated)).toBe(false);
    expect(homeMonthRows(months, "2026-12").map((month) => month.month)).toEqual(["2026-12", "2027-01", "2027-02", "2026-11"]);
    expect(homeMonthRows(months, "2030-01").map((month) => month.month)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});

describe("Inicio", () => {
  const home = (extra: Partial<Home> = {}): Home => ({
    overview, cards, activeCards: cards, draftCount: 1,
    nextPayment: { month: "2026-12", dueDate: "2026-12-02", days: 5, cop: d(916740), usd: d("25.62"), estimated: true, statements: [
      { statementId: "v2", cardId: "visa", cutoffDate: "2026-11-15", dueDate: "2026-12-02", month: "2026-12", cop: d(429900), usd: d(0), estimated: true },
      { statementId: "m2", cardId: "master", cutoffDate: "2026-11-25", dueDate: "2026-12-10", month: "2026-12", cop: d(486840), usd: d("25.62"), estimated: false },
    ] },
    creditUsed: { cop: d(2000000), usd: d("40.62"), fxEstimated: false },
    attention: [{ kind: "drafts", count: 1 }, { kind: "reconcile", cardId: "visa", cutoffDate: "2026-11-15", dueDate: "2026-12-02" }],
    ...extra,
  }) as Home;

  it("leads with the next payment, Cupo usado per currency and what needs attention, without a primary action", () => {
    const html = renderToStaticMarkup(<HomeView home={home()} today={today} />);
    expect(html).toContain("Viernes 27 de noviembre");
    expect(html).toContain("Próximo pago · Mié 2 dic · en 5 días");
    expect(html).toContain("$916.740");
    expect(html).toContain("y US$ 25,62");
    expect(html).toContain("Estimado");
    expect(html).toContain("Cupo usado");
    expect(html).toContain("$2.000.000");
    expect(html).toContain("y US$ 40,62");
    expect(html).not.toContain("Deuda total");
    expect(html).toContain("1 movimiento por confirmar");
    expect(html).toContain("Extracto de noviembre");
    expect(html).toContain('href="/v2/tarjetas/visa/extractos/2026-11-15/pago"');
    expect(html).toContain('href="/v2/tarjetas/visa/extractos/2026-11-15/conciliar"');
    expect(html).toContain('href="/v2/meses"');
    expect(html).not.toContain("ui:bg-primary ui:text-on-primary");
  });

  it("shows the current month without statements when nothing is due, and the first card when there are none", () => {
    const empty = buildMonths([], today)[0]!;
    const html = renderToStaticMarkup(<HomeView home={home({ nextPayment: null, attention: [], overview: { ...overview, current: empty, future: [] } })} today={today} />);
    expect(html).toContain("Sin extractos");
    expect(html).not.toContain("Para atender");
    expect(renderToStaticMarkup(<HomeView home={home({ cards: [], activeCards: [] })} today={today} />)).toContain("Agrega tu primera tarjeta");
  });
});

describe("Mes", () => {
  const page = (month: typeof december, extra: Partial<MonthPage> = {}): MonthPage => ({
    month: month!, previous: months.find((item) => item.month < month!.month && item.statements.length > 0), neighbors: { previous: "2026-11", next: "2027-01" },
    overdue: overview.overdue, toReview: [], subscriptionNames: { s1: "Servicio" }, cards, categories: [{ id: "hogar", name: "Hogar", icon: null }, { id: "salud", name: "Salud", icon: null }],
    purchases: d(0), savings: new Map([["v2", { COP: d(97747) }]]), breakdown: monthBreakdown(month!.statements),
    usdBreakdown: month!.totalUsd.isZero() ? null : monthBreakdown(month!.statements, "USD"), comparison: monthComparison(month, months.find((item) => item.month < month!.month)), ...extra,
  }) as MonthPage;

  it("shows a closed month with its statements, payment actions, concepts and categories", () => {
    const html = renderToStaticMarkup(<MonthView page={page(december)} today={today} />);
    expect(html).toContain("Diciembre 2026");
    expect(html).toContain("Por pagar");
    expect(html).toContain("Pagas el mié 2 dic · en 5 días");
    expect(html).toContain("Deuda total");
    expect(html).toContain("Vs. noviembre");
    expect(html).toContain("Vence en 5 días");
    expect(html).toContain("· pagas el 2 dic");
    expect(html).toContain("Ahorro $97.747");
    expect(html).toContain('href="/v2/tarjetas/visa/extractos/2026-11-15/pago"');
    expect(html).toContain('aria-label="Más acciones del extracto Visa · corte 15 nov"');
    expect(html).toContain("-$20.000");
    expect(html).toContain("Abonos registrados");
    expect(html).toContain("Hogar");
    expect(html).toContain("Sin categoría");
    expect(html).toContain("Dólares");
    expect(html).toContain('aria-label="Mes anterior: Noviembre 2026"');
  });

  it("shows registered and expected amounts in a month with open statements, without payment actions", () => {
    const html = renderToStaticMarkup(<MonthView page={page(january)} today={today} />);
    expect(html).toContain("aún puede crecer");
    expect(html).toContain("Registrado");
    expect(html).toContain("Previsto");
    expect(html).toContain("1 suscripción");
    expect(html).toContain("Mes en curso");
    expect(html).toContain("Ver tarjeta");
    expect(html).toMatch(/Corta el \d+ dic · pagas el \d+ ene 2027/);
    expect(html).not.toContain("Registrar pago");
    expect(html).not.toContain("Deuda total");
  });

  it("shows an estimated month with statements that do not exist yet and no actions", () => {
    const html = renderToStaticMarkup(<MonthView page={page(february)} today={today} />);
    expect(html).toContain("Total estimado · pagas el mar 2 feb 2027");
    expect(html).toContain("· pagas el 2 feb 2027 · aún no existe");
    expect(html).toContain("US$ 9,99");
    expect(html).not.toContain("Registrar pago");
    expect(html).not.toContain("Ver extracto");
    expect(html).not.toContain("Por categoría");
  });

  it("keeps the overdue alert, the missing TRM and the balance in favor", () => {
    const negative = { ...december!, total: d(-5000), complete: false, unconvertedCharges: [{ subscriptionId: "s1", date: "2026-12-05", amountUsd: d("9.99") }] };
    const html = renderToStaticMarkup(<MonthView page={page(negative, { month: { ...negative, kind: "current" }, overdue: { months: new Map([["2026-10", []]]), total: d(50000), totalUsd: d(0) } })} today={today} />);
    expect(html).toContain("Extractos vencidos");
    expect(html).toContain("$50.000 sin marcar como pagados");
    expect(html).toContain("Falta la TRM");
    expect(html).toContain("Servicio 5 dic: US$ 9,99");
    expect(html).toContain("Saldo a favor");
  });
});

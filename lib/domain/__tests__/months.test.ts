import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { availablePaymentMonths, buildMonths, cardCompositionPercentages, confirmedPaymentTotal, monthOpenGrowth, historyMonthCapacity, historyMonthNextBlock, historyMonthPage, monthBreakdown, monthComparison, monthDateBounds, parsePaymentMonth, overdueStatements, paymentMonth, previousPaymentMonth, projectStatements, projectSubscriptionCharges, purchaseMonthSpending, selectMonthStatementScope, statementKnownTotal, type MonthStatement } from "../months";
import { statementPeriod } from "../statements";
import { formatSpendingComparison } from "../../format";

describe("confirmed payment total", () => {
  it("adds only real statements marked as paid, so pending + confirmed + projected equals the month total", () => {
    const base = { cutoffDate: "2026-10-15", dueDate: "2026-11-02", unconvertedCharges: [] };
    const [month] = buildMonths([
      { ...base, cardId: "a", origin: "real", paidAt: "2026-11-01", recordedTotal: new Decimal(410000), projectedTotal: new Decimal(0) },
      { ...base, cardId: "b", origin: "real", paidAt: null, cutoffDate: "2026-11-25", dueDate: "2026-11-28", recordedTotal: new Decimal(397000), projectedTotal: new Decimal(45000) },
      { ...base, cardId: "c", origin: "virtual", paidAt: null, recordedTotal: new Decimal(0), projectedTotal: new Decimal(18900) },
    ], "2026-11-15");
    const confirmed = confirmedPaymentTotal(month!);
    expect(confirmed.toString()).toBe("410000");
    expect(confirmed.plus(month!.pendingConfirmation).plus(month!.projected).eq(month!.total)).toBe(true);
    expect(confirmedPaymentTotal(buildMonths([], "2026-11-15")[0]!).isZero()).toBe(true);
    expect(monthOpenGrowth(month!).toString()).toBe("460900");
    expect(month!.billed.plus(monthOpenGrowth(month!)).eq(month!.total)).toBe(true);
  });
});

describe("detail month navigation", () => {
  it("keeps purchase-month spending separate and provides inclusive calendar bounds", () => {
    expect(monthDateBounds("2024-02")).toEqual({ first: "2024-02-01", last: "2024-02-29" });
    expect(purchaseMonthSpending([
      { date: "2024-02-10", type: "purchase", amountCop: new Decimal(600) },
      { date: "2024-02-11", type: "refund", amountCop: new Decimal(50) },
      { date: "2024-03-01", type: "purchase", amountCop: new Decimal(900) },
    ], "2024-02").toString()).toBe("550");
    expect(statementKnownTotal({ recordedTotal: new Decimal(100), projectedTotal: new Decimal(30) }).toString()).toBe("130");
  });
  it("accepts only valid calendar months", () => {
    expect(parsePaymentMonth("2026-11")).toBe("2026-11");
    expect(previousPaymentMonth("2026-01")).toBe("2025-12");
    expect(previousPaymentMonth("0001-01")).toBeNull();
    for (const value of ["2026-00", "2026-13", "0000-01", "2026-1", "2026-11-01", "x"]) {
      expect(parsePaymentMonth(value)).toBeNull();
    }
  });

  it("retains direct historical months, current month and only available future months within the horizon", () => {
    expect(availablePaymentMonths("2026-11-14", ["2020-03-05", "2026-09-02", "2026-09-10", "2028-01-02"], ["2027-01", "2027-11", "2027-12"]))
      .toEqual(["2020-03", "2026-09", "2026-11", "2027-01", "2027-11"]);
  });
});

describe("paymentMonth", () => {
  it("uses the due date rather than the cutoff month", () => {
    expect(paymentMonth("2026-11-05")).toBe("2026-11");
    expect(paymentMonth("2026-11-02")).toBe("2026-11");
    expect(paymentMonth("2026-11-30")).toBe("2026-11");
  });

  it("rejects invalid dates", () => {
    expect(() => paymentMonth("2026-02-29")).toThrow();
  });

  it("assigns cutoff 31/payment 5 and cutoff 15/payment 2 to November", () => {
    expect(paymentMonth(statementPeriod({ cutoffDay: 31, paymentDay: 5 }, "2026-10-31").dueDate)).toBe("2026-11");
    expect(paymentMonth(statementPeriod({ cutoffDay: 15, paymentDay: 2 }, "2026-10-15").dueDate)).toBe("2026-11");
    expect(statementPeriod({ cutoffDay: 15, paymentDay: 30 }, "2026-11-15").dueDate).toBe("2026-11-30");
  });
});

describe("historyMonthPage", () => {
  it("uses twelve months per requested history block and rejects invalid requests", () => {
    expect(historyMonthCapacity("2")).toBe(24);
    expect(historyMonthCapacity(undefined)).toBe(12);
    expect(historyMonthCapacity("0")).toBe(12);
    expect(historyMonthCapacity("2.5")).toBe(12);
    expect(historyMonthCapacity("99999999999999999999")).toBe(12);
    expect(historyMonthNextBlock("2")).toBe("3");
  });
  it("paginates distinct months without counting multiple statements twice", () => {
    const dueDates = ["2026-10-02", "2026-10-05", "2026-09-02", "2026-08-02", "2026-07-02", "2026-11-02"];
    expect(historyMonthPage(dueDates, "2026-11-14", 2)).toEqual({ months: ["2026-10", "2026-09"], nextBefore: "2026-09" });
    expect(historyMonthPage(dueDates, "2026-11-14", 2, "2026-09")).toEqual({ months: ["2026-08", "2026-07"], nextBefore: null });
  });

  it("returns an empty page without a cursor when there is no history", () => {
    expect(historyMonthPage([], "2026-11-14", 12)).toEqual({ months: [], nextBefore: null });
  });

  it("rejects invalid page sizes and month cursors", () => {
    expect(() => historyMonthPage([], "2026-11-14", 0)).toThrow();
    expect(() => historyMonthPage([], "2026-11-14", 12, "2026-13")).toThrow();
  });
});

describe("selectMonthStatementScope", () => {
  it("keeps selected history, every older overdue statement and all future metadata", () => {
    const make = (id: string, dueDate: string, paidAt: string | null = "paid") => ({
      id, cardId: "a", periodStart: "2024-01-01", cutoffDate: "2024-01-15", dueDate, paidAt,
    });
    const result = selectMonthStatementScope([
      make("selected", "2026-10-02"), make("other-paid", "2026-09-02"),
      make("overdue", "2026-08-02", null), make("current", "2026-11-20", null),
      make("future", "2028-02-02", null),
    ], "2026-11-14", 1);
    expect(result.history.months).toEqual(["2026-10"]);
    expect(result.statements.map((item) => item.id)).toEqual(["selected", "overdue", "current", "future"]);
    expect(result.history.nextBefore).toBe("2026-10");
  });
});

describe("buildMonths", () => {
  const statement: MonthStatement = {
    cardId: "visa",
    origin: "real",
    cutoffDate: "2026-11-10",
    dueDate: "2026-11-20",
    paidAt: null,
    recordedTotal: new Decimal("500000"),
    projectedTotal: new Decimal(0),
    unconvertedCharges: [],
  };

  it("separates billed, open and projected amounts without subtracting payments", () => {
    const [month] = buildMonths([
      statement,
      { ...statement, cardId: "mastercard", cutoffDate: "2026-11-25", recordedTotal: new Decimal("100000"), projectedTotal: new Decimal("20000"), paidAt: "2026-11-01" },
    ], "2026-11-13");
    expect(month).toBeDefined();
    if (!month) throw new Error("Falta el mes actual");
    expect(month.total.toString()).toBe("620000");
    expect(month.billed.toString()).toBe("500000");
    expect(month.openRecorded.toString()).toBe("100000");
    expect(month.projected.toString()).toBe("20000");
    expect(month.pendingConfirmation.toString()).toBe("500000");
    expect(month.status).toBe("pending");
  });

  it("preserves an empty current month and excludes empty past months", () => {
    const months = buildMonths([], "2026-11-13");
    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ month: "2026-11", kind: "current", status: null });
  });

  it("prioritizes overdue, keeps paid historical months and leaves a real statement not yet cut open (D65)", () => {
    const months = buildMonths([
      { ...statement, dueDate: "2026-10-05", cutoffDate: "2026-09-30" },
      { ...statement, dueDate: "2026-10-06", cutoffDate: "2026-09-30", paidAt: "2026-10-01" },
      { ...statement, dueDate: "2026-12-05", cutoffDate: "2026-11-30", paidAt: "2026-11-01" },
      { ...statement, dueDate: "2026-09-05", cutoffDate: "2026-08-31", paidAt: "2026-09-01" },
    ], "2026-11-13");
    expect(months.map(({ month, status }) => [month, status])).toEqual([
      ["2026-09", "paid"], ["2026-10", "overdue"], ["2026-11", null], ["2026-12", "open"],
    ]);
  });

  it("keeps unconverted charges distinct from known COP and marks a month with only virtual statements estimated (D65)", () => {
    const [month] = buildMonths([{
      ...statement,
      origin: "virtual",
      cutoffDate: "2026-11-25",
      recordedTotal: new Decimal(0),
      unconvertedCharges: [{ subscriptionId: "sub", date: "2026-11-20", amountUsd: new Decimal("15.99") }],
    }], "2026-11-13");
    expect(month).toBeDefined();
    if (!month) throw new Error("Falta el mes actual");
    expect(month).toMatchObject({ complete: false, status: "estimated" });
    expect(month.total.isZero()).toBe(true);
    expect(month.unconvertedCharges[0]?.amountUsd.toString()).toBe("15.99");
  });

  it("does not reduce confirmation pending for a partial payment or a bank reference total", () => {
    const charges = [
      { id: "purchase", origin: "real" as const, concept: "single_purchases" as const, categoryId: null, amountCop: new Decimal(500000) },
      { id: "payment", origin: "real" as const, concept: "payments" as const, categoryId: null, amountCop: new Decimal(200000) },
    ];
    const unpaid = { ...statement, charges, realTotal: new Decimal(900000) };
    const paid = { ...unpaid, paidAt: "2026-11-13" };
    const unpaidMonth = buildMonths([unpaid], "2026-11-13")[0];
    const paidMonth = buildMonths([paid], "2026-11-13")[0];
    expect(unpaidMonth?.pendingConfirmation.toString()).toBe("500000");
    expect(paidMonth?.pendingConfirmation.toString()).toBe("0");
    expect(unpaidMonth?.total.toString()).toBe("500000");
    expect(paidMonth?.total.toString()).toBe("500000");
    expect(paidMonth?.status).toBe("paid");
  });

  it("provides card totals and statement states without losing negative subtotals", () => {
    const [month] = buildMonths([
      { ...statement, id: "a", recordedTotal: new Decimal(100) },
      { ...statement, id: "b", cardId: "mastercard", recordedTotal: new Decimal(-20), dueDate: "2026-11-10" },
    ], "2026-11-13");
    expect(month?.cards.map((card) => [card.cardId, card.total.toString()])).toEqual([["visa", "100"], ["mastercard", "-20"]]);
    expect(month?.cards[1]?.statements[0]?.status).toBe("overdue");
    expect(month?.canUseProportionalBar).toBe(false);
  });

  it("rounds valid card composition to exactly 100 percent", () => {
    const [month] = buildMonths([
      { ...statement, cardId: "a", recordedTotal: new Decimal(1) },
      { ...statement, cardId: "b", recordedTotal: new Decimal(1) },
      { ...statement, cardId: "c", recordedTotal: new Decimal(1) },
    ], "2026-11-13");
    if (!month) throw new Error("Falta el mes");
    expect(cardCompositionPercentages(month)?.map((item) => item.percent)).toEqual([34, 33, 33]);
  });

  it("preserves zero shares and allocates rounding to the largest remainder", () => {
    const [month] = buildMonths([
      { ...statement, cardId: "a", recordedTotal: new Decimal("999999999999.99") },
      { ...statement, cardId: "b", recordedTotal: new Decimal("499999999999.99") },
      { ...statement, cardId: "c", recordedTotal: new Decimal(0) },
    ], "2026-11-13");
    if (!month) throw new Error("Falta el mes");
    expect(cardCompositionPercentages(month)).toEqual([
      { cardId: "a", percent: 67 },
      { cardId: "b", percent: 33 },
      { cardId: "c", percent: 0 },
    ]);
  });

  it("returns no proportional composition for zero or negative totals or negative cards", () => {
    for (const amounts of [[0], [-1], [10, -1]]) {
      const [month] = buildMonths(amounts.map((amount, index) => ({
        ...statement, cardId: String(index), recordedTotal: new Decimal(amount),
      })), "2026-11-13");
      if (!month) throw new Error("Falta el mes");
      expect(cardCompositionPercentages(month)).toBeNull();
    }
  });
});

describe("estado de los meses (D65)", () => {
  // Cards with cutoff on the 15th and payment on the 2nd, on 22 November 2026.
  const today = "2026-11-22";
  const real = (cardId: string, cutoffDate: string, dueDate: string, extra: Partial<MonthStatement> = {}): MonthStatement => ({
    id: `${cardId}-${cutoffDate}`, cardId, origin: "real", cutoffDate, dueDate, paidAt: null,
    recordedTotal: new Decimal(100), projectedTotal: new Decimal(0), unconvertedCharges: [], ...extra,
  });
  const virtual = (cardId: string, cutoffDate: string, dueDate: string): MonthStatement => ({ ...real(cardId, cutoffDate, dueDate), id: undefined, origin: "virtual", recordedTotal: new Decimal(0), projectedTotal: new Decimal(80) });
  const status = (statements: MonthStatement[], month: string) => buildMonths(statements, today).find((item) => item.month === month)?.status;

  it("reads each month from its statements: December to pay, January open, February estimated", () => {
    const months = buildMonths([
      real("visa", "2026-10-15", "2026-11-02", { paidAt: "2026-11-01" }),
      real("visa", "2026-11-15", "2026-12-02"),
      real("visa", "2026-12-15", "2027-01-02"),
      virtual("visa", "2027-01-15", "2027-02-02"),
    ], today);
    expect(months.map(({ month, kind, status }) => [month, kind, status])).toEqual([
      ["2026-11", "current", "paid"], ["2026-12", "future", "pending"], ["2027-01", "future", "open"], ["2027-02", "future", "estimated"],
    ]);
    const [november, december, january] = months;
    expect(monthComparison(december, november)).toMatchObject({ kind: "comparable", diff: new Decimal(0) });
    expect(monthComparison(january, december).kind).toBe("unavailable");
  });

  it("puts to pay before open, and open before estimated, within one month", () => {
    expect(status([real("visa", "2026-11-15", "2026-12-02"), real("master", "2026-11-25", "2026-12-10")], "2026-12")).toBe("pending");
    expect(status([real("visa", "2026-12-15", "2027-01-02"), virtual("master", "2026-12-25", "2027-01-10")], "2027-01")).toBe("open");
    // A statement not yet cut stays open even when it is marked paid.
    expect(status([real("visa", "2026-12-15", "2027-01-02", { paidAt: "2026-11-20" })], "2027-01")).toBe("open");
  });

  it("puts overdue first and pays a month only when every statement is real, cut and marked", () => {
    expect(status([real("visa", "2026-10-15", "2026-11-02"), real("master", "2026-11-15", "2026-11-30", { paidAt: "x" })], "2026-11")).toBe("overdue");
    expect(status([real("visa", "2026-11-15", "2026-12-02", { paidAt: "x" }), real("master", "2026-11-18", "2026-12-05", { paidAt: "x" })], "2026-12")).toBe("paid");
    expect(status([real("visa", "2026-11-15", "2026-12-02", { paidAt: "x" }), virtual("master", "2026-11-25", "2026-12-10")], "2026-12")).toBe("estimated");
  });

  it("keeps the current month without statements and does not compare a later month with projections", () => {
    expect(buildMonths([], today)[0]).toMatchObject({ month: "2026-11", kind: "current", status: null });
    const months = buildMonths([
      real("visa", "2026-10-15", "2026-11-02", { paidAt: "x" }),
      real("visa", "2026-11-15", "2026-12-02", { projectedTotal: new Decimal(20) }),
    ], today);
    expect(months[1]?.status).toBe("pending");
    expect(monthComparison(months[1], months[0]).kind).toBe("unavailable");
  });
});

describe("projectSubscriptionCharges", () => {
  const subscription = {
    startDate: "2023-01-01",
    frequency: "monthly" as const,
    billingDay: 31,
    status: "active" as const,
    cardArchived: false,
  };

  it("includes today and clamps billing days in leap and non-leap February", () => {
    expect(projectSubscriptionCharges(subscription, "2023-02-28", "2023-03-31")).toEqual(["2023-02-28", "2023-03-31"]);
    expect(projectSubscriptionCharges(subscription, "2024-02-01", "2024-02-29")).toEqual(["2024-02-29"]);
  });

  it("excludes paused, cancelled and archived cards", () => {
    for (const candidate of [
      { ...subscription, status: "paused" as const },
      { ...subscription, status: "cancelled" as const },
      { ...subscription, cardArchived: true },
    ]) {
      expect(projectSubscriptionCharges(candidate, "2024-01-01", "2024-12-31")).toEqual([]);
    }
  });

  it("includes the trial end date and respects annual recurrence and start date", () => {
    expect(projectSubscriptionCharges({
      ...subscription,
      startDate: "2024-02-01",
      frequency: "yearly",
      trialEndsAt: "2025-02-28",
    }, "2023-01-01", "2026-12-31")).toEqual(["2025-02-28", "2026-02-28"]);
  });

  it("matches the cron annual leap-day case", () => {
    expect(projectSubscriptionCharges({
      ...subscription, startDate: "2027-02-28", frequency: "yearly", billingDay: 29,
    }, "2028-02-01", "2028-03-31")).toEqual(["2028-02-29"]);
  });
});

describe("saldos por moneda (D33)", () => {
  const card = { id: "visa", cutoffDay: 15, paymentDay: 2, archived: false, handlingFee: new Decimal(0) };
  const saved = { id: "s", cardId: "visa", periodStart: "2026-10-16", cutoffDate: "2026-11-15", dueDate: "2026-12-02", paidAt: null };
  const input = {
    cards: [card], subscriptions: [], today: "2026-12-01", fxRate: new Decimal(4000), statements: [saved],
    movements: [
      { id: "cop", statementId: "s", type: "purchase" as const, amountCop: new Decimal("100000"), amount: new Decimal("100000"), currency: "COP" as const, installmentsCount: 1, categoryId: "food", date: "2026-11-01" },
      { id: "usd", statementId: "s", type: "purchase" as const, amountCop: new Decimal("32880"), amount: new Decimal("8.22"), currency: "USD" as const, fxRate: new Decimal(4000), installmentsCount: 1, categoryId: "apps", date: "2026-11-02" },
    ],
    installments: [{ id: "i", statementId: "s", categoryId: "apps", totalCop: new Decimal("4000"), total: new Decimal("1"), currency: "USD" as const }],
  };

  it("separa pesos y dólares y conserva el equivalente COP solo como referencia", () => {
    const [statement] = projectStatements(input).statements;
    expect(statement?.recordedTotal.toString()).toBe("100000");
    expect(statement?.recordedUsd?.toString()).toBe("9.22");
    expect(statement?.usdEquivalentCop?.toString()).toBe("36880");
    const month = buildMonths(projectStatements(input).statements, input.today).find((m) => m.month === "2026-12")!;
    expect(month.total.toString()).toBe("100000");
    expect(month.totalUsd.toString()).toBe("9.22");
    expect(monthBreakdown(month.statements, "USD").total.toString()).toBe("9.22");
    expect(monthBreakdown(month.statements, "USD").categories.get("apps")?.toString()).toBe("9.22");
    expect(monthBreakdown(month.statements).total.eq(month.total)).toBe(true);
  });

  it("con los dólares pagados con pesos, el mes usa los pesos pagados y la referencia por lo que falta (D56)", () => {
    const paid = projectStatements({ ...input, statements: [{ ...saved, usdPaidWithPesos: [{ usd: new Decimal("9.22"), cop: new Decimal("38000") }] }] });
    expect(paid.statements[0]?.usdEquivalentCop?.toString()).toBe("38000");
    const month = buildMonths(paid.statements, input.today).find((m) => m.month === "2026-12")!;
    expect(month.usdEquivalentCop.toString()).toBe("38000");
    // Half paid: 4.61 dollars at the pesos paid and 4.61 at the reference of 4.000.
    const partial = projectStatements({ ...input, statements: [{ ...saved, usdPaidWithPesos: [{ usd: new Decimal("4.61"), cop: new Decimal("19000") }] }] });
    expect(partial.statements[0]?.usdEquivalentCop?.toString()).toBe("37440");
    expect(projectStatements({ ...input, statements: [{ ...saved, usdPaidWithPesos: [] }] }).statements[0]?.usdEquivalentCop?.toString()).toBe("36880");
  });

  it("marcar pagado el saldo en pesos no marca el de dólares", () => {
    const projected = projectStatements({ ...input, statements: [{ ...saved, paidAt: null, paidByCurrency: { COP: "2026-12-01T05:00:00Z", USD: null } }] });
    const [statement] = projected.statements;
    expect(statement?.paidAt).toBeNull();
    const month = buildMonths(projected.statements, input.today).find((m) => m.month === "2026-12")!;
    expect(month.status).toBe("pending");
    expect(month.pendingConfirmation.isZero()).toBe(true);
    expect(month.pendingConfirmationUsd.toString()).toBe("9.22");
    expect(confirmedPaymentTotal(month).toString()).toBe("100000");
    const both = projectStatements({ ...input, statements: [{ ...saved, paidAt: null, paidByCurrency: { COP: "2026-12-01T05:00:00Z", USD: "2026-12-02T05:00:00Z" } }] });
    expect(both.statements[0]?.paidAt).toBe("2026-12-02T05:00:00Z");
  });

  it("un extracto solo en pesos queda pagado con la marca en pesos", () => {
    const projected = projectStatements({ ...input, installments: [], movements: [input.movements[0]!], statements: [{ ...saved, paidAt: null, paidByCurrency: { COP: "2026-12-01T05:00:00Z", USD: null } }] });
    expect(projected.statements[0]?.paidAt).toBe("2026-12-01T05:00:00Z");
  });

  it("un mes solo en dólares no presenta $0 como lo que se paga", () => {
    const projected = projectStatements({ ...input, movements: [input.movements[1]!], installments: [] });
    const month = buildMonths(projected.statements, input.today).find((m) => m.month === "2026-12")!;
    expect(month.total.isZero()).toBe(true);
    expect(month.totalUsd.toString()).toBe("8.22");
    expect(month.pendingConfirmationUsd.toString()).toBe("8.22");
  });

  it("calcula la deuda total por moneda con el capital pendiente del extracto", () => {
    const projected = projectStatements({ ...input, statements: [{ ...saved, pendingPrincipal: { COP: new Decimal("2666939.29"), USD: new Decimal("145.04") } }] });
    expect(projected.statements[0]?.debt?.COP.toString()).toBe("2766939.29");
    expect(projected.statements[0]?.debt?.USD.toString()).toBe("154.26");
    const month = buildMonths(projected.statements, input.today).find((m) => m.month === "2026-12")!;
    expect(month.debt?.USD.toString()).toBe("154.26");
    expect(buildMonths(projectStatements(input).statements, input.today).find((m) => m.month === "2026-12")?.debt).toBeNull();
    const pesosOnly = projectStatements({ ...input, statements: [{ ...saved, pendingPrincipal: { COP: new Decimal("1000") } }] });
    expect(pesosOnly.statements[0]?.debt?.USD.toString()).toBe("9.22");
    const dollarsOnly = projectStatements({ ...input, statements: [{ ...saved, pendingPrincipal: { USD: new Decimal("1") } }] });
    expect(dollarsOnly.statements[0]?.debt?.COP.toString()).toBe("100000");
  });

  it("suma los vencidos por moneda y compara dólares aparte", () => {
    const projected = projectStatements({ ...input, today: "2026-12-10", statements: [{ ...saved, paidAt: null, paidByCurrency: { COP: "2026-12-01T05:00:00Z", USD: null } }] });
    const overdue = overdueStatements(projected.statements, "2027-01-10");
    expect(overdue.total.isZero()).toBe(true);
    expect(overdue.totalUsd.toString()).toBe("9.22");
    const usdPaid = projectStatements({ ...input, statements: [{ ...saved, paidAt: null, paidByCurrency: { COP: null, USD: "2026-12-01T05:00:00Z" } }] });
    expect(overdueStatements(usdPaid.statements, "2027-01-10")).toMatchObject({ total: new Decimal("100000"), totalUsd: new Decimal(0) });
    const base = { cardId: "visa", origin: "real" as const, unconvertedCharges: [], projectedTotal: new Decimal(0), recordedTotal: new Decimal(100), paidAt: "yes" };
    const months = buildMonths([
      { ...base, cutoffDate: "2026-09-15", dueDate: "2026-10-02", recordedUsd: new Decimal(10) },
      { ...base, cutoffDate: "2026-10-15", dueDate: "2026-11-02", recordedUsd: new Decimal(15) },
    ], "2026-11-20");
    expect(monthComparison(months[1], months[0])).toMatchObject({ kind: "comparable" });
    const comparison = monthComparison(months[1], months[0]);
    expect(comparison.kind === "comparable" && comparison.usd?.diff.toString()).toBe("5");
    const pesos = buildMonths([{ ...base, cutoffDate: "2026-09-15", dueDate: "2026-10-02" }, { ...base, cutoffDate: "2026-10-15", dueDate: "2026-11-02" }], "2026-11-20");
    const onlyPesos = monthComparison(pesos[1], pesos[0]);
    expect(onlyPesos.kind === "comparable" && onlyPesos.usd).toBeNull();
  });
});

describe("suscripciones diferidas (R8, D35)", () => {
  const card = { id: "visa", cutoffDay: 15, paymentDay: 2, archived: false, handlingFee: new Decimal(0), purchaseRateEa: new Decimal("0.2899"), amortizationMethod: "fixed_principal" as const, interestMode: "on_balance" as const };
  const chatgpt = { id: "gpt", cardId: "visa", categoryId: "apps", amount: new Decimal("12.99"), currency: "USD" as const, startDate: "2026-01-01", frequency: "monthly" as const, billingDay: 20, status: "active" as const, installmentsCount: 36 };
  const input = { cards: [card], statements: [], movements: [], installments: [], subscriptions: [chatgpt], today: "2026-11-19", fxRate: new Decimal(4000) };

  it("acumula una cuota por cobro previsto y nunca suma el valor completo", () => {
    const months = buildMonths(projectStatements(input).statements, input.today);
    const installments = (month: string) => monthBreakdown(months.find((m) => m.month === month)!.statements, "USD").concepts.installments.toString();
    // Charge of Nov 20 → statement Dec 15 (paid Jan 2); one installment is 12.99 / 36 = 0.36.
    expect(installments("2027-01")).toBe("0.36");
    expect(installments("2027-02")).toBe("0.72");
    expect(installments("2027-03")).toBe("1.08");
    expect(months.find((m) => m.month === "2027-01")?.totalUsd.toString()).toBe("0.36");
    expect(months.find((m) => m.month === "2027-02")?.totalUsd.toString()).toBe("0.99");
    expect(months.every((m) => m.totalUsd.lt("12.99"))).toBe(true);
    const january = months.find((m) => m.month === "2027-01")!;
    expect(monthBreakdown(january.statements, "USD").concepts.installments.toString()).toBe("0.36");
    expect(monthBreakdown(january.statements, "USD").categories.get("apps")?.toString()).toBe("0.36");
    expect(january.usdEquivalentCop.toString()).toBe("1440");
  });

  it("estima los intereses sobre saldo de las cuotas previstas en extractos virtuales", () => {
    const statements = projectStatements(input).statements;
    const february = statements.filter((s) => paymentMonth(s.dueDate) === "2027-02").flatMap((s) => s.charges);
    const interest = february.filter((charge) => charge.concept === "interest");
    // Pending at the start of the Jan 15 period: 12.63 of the Nov 20 charge (the Dec 20 charge is made within it).
    expect(interest.map((charge) => [charge.origin, charge.estimated, charge.currency, charge.amount?.toString()])).toEqual([["projected", true, "USD", "0.27"]]);
    const perInstallment = projectStatements({ ...input, cards: [{ ...card, interestMode: "per_installment" }] }).statements;
    expect(perInstallment.flatMap((s) => s.charges).some((charge) => charge.concept === "interest")).toBe(false);
    expect(perInstallment.filter((s) => paymentMonth(s.dueDate) === "2027-01").flatMap((s) => s.charges)[0]?.amount?.toString()).toBe("0.64");
    expect(perInstallment.filter((s) => paymentMonth(s.dueDate) === "2027-02").flatMap((s) => s.charges).map((c) => c.amount?.toString())).toEqual(["0.63", "0.64"]);
  });

  it("no proyecta intereses estimados si el extracto real ya tiene intereses reales", () => {
    const saved = { id: "s", cardId: "visa", periodStart: "2026-12-16", cutoffDate: "2027-01-15", dueDate: "2027-02-02", paidAt: null };
    const statements = projectStatements({ ...input, statements: [saved], movements: [{ id: "real", statementId: "s", type: "interest", amountCop: new Decimal(1000), amount: new Decimal(1000), currency: "COP", categoryId: null, date: "2027-01-15" }] }).statements;
    expect(statements.find((s) => s.id === "s")?.charges.filter((charge) => charge.concept === "interest").map((charge) => charge.estimated ?? false)).toEqual([false]);
  });

  it("sin TRM conserva los dólares de cada cuota y solo marca su equivalente como faltante", () => {
    const months = buildMonths(projectStatements({ ...input, fxRate: null, cards: [{ ...card, interestMode: "per_installment" }] }).statements, input.today);
    const january = months.find((m) => m.month === "2027-01")!;
    expect(january.totalUsd.toString()).toBe("0.64");
    expect(january.complete).toBe(false);
    expect(january.unconvertedCharges).toEqual([{ subscriptionId: "gpt", date: "2026-11-20", amountUsd: new Decimal("0.64") }]);
  });

  it("proyecta cobros diferidos en pesos, con valores por defecto de la tarjeta y sin TRM en dólares", () => {
    const pesos = { ...chatgpt, id: "cop", currency: "COP" as const, amount: new Decimal("300000"), installmentsCount: 3 };
    const onBalance = projectStatements({ ...input, subscriptions: [pesos] }).statements;
    const february = onBalance.filter((s) => paymentMonth(s.dueDate) === "2027-02");
    expect(february.flatMap((s) => s.charges).filter((c) => c.concept === "interest").map((c) => [c.currency, c.amount?.toString()])).toEqual([["COP", "4288.07"]]);
    expect(february[0]?.projectedTotal.toString()).toBe("204288.07");
    const defaults = projectStatements({ ...input, subscriptions: [pesos], cards: [{ id: "visa", cutoffDay: 15, paymentDay: 2, archived: false, handlingFee: new Decimal(0), interestMode: "on_balance" }] }).statements;
    expect(defaults.filter((s) => paymentMonth(s.dueDate) === "2027-02").flatMap((s) => s.charges).map((c) => c.amount?.toString())).toEqual(["100000", "100000"]);
    const noRate = buildMonths(projectStatements({ ...input, fxRate: null }).statements, input.today).find((m) => m.month === "2027-02")!;
    expect(noRate.totalUsd.toString()).toBe("0.99");
    expect(noRate.complete).toBe(false);
  });

  it("no proyecta las cuotas de un cobro que ya es real", () => {
    const real = { id: "charge", statementId: "s", type: "purchase" as const, source: "subscription" as const, amountCop: new Decimal(51960), amount: new Decimal("12.99"), currency: "USD" as const, installmentsCount: 36, categoryId: "apps", subscriptionId: "gpt", date: "2026-11-20" };
    const saved = { id: "s", cardId: "visa", periodStart: "2026-11-16", cutoffDate: "2026-12-15", dueDate: "2027-01-02", paidAt: null };
    const statements = projectStatements({ ...input, statements: [saved], movements: [real], installments: [{ id: "i1", statementId: "s", categoryId: "apps", totalCop: new Decimal(1440), total: new Decimal("0.36"), currency: "USD" }] }).statements;
    expect(statements.flatMap((s) => s.charges).filter((charge) => charge.date === "2026-11-20" && charge.origin === "projected")).toEqual([]);
    expect(buildMonths(statements, input.today).find((m) => m.month === "2027-01")?.totalUsd.toString()).toBe("0.36");
  });
});

describe("projectStatements", () => {
  const card = { id: "visa", cutoffDay: 25, paymentDay: 28, archived: false, handlingFee: new Decimal(10000) };
  const subscription = {
    id: "sub", cardId: "visa", categoryId: "entertainment", amount: new Decimal(20),
    currency: "USD" as const, startDate: "2026-01-01", frequency: "monthly" as const,
    billingDay: 20, status: "active" as const,
  };
  const base = { cards: [card], statements: [], movements: [], installments: [], subscriptions: [subscription], today: "2026-11-13", fxRate: new Decimal(4000) };

  it("projects current and future months with virtual handling fees", () => {
    const result = projectStatements(base);
    const current = result.statements.find((s) => s.dueDate === "2026-11-28");
    // D33: the USD subscription stays in dollars; only the handling fee is in pesos.
    expect(current?.projectedTotal.toString()).toBe("10000");
    expect(current?.projectedUsd?.toString()).toBe("20");
    expect(current?.usdEquivalentCop?.toString()).toBe("80000");
    expect(current?.charges.map((c) => c.concept)).toEqual(["handling_fees", "subscriptions"]);
    expect(result.statements.filter((s) => paymentMonth(s.dueDate) > "2026-11")).toHaveLength(12);
  });

  it("gives a real charge priority even when its saved statement differs", () => {
    const result = projectStatements({
      ...base,
      statements: [{ id: "old", cardId: "visa", periodStart: "2026-09-16", cutoffDate: "2026-10-15", dueDate: "2026-11-28", paidAt: null }],
      movements: [{ id: "charge", statementId: "old", type: "purchase", source: "subscription", amountCop: new Decimal(75000), installmentsCount: 1, categoryId: "entertainment", subscriptionId: "sub", date: "2026-11-20" }],
    });
    expect(result.statements.find((s) => s.id === "old")?.recordedTotal.toString()).toBe("75000");
    const current = result.statements.filter((s) => s.dueDate === "2026-11-28");
    expect(current.flatMap((s) => s.charges).filter((c) => c.subscriptionId === "sub")).toHaveLength(1);
  });

  it("keeps unknown USD separate, preserves archived real data and detects out-of-range commitments", () => {
    const result = projectStatements({
      ...base, fxRate: null,
      cards: [card, { ...card, id: "archived", archived: true }],
      statements: [{ id: "later", cardId: "archived", periodStart: "2027-12-01", cutoffDate: "2027-12-25", dueDate: "2027-12-28", paidAt: null }],
    });
    expect(result.hasLaterCommitments).toBe(true);
    expect(result.statements.some((s) => s.cardId === "archived")).toBe(false);
    expect(result.statements[0]?.unconvertedCharges[0]?.amountUsd.toString()).toBe("20");
  });

  it("uses saved extract amounts, installments, refunds and excludes payments", () => {
    const result = projectStatements({
      ...base, cards: [{ ...card, handlingFee: new Decimal(0) }], subscriptions: [],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null }],
      movements: [
        { id: "purchase", statementId: "s", type: "purchase", amountCop: new Decimal(1200), installmentsCount: 12, categoryId: "food", date: "2026-11-01" },
        { id: "refund", statementId: "s", type: "refund", amountCop: new Decimal(30), categoryId: "food", date: "2026-11-01" },
        { id: "payment", statementId: "s", type: "payment", amountCop: new Decimal(40), categoryId: null, date: "2026-11-01" },
      ],
      installments: [{ id: "i", statementId: "s", categoryId: "food", totalCop: new Decimal(110) }],
    });
    expect(result.statements[0]?.recordedTotal.toString()).toBe("80");
    expect(monthBreakdown(result.statements).total.toString()).toBe("80");
  });

  describe("intereses sobre saldo (D32)", () => {
    const statement = { id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null };
    const basis = { principal: new Decimal("112965"), balanceAfter: new Decimal("225930"), purchaseDate: "2026-08-01", rateEa: new Decimal("0.2899"), interestFree: false, currency: "COP" as const, fxRate: null };
    const input = { ...base, subscriptions: [], statements: [statement], installments: [{ id: "i", statementId: "s", categoryId: "home", totalCop: new Decimal("112965"), interestBasis: basis }] };

    it("suma la estimación una sola vez al total calculado y la marca como estimada", () => {
      const result = projectStatements({ ...input, cards: [{ ...card, handlingFee: new Decimal(0), interestMode: "on_balance" }] });
      const interest = result.statements[0]?.charges.filter((charge) => charge.concept === "interest");
      expect(interest).toEqual([expect.objectContaining({ estimated: true, origin: "real", categoryId: null })]);
      expect(interest?.[0]?.amountCop?.toString()).toBe("7266.02");
      expect(result.statements[0]?.recordedTotal.toString()).toBe("120231.02");
      expect(monthBreakdown(result.statements).concepts.interest.toString()).toBe("7266.02");
      expect(monthBreakdown(result.statements).estimatedInterest).toBe(true);
    });

    it("el interés real reemplaza al estimado sin duplicarlo", () => {
      const result = projectStatements({ ...input, cards: [{ ...card, handlingFee: new Decimal(0), interestMode: "on_balance" }],
        movements: [{ id: "real", statementId: "s", type: "interest", amountCop: new Decimal("7100.50"), categoryId: null, date: "2026-11-25" }] });
      expect(result.statements[0]?.charges.filter((charge) => charge.concept === "interest").map((charge) => charge.estimated ?? false)).toEqual([false]);
      expect(result.statements[0]?.recordedTotal.toString()).toBe("120065.5");
      expect(monthBreakdown(result.statements).estimatedInterest).toBe(false);
    });

    it("prorratea por días un abono hecho dentro del periodo (R9)", () => {
      const cards = [{ ...card, handlingFee: new Decimal(0), interestMode: "on_balance" as const }];
      // Abono de $225.930 el 10 de noviembre: la cuota se rehízo sobre el saldo reducido y el abono pesa 15 de 31 días.
      const reduced = { ...input, installments: [{ ...input.installments[0]!, interestBasis: { ...basis, balanceAfter: new Decimal(0) } }] };
      const prepaymentBases = [
        { statementId: "s", date: "2026-11-10", basis: { ...basis, principal: new Decimal("225930"), balanceAfter: new Decimal(0) } },
        { statementId: "otro", date: "2026-11-10", basis },
      ];
      const full = projectStatements({ ...input, cards }).statements[0]!.charges.find((charge) => charge.estimated)!.amount!;
      const withoutPrepayment = projectStatements({ ...reduced, cards }).statements[0]!.charges.find((charge) => charge.estimated)!.amount!;
      const prorated = projectStatements({ ...reduced, cards, prepaymentBases }).statements[0]!.charges.find((charge) => charge.estimated)!.amount!;
      expect(prorated.gt(withoutPrepayment) && prorated.lt(full)).toBe(true);
      expect(prorated.minus(withoutPrepayment).toNumber()).toBeCloseTo(full.minus(withoutPrepayment).times(15).div(31).toNumber(), 1);
      // Liquidated purchase: no installment left in the statement, only the days before the payment accrue interest.
      const settled = projectStatements({ ...input, installments: [], cards, prepaymentBases }).statements[0]!.charges.find((charge) => charge.estimated)!.amount!;
      expect(settled.gt(0) && settled.lt(full)).toBe(true);
    });

    it("no estima en una moneda conciliada ni con interés real en esa moneda; la otra moneda conserva su estimación (D39)", () => {
      const cards = [{ ...card, handlingFee: new Decimal(0), interestMode: "on_balance" as const }];
      const usdBasis = { ...basis, currency: "USD" as const, principal: new Decimal("10"), balanceAfter: new Decimal("100"), fxRate: new Decimal(4000) };
      const both = { ...input, cards, installments: [...input.installments, { id: "u", statementId: "s", categoryId: null, totalCop: new Decimal(40000), total: new Decimal(10), currency: "USD" as const, interestBasis: usdBasis }] };
      const estimated = (result: ReturnType<typeof projectStatements>) => result.statements[0]!.charges.filter((charge) => charge.estimated).map((charge) => charge.currency);
      expect(estimated(projectStatements(both))).toEqual(["COP", "USD"]);
      expect(estimated(projectStatements({ ...both, statements: [{ ...statement, reconciledByCurrency: { COP: "2026-11-27T10:00:00Z" } }] }))).toEqual(["USD"]);
      const usdInterest = projectStatements({ ...both, movements: [{ id: "real", statementId: "s", type: "late_interest", amountCop: new Decimal(4000), amount: new Decimal(1), currency: "USD", categoryId: null, date: "2026-11-25" }] });
      expect(estimated(usdInterest)).toEqual(["COP"]);
      expect(usdInterest.statements[0]!.charges.find((charge) => charge.id === "real")?.concept).toBe("interest");
    });

    it("no estima en tarjetas por cuota ni sin capital con interés", () => {
      const perInstallment = projectStatements({ ...input, cards: [{ ...card, handlingFee: new Decimal(0), interestMode: "per_installment" }] });
      expect(perInstallment.statements[0]?.recordedTotal.toString()).toBe("112965");
      const free = projectStatements({ ...input, cards: [{ ...card, handlingFee: new Decimal(0), interestMode: "on_balance" }], installments: [{ ...input.installments[0]!, interestBasis: { ...basis, interestFree: true } }] });
      expect(free.statements[0]?.charges.some((charge) => charge.estimated)).toBe(false);
      const empty = projectStatements({ ...input, cards: [{ ...card, handlingFee: new Decimal(0), interestMode: "on_balance" }], installments: [] });
      expect(empty.statements[0]?.recordedTotal.isZero()).toBe(true);
    });
  });

  it("adds a COP projection to an existing real extract without another handling fee", () => {
    const result = projectStatements({
      ...base,
      cards: [{ ...card, handlingFee: new Decimal(0) }],
      subscriptions: [{ ...subscription, currency: "COP" }],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null }],
    });
    expect(result.statements.find((s) => s.id === "s")?.projectedTotal.toString()).toBe("20");
    expect(result.statements.find((s) => s.id === "s")?.charges).toHaveLength(1);
  });

  it("does not fabricate an extract when a saved cutoff is outside the horizon", () => {
    const result = projectStatements({
      ...base,
      cards: [{ ...card, handlingFee: new Decimal(0) }],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2028-01-01", paidAt: null }],
    });
    expect(result.statements.some((s) => s.cutoffDate === "2026-11-25")).toBe(false);
    expect(result.hasLaterCommitments).toBe(true);
  });

  it("does not project into a saved extract whose payment month has passed", () => {
    const result = projectStatements({
      ...base, cards: [{ ...card, handlingFee: new Decimal(0) }],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-01", cutoffDate: "2026-11-25", dueDate: "2026-10-28", paidAt: null }],
    });
    expect(result.statements.find((s) => s.id === "s")?.projectedTotal.isZero()).toBe(true);
  });

  it("limits by payment month rather than charge month", () => {
    const result = projectStatements({
      ...base, cards: [{ ...card, cutoffDay: 25, paymentDay: 5, handlingFee: new Decimal(0) }],
      subscriptions: [{ ...subscription, billingDay: 30 }],
    });
    expect(result.statements.every((s) => s.dueDate <= "2027-11-30")).toBe(true);
  });

  it("accepts an installment whose statement has no other movements", () => {
    const result = projectStatements({
      ...base, subscriptions: [], cards: [],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null }],
      installments: [{ id: "i", statementId: "s", categoryId: null, totalCop: new Decimal(10) }],
    });
    expect(result.statements[0]?.recordedTotal.toString()).toBe("10");
  });

  it("keeps the same total when a projected charge becomes real and preserves a changed real amount", () => {
    const options = { ...base, cards: [{ ...card, handlingFee: new Decimal(0) }] };
    const projected = projectStatements(options);
    const saved = { id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null };
    const movement = { id: "m", statementId: "s", type: "purchase" as const, source: "subscription" as const, amountCop: new Decimal(80000), amount: new Decimal(20), currency: "USD" as const, fxRate: new Decimal(4000), categoryId: "entertainment", subscriptionId: "sub", date: "2026-11-20" };
    const real = projectStatements({ ...options, statements: [saved], movements: [movement] });
    const changed = projectStatements({ ...options, statements: [saved], movements: [{ ...movement, amountCop: new Decimal(83000) }] });
    const month = (statements: MonthStatement[]) => buildMonths(statements, options.today).find((m) => m.month === "2026-11")!;
    for (const statements of [projected.statements, real.statements, changed.statements]) {
      expect(month(statements).totalUsd.toString()).toBe("20");
      expect(month(statements).total.isZero()).toBe(true);
    }
    expect(month(projected.statements).usdEquivalentCop.toString()).toBe("80000");
    expect(month(real.statements).usdEquivalentCop.toString()).toBe("80000");
    expect(month(changed.statements).usdEquivalentCop.toString()).toBe("83000");
    expect(real.statements.find((s) => s.id === "s")?.charges[0]?.fxRate?.toString()).toBe("4000");
    expect(projected.statements.find((s) => s.dueDate === "2026-11-28")?.charges[0]?.currency).toBe("USD");
  });

  it("reconciles synthetic Visa and Mastercard charges by payment month", () => {
    const result = projectStatements({
      ...base,
      cards: [card, { id: "mastercard", cutoffDay: 15, paymentDay: 2, archived: false, handlingFee: new Decimal(0) }],
      statements: [{ id: "m", cardId: "mastercard", periodStart: "2026-09-16", cutoffDate: "2026-10-15", dueDate: "2026-11-02", paidAt: null }],
      movements: [{ id: "purchase", statementId: "m", type: "purchase", amountCop: new Decimal(100000), categoryId: null, date: "2026-10-01" }],
      subscriptions: [{ ...subscription, currency: "COP", amount: new Decimal(20000) }],
    });
    const months = buildMonths(result.statements, base.today);
    expect(months.find((m) => m.month === "2026-11")?.total.toString()).toBe("130000");
    expect(months.find((m) => m.month === "2026-12")?.total.toString()).toBe("30000");
    expect(overdueStatements(result.statements, base.today).total.isZero()).toBe(true);
  });

  it("reports real commitments beyond the twelve payment months and preserves archived history", () => {
    const result = projectStatements({
      ...base, subscriptions: [], cards: [{ ...card, archived: true }],
      statements: [
        { id: "history", cardId: "visa", periodStart: "2025-12-26", cutoffDate: "2026-01-25", dueDate: "2026-01-28", paidAt: null },
        { id: "future", cardId: "visa", periodStart: "2027-12-26", cutoffDate: "2028-01-25", dueDate: "2028-01-28", paidAt: null },
      ],
      installments: [{ id: "i", statementId: "history", categoryId: null, totalCop: new Decimal(100) }],
    });
    expect(result.hasLaterCommitments).toBe(true);
    expect(result.statements.map((s) => s.id)).toEqual(["history"]);
    expect(buildMonths(result.statements, base.today)[0]?.total.toString()).toBe("100");
  });

  it("limits 24 recorded installment statements to twelve future payment months", () => {
    const statements = Array.from({ length: 24 }, (_, index) => {
      const year = 2026 + Math.floor((index + 11) / 12);
      const month = String((index + 11) % 12 + 1).padStart(2, "0");
      return { id: `s${index}`, cardId: "visa", periodStart: `${year}-${month}-01`, cutoffDate: `${year}-${month}-15`, dueDate: `${year}-${month}-28`, paidAt: null };
    });
    const result = projectStatements({
      ...base, cards: [], subscriptions: [], statements,
      installments: statements.map((s) => ({ id: `i${s.id}`, statementId: s.id, categoryId: "food", totalCop: new Decimal(100000) })),
    });
    const future = buildMonths(result.statements, base.today).filter((m) => m.kind === "future");
    expect(future).toHaveLength(12);
    expect(future.every((m) => m.total.eq(100000))).toBe(true);
    expect(result.hasLaterCommitments).toBe(true);
  });

  it("keeps zero and negative real totals and balances their categories", () => {
    const result = projectStatements({
      ...base, cards: [], subscriptions: [],
      statements: [
        { id: "zero", cardId: "visa", periodStart: "2026-09-01", cutoffDate: "2026-09-15", dueDate: "2026-09-28", paidAt: null },
        { id: "negative", cardId: "visa", periodStart: "2026-10-01", cutoffDate: "2026-10-15", dueDate: "2026-10-28", paidAt: null },
      ],
      movements: [{ id: "refund", statementId: "negative", type: "refund", amountCop: new Decimal(50), categoryId: null, date: "2026-10-10" }],
    });
    const months = buildMonths(result.statements, base.today);
    expect(months.find((m) => m.month === "2026-09")?.total.toString()).toBe("0");
    expect(months.find((m) => m.month === "2026-10")?.total.toString()).toBe("-50");
    expect(monthBreakdown(result.statements).categories.get(null)?.toString()).toBe("-50");
  });

  it("keeps two saved periods of the same card in their saved payment month", () => {
    const result = projectStatements({
      ...base, cards: [{ ...card, archived: true }], subscriptions: [],
      statements: [
        { id: "first", cardId: "visa", periodStart: "2026-09-16", cutoffDate: "2026-10-15", dueDate: "2026-11-02", paidAt: null },
        { id: "second", cardId: "visa", periodStart: "2026-10-16", cutoffDate: "2026-11-15", dueDate: "2026-11-28", paidAt: null },
      ],
      movements: [
        { id: "one", statementId: "first", type: "purchase", amountCop: new Decimal(100), categoryId: null, date: "2026-10-15" },
        { id: "two", statementId: "second", type: "purchase", amountCop: new Decimal(200), categoryId: null, date: "2026-10-16" },
      ],
    });
    const current = buildMonths(result.statements, base.today).find((m) => m.kind === "current");
    expect(current?.statements).toHaveLength(2);
    expect(current?.total.toString()).toBe("300");
    expect(current?.statements[0]?.periodStart).toBe("2026-09-16");
  });

  it("counts two different subscriptions on the same day independently", () => {
    const result = projectStatements({
      ...base, cards: [{ ...card, handlingFee: new Decimal(0) }],
      subscriptions: [subscription, { ...subscription, id: "other" }],
    });
    const current = buildMonths(result.statements, base.today).find((m) => m.kind === "current");
    expect(current?.projected.isZero()).toBe(true);
    expect(current?.totalUsd.toString()).toBe("40");
    expect(current?.projectedUsd.toString()).toBe("40");
    expect(current?.usdEquivalentCop.toString()).toBe("160000");
  });

  it("deduplicates today's actual charge using its saved amount even with a new exchange rate", () => {
    const result = projectStatements({
      ...base,
      subscriptions: [{ ...subscription, billingDay: 13 }],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null }],
      movements: [{
        id: "actual", statementId: "s", type: "purchase", source: "subscription", amountCop: new Decimal(76000),
        amount: new Decimal(20), currency: "USD", fxRate: new Decimal(3800), categoryId: null,
        subscriptionId: "sub", date: "2026-11-13",
      }],
    });
    const actual = result.statements.find((s) => s.id === "s");
    expect(actual?.recordedTotal.isZero()).toBe(true);
    expect(actual?.recordedUsd?.toString()).toBe("20");
    expect(actual?.projectedUsd?.isZero()).toBe(true);
    expect(actual?.usdEquivalentCop?.toString()).toBe("76000");
    expect(actual?.charges[0]?.fxRate?.toString()).toBe("3800");
  });

  it("projects handling alone through the horizon without changing real handling", () => {
    const result = projectStatements({
      ...base, subscriptions: [],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null }],
      movements: [{
        id: "fee", statementId: "s", type: "handling_fee", amountCop: new Decimal(5000),
        categoryId: null, date: "2026-11-25",
      }],
    });
    const real = result.statements.find((s) => s.id === "s");
    expect(real?.recordedTotal.toString()).toBe("5000");
    expect(real?.projectedTotal.toString()).toBe("0");
    const future = buildMonths(result.statements, base.today).filter((m) => m.kind === "future");
    expect(future).toHaveLength(12);
    expect(future.every((m) => m.total.eq(10000))).toBe(true);
  });

  it("never projects handling or subscriptions for archived cards", () => {
    const result = projectStatements({ ...base, cards: [{ ...card, archived: true }] });
    expect(result.statements).toEqual([]);
    expect(result.hasLaterCommitments).toBe(false);
  });

  it("keeps overdue extract totals in their original months", () => {
    const result = projectStatements({
      ...base, cards: [], subscriptions: [],
      statements: [
        { id: "oct", cardId: "visa", periodStart: "2026-09-01", cutoffDate: "2026-09-25", dueDate: "2026-10-05", paidAt: null },
        { id: "current", cardId: "visa", periodStart: "2026-10-01", cutoffDate: "2026-10-25", dueDate: "2026-11-28", paidAt: null },
      ],
      movements: [
        { id: "old", statementId: "oct", type: "purchase", amountCop: new Decimal(400), categoryId: null, date: "2026-09-10" },
        { id: "new", statementId: "current", type: "purchase", amountCop: new Decimal(100), categoryId: null, date: "2026-10-10" },
      ],
    });
    const months = buildMonths(result.statements, base.today);
    expect(months.find((m) => m.month === "2026-10")?.total.toString()).toBe("400");
    expect(months.find((m) => m.month === "2026-11")?.total.toString()).toBe("100");
    expect(overdueStatements(result.statements, base.today).total.toString()).toBe("400");
  });

  it("does not create future months with no eligible commitments", () => {
    const result = projectStatements({
      ...base, cards: [{ ...card, handlingFee: new Decimal(0) }],
      subscriptions: [{ ...subscription, status: "paused" }],
    });
    expect(buildMonths(result.statements, base.today).map((m) => m.month)).toEqual(["2026-11"]);
  });

  it("projects a charge on day 31 in February in leap and non-leap years", () => {
    const options = {
      ...base, cards: [{ ...card, cutoffDay: 31, paymentDay: 5, handlingFee: new Decimal(0) }],
      subscriptions: [{ ...subscription, billingDay: 31, currency: "COP" as const }],
    };
    for (const [today, expectedDate, expectedDue] of [
      ["2027-02-01", "2027-02-28", "2027-03-05"],
      ["2028-02-01", "2028-02-29", "2028-03-05"],
    ] as const) {
      const result = projectStatements({ ...options, today });
      const februaryCharge = result.statements.flatMap((s) => s.charges.map((charge) => ({ charge, dueDate: s.dueDate })))
        .find(({ charge }) => charge.date === expectedDate);
      expect(februaryCharge?.dueDate).toBe(expectedDue);
    }
  });

  it("includes a charge on the day a trial ends but not an earlier charge", () => {
    const result = projectStatements({
      ...base, today: "2026-11-01", cards: [{ ...card, handlingFee: new Decimal(0) }],
      subscriptions: [{ ...subscription, trialEndsAt: "2026-12-20" }],
    });
    const dates = result.statements.flatMap((s) => s.charges.map((charge) => charge.date));
    expect(dates).not.toContain("2026-11-20");
    expect(dates).toContain("2026-12-20");
  });

  it("assigns charges and installments to concepts and categories exactly once", () => {
    const result = projectStatements({
      ...base, cards: [], subscriptions: [],
      statements: [{ id: "s", cardId: "visa", periodStart: "2026-10-26", cutoffDate: "2026-11-25", dueDate: "2026-11-28", paidAt: null }],
      movements: [
        { id: "purchase", statementId: "s", type: "purchase", amountCop: new Decimal(1200000), installmentsCount: 12, categoryId: "food", date: "2026-11-01" },
        { id: "advance", statementId: "s", type: "cash_advance", amountCop: new Decimal(30000), categoryId: null, date: "2026-11-02" },
        { id: "fee", statementId: "s", type: "advance_fee", amountCop: new Decimal(5000), categoryId: null, date: "2026-11-02" },
        { id: "adjustment", statementId: "s", type: "adjustment", amountCop: new Decimal(2000), categoryId: null, date: "2026-11-03" },
        { id: "refund", statementId: "s", type: "refund", amountCop: new Decimal(10000), categoryId: "food", date: "2026-11-04" },
      ],
      installments: [{ id: "one", statementId: "s", categoryId: "food", totalCop: new Decimal(110000) }],
    });
    const breakdown = monthBreakdown(result.statements);
    expect(breakdown.concepts.installments.toString()).toBe("110000");
    expect(breakdown.concepts.cash_advances.toString()).toBe("35000");
    expect(breakdown.categories.get("food")?.toString()).toBe("100000");
    expect(breakdown.categories.get(null)?.toString()).toBe("37000");
    expect(breakdown.total.toString()).toBe("137000");
    expect(buildMonths(result.statements, base.today)[0]?.total.toString()).toBe("137000");
  });
});

describe("month aggregates", () => {
  const charges = [
    { id: "i", origin: "real" as const, concept: "installments" as const, categoryId: "food", amountCop: new Decimal(110) },
    { id: "r", origin: "real" as const, concept: "refunds" as const, categoryId: "food", amountCop: new Decimal(30) },
    { id: "a", origin: "real" as const, concept: "adjustments" as const, categoryId: null, amountCop: new Decimal(20) },
    { id: "p", origin: "real" as const, concept: "payments" as const, categoryId: null, amountCop: new Decimal(50) },
  ];
  const statement: MonthStatement = { id: "s", cardId: "visa", origin: "real", cutoffDate: "2026-09-30", dueDate: "2026-10-05", paidAt: null, recordedTotal: new Decimal(100), projectedTotal: new Decimal(0), unconvertedCharges: [], charges };

  it("balances concepts and categories, preserves refunds and excludes payments", () => {
    const breakdown = monthBreakdown([statement]);
    expect(breakdown.total.toString()).toBe("100");
    expect(breakdown.categories.get("food")?.toString()).toBe("80");
    expect(breakdown.categories.get(null)?.toString()).toBe("20");
    expect(breakdown.concepts.refunds.toString()).toBe("-30");
    expect(breakdown.payments.toString()).toBe("50");
  });

  it("groups overdue prior months without adding them to the current month", () => {
    const overdue = overdueStatements([statement], "2026-11-13");
    expect(overdue.total.toString()).toBe("100");
    expect(overdue.months.get("2026-10")?.length).toBe(1);
  });

  it("compares only consecutive complete closed months with data", () => {
    const months = buildMonths([
      { ...statement, paidAt: "yes" },
      { ...statement, dueDate: "2026-09-05", cutoffDate: "2026-08-31", recordedTotal: new Decimal(80), paidAt: "yes" },
    ], "2026-11-13");
    expect(monthComparison(months[1], months[0])).toMatchObject({ kind: "comparable" });
    expect(monthComparison(months[2], months[1])).toMatchObject({ kind: "unavailable" });
    expect(monthComparison(months[1], undefined)).toMatchObject({ kind: "unavailable" });
  });

  it("does not compare open, future, projected or incomplete months", () => {
    const months = buildMonths([
      { ...statement, dueDate: "2026-09-05", cutoffDate: "2026-08-31", paidAt: "yes" },
      { ...statement, paidAt: "yes" },
      { ...statement, dueDate: "2026-11-28", cutoffDate: "2026-11-25", paidAt: "yes" },
      { ...statement, dueDate: "2026-12-28", cutoffDate: "2026-12-25", paidAt: "yes" },
    ], "2026-11-13");
    const [september, october, november, december] = months;
    expect(monthComparison(november, october).kind).toBe("unavailable");
    expect(monthComparison(december, november).kind).toBe("unavailable");
    if (!october) throw new Error("Falta octubre");
    expect(monthComparison({ ...october, hasProjection: true }, september).kind).toBe("unavailable");
    // D33: a missing TRM only leaves the COP reference incomplete; it no longer blocks comparisons.
    expect(monthComparison({ ...october, complete: false }, september).kind).toBe("comparable");
  });

  it("uses safe presentation for zero, negative, small and extreme comparison bases", () => {
    const prior = buildMonths([{ ...statement, paidAt: "yes", dueDate: "2026-09-05", cutoffDate: "2026-08-31" }], "2026-11-13")[0];
    const current = buildMonths([{ ...statement, paidAt: "yes" }], "2026-11-13")[0];
    if (!prior || !current) throw new Error("Faltan meses de comparación");
    for (const [previous, amount] of [["0", "100"], ["-10", "100"], ["1", "100"], ["1000", "1000000"]] as const) {
      const result = monthComparison({ ...current, total: new Decimal(amount) }, { ...prior, total: new Decimal(previous) });
      expect(result.kind).toBe("comparable");
      expect(formatSpendingComparison(amount, previous, prior.month)).not.toContain("%");
    }
  });

  it("skips missing COP, excludes virtual and paid from overdue, and handles empty charges", () => {
    const unknown = { ...statement, origin: "virtual" as const, charges: [{ ...charges[0]!, amountCop: null }] };
    expect(monthBreakdown([unknown, { ...statement, charges: undefined }]).total.isZero()).toBe(true);
    expect(overdueStatements([unknown, { ...statement, paidAt: "yes" }], "2026-11-13").total.isZero()).toBe(true);
  });
});

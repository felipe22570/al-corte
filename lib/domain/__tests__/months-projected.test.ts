import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { projectStatements, projectSubscriptionCharges, type ProjectionInput } from "../months";

const d = (value: string | number) => new Decimal(value);
const base = (overrides: Partial<ProjectionInput> = {}): ProjectionInput => ({
  cards: [
    { id: "a", cutoffDay: 15, paymentDay: 2, archived: false, handlingFee: d(0), interestMode: "on_balance", purchaseRateEa: d("0.268241794562545318301696") },
    { id: "b", cutoffDay: 31, paymentDay: 5, archived: false, handlingFee: d(0) },
  ],
  statements: [{ id: "s-feb", cardId: "a", periodStart: "2027-01-16", cutoffDate: "2027-02-15", dueDate: "2027-03-02", paidAt: null }],
  movements: [], installments: [], subscriptions: [], fxRate: d(4000), today: "2027-01-20",
  ...overrides,
});

describe("horizonte de la proyección (D21, D70)", () => {
  it("usa 12 meses por defecto y amplía solo cuando se pide", () => {
    const charge = { id: "x", cardId: "b", cutoffDate: "2028-12-31", concept: "single_purchases" as const, categoryId: null, amount: d(100), currency: "COP" as const, amountCop: d(100) };
    expect(projectStatements(base({ projectedCharges: [charge] })).statements.some((s) => s.cutoffDate === "2028-12-31")).toBe(false);
    const wide = projectStatements(base({ projectedCharges: [charge], horizonMonths: 24 }));
    expect(wide.statements.find((s) => s.cutoffDate === "2028-12-31")).toMatchObject({ origin: "virtual", dueDate: "2029-01-05" });
  });
});

describe("cargos previstos por tarjeta y corte", () => {
  it("van al extracto guardado de su corte o crean uno virtual", () => {
    const result = projectStatements(base({ projectedCharges: [
      { id: "real", cardId: "a", cutoffDate: "2027-02-15", concept: "single_purchases", categoryId: "c", amount: d(1000), currency: "COP", amountCop: d(1000), date: "2027-02-10" },
      { id: "virtual", cardId: "a", cutoffDate: "2027-03-15", concept: "single_purchases", categoryId: null, amount: d(500), currency: "COP", amountCop: d(500), habitual: true },
    ] }));
    const feb = result.statements.find((s) => s.cutoffDate === "2027-02-15")!;
    expect(feb.origin).toBe("real");
    expect(feb.projectedTotal.toString()).toBe("1000");
    expect(feb.recordedTotal.toString()).toBe("0");
    const mar = result.statements.find((s) => s.cutoffDate === "2027-03-15")!;
    expect(mar.origin).toBe("virtual");
    expect(mar.charges[0]).toMatchObject({ id: "virtual", habitual: true, origin: "projected" });
    expect(feb.charges[0]!.habitual).toBeUndefined();
  });

  it("conserva los dólares sin TRM y usa la TRM del cargo cuando la trae", () => {
    const result = projectStatements(base({ fxRate: null, projectedCharges: [
      { id: "usd", cardId: "b", cutoffDate: "2027-01-31", concept: "single_purchases", categoryId: null, amount: d("9.5"), currency: "USD", amountCop: null },
      { id: "usd-fx", cardId: "b", cutoffDate: "2027-01-31", concept: "single_purchases", categoryId: null, amount: d(1), currency: "USD", amountCop: d(4100), fxRate: d(4100) },
    ] }));
    const jan = result.statements.find((s) => s.cardId === "b")!;
    expect(jan.projectedUsd.toString()).toBe("10.5");
    expect(jan.usdEquivalentCop.toString()).toBe("4100");
    expect(jan.unconvertedCharges).toEqual([{ subscriptionId: "usd", date: "2027-01-31", amountUsd: d("9.5") }]);
    expect(jan.charges.map((charge) => charge.fxRate?.toString() ?? null)).toEqual([null, "4100"]);
  });

  it("estima los intereses sobre saldo de cualquier cuota prevista y de un abono ponderado", () => {
    const basis = { principal: d(100000), balanceAfter: d(900000), purchaseDate: "2027-01-01", rateEa: d("0.268241794562545318301696"), interestFree: false, currency: "COP" as const, fxRate: null };
    const result = projectStatements(base({
      projectedCharges: [{ id: "row", cardId: "a", cutoffDate: "2027-03-15", concept: "installments", categoryId: null, amount: d(100000), currency: "COP", amountCop: d(100000), interestBasis: basis }],
      projectedBases: [
        { cardId: "a", cutoffDate: "2027-03-15", basis: { ...basis, principal: d(310000), balanceAfter: d(0), weight: d(10).div(31) } },
        { cardId: "a", cutoffDate: "2099-03-15", basis },
      ],
    }));
    const mar = result.statements.find((s) => s.cutoffDate === "2027-03-15")!;
    // 1.000.000 × 2 % + 310.000 × 10/31 × 2 %.
    expect(mar.charges.find((charge) => charge.concept === "interest")!.amount!.toString()).toBe("22000");
  });

  it("no estima intereses de cuotas previstas en tarjetas con intereses por cuota", () => {
    const result = projectStatements(base({ projectedCharges: [{ id: "row", cardId: "b", cutoffDate: "2027-02-28", concept: "installments", categoryId: null, amount: d(100), currency: "COP", amountCop: d(100),
      interestBasis: { principal: d(100), balanceAfter: d(900), purchaseDate: "2027-01-01", rateEa: d("0.2"), interestFree: false, currency: "COP", fxRate: null } }] }));
    expect(result.statements.find((s) => s.cardId === "b")!.charges.map((charge) => charge.concept)).toEqual(["installments"]);
  });

  it("rechaza un cargo de una tarjeta que no existe", () => {
    expect(() => projectStatements(base({ projectedCharges: [{ id: "x", cardId: "z", cutoffDate: "2027-02-15", concept: "single_purchases", categoryId: null, amount: d(1), currency: "COP", amountCop: d(1) }] })))
      .toThrow("Un cargo previsto no tiene tarjeta.");
  });
});

describe("suscripciones pausadas o canceladas desde una fecha", () => {
  it("cobran solo antes de la fecha indicada", () => {
    const subscription = { startDate: "2026-01-08", frequency: "monthly" as const, billingDay: 8, status: "active" as const, cardArchived: false };
    expect(projectSubscriptionCharges({ ...subscription, stopFrom: "2027-03-08" }, "2027-01-20", "2027-05-31")).toEqual(["2027-02-08"]);
    expect(projectSubscriptionCharges({ ...subscription, stopFrom: null }, "2027-01-20", "2027-03-31")).toEqual(["2027-02-08", "2027-03-08"]);
  });
});

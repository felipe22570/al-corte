import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  habitualRecorded, habitualSpendingByCard, habitualSpendingByCategory, habitualTopUp, isHabitualCharge, medianRange, type HabitualCharge,
} from "../habitual-spending";

const d = (value: string | number) => new Decimal(value);
const TODAY = "2027-01-20";
const charge = (statementCutoff: string, amount: number, extra: Partial<HabitualCharge> = {}): HabitualCharge => ({
  cardId: "a", statementCutoff, date: statementCutoff, type: "purchase", source: "manual", installmentsCount: 1, currency: "COP",
  amount: d(amount), amountCop: d(amount), categoryId: "market", ...extra,
});
const cutoffs = ["2026-07-15", "2026-08-15", "2026-09-15", "2026-10-15", "2026-11-15", "2026-12-15", "2027-01-15"];
const statements = (count: number) => cutoffs.slice(-count).map((cutoffDate) => ({ cardId: "a", cutoffDate }));

describe("mediana y rango", () => {
  it("toma el valor central o el promedio de los dos centrales en centavos", () => {
    expect(medianRange([d(3), d(1), d(2)], "COP")).toEqual({ median: d(2), min: d(1), max: d(3) });
    expect(medianRange([d("0.01"), d("0.02")], "USD").median.toString()).toBe("0.02");
  });
});

describe("cargos que cuenta el gasto habitual", () => {
  it("compras y avances de una cuota y todas las comisiones; nunca cobros de suscripciones ni cuotas", () => {
    expect(isHabitualCharge({ type: "purchase", source: "manual", installmentsCount: 1 })).toBe(true);
    expect(isHabitualCharge({ type: "cash_advance", source: "manual", installmentsCount: 1 })).toBe(true);
    expect(isHabitualCharge({ type: "advance_fee", source: "manual", installmentsCount: 1 })).toBe(true);
    expect(isHabitualCharge({ type: "purchase", source: "subscription", installmentsCount: 1 })).toBe(false);
    expect(isHabitualCharge({ type: "purchase", source: "manual", installmentsCount: 3 })).toBe(false);
    expect(isHabitualCharge({ type: "handling_fee", source: "system", installmentsCount: 1 })).toBe(false);
  });

  it("suma lo registrado de una tarjeta y un extracto por moneda", () => {
    const charges = [charge("2027-02-15", 100), charge("2027-02-15", 5, { currency: "USD" }), charge("2027-02-15", 7, { cardId: "b" }), charge("2027-01-15", 9), charge("2027-02-15", 50, { type: "interest" })];
    expect(habitualRecorded(charges, "a", "2027-02-15")).toEqual({ COP: d(100), USD: d(5) });
  });
});

describe("gasto habitual por tarjeta (D75)", () => {
  it("con 2 extractos cortados da Sin datos suficientes", () => {
    expect(habitualSpendingByCard({ cardIds: ["a"], statements: statements(2), charges: [charge("2027-01-15", 100)], today: TODAY }))
      .toEqual([{ cardId: "a", status: "insufficient", statements: ["2027-01-15", "2026-12-15"] }]);
  });

  it("con 6 da la mediana y el rango de los últimos 6, sin contar el abierto", () => {
    const values = [900, 400, 500, 300, 600, 450, 350];
    const charges = cutoffs.map((cutoff, index) => charge(cutoff, values[index]!)).concat(charge("2027-02-15", 5000));
    const [result] = habitualSpendingByCard({ cardIds: ["a"], statements: [...statements(7), { cardId: "a", cutoffDate: "2027-02-15" }], charges, today: TODAY });
    // Without July's $900: 300, 350, 400, 450, 500, 600.
    expect(result).toMatchObject({ status: "ok", statements: cutoffs.slice(1).reverse() });
    expect(result!.status === "ok" && result!.byCurrency.COP).toEqual({ median: d(425), min: d(300), max: d(600) });
    expect(result!.status === "ok" && result!.byCurrency.USD).toEqual({ median: d(0), min: d(0), max: d(0) });
  });

  it("una compra excepcional no mueve la mediana", () => {
    const usual = cutoffs.slice(1).map((cutoff) => charge(cutoff, 400));
    const unusual = usual.concat(charge("2026-12-15", 8000000));
    const median = (charges: HabitualCharge[]) => {
      const [result] = habitualSpendingByCard({ cardIds: ["a"], statements: statements(6), charges, today: TODAY });
      return result!.status === "ok" ? result!.byCurrency.COP.median.toString() : null;
    };
    expect(median(unusual)).toBe(median(usual));
  });

  it("el extracto abierto solo suma lo que falta y nunca un valor negativo", () => {
    expect(habitualTopUp(d(400), d(150)).toString()).toBe("250");
    expect(habitualTopUp(d(400), d(900)).toString()).toBe("0");
  });
});

describe("gasto habitual por categoría (mes de compra, D5)", () => {
  it("da mediana y rango con al menos 3 meses con gasto, restando devoluciones", () => {
    const charges = [
      charge("2026-08-15", 100, { date: "2026-08-03" }), charge("2026-09-15", 200, { date: "2026-09-03" }), charge("2026-10-15", 300, { date: "2026-10-03" }),
      charge("2026-10-15", 50, { date: "2026-10-04", type: "refund" }), charge("2026-11-15", 400, { date: "2026-11-03", type: "cash_advance" }),
      charge("2026-12-15", 999, { date: "2026-12-03", type: "interest" }),
      charge("2026-09-15", 10, { date: "2026-09-03", categoryId: "travel" }), charge("2027-01-15", 70, { date: "2027-01-05" }),
    ];
    const result = habitualSpendingByCategory({ charges, today: TODAY });
    // Months since August 2026: 100, 200, 250, 400 and December without spending.
    expect(result).toEqual([
      { categoryId: "market", status: "ok", months: ["2026-12", "2026-11", "2026-10", "2026-09", "2026-08"], range: { median: d(200), min: d(0), max: d(400) } },
      { categoryId: "travel", status: "insufficient", months: ["2026-09"] },
    ]);
  });

  it("sin 3 meses de datos todas las categorías quedan sin datos suficientes", () => {
    const charges = [charge("2026-12-15", 100, { date: "2026-12-03" }), charge("2026-12-15", 100, { date: "2026-11-30" })];
    expect(habitualSpendingByCategory({ charges, today: TODAY })).toEqual([{ categoryId: "market", status: "insufficient", months: ["2026-12", "2026-11"] }]);
    expect(habitualSpendingByCategory({ charges: [], today: TODAY })).toEqual([]);
  });
});

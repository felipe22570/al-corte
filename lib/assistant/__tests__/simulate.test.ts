import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { memoryDataSource, type AssistantAccount } from "../account";
import { createToolSession, ToolError } from "../session";
import { assumptionText, simulate } from "../simulate";

type Result = Awaited<ReturnType<typeof simulate>>;
const run = (input: unknown, account: AssistantAccount = assistantSnapshot()) => simulate(createToolSession(memoryDataSource(account), ASSISTANT_TODAY), input);
const failure = async (input: unknown, account?: AssistantAccount) => {
  try {
    await run(input, account);
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return { code: (error as ToolError).code, message: (error as ToolError).message };
  }
  throw new Error("La simulación debía fallar.");
};
const purchase = (extra: Record<string, unknown> = {}) => ({ type: "purchase", cardId: "card-a", date: "2027-02-10", amount: "2400000", installments: 12, ...extra });
const monthOf = (result: Result, scenario: number, month: string) => result.scenarios[scenario]!.months.find((item) => item.paymentMonth.month === month);

describe("Simular", () => {
  it("compara una compra en febrero con hoy y solo muestra los meses que cambian", async () => {
    const result = await run({ scenarios: [{ name: "Portátil nuevo", facts: [purchase()] }], assumptions: ["Compra el 10 de febrero"] });
    expect(result.criterion).toBe("payment_month_R7");
    expect(result.modelAssumptions).toEqual(["Compra el 10 de febrero"]);
    expect(result.engineAssumptions).toEqual(expect.arrayContaining(["Pagas el mínimo de cada extracto el día límite.", "Dólares a la última TRM: 4.200,0000."]));
    expect(result.baseline.months.map((item) => item.paymentMonth.month)).not.toContain("2027-02");
    const march = monthOf(result, 0, "2027-03")!;
    expect(march.diffVsToday).toEqual({ COP: { amount: "200000.00", display: "$200.000" } });
    expect(march.byCard.find((card) => card.card.id === "card-a")).toMatchObject({
      card: { name: "Visa ficticia ···· 1111" }, diffVsToday: { minimum: { COP: { amount: "200000.00" } }, debtAfterCutoff: { COP: { amount: "2400000.00" } } }, estimated: true,
    });
    expect(result.scenarios[0]!.keyDates).toEqual({
      firstAffectedMonth: { month: "2027-03", display: "Marzo 2027" }, lastSimulatedInstallmentMonth: { month: "2028-02", display: "Febrero 2028" },
      simulatedInstallmentsAfterHorizon: false, debtFreeMonth: null,
    });
    expect(result.horizonEnd).toEqual({ month: "2028-02", display: "Febrero 2028" });
    // 2 % × $2.400.000 × 11 / 2 (R11).
    expect(result.scenarios[0]!.interestDelta).toEqual({ COP: { amount: "264000.00", display: "$264.000" } });
  });

  it("compara hasta tres escenarios y muestra todos los meses con detail monthly", async () => {
    const result = await run({
      scenarios: [{ name: "A 6 cuotas", facts: [purchase({ installments: 6 })] }, { name: "A 12 cuotas", facts: [purchase()] }, { name: "Sin compra", facts: [] }],
      detail: "monthly", assumptions: [],
    });
    expect(result.scenarios.map((scenario) => scenario.name)).toEqual(["A 6 cuotas", "A 12 cuotas", "Sin compra"]);
    expect(result.baseline.months).toHaveLength(14);
    expect(result.scenarios[2]!.months.every((month) => month.diffVsToday && Object.keys(month.diffVsToday).length === 0)).toBe(true);
    // 2 % × $2.400.000 × (N − 1) / 2 (R11).
    expect([result.scenarios[0]!.interestDelta.COP!.amount, result.scenarios[1]!.interestDelta.COP!.amount]).toEqual(["120000.00", "264000.00"]);
  });

  it("traduce todos los hechos al motor", async () => {
    const result = await run({
      scenarios: [{ name: "Todo", facts: [
        { type: "cash_advance", cardId: "card-b", date: "2027-02-10", amount: "1000000", installments: 2, fee: "15000" },
        { type: "payment", cardId: "card-a", date: "2027-02-01", kind: "other", amount: "2000000", cutoffDate: "2027-01-15", effect: "reduce_installment" },
        { type: "prepayment", transactionId: "b-trip", date: "2027-01-25", amount: "100000", effect: "reduce_term" },
        { type: "subscription_new", cardId: "card-b", startDate: "2027-02-10", amount: "15.99", currency: "USD", frequency: "monthly", billingDay: 12, installments: 1, categoryId: "cat-suscripciones" },
        { type: "subscription_stop", subscriptionId: "sub-stream", from: "2027-03-01", mode: "pause" },
        { type: "installment_change", transactionId: "a-laptop", date: "2027-01-25", remaining: 12 },
        purchase({ currency: "COP", interestFree: true, categoryId: "cat-tecnologia", installments: undefined }),
      ] }],
      assumptions: [],
    });
    expect(monthOf(result, 0, "2027-03")!.byCard.find((card) => card.card.id === "card-b")!.diffVsToday!.minimum.USD).toEqual({ amount: "15.99", display: "US$ 15,99" });
    expect(result.engineAssumptions).toEqual(expect.arrayContaining([
      "Todo, hecho 7: una cuota, las de la tarjeta para esa moneda.",
      "Todo, hecho 2: el banco no publica el orden entre compras del mismo nivel; se supone que abona primero a la más antigua.",
      "Todo, hecho 3: el abono va además del pago mínimo.",
    ]));
  });

  it("aplica la política, las tasas, la TRM, el gasto habitual y el mes pedido", async () => {
    const result = await run({
      scenarios: [{ name: "Tasa nueva", facts: [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "minimum" }] }],
      horizon: { untilMonth: "2028-06" },
      options: { rates: [{ cardId: "card-a", purchaseRateEaPercent: "19.5618171461535251632836".slice(0, 7), advanceRateEaPercent: "30" }], fxRate: "4500", paymentPolicy: "total", includeHabitual: true },
      assumptions: [],
    });
    expect(result.horizonEnd.month).toBe("2028-06");
    expect(result.engineAssumptions).toEqual(expect.arrayContaining([
      "Pagas el total de cada extracto el día límite.", "Dólares a la TRM que indicaste: 4.500,0000.",
      "Tasa de compras de 19,56% E.A. y tasa de avances de 30,00% E.A. en Visa ficticia ···· 1111, para lo simulado y los intereses por venir.",
      "Gasto habitual de Visa ficticia ···· 1111: $442.500 por extracto (mediana; entre $320.000 y $480.000).",
      "Mastercard ficticia ···· 2222: sin datos suficientes para el gasto habitual.",
      "Todo, hecho 1: paga el extracto que cortó el 15 ene.".replace("Todo", "Tasa nueva"),
    ]));
    expect(result.baseline.months.flatMap((month) => month.byCard).some((card) => "habitualSpending" in card)).toBe(true);
  });

  it("avisa cuando lo simulado sigue después del horizonte", async () => {
    const capped = await run({ scenarios: [{ name: "Lejos", facts: [purchase({ date: "2032-01-10", installments: 36 })] }], options: { paymentPolicy: "none" }, assumptions: [] });
    expect(capped.scenarios[0]!.warnings).toEqual(["La simulación llega a 72 meses; lo simulado sigue hasta Enero 2035."]);
    const recurring = await run({ scenarios: [{ name: "Diferida", facts: [{ type: "subscription_new", cardId: "card-a", startDate: "2027-02-20", amount: "36", currency: "USD", installments: 36 }] }], options: { paymentPolicy: "none" }, assumptions: [] });
    expect(recurring.scenarios[0]!.warnings).toEqual(["Lo simulado sigue después del último mes mostrado."]);
    const noRate = await run({ scenarios: [{ name: "Sin TRM", facts: [] }], options: { paymentPolicy: "none" }, assumptions: [] }, assistantSnapshot({ fxRate: null }));
    expect(noRate.scenarios[0]!.warnings).toEqual(["Sin TRM: las cifras en dólares no tienen equivalente en pesos."]);
    expect(noRate.engineAssumptions).toContain("No hay TRM: los dólares quedan sin equivalente en pesos.");
  }, 30_000);

  it("guarda el resultado en la sesión", async () => {
    const session = createToolSession(memoryDataSource(assistantSnapshot()), ASSISTANT_TODAY);
    const result = await simulate(session, { scenarios: [{ name: "Nada", facts: [] }], assumptions: [] });
    expect(session.results.get(result.resultId)).toBe(result);
    expect(JSON.stringify(result)).not.toMatch(/"note"|borrador/i);
  });
});

describe("Simular: errores", () => {
  it.each([
    [{ scenarios: [], assumptions: [] }, "invalid_fact", "Entrada inválida: scenarios (Too small: expected array to have >=1 items)."],
    [{ scenarios: [1, 2, 3, 4].map((index) => ({ name: `E${index}`, facts: [] })), assumptions: [] }, "invalid_fact", "Entrada inválida: scenarios (Too big: expected array to have <=3 items)."],
    [{ scenarios: [{ name: "Muchos", facts: Array.from({ length: 11 }, () => purchase()) }], assumptions: [] }, "invalid_fact", "Entrada inválida: scenarios.0.facts (Too big: expected array to have <=10 items)."],
    [{ scenarios: [{ name: "Monto", facts: [purchase({ amount: 2400000 })] }], assumptions: [] }, "invalid_fact", "Entrada inválida: scenarios.0.facts.0.amount (Invalid input: expected string, received number)."],
    [{ scenarios: [{ name: "Fecha", facts: [purchase({ date: "2027-02-30" })] }], assumptions: [] }, "invalid_fact", "Fecha, hecho 1: la fecha no existe."],
    [{ scenarios: [{ name: "Corte", facts: [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "total", cutoffDate: "2027-01-32" }] }], assumptions: [] }, "invalid_fact", "Corte, hecho 1: la fecha no existe."],
    [{ scenarios: [{ name: "Tarjeta", facts: [purchase({ cardId: "nada" })] }], assumptions: [] }, "unknown_id", "Tarjeta, hecho 1: no existe la tarjeta nada."],
    [{ scenarios: [{ name: "Compra", facts: [{ type: "prepayment", transactionId: "nada", date: "2027-01-25", amount: "1" }] }], assumptions: [] }, "unknown_id", "Compra, hecho 1: no existe la compra nada. Consulta plans."],
    [{ scenarios: [{ name: "Susc", facts: [{ type: "subscription_stop", subscriptionId: "nada", from: "2027-02-01", mode: "cancel" }] }], assumptions: [] }, "unknown_id", "Susc, hecho 1: no existe la suscripción nada. Consulta subscriptions."],
    [{ scenarios: [{ name: "Cat", facts: [purchase({ categoryId: "nada" })] }], assumptions: [] }, "unknown_id", "Cat, hecho 1: no existe la categoría nada."],
    [{ scenarios: [{ name: "Otro", facts: [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "other" }] }], assumptions: [] }, "invalid_fact", "Otro, hecho 1: un pago de otro valor necesita el valor."],
    [{ scenarios: [{ name: "Cuotas", facts: [purchase({ cardId: "card-c" })] }], assumptions: [] }, "invalid_fact", "Cuotas, hecho 1: La tarjeta está archivada."],
    [{ scenarios: [{ name: "Lejos", facts: [] }], horizon: { untilMonth: "2033-02" }, assumptions: [] }, "range_out_of_data", "La simulación llega como máximo a 72 meses."],
    [{ scenarios: [{ name: "TRM", facts: [] }], options: { fxRate: "0" }, assumptions: [] }, "invalid_fact", "La TRM debe ser mayor que cero."],
    [{ scenarios: [{ name: "Tasa", facts: [] }], options: { rates: [{ cardId: "nada", purchaseRateEaPercent: "20" }] }, assumptions: [] }, "unknown_id", "No existe la tarjeta nada."],
    [{ scenarios: [{ name: "Tasa", facts: [] }], options: { rates: [{ cardId: "card-a" }] }, assumptions: [] }, "invalid_fact", "Indica la tasa de compras, la de avances o ambas."],
  ])("rechaza %j", async (input, code, message) => {
    expect(await failure(input)).toEqual({ code, message });
  });

  it("propaga los errores que no son de la simulación", async () => {
    const broken = assistantSnapshot();
    broken.data.movements.push({ ...broken.data.movements[0]!, id: "x", statementId: "nada" });
    await expect(run({ scenarios: [{ name: "Roto", facts: [] }], assumptions: [] }, broken)).rejects.toThrow("Un movimiento no tiene extracto.");
  });
});

describe("supuestos del motor en español", () => {
  const account = assistantSnapshot();
  it.each([
    [{ kind: "payment_policy", policy: "none" }, ["No pagas ningún extracto."]],
    [{ kind: "rate", cardId: "card-b", purchaseRateEa: null, advanceRateEa: new Decimal("0.3") }, ["Tasa de avances de 30,00% E.A. en Mastercard ficticia ···· 2222, para lo simulado y los intereses por venir."]],
    [{ kind: "default_installments", factIndex: 0, installments: 36 }, ["E, hecho 1: 36 cuotas, las de la tarjeta para esa moneda."]],
    [{ kind: "overdue_untouched", cardId: "card-c", cutoffDate: "2027-01-10", dueDate: "2027-01-25" }, ["El extracto vencido de Tarjeta archivada ···· 3333 (corte del 10 ene) queda sin pagar."]],
    [{ kind: "no_late_interest" }, ["No se calculan intereses de mora."]],
    [{ kind: "estimated_interest" }, ["Los intereses por venir son estimados: saldo al inicio de cada periodo por la tasa mensual."]],
    [{ kind: "horizon_capped", lastMonth: "2035-01" }, []],
    [{ kind: "habitual_spending", cards: [{ cardId: "card-a", status: "ok", statements: [], byCurrency: {
      COP: { median: new Decimal(100), min: new Decimal(50), max: new Decimal(200) }, USD: { median: new Decimal(5), min: new Decimal(0), max: new Decimal(9) } } }] },
    ["Gasto habitual de Visa ficticia ···· 1111: $100 por extracto (mediana; entre $50 y $200) y US$ 5,00."]],
  ] as const)("%j", (assumption, text) => {
    expect(assumptionText(account, assumption as never, "E")).toEqual(text);
  });
});

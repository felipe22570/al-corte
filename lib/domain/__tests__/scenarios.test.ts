import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { estimatedInterest } from "../deferral-cost";
import { paymentMonth, projectStatements } from "../months";
import { cardCredit, projectionInputOf, ScenarioError, simulateScenario, type ScenarioFact, type ScenarioResult, type ScenarioRun } from "../scenarios";
import { buildTransactionPlan } from "../transaction-plan";
import { assistantAccount, CARD_A, CARD_B } from "./fixtures/assistant-account";

const d = (value: string | number) => new Decimal(value);
const money = (value: Decimal | undefined) => value?.toFixed(2);
const diff = (result: ScenarioResult, month: string, cardId: string) => result.differences.find((item) => item.month === month && item.cardId === cardId);
const cardMonth = (run: ScenarioRun, month: string, cardId: string) => run.months.find((item) => item.month === month)?.cards.find((card) => card.cardId === cardId);
const purchase = (cardId: string, date: string, amount: number | string, installments?: number, extra: Partial<Extract<ScenarioFact, { type: "purchase" }>> = {}): ScenarioFact =>
  ({ type: "purchase", cardId, date, amount: d(amount), installments, ...extra });
const rejection = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ScenarioError);
    return { message: (error as ScenarioError).message, factIndex: (error as ScenarioError).factIndex };
  }
  throw new Error("La simulación debía rechazar el hecho.");
};

describe("situación de hoy (paridad con las pantallas)", () => {
  const account = assistantAccount();
  const result = simulateScenario(account, []);
  const screens = projectStatements(projectionInputOf(account)).statements;

  it("da el mismo pago mínimo por mes, tarjeta y moneda que los meses de las pantallas", () => {
    expect(result.horizonMonths).toBe(12);
    expect(result.differences).toEqual([]);
    for (const month of result.baseline.months) {
      for (const card of month.cards) {
        const statements = screens.filter((statement) => statement.cardId === card.cardId && paymentMonth(statement.dueDate) === month.month);
        expect(money(card.byCurrency.COP.minimum)).toBe(money(statements.reduce((total, statement) => total.plus(statement.recordedTotal).plus(statement.projectedTotal), d(0))));
        expect(money(card.byCurrency.USD.minimum)).toBe(money(statements.reduce((total, statement) => total.plus(statement.recordedUsd).plus(statement.projectedUsd), d(0))));
      }
    }
  });

  it("da la misma deuda que statement_currency_totals en los extractos ya cortados", () => {
    for (const [month, cardId] of [["2027-01", "card-a"], ["2027-01", "card-b"], ["2027-01", "card-c"], ["2027-02", "card-a"], ["2027-02", "card-b"]] as const) {
      const statement = screens.find((item) => item.cardId === cardId && paymentMonth(item.dueDate) === month)!;
      const card = cardMonth(result.baseline, month, cardId)!;
      expect(money(card.byCurrency.COP.debt)).toBe(money(statement.debt!.COP));
      expect(money(card.byCurrency.USD.debt)).toBe(money(statement.debt!.USD));
    }
    // Card A in February: $4.926.545,16 and US$158,83 (minimum plus principal still to be billed).
    expect(money(cardMonth(result.baseline, "2027-02", "card-a")!.byCurrency.COP.debt)).toBe("4926545.16");
  });

  it("da hoy el cupo de card_balances calculado a mano", () => {
    // Card B: $1.200.000 + $150.000 + $210.000 + $88.000 − $30.000 − $578.000 de pagos + $18.000 de interés facturado.
    expect(money(cardMonth(result.baseline, "2027-01", "card-b")!.available)).toBe("3942000.00");
    // Card A: $6.025.900 en pesos (39 cuotas de manejo de los extractos creados por las cuotas, cuotas previas restadas)
    // y US$156 a $4.200, más los intereses estimados ya cortados ($70.645,16 y US$2,72).
    expect(money(cardMonth(result.baseline, "2027-01", "card-a")!.available)).toBe(money(d(8000000).minus(6025900).minus(655200).minus("70645.16").minus("11424")));
  });

  it("declara la política, la TRM y los intereses estimados como supuestos", () => {
    expect(result.assumptions).toEqual(expect.arrayContaining([
      { kind: "payment_policy", policy: "minimum" }, { kind: "fx_rate", fxRate: d(4200), source: "latest" }, { kind: "estimated_interest" },
    ]));
  });
});

describe("compras hipotéticas", () => {
  const account = assistantAccount();

  it("$2.400.000 a 12 cuotas el 10 de febrero con corte 15 no cambia febrero y entra al pago del 2 de marzo, solo con capital", () => {
    const result = simulateScenario(account, [purchase("card-a", "2027-02-10", 2400000, 12)]);
    expect(diff(result, "2027-02", "card-a")).toBeUndefined();
    const march = diff(result, "2027-03", "card-a")!;
    expect(money(march.minimum.COP)).toBe("200000.00");
    expect(money(march.interest.COP)).toBe("0.00");
    expect(money(march.debt.COP)).toBe("2400000.00");
    // From the next statement, interest on the balance at the start of the period: $2.200.000 × 2 %.
    expect(money(diff(result, "2027-04", "card-a")!.minimum.COP)).toBe("244000.00");
    expect(money(diff(result, "2027-04", "card-a")!.interest.COP)).toBe("44000.00");
    expect(result.keyDates).toEqual({ firstAffectedMonth: "2027-03", lastSimulatedInstallmentMonth: "2028-02", simulatedInstallmentsAfterHorizon: false, debtFreeMonth: null });
    expect(result.horizonMonths).toBe(13);
  });

  it("con intereses por cuota, marzo sube capital más interés", () => {
    const result = simulateScenario(account, [purchase("card-b", "2027-02-10", 2400000, 12)]);
    expect(money(diff(result, "2027-03", "card-b")!.minimum.COP)).toBe("236000.00");
    expect(money(diff(result, "2027-03", "card-b")!.interest.COP)).toBe("36000.00");
  });

  it.each([
    ["card-a", "2027-02-15", "2027-03"], ["card-a", "2027-02-16", "2027-04"],
    ["card-b", "2027-02-28", "2027-03"], ["card-b", "2027-03-01", "2027-04"],
    ["card-b", "2027-04-30", "2027-05"], ["card-b", "2027-05-01", "2027-06"],
    ["card-b", "2028-02-29", "2028-03"], ["card-b", "2028-03-01", "2028-04"],
  ])("una compra en %s el %s entra al mes de pago %s", (cardId, date, month) => {
    const result = simulateScenario(account, [purchase(cardId, date, 100000, 1)]);
    // The credit may change before (the purchase lowers it from its date); the minimum only in its payment month.
    expect(result.differences.filter((item) => !item.minimum.COP.isZero()).map((item) => [item.month, money(item.minimum.COP)])).toEqual([[month, "100000.00"]]);
  });

  it.each(["card-a", "card-b"])("6 frente a 12 cuotas en %s: el capital suma P y la diferencia de intereses es la de R11", (cardId) => {
    const card = cardId === "card-a" ? CARD_A : CARD_B;
    const run = (installments: number) => simulateScenario(account, [purchase(cardId, "2027-02-10", 1200000, installments)]);
    const deferral = (installments: number) => buildTransactionPlan({
      cardId, type: "purchase", date: "2027-02-10", amount: "1200000", currency: "COP", installmentsCount: installments, interestFree: false, categoryId: null, merchant: "", note: "",
    }, {
      id: cardId, cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, purchaseRateEa: card.purchaseRateEa.toString(), advanceRateEa: card.advanceRateEa.toString(),
      advanceFee: card.advanceFee.toString(), amortizationMethod: card.amortizationMethod, interestMode: card.interestMode,
    }).deferral;
    const six = run(6);
    const twelve = run(12);
    for (const result of [six, twelve]) {
      const minimum = result.differences.reduce((total, item) => total.plus(item.minimum.COP), d(0));
      const interest = result.differences.reduce((total, item) => total.plus(item.interest.COP), d(0));
      expect(money(minimum.minus(interest))).toBe("1200000.00");
      expect(money(result.interestDifference.COP)).toBe(money(interest));
    }
    expect(money(twelve.interestDifference.COP.minus(six.interestDifference.COP))).toBe(money(estimatedInterest(deferral(12)).minus(estimatedInterest(deferral(6)))));
  });

  it("un avance suma su comisión en el mismo extracto y usa la tasa de avances", () => {
    const result = simulateScenario(account, [{ type: "cash_advance", cardId: "card-b", date: "2027-02-10", amount: d(1000000), installments: 2, fee: d(15000) }]);
    // $500.000 + 2,5 % de $1.000.000 + comisión de $15.000.
    expect(money(diff(result, "2027-03", "card-b")!.minimum.COP)).toBe("540000.00");
    expect(money(diff(result, "2027-04", "card-b")!.minimum.COP)).toBe("512500.00");
    const card = simulateScenario(account, [{ type: "cash_advance", cardId: "card-b", date: "2027-02-10", amount: d(100000) }]);
    // Sin cuotas, una sola y la comisión de la tarjeta ($20.000), sin intereses (D8).
    expect(money(diff(card, "2027-03", "card-b")!.minimum.COP)).toBe("120000.00");
  });

  it("una compra en dólares usa la TRM y las cuotas por defecto de la tarjeta, aparte de los pesos", () => {
    const result = simulateScenario(account, [purchase("card-a", "2027-02-20", 36, undefined, { currency: "USD" })]);
    expect(result.assumptions).toContainEqual({ kind: "default_installments", factIndex: 0, installments: 36 });
    const april = diff(result, "2027-04", "card-a")!;
    expect(money(april.minimum.USD)).toBe("1.00");
    expect(money(april.minimum.COP)).toBe("0.00");
    // Segunda cuota más el interés sobre US$35.
    expect(money(diff(result, "2027-05", "card-a")!.minimum.USD)).toBe("1.70");
    // The credit lowers by the US$35 still owed: the policy already paid the first dollar on 2 April.
    expect(money(april.available)).toBe("-147000.00");
  });
});

describe("pagos y abonos", () => {
  const account = assistantAccount();

  it("un abono que reduce el plazo quita cuotas al final", () => {
    const result = simulateScenario(account, [{ type: "prepayment", transactionId: "a-laptop", date: "2027-01-25", amount: d(600000) }]);
    // El extracto del 15 de febrero: interés sobre $1.800.000 y el abono ponderado por 9 de 31 días.
    expect(money(diff(result, "2027-03", "card-a")!.minimum.COP)).toBe("-8516.13");
    expect(money(diff(result, "2027-09", "card-a")!.minimum.COP)).toBe("-312000.00");
    expect(money(diff(result, "2027-10", "card-a")!.minimum.COP)).toBe("-306000.00");
    expect(money(diff(result, "2027-02", "card-a")!.available)).toBe("600000.00");
    expect(result.assumptions).toContainEqual({ kind: "prepayment_on_top", factIndex: 0 });
  });

  it("un abono que reduce la cuota conserva el plazo", () => {
    const result = simulateScenario(account, [{ type: "prepayment", transactionId: "a-laptop", date: "2027-01-25", amount: d(600000), effect: "reduce_installment" }]);
    expect(money(diff(result, "2027-03", "card-a")!.minimum.COP)).toBe("-83516.13");
    expect(money(diff(result, "2027-10", "card-a")!.minimum.COP)).toBe("-76500.00");
  });

  it("el pago total liquida las cuotas futuras de la moneda del pago", () => {
    const result = simulateScenario(account, [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "total" }]);
    expect(result.assumptions).toContainEqual({ kind: "payment_statement", factIndex: 0, cutoffDate: "2027-01-15" });
    // El mismo valor que la deuda total del extracto en pesos, redondeado al peso.
    expect(result.scenario.payments.find((payment) => payment.source === "fact")).toMatchObject({ amount: d(4926546), currency: "COP", statementCutoff: "2027-01-15" });
    for (const month of result.scenario.months.filter((item) => item.month >= "2027-03")) {
      const card = month.cards.find((item) => item.cardId === "card-a")!;
      expect(money(card.byCurrency.COP.debt)).toBe(money(card.byCurrency.COP.minimum));
    }
    expect(money(cardMonth(result.scenario, "2027-05", "card-a")!.byCurrency.COP.minimum)).toBe("75900.00");
    expect(money(cardMonth(result.scenario, "2027-05", "card-a")!.byCurrency.USD.minimum)).toBe(money(cardMonth(result.baseline, "2027-05", "card-a")!.byCurrency.USD.minimum));
  });

  it("el pago mínimo no cambia el plan ni lo que paga la política", () => {
    const result = simulateScenario(account, [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "minimum", statementCutoff: "2027-01-15" }]);
    expect(result.differences).toEqual([]);
  });

  it("otro valor cubre el mínimo y reparte el excedente con la prioridad de la tarjeta, marcando el supuesto", () => {
    const result = simulateScenario(account, [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "other", amount: d(2000000), statementCutoff: "2027-01-15" }]);
    expect(result.assumptions).toContainEqual({ kind: "allocation_assumed", factIndex: 0, cardId: "card-a", transactionIds: ["a-fridge", "a-laptop"] });
    expect(diff(result, "2027-03", "card-a")!.minimum.COP.lt(0)).toBe(true);
  });

  it("paga en dólares solo el saldo en dólares", () => {
    const result = simulateScenario(account, [{ type: "payment", cardId: "card-a", date: "2027-02-01", kind: "total", currency: "USD", statementCutoff: "2027-01-15" }]);
    expect(diff(result, "2027-04", "card-a")!.minimum.COP.isZero()).toBe(true);
    expect(diff(result, "2027-04", "card-a")!.minimum.USD.lt(0)).toBe(true);
  });

  it("cambia las cuotas restantes con un plan efectivo de más de 36 cuotas", () => {
    const result = simulateScenario(account, [{ type: "installment_change", transactionId: "b-trip", date: "2027-01-20", remaining: 36 }]);
    expect(result.horizonMonths).toBe(36);
    expect(result.keyDates.lastSimulatedInstallmentMonth).toBe("2030-01");
    // $27.777,78 de capital más 1,5 % de $1.000.000, frente a $215.000.
    expect(money(diff(result, "2027-02", "card-b")!.minimum.COP)).toBe("-172222.22");
  });
});

describe("suscripciones", () => {
  const account = assistantAccount();

  it("una suscripción nueva suma cada cobro", () => {
    const result = simulateScenario(account, [{ type: "new_subscription", cardId: "card-b", date: "2027-02-10", amount: d(50000) }]);
    expect(money(diff(result, "2027-03", "card-b")!.minimum.COP)).toBe("50000.00");
    expect(money(diff(result, "2028-01", "card-b")!.minimum.COP)).toBe("50000.00");
  });

  it("pausar desde una fecha quita los cobros desde esa fecha", () => {
    const result = simulateScenario(account, [{ type: "stop_subscription", subscriptionId: "sub-stream", date: "2027-03-01", mode: "pause" }]);
    expect(diff(result, "2027-03", "card-a")).toBeUndefined();
    expect(money(diff(result, "2027-04", "card-a")!.minimum.COP)).toBe("-45900.00");
  });

  it("cancelar una diferida quita sus cuotas y sus intereses previstos", () => {
    const result = simulateScenario(account, [{ type: "stop_subscription", subscriptionId: "sub-ai", date: "2027-02-01", mode: "cancel" }]);
    expect(money(diff(result, "2027-03", "card-a")!.minimum.USD)).toBe("-0.56");
    expect(money(diff(result, "2027-04", "card-a")!.minimum.USD)).toBe("-1.51");
  });

  it("una diferida nueva a 36 cuotas acumula una cuota por cobro y nunca suma el valor completo", () => {
    const result = simulateScenario(account, [{ type: "new_subscription", cardId: "card-a", date: "2027-02-20", amount: d(36), currency: "USD", installments: 36 }]);
    expect(money(diff(result, "2027-04", "card-a")!.minimum.USD)).toBe("1.00");
    expect(money(diff(result, "2027-05", "card-a")!.minimum.USD)).toBe("2.70");
    // Each monthly charge opens another plan: the view reaches the horizon of the first one and says there is more.
    expect(result.horizonMonths).toBe(38);
    expect(result.keyDates).toMatchObject({ lastSimulatedInstallmentMonth: "2030-03", simulatedInstallmentsAfterHorizon: true });
  });

  it("una anual nueva cobra una vez al año", () => {
    const result = simulateScenario(account, [{ type: "new_subscription", cardId: "card-b", date: "2027-02-10", amount: d(120000), frequency: "yearly", categoryId: "cat" }]);
    expect(result.differences.map((item) => item.month).filter((month, index, all) => all.indexOf(month) === index && diff(result, month, "card-b")!.minimum.COP.gt(0))).toEqual(["2027-03"]);
  });
});

describe("dólares y TRM", () => {
  it("sin TRM conserva los dólares y solo falta su equivalente en pesos", () => {
    const withRate = simulateScenario(assistantAccount(), []);
    const without = simulateScenario(assistantAccount({ fxRate: null }), []);
    const before = cardMonth(withRate.baseline, "2027-03", "card-a")!;
    const after = cardMonth(without.baseline, "2027-03", "card-a")!;
    expect(money(after.byCurrency.COP.minimum)).toBe(money(before.byCurrency.COP.minimum));
    expect(money(after.byCurrency.USD.minimum)).toBe(money(before.byCurrency.USD.minimum));
    expect(after.usdEquivalentCop).toBeNull();
    expect(before.usdEquivalentCop).not.toBeNull();
  });

  it("una compra en dólares sin TRM pide una, y la TRM del escenario la permite", () => {
    const fact = purchase("card-a", "2027-02-20", 10, 1, { currency: "USD" });
    expect(rejection(() => simulateScenario(assistantAccount({ fxRate: null }), [fact])).message).toBe("Falta la TRM para simular una compra en dólares. Indica una TRM.");
    const result = simulateScenario(assistantAccount({ fxRate: null }), [fact], { fxRate: d(4000) });
    expect(result.assumptions).toContainEqual({ kind: "fx_rate", fxRate: d(4000), source: "scenario" });
    expect(money(diff(result, "2027-04", "card-a")!.minimum.USD)).toBe("10.00");
  });

  it("otra TRM solo cambia el cupo y los equivalentes", () => {
    const result = simulateScenario(assistantAccount(), [], { fxRate: d(5200) });
    const april = diff(result, "2027-04", "card-a")!;
    expect(april.minimum.COP.isZero() && april.minimum.USD.isZero()).toBe(true);
    expect(april.available.lt(0)).toBe(true);
  });
});

describe("tasas distintas (D74)", () => {
  it("cambia los intereses estimados de los extractos sin cortar, no los cortados ni los de avances", () => {
    const result = simulateScenario(assistantAccount(), [], { rates: { "card-a": { purchaseRateEa: d("0.195618171461535251632836") } } });
    expect(diff(result, "2027-02", "card-a")).toBeUndefined();
    // Nevera $400.000 y portátil $2.400.000 pasan de 2 % a 1,5 %; el avance sigue en 2,5 %.
    expect(money(diff(result, "2027-03", "card-a")!.interest.COP)).toBe("-14000.00");
    expect(result.assumptions).toContainEqual({ kind: "rate", cardId: "card-a", purchaseRateEa: d("0.195618171461535251632836"), advanceRateEa: null });
  });

  it("aplica la tasa de avances del escenario a un avance hipotético y a los intereses de un avance real", () => {
    const result = simulateScenario(assistantAccount(), [{ type: "cash_advance", cardId: "card-b", date: "2027-02-10", amount: d(1000000), installments: 2 }],
      { rates: { "card-b": { advanceRateEa: d("0.268241794562545318301696") }, "card-a": { advanceRateEa: d("0.268241794562545318301696") } } });
    // $500.000 + 2 % de $1.000.000 + $20.000 de comisión.
    expect(money(diff(result, "2027-03", "card-b")!.minimum.COP)).toBe("540000.00");
    // Avance real de la tarjeta A: $750.000 al 2 % en lugar de 2,5 %.
    expect(money(diff(result, "2027-03", "card-a")!.interest.COP)).toBe("-3750.00");
  });
});

describe("horizonte (D70)", () => {
  it("una compra a 36 cuotas en el mes 30 llega al mes 66", () => {
    const result = simulateScenario(assistantAccount(), [purchase("card-a", "2029-07-10", 3600000, 36)], { policy: "none" });
    expect(result.horizonMonths).toBe(66);
    expect(result.scenario.months.at(-1)!.month).toBe("2032-07");
    expect(result.keyDates.lastSimulatedInstallmentMonth).toBe("2032-07");
  });

  it("nada pasa de 72 meses", () => {
    const result = simulateScenario(assistantAccount(), [purchase("card-a", "2032-01-10", 3600000, 36)], { policy: "none" });
    expect(result.horizonMonths).toBe(72);
    expect(result.scenario.months.at(-1)!.month).toBe("2033-01");
    expect(result.assumptions).toContainEqual({ kind: "horizon_capped", lastMonth: "2035-01" });
    expect(result.keyDates).toMatchObject({ lastSimulatedInstallmentMonth: "2033-01", simulatedInstallmentsAfterHorizon: true });
    expect(rejection(() => simulateScenario(assistantAccount(), [purchase("card-a", "2033-02-01", 1000, 1)], { policy: "none" })).message).toBe("La fecha supera el horizonte de 72 meses.");
  });
});

describe("política de pago supuesta (D72)", () => {
  const account = assistantAccount();
  const minimum = simulateScenario(account, []);
  const total = simulateScenario(account, [], { policy: "total" });
  const none = simulateScenario(account, [], { policy: "none" });

  it("el mínimo paga cada extracto el día límite y la deuda baja con las cuotas", () => {
    expect(minimum.baseline.payments.find((payment) => payment.cardId === "card-a" && payment.statementCutoff === "2027-01-15" && payment.currency === "COP")).toMatchObject({ date: "2027-02-02", amount: d(1376546) });
    expect(cardMonth(minimum.baseline, "2027-03", "card-a")!.byCurrency.COP.debt.gt(cardMonth(minimum.baseline, "2027-04", "card-a")!.byCurrency.COP.debt)).toBe(true);
  });

  it("el total deja sin capital pendiente desde el primer pago", () => {
    for (const month of total.baseline.months.filter((item) => item.month >= "2027-03")) {
      for (const card of month.cards) expect(money(card.byCurrency.COP.debt)).toBe(money(card.byCurrency.COP.minimum));
    }
    expect(total.keyDates.debtFreeMonth).toBeNull();
  });

  it("ninguno no paga nada y el cupo baja", () => {
    expect(none.baseline.payments).toEqual([]);
    expect(none.assumptions).toContainEqual({ kind: "no_late_interest" });
    const available = (result: ScenarioResult) => cardMonth(result.baseline, "2027-03", "card-a")!.available;
    expect(available(none).lt(available(minimum))).toBe(true);
    expect(available(minimum).lt(available(total))).toBe(true);
  });

  it("marca el mes sin deuda cuando ya no queda capital por facturar", () => {
    const account = assistantAccount();
    const light = { ...account, subscriptions: account.subscriptions.filter((subscription) => subscription.id !== "sub-ai"),
      targets: account.targets.filter((target) => target.currency === "COP") };
    expect(simulateScenario(light, [], { policy: "total" }).keyDates.debtFreeMonth).toBe("2027-03");
  });

  it("deja como están los extractos vencidos sin marcar y lo declara", () => {
    const account = assistantAccount();
    const late = { ...account, today: "2027-01-27" };
    const result = simulateScenario(late, []);
    expect(result.assumptions).toEqual(expect.arrayContaining([
      { kind: "overdue_untouched", cardId: "card-c", cutoffDate: "2027-01-10", dueDate: "2027-01-25" }, { kind: "no_late_interest" },
    ]));
  });

  it("respeta el mínimo del banco y lo ya pagado", () => {
    const account = assistantAccount();
    const statements = account.statements.map((statement) => statement.cardId === "card-b" && statement.cutoffDate === "2027-01-31" ? { ...statement, bankMinimum: { COP: d(273001) } } : statement);
    const result = simulateScenario({ ...account, statements }, []);
    expect(result.baseline.payments.find((payment) => payment.cardId === "card-b" && payment.statementCutoff === "2027-01-31")!.amount.toString()).toBe("273001");
  });
});

describe("rechazos", () => {
  const account = assistantAccount();
  it.each([
    [[purchase("card-a", "2027-01-15", 1000, 1)], "Los hechos empiezan en el periodo abierto de la tarjeta, desde el 2027-01-16."],
    [[purchase("card-c", "2027-02-01", 1000, 1)], "La tarjeta está archivada."],
    [[purchase("card-z", "2027-02-01", 1000, 1)], "La tarjeta no existe."],
    [[purchase("card-a", "2027-02-01", 1000, 37)], "Elige entre 1 y 36 cuotas."],
    [[purchase("card-a", "2027-02-01", 0, 1)], "El valor debe ser mayor que cero."],
    [[purchase("card-a", "2027-02-01", "0.10", 36)], "El valor es muy pequeño para esa cantidad de cuotas."],
    [[{ type: "prepayment", transactionId: "a-laptop", date: "2027-01-25", amount: d(3000000) }], "El abono supera el saldo pendiente de la compra."],
    [[{ type: "prepayment", transactionId: "nada", date: "2027-01-25", amount: d(1) }], "La compra no existe."],
    [[{ type: "payment", cardId: "card-a", date: "2027-02-10", kind: "minimum", statementCutoff: "2027-02-15" }], "Solo puedes simular el pago de un extracto ya cortado en la fecha del pago."],
    [[{ type: "installment_change", transactionId: "a-market-jan", date: "2027-01-25", remaining: 3 }], "Esa compra no tiene cuotas que cambiar."],
    [[{ type: "stop_subscription", subscriptionId: "sub-gym", date: "2027-02-01", mode: "cancel" }], "La suscripción ya no está activa."],
    [[{ type: "stop_subscription", subscriptionId: "nada", date: "2027-02-01", mode: "cancel" }], "La suscripción no existe."],
    [[{ type: "new_subscription", cardId: "card-a", date: "2027-02-01", amount: d(0) }], "El valor debe ser mayor que cero."],
  ] as Array<[ScenarioFact[], string]>)("rechaza %j", (facts, message) => {
    expect(rejection(() => simulateScenario(account, facts))).toEqual({ message, factIndex: 0 });
  });

  it("indica cuál hecho se rechazó", () => {
    expect(rejection(() => simulateScenario(account, [purchase("card-a", "2027-02-01", 1000, 1), purchase("card-a", "2027-02-02", 1000, 40)])).factIndex).toBe(1);
  });

  it("no acepta pausar dos veces la misma suscripción", () => {
    const stop = (date: string): ScenarioFact => ({ type: "stop_subscription", subscriptionId: "sub-stream", date, mode: "pause" });
    expect(rejection(() => simulateScenario(account, [stop("2027-02-01"), stop("2027-03-01")])).factIndex).toBe(1);
  });
});

describe("gasto habitual en la simulación (D75)", () => {
  it("suma la mediana a cada extracto sin cortar, aparte y estimada, y solo lo que falta al abierto", () => {
    const result = simulateScenario(assistantAccount(), [], { habitual: true });
    expect(result.differences).toEqual([]);
    // Tarjeta A: mediana de $320.000, $410.000, $475.000 y $480.000; el extracto abierto ya tiene $120.000.
    expect(money(cardMonth(result.baseline, "2027-03", "card-a")!.byCurrency.COP.habitual)).toBe("322500.00");
    expect(money(cardMonth(result.baseline, "2027-04", "card-a")!.byCurrency.COP.habitual)).toBe("442500.00");
    expect(cardMonth(result.baseline, "2027-04", "card-a")!.byCurrency.COP.minimum.minus(cardMonth(simulateScenario(assistantAccount(), []).baseline, "2027-04", "card-a")!.byCurrency.COP.minimum).toString()).toBe("442500");
    const habitual = result.assumptions.find((item) => item.kind === "habitual_spending");
    expect(habitual && habitual.kind === "habitual_spending" && habitual.cards.map((card) => [card.cardId, card.status])).toEqual([["card-a", "ok"], ["card-b", "insufficient"]]);
  });

  it("suma también el gasto habitual en dólares, sin TRM solo como dólares", () => {
    const account = assistantAccount({ fxRate: null });
    const movements = account.movements.concat(["2026-10-15", "2026-11-15", "2026-12-15"].map((cutoff, index) => ({
      id: `usd-${index}`, cardId: "card-a", statementId: `st:card-a:${cutoff}`, type: "purchase" as const, date: cutoff, amount: d(10 + index), currency: "USD" as const,
      amountCop: d(40000), fxRate: d(4000), installmentsCount: 1, source: "manual" as const, categoryId: null, subscriptionId: null,
    })));
    const result = simulateScenario({ ...account, movements }, [], { habitual: true });
    expect(money(cardMonth(result.baseline, "2027-04", "card-a")!.byCurrency.USD.habitual)).toBe("10.50");
    expect(cardMonth(result.baseline, "2027-04", "card-a")!.usdEquivalentCop).toBeNull();
  });
});

describe("cupo (D73)", () => {
  const limit = d(1000000);
  it("valora los dólares a la TRM, resta las cuotas previas y cuenta el interés facturado hasta la fecha", () => {
    const credit = cardCredit({
      creditLimit: limit, asOf: "2027-01-20", fxRate: d(4000),
      movements: [
        { type: "purchase", currency: "COP", amount: d(300000), amountCop: d(300000) }, { type: "payment", currency: "COP", amount: d(100000), amountCop: d(100000) },
        { type: "purchase", currency: "USD", amount: d(10), amountCop: d(41000) }, { type: "refund", currency: "USD", amount: d(2), amountCop: d(8200) },
      ],
      rows: [
        { principal: d(50000), interest: d(0), cutoffDate: null, beforeTracking: true, currency: "COP", principalCop: d(50000), interestCop: d(0) },
        { principal: d(50000), interest: d(3000), cutoffDate: "2027-01-15", beforeTracking: false, currency: "COP", principalCop: d(50000), interestCop: d(3000) },
        { principal: d(50000), interest: d(2000), cutoffDate: "2027-02-15", beforeTracking: false, currency: "COP", principalCop: d(50000), interestCop: d(2000) },
        { principal: d(1), interest: d("0.5"), cutoffDate: "2027-01-15", beforeTracking: false, currency: "USD", principalCop: d(4100), interestCop: d(2050) },
      ],
    });
    // Pesos: 300.000 − 100.000 − 50.000 + 3.000; dólares: 10 − 2 + 0,5 = 8,5 × 4.000.
    expect(credit).toMatchObject({ copUsed: d(153000), usdNet: d("8.5"), used: d(187000), available: d(813000), fxEstimated: false, referenceComplete: true });
    expect(credit.utilization.toString()).toBe("0.187");
  });

  it("sin TRM usa el equivalente de cada movimiento y avisa si falta alguno", () => {
    const credit = cardCredit({
      creditLimit: d(0), asOf: "2027-01-20", fxRate: null,
      movements: [{ type: "purchase", currency: "USD", amount: d(10), amountCop: d(41000) }, { type: "payment", currency: "USD", amount: d(1), amountCop: null }],
      rows: [{ principal: d(1), interest: d(0), cutoffDate: null, beforeTracking: true, currency: "USD", principalCop: d(4100), interestCop: d(0) }],
    });
    expect(credit).toMatchObject({ used: d(36900), utilization: d(0), fxEstimated: true, referenceComplete: false });
  });
});

describe("casos de borde", () => {
  it("la entrada de las pantallas resta los abonos de un cargo de una cuota y completa los valores por defecto, igual que el motor", () => {
    const account = assistantAccount();
    const targets = account.targets.map((target) => target.id === "a-market-jan" ? { ...target, prepayments: [{ amount: d(20000), amountCop: d(20000), date: "2027-01-19" }] } : target);
    const subscriptions = account.subscriptions.map((subscription) => ({ ...subscription, trialEndsAt: undefined, installmentsCount: undefined }));
    const changed = { ...account, targets, subscriptions, prepaymentBases: undefined };
    const input = projectionInputOf(changed);
    expect(input.movements.find((movement) => movement.id === "a-market-jan")!.amount!.toString()).toBe("100000");
    expect(input.prepaymentBases).toEqual([]);
    expect(input.subscriptions[0]).toMatchObject({ trialEndsAt: null, installmentsCount: 1 });
    const screens = projectStatements(input).statements.find((statement) => statement.cardId === "card-a" && statement.cutoffDate === "2027-02-15")!;
    expect(money(cardMonth(simulateScenario(changed, []).baseline, "2027-03", "card-a")!.byCurrency.COP.minimum)).toBe(money(screens.recordedTotal.plus(screens.projectedTotal)));
  });

  it("rechaza datos incompletos", () => {
    const account = assistantAccount();
    const statements = account.statements.filter((statement) => !(statement.cardId === "card-b" && statement.cutoffDate === "2027-05-31"));
    expect(() => projectionInputOf({ ...account, statements })).toThrow("Falta el extracto de una cuota.");
    expect(() => simulateScenario({ ...account, statements }, [])).toThrow("Falta el extracto de una cuota.");
    const movements = [...account.movements, { ...account.movements[0]!, id: "x", statementId: "nada" }];
    expect(() => simulateScenario({ ...account, movements }, [])).toThrow("Un movimiento no tiene extracto.");
  });

  it("una tarjeta nueva sin extractos recibe compras, pagos y abonos en extractos virtuales", () => {
    const account = assistantAccount();
    const withCard = { ...account, cards: [...account.cards, { ...CARD_A, id: "card-d", handlingFee: d(0), creditLimit: d(1000000) }] };
    const result = simulateScenario(withCard, [
      purchase("card-d", "2027-01-20", 1200000, 6),
      { type: "payment", cardId: "card-d", date: "2027-03-01", kind: "minimum" },
      { type: "prepayment", transactionId: "scenario:0", date: "2027-03-05", amount: d(300000) },
    ]);
    expect(money(diff(result, "2027-03", "card-d")!.minimum.COP)).toBe("200000.00");
    // $700.000 al 2 % más el abono de $300.000 por 17 de 28 días.
    expect(money(diff(result, "2027-04", "card-d")!.minimum.COP)).toBe("217642.86");
    expect(money(diff(result, "2027-07", "card-d")!.minimum.COP)).toBe("102000.00");
    expect(result.scenario.payments.filter((payment) => payment.cardId === "card-d" && payment.statementCutoff === "2027-02-15").map((payment) => payment.source)).toEqual(["fact"]);
  });

  it("ordena los hechos y los cobros del mismo día", () => {
    const result = simulateScenario(assistantAccount(), [
      { type: "new_subscription", cardId: "card-a", date: "2027-02-08", amount: d(10000) }, purchase("card-a", "2027-02-08", 5000, 1),
    ]);
    expect(money(diff(result, "2027-03", "card-a")!.minimum.COP)).toBe("15000.00");
  });

  it("una diferida nueva en una tarjeta con intereses por cuota los suma en cada cuota", () => {
    const result = simulateScenario(assistantAccount(), [{ type: "new_subscription", cardId: "card-b", date: "2027-02-10", amount: d(30000), installments: 3 }]);
    expect(money(diff(result, "2027-03", "card-b")!.minimum.COP)).toBe("10450.00");
    expect(money(diff(result, "2027-04", "card-b")!.minimum.COP)).toBe("20750.00");
  });

  it("pagar un extracto sin cargos deja el valor como saldo a favor", () => {
    const result = simulateScenario(assistantAccount(), [{ type: "payment", cardId: "card-b", date: "2027-07-03", kind: "other", amount: d(1000), statementCutoff: "2027-06-30" }]);
    expect(result.scenario.payments).toContainEqual({ cardId: "card-b", statementCutoff: "2027-06-30", date: "2027-07-03", currency: "COP", amount: d(1000), source: "fact" });
  });

  it("no paga con la política un extracto ya marcado", () => {
    const account = assistantAccount();
    const statements = account.statements.map((statement) => statement.cardId === "card-b" && statement.cutoffDate === "2027-01-31" ? { ...statement, paidByCurrency: { COP: "2027-01-19", USD: null } } : statement);
    expect(simulateScenario({ ...account, statements }, []).baseline.payments.some((payment) => payment.cardId === "card-b" && payment.statementCutoff === "2027-01-31")).toBe(false);
  });

  it("compara meses que solo existen en uno de los dos escenarios", () => {
    const result = simulateScenario(assistantAccount(), [
      purchase("card-a", "2027-02-10", 2400000, 24), { type: "stop_subscription", subscriptionId: "sub-antivirus", date: "2027-02-01", mode: "cancel" },
    ]);
    expect(result.horizonMonths).toBe(25);
    expect(money(diff(result, "2027-04", "card-b")!.minimum.COP)).toBe("-119900.00");
    expect(money(diff(result, "2028-04", "card-b")!.minimum.COP)).toBe("-119900.00");
    expect(money(diff(result, "2028-04", "card-b")!.available)).toBe(money(cardMonth(result.baseline, "2028-04", "card-b")!.available.negated()));
  });

  it("cambia las cuotas de una compra sin intereses sin agregarle intereses", () => {
    const result = simulateScenario(assistantAccount(), [
      purchase("card-b", "2027-02-10", 1200000, 6, { interestFree: true }), { type: "installment_change", transactionId: "scenario:0", date: "2027-03-05", remaining: 2 },
    ]);
    expect(money(diff(result, "2027-04", "card-b")!.minimum.COP)).toBe("500000.00");
    expect(money(diff(result, "2027-04", "card-b")!.interest.COP)).toBe("0.00");
    expect(result.differences.some((item) => item.month === "2027-07" && !item.minimum.COP.isZero())).toBe(false);
  });

  it("no declara intereses estimados si ningún extracto los tiene", () => {
    const account = assistantAccount();
    const onlyB = {
      ...account, cards: account.cards.filter((card) => card.id === "card-b"), statements: account.statements.filter((statement) => statement.cardId === "card-b"),
      movements: account.movements.filter((movement) => movement.cardId === "card-b"), targets: account.targets.filter((target) => target.cardId === "card-b"),
      subscriptions: account.subscriptions.filter((subscription) => subscription.cardId === "card-b"), prepaymentBases: [],
    };
    expect(simulateScenario(onlyB, []).assumptions.some((item) => item.kind === "estimated_interest")).toBe(false);
  });
});

describe("opciones del asistente (paso 58)", () => {
  it("amplía el horizonte hasta el mes pedido, sin pasar de 72 meses", () => {
    expect(simulateScenario(assistantAccount(), [], { untilMonth: "2028-06", policy: "none" }).horizonMonths).toBe(17);
    expect(simulateScenario(assistantAccount(), [], { untilMonth: "2026-06", policy: "none" }).horizonMonths).toBe(12);
    const capped = simulateScenario(assistantAccount(), [], { untilMonth: "2040-01", policy: "none" });
    expect(capped.horizonMonths).toBe(72);
    expect(capped.assumptions).toContainEqual({ kind: "horizon_capped", lastMonth: "2040-01" });
  });

  it("una suscripción nueva cobra el día indicado desde su inicio", () => {
    const result = simulateScenario(assistantAccount(), [{ type: "new_subscription", cardId: "card-a", date: "2027-02-10", billingDay: 5, amount: d(10000) }]);
    // El 5 de febrero es antes del inicio: el primer cobro es el 5 de marzo, en el extracto del 15 de marzo (pago en abril).
    expect(diff(result, "2027-03", "card-a")).toBeUndefined();
    expect(money(diff(result, "2027-04", "card-a")!.minimum.COP)).toBe("10000.00");
    expect(rejection(() => simulateScenario(assistantAccount(), [{ type: "new_subscription", cardId: "card-a", date: "2027-02-10", billingDay: 32, amount: d(1) }])).message).toBe("Día de cobro inválido");
  });
});

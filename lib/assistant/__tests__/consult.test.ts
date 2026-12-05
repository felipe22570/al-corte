import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { memoryDataSource, type AssistantAccount } from "../account";
import { consult } from "../consult";
import { createToolSession, ToolError } from "../session";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool results are plain JSON for the model
type Result = Record<string, unknown> & { rows?: any[]; groups?: any[]; totals?: any };
const run = async (input: unknown, account: AssistantAccount = assistantSnapshot()) => (await consult(createToolSession(memoryDataSource(account), ASSISTANT_TODAY), input)) as Result;
const failure = async (input: unknown, account?: AssistantAccount) => {
  try {
    await run(input, account);
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return { code: (error as ToolError).code, message: (error as ToolError).message };
  }
  throw new Error("La consulta debía fallar.");
};

describe("Consultar: movimientos por fecha de compra (D5)", () => {
  it("suma compras, avances y devoluciones de un mes, pesos y dólares aparte", async () => {
    const result = await run({ dataset: "movements", filters: { from: "2026-12-01", to: "2026-12-31" } });
    expect(result.criterion).toBe("purchase_date_D5");
    // $380.000 + $45.900 + $95.000 + $450.000 + $210.000 + $1.200.000; US$120 + US$20.
    expect(result.totals).toEqual({ COP: { sum: { amount: "2380900.00", display: "$2.380.900" }, count: 6 }, USD: { sum: { amount: "140.00", display: "US$ 140,00" }, count: 2 } });
    expect(result.notes).toEqual(expect.arrayContaining(["Sin filtro de tipo se cuentan compra, avance, devolución (D5).", "Los dólares van aparte de los pesos; nunca se suman (D33)."]));
    expect(result.rows![0]).toMatchObject({ date: { date: "2026-12-28", display: "28 dic 2026" }, card: { id: "card-a", name: "Visa ficticia ···· 1111" }, merchant: "Mercado Ejemplo" });
    expect(result.dataStart).toEqual({ date: "2026-06-10", display: "10 jun 2026" });
  });

  it("resta las devoluciones y filtra por comercio sin importar tildes ni mayúsculas", async () => {
    const result = await run({ dataset: "movements", filters: { merchant: "cafe ejemplo" }, metrics: ["sum", "count", "avg", "min", "max", "median"] });
    expect(result.totals!.COP).toEqual({
      sum: { amount: "58000.00", display: "$58.000" }, count: 2, avg: { amount: "29000.00", display: "$29.000" },
      min: { amount: "-30000.00", display: "-$30.000" }, max: { amount: "88000.00", display: "$88.000" }, median: { amount: "29000.00", display: "$29.000" },
    });
    expect(result.rows!.find((row) => row.type.value === "refund")).toMatchObject({ amount: { amount: "30000.00" } });
  });

  it("agrupa por mes de compra y tarjeta, y ordena por valor", async () => {
    const result = await run({ dataset: "movements", groupBy: ["purchaseMonth", "card"], sort: { by: "value", dir: "desc" } });
    expect(result.groups![0]).toEqual({ key: { purchaseMonth: { month: "2026-11", display: "Noviembre 2026" }, card: { id: "card-a", name: "Visa ficticia ···· 1111" } },
      COP: { sum: { amount: "4055900.00", display: "$4.055.900" }, count: 3 } });
    expect(result.rows).toBeUndefined();
    expect(result.truncated).toBe(false);
  });

  it("muestra el tipo pedido y el equivalente en pesos de los dólares", async () => {
    const result = await run({ dataset: "movements", filters: { types: ["interest"], currency: "COP" } });
    expect(result.totals).toEqual({ COP: { sum: { amount: "60000.00", display: "$60.000" }, count: 3 } });
    const usd = await run({ dataset: "movements", filters: { currency: "USD", types: ["purchase"] }, limit: 1, sort: { by: "date", dir: "asc" } });
    expect(usd.rows).toEqual([expect.objectContaining({ amount: { amount: "120.00", display: "US$ 120,00" }, copReference: { amount: "480000.00", display: "$480.000" } })]);
    expect(usd.truncated).toBe(true);
    expect(usd.totalRows).toBe(3);
  });
});

describe("Consultar: cargos por mes de pago (R7)", () => {
  it("suma el pago de febrero con lo previsto y lo estimado, y no lo mezcla con el mes de compra", async () => {
    const result = await run({ dataset: "charges", filters: { paymentMonthFrom: "2027-02", paymentMonthTo: "2027-02" } });
    expect(result.criterion).toBe("payment_month_R7");
    expect(result.totals!.COP.sum).toEqual({ amount: "1760345.16", display: "$1.760.345" });
    expect(result.totals!.USD.sum).toEqual({ amount: "7.17", display: "US$ 7,17" });
    // La misma compra a cuotas: $3.600.000 en noviembre por mes de compra, $300.000 en febrero por mes de pago.
    const byPayment = await run({ dataset: "charges", filters: { merchant: "tecnologia", paymentMonthFrom: "2027-02", paymentMonthTo: "2027-02" } });
    const byPurchase = await run({ dataset: "movements", filters: { merchant: "tecnologia" } });
    expect([byPayment.criterion, byPayment.totals!.COP.sum.amount]).toEqual(["payment_month_R7", "300000.00"]);
    expect([byPurchase.criterion, byPurchase.totals!.COP.sum.amount]).toEqual(["purchase_date_D5", "3600000.00"]);
  });

  it("agrupa por concepto, marca lo estimado y lo previsto, y filtra por origen y categoría", async () => {
    const result = await run({ dataset: "charges", filters: { paymentMonthFrom: "2027-03", paymentMonthTo: "2027-03", cardIds: ["card-a"] }, groupBy: ["concept"] });
    // $1.020.650 en pesos, el mínimo de marzo de la Visa; US$5,01 de cuotas y US$3,04 de intereses estimados.
    expect(result.groups!.map((group) => [group.key.concept.label, group.COP?.sum.amount, group.USD?.sum.amount])).toEqual([
      ["Cuota de manejo", "30000.00", undefined], ["Cuotas", "750000.00", "5.01"], ["Intereses", "74750.00", "3.04"],
      ["Compras", "120000.00", undefined], ["Suscripciones", "45900.00", undefined],
    ]);
    const projected = await run({ dataset: "charges", filters: { origin: "projected", paymentMonthFrom: "2027-03", paymentMonthTo: "2027-03", types: ["subscriptions"] } });
    expect(projected.rows).toEqual([expect.objectContaining({ merchant: "Streaming", origin: "projected", estimated: true, subscriptionId: "sub-stream" })]);
    const uncategorized = await run({ dataset: "charges", filters: { categoryIds: ["none"], paymentMonthFrom: "2027-02", paymentMonthTo: "2027-02" }, groupBy: ["category"] });
    expect(uncategorized.groups!.map((group) => group.key.category)).toEqual([{ id: "none", name: "Sin categoría" }]);
    expect(result.notes).toContain("Hay compromisos posteriores a los 12 meses proyectados.");
  });

  it("agrupa por comercio y por mes de pago", async () => {
    const result = await run({ dataset: "charges", filters: { types: ["refunds"] }, groupBy: ["merchant", "paymentMonth"] });
    expect(result.groups).toEqual([{ key: { merchant: "Café Ejemplo", paymentMonth: { month: "2027-02", display: "Febrero 2027" } }, COP: { sum: { amount: "-30000.00", display: "-$30.000" }, count: 1 } }]);
  });
});

describe("Consultar: extractos, meses, compras a cuotas, tarjetas, suscripciones y pagos", () => {
  it("da por extracto y moneda el mínimo, la deuda total, el estado y las marcas", async () => {
    const result = await run({ dataset: "statements", filters: { cardIds: ["card-a"], from: "2027-01-15", to: "2027-01-15" } });
    expect(result.rows).toEqual([
      expect.objectContaining({ currency: "COP", minimum: { amount: "1376545.16", display: "$1.376.545" }, totalDebt: { amount: "4926545.16", display: "$4.926.545" },
        status: { value: "pending", label: "Por pagar" }, estimated: true, markedPaid: false, reconciled: false }),
      expect.objectContaining({ currency: "USD", minimum: { amount: "7.17", display: "US$ 7,17" }, totalDebt: { amount: "158.83", display: "US$ 158,83" } }),
    ]);
    const paid = await run({ dataset: "statements", filters: { status: ["paid"], origin: "real", currency: "USD" } });
    expect(paid.rows).toEqual([expect.objectContaining({ cutoff: { date: "2026-12-15", display: "15 dic 2026" }, markedPaid: true })]);
    const byMonth = await run({ dataset: "statements", filters: { paymentMonthFrom: "2027-02", paymentMonthTo: "2027-02" }, groupBy: ["paymentMonth", "currency"] });
    expect(byMonth.groups!.map((group) => [group.key.currency, (group.COP ?? group.USD).sum.amount])).toEqual([["COP", "1760345.16"], ["USD", "7.17"]]);
  });

  it("muestra el valor del banco de un extracto cuando está registrado", async () => {
    const account = assistantSnapshot();
    const statement = account.data.statements.find((item) => item.cardId === "card-b" && item.cutoffDate === "2027-01-31")!;
    account.bank[statement.id] = { COP: { realMinimum: new Decimal(273001), realTotal: new Decimal(1073001) } };
    const result = await run({ dataset: "statements", filters: { cardIds: ["card-b"], paymentMonthFrom: "2027-02", paymentMonthTo: "2027-02" } }, account);
    expect(result.rows![0]).toMatchObject({ bankMinimum: { amount: "273001.00" }, bankTotal: { amount: "1073001.00" } });
  });

  it("lista los meses de pago con su estado y sus totales por moneda", async () => {
    const result = await run({ dataset: "months", filters: { paymentMonthFrom: "2027-01", paymentMonthTo: "2027-03" } });
    expect(result.rows!.map((row) => [row.paymentMonth.month, row.status.label, row.total.COP.display, row.total.USD?.display])).toEqual([
      ["2027-01", "Por pagar", "$1.607.500", "US$ 3,89"], ["2027-02", "Por pagar", "$1.760.345", "US$ 7,17"], ["2027-03", "Abierto", "$1.341.650", "US$ 8,05"],
    ]);
    expect(result.rows![1]).toMatchObject({ totalDebt: { COP: { amount: "6610345.16" }, USD: { amount: "158.83" } }, usdCopReference: { amount: "28736.00" }, estimated: true });
    const open = await run({ dataset: "months", filters: { status: ["open"] }, limit: 1 });
    expect(open.rows![0].paymentMonth.month).toBe("2027-03");
    expect(open.totals).toBeUndefined();
    const later = await consult(createToolSession(memoryDataSource(assistantSnapshot()), "2027-02-10"), { dataset: "months", filters: { paymentMonthFrom: "2027-02", paymentMonthTo: "2027-02" } }) as Result;
    expect(later.rows![0].status.label).toBe("Vencido");
  });

  it("muestra un mes sin extractos y el equivalente en pesos incompleto sin TRM", async () => {
    const account = assistantSnapshot({ fxRate: null });
    const session = createToolSession(memoryDataSource(account), "2031-06-10");
    const months = await consult(session, { dataset: "months", filters: { paymentMonthFrom: "2031-06", paymentMonthTo: "2031-06" } }) as Result;
    expect(months.rows![0].status).toEqual({ value: null, label: "Sin extractos" });
    const march = await run({ dataset: "months", filters: { paymentMonthFrom: "2027-03", paymentMonthTo: "2027-03" } }, account);
    expect(march.rows![0].usdCopReference).toBeNull();
    const charges = await run({ dataset: "charges", filters: { currency: "USD", paymentMonthFrom: "2027-03", paymentMonthTo: "2027-03" } }, account);
    expect(charges.notes).toContain("No hay TRM: falta el equivalente en pesos de los dólares.");
  });

  it("da cada compra a cuotas con su cuota actual, saldo, última cuota e intereses estimados", async () => {
    const result = await run({ dataset: "plans", filters: { status: ["in_progress"], cardIds: ["card-a"], currency: "COP" } });
    const laptop = result.rows!.find((row) => row.transactionId === "a-laptop")!;
    expect(laptop).toMatchObject({
      installment: { current: 3, count: 10, display: "Cuota 3 de 10", value: { amount: "300000.00" } }, pendingPrincipal: { amount: "2400000.00", display: "$2.400.000" },
      lastInstallment: { cutoff: { date: "2027-09-15" }, due: { date: "2027-10-02" }, paymentMonth: { month: "2027-10" } }, rate: { display: "26,82% E.A." },
    });
    expect(result.rows!.find((row) => row.transactionId === "a-fridge")).toMatchObject({ installment: { display: "Cuota 9 de 10" }, pendingPrincipal: { amount: "400000.00" } });
    const finished = await consult(createToolSession(memoryDataSource(assistantSnapshot()), "2027-06-20"), { dataset: "plans", filters: { status: ["finished"] } }) as Result;
    expect(finished.rows!.map((row) => row.transactionId)).toEqual(expect.arrayContaining(["a-fridge", "a-advance"]));
    const grouped = await run({ dataset: "plans", groupBy: ["card", "currency"] });
    expect(grouped.groups!.find((group) => group.key.card.id === "card-c")).toMatchObject({ COP: { sum: { amount: "600000.00" } } });
  });

  it("da el cupo de hoy de cada tarjeta y sus condiciones", async () => {
    const result = await run({ dataset: "cards", filters: { status: ["active"] } });
    expect(result.rows!.map((row) => row.card.name)).toEqual(["Mastercard ficticia ···· 2222", "Visa ficticia ···· 1111"]);
    expect(result.rows![0]).toMatchObject({ available: { amount: "3942000.00", display: "$3.942.000" }, utilization: "21%", purchaseRate: { display: "19,56% E.A." }, creditEstimated: false });
    expect(result.rows![1]).toMatchObject({ creditUsed: { COP: { amount: "6025900.00" }, USD: { amount: "156.00" } }, usdDefaultInstallments: 36 });
  });

  it("da las suscripciones con su próximo cobro, costo y cuota de las diferidas", async () => {
    const result = await run({ dataset: "subscriptions" });
    expect(result.rows!.map((row) => [row.name, row.status.label, row.nextCharge?.date ?? null])).toEqual([
      ["Antivirus", "Activa", "2027-03-03"], ["Asistente IA", "Activa", "2027-02-12"], ["Gimnasio", "Pausada", null], ["Streaming", "Activa", "2027-02-08"],
    ]);
    expect(result.rows![1]).toMatchObject({ installments: 36, installmentPerCharge: { amount: "0.56", display: "US$ 0,56" }, monthlyCost: { amount: "20.00" } });
    expect(result.rows![0]).toMatchObject({ monthlyCost: { amount: "9991.67" }, yearlyCost: { amount: "119900.00" } });
    expect(result.totals).toEqual({ COP: { sum: { amount: "55891.67", display: "$55.892" }, count: 3 }, USD: { sum: { amount: "20.00", display: "US$ 20,00" }, count: 1 } });
  });

  it("no da próximo cobro a las suscripciones de una tarjeta archivada", async () => {
    const account = assistantSnapshot();
    account.data.subscriptions.push({ id: "sub-c", name: "Revista", cardId: "card-c", categoryId: null, amount: new Decimal(1000), currency: "COP", frequency: "monthly", billingDay: 1, startDate: "2026-01-01", status: "active" });
    const result = await run({ dataset: "subscriptions", filters: { cardIds: ["card-c"] } }, account);
    expect(result.rows![0]).toMatchObject({ name: "Revista", installments: 1 });
    expect(result.rows![0]!.nextCharge).toBeUndefined();
  });

  it("da los pagos con el extracto que cubren, su tipo y sus abonos", async () => {
    const result = await run({ dataset: "payments", filters: { cardIds: ["card-a"], from: "2026-12-28", to: "2026-12-28" } });
    expect(result.criterion).toBe("payment_date");
    expect(result.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "a-pay-dec", kind: "other", covers: expect.objectContaining({ cutoff: { date: "2026-12-15", display: "15 dic 2026" } }),
        prepayments: [{ transactionId: "a-laptop", merchant: "Tienda Tecnología Demo", amount: { amount: "600000.00", display: "$600.000" }, effect: "reduce_term", assumedOrder: false }] }),
      expect.objectContaining({ id: "a-pay-dec-usd", copPaid: { amount: "16600.00", display: "$16.600" } }),
    ]));
    const grouped = await run({ dataset: "payments", groupBy: ["purchaseMonth"], filters: { currency: "COP", cardIds: ["card-b"] } });
    expect(grouped.groups!.map((group) => group.key.purchaseMonth.month)).toEqual(["2026-12", "2027-01"]);
  });

  it("muestra un pago sin extracto cubierto ni tipo", async () => {
    const account = assistantSnapshot();
    const payment = account.data.movements.find((movement) => movement.id === "b-pay-nov")!;
    payment.paidStatementId = null;
    delete account.paymentKinds["b-pay-nov"];
    const result = await run({ dataset: "payments", filters: { cardIds: ["card-b"], to: "2026-12-10" } }, account);
    expect(result.rows![0]).toMatchObject({ id: "b-pay-nov", kind: null });
    expect(result.rows![0]!.covers).toBeUndefined();
  });
});

describe("Consultar: errores", () => {
  it.each([
    [{ dataset: "movements", filters: { cardIds: ["nada"] } }, "unknown_id", "No existe la tarjeta nada. Consulta cards para ver las tarjetas."],
    [{ dataset: "movements", filters: { categoryIds: ["nada"] } }, "unknown_id", "No existe la categoría nada."],
    [{ dataset: "movements", filters: { paymentMonthFrom: "2027-01" } }, "invalid_filter", "El filtro paymentMonthFrom no aplica a movements. Filtros admitidos: from, to, cardIds, categoryIds, merchant, types, currency."],
    [{ dataset: "cards", filters: { from: "2027-01-01" } }, "invalid_filter", "El filtro from no aplica a cards. Filtros admitidos: cardIds, status."],
    [{ dataset: "movements", groupBy: ["concept"] }, "invalid_filter", "movements no se agrupa por concept. Agrupaciones admitidas: purchaseMonth, card, category, merchant, type, currency."],
    [{ dataset: "months", groupBy: ["paymentMonth"] }, "invalid_filter", "months no se agrupa por paymentMonth. Agrupaciones admitidas: ninguna."],
    [{ dataset: "cards", metrics: ["sum"] }, "invalid_filter", "cards solo lista filas; no admite métricas."],
    [{ dataset: "movements", filters: { types: ["installments"] } }, "invalid_filter", "El tipo installments no existe en movements. Tipos: purchase, cash_advance, advance_fee, payment, handling_fee, interest, late_interest, insurance, refund, adjustment."],
    [{ dataset: "plans", filters: { status: ["paid"] } }, "invalid_filter", "El estado paid no existe en plans. Estados: in_progress, finished."],
    [{ dataset: "movements", filters: { from: "2027-02-30" } }, "invalid_filter", "La fecha 2027-02-30 no existe."],
    [{ dataset: "movements", filters: { from: "2027-01-10", to: "2027-01-01" } }, "invalid_filter", "La fecha inicial es posterior a la final."],
    [{ dataset: "charges", filters: { paymentMonthFrom: "2027-05", paymentMonthTo: "2027-04" } }, "invalid_filter", "El mes inicial es posterior al final."],
    [{ dataset: "movements", filters: { to: "2026-01-01" } }, "range_out_of_data", "No hay datos antes del 2026-06-10, el primer movimiento registrado."],
    [{ dataset: "charges", filters: { paymentMonthTo: "2026-01" } }, "range_out_of_data", "No hay datos antes del 2026-06-10, el primer movimiento registrado."],
    [{ dataset: "movements", filters: { from: "2027-02-01" } }, "range_out_of_data", "No hay movimientos después de hoy (2027-01-20). Para el futuro usa charges o Simular."],
    [{ dataset: "charges", filters: { paymentMonthFrom: "2028-02" } }, "range_out_of_data", "La proyección llega hasta 2028-01. Para meses posteriores usa Simular."],
    [{ dataset: "movements", limit: 500 }, "invalid_filter", "Entrada inválida: limit (Too big: expected number to be <=200)."],
    [{ dataset: "movements", groupBy: ["card", "type", "currency"] }, "invalid_filter", "Entrada inválida: groupBy (Too big: expected array to have <=2 items)."],
  ])("rechaza %j", async (input, code, message) => {
    expect(await failure(input)).toEqual({ code, message });
  });

  it("dice que no hay datos cuando la cuenta está vacía", async () => {
    const empty = { ...assistantSnapshot(), data: { ...assistantSnapshot().data, movements: [] } };
    expect(await failure({ dataset: "movements", filters: { from: "2026-01-01" } }, empty)).toEqual({ code: "range_out_of_data", message: "Todavía no hay movimientos registrados." });
    expect((await run({ dataset: "movements" }, empty)).dataStart).toBeNull();
  });

  it("limita los grupos a 120", async () => {
    const account = assistantSnapshot();
    const base = account.data.movements.find((movement) => movement.id === "a-market-jan")!;
    for (let index = 0; index < 125; index += 1) {
      account.data.movements.push({ ...base, id: `extra-${index}` });
      account.merchants[`extra-${index}`] = `Comercio ${index}`;
    }
    expect(await failure({ dataset: "movements", groupBy: ["merchant"] }, account)).toEqual({ code: "too_many_groups", message: "Salen 136 grupos y el máximo es 120. Filtra más o agrupa por algo más general." });
  });
});

describe("Consultar: sesión del turno", () => {
  it("lee la cuenta una vez, numera los resultados y los guarda para Calcular y Graficar", async () => {
    let loads = 0;
    const source = memoryDataSource(assistantSnapshot());
    const session = createToolSession({ load: (today) => { loads += 1; return source.load(today); } }, ASSISTANT_TODAY);
    const first = await consult(session, { dataset: "cards" });
    const second = await consult(session, { dataset: "months", sort: { by: "key", dir: "desc" }, limit: 2 });
    expect([first.resultId, second.resultId, loads]).toEqual(["r1", "r2", 1]);
    expect(session.results.get("r2")).toBe(second);
    expect((second as Result).rows!.map((row) => row.paymentMonth.month)).toEqual(["2028-01", "2027-12"]);
  });

  it("nunca incluye notas ni borradores", async () => {
    const account = assistantSnapshot();
    const outputs = await Promise.all(["movements", "charges", "statements", "months", "plans", "cards", "subscriptions", "payments"].map((dataset) => run({ dataset, limit: 200 }, account)));
    const text = JSON.stringify(outputs);
    expect(text).not.toMatch(/"note"|draft|borrador/i);
  });
});

describe("Consultar: gasto habitual (D75)", () => {
  it("da por tarjeta activa la mediana y el rango por extracto, o dice que no hay datos suficientes", async () => {
    const result = await run({ dataset: "habitual" });
    expect(result.criterion).toBe("cut_statements_D75");
    expect(result.rows).toEqual([
      { card: { id: "card-b", name: "Mastercard ficticia ···· 2222" }, statements: 2, status: { value: "insufficient", label: "Sin datos suficientes" } },
      { card: { id: "card-a", name: "Visa ficticia ···· 1111" }, statements: 4, status: { value: "ok", label: "Con datos" }, estimated: true,
        perStatement: { COP: { median: { amount: "442500.00", display: "$442.500" }, min: { amount: "320000.00", display: "$320.000" }, max: { amount: "480000.00", display: "$480.000" } } } },
    ]);
    const account = assistantSnapshot();
    account.data.movements.push({ ...account.data.movements.find((movement) => movement.id === "a-market-dec")!, id: "usd-x", currency: "USD", amount: new Decimal(10), amountCop: new Decimal(42000), fxRate: new Decimal(4200) });
    const withUsd = await run({ dataset: "habitual", filters: { cardIds: ["card-a"], status: ["ok"] } }, account);
    expect(withUsd.rows![0].perStatement.USD.max).toEqual({ amount: "10.00", display: "US$ 10,00" });
  });

  it("ignora campos que no existen y filtros vacíos", async () => {
    const result = await run({ dataset: "cards", nota: "x", filters: { status: [], cardIds: ["card-b"], otro: 1 } });
    expect(result.rows!.map((row) => row.card.id)).toEqual(["card-b"]);
  });
});

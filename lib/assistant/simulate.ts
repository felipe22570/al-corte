import "server-only";

import Decimal from "decimal.js";
import { z } from "zod";
import { addMonths, isValidIsoDate, monthKey } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import {
  MAX_SCENARIO_MONTHS, ScenarioError, scenarioHorizon, simulateScenario, type ScenarioAssumption, type ScenarioDifference, type ScenarioFact, type ScenarioOptions,
  type ScenarioResult, type ScenarioRun,
} from "@/lib/domain/scenarios";
import { formatExchangeRate, formatMoney, formatRate } from "@/lib/format";
import type { AssistantAccount } from "./account";
import { byCurrency, cardLabel, dateField, money, monthField } from "./present";
import { ToolError, type ToolSession } from "./session";

export const MAX_SCENARIOS = 3;
export const MAX_FACTS = 10;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha YYYY-MM-DD");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe("Mes YYYY-MM");
const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).describe("Valor en texto decimal con punto, sin separador de miles: \"2400000\" o \"15.99\"");
const percent = z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).describe("Tasa efectiva anual en porcentaje: \"28.45\" es 28,45 % E.A.");
const id = z.string().min(1).max(64);
const currency = z.enum(["COP", "USD"]);
const effect = z.enum(["reduce_term", "reduce_installment"]).describe("Efecto del abono: reducir plazo (por defecto) o reducir cuota");
const installments = z.number().int().min(1).max(36).describe("Cuotas de 1 a 36. Si no las sabes, omítelo: el motor usa las de la tarjeta para esa moneda (36 en dólares en Bancolombia) y lo declara");

const fact = z.discriminatedUnion("type", [
  z.object({ type: z.literal("purchase"), cardId: id, date: isoDate, amount, currency: currency.nullable().default(null), installments: installments.nullable().default(null), interestFree: z.boolean().nullable().default(null), categoryId: id.nullable().default(null) }),
  z.object({ type: z.literal("cash_advance"), cardId: id, date: isoDate, amount, installments: installments.nullable().default(null), fee: amount.nullable().default(null) }),
  z.object({
    type: z.literal("payment"), cardId: id, date: isoDate, kind: z.enum(["minimum", "total", "other"]), currency: currency.nullable().default(null),
    amount: amount.nullable().default(null).describe("Solo para kind \"other\""), cutoffDate: isoDate.nullable().default(null).describe("Corte del extracto que se paga; por defecto, el último cortado"), effect: effect.nullable().default(null),
  }),
  z.object({ type: z.literal("prepayment"), transactionId: id, date: isoDate, amount, effect: effect.nullable().default(null) }),
  z.object({
    type: z.literal("subscription_new"), cardId: id, startDate: isoDate, amount, currency: currency.nullable().default(null), frequency: z.enum(["monthly", "yearly"]).nullable().default(null),
    billingDay: z.number().int().min(1).max(31).nullable().default(null), installments: installments.nullable().default(null), categoryId: id.nullable().default(null),
  }),
  z.object({ type: z.literal("subscription_stop"), subscriptionId: id, from: isoDate, mode: z.enum(["pause", "cancel"]) }),
  z.object({ type: z.literal("installment_change"), transactionId: id, date: isoDate, remaining: installments }),
]);

export const simulateInput = z.object({
  scenarios: z.array(z.object({ name: z.string().min(1).max(40), facts: z.array(fact).max(MAX_FACTS) })).min(1).max(MAX_SCENARIOS),
  horizon: z.object({ untilMonth: month.nullable().default(null) }).nullable().default(null),
  options: z.object({
    rates: z.array(z.object({ cardId: id, purchaseRateEaPercent: percent.nullable().default(null), advanceRateEaPercent: percent.nullable().default(null) })).max(6).nullable().default(null),
    fxRate: amount.nullable().default(null).describe("TRM distinta a la de hoy, en pesos por dólar"),
    paymentPolicy: z.enum(["minimum", "total", "none"]).nullable().default(null).describe("Cómo se pagan los extractos: mínimo a tiempo (por defecto), total o ninguno"),
    includeHabitual: z.boolean().nullable().default(null).describe("Suma el gasto habitual estimado de cada tarjeta, aparte de lo comprometido"),
  }).nullable().default(null),
  detail: z.enum(["summary", "monthly"]).nullable().default(null).describe("summary: solo los meses que cambian (por defecto); monthly: todos"),
  assumptions: z.array(z.string().min(1).max(200)).max(10).describe("Lo que supusiste porque faltaba (fecha, cuotas, tarjeta, tasa)"),
});
export type SimulateInput = z.infer<typeof simulateInput>;
type InputFact = z.infer<typeof fact>;

/** A missing field may come as `null` or not come at all. */
const opt = <T>(value: T | null): T | undefined => value ?? undefined;

function invalid(message: string): never {
  throw new ToolError("invalid_fact", message);
}

/** The fact as the engine takes it, after checking the ids against the account. */
function toFact(account: AssistantAccount, input: InputFact, where: string): ScenarioFact {
  const date = input.type === "subscription_new" ? input.startDate : input.type === "subscription_stop" ? input.from : input.date;
  if (!isValidIsoDate(date) || (input.type === "payment" && input.cutoffDate && !isValidIsoDate(input.cutoffDate))) invalid(`${where}: la fecha no existe.`);
  if ("cardId" in input && !account.data.cards.some((card) => card.id === input.cardId)) throw new ToolError("unknown_id", `${where}: no existe la tarjeta ${input.cardId}.`);
  if ("transactionId" in input && !account.data.targets.some((target) => target.id === input.transactionId)) throw new ToolError("unknown_id", `${where}: no existe la compra ${input.transactionId}. Consulta plans.`);
  if (input.type === "subscription_stop" && !account.data.subscriptions.some((subscription) => subscription.id === input.subscriptionId)) {
    throw new ToolError("unknown_id", `${where}: no existe la suscripción ${input.subscriptionId}. Consulta subscriptions.`);
  }
  if ("categoryId" in input && input.categoryId && !account.categories.some((category) => category.id === input.categoryId)) throw new ToolError("unknown_id", `${where}: no existe la categoría ${input.categoryId}.`);
  switch (input.type) {
    case "purchase":
      return { type: "purchase", cardId: input.cardId, date, amount: new Decimal(input.amount), currency: opt(input.currency), installments: opt(input.installments), interestFree: opt(input.interestFree), categoryId: input.categoryId };
    case "cash_advance":
      return { type: "cash_advance", cardId: input.cardId, date, amount: new Decimal(input.amount), installments: opt(input.installments), fee: input.fee === null ? undefined : new Decimal(input.fee) };
    case "payment":
      if (input.kind === "other" && !input.amount) invalid(`${where}: un pago de otro valor necesita el valor.`);
      return { type: "payment", cardId: input.cardId, date, kind: input.kind, currency: opt(input.currency), amount: input.amount === null ? undefined : new Decimal(input.amount), statementCutoff: opt(input.cutoffDate), effect: opt(input.effect) };
    case "prepayment":
      return { type: "prepayment", transactionId: input.transactionId, date, amount: new Decimal(input.amount), effect: opt(input.effect) };
    case "subscription_new":
      return { type: "new_subscription", cardId: input.cardId, date, amount: new Decimal(input.amount), currency: opt(input.currency), frequency: opt(input.frequency), billingDay: opt(input.billingDay), installments: opt(input.installments), categoryId: input.categoryId };
    case "subscription_stop":
      return { type: "stop_subscription", subscriptionId: input.subscriptionId, date, mode: input.mode };
    case "installment_change":
      return { type: "installment_change", transactionId: input.transactionId, date, remaining: input.remaining };
  }
}

/** "Supuse" (D78): what the engine assumed, in Spanish and with the cards by name. */
export function assumptionText(account: AssistantAccount, assumption: ScenarioAssumption, scenario: string): string[] {
  const fact = (index: number) => `${scenario}, hecho ${index + 1}`;
  const card = (cardId: string) => cardLabel(account, cardId).name;
  switch (assumption.kind) {
    case "payment_policy":
      return [{ minimum: "Pagas el mínimo de cada extracto el día límite.", total: "Pagas el total de cada extracto el día límite.", none: "No pagas ningún extracto." }[assumption.policy]];
    case "fx_rate":
      if (!assumption.fxRate) return ["No hay TRM: los dólares quedan sin equivalente en pesos."];
      return [assumption.source === "scenario" ? `Dólares a la TRM que indicaste: ${formatExchangeRate(assumption.fxRate)}.` : `Dólares a la última TRM: ${formatExchangeRate(assumption.fxRate)}.`];
    case "rate":
      return [[
        assumption.purchaseRateEa ? `tasa de compras de ${formatRate(assumption.purchaseRateEa)}` : null,
        assumption.advanceRateEa ? `tasa de avances de ${formatRate(assumption.advanceRateEa)}` : null,
      ].filter(Boolean).join(" y ").replace(/^./, (letter) => letter.toUpperCase()) + ` en ${card(assumption.cardId)}, para lo simulado y los intereses por venir.`];
    case "default_installments":
      return [`${fact(assumption.factIndex)}: ${assumption.installments === 1 ? "una cuota" : `${assumption.installments} cuotas`}, las de la tarjeta para esa moneda.`];
    case "payment_statement":
      return [`${fact(assumption.factIndex)}: paga el extracto que cortó el ${dateField(assumption.cutoffDate, account.data.today).display}.`];
    case "allocation_assumed":
      return [`${fact(assumption.factIndex)}: el banco no publica el orden entre compras del mismo nivel; se supone que abona primero a la más antigua.`];
    case "prepayment_on_top":
      return [`${fact(assumption.factIndex)}: el abono va además del pago mínimo.`];
    case "overdue_untouched":
      return [`El extracto vencido de ${card(assumption.cardId)} (corte del ${dateField(assumption.cutoffDate, account.data.today).display}) queda sin pagar.`];
    case "no_late_interest":
      return ["No se calculan intereses de mora."];
    case "estimated_interest":
      return ["Los intereses por venir son estimados: saldo al inicio de cada periodo por la tasa mensual."];
    case "habitual_spending":
      return assumption.cards.map((item) => item.status === "ok"
        ? `Gasto habitual de ${card(item.cardId)}: ${formatMoney(item.byCurrency.COP.median, "COP")} por extracto (mediana; entre ${formatMoney(item.byCurrency.COP.min, "COP")} y ${formatMoney(item.byCurrency.COP.max, "COP")})${item.byCurrency.USD.median.isZero() ? "" : ` y ${formatMoney(item.byCurrency.USD.median, "USD")}`}.`
        : `${card(item.cardId)}: sin datos suficientes para el gasto habitual.`);
    case "horizon_capped":
      return [];
  }
}

function warnings(account: AssistantAccount, result: ScenarioResult): string[] {
  const list: string[] = [];
  const capped = result.assumptions.find((item) => item.kind === "horizon_capped");
  if (capped) list.push(`La simulación llega a ${MAX_SCENARIO_MONTHS} meses; lo simulado sigue hasta ${monthField(capped.lastMonth).display}.`);
  else if (result.keyDates.simulatedInstallmentsAfterHorizon) list.push("Lo simulado sigue después del último mes mostrado.");
  if (!account.data.fxRate && !result.assumptions.some((item) => item.kind === "fx_rate" && item.source === "scenario")) list.push("Sin TRM: las cifras en dólares no tienen equivalente en pesos.");
  return list;
}

const sumBy = (items: ScenarioDifference[], field: "minimum", currency: Currency) => items.reduce((total, item) => total.plus(item[field][currency]), new Decimal(0));

function presentRun(account: AssistantAccount, run: ScenarioRun, months: Set<string> | null, differences: ScenarioDifference[] | null) {
  const { today } = account.data;
  return run.months.filter((item) => !months || months.has(item.month)).map((item) => {
    const changes = differences?.filter((difference) => difference.month === item.month) ?? null;
    return {
      paymentMonth: monthField(item.month),
      byCard: item.cards.map((card) => {
        const change = changes?.find((difference) => difference.cardId === card.cardId);
        const habitual = { COP: card.byCurrency.COP.habitual, USD: card.byCurrency.USD.habitual };
        return {
          card: cardLabel(account, card.cardId),
          statements: card.statements.map((statement) => ({ cutoff: dateField(statement.cutoffDate, today), due: dateField(statement.dueDate, today) })),
          minimum: byCurrency({ COP: card.byCurrency.COP.minimum, USD: card.byCurrency.USD.minimum }),
          debtAfterCutoff: byCurrency({ COP: card.byCurrency.COP.debt, USD: card.byCurrency.USD.debt }),
          availableAfterPayment: money(card.available, "COP"),
          interest: byCurrency({ COP: card.byCurrency.COP.interest, USD: card.byCurrency.USD.interest }),
          ...(habitual.COP.isZero() && habitual.USD.isZero() ? {} : { habitualSpending: byCurrency(habitual) }),
          ...(change ? { diffVsToday: { minimum: byCurrency(change.minimum, []), debtAfterCutoff: byCurrency(change.debt, []), availableAfterPayment: money(change.available, "COP") } } : {}),
          estimated: card.estimated,
        };
      }),
      total: byCurrency({ COP: item.totals.COP.minimum, USD: item.totals.USD.minimum }),
      ...(changes ? { diffVsToday: byCurrency({ COP: sumBy(changes, "minimum", "COP"), USD: sumBy(changes, "minimum", "USD") }, []) } : {}),
      estimated: item.estimated,
    };
  });
}

function keyDates(result: ScenarioResult) {
  const { firstAffectedMonth, lastSimulatedInstallmentMonth, debtFreeMonth } = result.keyDates;
  return {
    firstAffectedMonth: firstAffectedMonth ? monthField(firstAffectedMonth) : null,
    lastSimulatedInstallmentMonth: lastSimulatedInstallmentMonth ? monthField(lastSimulatedInstallmentMonth) : null,
    simulatedInstallmentsAfterHorizon: result.keyDates.simulatedInstallmentsAfterHorizon,
    debtFreeMonth: debtFreeMonth ? monthField(debtFreeMonth) : null,
  };
}

function rateOptions(account: AssistantAccount, rates: NonNullable<NonNullable<SimulateInput["options"]>["rates"]>): ScenarioOptions["rates"] {
  const result: NonNullable<ScenarioOptions["rates"]> = {};
  for (const rate of rates) {
    if (!account.data.cards.some((card) => card.id === rate.cardId)) throw new ToolError("unknown_id", `No existe la tarjeta ${rate.cardId}.`);
    if (!rate.purchaseRateEaPercent && !rate.advanceRateEaPercent) invalid("Indica la tasa de compras, la de avances o ambas.");
    result[rate.cardId] = {
      purchaseRateEa: rate.purchaseRateEaPercent ? new Decimal(rate.purchaseRateEaPercent).div(100) : undefined,
      advanceRateEa: rate.advanceRateEaPercent ? new Decimal(rate.advanceRateEaPercent).div(100) : undefined,
    };
  }
  return result;
}

/**
 * Simular (R12, D70–D75): up to 3 scenarios of hypothetical facts on the same engine as the screens, compared month by
 * month with "Hoy". Nothing is written. The model's assumptions and the engine's go back together for "Supuse" (D78).
 */
export async function simulate(session: ToolSession, rawInput: unknown) {
  const parsed = simulateInput.safeParse(rawInput);
  if (!parsed.success) invalid(`Entrada inválida: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "entrada"} (${issue.message})`).join("; ")}.`);
  const input = parsed.data;
  const account = await session.account();
  const current = monthKey(session.today);
  const untilMonth = input.horizon?.untilMonth ?? undefined;
  if (untilMonth && untilMonth > monthKey(addMonths(`${current}-01`, MAX_SCENARIO_MONTHS))) throw new ToolError("range_out_of_data", `La simulación llega como máximo a ${MAX_SCENARIO_MONTHS} meses.`);
  if (input.options?.fxRate && !new Decimal(input.options.fxRate).gt(0)) invalid("La TRM debe ser mayor que cero.");
  const options: ScenarioOptions = {
    policy: input.options?.paymentPolicy ?? undefined, habitual: input.options?.includeHabitual ?? undefined, untilMonth,
    fxRate: input.options?.fxRate ? new Decimal(input.options.fxRate) : undefined,
    rates: input.options?.rates ? rateOptions(account, input.options.rates) : undefined,
  };
  const prepared = input.scenarios.map((scenario) => ({ name: scenario.name, facts: scenario.facts.map((item, index) => toFact(account, item, `${scenario.name}, hecho ${index + 1}`)) }));
  // Every scenario shares the longest horizon, so that they compare month by month (D70).
  const months = Math.max(...prepared.map((scenario) => scenarioHorizon(account.data, scenario.facts, untilMonth).months));
  options.untilMonth = monthKey(addMonths(`${current}-01`, months));
  const runs = prepared.map(({ name, facts }) => {
    try {
      return { name, result: simulateScenario(account.data, facts, options) };
    } catch (error) {
      if (!(error instanceof ScenarioError)) throw error;
      invalid(`${name}${error.factIndex === null ? "" : `, hecho ${error.factIndex + 1}`}: ${error.message}`);
    }
  });
  const detail = input.detail ?? "summary";
  const changed = detail === "monthly" ? null : new Set(runs.flatMap((run) => run.result.differences.map((difference) => difference.month)));
  const first = runs[0]!.result;
  const engineAssumptions = [...new Set(runs.flatMap((run) => run.result.assumptions.flatMap((assumption) => assumptionText(account, assumption, run.name))))];
  const horizonEnd = options.untilMonth;
  const result = {
    resultId: session.nextResultId(), criterion: "payment_month_R7" as const, asOf: session.today, horizonEnd: monthField(horizonEnd),
    modelAssumptions: input.assumptions, engineAssumptions,
    notes: [
      "Pesos y dólares van por separado; nunca se suman (D33).",
      ...(detail === "summary" ? ["Solo se muestran los meses que cambian frente a hoy."] : []),
    ],
    baseline: { name: "Hoy", months: presentRun(account, first.baseline, changed, null) },
    scenarios: runs.map(({ name, result: run }) => ({
      name, months: presentRun(account, run.scenario, changed, run.differences), keyDates: keyDates(run),
      interestDelta: byCurrency(run.interestDifference, []), warnings: warnings(account, run),
    })),
  };
  session.results.set(result.resultId, result);
  return result;
}

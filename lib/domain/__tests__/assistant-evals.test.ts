import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import fixtures from "../../ai/evals/fixtures/assistant.json";
import { habitualSpendingByCard } from "../habitual-spending";
import type { Currency } from "../money";
import { simulateScenario, type ScenarioFact, type ScenarioFigures, type ScenarioOptions, type ScenarioResult } from "../scenarios";
import { monthlySpending } from "../totals";
import { ASSISTANT_TODAY, assistantAccount } from "./fixtures/assistant-account";

/**
 * D87: the expected answers of the assistant's evals (step 60), written by hand on the fictitious account, checked here
 * against the engine so that the evals and the screens never disagree.
 */
type Expectation = {
  source: string; month?: string; cardId?: string; currency?: Currency; field?: string; origin?: string; value: string;
};
type Scenario = { facts: Array<Record<string, unknown>>; options?: { policy?: ScenarioOptions["policy"] }; expect: Expectation[] };

const account = assistantAccount();
const zero = new Decimal(0);

function toFact(raw: Record<string, unknown>): ScenarioFact {
  const fact: Record<string, unknown> = { ...raw };
  for (const key of ["amount", "fee"]) if (typeof fact[key] === "string") fact[key] = new Decimal(fact[key] as string);
  return fact as ScenarioFact;
}

function figure(result: ScenarioResult, item: Expectation): string {
  const field = item.field as keyof ScenarioFigures | "available";
  switch (item.source) {
    case "baseline":
    case "scenario": {
      const month = result[item.source].months.find((entry) => entry.month === item.month)!;
      if (!item.cardId) return month.totals[item.currency!][field as keyof ScenarioFigures].toFixed(2);
      const card = month.cards.find((entry) => entry.cardId === item.cardId)!;
      return (field === "available" ? card.available : card.byCurrency[item.currency!][field]).toFixed(2);
    }
    case "difference": {
      const difference = result.differences.find((entry) => entry.month === item.month && entry.cardId === item.cardId);
      if (!difference) return zero.toFixed(2);
      return (field === "available" ? difference.available : difference[field as "minimum" | "debt" | "interest"][item.currency!]).toFixed(2);
    }
    case "sumDifferences":
      return result.differences.reduce((total, entry) => total.plus(entry[field as "minimum"][item.currency!]), zero).toFixed(2);
    case "interestDifference":
      return result.interestDifference[item.currency!].toFixed(2);
    case "keyDate":
      return String(result.keyDates[item.field as keyof ScenarioResult["keyDates"]]);
    case "horizon":
      return String(result.horizonMonths);
    case "payment":
      return result.scenario.payments.find((payment) => payment.source === item.origin && payment.currency === item.currency)!.amount.toFixed(2);
  }
  throw new Error(`Fuente desconocida: ${item.source}`);
}

describe("respuestas esperadas del asistente sobre la cuenta ficticia", () => {
  it("usan la misma fecha de hoy que la cuenta", () => {
    expect(fixtures.today).toBe(ASSISTANT_TODAY);
  });

  for (const testCase of fixtures.cases) {
    const engine = testCase.engine as null | { scenarios?: Scenario[]; purchaseMonth?: Array<{ month: string; value: string }>; habitual?: Array<Record<string, string>> };
    if (!engine) continue;
    it(testCase.name, () => {
      for (const scenario of engine.scenarios ?? []) {
        const result = simulateScenario(account, scenario.facts.map(toFact), scenario.options ?? {});
        for (const item of scenario.expect) expect(figure(result, item), JSON.stringify(item)).toBe(item.value);
      }
      for (const item of engine.purchaseMonth ?? []) {
        expect(monthlySpending(account.movements.map((movement) => ({ date: movement.date, type: movement.type, amountCop: movement.amountCop })), item.month).toFixed(2)).toBe(item.value);
      }
      if (engine.habitual) {
        const statements = account.statements.map((statement) => ({ cardId: statement.cardId, cutoffDate: statement.cutoffDate }));
        const cutoffs = new Map(account.statements.map((statement) => [statement.id, statement.cutoffDate]));
        const charges = account.movements.map((movement) => ({ ...movement, statementCutoff: cutoffs.get(movement.statementId)! }));
        const spending = habitualSpendingByCard({ cardIds: ["card-a", "card-b"], statements, charges, today: ASSISTANT_TODAY });
        for (const item of engine.habitual) {
          const card = spending.find((entry) => entry.cardId === item.cardId)!;
          expect(card.status).toBe(item.status);
          if (card.status !== "ok") continue;
          const range = card.byCurrency[item.currency as Currency];
          expect([range.median.toFixed(2), range.min.toFixed(2), range.max.toFixed(2)]).toEqual([item.median, item.min, item.max]);
        }
      }
    });
  }
});

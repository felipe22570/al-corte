import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import fixtures from "../../ai/evals/fixtures/assistant.json";
import { habitualSpendingByCard } from "../habitual-spending";
import { installmentProgress } from "../installments";
import type { Currency } from "../money";
import { paymentMonth } from "../months";
import { roundMoney } from "../money";
import { cardCredit, simulateScenario, type ScenarioFact, type ScenarioFigures, type ScenarioOptions, type ScenarioResult } from "../scenarios";
import { dueDateFor } from "../statements";
import { monthlyEquivalent } from "../subscriptions";
import { ASSISTANT_TODAY, assistantAccount } from "./fixtures/assistant-account";

/**
 * D87: the expected answers of the assistant's evals (step 60), written by hand on the fictitious account, checked here
 * against the engine so that the evals and the screens never disagree.
 */
type Expectation = {
  source: string; month?: string; cardId?: string; currency?: Currency; field?: string; origin?: string; value: string;
};
type Scenario = { facts: Array<Record<string, unknown>>; options?: { policy?: ScenarioOptions["policy"] }; expect: Expectation[] };
type Engine = {
  account?: { fxRate: null };
  scenarios?: Scenario[];
  purchaseMonth?: Array<{ month: string; currency: Currency; categoryId?: string; value: string }>;
  habitual?: Array<Record<string, string>>;
  credit?: Array<{ cardId: string; value: string }>;
  plans?: Array<{ transactionId: string; current: number; count: number; pendingPrincipal: string; lastPaymentMonth?: string }>;
  subscriptions?: Array<{ currency: Currency; monthly: string }>;
};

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
  // Step 60 asked for 30 to 40 cases; step 61 adds the three of the charts.
  it("usan la misma fecha de hoy que la cuenta y tienen entre 30 y 45 casos", () => {
    expect(fixtures.today).toBe(ASSISTANT_TODAY);
    expect(fixtures.cases.length).toBeGreaterThanOrEqual(30);
    expect(fixtures.cases.length).toBeLessThanOrEqual(45);
  });

  for (const testCase of fixtures.cases) {
    const engine = testCase.engine as Engine | null;
    if (!engine) continue;
    it(testCase.name, () => {
      const account = assistantAccount(engine.account ?? {});
      for (const scenario of engine.scenarios ?? []) {
        const result = simulateScenario(account, scenario.facts.map(toFact), scenario.options ?? {});
        for (const item of scenario.expect) expect(figure(result, item), JSON.stringify(item)).toBe(item.value);
      }
      // D5 by currency (D33): purchases and advances at their full value, refunds subtract.
      for (const item of engine.purchaseMonth ?? []) {
        const total = account.movements
          .filter((movement) => movement.date.startsWith(item.month) && movement.currency === item.currency && (!item.categoryId || movement.categoryId === item.categoryId))
          .reduce((sum, movement) => movement.type === "refund" ? sum.minus(movement.amount) : movement.type === "purchase" || movement.type === "cash_advance" ? sum.plus(movement.amount) : sum, zero);
        expect(total.toFixed(2)).toBe(item.value);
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
      for (const item of engine.credit ?? []) {
        const card = account.cards.find((entry) => entry.id === item.cardId)!;
        const credit = cardCredit({
          creditLimit: card.creditLimit, asOf: ASSISTANT_TODAY, fxRate: account.fxRate,
          movements: account.movements.filter((movement) => movement.cardId === card.id),
          rows: account.targets.filter((target) => target.cardId === card.id).flatMap((target) => target.rows.map((row) => ({ ...row, currency: target.currency }))),
        });
        expect(credit.available.toFixed(2)).toBe(item.value);
      }
      for (const item of engine.plans ?? []) {
        const target = account.targets.find((entry) => entry.id === item.transactionId)!;
        const progress = installmentProgress(target.rows, ASSISTANT_TODAY);
        expect([progress.current, progress.count, progress.pendingPrincipal.toFixed(2)]).toEqual([item.current, item.count, item.pendingPrincipal]);
        if (item.lastPaymentMonth) {
          const card = account.cards.find((entry) => entry.id === target.cardId)!;
          expect(paymentMonth(dueDateFor(card.paymentDay, target.rows.at(-1)!.cutoffDate!))).toBe(item.lastPaymentMonth);
        }
      }
      for (const item of engine.subscriptions ?? []) {
        const monthly = account.subscriptions.filter((subscription) => subscription.status === "active" && subscription.currency === item.currency)
          .reduce((sum, subscription) => sum.plus(roundMoney(monthlyEquivalent(subscription.amount, subscription.frequency), item.currency)), zero);
        expect(monthly.toFixed(2)).toBe(item.monthly);
      }
    });
  }
});

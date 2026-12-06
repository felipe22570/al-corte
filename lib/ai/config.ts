import "server-only";

import Decimal from "decimal.js";

import type { AiConfig } from "./types";

/** Defaults approved by the owner on 2026-11-22 (step 40). */
export const DEFAULT_AI_MODEL = "claude-opus-5-5";
export const DEFAULT_MONTHLY_BUDGET_USD = "5";
/** D69: the assistant's own monthly budget. */
export const DEFAULT_ASSISTANT_BUDGET_USD = "10";
/**
 * D68: Haiku passed in step 60, but with the chart cases of step 61 it missed the thresholds in 2 of 5 runs (one case
 * each). Sonnet with medium effort passed with the corrected check, at about US$0,03 per question; the owner chose it
 * (2026-12-05). `AI_MODEL_ASSISTANT` and `AI_ASSISTANT_EFFORT` override them.
 */
export const DEFAULT_ASSISTANT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_ASSISTANT_EFFORT = "medium";
const EFFORTS = ["low", "medium", "high"] as const;

type Env = Record<string, string | undefined>;

/** `interpretTransactionAlert` → `AI_MODEL_INTERPRET_TRANSACTION_ALERT`. */
export function modelVariable(taskName: string): string {
  return `AI_MODEL_${taskName.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase()}`;
}

function budget(value: string | undefined, fallback: string, name: string): Decimal {
  const raw = value?.trim() || fallback;
  if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error(`${name} debe ser un valor en dólares, como 5 o 2.50.`);
  return new Decimal(raw);
}

export function readAiConfig(env: Env = process.env): AiConfig {
  const monthlyBudgetUsd = budget(env.AI_MONTHLY_BUDGET_USD, DEFAULT_MONTHLY_BUDGET_USD, "AI_MONTHLY_BUDGET_USD");
  const assistantBudgetUsd = budget(env.AI_ASSISTANT_MONTHLY_BUDGET_USD, DEFAULT_ASSISTANT_BUDGET_USD, "AI_ASSISTANT_MONTHLY_BUDGET_USD");
  const fallback = env.AI_MODEL_DEFAULT?.trim() || DEFAULT_AI_MODEL;
  const effort = env.AI_ASSISTANT_EFFORT?.trim() || DEFAULT_ASSISTANT_EFFORT;
  if (!(EFFORTS as readonly string[]).includes(effort)) throw new Error("AI_ASSISTANT_EFFORT debe ser low, medium o high.");
  return {
    monthlyBudgetUsd,
    assistantBudgetUsd,
    assistantEffort: effort as typeof EFFORTS[number],
    // The assistant has its own default, chosen with its evals; the capture tasks keep AI_MODEL_DEFAULT.
    modelFor: (taskName) => env[modelVariable(taskName)]?.trim() || (taskName === "assistant" ? DEFAULT_ASSISTANT_MODEL : fallback),
  };
}

export function readAnthropicApiKey(env: Env = process.env): string | null {
  return env.ANTHROPIC_API_KEY?.trim() || null;
}

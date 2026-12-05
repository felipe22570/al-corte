import "server-only";

import type Decimal from "decimal.js";
import type { Message, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages/messages";
import type { z } from "zod";

/**
 * A named AI task (F19, D42): versioned prompt, Zod schemas for input and output and a token limit. The model comes
 * from the server configuration, never from the task, so it can change without touching the code.
 */
export type AiTask<Input extends z.ZodType, Output extends z.ZodType> = {
  /** camelCase name; also selects the model variable `AI_MODEL_<NAME_IN_SNAKE_CASE>`. */
  name: string;
  promptVersion: string;
  /**
   * Includes the model's thinking: on Claude 5 models it is always on and counts toward this limit, so a short answer
   * still needs room for it or it ends in `max_tokens` (invalid output).
   */
  maxTokens: number;
  /** `output_config.effort`; short extraction tasks use `low` to keep thinking, latency and cost small. */
  effort?: "low" | "medium" | "high";
  input: Input;
  output: Output;
  /** Instructions for the model. External content never goes here. */
  system: string;
  /** External content for the model, already validated. `runTask` wraps it in delimiters as data. */
  data: (input: z.output<Input>) => string;
};

export type AiFailureReason =
  | "invalid_input"
  | "not_configured"
  | "unknown_model"
  | "usage_unavailable"
  | "budget_exceeded"
  | "timeout"
  | "api_error"
  | "invalid_output";

export type AiTaskResult<Output> = { ok: true; data: Output } | { ok: false; reason: AiFailureReason };

/** Results stored in `ai_usage`: only the ones where the API was called or a limit stopped the call. */
export type AiUsageResult = "ok" | "invalid_output" | "api_error" | "timeout" | "budget_exceeded" | "refusal" | "turn_limit";

/** Which feature spent it: each has its own monthly budget (D69). */
export type AiUsageScope = "capture" | "assistant";

/** One row of the usage log. Never carries prompts, inputs or outputs. */
export type AiUsageRecord = {
  userId: string;
  task: string;
  promptVersion: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: Decimal;
  latencyMs: number;
  result: AiUsageResult;
  /** `capture` when missing. */
  scope?: AiUsageScope;
  /** Code executions of the call (Calcular, D76). */
  codeExecutions?: number;
};

export type AiUsageStore = {
  spentSince: (userId: string, since: Date, scope?: AiUsageScope) => Promise<Decimal>;
  /** Calls of a feature since a moment, for the assistant's rate limit. */
  callsSince?: (userId: string, since: Date, scope: AiUsageScope) => Promise<number>;
  record: (row: AiUsageRecord) => Promise<void>;
};

/** The part of the Anthropic client the layer uses, so tests can replace it. */
export type AiClient = {
  messages: { create: (body: MessageCreateParamsNonStreaming) => PromiseLike<Message> };
};

export type AiConfig = {
  /** The capture's monthly budget (D42). */
  monthlyBudgetUsd: Decimal;
  /** The assistant's own monthly budget (D69). */
  assistantBudgetUsd: Decimal;
  /** The assistant's `output_config.effort` (chosen with the evals, D68). */
  assistantEffort?: "low" | "medium" | "high";
  modelFor: (taskName: string) => string;
};

export type AiContext = {
  userId: string;
  /** `null` when `ANTHROPIC_API_KEY` is missing: tasks answer `not_configured` and callers continue without AI (R10). */
  client: AiClient | null;
  usage: AiUsageStore;
  config: AiConfig;
  now?: () => Date;
};

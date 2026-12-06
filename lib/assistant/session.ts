import "server-only";

import type { IsoDate } from "@/lib/domain/dates";
import type { AssistantAccount, AssistantDataSource } from "./account";
import type { ChartPayload } from "./chart-safety";

export type ToolErrorCode = "invalid_filter" | "unknown_id" | "too_many_groups" | "range_out_of_data" | "invalid_fact" | "invalid_chart";

/** An error the model can read and correct: returned as a `tool_result` with `is_error` (step 59). */
export class ToolError extends Error {
  constructor(readonly code: ToolErrorCode, message: string) {
    super(message);
    this.name = "ToolError";
  }
}

/**
 * One turn of the assistant: the account is read once and every result gets an id that Calcular and Graficar can cite
 * (steps 59 and 61). Results stay in memory for the turn only; the conversation is not stored (D84).
 */
export type ToolSession = {
  today: IsoDate;
  account(): Promise<AssistantAccount>;
  nextResultId(): string;
  results: Map<string, unknown>;
  /** Charts made by Graficar in this turn, sent to the browser apart from the model (step 61). */
  charts: Map<string, ChartPayload>;
};

export function createToolSession(source: AssistantDataSource, today: IsoDate): ToolSession {
  let account: Promise<AssistantAccount> | undefined;
  let count = 0;
  return {
    today,
    account: () => (account ??= source.load(today)),
    nextResultId: () => `r${++count}`,
    results: new Map(),
    charts: new Map(),
  };
}

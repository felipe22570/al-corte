import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";

import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { createAssistantClient } from "../agent";
import { readAiConfig, readAnthropicApiKey } from "../config";
import fixtures from "./fixtures/assistant.json";
import { formatAgentReport, meetsThresholds, memoryUsage, runAgentCase, summarizeAgentEval, type AgentEvalCase, type CaseScore } from "./run-agent-eval";

/**
 * `pnpm test:ai` (step 60): the assistant on the fictitious account (D87) against the real API, from the cheapest
 * configuration up. D68 keeps the cheapest that passes, so by default the run stops there.
 *   AI_EVAL_CONFIGS   "modelo:esfuerzo,..." (Haiku, Sonnet and Opus 5.5 with low and medium by default)
 *   AI_EVAL_ALL=1     runs every configuration, also after one passes
 *   AI_EVAL_CASES     only the cases whose name contains one of these texts, separated by "|"
 *   AI_EVAL_BUDGET_USD cap per configuration (3 by default); usage stays in memory, never in ai_usage
 * The report prints scores, costs and names of the failed cases, never the answers.
 */
const DEFAULT_CONFIGS = "claude-haiku-5-5:low,claude-haiku-5-5:medium,claude-sonnet-5-5:low,claude-sonnet-5-5:medium,claude-opus-5-5:low,claude-opus-5-5:medium";
const CONCURRENCY = 4;

async function inBatches<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += size) results.push(...await Promise.all(items.slice(index, index + size).map(run)));
  return results;
}

describe("assistant evals", () => {
  it("elige el modelo más barato que pasa los umbrales (D68)", async () => {
    const apiKey = readAnthropicApiKey();
    if (!apiKey) throw new Error("Configura ANTHROPIC_API_KEY en .env.local para correr pnpm test:ai.");
    const filter = process.env.AI_EVAL_CASES?.split("|").map((item) => item.trim()).filter(Boolean);
    const cases = (fixtures.cases as AgentEvalCase[]).filter((item) => !filter || filter.some((text) => item.name.includes(text)));
    const base = readAiConfig();
    const client = createAssistantClient(apiKey);
    const account = assistantSnapshot();
    const passed: string[] = [];
    for (const entry of (process.env.AI_EVAL_CONFIGS ?? DEFAULT_CONFIGS).split(",")) {
      const [model, effort] = entry.trim().split(":") as [string, "low" | "medium" | "high" | undefined];
      const config = { ...base, assistantBudgetUsd: new Decimal(process.env.AI_EVAL_BUDGET_USD ?? "3"), modelFor: () => model };
      const usage = memoryUsage();
      const scores: CaseScore[] = await inBatches(cases, CONCURRENCY, (testCase) => runAgentCase(testCase, { client, config, effort, account, today: ASSISTANT_TODAY, usage }));
      const report = summarizeAgentEval(`${model}, esfuerzo ${effort ?? "por defecto"}`, scores);
      process.stdout.write(formatAgentReport(report));
      if (meetsThresholds(report)) {
        passed.push(entry);
        if (process.env.AI_EVAL_ALL !== "1") break;
      }
    }
    process.stdout.write(`  configuraciones que pasan: ${passed.join(", ") || "ninguna"}\n`);
    if (!filter) expect(passed.length).toBeGreaterThan(0);
  }, 3_600_000);
});

import "server-only";

import Anthropic, { APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import Decimal from "decimal.js";
import type {
  ContentBlock, ContentBlockParam, Message, MessageCreateParamsBase, MessageParam, MessageStreamEvent, ToolResultBlockParam, ToolUnion,
} from "@anthropic-ai/sdk/resources/messages/messages";

import { sanitizeAnswer, splitFollowUps } from "@/lib/assistant/answer";
import type { ChartPayload } from "@/lib/assistant/chart-safety";
import type { ToolSession } from "@/lib/assistant/session";
import { assistantToolDefinitions, runAssistantTool } from "@/lib/assistant/tools";
import { figureSources, unverifiedFigures } from "@/lib/assistant/verify-figures";
import { ASSISTANT_PROMPT_VERSION, ASSISTANT_SYSTEM, assistantDateLine } from "./assistant/prompt";
import { startOfBogotaMonth } from "./budget";
import { estimateCostUsd, hasKnownPrice, totalInputTokens, type TokenUsage } from "./pricing";
import type { AiConfig, AiUsageResult, AiUsageStore } from "./types";

/** Task name of the assistant in `ai_usage` and in the model variable (`AI_MODEL_ASSISTANT`). */
export const ASSISTANT_TASK = "assistant";
/** D69: per turn, at most 8 API calls, 3 code executions, 2 retries per tool and US$0,50. */
export const TURN_LIMITS = { calls: 8, codeExecutions: 3, retriesPerTool: 2, costUsd: new Decimal("0.50") };
/** Includes the model's thinking, which counts toward it on Claude 5 models. */
export const ASSISTANT_MAX_TOKENS = 8192;
/** A long streamed turn: more than the 30 s of the capture tasks. */
export const ASSISTANT_REQUEST_TIMEOUT_MS = 120_000;

export function createAssistantClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, timeout: ASSISTANT_REQUEST_TIMEOUT_MS, maxRetries: 2 });
}

/** The part of the SDK the loop uses, so tests can replace it. */
export type AgentStream = AsyncIterable<MessageStreamEvent> & { finalMessage(): Promise<Message> };
export type AgentClient = { messages: { stream(body: MessageCreateParamsBase): AgentStream } };

/** The conversation lives in the browser and is not stored (D84): only the text of each turn comes back. */
export type ConversationTurn = { role: "user" | "assistant"; content: string };

export type AgentFailure =
  | "not_configured" | "unknown_model" | "usage_unavailable" | "budget_exceeded" | "turn_limit" | "refusal" | "too_long" | "api_error" | "timeout";

/** What the route streams to the browser (step 63 draws it). Never logged. */
export type AgentEvent =
  | { type: "status"; label: string }
  | { type: "text"; delta: string }
  | { type: "consulted"; items: string[] }
  /** "Supuse" (D78): what the model chose, and apart the engine's own assumptions for "Cómo lo calculé". */
  | { type: "assumptions"; items: string[]; engine: string[] }
  | { type: "method"; simulations: Array<{ name: string; facts: unknown[] }>; code: Array<{ input: string; output: string }> }
  | { type: "answer"; text: string; followUps: string[]; unverified: string[] }
  /** A chart of Graficar (D79): compiled specification, rows and table, drawn in the sandboxed page. */
  | { type: "chart"; chart: ChartPayload }
  | { type: "error"; reason: AgentFailure };

export type AgentContext = {
  userId: string;
  /** `null` without `ANTHROPIC_API_KEY`. */
  client: AgentClient | null;
  usage: AiUsageStore;
  config: AiConfig;
  tools: ToolSession;
  /** `output_config.effort`: thinking, latency and cost of each call (chosen with the evals, D68). */
  effort?: "low" | "medium" | "high";
  now?: () => Date;
};

const DATASET_LABELS: Record<string, string> = {
  movements: "Movimientos por fecha de compra", charges: "Cargos por mes de pago", statements: "Extractos", months: "Meses de pago",
  plans: "Compras a cuotas", cards: "Tarjetas y cupo", subscriptions: "Suscripciones", payments: "Pagos y abonos", habitual: "Gasto habitual",
};
const CODE_TOOLS = new Set(["code_execution", "bash_code_execution", "text_editor_code_execution"]);

function tokenUsage(message: Message): TokenUsage {
  return {
    inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0, cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
  };
}

/** The API reports code runs in `usage.server_tool_use.code_execution_requests`; older responses only have the blocks. */
function codeExecutions(message: Message): number {
  const reported = (message.usage.server_tool_use as Record<string, number> | null | undefined)?.code_execution_requests;
  if (typeof reported === "number") return reported;
  return message.content.filter((block) => block.type === "server_tool_use" && (block.name === "bash_code_execution" || block.name === "code_execution")).length;
}

/** "Cómo lo calculé": what the sandbox ran and what it printed. */
function codeLog(content: ContentBlock[]): Array<{ input: string; output: string }> {
  const outputs = new Map<string, string>();
  for (const block of content) {
    if (block.type === "bash_code_execution_tool_result" && block.content.type === "bash_code_execution_result") {
      outputs.set(block.tool_use_id, [block.content.stdout, block.content.stderr].filter(Boolean).join("\n"));
    } else if (block.type === "code_execution_tool_result" && block.content.type === "code_execution_result") {
      outputs.set(block.tool_use_id, [block.content.stdout, block.content.stderr].filter(Boolean).join("\n"));
    }
  }
  return content.flatMap((block) => {
    if (block.type !== "server_tool_use" || !CODE_TOOLS.has(block.name)) return [];
    const input = block.input as Record<string, unknown>;
    // The file editor only counts when it writes a program; viewing or editing a file is not code that ran.
    const code = block.name === "text_editor_code_execution" ? input.file_text : block.name === "bash_code_execution" ? input.command : input.code;
    if (typeof code !== "string") return [];
    return [{ input: code, output: outputs.get(block.id) ?? "" }];
  });
}

/** "Consulté" is built by the server from what really ran (D78), with the names the tools resolved. */
function consultedLabel(name: string, input: Record<string, unknown>, result: Record<string, unknown>): string {
  if (name === "simular") {
    return `Simulación: ${((input.scenarios as Array<{ name: string }> | undefined) ?? []).map((scenario) => scenario.name).join(", ")}`;
  }
  const filters = (result.filtersResolved ?? {}) as Record<string, unknown>;
  const parts = [DATASET_LABELS[String(input.dataset)] ?? String(input.dataset)];
  const cards = filters.cardIds as Array<{ name: string }> | undefined;
  if (cards?.length) parts.push(cards.map((card) => card.name).join(", "));
  const from = filters.from ?? filters.paymentMonthFrom;
  const to = filters.to ?? filters.paymentMonthTo;
  if (from || to) parts.push(`${from ?? "inicio"} a ${to ?? "hoy"}`);
  return parts.join(" · ");
}

function statusLabel(name: string, input: Record<string, unknown>): string {
  if (name === "simular") return "Simulando escenarios";
  if (name === "graficar") return "Preparando la gráfica";
  return `Consultando ${(DATASET_LABELS[String(input.dataset)] ?? "datos").toLocaleLowerCase("es-CO")}`;
}

function failureOf(error: unknown): "timeout" | "api_error" {
  return error instanceof APIConnectionTimeoutError ? "timeout" : "api_error";
}

/**
 * One turn of the assistant (R12, D67): a manual tool loop over a streamed response, with the read tools, the sandboxed
 * code execution (Calcular, D76) and the limits of D69. Text deltas stream as they come; the final answer is sanitized
 * (D82), its figures verified (D77) and sent with what was consulted, assumed and run (D78). Each API call leaves one
 * `ai_usage` row without content.
 */
export async function runAgentTurn(conversation: ConversationTurn[], ctx: AgentContext, emit: (event: AgentEvent) => void): Promise<{ ok: true } | { ok: false; reason: AgentFailure }> {
  const fail = (reason: AgentFailure) => {
    emit({ type: "error", reason });
    return { ok: false as const, reason };
  };
  if (!ctx.client) return fail("not_configured");
  const model = ctx.config.modelFor(ASSISTANT_TASK);
  if (!hasKnownPrice(model)) return fail("unknown_model");
  const now = ctx.now ?? (() => new Date());
  const record = async (result: AiUsageResult, latencyMs: number, message?: Message) => {
    const usage = message ? tokenUsage(message) : null;
    try {
      await ctx.usage.record({
        userId: ctx.userId, task: ASSISTANT_TASK, promptVersion: ASSISTANT_PROMPT_VERSION, model, result, latencyMs, scope: "assistant",
        inputTokens: usage ? totalInputTokens(usage) : 0, outputTokens: usage?.outputTokens ?? 0,
        costUsd: usage ? estimateCostUsd(model, usage) : new Decimal(0), codeExecutions: message ? codeExecutions(message) : 0,
      });
    } catch {
      // The call already happened; a failed log must not hide its answer.
    }
  };

  const effort = ctx.effort ?? ctx.config.assistantEffort;
  const tools: ToolUnion[] = [
    ...assistantToolDefinitions(),
    { type: "code_execution_20260521", name: "code_execution" },
  ];
  // The rules and the tools are cached together (prefix); the conversation uses the automatic cache.
  const system = [{ type: "text" as const, text: ASSISTANT_SYSTEM, cache_control: { type: "ephemeral" as const } }, { type: "text" as const, text: assistantDateLine(ctx.tools.today) }];
  const messages: MessageParam[] = conversation.map((turn) => ({ role: turn.role, content: turn.content }));
  let container: string | undefined;
  let calls = 0;
  let codeRuns = 0;
  let turnCost = new Decimal(0);
  const errors = new Map<string, number>();
  const consulted: string[] = [];
  const assumptions: string[] = [];
  const engineAssumptions: string[] = [];
  const simulations: Array<{ name: string; facts: unknown[] }> = [];
  const code: Array<{ input: string; output: string }> = [];
  const results: unknown[] = [];
  let answer: string[] = [];

  for (;;) {
    if (calls >= TURN_LIMITS.calls || turnCost.gte(TURN_LIMITS.costUsd)) {
      await record("turn_limit", 0);
      return fail("turn_limit");
    }
    let spent: Decimal;
    try {
      spent = await ctx.usage.spentSince(ctx.userId, startOfBogotaMonth(now()), "assistant");
    } catch {
      return fail("usage_unavailable");
    }
    if (spent.gte(ctx.config.assistantBudgetUsd)) {
      await record("budget_exceeded", 0);
      return fail("budget_exceeded");
    }

    const started = now().getTime();
    let message: Message;
    try {
      const stream = ctx.client.messages.stream({
        model, max_tokens: ASSISTANT_MAX_TOKENS, system, tools, messages, cache_control: { type: "ephemeral" }, ...(container ? { container } : {}),
        ...(effort ? { output_config: { effort } } : {}),
      });
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") emit({ type: "text", delta: event.delta.text });
        else if (event.type === "content_block_start" && event.content_block.type === "server_tool_use" && CODE_TOOLS.has(event.content_block.name)) emit({ type: "status", label: "Calculando" });
      }
      message = await stream.finalMessage();
    } catch (error) {
      const reason = failureOf(error);
      await record(reason, Math.max(0, now().getTime() - started));
      return fail(reason);
    }
    calls += 1;
    const latencyMs = Math.max(0, now().getTime() - started);
    turnCost = turnCost.plus(estimateCostUsd(model, tokenUsage(message)));
    codeRuns += codeExecutions(message);
    container = message.container?.id ?? container;
    const ran = codeLog(message.content);
    code.push(...ran);
    if (ran.length && !consulted.includes("Cálculo")) consulted.push("Cálculo");
    answer.push(...message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])));

    if (message.stop_reason === "refusal") {
      await record("refusal", latencyMs, message);
      return fail("refusal");
    }
    if (message.stop_reason === "max_tokens" || message.stop_reason === "model_context_window_exceeded") {
      await record("invalid_output", latencyMs, message);
      return fail(message.stop_reason === "max_tokens" ? "api_error" : "too_long");
    }
    await record("ok", latencyMs, message);
    if (codeRuns > TURN_LIMITS.codeExecutions) {
      await record("turn_limit", 0);
      return fail("turn_limit");
    }
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content as ContentBlockParam[] });
      continue;
    }
    if (message.stop_reason !== "tool_use") break;

    // Every tool answer goes back in a single user message; calls of one response run in parallel.
    messages.push({ role: "assistant", content: message.content as ContentBlockParam[] });
    answer = [];
    const uses = message.content.filter((block) => block.type === "tool_use");
    const replies = await Promise.all(uses.map(async (use): Promise<ToolResultBlockParam | AgentFailure> => {
      const input = (use.input ?? {}) as Record<string, unknown>;
      // Programmatic calls from the sandbox are refused: our tools only answer the model directly (D76).
      if (use.caller.type !== "direct") {
        errors.set(use.name, (errors.get(use.name) ?? 0) + 1);
        return { type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify({ code: "invalid_filter", message: "Esta herramienta solo se llama directamente." }) };
      }
      emit({ type: "status", label: statusLabel(use.name, input) });
      let outcome: Awaited<ReturnType<typeof runAssistantTool>>;
      try {
        outcome = await runAssistantTool(ctx.tools, use.name, input);
      } catch {
        return "api_error";
      }
      if (outcome.isError) errors.set(use.name, (errors.get(use.name) ?? 0) + 1);
      else if (use.name === "graficar") {
        // A chart reads a result already consulted; it is not a source of its own in "Consulté".
        const chart = ctx.tools.charts.get(String(outcome.content.chartId));
        if (chart) emit({ type: "chart", chart });
      } else {
        results.push(outcome.content);
        consulted.push(consultedLabel(use.name, input, outcome.content));
        if (use.name === "simular") {
          // The facts the model chose (and declared) are known figures too: the date of a hypothetical purchase.
          results.push(input.scenarios);
          const content = outcome.content as { modelAssumptions?: string[]; engineAssumptions?: string[] };
          assumptions.push(...content.modelAssumptions ?? []);
          engineAssumptions.push(...content.engineAssumptions ?? []);
          simulations.push(...((input.scenarios as Array<{ name: string; facts: unknown[] }> | undefined) ?? []));
        }
      }
      return { type: "tool_result", tool_use_id: use.id, is_error: outcome.isError, content: JSON.stringify(outcome.content) };
    }));
    const broken = replies.find((reply): reply is AgentFailure => typeof reply === "string");
    if (broken) return fail(broken);
    if ([...errors.values()].some((count) => count > TURN_LIMITS.retriesPerTool)) {
      await record("turn_limit", 0);
      return fail("turn_limit");
    }
    messages.push({ role: "user", content: replies as ToolResultBlockParam[] });
  }

  const { body, followUps } = splitFollowUps(answer.join("\n\n"));
  const text = sanitizeAnswer(body);
  emit({ type: "consulted", items: [...new Set(consulted)] });
  emit({ type: "assumptions", items: [...new Set(assumptions)], engine: [...new Set(engineAssumptions)] });
  emit({ type: "method", simulations, code });
  // D77: figures come from a result, the code output or the owner's own words (the amounts of a hypothetical purchase).
  const said = [ctx.tools.today, ...conversation.filter((turn) => turn.role === "user").map((turn) => turn.content)];
  emit({ type: "answer", text, followUps: followUps.map(sanitizeAnswer), unverified: unverifiedFigures(text, figureSources(results, [...code.map((item) => item.output), ...said])) });
  return { ok: true };
}

import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import type { Message, MessageCreateParamsBase, MessageStreamEvent } from "@anthropic-ai/sdk/resources/messages/messages";
import { memoryDataSource } from "@/lib/assistant/account";
import { createToolSession } from "@/lib/assistant/session";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { runAgentTurn, TURN_LIMITS, type AgentClient, type AgentContext, type AgentEvent } from "../agent";
import { ASSISTANT_PROMPT_VERSION } from "../assistant/prompt";
import type { AiUsageRecord, AiUsageScope } from "../types";

type Block = Record<string, unknown>;
/** API params as plain JSON, to read them in assertions. */
const blocks = (value: unknown) => value as Block[];
const usage = (extra: Record<string, unknown> = {}) => ({ input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: null, ...extra });
const message = (stop_reason: string, content: Block[], extra: Record<string, unknown> = {}) =>
  ({ id: "msg", type: "message", role: "assistant", model: "claude-sonnet-5-5", content, stop_reason, stop_sequence: null, container: null, usage: usage(), ...extra }) as unknown as Message;
const text = (value: string) => ({ type: "text", text: value, citations: null });
const tool = (id: string, name: string, input: unknown, caller: Block = { type: "direct" }) => ({ type: "tool_use", id, name, input, caller });
const cards = (id = "t1") => tool(id, "consultar", { dataset: "cards" });

/** Scripted responses; each `stream` call takes the next one, or throws it when it is an error. */
function fakeClient(responses: Array<Message | Error>) {
  const bodies: MessageCreateParamsBase[] = [];
  const client: AgentClient = {
    messages: {
      stream(body) {
        bodies.push(structuredClone(body));
        const next = responses.shift();
        if (!next) throw new Error("Sin más respuestas");
        return {
          async *[Symbol.asyncIterator]() {
            if (next instanceof Error) throw next;
            for (const [index, block] of next.content.entries()) {
              yield { type: "content_block_start", index, content_block: block } as unknown as MessageStreamEvent;
              if (block.type === "text") yield { type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } } as MessageStreamEvent;
            }
          },
          finalMessage: async () => next as Message,
        };
      },
    },
  };
  return { client, bodies };
}

function setup(responses: Array<Message | Error>, options: { spent?: string[]; model?: string; client?: null; source?: Parameters<typeof createToolSession>[0]; recordFails?: boolean; effort?: "low" | "medium" } = {}) {
  const { client, bodies } = fakeClient(responses);
  const rows: AiUsageRecord[] = [];
  const scopes: Array<AiUsageScope | undefined> = [];
  const spent = [...options.spent ?? []];
  const ctx: AgentContext = {
    userId: "owner", client: options.client === null ? null : client,
    usage: {
      spentSince: async (_user, _since, scope) => {
        scopes.push(scope);
        const value = spent.shift() ?? "0";
        if (value === "error") throw new Error("sin conexión");
        return new Decimal(value);
      },
      record: async (row) => {
        if (options.recordFails) throw new Error("sin conexión");
        rows.push(row);
      },
    },
    config: { monthlyBudgetUsd: new Decimal(5), assistantBudgetUsd: new Decimal(10), assistantEffort: options.effort, modelFor: () => options.model ?? "claude-sonnet-5-5" },
    tools: createToolSession(options.source ?? memoryDataSource(assistantSnapshot()), ASSISTANT_TODAY),
    now: () => new Date("2027-01-20T15:00:00Z"),
  };
  const events: AgentEvent[] = [];
  const run = (question = "¿Cuánto cupo me queda?") => runAgentTurn([{ role: "user", content: question }], ctx, (event) => events.push(event));
  return { run, events, rows, bodies, scopes };
}

const answerOf = (events: AgentEvent[]) => events.find((event) => event.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
const errorOf = (events: AgentEvent[]) => events.find((event) => event.type === "error");

describe("ciclo del asistente", () => {
  it("consulta, responde con lo consultado y registra cada llamada sin contenido", async () => {
    const { run, events, rows, bodies, scopes } = setup([
      message("tool_use", [text("Reviso tus tarjetas."), cards()]),
      message("end_turn", [text("Te quedan **$3.942.000** en la [Mastercard](https://x.test).\n\nPreguntas sugeridas:\n- ¿Y en la Visa?\n- ¿Cuánto debo?")]),
    ]);
    expect(await run()).toEqual({ ok: true });
    expect(events.filter((event) => event.type === "text").map((event) => (event as { delta: string }).delta)).toEqual(["Reviso tus tarjetas.", expect.stringContaining("$3.942.000")]);
    expect(events).toContainEqual({ type: "status", label: "Consultando tarjetas y cupo" });
    expect(events).toContainEqual({ type: "consulted", items: ["Tarjetas y cupo"] });
    expect(answerOf(events)).toEqual({ type: "answer", text: "Te quedan **$3.942.000** en la Mastercard.", followUps: ["¿Y en la Visa?", "¿Cuánto debo?"], unverified: [] });
    // The second call carries the tool result in a user message.
    const last = bodies[1]!.messages.at(-1)!;
    expect(last.role).toBe("user");
    expect(blocks(last.content)[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1", is_error: false });
    expect(rows.map((row) => [row.result, row.scope, row.task, row.promptVersion])).toEqual([["ok", "assistant", "assistant", ASSISTANT_PROMPT_VERSION], ["ok", "assistant", "assistant", ASSISTANT_PROMPT_VERSION]]);
    expect(rows[0]).toMatchObject({ inputTokens: 1000, outputTokens: 200, costUsd: new Decimal("0.004"), codeExecutions: 0 });
    expect(JSON.stringify(rows)).not.toMatch(/cupo|Mastercard|3\.942/);
    expect(scopes).toEqual(["assistant", "assistant"]);
  });

  it("envía las reglas en caché, la fecha aparte, las herramientas estrictas y la ejecución de código, sin forzar herramienta", async () => {
    const { run, bodies } = setup([message("end_turn", [text("Hola.")])]);
    await run();
    const body = bodies[0]!;
    expect(body.cache_control).toEqual({ type: "ephemeral" });
    expect(blocks(body.system)[0]).toMatchObject({ cache_control: { type: "ephemeral" } });
    expect(blocks(body.system)[1]).toEqual({ type: "text", text: "Hoy es miércoles 20 de enero de 2027 (2027-01-20), hora de Bogotá." });
    expect(blocks(body.tools).map((item) => [item.name, item.strict ?? null, item.type ?? null])).toEqual([
      ["consultar", true, null], ["simular", null, null], ["graficar", null, null], ["code_execution", null, "code_execution_20260521"],
    ]);
    expect(blocks(body.tools).some((item) => "allowed_callers" in item)).toBe(false);
    expect(body.tool_choice).toBeUndefined();
    expect(body.container).toBeUndefined();
    expect(body.output_config).toBeUndefined();
  });

  it("pide el esfuerzo de la configuración", async () => {
    const { run, bodies } = setup([message("end_turn", [text("Hola.")])], { effort: "medium" });
    await run();
    expect(bodies[0]!.output_config).toEqual({ effort: "medium" });
  });

  it("ejecuta en paralelo las llamadas de una respuesta y devuelve todas en un solo mensaje", async () => {
    const { run, bodies, events } = setup([
      message("tool_use", [cards("a"), tool("b", "simular", { scenarios: [{ name: "Compra", facts: [] }], assumptions: ["Sin hechos"] })]),
      message("end_turn", [text("Listo.")]),
    ]);
    await run();
    const replies = blocks(bodies[1]!.messages.at(-1)!.content);
    expect(replies.map((reply) => reply.tool_use_id)).toEqual(["a", "b"]);
    expect(events).toContainEqual({ type: "consulted", items: ["Tarjetas y cupo", "Simulación: Compra"] });
    const assumptions = events.find((event) => event.type === "assumptions") as { items: string[]; engine: string[] };
    expect(assumptions.items).toEqual(["Sin hechos"]);
    expect(assumptions.engine).toEqual(expect.arrayContaining(["Pagas el mínimo de cada extracto el día límite."]));
    expect(events).toContainEqual({ type: "method", simulations: [{ name: "Compra", facts: [] }], code: [] });
  });

  it("grafica un resultado del turno: manda la gráfica aparte y no la cuenta en Consulté", async () => {
    const graph = { title: "Pagos por mes", layers: [{ mark: "bar", source: { resultId: "r1", path: "groups" }, encoding: { x: { field: "key.paymentMonth" }, y: { field: "COP.sum" } } }] };
    const { run, events, bodies } = setup([
      message("tool_use", [tool("a", "consultar", { dataset: "charges", groupBy: ["paymentMonth"], filters: { currency: "COP", paymentMonthFrom: "2027-01", paymentMonthTo: "2027-03" } })]),
      message("tool_use", [tool("b", "graficar", graph)]),
      message("end_turn", [text("En febrero pagas lo más alto.")]),
    ]);
    await run("Grafica mis pagos de enero a marzo");
    expect(events).toContainEqual({ type: "status", label: "Preparando la gráfica" });
    const chart = events.find((event) => event.type === "chart") as Extract<AgentEvent, { type: "chart" }>;
    expect(chart.chart).toMatchObject({ id: "c1", title: "Pagos por mes", currency: "COP" });
    expect(chart.chart.data.layer0!.map((row) => row.x)).toEqual(["ene", "feb", "mar"]);
    expect(events).toContainEqual({ type: "consulted", items: ["Cargos por mes de pago · 2027-01 a 2027-03"] });
    // The model only gets a short summary, never the specification.
    const reply = blocks(bodies[2]!.messages.at(-1)!.content)[0]!;
    expect(JSON.parse(String(reply.content))).toMatchObject({ chartId: "c1", layers: [{ rows: 3, omitted: 0 }] });
    expect(String(reply.content)).not.toContain("marks");
  });

  it("continúa un turno pausado con el mismo contenedor", async () => {
    const { run, bodies, events } = setup([
      message("pause_turn", [text("Calculando")], { container: { id: "cont_1", expires_at: "2027-01-20T16:00:00Z" } }),
      message("end_turn", [text("Resultado.")]),
    ]);
    await run();
    expect(bodies[1]!.container).toBe("cont_1");
    expect(bodies[1]!.messages.at(-1)).toMatchObject({ role: "assistant" });
    expect(answerOf(events)!.text).toBe("Calculando\n\nResultado.");
  });

  it("devuelve el error de una herramienta para que el modelo la corrija, y corta al tercer error", async () => {
    const bad = (id: string) => tool(id, "consultar", { dataset: "cards", filters: { cardIds: ["nada"] } });
    const retried = setup([message("tool_use", [bad("e1")]), message("tool_use", [cards("ok")]), message("end_turn", [text("Listo.")])]);
    await retried.run();
    expect(blocks(retried.bodies[1]!.messages.at(-1)!.content)[0]).toMatchObject({ is_error: true, content: expect.stringContaining("unknown_id") });
    expect(answerOf(retried.events)).toBeDefined();
    const stuck = setup([message("tool_use", [bad("e1")]), message("tool_use", [bad("e2")]), message("tool_use", [bad("e3")])]);
    expect(await stuck.run()).toEqual({ ok: false, reason: "turn_limit" });
    expect(stuck.rows.at(-1)!.result).toBe("turn_limit");
  });

  it("rechaza una llamada que no viene directo del modelo", async () => {
    const { run, bodies } = setup([
      message("tool_use", [tool("p1", "consultar", { dataset: "cards" }, { type: "code_execution_20260521", tool_id: "srv" })]),
      message("end_turn", [text("Listo.")]),
    ]);
    await run();
    expect(blocks(bodies[1]!.messages.at(-1)!.content)[0]).toMatchObject({ tool_use_id: "p1", is_error: true, content: expect.stringContaining("solo se llama directamente") });
  });

  it("guarda el código ejecutado y su salida, cuenta las ejecuciones y corta al pasar de 3", async () => {
    const run1 = setup([
      message("end_turn", [
        { type: "server_tool_use", id: "s1", name: "bash_code_execution", input: { command: "python -c 'print(5)'" }, caller: { type: "direct" } },
        { type: "bash_code_execution_tool_result", tool_use_id: "s1", content: { type: "bash_code_execution_result", stdout: "{\"promedio\": \"1250000.00\"}", stderr: "", return_code: 0, content: [] } },
        { type: "server_tool_use", id: "s2", name: "text_editor_code_execution", input: { command: "view", path: "x" }, caller: { type: "direct" } },
        text("El promedio es **$1.250.000** y subió 12 %."),
      ], { usage: usage({ server_tool_use: { web_search_requests: 0, web_fetch_requests: 0, code_execution_requests: 1 } }) }),
    ]);
    await run1.run();
    expect(run1.events).toContainEqual({ type: "status", label: "Calculando" });
    expect(run1.events).toContainEqual({ type: "method", simulations: [], code: [{ input: "python -c 'print(5)'", output: "{\"promedio\": \"1250000.00\"}" }] });
    expect(run1.events).toContainEqual({ type: "consulted", items: ["Cálculo"] });
    expect(answerOf(run1.events)!.unverified).toEqual(["12 %"]);
    // The owner's own figures and dates count as known.
    const said = setup([message("end_turn", [text("Una compra de $2.400.000 el 10 feb, no el 11 feb.")])]);
    await said.run("Si compro $2.400.000 el 10 de febrero, ¿qué pasa?");
    expect(answerOf(said.events)!.unverified).toEqual(["11 feb"]);
    expect(run1.rows[0]!.codeExecutions).toBe(1);

    const programmatic = { type: "server_tool_use", id: "c", name: "code_execution", input: { code: "print(1)" }, caller: { type: "direct" } };
    const result = { type: "code_execution_tool_result", tool_use_id: "c", content: { type: "code_execution_result", stdout: "1", stderr: "", return_code: 0, content: [] } };
    const tooMany = setup([message("end_turn", [programmatic, result, { ...programmatic, id: "d" }, { ...programmatic, id: "e" }, { ...programmatic, id: "f" }, text("x")])]);
    expect(await tooMany.run()).toEqual({ ok: false, reason: "turn_limit" });
    expect(tooMany.rows.map((row) => row.result)).toEqual(["ok", "turn_limit"]);
  });

  it(`corta a las ${TURN_LIMITS.calls} llamadas a la API`, async () => {
    const { run, rows, bodies } = setup(Array.from({ length: 9 }, (_, index) => message("tool_use", [cards(`t${index}`)])));
    expect(await run()).toEqual({ ok: false, reason: "turn_limit" });
    expect(bodies).toHaveLength(8);
    expect(rows.at(-1)).toMatchObject({ result: "turn_limit", costUsd: new Decimal(0), inputTokens: 0 });
  });

  it("corta cuando el turno llega a US$0,50", async () => {
    const expensive = message("tool_use", [cards()], { usage: usage({ input_tokens: 300_000 }) });
    const { run, bodies } = setup([expensive, message("end_turn", [text("x")])]);
    expect(await run()).toEqual({ ok: false, reason: "turn_limit" });
    expect(bodies).toHaveLength(1);
  });

  it("revisa el tope mensual antes de cada llamada, también a mitad del turno", async () => {
    const before = setup([message("end_turn", [text("x")])], { spent: ["10"] });
    expect(await before.run()).toEqual({ ok: false, reason: "budget_exceeded" });
    expect(before.bodies).toHaveLength(0);
    expect(before.rows).toMatchObject([{ result: "budget_exceeded", scope: "assistant" }]);
    const middle = setup([message("tool_use", [cards()]), message("end_turn", [text("x")])], { spent: ["9.99", "10.01"] });
    expect(await middle.run()).toEqual({ ok: false, reason: "budget_exceeded" });
    expect(middle.bodies).toHaveLength(1);
    expect(errorOf(middle.events)).toEqual({ type: "error", reason: "budget_exceeded" });
    const unavailable = setup([], { spent: ["error"] });
    expect(await unavailable.run()).toEqual({ ok: false, reason: "usage_unavailable" });
  });

  it.each([
    ["refusal", "refusal", "refusal"], ["max_tokens", "api_error", "invalid_output"], ["model_context_window_exceeded", "too_long", "invalid_output"],
  ])("termina con %s", async (stop, reason, result) => {
    const { run, rows } = setup([message(stop, [text("x")])]);
    expect(await run()).toEqual({ ok: false, reason });
    expect(rows.map((row) => row.result)).toEqual([result]);
  });

  it("registra los errores de la API y del tiempo de espera", async () => {
    const timeout = setup([new APIConnectionTimeoutError()]);
    expect(await timeout.run()).toEqual({ ok: false, reason: "timeout" });
    expect(timeout.rows.map((row) => row.result)).toEqual(["timeout"]);
    const broken = setup([new Error("500")]);
    expect(await broken.run()).toEqual({ ok: false, reason: "api_error" });
  });

  it("no corre sin llave, sin precio del modelo o si falla la lectura de datos", async () => {
    expect(await setup([], { client: null }).run()).toEqual({ ok: false, reason: "not_configured" });
    expect(await setup([], { model: "otro-modelo" }).run()).toEqual({ ok: false, reason: "unknown_model" });
    const failing = setup([message("tool_use", [cards()])], { source: { load: async () => { throw new Error("db"); } } });
    expect(await failing.run()).toEqual({ ok: false, reason: "api_error" });
  });

  it("no pierde la respuesta si falla el registro de uso", async () => {
    const { run, events } = setup([message("end_turn", [text("Hola.")])], { recordFails: true });
    expect(await run()).toEqual({ ok: true });
    expect(answerOf(events)!.text).toBe("Hola.");
  });
});

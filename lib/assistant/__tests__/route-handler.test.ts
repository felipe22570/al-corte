import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { AgentClient } from "@/lib/ai/agent";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { memoryDataSource } from "../account";
import { handleAssistantRequest, MAX_BODY_BYTES, MAX_CALLS_PER_MINUTE, type AssistantRouteDeps } from "../route-handler";

const client = { messages: { stream: () => { throw new Error("no se usa"); } } } as AgentClient;
const body = (messages: unknown) => JSON.stringify({ messages });
const request = (content: string, headers: Record<string, string> = {}) => new Request("http://localhost:3000/api/assistant", {
  method: "POST", body: content, headers: { origin: "http://localhost:3000", host: "localhost:3000", "content-type": "application/json", ...headers },
});
const question = body([{ role: "user", content: "¿Cuánto pago en febrero?" }]);

function deps(overrides: Partial<AssistantRouteDeps> = {}, calls: number | "error" = 0): AssistantRouteDeps {
  return {
    session: async () => ({
      userId: "owner", source: memoryDataSource(assistantSnapshot()),
      usage: {
        spentSince: async () => new Decimal(0), record: async () => {},
        callsSince: async () => { if (calls === "error") throw new Error("db"); return calls; },
      },
    }),
    client,
    config: { monthlyBudgetUsd: new Decimal(5), assistantBudgetUsd: new Decimal(10), modelFor: () => "claude-sonnet-5-5" },
    today: () => ASSISTANT_TODAY,
    runTurn: async (conversation, ctx, emit) => {
      emit({ type: "status", label: `Turnos: ${conversation.length}; hoy ${ctx.tools.today}` });
      emit({ type: "answer", text: "Listo.", followUps: [], unverified: [] });
      return { ok: true };
    },
    ...overrides,
  };
}
const reason = async (response: Response) => [response.status, (await response.json()).reason];

describe("ruta del asistente", () => {
  it("responde los eventos del turno en NDJSON y termina con done", async () => {
    const response = await handleAssistantRequest(request(question), deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.text()).trim().split("\n").map((line) => JSON.parse(line))).toEqual([
      { type: "status", label: "Turnos: 1; hoy 2027-01-20" }, { type: "answer", text: "Listo.", followUps: [], unverified: [] }, { type: "done" },
    ]);
  });

  it("convierte un fallo inesperado en un error sin detalles", async () => {
    const response = await handleAssistantRequest(request(question), deps({ runTurn: async () => { throw new Error("datos privados"); } }));
    const text = await response.text();
    expect(text).not.toContain("datos privados");
    expect(text.trim().split("\n").map((line) => JSON.parse(line))).toEqual([{ type: "error", reason: "api_error" }, { type: "done" }]);
  });

  it("exige el origen de la app", async () => {
    expect(await reason(await handleAssistantRequest(request(question, { origin: "https://otro.test" }), deps()))).toEqual([403, "forbidden"]);
    expect(await reason(await handleAssistantRequest(request(question, { origin: "no es url" }), deps()))).toEqual([403, "forbidden"]);
    const noOrigin = new Request("http://localhost:3000/api/assistant", { method: "POST", body: question });
    expect(await reason(await handleAssistantRequest(noOrigin, deps()))).toEqual([403, "forbidden"]);
    const forwarded = request(question, { origin: "https://al-corte.test", "x-forwarded-host": "al-corte.test" });
    expect((await handleAssistantRequest(forwarded, deps())).status).toBe(200);
  });

  it("exige sesión", async () => {
    expect(await reason(await handleAssistantRequest(request(question), deps({ session: async () => null })))).toEqual([401, "unauthorized"]);
  });

  it("rechaza cuerpos grandes o inválidos", async () => {
    expect(await reason(await handleAssistantRequest(request(question, { "content-length": String(MAX_BODY_BYTES + 1) }), deps()))).toEqual([413, "too_large"]);
    const big = body([{ role: "user", content: "x".repeat(20_000) }, ...Array.from({ length: 30 }, () => ({ role: "assistant", content: "ñ".repeat(10_000) })), { role: "user", content: "y" }]);
    expect(await reason(await handleAssistantRequest(request(big), deps()))).toEqual([413, "too_large"]);
    expect(await reason(await handleAssistantRequest(request("{no es json"), deps()))).toEqual([400, "invalid_request"]);
    expect(await reason(await handleAssistantRequest(request(body([{ role: "assistant", content: "Hola" }])), deps()))).toEqual([400, "invalid_request"]);
    expect(await reason(await handleAssistantRequest(request(body([{ role: "system", content: "x" }])), deps()))).toEqual([400, "invalid_request"]);
  });

  it("pide empezar otra conversación después de 30 turnos o unos 150.000 tokens (D84)", async () => {
    const turns = (count: number) => Array.from({ length: count }, (_, index) => ({ role: index % 2 ? "assistant" : "user", content: "Hola" }));
    expect(await reason(await handleAssistantRequest(request(body(turns(61))), deps()))).toEqual([422, "conversation_limit"]);
    expect((await handleAssistantRequest(request(body(turns(59))), deps())).status).toBe(200);
    const long = Array.from({ length: 25 }, (_, index) => ({ role: index % 2 ? "assistant" : "user", content: "a".repeat(19_000) }));
    expect(await reason(await handleAssistantRequest(request(body(long)), deps()))).toEqual([422, "conversation_limit"]);
  });

  it("avisa sin llave, limita la frecuencia y no sigue si no puede leer el uso", async () => {
    expect(await reason(await handleAssistantRequest(request(question), deps({ client: null })))).toEqual([503, "not_configured"]);
    expect(await reason(await handleAssistantRequest(request(question), deps({}, MAX_CALLS_PER_MINUTE)))).toEqual([429, "rate_limited"]);
    expect(await reason(await handleAssistantRequest(request(question), deps({}, "error")))).toEqual([503, "usage_unavailable"]);
  });

  it("no lee un cuerpo que ya se consumió", async () => {
    const used = request(question);
    await used.text();
    expect(await reason(await handleAssistantRequest(used, deps()))).toEqual([400, "invalid_request"]);
  });
});

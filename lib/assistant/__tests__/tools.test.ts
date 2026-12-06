import { describe, expect, it } from "vitest";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { memoryDataSource } from "../account";
import { createToolSession } from "../session";
import { assistantToolDefinitions, runAssistantTool } from "../tools";

const session = () => createToolSession(memoryDataSource(assistantSnapshot()), ASSISTANT_TODAY);

describe("definiciones de las herramientas", () => {
  it("son Consultar (estricta), Simular y Graficar, con esquemas cerrados", () => {
    const tools = assistantToolDefinitions();
    expect(tools.map((tool) => [tool.name, tool.strict ?? false])).toEqual([["consultar", true], ["simular", false], ["graficar", false]]);
    const closed = (schema: unknown): boolean => {
      if (!schema || typeof schema !== "object") return true;
      const node = schema as Record<string, unknown>;
      if (node.type === "object" && node.additionalProperties !== false) return false;
      return Object.values(node).every((value) => Array.isArray(value) ? value.every(closed) : closed(value));
    };
    for (const tool of tools) expect(closed(tool.input_schema), tool.name).toBe(true);
    expect(tools[0]!.input_schema.required).toEqual(["dataset"]);
    expect(tools[1]!.input_schema.required).toEqual(["scenarios", "assumptions"]);
    expect(tools[2]!.input_schema.required).toEqual(["title", "layers"]);
  });

  it("caben en los límites de la API para esquemas estrictos: 24 opcionales y 16 uniones", () => {
    let optional = 0;
    let unions = 0;
    const count = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const schema = node as { type?: unknown; anyOf?: unknown; properties?: Record<string, unknown>; required?: string[] };
      if (schema.type === "object" && schema.properties) optional += Object.keys(schema.properties).filter((key) => !schema.required?.includes(key)).length;
      if (Array.isArray(schema.type) || schema.anyOf) unions += 1;
      Object.values(node).forEach((value) => (Array.isArray(value) ? value.forEach(count) : count(value)));
    };
    assistantToolDefinitions().filter((tool) => tool.strict).forEach((tool) => count(tool.input_schema));
    expect(optional).toBeLessThanOrEqual(24);
    expect(unions).toBeLessThanOrEqual(16);
  });
});

describe("ejecución de una herramienta", () => {
  it("devuelve el resultado, o el error con su código para que el modelo lo corrija", async () => {
    const ok = await runAssistantTool(session(), "consultar", { dataset: "cards" });
    expect(ok.isError).toBe(false);
    expect(await runAssistantTool(session(), "consultar", { dataset: "cards", filters: { cardIds: ["nada"] } }))
      .toEqual({ isError: true, content: { code: "unknown_id", message: "No existe la tarjeta nada. Consulta cards para ver las tarjetas." } });
    expect((await runAssistantTool(session(), "simular", { scenarios: [{ name: "Nada", facts: [] }], assumptions: [] })).isError).toBe(false);
    const chart = await runAssistantTool(session(), "graficar", { title: "Nada", layers: [{ mark: "bar", source: { resultId: "r9", path: "rows" }, encoding: { x: { field: "a" }, y: { field: "b" } } }] });
    expect(chart).toMatchObject({ isError: true, content: { code: "unknown_id" } });
    expect(await runAssistantTool(session(), "borrar", {})).toEqual({ isError: true, content: { code: "invalid_filter", message: "La herramienta borrar no existe." } });
  });

  it("deja pasar los errores del servidor", async () => {
    const broken = createToolSession({ load: async () => { throw new Error("Sin conexión"); } }, ASSISTANT_TODAY);
    await expect(runAssistantTool(broken, "consultar", { dataset: "cards" })).rejects.toThrow("Sin conexión");
  });
});

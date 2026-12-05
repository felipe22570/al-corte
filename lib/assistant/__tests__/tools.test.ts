import { describe, expect, it } from "vitest";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { memoryDataSource } from "../account";
import { createToolSession } from "../session";
import { assistantToolDefinitions, runAssistantTool } from "../tools";

const session = () => createToolSession(memoryDataSource(assistantSnapshot()), ASSISTANT_TODAY);

describe("definiciones de las herramientas", () => {
  it("son Consultar y Simular, con esquemas estrictos y cerrados", () => {
    const tools = assistantToolDefinitions();
    expect(tools.map((tool) => [tool.name, tool.strict])).toEqual([["consultar", true], ["simular", true]]);
    const closed = (schema: unknown): boolean => {
      if (!schema || typeof schema !== "object") return true;
      const node = schema as Record<string, unknown>;
      if (node.type === "object" && node.additionalProperties !== false) return false;
      return Object.values(node).every((value) => Array.isArray(value) ? value.every(closed) : closed(value));
    };
    for (const tool of tools) expect(closed(tool.input_schema), tool.name).toBe(true);
    expect(tools[0]!.input_schema.required).toEqual(["dataset"]);
    expect(tools[1]!.input_schema.required).toEqual(["scenarios", "assumptions"]);
  });
});

describe("ejecución de una herramienta", () => {
  it("devuelve el resultado, o el error con su código para que el modelo lo corrija", async () => {
    const ok = await runAssistantTool(session(), "consultar", { dataset: "cards" });
    expect(ok.isError).toBe(false);
    expect(await runAssistantTool(session(), "consultar", { dataset: "cards", filters: { cardIds: ["nada"] } }))
      .toEqual({ isError: true, content: { code: "unknown_id", message: "No existe la tarjeta nada. Consulta cards para ver las tarjetas." } });
    expect((await runAssistantTool(session(), "simular", { scenarios: [{ name: "Nada", facts: [] }], assumptions: [] })).isError).toBe(false);
    expect(await runAssistantTool(session(), "borrar", {})).toEqual({ isError: true, content: { code: "invalid_filter", message: "La herramienta borrar no existe." } });
  });

  it("deja pasar los errores del servidor", async () => {
    const broken = createToolSession({ load: async () => { throw new Error("Sin conexión"); } }, ASSISTANT_TODAY);
    await expect(runAssistantTool(broken, "consultar", { dataset: "cards" })).rejects.toThrow("Sin conexión");
  });
});

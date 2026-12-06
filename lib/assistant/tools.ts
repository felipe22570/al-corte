import "server-only";

import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import type { Tool } from "@anthropic-ai/sdk/resources/messages/messages";
import { z } from "zod";
import { chart, chartInput } from "./chart";
import { consult, consultInput } from "./consult";
import { ToolError, type ToolSession } from "./session";
import { simulate, simulateInput } from "./simulate";

/** The read tools of the assistant, a closed list (D67); Calcular is the API's code execution (D76). */
export const ASSISTANT_TOOL_NAMES = ["consultar", "simular", "graficar"] as const;
export type AssistantToolName = typeof ASSISTANT_TOOL_NAMES[number];

const descriptions: Record<AssistantToolName, string> = {
  consultar: "Lee los datos de la cuenta: movimientos, cargos por mes de pago, extractos, meses, compras a cuotas, tarjetas, suscripciones y pagos. "
    + "Filtra, agrupa (hasta 2 campos) y agrega por moneda. Cada resultado dice su criterio: mes de compra, mes de pago o estado de hoy. "
    + "Copia las cifras de los campos display; pesos y dólares nunca se suman.",
  simular: "Simula de 1 a 3 escenarios con hechos hipotéticos (compras, avances, pagos, abonos, suscripciones, pausas y cambios de cuotas) y los compara "
    + "con hoy, por mes de pago, tarjeta y moneda. No guarda nada. Los hechos van desde el periodo abierto de cada tarjeta. "
    + "Declara en assumptions lo que supusiste.",
  graficar: "Dibuja una gráfica con las filas de un resultado de consultar o simular de este turno: barras, líneas, áreas, puntos, torta (arc), "
    + "reglas o texto, hasta 2 capas. Indica qué campo va en cada canal; el servidor adjunta todas las filas de la lista, así que nunca copies cifras "
    + "y filtra el periodo antes, en consultar. "
    + "Una moneda por gráfica: pesos y dólares nunca se mezclan. Títulos con texto simple, sin enlaces.",
};
const schemas = { consultar: consultInput, simular: simulateInput, graficar: chartInput };

/**
 * Strict schemas guarantee the shape of a call, but the API limits them to 24 optional fields and 16 union-typed ones
 * across all strict tools (checked on 2026-12-05). Consultar fits; Simular's union of seven facts and Graficar's many
 * optional channels do not, so they go without `strict` and their input is validated in full with Zod: a wrong call
 * comes back as `invalid_fact` or `invalid_chart` to correct.
 */
export const STRICT_TOOLS: ReadonlySet<AssistantToolName> = new Set(["consultar"]);

/** Tool definitions for the API. */
export function assistantToolDefinitions(): Tool[] {
  return ASSISTANT_TOOL_NAMES.map((name) => ({
    name, description: descriptions[name], ...(STRICT_TOOLS.has(name) ? { strict: true } : {}),
    input_schema: transformJSONSchema(z.toJSONSchema(schemas[name], { io: "input", unrepresentable: "throw" }) as Parameters<typeof transformJSONSchema>[0]) as Tool["input_schema"],
  }));
}

export type ToolOutcome = { isError: false; content: Record<string, unknown> } | { isError: true; content: { code: string; message: string } };

/**
 * Runs one read tool. Expected failures go back to the model as `is_error` results with a code and a message in Spanish,
 * so it can correct the call (step 59 allows two retries per tool and turn); anything else is a server error.
 */
export async function runAssistantTool(session: ToolSession, name: string, input: unknown): Promise<ToolOutcome> {
  try {
    if (name === "consultar") return { isError: false, content: await consult(session, input) };
    if (name === "simular") return { isError: false, content: await simulate(session, input) };
    if (name === "graficar") return { isError: false, content: await chart(session, input) };
    return { isError: true, content: { code: "invalid_filter", message: `La herramienta ${name} no existe.` } };
  } catch (error) {
    if (error instanceof ToolError) return { isError: true, content: { code: error.code, message: error.message } };
    throw error;
  }
}

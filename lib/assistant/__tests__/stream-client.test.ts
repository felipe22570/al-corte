import { describe, expect, it } from "vitest";
import { askAssistant, AssistantRequestError, readEvents, type StreamEvent } from "../stream-client";

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(encoder.encode(chunk)); controller.close(); } });
}
async function collect(events: AsyncGenerator<StreamEvent>) {
  const out: StreamEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}
const failureOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(AssistantRequestError);
    return (error as AssistantRequestError).failure;
  }
  throw new Error("Debía fallar.");
};

describe("lectura del flujo del asistente", () => {
  it("une líneas partidas entre fragmentos y salta las que no son eventos", async () => {
    const events = await collect(readEvents(streamOf(['{"type":"status","la', 'bel":"Calculando"}\n{roto}\n\n"texto"\n{"type":"text","delta":"Hola"}\n{"type":"done"}'])));
    expect(events).toEqual([{ type: "status", label: "Calculando" }, { type: "text", delta: "Hola" }, { type: "done" }]);
    expect(await collect(readEvents(streamOf(["{malo"])))).toEqual([]);
  });

  it("manda la conversación y lee los eventos de un turno aceptado", async () => {
    let sent: RequestInit | undefined;
    const fetcher = (async (_url: string, init: RequestInit) => {
      sent = init;
      return new Response(streamOf(['{"type":"answer","text":"Listo","followUps":[],"unverified":[]}\n']), { status: 200 });
    }) as unknown as typeof fetch;
    const events = await collect(askAssistant([{ role: "user", content: "Hola" }], new AbortController().signal, fetcher));
    expect(events).toEqual([{ type: "answer", text: "Listo", followUps: [], unverified: [] }]);
    expect(sent).toMatchObject({ method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "Hola" }] }) });
  });

  it("traduce los rechazos de la ruta y los cortes de red", async () => {
    const respond = (status: number, body?: unknown) => (async () => new Response(body === undefined ? null : JSON.stringify(body), { status })) as unknown as typeof fetch;
    const ask = (fetcher: typeof fetch, signal = new AbortController().signal) => collect(askAssistant([{ role: "user", content: "x" }], signal, fetcher));
    const cases: Array<[number, unknown, string]> = [
      [401, { reason: "unauthorized" }, "unauthorized"], [403, { reason: "forbidden" }, "forbidden"], [422, { reason: "conversation_limit" }, "conversation_limit"],
      [429, { reason: "rate_limited" }, "rate_limited"], [503, { reason: "not_configured" }, "not_configured"], [503, { reason: "usage_unavailable" }, "usage_unavailable"],
      [413, undefined, "too_large"], [400, { reason: "invalid_request" }, "invalid_request"], [500, undefined, "api_error"],
    ];
    for (const [status, body, failure] of cases) expect(await failureOf(() => ask(respond(status, body))), String(status)).toBe(failure);
    const offline = (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    expect(await failureOf(() => ask(offline))).toBe("network");
    const aborted = new AbortController();
    aborted.abort();
    expect(await ask(offline, aborted.signal)).toEqual([]);
    const broken = new ReadableStream<Uint8Array>({ pull(controller) { controller.error(new Error("corte")); } });
    const cut = (async () => new Response(broken, { status: 200 })) as unknown as typeof fetch;
    expect(await failureOf(() => ask(cut))).toBe("network");
    const stopped = new AbortController();
    const cutAfterAbort = (async () => { stopped.abort(); return new Response(new ReadableStream<Uint8Array>({ pull(controller) { controller.error(new Error("abortado")); } }), { status: 200 }); }) as unknown as typeof fetch;
    expect(await ask(cutAfterAbort, stopped.signal)).toEqual([]);
  });
});

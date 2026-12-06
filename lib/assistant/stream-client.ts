/**
 * The browser side of `/api/assistant`: posts the conversation and yields its NDJSON events one by one. A refused
 * request becomes a failure the panel knows how to explain.
 */
import type { AgentEvent } from "@/lib/ai/agent";
import type { TurnFailure } from "./conversation";

export type StreamEvent = AgentEvent | { type: "done" };
export const ASSISTANT_ENDPOINT = "/api/assistant";

const STATUS_FAILURES: Record<number, TurnFailure> = {
  400: "invalid_request", 401: "unauthorized", 403: "forbidden", 413: "too_large", 422: "conversation_limit", 429: "rate_limited", 503: "not_configured",
};

export class AssistantRequestError extends Error {
  constructor(readonly failure: TurnFailure) {
    super(failure);
    this.name = "AssistantRequestError";
  }
}

/** Splits a byte stream into JSON lines; a broken line is skipped, never shown. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const parse = (line: string): StreamEvent | null => {
    try {
      const value = JSON.parse(line) as StreamEvent;
      return value && typeof value === "object" && typeof value.type === "string" ? value : null;
    } catch {
      return null;
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const event = line.trim() ? parse(line) : null;
      if (event) yield event;
    }
    if (done) break;
  }
  const last = buffer.trim() ? parse(buffer) : null;
  if (last) yield last;
}

/** One turn: the route's refusals throw an `AssistantRequestError`; the events of an accepted turn are yielded. */
export async function* askAssistant(messages: Array<{ role: "user" | "assistant"; content: string }>, signal: AbortSignal, fetcher: typeof fetch = fetch): AsyncGenerator<StreamEvent> {
  let response: Response;
  try {
    response = await fetcher(ASSISTANT_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages }), signal });
  } catch {
    if (signal.aborted) return;
    throw new AssistantRequestError("network");
  }
  if (!response.ok || !response.body) {
    let reason: unknown = null;
    try {
      reason = ((await response.json()) as { reason?: unknown }).reason;
    } catch {
      // No body: the status says enough.
    }
    const failure = response.status === 503 && reason === "usage_unavailable" ? "usage_unavailable" : STATUS_FAILURES[response.status] ?? "api_error";
    throw new AssistantRequestError(failure);
  }
  try {
    yield* readEvents(response.body);
  } catch {
    if (signal.aborted) return;
    throw new AssistantRequestError("network");
  }
}

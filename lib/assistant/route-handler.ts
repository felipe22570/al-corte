import "server-only";

import { z } from "zod";
import { runAgentTurn, type AgentClient, type AgentEvent } from "@/lib/ai/agent";
import type { AiConfig, AiUsageStore } from "@/lib/ai/types";
import type { IsoDate } from "@/lib/domain/dates";
import type { AssistantDataSource } from "./account";
import { createToolSession } from "./session";

/** D84: the conversation lives in the browser, up to 30 turns or about 150.000 tokens. */
export const MAX_TURNS = 30;
export const MAX_CONVERSATION_TOKENS = 150_000;
/** Spanish text runs about 4 characters per token; 3 keeps the estimate on the safe side. */
export const CHARS_PER_TOKEN = 3;
export const MAX_BODY_BYTES = 512 * 1024;
/** Calls to the API per minute; a turn makes up to 8. */
export const MAX_CALLS_PER_MINUTE = 24;

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(20_000) }).strict();
export const assistantRequest = z.object({ messages: z.array(turn).min(1).max(MAX_TURNS * 2) }).strict()
  .refine((body) => body.messages.at(-1)!.role === "user", "El último mensaje debe ser del dueño.");

export type AssistantRouteDeps = {
  /** The signed-in owner, with the usage log and the data source under their session (RLS); null without session. */
  session(): Promise<{ userId: string; usage: AiUsageStore; source: AssistantDataSource } | null>;
  /** `null` without `ANTHROPIC_API_KEY`. */
  client: AgentClient | null;
  config: AiConfig;
  today(): IsoDate;
  now?: () => Date;
  runTurn?: typeof runAgentTurn;
};

const json = (status: number, reason: string) => Response.json({ reason }, { status, headers: { "Cache-Control": "no-store" } });

/** The route is not behind the proxy's session check (`/api/*`), so it checks the origin itself: only the app's own pages. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * POST /api/assistant (step 59): checks origin, session, size, conversation limits, configuration and rate, then runs
 * one turn and streams its events as NDJSON. Nothing of the conversation is logged or stored (D84).
 */
export async function handleAssistantRequest(request: Request, deps: AssistantRouteDeps): Promise<Response> {
  if (!sameOrigin(request)) return json(403, "forbidden");
  const session = await deps.session();
  if (!session) return json(401, "unauthorized");
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return json(413, "too_large");
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json(400, "invalid_request");
  }
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json(413, "too_large");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, "invalid_request");
  }
  const parsed = assistantRequest.safeParse(body);
  if (!parsed.success) {
    const tooManyTurns = parsed.error.issues.some((issue) => issue.path[0] === "messages" && issue.code === "too_big" && issue.path.length === 1);
    return json(tooManyTurns ? 422 : 400, tooManyTurns ? "conversation_limit" : "invalid_request");
  }
  const { messages } = parsed.data;
  const characters = messages.reduce((total, message) => total + message.content.length, 0);
  if (messages.filter((message) => message.role === "user").length > MAX_TURNS || characters / CHARS_PER_TOKEN > MAX_CONVERSATION_TOKENS) {
    return json(422, "conversation_limit");
  }
  if (!deps.client) return json(503, "not_configured");
  const now = deps.now ?? (() => new Date());
  try {
    const recent = await session.usage.callsSince!(session.userId, new Date(now().getTime() - 60_000), "assistant");
    if (recent >= MAX_CALLS_PER_MINUTE) return json(429, "rate_limited");
  } catch {
    return json(503, "usage_unavailable");
  }

  const encoder = new TextEncoder();
  const client = deps.client;
  const run = deps.runTurn ?? runAgentTurn;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AgentEvent | { type: "done" }) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        await run(messages, {
          userId: session.userId, client, usage: session.usage, config: deps.config, now,
          tools: createToolSession(session.source, deps.today()),
        }, send);
      } catch {
        // Only the reason leaves; the error may carry account data.
        send({ type: "error", reason: "api_error" });
      }
      send({ type: "done" });
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

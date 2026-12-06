/**
 * The assistant's conversation in the browser (step 63, D84): a pure reducer over the events of `/api/assistant`. It
 * lives in memory only; reloading the page loses it and "Nueva" starts over. No server or browser APIs, so it is tested
 * as is.
 */
import type { AgentEvent } from "@/lib/ai/agent";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatMoney, formatMonth } from "@/lib/format";
import { FOLLOW_UP_HEADING, sanitizeAnswer } from "./answer";
import type { ChartPayload } from "./chart-safety";

/** D84: up to 30 questions; the server also stops at about 150.000 tokens. */
export const MAX_QUESTIONS = 30;

/** Why a turn ended without an answer: the agent's reasons plus those of the route and the network. */
export type TurnFailure =
  | Extract<AgentEvent, { type: "error" }>["reason"]
  | "conversation_limit" | "rate_limited" | "unauthorized" | "forbidden" | "invalid_request" | "too_large" | "network";

export type Turn = {
  id: number;
  question: string;
  status: "running" | "done" | "failed";
  /** The tool in progress ("Consultando extractos", "Calculando"); null while writing. */
  activity: string | null;
  /** Text as it streams; replaced by the sanitized answer at the end. */
  draft: string;
  answer: { text: string; followUps: string[]; unverified: string[] } | null;
  consulted: string[];
  assumptions: string[];
  /** The engine's assumptions, shown inside "Cómo lo calculé". */
  engineAssumptions: string[];
  method: { simulations: Array<{ name: string; facts: unknown[] }>; code: Array<{ input: string; output: string }> };
  charts: ChartPayload[];
  failure: TurnFailure | null;
};

export type Conversation = { turns: Turn[]; nextId: number };

export type ConversationAction =
  | { type: "ask"; question: string }
  | { type: "event"; turnId: number; event: AgentEvent | { type: "done" } }
  | { type: "fail"; turnId: number; failure: TurnFailure }
  | { type: "retry"; turnId: number }
  | { type: "reset" };

export const emptyConversation: Conversation = { turns: [], nextId: 1 };

function newTurn(id: number, question: string): Turn {
  return { id, question, status: "running", activity: null, draft: "", answer: null, consulted: [], assumptions: [], engineAssumptions: [], method: { simulations: [], code: [] }, charts: [], failure: null };
}

function update(state: Conversation, turnId: number, change: (turn: Turn) => Turn): Conversation {
  return { ...state, turns: state.turns.map((turn) => (turn.id === turnId ? change(turn) : turn)) };
}

function applyEvent(turn: Turn, event: AgentEvent | { type: "done" }): Turn {
  if (turn.status !== "running") return turn;
  switch (event.type) {
    // A new step: what was written before it was a preamble ("Reviso tus tarjetas"), not the answer.
    case "status": return { ...turn, activity: event.label, draft: "" };
    case "text": return { ...turn, activity: null, draft: turn.draft + event.delta };
    case "consulted": return { ...turn, consulted: event.items };
    case "assumptions": return { ...turn, assumptions: event.items, engineAssumptions: event.engine ?? [] };
    case "method": return { ...turn, method: { simulations: event.simulations, code: event.code } };
    case "chart": return { ...turn, charts: [...turn.charts, event.chart] };
    case "answer": return { ...turn, status: "done", activity: null, draft: "", answer: { text: event.text, followUps: event.followUps.slice(0, 2), unverified: event.unverified } };
    case "error": return { ...turn, status: "failed", activity: null, draft: "", failure: event.reason };
    // The stream ended without an answer or an error: something cut it.
    case "done": return { ...turn, status: "failed", activity: null, draft: "", failure: "network" };
  }
}

export function conversationReducer(state: Conversation, action: ConversationAction): Conversation {
  switch (action.type) {
    case "ask": return { turns: [...state.turns, newTurn(state.nextId, action.question)], nextId: state.nextId + 1 };
    case "event": return update(state, action.turnId, (turn) => applyEvent(turn, action.event));
    case "fail": return update(state, action.turnId, (turn) => (turn.status === "running" ? { ...turn, status: "failed", activity: null, draft: "", failure: action.failure } : turn));
    // The same question again, as a new turn at the end.
    case "retry": {
      const turn = state.turns.find((item) => item.id === action.turnId);
      if (!turn) return state;
      return { turns: [...state.turns.filter((item) => item.id !== action.turnId), newTurn(state.nextId, turn.question)], nextId: state.nextId + 1 };
    }
    case "reset": return emptyConversation;
  }
}

/** What goes to the route: every answered turn and the new question. Failed turns are left out. */
export function requestMessages(state: Conversation, turnId: number): Array<{ role: "user" | "assistant"; content: string }> {
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const turn of state.turns) {
    if (turn.id === turnId) {
      messages.push({ role: "user", content: turn.question });
      break;
    }
    if (turn.status === "done" && turn.answer?.text) messages.push({ role: "user", content: turn.question }, { role: "assistant", content: turn.answer.text });
  }
  return messages;
}

export function isRunning(state: Conversation): boolean {
  return state.turns.some((turn) => turn.status === "running");
}

/** Why no new question can be asked: the monthly cap or the conversation's limit (D69, D84). */
export function blockedBy(state: Conversation): "budget_exceeded" | "conversation_limit" | null {
  const last = state.turns.at(-1);
  if (last?.failure === "budget_exceeded") return "budget_exceeded";
  if (last?.failure === "conversation_limit" || last?.failure === "too_long") return "conversation_limit";
  if (state.turns.filter((turn) => turn.status === "done").length >= MAX_QUESTIONS) return "conversation_limit";
  return null;
}

/** Text shown while an answer streams: sanitized like the final one (D82) and without the follow-up block. */
export function draftText(draft: string): string {
  const index = draft.toLocaleLowerCase("es-CO").indexOf(FOLLOW_UP_HEADING.toLocaleLowerCase("es-CO"));
  return sanitizeAnswer(index < 0 ? draft : draft.slice(0, index));
}

/** First day of next month in Bogotá, as "1 de enero". */
export function nextMonthStart(today: IsoDate): string {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  return `1 de ${formatMonth(next, "name")}`;
}

export type FailureNotice = { title: string; detail: string; tone: "danger" | "neutral"; action: "retry" | "reset" | "login" | null };

/** Short, calm texts for each failure (DESIGN.md: no alarm, say what follows). */
export function failureNotice(failure: TurnFailure, today: IsoDate): FailureNotice {
  switch (failure) {
    case "budget_exceeded": return { title: "Llegaste al tope de este mes", detail: `El asistente vuelve el ${nextMonthStart(today)}. Tus pantallas siguen al día.`, tone: "neutral", action: null };
    case "conversation_limit":
    case "too_long": return { title: "Esta conversación llegó a su límite", detail: "Empieza una nueva para seguir. Esta no se guarda.", tone: "neutral", action: "reset" };
    case "turn_limit": return { title: "No pude terminar la respuesta", detail: "Necesitó demasiados pasos. Prueba con una pregunta más concreta.", tone: "neutral", action: "retry" };
    case "refusal": return { title: "No puedo responder eso", detail: "Pregunta sobre tus tarjetas, extractos, cuotas o pagos.", tone: "neutral", action: null };
    case "rate_limited": return { title: "Demasiadas preguntas seguidas", detail: "Espera un minuto y vuelve a intentar.", tone: "neutral", action: "retry" };
    case "unauthorized": return { title: "Tu sesión terminó", detail: "Vuelve a iniciar sesión para seguir.", tone: "neutral", action: "login" };
    case "not_configured":
    case "unknown_model": return { title: "El asistente no está configurado", detail: "Falta su configuración en el servidor.", tone: "neutral", action: null };
    default: return { title: "No pude responder", detail: "Algo falló al consultar. Tus datos no cambiaron.", tone: "danger", action: "retry" };
  }
}

const PAYMENT_KINDS: Record<string, string> = { minimum: "Pago del mínimo", total: "Pago total" };

/** "Cómo lo calculé": each simulated fact in words, with its amounts and dates as the screens write them. */
export function describeFact(raw: unknown, today: IsoDate): string {
  const fact = (raw ?? {}) as Record<string, unknown>;
  const currency = fact.currency === "USD" ? "USD" : "COP";
  const amount = typeof fact.amount === "string" && /^\d+(\.\d+)?$/.test(fact.amount) ? formatMoney(fact.amount, currency) : null;
  const date = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDateShort(value, today) : "");
  const installments = typeof fact.installments === "number" ? ` a ${fact.installments} ${fact.installments === 1 ? "cuota" : "cuotas"}` : "";
  switch (fact.type) {
    case "purchase": return `Compra de ${amount ?? "un valor"}${installments} el ${date(fact.date)}`;
    case "cash_advance": return `Avance de ${amount ?? "un valor"}${installments} el ${date(fact.date)}`;
    case "payment": return `${PAYMENT_KINDS[String(fact.kind)] ?? `Pago de ${amount ?? "un valor"}`} el ${date(fact.date)}`;
    case "prepayment": return `Abono de ${amount ?? "un valor"} el ${date(fact.date)}`;
    case "subscription_new": return `Suscripción nueva de ${amount ?? "un valor"} desde el ${date(fact.startDate)}`;
    case "subscription_stop": return `${fact.mode === "cancel" ? "Cancelación" : "Pausa"} de una suscripción desde el ${date(fact.from)}`;
    case "installment_change": return `Cambio a ${String(fact.remaining)} cuotas restantes el ${date(fact.date)}`;
    default: return "Hecho simulado";
  }
}

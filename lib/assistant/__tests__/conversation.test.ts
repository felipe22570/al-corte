import { describe, expect, it } from "vitest";
import {
  blockedBy, conversationReducer, describeFact, draftText, emptyConversation, failureNotice, isRunning, MAX_QUESTIONS, nextMonthStart, requestMessages,
  type Conversation, type ConversationAction, type TurnFailure,
} from "../conversation";

const play = (actions: ConversationAction[], start: Conversation = emptyConversation) => actions.reduce(conversationReducer, start);
const answered = (question: string, text: string, turnId: number): ConversationAction[] => [
  { type: "ask", question }, { type: "event", turnId, event: { type: "answer", text, followUps: ["¿Y en enero?", "¿Y la Visa?", "Otra"], unverified: [] } },
];

describe("conversación del asistente (D84)", () => {
  it("arma el turno con lo que llega: estado, texto, gráficas, consultado, supuestos y respuesta", () => {
    const chart = { id: "c1", title: "T", spec: {}, data: {}, table: { columns: [], rows: [] }, currency: "COP" as const, estimated: false };
    let state = play([{ type: "ask", question: "¿Cuánto pago?" }]);
    expect(isRunning(state)).toBe(true);
    state = play([
      { type: "event", turnId: 1, event: { type: "text", delta: "Reviso tus tarjetas." } },
      // A tool starts: the preamble goes away.
      { type: "event", turnId: 1, event: { type: "status", label: "Consultando tarjetas y cupo" } },
      { type: "event", turnId: 1, event: { type: "text", delta: "Pagas " } },
      { type: "event", turnId: 1, event: { type: "text", delta: "$100." } },
    ], state);
    expect(state.turns[0]).toMatchObject({ activity: null, draft: "Pagas $100." });
    state = play([
      { type: "event", turnId: 1, event: { type: "chart", chart } },
      { type: "event", turnId: 1, event: { type: "consulted", items: ["Tarjetas y cupo"] } },
      { type: "event", turnId: 1, event: { type: "assumptions", items: ["Hoy"], engine: ["Mínimo a tiempo"] } },
      { type: "event", turnId: 1, event: { type: "method", simulations: [], code: [{ input: "1", output: "1" }] } },
      { type: "event", turnId: 1, event: { type: "answer", text: "Pagas **$100**.", followUps: ["a", "b", "c"], unverified: ["$100"] } },
      { type: "event", turnId: 1, event: { type: "done" } },
      { type: "event", turnId: 9, event: { type: "done" } },
    ], state);
    expect(state.turns[0]).toMatchObject({
      status: "done", draft: "", charts: [chart], consulted: ["Tarjetas y cupo"], assumptions: ["Hoy"], engineAssumptions: ["Mínimo a tiempo"],
      method: { code: [{ input: "1", output: "1" }] }, answer: { text: "Pagas **$100**.", followUps: ["a", "b"], unverified: ["$100"] }, failure: null,
    });
    expect(isRunning(state)).toBe(false);
    // An old route without the engine's list still works.
    const legacy = play([{ type: "ask", question: "x" }, { type: "event", turnId: 1, event: { type: "assumptions", items: ["a"] } as never }]);
    expect(legacy.turns[0]!.engineAssumptions).toEqual([]);
  });

  it("falla con el motivo del agente, de la ruta o de un corte, y reintenta la misma pregunta al final", () => {
    let state = play([{ type: "ask", question: "A" }, { type: "event", turnId: 1, event: { type: "error", reason: "turn_limit" } }]);
    expect(state.turns[0]).toMatchObject({ status: "failed", failure: "turn_limit" });
    state = play([{ type: "ask", question: "B" }, { type: "event", turnId: 2, event: { type: "done" } }], state);
    expect(state.turns[1]!.failure).toBe("network");
    state = play([{ type: "ask", question: "C" }, { type: "fail", turnId: 3, failure: "rate_limited" }, { type: "fail", turnId: 3, failure: "network" }], state);
    expect(state.turns[2]!.failure).toBe("rate_limited");
    state = play([{ type: "retry", turnId: 1 }, { type: "retry", turnId: 99 }], state);
    expect(state.turns.map((turn) => [turn.id, turn.question, turn.status])).toEqual([[2, "B", "failed"], [3, "C", "failed"], [4, "A", "running"]]);
    expect(play([{ type: "reset" }], state)).toEqual(emptyConversation);
  });

  it("manda las preguntas respondidas y la nueva, sin los turnos fallidos", () => {
    const state = play([
      ...answered("¿Cuánto pago?", "Pagas $100.", 1),
      { type: "ask", question: "Falla" }, { type: "fail", turnId: 2, failure: "api_error" },
      { type: "ask", question: "¿Y en enero?" },
    ]);
    expect(requestMessages(state, 3)).toEqual([
      { role: "user", content: "¿Cuánto pago?" }, { role: "assistant", content: "Pagas $100." }, { role: "user", content: "¿Y en enero?" },
    ]);
  });

  it("bloquea la caja con el tope del mes o el límite de la conversación", () => {
    expect(blockedBy(emptyConversation)).toBeNull();
    expect(blockedBy(play([{ type: "ask", question: "A" }, { type: "fail", turnId: 1, failure: "budget_exceeded" }]))).toBe("budget_exceeded");
    expect(blockedBy(play([{ type: "ask", question: "A" }, { type: "fail", turnId: 1, failure: "conversation_limit" }]))).toBe("conversation_limit");
    expect(blockedBy(play([{ type: "ask", question: "A" }, { type: "event", turnId: 1, event: { type: "error", reason: "too_long" } }]))).toBe("conversation_limit");
    const full = play(Array.from({ length: MAX_QUESTIONS }, (_, index) => answered(`P${index}`, "R", index + 1)).flat());
    expect(blockedBy(full)).toBe("conversation_limit");
  });

  it("muestra el texto en curso sin enlaces ni el bloque de preguntas sugeridas", () => {
    expect(draftText("Pagas **$100** [aquí](https://x.test).\n\nPreguntas sugeridas:\n- ¿Y enero?")).toBe("Pagas **$100** aquí.");
    expect(draftText("Hola")).toBe("Hola");
  });

  it("explica cada falla con un texto corto y lo que sigue", () => {
    expect(nextMonthStart("2026-12-05")).toBe("1 de enero");
    expect(nextMonthStart("2027-01-20")).toBe("1 de febrero");
    const cases: Array<[TurnFailure, string, string | null]> = [
      ["budget_exceeded", "Llegaste al tope de este mes", null], ["conversation_limit", "Esta conversación llegó a su límite", "reset"],
      ["too_long", "Esta conversación llegó a su límite", "reset"], ["turn_limit", "No pude terminar la respuesta", "retry"],
      ["refusal", "No puedo responder eso", null], ["rate_limited", "Demasiadas preguntas seguidas", "retry"], ["unauthorized", "Tu sesión terminó", "login"],
      ["not_configured", "El asistente no está configurado", null], ["unknown_model", "El asistente no está configurado", null],
      ["api_error", "No pude responder", "retry"], ["network", "No pude responder", "retry"], ["timeout", "No pude responder", "retry"],
    ];
    for (const [failure, title, action] of cases) expect(failureNotice(failure, "2026-12-05"), failure).toMatchObject({ title, action });
    expect(failureNotice("budget_exceeded", "2026-12-05").detail).toBe("El asistente vuelve el 1 de enero. Tus pantallas siguen al día.");
    expect(failureNotice("api_error", "2026-12-05").tone).toBe("danger");
  });

  it("describe los hechos simulados con montos y fechas como las pantallas", () => {
    const today = "2026-12-05";
    expect(describeFact({ type: "purchase", amount: "2400000", installments: 12, date: "2027-02-10" }, today)).toBe("Compra de $2.400.000 a 12 cuotas el 10 feb 2027");
    expect(describeFact({ type: "purchase", amount: "36", currency: "USD", installments: 1, date: "2026-12-20" }, today)).toBe("Compra de US$ 36,00 a 1 cuota el 20 dic");
    expect(describeFact({ type: "cash_advance", amount: "500000", date: "2026-12-20" }, today)).toBe("Avance de $500.000 el 20 dic");
    expect(describeFact({ type: "payment", kind: "total", date: "2027-01-01" }, today)).toBe("Pago total el 1 ene 2027");
    expect(describeFact({ type: "payment", kind: "minimum", date: "2027-01-01" }, today)).toBe("Pago del mínimo el 1 ene 2027");
    expect(describeFact({ type: "payment", kind: "other", amount: "300000", date: "2027-01-01" }, today)).toBe("Pago de $300.000 el 1 ene 2027");
    expect(describeFact({ type: "prepayment", amount: "1000000", date: "2027-01-01" }, today)).toBe("Abono de $1.000.000 el 1 ene 2027");
    expect(describeFact({ type: "subscription_new", amount: "45900", startDate: "2027-01-01" }, today)).toBe("Suscripción nueva de $45.900 desde el 1 ene 2027");
    expect(describeFact({ type: "subscription_stop", mode: "pause", from: "2027-03-01" }, today)).toBe("Pausa de una suscripción desde el 1 mar 2027");
    expect(describeFact({ type: "subscription_stop", mode: "cancel", from: "2027-03-01" }, today)).toBe("Cancelación de una suscripción desde el 1 mar 2027");
    expect(describeFact({ type: "installment_change", remaining: 6, date: "2027-01-01" }, today)).toBe("Cambio a 6 cuotas restantes el 1 ene 2027");
    expect(describeFact({ type: "purchase", amount: "x", date: "nunca" }, today)).toBe("Compra de un valor el ");
    expect(describeFact(null, today)).toBe("Hecho simulado");
  });
});

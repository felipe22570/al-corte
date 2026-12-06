import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { conversationReducer, emptyConversation, type Conversation, type ConversationAction } from "@/lib/assistant/conversation";
import { AnswerText } from "../assistant/answer-text";
import { AssistantPanel, suggestions } from "../assistant/assistant-panel";

const today = "2026-12-05";
const idle = { onAsk() {}, onRetry() {}, onReset() {}, onClose() {} };
const play = (actions: ConversationAction[]) => actions.reduce(conversationReducer, emptyConversation);
const panel = (conversation: Conversation) => renderToStaticMarkup(<AssistantPanel conversation={conversation} today={today} handlers={idle} />);

describe("texto de la respuesta (D82)", () => {
  it("solo escribe negrita y listas, con las cifras en tabulares y las etiquetas Estimado y Sin verificar", () => {
    const html = renderToStaticMarkup(<AnswerText text={"Pagas **$1.640.500 y US$ 9,00**. Estimado\n\n- Visa: $100\n1. Uno"} unverified={["$100"]} />);
    expect(html).toContain('<span class="font-semibold tabular-nums font-display">$1.640.500</span>');
    expect(html).toContain("<ul");
    expect(html).toContain("<ol");
    expect(html).toContain(">Estimado</span>");
    expect(html).toContain("border-dashed");
    expect(html).toContain("Sin verificar");
    expect(html).toContain('aria-label="Qué significa Sin verificar"');
  });

  it("nunca produce enlaces, imágenes ni HTML del modelo", () => {
    const html = renderToStaticMarkup(<AnswerText text={'Mira [esto](https://x.test) <img src=x onerror="alert(1)"> <script>alert(1)</script> &lt;b&gt;'} />);
    expect(html).not.toMatch(/<a |<img|<script|onerror|https:/);
    expect(html).toContain("&amp;lt;b&amp;gt;");
  });
});

describe("panel del asistente", () => {
  it("abre con las sugerencias del mes actual y la caja lista", () => {
    const html = panel(emptyConversation);
    expect(suggestions(today)[0]).toBe("¿Cuánto pago en diciembre?");
    expect(html).toContain("Pregunta sobre tus tarjetas");
    expect(html).toContain("¿Cuánto pago en diciembre?");
    expect(html).toContain('aria-label="Enviar"');
    expect(html).toContain('aria-label="Cerrar asistente"');
    expect(html).toContain('placeholder="Pregunta algo"');
  });

  it("muestra la herramienta en curso y luego la respuesta con lo consultado, lo supuesto y las preguntas sugeridas", () => {
    const running = play([{ type: "ask", question: "¿Cuánto pago?" }, { type: "event", turnId: 1, event: { type: "status", label: "Consultando extractos" } }]);
    expect(panel(running)).toContain("Consultando extractos");
    expect(panel(play([{ type: "ask", question: "¿Cuánto pago?" }]))).toContain("Pensando");
    const done = play([
      { type: "ask", question: "¿Cuánto pago?" },
      { type: "event", turnId: 1, event: { type: "consulted", items: ["Extractos"] } },
      { type: "event", turnId: 1, event: { type: "assumptions", items: ["El 10 de febrero"], engine: ["Mínimo a tiempo"] } },
      { type: "event", turnId: 1, event: { type: "method", simulations: [{ name: "Compra", facts: [{ type: "purchase", amount: "100", date: "2027-02-10" }] }], code: [{ input: "print(1)", output: "1" }] } },
      { type: "event", turnId: 1, event: { type: "answer", text: "Pagas **$100**.", followUps: ["¿Y en enero?"], unverified: [] } },
    ]);
    const html = panel(done);
    for (const text of ["Consulté", "Extractos", "Supuse", "El 10 de febrero", "Cómo lo calculé", "¿Y en enero?"]) expect(html).toContain(text);
    // "Cómo lo calculé" opens on demand.
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("print(1)");
  });

  it("explica las fallas y bloquea la caja con el tope o el límite de la conversación", () => {
    const failed = panel(play([{ type: "ask", question: "A" }, { type: "fail", turnId: 1, failure: "api_error" }]));
    expect(failed).toContain("No pude responder");
    expect(failed).toContain("Reintentar");
    const budget = panel(play([{ type: "ask", question: "A" }, { type: "fail", turnId: 1, failure: "budget_exceeded" }]));
    expect(budget).toContain("Llegaste al tope de este mes");
    expect(budget).toContain('placeholder="Disponible el 1 de enero"');
    expect(budget).toMatch(/<input[^>]*disabled=""/);
    const limit = panel(play([{ type: "ask", question: "A" }, { type: "fail", turnId: 1, failure: "conversation_limit" }]));
    expect(limit).toContain("Nueva conversación");
    expect(limit).toContain('placeholder="Empieza una nueva conversación"');
    const session = panel(play([{ type: "ask", question: "A" }, { type: "fail", turnId: 1, failure: "unauthorized" }]));
    expect(session).toContain('href="/login"');
  });
});

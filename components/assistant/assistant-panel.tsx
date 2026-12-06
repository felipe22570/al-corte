"use client";

import { ArrowUp, X } from "lucide-react";
import { useEffect, useRef, type FormEvent, type ReactNode, type RefObject } from "react";
import { blockedBy, isRunning, nextMonthStart, type Conversation } from "@/lib/assistant/conversation";
import type { IsoDate } from "@/lib/domain/dates";
import { formatMonth } from "@/lib/format";
import { buttonClasses } from "../button";
import { AssistantTurn } from "./assistant-turn";

export type PanelHandlers = { onAsk(question: string): void; onRetry(turnId: number): void; onReset(): void; onClose(): void };

/** First questions, as in `panel-inicio.html`; the month is the current one. */
export function suggestions(today: IsoDate): string[] {
  return [
    `¿Cuánto pago en ${formatMonth(today.slice(0, 7), "name")}?`,
    "¿Qué compras a cuotas tengo en curso?",
    "Simula una compra de $2.400.000 a 12 cuotas",
    "Muéstrame mi gasto por categoría del último mes",
  ];
}

function Empty({ today, onAsk }: { today: IsoDate; onAsk(question: string): void }) {
  return <div className="mt-auto flex flex-col gap-2.5">
    <h2 className="m-0 font-display text-amount-sm">Pregunta sobre tus tarjetas</h2>
    <p className="m-0 text-support text-text-2">Consulto tus datos y simulo escenarios. No cambio nada.</p>
    {suggestions(today).map((question) => <button key={question} type="button" onClick={() => onAsk(question)}
      className="min-h-11 cursor-pointer rounded-block border border-strong-border bg-transparent px-3.5 py-2.5 text-left text-body text-text">{question}</button>)}
  </div>;
}

/**
 * The assistant's content, the same in the floating panel and in the full screen of a phone: header with "Nueva" and
 * close, the turns, and the text field with "Enviar" as an icon button (D81).
 */
export function AssistantPanel({ conversation, today, handlers, inputRef, header }: {
  conversation: Conversation; today: IsoDate; handlers: PanelHandlers; inputRef?: RefObject<HTMLInputElement | null>;
  /** The phone's dialog brings its own title element. */
  header?: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const running = isRunning(conversation);
  const blocked = blockedBy(conversation);
  const last = conversation.turns.at(-1);
  // Follow what is being written, as a chat does.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last?.draft, last?.status, last?.activity, conversation.turns.length]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem("pregunta") as HTMLInputElement;
    const question = field.value.trim();
    if (!question || running || blocked) return;
    field.value = "";
    handlers.onAsk(question);
  };
  const placeholder = blocked === "budget_exceeded" ? `Disponible el ${nextMonthStart(today)}` : blocked === "conversation_limit" ? "Empieza una nueva conversación" : "Pregunta algo";

  return <div className="flex h-full min-h-0 flex-col">
    <div className="flex items-center justify-between gap-3 border-b border-field-border px-4 py-3.5">
      {header ?? <h2 className="m-0 font-display text-heading">Asistente</h2>}
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={handlers.onReset} className={buttonClasses("secondary", "h-8 max-md:h-10")}>Nueva</button>
        <button type="button" aria-label="Cerrar asistente" onClick={handlers.onClose} className="flex size-9 cursor-pointer items-center justify-center rounded-control bg-transparent text-text-2 max-md:size-11">
          <X aria-hidden="true" className="size-5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
    <div ref={list} className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4">
      {conversation.turns.length === 0
        ? <Empty today={today} onAsk={handlers.onAsk} />
        : <div className="mt-auto flex flex-col gap-5">
          {conversation.turns.map((turn, index) => <AssistantTurn key={turn.id} turn={turn} today={today} last={index === conversation.turns.length - 1}
            onAsk={handlers.onAsk} onRetry={() => handlers.onRetry(turn.id)} onReset={handlers.onReset} />)}
        </div>}
    </div>
    <form onSubmit={submit} className="flex items-center gap-2 border-t border-field-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <label htmlFor="asistente-pregunta" className="sr-only">Pregunta al asistente</label>
      <input ref={inputRef} id="asistente-pregunta" name="pregunta" autoComplete="off" maxLength={2000} disabled={!!blocked} placeholder={placeholder}
        className="h-11 min-w-0 flex-1 rounded-block border border-field-border bg-ground px-3 text-input text-text placeholder:text-text-3 disabled:opacity-50 max-md:h-12" />
      <button type="submit" aria-label="Enviar" disabled={running || !!blocked}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-block border border-strong-border bg-transparent text-primary disabled:cursor-not-allowed disabled:opacity-50 max-md:size-12">
        <ArrowUp aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </button>
    </form>
  </div>;
}

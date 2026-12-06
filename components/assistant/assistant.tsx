"use client";

import { Dialog } from "@base-ui/react/dialog";
import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { plainAnswer } from "@/lib/assistant/answer-format";
import { conversationReducer, emptyConversation, failureNotice, requestMessages, type Conversation } from "@/lib/assistant/conversation";
import { askAssistant, AssistantRequestError } from "@/lib/assistant/stream-client";
import { todayInBogota } from "@/lib/domain/dates";
import { useOverlayContainer } from "../overlay-root";
import { AssistantPanel, type PanelHandlers } from "./assistant-panel";

const DESKTOP = "(min-width: 48rem)";
const subscribe = (callback: () => void) => {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};
/** Floating panel from `md` up; full screen below (D81). The server renders neither until it is opened. */
function useDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(DESKTOP).matches, () => true);
}

/** What a screen reader hears: the step in progress and the whole answer, never each streamed piece. */
function announcement(conversation: Conversation, today: string): string {
  const turn = conversation.turns.at(-1);
  if (!turn) return "";
  if (turn.status === "running") return turn.activity ?? "";
  if (turn.status === "failed") {
    const notice = failureNotice(turn.failure!, today);
    return `${notice.title}. ${notice.detail}`;
  }
  return turn.answer ? plainAnswer(turn.answer.text) : "";
}

/**
 * The assistant (H14, D81), mounted once in the app's layout so the conversation follows the navigation; reloading
 * loses it (D84). A floating button opens a non-modal 420 px panel on a desktop and a full-screen dialog on a phone.
 */
export function Assistant() {
  const [open, setOpen] = useState(false);
  const [conversation, dispatch] = useReducer(conversationReducer, emptyConversation);
  const state = useRef(conversation);
  useEffect(() => {
    state.current = conversation;
  }, [conversation]);
  const request = useRef<AbortController | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const desktop = useDesktop();
  const container = useOverlayContainer();
  const today = todayInBogota();

  const run = useCallback(async (turnId: number, snapshot: Conversation) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      for await (const event of askAssistant(requestMessages(snapshot, turnId), controller.signal)) {
        if (controller.signal.aborted) return;
        dispatch({ type: "event", turnId, event });
      }
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: "fail", turnId, failure: error instanceof AssistantRequestError ? error.failure : "network" });
    }
  }, []);

  const handlers: PanelHandlers = {
    onAsk(question) {
      const next = conversationReducer(state.current, { type: "ask", question });
      dispatch({ type: "ask", question });
      void run(next.turns.at(-1)!.id, next);
    },
    onRetry(turnId) {
      const next = conversationReducer(state.current, { type: "retry", turnId });
      dispatch({ type: "retry", turnId });
      void run(next.turns.at(-1)!.id, next);
    },
    onReset() {
      request.current?.abort();
      dispatch({ type: "reset" });
      input.current?.focus();
    },
    onClose() {
      setOpen(false);
      button.current?.focus();
    },
  };

  // Focus goes to the text field when the panel opens (the phone's dialog does it through `initialFocus`).
  useEffect(() => {
    if (open && desktop) input.current?.focus();
  }, [open, desktop]);
  useEffect(() => () => request.current?.abort(), []);

  const panel = <AssistantPanel conversation={conversation} today={today} handlers={handlers} inputRef={input}
    header={desktop ? undefined : <Dialog.Title className="m-0 font-display text-dialog-title">Asistente</Dialog.Title>} />;

  return <>
    <button ref={button} type="button" data-assistant-button="" aria-label="Asistente" aria-expanded={open} onClick={() => (open ? handlers.onClose() : setOpen(true))}
      className="fixed right-4 bottom-24 z-30 flex size-13 cursor-pointer items-center justify-center rounded-panel border border-strong-border bg-surface-raised text-primary md:right-6 md:bottom-6 md:size-14 md:rounded-hero">
      <MessageCircle aria-hidden="true" className="size-6" strokeWidth={1.75} />
    </button>
    {open && desktop && <section aria-label="Asistente" onKeyDown={(event) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.stopPropagation();
        handlers.onClose();
      }
    }} className="fixed right-6 bottom-24 z-40 flex h-[min(41.25rem,calc(100dvh-8rem))] w-dialog flex-col overflow-hidden rounded-hero border border-strong-border bg-surface-raised text-text">
      {panel}
    </section>}
    {!desktop && <Dialog.Root open={open} onOpenChange={(next) => (next ? setOpen(true) : handlers.onClose())}>
      <Dialog.Portal container={container}>
        <Dialog.Popup initialFocus={input} finalFocus={button} className="fixed inset-0 z-50 flex flex-col bg-ground text-text outline-none">
          {panel}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>}
    <div aria-live="polite" className="sr-only">{open ? announcement(conversation, today) : ""}</div>
  </>;
}

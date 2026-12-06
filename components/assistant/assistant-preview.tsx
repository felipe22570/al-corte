"use client";

import { MessageCircle } from "lucide-react";
import type { Conversation } from "@/lib/assistant/conversation";
import type { IsoDate } from "@/lib/domain/dates";
import { AssistantPanel } from "./assistant-panel";

const idle = { onAsk() {}, onRetry() {}, onReset() {}, onClose() {} };

/** The button and the panel as the gallery (`/diseno`) shows them, with a fixed conversation and no actions. */
export function AssistantPreview({ conversation, today }: { conversation: Conversation; today: IsoDate }) {
  return <div className="flex flex-col items-end gap-3">
    <div className="flex h-150 w-full max-w-dialog flex-col overflow-hidden rounded-hero border border-strong-border bg-surface-raised text-text">
      <AssistantPanel conversation={conversation} today={today} handlers={idle} />
    </div>
    <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-hero border border-strong-border bg-surface-raised text-primary">
      <MessageCircle className="size-6" strokeWidth={1.75} />
    </span>
  </div>;
}

"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { describeFact, draftText, failureNotice, type Turn } from "@/lib/assistant/conversation";
import type { IsoDate } from "@/lib/domain/dates";
import { appRoutes } from "@/lib/routes";
import { Button } from "../button";
import { cx } from "../cx";
import { AnswerText } from "./answer-text";
import { AssistantChart } from "./assistant-chart";

const label = "text-label uppercase text-text-3";

/** "Cómo lo calculé" (D78): the simulated facts, what was assumed and the code that ran, as the server received them. */
function Method({ turn, today }: { turn: Turn; today: IsoDate }) {
  const [open, setOpen] = useState(false);
  const { simulations, code } = turn.method;
  if (!simulations.length && !code.length) return null;
  const id = `metodo-${turn.id}`;
  return <div className="flex flex-col gap-2">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}
      className="inline-flex cursor-pointer items-center gap-1 self-start bg-transparent p-0 text-support text-primary underline underline-offset-2 hover:text-primary-hover pointer-coarse:min-h-11">
      Cómo lo calculé<ChevronDown aria-hidden="true" className={cx("size-4 motion-safe:transition-transform", open && "rotate-180")} strokeWidth={1.75} />
    </button>
    {open && <div id={id} className="flex flex-col gap-3 rounded-block bg-surface p-3.5 text-support">
      {simulations.map((simulation, index) => <div key={index} className="flex flex-col gap-1">
        <span className={label}>Simulación · {simulation.name}</span>
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4.5">{simulation.facts.map((fact, key) => <li key={key}>{describeFact(fact, today)}</li>)}</ul>
      </div>)}
      {turn.engineAssumptions.length > 0 && <div className="flex flex-col gap-1">
        <span className={label}>Supuestos del cálculo</span>
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4.5 text-text-2">{turn.engineAssumptions.map((item, key) => <li key={key}>{item}</li>)}</ul>
      </div>}
      {code.map((run, index) => <div key={index} className="flex flex-col gap-1.5">
        <span className={label}>Cálculo</span>
        <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-item bg-ground px-3 py-2.5 font-sans text-tag text-text-2">{run.input}</pre>
        {run.output && <>
          <span className="text-text-3">Salida</span>
          <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-item bg-ground px-3 py-2.5 font-sans text-tag text-text">{run.output}</pre>
        </>}
      </div>)}
    </div>}
  </div>;
}

function Notice({ turn, today, onRetry, onReset }: { turn: Turn; today: IsoDate; onRetry(): void; onReset(): void }) {
  const notice = failureNotice(turn.failure!, today);
  return <div role="note" className={cx("flex flex-col gap-2.5 rounded-block px-4 py-3.5", notice.tone === "danger" ? "bg-danger-soft" : "bg-surface")}>
    <div>
      <span className={cx("font-semibold", notice.tone === "danger" ? "text-danger" : "text-text")}>{notice.title}</span>
      <span className={cx("mt-0.5 block text-support", notice.tone === "danger" ? "text-text-2" : "text-text-3")}>{notice.detail}</span>
    </div>
    {notice.action === "retry" && <Button className="self-start" onClick={onRetry}>Reintentar</Button>}
    {notice.action === "reset" && <Button className="self-start" onClick={onReset}>Nueva conversación</Button>}
    {notice.action === "login" && <Link href={appRoutes.login} className="self-start text-support">Iniciar sesión</Link>}
  </div>;
}

/**
 * One question and its answer: the tool in progress while it runs, then the text with its tags, the charts (D80),
 * "Consulté" and "Supuse" (D78), "Cómo lo calculé" on demand and up to two follow-ups; or a notice when it fails.
 */
export function AssistantTurn({ turn, today, last, onAsk, onRetry, onReset }: {
  turn: Turn; today: IsoDate; last: boolean; onAsk(question: string): void; onRetry(): void; onReset(): void;
}) {
  const draft = turn.status === "running" ? draftText(turn.draft) : "";
  return <div className="flex flex-col gap-3.5">
    <div className="max-w-[86%] self-end rounded-block rounded-br-bar bg-track px-3.5 py-2.5 whitespace-pre-wrap break-words">{turn.question}</div>
    {draft && <AnswerText text={draft} />}
    {turn.status === "running" && turn.activity && <div className="flex items-center gap-2 text-support text-text-2">
      <span aria-hidden="true" className="size-2 rounded-full bg-primary motion-safe:animate-pulse" />{turn.activity}
    </div>}
    {turn.status === "running" && !turn.activity && !draft && <div className="flex items-center gap-2 text-support text-text-2">
      <span aria-hidden="true" className="size-2 rounded-full bg-primary motion-safe:animate-pulse" />Pensando
    </div>}
    {turn.answer && <AnswerText text={turn.answer.text} unverified={turn.answer.unverified} />}
    {turn.status !== "running" && turn.charts.map((chart) => <AssistantChart key={chart.id} chart={chart} />)}
    {turn.status === "done" && turn.consulted.length > 0 && <div className="flex flex-wrap items-center gap-1.5 text-tag text-text-3">
      <span>Consulté</span>
      {turn.consulted.map((item) => <span key={item} className="rounded-tag bg-surface px-2 py-0.5 text-text-2">{item}</span>)}
    </div>}
    {turn.status === "done" && turn.assumptions.length > 0 && <div className="flex flex-col gap-0.5 text-tag text-text-3">
      <span>Supuse</span>
      <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4">{turn.assumptions.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>}
    {turn.status === "done" && <Method turn={turn} today={today} />}
    {turn.status === "failed" && <Notice turn={turn} today={today} onRetry={onRetry} onReset={onReset} />}
    {last && turn.status === "done" && turn.answer!.followUps.length > 0 && <div className="flex flex-wrap gap-2">
      {turn.answer!.followUps.map((question) => <button key={question} type="button" onClick={() => onAsk(question)}
        className="min-h-9 cursor-pointer rounded-control border border-strong-border bg-transparent px-3.5 py-1.5 text-left text-support font-medium text-text max-md:min-h-11">{question}</button>)}
    </div>}
  </div>;
}

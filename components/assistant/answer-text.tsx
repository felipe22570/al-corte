import { Fragment } from "react";
import { parseAnswer, type Inline } from "@/lib/assistant/answer-format";
import { Chip } from "../chip";
import { cx } from "../cx";
import { InfoTip } from "../info-tip";

function InlineContent({ content }: { content: Inline[] }) {
  return content.map((piece, index) => {
    if (piece.kind === "estimated") return <Chip key={index} variant="estimated" className="mx-0.5 align-baseline">Estimado</Chip>;
    if (piece.kind === "unverified") {
      return <span key={index} className="mx-0.5 inline-flex items-center gap-1 align-baseline">
        <Chip variant="neutral" className="font-normal text-text-2">Sin verificar</Chip>
        <InfoTip label="Qué significa Sin verificar">Esta cifra no salió de tus datos ni de un cálculo de la app. Revísala antes de usarla.</InfoTip>
      </span>;
    }
    const amount = piece.kind === "amount";
    if (!piece.bold && !amount) return <Fragment key={index}>{piece.text}</Fragment>;
    // The figures that answer go in the display face, with tabular figures (DESIGN.md).
    return <span key={index} className={cx(piece.bold && "font-semibold", amount && "tabular-nums", amount && piece.bold && "font-display")}>{piece.text}</span>;
  });
}

/** The answer text (D82): paragraphs, lists and bold only, always as text; never links, images or HTML. */
export function AnswerText({ text, unverified = [] }: { text: string; unverified?: string[] }) {
  return <div className="flex flex-col gap-2">
    {parseAnswer(text, unverified).map((block, index) => block.kind === "paragraph"
      ? <p key={index} className="m-0"><InlineContent content={block.content} /></p>
      : block.ordered
        ? <ol key={index} className="m-0 flex list-decimal flex-col gap-1 pl-5">{block.items.map((item, key) => <li key={key}><InlineContent content={item} /></li>)}</ol>
        : <ul key={index} className="m-0 flex list-disc flex-col gap-1 pl-5">{block.items.map((item, key) => <li key={key}><InlineContent content={item} /></li>)}</ul>)}
  </div>;
}

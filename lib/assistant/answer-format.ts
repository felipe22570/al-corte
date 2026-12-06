/**
 * D82: the panel renders the answer itself, with only paragraphs, lists and bold. Nothing becomes a link, an image or
 * HTML: React writes every piece as text. Amounts get tabular figures, "Estimado" becomes its dashed tag and every
 * figure the server could not back gets "Sin verificar" (D77).
 */
import { sanitizeAnswer } from "./answer";

export type Inline =
  | { kind: "text"; text: string; bold: boolean }
  | { kind: "amount"; text: string; bold: boolean }
  | { kind: "estimated" }
  | { kind: "unverified" };
export type Block = { kind: "paragraph"; content: Inline[] } | { kind: "list"; ordered: boolean; items: Inline[][] };

const AMOUNT = String.raw`-?(?:US\$\s?|\$)\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?`;
const LIST_ITEM = /^\s*(?:-|(\d+)[.)])\s+(.*)$/;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Bold runs first (`**…**`), then amounts, "Estimado" and the unverified figures inside each run. */
export function parseInline(text: string, unverified: string[] = []): Inline[] {
  const figures = [...new Set(unverified.filter(Boolean))].sort((a, b) => b.length - a.length).map(escape);
  const pattern = new RegExp(`(${figures.length ? `${figures.join("|")}|` : ""}${AMOUNT})|\\bEstimado\\b`, "gu");
  const unverifiedSet = new Set(unverified);
  const out: Inline[] = [];
  const runs = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  for (const run of runs) {
    const bold = run.startsWith("**") && run.endsWith("**") && run.length > 4;
    const body = bold ? run.slice(2, -2) : run.replace(/\*\*/g, "");
    let last = 0;
    for (const match of body.matchAll(pattern)) {
      if (match.index > last) out.push({ kind: "text", text: body.slice(last, match.index), bold });
      if (match[1] === undefined) out.push({ kind: "estimated" });
      else {
        out.push({ kind: new RegExp(`^${AMOUNT}$`, "u").test(match[1]) ? "amount" : "text", text: match[1], bold });
        if (unverifiedSet.has(match[1])) out.push({ kind: "unverified" });
      }
      last = match.index + match[0].length;
    }
    if (last < body.length) out.push({ kind: "text", text: body.slice(last), bold });
  }
  return out;
}

/** Paragraphs split by blank lines; consecutive "- " or "1. " lines make a list. */
export function parseAnswer(raw: string, unverified: string[] = []): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "paragraph", content: parseInline(paragraph.join(" "), unverified) });
    if (list) blocks.push({ kind: "list", ordered: list.ordered, items: list.items.map((item) => parseInline(item, unverified)) });
    paragraph = [];
    list = null;
  };
  for (const line of sanitizeAnswer(raw).split("\n")) {
    const item = LIST_ITEM.exec(line);
    if (item) {
      const ordered = item[1] !== undefined;
      if (paragraph.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, items: [] };
      list.items.push(item[2]!.trim());
    } else if (!line.trim()) {
      flush();
    } else {
      if (list) flush();
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}

/** The answer as plain text, for the live region: no marks, tags in words. */
export function plainAnswer(raw: string): string {
  return sanitizeAnswer(raw).replace(/\*\*/g, "").replace(/^\s*-\s+/gm, "").replace(/\n+/g, " ").trim();
}

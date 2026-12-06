/** Heading of the follow-up questions at the end of an answer; the server takes them out of the text. The panel shares it. */
export const FOLLOW_UP_HEADING = "Preguntas sugeridas:";

/**
 * D82: the answer only keeps bold and lists. Links keep their text, images, HTML and code go away, and other Markdown
 * becomes plain text before the answer reaches the browser.
 */
export function sanitizeAnswer(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/^```.*$/gm, "")
    .replace(/`/g, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^(\s*)[*+]\s+/gm, "$1- ")
    .replace(/(^|[^*])\*(?!\*)([^*\n]+?)\*(?!\*)/g, "$1$2")
    .replace(/(^|[^\p{L}\p{N}_])_([^_\n]+)_(?=[^\p{L}\p{N}_]|$)/gu, "$1$2")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Takes out the follow-up questions the prompt asks for at the end (up to 2). */
export function splitFollowUps(text: string): { body: string; followUps: string[] } {
  const lines = text.split("\n");
  const index = lines.findIndex((line) => line.replace(/\*/g, "").trim().toLocaleLowerCase("es-CO") === FOLLOW_UP_HEADING.toLocaleLowerCase("es-CO"));
  if (index < 0) return { body: text.trim(), followUps: [] };
  const followUps = lines.slice(index + 1).map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").replace(/\*/g, "").trim()).filter(Boolean).slice(0, 2);
  return { body: lines.slice(0, index).join("\n").trim(), followUps };
}

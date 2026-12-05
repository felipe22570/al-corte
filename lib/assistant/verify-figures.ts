import "server-only";

import Decimal from "decimal.js";

/** What the answer may cite: every number, percentage and date found in the tool results and the code output. */
export type FigureSources = { numbers: Decimal[]; percents: Decimal[]; dates: Set<string> };

const MONTHS: Record<string, number> = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7,
  ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12,
};

/** "1.284.500,50" (es-CO) → 1284500.50. */
function parseLocal(value: string): Decimal {
  return new Decimal(value.replace(/\./g, "").replace(",", "."));
}

function collect(value: unknown, sources: FigureSources) {
  if (typeof value === "number") sources.numbers.push(new Decimal(value));
  else if (typeof value === "string") collectText(value, sources);
  else if (Array.isArray(value)) value.forEach((item) => collect(item, sources));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => collect(item, sources));
}

const SPANISH_DATE = /\b(\d{1,2})(?:\s+de)?\s+(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\b/gi;
const dateKey = (match: RegExpMatchArray) => `${MONTHS[match[2]!.toLocaleLowerCase("es-CO")]}-${Number(match[1])}`;

function collectText(text: string, sources: FigureSources) {
  for (const match of text.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) sources.dates.add(`${Number(match[2])}-${Number(match[3])}`);
  for (const match of text.matchAll(SPANISH_DATE)) sources.dates.add(dateKey(match));
  for (const match of text.matchAll(/(-?\d+(?:,\d+)?)\s?%/g)) sources.percents.push(parseLocal(match[1]!));
  // Plain decimals with a dot ("1376545.16", code output) and the figures of the displays ("$1.376.545", "US$ 7,17").
  for (const match of text.replace(/\d{4}-\d{2}-\d{2}/g, " ").matchAll(/-?\d+(?:\.\d+)?/g)) sources.numbers.push(new Decimal(match[0]));
  for (const match of text.matchAll(/(?:US\$|\$)\s?(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?)/g)) sources.numbers.push(parseLocal(match[1]!));
}

/** Sources from the tool results (objects) and the code output (text). */
export function figureSources(results: unknown[], outputs: string[]): FigureSources {
  const sources: FigureSources = { numbers: [], percents: [], dates: new Set() };
  results.forEach((result) => collect(result, sources));
  outputs.forEach((output) => collectText(output, sources));
  return sources;
}

function decimalsOf(value: string): number {
  return value.includes(",") ? value.split(",")[1]!.length : 0;
}

/** A figure shown with `decimals` decimals matches a source that rounds to it, ignoring the sign. */
function shownAs(sources: Decimal[], shown: Decimal, decimals: number, scale = 1): boolean {
  return sources.some((source) => source.abs().div(scale).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).equals(shown.abs()));
}

/**
 * D77: amounts, percentages and dates of the answer that do not come from a tool result or the code output, to mark
 * them "Sin verificar". Pesos match at whole pesos ("$1.376.545" is 1376545.16); "$1,2 M" and "450 mil" at their scale.
 */
export function unverifiedFigures(answer: string, sources: FigureSources): string[] {
  const missing: string[] = [];
  for (const match of answer.matchAll(/(US\$|\$)\s?(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:,\d+)?)(\s?(?:M\b|millones|mil\b))?/g)) {
    const [text, , digits, suffix] = match;
    const shown = parseLocal(digits!);
    const scale = !suffix ? 1 : /mil\b/.test(suffix) && !/millones/.test(suffix) ? 1000 : 1_000_000;
    if (!shownAs(sources.numbers, shown, decimalsOf(digits!), scale)) missing.push(text.trim());
  }
  for (const match of answer.matchAll(/(-?\d+(?:,\d+)?)\s?%/g)) {
    const shown = parseLocal(match[1]!);
    const decimals = decimalsOf(match[1]!);
    const verified = shownAs(sources.percents, shown, decimals) || shownAs(sources.numbers, shown, decimals) || shownAs(sources.numbers, shown, decimals, 0.01);
    if (!verified) missing.push(match[0]);
  }
  for (const match of answer.matchAll(SPANISH_DATE)) if (!sources.dates.has(dateKey(match))) missing.push(match[0]);
  return [...new Set(missing)];
}

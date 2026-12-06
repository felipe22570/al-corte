/**
 * What the server and the sandboxed chart page share (D79): limits, the safe text of titles and series, the forbidden keys
 * of a Vega specification and the theme tokens. No server or browser APIs: the page bundles it too.
 */

export const CHART_LIMITS = { inputBytes: 20_000, specBytes: 20_000, rows: 500 } as const;

/**
 * Text that may reach the specification (titles, series and legend labels): letters, digits, spaces and simple
 * punctuation. No quotes, backslashes, braces, brackets or angle brackets, so it can never leave a string of an
 * expression that Vega-Lite generates around it.
 */
export const SAFE_TEXT = /^[\p{L}\p{N} .,:;%()/$+\-–—·¿?¡!#&]+$/u;
const LINK = /:\/\/|www\./i;

export function isSafeText(text: string): boolean {
  return SAFE_TEXT.test(text) && !LINK.test(text);
}

/** Owner text used as a legend label (a card name): unsafe characters are dropped, never escaped. */
export function safeLabel(text: string): string {
  const kept = [...text].filter((char) => SAFE_TEXT.test(char)).join("").replace(/\s+/g, " ").trim().replace(LINK, "");
  return kept || "Sin nombre";
}

/** Colors of the theme the page reads from the app's tokens (`--ac-*`), so a chart follows light and dark mode. */
export const CHART_TOKENS = [
  "text", "text-2", "text-3", "line", "track", "dashed", "surface", "primary", "warning", "danger",
  "card-1", "card-2", "card-3", "card-4", "card-5", "card-6",
] as const;
export type ChartToken = typeof CHART_TOKENS[number];
export type ChartPalette = Record<ChartToken, string>;
export const TOKEN_PREFIX = "ac:";
export const token = (name: ChartToken) => `${TOKEN_PREFIX}${name}`;
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,/%]+\))$/i;

/** Keys that load, link or run something, or carry data the server did not attach. */
const FORBIDDEN_KEYS = new Set(["url", "href", "image", "usermeta", "datasets", "loader", "$schema", "params", "selection", "select", "bind"]);
/** Inline values are fine in an axis (its ticks) but not in a data source: the rows travel apart. */
const DATA_ENTRY = /\.data\[\d+\]$/;

/** Path of the first forbidden key (or `image` mark) in a specification, or `null` when it is clean. */
export function findForbidden(value: unknown, path = "spec"): string | null {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const found = findForbidden(item, `${path}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (value === null || typeof value !== "object") return null;
  for (const [key, item] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key) || (key === "values" && DATA_ENTRY.test(path))) return `${path}.${key}`;
    if (key === "type" && item === "image") return `${path}.type`;
    const found = findForbidden(item, `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

/** Replaces the `ac:` tokens of a specification by the palette's colors; anything else stays as it is. */
export function applyPalette<T>(value: T, palette: ChartPalette): T {
  if (typeof value === "string" && value.startsWith(TOKEN_PREFIX)) {
    const name = value.slice(TOKEN_PREFIX.length) as ChartToken;
    if (!(CHART_TOKENS as readonly string[]).includes(name)) throw new Error(`Token desconocido: ${name}`);
    return palette[name] as T;
  }
  if (Array.isArray(value)) return value.map((item) => applyPalette(item, palette)) as T;
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, applyPalette(item, palette)])) as T;
  return value;
}

export function isPalette(value: unknown): value is ChartPalette {
  if (value === null || typeof value !== "object") return false;
  return CHART_TOKENS.every((name) => typeof (value as Record<string, unknown>)[name] === "string" && COLOR.test((value as Record<string, string>)[name]!.trim()));
}

/** A data row of a chart: only the fields the server built (`x`, `y_label`, `color_order`…), strings and numbers. */
export type ChartRow = Record<string, string | number>;

/** What the assistant sends the browser for one chart: the compiled specification, its data and the same rows as a table (D80). */
export type ChartPayload = {
  id: string;
  title: string;
  /** Compiled Vega specification with `ac:` tokens instead of colors; data goes apart, by layer name. */
  spec: Record<string, unknown>;
  data: Record<string, ChartRow[]>;
  table: { columns: Array<{ key: string; label: string; numeric: boolean }>; rows: Array<Record<string, string>> };
  currency: "COP" | "USD" | null;
  /** Some rows are estimated: the caption carries the "Estimado" tag (the marks are dashed or lighter). */
  estimated: boolean;
};

/** Message from the app to the chart page. */
export type ChartRenderMessage = {
  type: "render";
  spec: Record<string, unknown>;
  data: Record<string, ChartRow[]>;
  palette: ChartPalette;
  height: number;
  colorScheme: "light" | "dark";
  fonts: Array<{ family: string; weight: string; data: ArrayBuffer }>;
};

const DATA_NAME = /^layer[01]$/;

/** The page only draws a message with this exact shape; anything else is ignored. */
export function isRenderMessage(value: unknown): value is ChartRenderMessage {
  if (value === null || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  if (message.type !== "render" || !isPalette(message.palette) || (message.colorScheme !== "light" && message.colorScheme !== "dark")) return false;
  if (typeof message.height !== "number" || !Number.isFinite(message.height) || message.height < 80 || message.height > 1200) return false;
  if (message.spec === null || typeof message.spec !== "object" || Array.isArray(message.spec)) return false;
  if (message.data === null || typeof message.data !== "object") return false;
  const data = Object.entries(message.data as Record<string, unknown>);
  let rows = 0;
  for (const [name, list] of data) {
    if (!DATA_NAME.test(name) || !Array.isArray(list)) return false;
    rows += list.length;
    if (!list.every((row) => row !== null && typeof row === "object" && Object.values(row).every((cell) => typeof cell === "string" || (typeof cell === "number" && Number.isFinite(cell))))) return false;
  }
  if (rows > CHART_LIMITS.rows) return false;
  const fonts = message.fonts;
  if (!Array.isArray(fonts) || fonts.length > 8) return false;
  return fonts.every((font) => font !== null && typeof font === "object" && typeof font.family === "string" && isSafeText(font.family)
    && typeof font.weight === "string" && /^\d{3}( \d{3})?$/.test(font.weight) && font.data instanceof ArrayBuffer && font.data.byteLength <= 400_000);
}

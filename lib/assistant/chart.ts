import "server-only";

import { compile, type TopLevelSpec } from "vega-lite";
import { z } from "zod";
import { isValidIsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatMonth } from "@/lib/format";
import type { AssistantAccount } from "./account";
import { CHART_LIMITS, findForbidden, isSafeText, safeLabel, token, type ChartPayload, type ChartRow, type ChartToken } from "./chart-safety";
import { ToolError, type ToolSession } from "./session";

export const CHART_MARKS = ["bar", "line", "area", "point", "arc", "rule", "text"] as const;
const TIME_UNITS = ["year", "yearmonth", "yearmonthdate", "month"] as const;
const SORTS = ["data", "ascending", "descending", "value-ascending", "value-descending"] as const;
const CARD_TOKENS: ChartToken[] = ["card-1", "card-2", "card-3", "card-4", "card-5", "card-6"];
const MAX_COLORS = 6;

const safeText = (max: number) => z.string().trim().min(1).max(max)
  .refine(isSafeText, "Solo letras, números, espacios y puntuación simple; sin comillas, llaves, barras invertidas ni enlaces.");
const fieldPath = z.string().max(80).regex(/^[A-Za-z][A-Za-z0-9_]*(\.(?:[A-Za-z][A-Za-z0-9_]*|\d{1,3})){0,5}$/, "Ruta de campo con puntos, por ejemplo key.category o COP.sum");
const channel = z.object({
  field: fieldPath.describe("Campo de cada fila o grupo, con puntos: key.category, COP.sum, amount, paymentMonth, card, parent.paymentMonth"),
  title: safeText(40).nullable().optional().describe("Título del eje, la leyenda o la columna"),
}).strict();
const positional = channel.extend({
  timeUnit: z.enum(TIME_UNITS).nullable().optional().describe("Solo en meses y fechas: agrupa en el tiempo"),
  sort: z.enum(SORTS).nullable().optional().describe("data: el orden del resultado (meses en orden); value-*: por el valor del otro eje"),
}).strict();

const layer = z.object({
  mark: z.enum(CHART_MARKS),
  source: z.object({
    resultId: z.string().regex(/^r\d{1,4}$/).describe("resultId de consultar o simular en este turno"),
    path: fieldPath.describe("Lista dentro del resultado: rows, groups, baseline.months, scenarios.0.months"),
    unnest: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/).nullable().optional().describe("Lista dentro de cada elemento para abrirla, como byCard; el elemento queda en parent"),
  }).strict(),
  series: safeText(40).nullable().optional().describe("Nombre de la capa en la leyenda, como Hoy o Con la compra; en las dos capas o en ninguna"),
  encoding: z.object({
    x: positional.optional(), y: positional.optional(), color: channel.optional(), theta: channel.optional(),
    xOffset: channel.optional(), text: channel.optional(), tooltip: z.array(channel).max(5).optional(),
  }).strict(),
}).strict();

export const chartInput = z.object({
  title: safeText(80).describe("Título corto: lo que muestra y su periodo"),
  layers: z.array(layer).min(1).max(2),
  stack: z.enum(["stacked", "grouped"]).nullable().optional().describe("Barras con color: apiladas (por defecto) o agrupadas una al lado de la otra"),
}).strict();
export type ChartInput = z.infer<typeof chartInput>;
type Layer = ChartInput["layers"][number];
type ChannelName = "x" | "y" | "color" | "theta" | "xOffset" | "text";
const CHANNELS: ChannelName[] = ["x", "y", "theta", "color", "xOffset", "text"];

type Cell =
  | { kind: "money"; currency: Currency; value: number; label: string }
  | { kind: "number"; value: number; label: string }
  | { kind: "month"; key: string; label: string }
  | { kind: "date"; key: string; label: string }
  | { kind: "category"; key: string; label: string; cardId: string | null };
type Kind = Cell["kind"];
const QUANTITATIVE: ReadonlySet<Kind> = new Set(["money", "number"]);
const isQuantitative = (kind: Kind) => QUANTITATIVE.has(kind);

const COLUMN_LABELS: Record<string, string> = {
  paymentMonth: "Mes de pago", purchaseMonth: "Mes de compra", month: "Mes", card: "Tarjeta", category: "Categoría", merchant: "Comercio",
  concept: "Concepto", type: "Tipo", currency: "Moneda", sum: "Total", count: "Cantidad", avg: "Promedio", median: "Mediana", min: "Mínimo",
  max: "Máximo", amount: "Valor", date: "Fecha", minimum: "Pago mínimo", debtAfterCutoff: "Deuda", interest: "Intereses", total: "Total",
  availableAfterPayment: "Cupo disponible", available: "Cupo disponible", name: "Nombre", status: "Estado", installments: "Cuotas",
  limit: "Cupo", used: "Cupo usado", balance: "Saldo", paid: "Pagado", pending: "Pendiente", interestDelta: "Intereses",
};

function invalid(message: string): never {
  throw new ToolError("invalid_chart", message);
}

/** Walks a dotted path with own properties only, so `constructor` or `__proto__` never resolve. */
function at(value: unknown, path: string): unknown {
  let current = value;
  for (const segment of path.split(".")) {
    if (Array.isArray(current) && /^\d+$/.test(segment)) current = current[Number(segment)];
    else if (current !== null && typeof current === "object" && !Array.isArray(current) && Object.hasOwn(current, segment)) current = (current as Record<string, unknown>)[segment];
    else return undefined;
  }
  return current;
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

const LEAVES = new Set(["amount", "display", "month", "date", "id", "name", "value", "label"]);

/**
 * The value at a field of an item. A path to a leaf of a presented value (`total.COP.amount`, `paymentMonth.display`)
 * reads the whole value, so money stays money and a month keeps its order.
 */
function fieldCell(item: unknown, field: string, account: AssistantAccount): Cell | null {
  const segments = field.split(".");
  if (segments.length > 1 && LEAVES.has(segments.at(-1)!)) {
    const parent = at(item, segments.slice(0, -1).join("."));
    if (isRecord(parent)) {
      const cell = presented(parent, account);
      if (cell) return cell;
    }
  }
  return cellOf(at(item, field), account);
}

/** A value as the tools present it: money, a month, a date or a label; `null` for any other object. */
function presented(value: Record<string, unknown>, account: AssistantAccount): Cell | null {
  if (typeof value.amount === "string" && /^-?\d+(\.\d+)?$/.test(value.amount) && typeof value.display === "string") {
    return { kind: "money", currency: /^-?US\$/.test(value.display) ? "USD" : "COP", value: Number(value.amount), label: value.display };
  }
  if (typeof value.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value.month)) return { kind: "month", key: value.month, label: String(value.display ?? value.month) };
  if (typeof value.date === "string" && isValidIsoDate(value.date)) return { kind: "date", key: value.date, label: String(value.display ?? value.date) };
  if (typeof value.id === "string" && typeof value.name === "string") {
    return { kind: "category", key: value.id, label: value.name, cardId: account.cards.some((card) => card.id === value.id) ? value.id : null };
  }
  if (typeof value.label === "string") return { kind: "category", key: String(value.value ?? value.label), label: value.label, cardId: null };
  return null;
}

/** Reads one value of a result as the tools present it: money, a month, a date, a label or a count. */
function cellOf(value: unknown, account: AssistantAccount): Cell | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return { kind: "number", value, label: integer.format(value) };
  if (typeof value === "string") return { kind: "category", key: value, label: value, cardId: null };
  if (typeof value === "boolean") return { kind: "category", key: String(value), label: value ? "Sí" : "No", cardId: null };
  const cell = isRecord(value) ? presented(value, account) : null;
  if (cell) return cell;
  return invalid("El campo no es un valor que se pueda graficar: usa un monto (COP.sum, amount), un mes, una fecha, una tarjeta, una categoría o una cantidad.");
}

function itemsOf(session: ToolSession, source: Layer["source"], index: number): unknown[] {
  const result = session.results.get(source.resultId);
  if (result === undefined) throw new ToolError("unknown_id", `No existe el resultado ${source.resultId} en este turno. Usa el resultId de una consulta o simulación de este turno.`);
  const list = at(result, source.path);
  if (!Array.isArray(list)) invalid(`Capa ${index + 1}: ${source.path} no es una lista de ${source.resultId}. Usa rows, groups o una lista de meses.`);
  if (!source.unnest) return list;
  return list.flatMap((parent) => {
    const children = isRecord(parent) ? parent[source.unnest!] : undefined;
    if (!Array.isArray(children)) invalid(`Capa ${index + 1}: ${source.unnest} no es una lista dentro de cada elemento.`);
    return children.map((child) => (isRecord(child) ? { ...child, parent } : child));
  });
}

function checkShape(layer: Layer, index: number, stack: ChartInput["stack"]) {
  const { encoding, mark } = layer;
  const name = `Capa ${index + 1} (${mark})`;
  if (mark === "arc") {
    if (!encoding.theta || encoding.x || encoding.y) invalid(`${name}: una torta usa theta para el valor y color para las partes, sin x ni y.`);
  } else {
    if (encoding.theta) invalid(`${name}: theta solo aplica a arc.`);
    if (mark === "rule" ? !encoding.x && !encoding.y : !encoding.x || !encoding.y) invalid(`${name}: indica ${mark === "rule" ? "x o y" : "x y y"}.`);
  }
  if (mark === "text" && !encoding.text) invalid(`${name}: el texto necesita el canal text.`);
  if (encoding.xOffset && mark !== "bar") invalid(`${name}: xOffset solo aplica a barras.`);
  if (stack === "grouped" && mark === "bar" && !encoding.color && !encoding.xOffset) invalid(`${name}: las barras agrupadas necesitan color.`);
  if (layer.series && encoding.color) invalid(`${name}: usa series o color, no ambos.`);
}

type Resolved = { layer: Layer; rows: Array<Partial<Record<ChannelName, Cell>> & { tips: Array<Cell | null>; estimated: boolean }>; omitted: number };

function resolveLayer(session: ToolSession, account: AssistantAccount, layer: Layer, index: number): Resolved {
  const items = itemsOf(session, layer.source, index);
  const required: ChannelName[] = layer.mark === "arc" ? ["theta"] : layer.mark === "rule" ? [] : ["x", "y"];
  if (layer.mark === "text") required.push("text");
  let omitted = 0;
  const rows: Resolved["rows"] = [];
  for (const item of items) {
    const row: Resolved["rows"][number] = { tips: [], estimated: false };
    for (const name of CHANNELS) {
      const spec = layer.encoding[name];
      if (!spec) continue;
      const cell = fieldCell(item, spec.field, account);
      if (cell) row[name] = cell;
    }
    if (required.some((name) => !row[name]) || (layer.mark === "rule" && !row.x && !row.y)) {
      omitted += 1;
      continue;
    }
    row.tips = (layer.encoding.tooltip ?? []).map((tip) => fieldCell(item, tip.field, account));
    row.estimated = isRecord(item) && (item.estimated === true || item.origin === "projected" || (isRecord(item.parent) && item.parent.estimated === true));
    rows.push(row);
  }
  return { layer, rows, omitted };
}

/** Every cell of a channel has the same kind, across layers; pesos and dollars never meet in one chart (D33). */
function channelKinds(layers: Resolved[]) {
  const kinds = new Map<ChannelName, Kind>();
  const currencies = new Set<Currency>();
  for (const { rows } of layers) {
    for (const row of rows) {
      for (const name of CHANNELS) {
        const cell = row[name];
        if (!cell) continue;
        const known = kinds.get(name);
        if (known && known !== cell.kind) invalid(`El canal ${name} mezcla tipos de valor (${known} y ${cell.kind}). Usa el mismo campo en las dos capas.`);
        kinds.set(name, cell.kind);
        if (cell.kind === "money") currencies.add(cell.currency);
      }
      for (const tip of row.tips) if (tip?.kind === "money") currencies.add(tip.currency);
    }
  }
  if (currencies.size > 1) invalid("La gráfica mezcla pesos y dólares (D33). Haz una gráfica por moneda: usa COP.sum o USD.sum, o filtra la moneda en consultar.");
  return { kinds, currency: currencies.size ? [...currencies][0]! : null };
}

function checkKinds(layers: Resolved[], kinds: Map<ChannelName, Kind>) {
  for (const name of ["color", "xOffset"] as const) {
    const kind = kinds.get(name);
    if (kind && isQuantitative(kind)) invalid(`${name} agrupa por una categoría, un mes o una tarjeta, no por un monto.`);
  }
  const theta = kinds.get("theta");
  if (theta && !isQuantitative(theta)) invalid("theta necesita un monto o una cantidad.");
  for (const { layer } of layers) {
    if (["bar", "line", "area", "point"].includes(layer.mark) && ![kinds.get("x"), kinds.get("y")].some((kind) => kind && isQuantitative(kind))) {
      invalid(`Capa ${layer.mark}: x o y debe ser un monto o una cantidad.`);
    }
    for (const axis of ["x", "y"] as const) {
      const kind = kinds.get(axis);
      if (layer.encoding[axis]?.timeUnit && kind !== "month" && kind !== "date") invalid(`timeUnit solo aplica a meses y fechas, no a ${layer.encoding[axis]!.field}.`);
    }
  }
}

function columnLabel(field: string, title: string | null | undefined): string {
  if (title) return title;
  const segments = field.split(".").filter((segment) => !/^\d+$/.test(segment));
  const last = segments.at(-1)!;
  return COLUMN_LABELS[last] ?? COLUMN_LABELS[segments.at(-2) ?? ""] ?? "Valor";
}

const locale = (currency: Currency | null) => ({
  number: { decimal: ",", thousands: ".", grouping: [3], currency: [currency === "USD" ? "US$ " : "$", ""] },
  time: {
    dateTime: "%A, %e de %B de %Y, %X", date: "%d/%m/%Y", time: "%H:%M:%S", periods: ["a. m.", "p. m."],
    days: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], shortDays: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"],
    months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    shortMonths: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
  },
});

/** The app's look (DESIGN.md): token colors, Inter for labels, no frame, a quiet grid and the bar radius. */
function theme(currency: Currency | null) {
  const sans = "Inter, system-ui, sans-serif";
  return {
    font: sans,
    locale: locale(currency),
    view: { stroke: null },
    axis: {
      labelColor: token("text-3"), titleColor: token("text-2"), labelFont: sans, titleFont: sans, labelFontSize: 12, titleFontSize: 12, titleFontWeight: 500,
      gridColor: token("line"), domainColor: token("line"), tickColor: token("line"), labelPadding: 6, titlePadding: 8, labelLimit: 120,
    },
    axisX: { grid: false, ticks: false, labelAngle: 0, labelOverlap: true, labelSeparation: 6 },
    axisY: { domain: false, ticks: false, labelOverlap: true },
    axisQuantitative: { tickCount: 4 },
    legend: { labelColor: token("text-2"), titleColor: token("text-3"), labelFont: sans, titleFont: sans, labelFontSize: 12, titleFontSize: 12, orient: "bottom", direction: "horizontal", columns: 2, labelLimit: 150, symbolType: "circle" },
    mark: { color: token("text-3") },
    bar: { cornerRadiusEnd: 4 },
    line: { strokeWidth: 2 },
    point: { filled: true, size: 48 },
    rule: { color: token("text-2"), strokeDash: [4, 3] },
    text: { color: token("text"), font: sans, fontSize: 12 },
    arc: { stroke: token("surface"), strokeWidth: 1 },
    range: { category: CARD_TOKENS.map(token) },
  };
}

type Ordering = { months: string[]; dates: string[]; categories: Map<ChannelName, string[]> };

function orderingOf(layers: Resolved[]): Ordering {
  const months = new Set<string>();
  const dates = new Set<string>();
  const categories = new Map<ChannelName, string[]>();
  for (const { rows } of layers) for (const row of rows) for (const name of CHANNELS) {
    const cell = row[name];
    if (cell?.kind === "month") months.add(cell.key);
    else if (cell?.kind === "date") dates.add(cell.key);
    else if (cell?.kind === "category") {
      const list = categories.get(name) ?? [];
      if (!list.includes(cell.key)) list.push(cell.key);
      categories.set(name, list);
    }
  }
  return { months: [...months].sort(), dates: [...dates].sort(), categories };
}

/** Builds the rows the page draws: only server-made field names, numbers for positions and display text for labels. */
function dataRows(resolved: Resolved, input: ChartInput, ordering: Ordering, oneYear: boolean): ChartRow[] {
  const { layer } = resolved;
  const rows = resolved.rows.map((row) => {
    const out: ChartRow = {};
    for (const name of CHANNELS) {
      const cell = row[name];
      if (!cell) continue;
      const timeUnit = name === "x" || name === "y" ? layer.encoding[name]?.timeUnit : null;
      if (cell.kind === "money" || cell.kind === "number") {
        out[name] = cell.value;
      } else if ((cell.kind === "month" || cell.kind === "date") && timeUnit) {
        out[name] = cell.kind === "month" ? `${cell.key}-01` : cell.key;
      } else if (cell.kind === "month") {
        out[name] = formatMonth(cell.key, oneYear ? "month-only" : "short");
        out[`${name}_order`] = ordering.months.indexOf(cell.key);
      } else if (cell.kind === "date") {
        out[name] = cell.label;
        out[`${name}_order`] = ordering.dates.indexOf(cell.key);
      } else {
        out[name] = name === "color" ? safeLabel(cell.label) : cell.label;
        out[`${name}_order`] = ordering.categories.get(name)!.indexOf(cell.key);
      }
      out[`${name}_label`] = cell.label;
    }
    row.tips.forEach((tip, index) => {
      out[`tip${index}`] = tip?.label ?? "";
    });
    if (layer.series) out.series = layer.series;
    out.est = row.estimated ? "Estimado" : "Registrado";
    return out;
  });
  return layer.mark === "line" ? joinEstimated(rows) : rows;
}

/**
 * A dashed line is a separate series in Vega-Lite: the last recorded point of each series is repeated as estimated so
 * the dashed part starts where the solid one ends.
 */
function joinEstimated(rows: ChartRow[]): ChartRow[] {
  const last = new Map<string, ChartRow>();
  const joints: ChartRow[] = [];
  for (const row of rows) {
    const series = String(row.color ?? row.series ?? "");
    const previous = last.get(series);
    if (row.est === "Estimado" && previous?.est === "Registrado") joints.push({ ...previous, est: "Estimado" });
    last.set(series, row);
  }
  return [...rows, ...joints];
}

type ColorPlan = { field: string; domain: string[] | null; range: string[] | null; title: string | null } | null;

function colorPlan(layers: Resolved[], input: ChartInput, account: AssistantAccount): ColorPlan {
  const series = input.layers.map((layer) => layer.series ?? null);
  if (series.some(Boolean)) {
    if (series.some((name) => !name)) invalid("Si una capa tiene series, la otra también.");
    if (new Set(series).size !== series.length) invalid("Las series de las capas deben tener nombres distintos.");
    // "Hoy" first in gray, the scenario in the action color (mockup of the simulation).
    return { field: "series", domain: series as string[], range: series.length === 1 ? [token("primary")] : [token("dashed"), token("primary")], title: null };
  }
  const colored = input.layers.find((layer) => layer.encoding.color);
  if (!colored) return null;
  const cells = layers.flatMap(({ rows }) => rows.flatMap((row) => (row.color ? [row.color] : [])));
  const keys = [...new Set(cells.map((cell) => (cell.kind === "category" ? cell.key : (cell as { key: string }).key)))];
  if (keys.length > MAX_COLORS) invalid(`Salen ${keys.length} colores y el máximo es ${MAX_COLORS}. Agrupa por algo más general o grafica sin color.`);
  const title = colored.encoding.color!.title ?? null;
  // A card keeps its identity color (card-N); other groups take the series colors in order.
  if (cells.length && cells.every((cell) => cell.kind === "category" && cell.cardId)) {
    const cards = keys.map((key) => account.cards.find((card) => card.id === key)!);
    const labels = keys.map((key) => safeLabel((cells.find((cell) => (cell as { key: string }).key === key) as { label: string }).label));
    return { field: "color", domain: labels, range: cards.map((card) => token((CARD_TOKENS as string[]).includes(card.color) ? card.color as ChartToken : "card-6")), title };
  }
  return { field: "color", domain: null, range: null, title };
}

function positionalEncoding(name: "x" | "y", layer: Layer, kind: Kind | undefined, other: Kind | undefined, currency: Currency | null, stack: ChartInput["stack"]) {
  const spec = layer.encoding[name]!;
  const title = spec.title ?? null;
  if (kind === "money" || kind === "number") {
    const format = kind === "money" ? (currency === "USD" ? "$,.2~f" : "$,.0f") : ",~f";
    const grouped = stack === "grouped" || layer.mark === "line" || layer.mark === "point" || layer.mark === "rule" || layer.mark === "text";
    return { field: name, type: "quantitative", title, axis: { format }, ...(grouped ? { stack: null } : {}) };
  }
  if (spec.timeUnit) return { field: name, type: "temporal", timeUnit: `utc${spec.timeUnit}`, title };
  const sort = spec.sort ?? "data";
  const otherName = name === "x" ? "y" : "x";
  const order = sort === "value-ascending" ? otherName : sort === "value-descending" && other ? `-${otherName}` : { field: `${name}_order`, op: "min", order: sort === "descending" ? "descending" : "ascending" };
  return { field: name, type: kind === "category" ? "nominal" : "ordinal", title, sort: order };
}

function layerSpec(resolved: Resolved, index: number, input: ChartInput, kinds: Map<ChannelName, Kind>, currency: Currency | null, color: ColorPlan, columns: Columns) {
  const { layer } = resolved;
  const encoding: Record<string, unknown> = {};
  for (const name of ["x", "y"] as const) {
    if (layer.encoding[name]) encoding[name] = positionalEncoding(name, layer, kinds.get(name), kinds.get(name === "x" ? "y" : "x"), currency, input.stack);
  }
  if (layer.encoding.theta) encoding.theta = { field: "theta", type: "quantitative", stack: true };
  if (color) {
    encoding.color = {
      field: color.field, type: "nominal", title: color.title,
      ...(color.domain ? { scale: { domain: color.domain, range: color.range } } : {}),
      ...(color.field === "color" ? { sort: { field: "color_order", op: "min" } } : {}),
    };
    // The stack follows the result's order, not an index of the domain (which Vega-Lite writes as an expression).
    if (color.field === "color" && (layer.mark === "bar" || layer.mark === "area" || layer.mark === "arc")) encoding.order = { field: "color_order" };
  }
  const offset = layer.encoding.xOffset ? "xOffset" : input.stack === "grouped" && layer.mark === "bar" ? "color" : null;
  if (offset) encoding.xOffset = { field: offset, type: "nominal", ...(offset === "color" ? { sort: { field: "color_order", op: "min" } } : {}) };
  if (layer.encoding.text) encoding.text = { field: "text_label", type: "nominal" };
  if (resolved.rows.some((row) => row.estimated)) {
    const dashed = layer.mark === "line" || layer.mark === "rule";
    // No legend: the caption carries the "Estimado" tag, which fits a narrow panel.
    encoding[dashed ? "strokeDash" : "opacity"] = {
      field: "est", type: "nominal", title: null, legend: null,
      scale: { domain: ["Registrado", "Estimado"], range: dashed ? [[1, 0], [4, 3]] : [1, 0.45] },
    };
  }
  encoding.tooltip = columns.tooltip(index);
  const mark: Record<string, unknown> = { type: layer.mark };
  if (layer.mark === "line") mark.point = { filled: true, size: 28 };
  if (layer.mark === "text") Object.assign(mark, { dy: -8, baseline: "bottom" });
  if (layer.mark === "arc") mark.padAngle = 0.01;
  return { data: { name: `layer${index}` }, mark, encoding };
}

type Columns = { list: ChartPayload["table"]["columns"]; tooltip(index: number): Array<{ field: string; title: string }>; cell(index: number, row: Resolved["rows"][number]): Record<string, string> };

function columnsOf(input: ChartInput, layers: Resolved[], kinds: Map<ChannelName, Kind>): Columns {
  const list: ChartPayload["table"]["columns"] = [];
  const byField = new Map<string, string>();
  const keyOf = (field: string, label: string, numeric: boolean) => {
    const existing = byField.get(field);
    if (existing) return existing;
    const key = `c${list.length}`;
    byField.set(field, key);
    list.push({ key, label, numeric });
    return key;
  };
  if (input.layers.some((layer) => layer.series)) keyOf("@series", "Serie", false);
  const plan = input.layers.map((layer) => ({
    channels: CHANNELS.flatMap((name) => {
      const spec = layer.encoding[name];
      if (!spec) return [];
      const kind = kinds.get(name);
      return [{ name, key: keyOf(spec.field, columnLabel(spec.field, spec.title ?? (name === "x" || name === "y" ? layer.encoding[name]?.title : null)), !!kind && isQuantitative(kind)) }];
    }),
    tips: (layer.encoding.tooltip ?? []).map((tip) => keyOf(tip.field, columnLabel(tip.field, tip.title), false)),
  }));
  if (layers.some(({ rows }) => rows.some((row) => row.estimated))) keyOf("@estimated", "Estado", false);
  const label = (key: string) => list.find((column) => column.key === key)!.label;
  return {
    list,
    tooltip: (index) => {
      const seen = new Set<string>();
      const fields = [
        ...(input.layers[index]!.series ? [{ field: "series", title: "Serie" }] : []),
        ...plan[index]!.channels.map(({ name, key }) => ({ field: `${name}_label`, key })),
        ...plan[index]!.tips.map((key, tip) => ({ field: `tip${tip}`, key })),
      ];
      return fields.flatMap((item) => {
        if ("title" in item) return [item];
        if (seen.has(item.key)) return [];
        seen.add(item.key);
        return [{ field: item.field, title: label(item.key) }];
      });
    },
    cell: (index, row) => {
      const out: Record<string, string> = {};
      const layer = input.layers[index]!;
      if (layer.series) out[byField.get("@series")!] = layer.series;
      for (const { name, key } of plan[index]!.channels) out[key] ??= row[name]?.label ?? "";
      plan[index]!.tips.forEach((key, tip) => {
        out[key] ??= row.tips[tip]?.label ?? "";
      });
      if (byField.has("@estimated")) out[byField.get("@estimated")!] = row.estimated ? "Estimado" : "Registrado";
      return out;
    },
  };
}

/**
 * Graficar (D79): a closed subset of Vega-Lite. The model chooses the mark, the layers and which field of a result goes
 * on each channel; the server attaches the rows of that result, so no figure is copied by the model. Field names are
 * the server's (`x`, `y_label`…), titles are safe text, pesos and dollars never share a chart, and the compiled Vega is
 * walked once more for anything that could load, link or run something. The page draws it in a sandbox (step 61).
 */
export async function chart(session: ToolSession, rawInput: unknown) {
  if (JSON.stringify(rawInput ?? null).length > CHART_LIMITS.inputBytes) invalid(`La especificación pasa de ${CHART_LIMITS.inputBytes / 1000} KB.`);
  const parsed = chartInput.safeParse(rawInput);
  if (!parsed.success) invalid(`Entrada inválida: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "entrada"} (${issue.message})`).join("; ")}.`);
  const input = parsed.data;
  // With series, coloring by "series" is what the series already do.
  for (const layer of input.layers) if (layer.series && layer.encoding.color?.field === "series") delete layer.encoding.color;
  input.layers.forEach((layer, index) => checkShape(layer, index, input.stack));
  if (input.layers.some((layer) => layer.mark === "arc") && input.layers.length > 1) invalid("Una torta va sola, sin otra capa.");
  const account = await session.account();
  const layers = input.layers.map((layer, index) => resolveLayer(session, account, layer, index));
  const total = layers.reduce((sum, layer) => sum + layer.rows.length, 0);
  if (total === 0) invalid("Ninguna fila tiene los campos pedidos. Revisa las rutas con el resultado (por ejemplo COP.sum solo existe en grupos con pesos).");
  if (total > CHART_LIMITS.rows) invalid(`Salen ${total} filas y el máximo es ${CHART_LIMITS.rows}. Agrupa en consultar antes de graficar.`);
  const { kinds, currency } = channelKinds(layers);
  checkKinds(layers, kinds);
  const color = colorPlan(layers, input, account);
  const ordering = orderingOf(layers);
  const oneYear = new Set(ordering.months.map((month) => month.slice(0, 4))).size <= 1;
  const columns = columnsOf(input, layers, kinds);

  const spec = {
    width: "container", height: "container", autosize: { type: "fit", contains: "padding" }, background: "transparent", padding: 4,
    layer: layers.map((resolved, index) => layerSpec(resolved, index, input, kinds, currency, color, columns)),
    config: theme(currency),
  };
  if (JSON.stringify(spec).length > CHART_LIMITS.specBytes) invalid(`La especificación pasa de ${CHART_LIMITS.specBytes / 1000} KB. Usa menos capas o campos.`);
  // Plain JSON only: the compiled output may carry class instances, and it travels to the browser as JSON.
  const compiled = JSON.parse(JSON.stringify(compile(spec as unknown as TopLevelSpec).spec)) as Record<string, unknown>;
  delete compiled.$schema;
  const forbidden = findForbidden(compiled);
  if (forbidden) invalid(`La gráfica no pasó la revisión de seguridad (${forbidden}).`);

  const id = `c${session.charts.size + 1}`;
  const payload: ChartPayload = {
    id, title: input.title, spec: compiled, currency, estimated: layers.some((resolved) => resolved.rows.some((row) => row.estimated)),
    data: Object.fromEntries(layers.map((resolved, index) => [`layer${index}`, dataRows(resolved, input, ordering, oneYear)])),
    table: { columns: columns.list, rows: layers.flatMap((resolved, index) => resolved.rows.map((row) => columns.cell(index, row))) },
  };
  session.charts.set(id, payload);
  return {
    chartId: id, title: input.title, currency,
    layers: layers.map((resolved) => ({ rows: resolved.rows.length, omitted: resolved.omitted })),
    notes: ["La app muestra la gráfica con tu respuesta, con \"Ver datos\" y \"Ampliar\". En el texto da la cifra principal; no repitas todos los valores."],
  };
}

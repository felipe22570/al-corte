import "server-only";

import Decimal from "decimal.js";
import type { AssistantAccount } from "./account";
import { chart } from "./chart";
import type { ChartPayload } from "./chart-safety";
import type { Conversation } from "./conversation";
import { money, monthField } from "./present";
import type { ToolSession } from "./session";

const SPENDING = ["142000", "118500", "176000", "150800", "203200", "164600", "139000", "187400", "212300", "168200", "178900"];
const TODAY_PLAN = ["1640500", "1520300", "1498000", "1210000", "1185500", "980000"];
const WITH_PURCHASE = ["1640500", "1720300", "1698000", "1410000", "1385500", "1180000"];

/**
 * Charts with fictitious data for the gallery (`/diseno`), compiled by Graficar itself: a month-by-month bar chart and
 * "Hoy" against a scenario, with the estimated months marked.
 */
export async function gallerySampleCharts(): Promise<ChartPayload[]> {
  const account = { cards: [{ id: "visa", name: "Visa", bank: "Banco", last4: "1111", color: "card-1" }] } as AssistantAccount;
  const months = (values: string[], start: number, year: number) => values.map((value, index) => ({
    paymentMonth: monthField(`${year}-${String(start + index).padStart(2, "0")}`), total: { COP: money(new Decimal(value), "COP") },
    estimated: start + index > 1,
  }));
  const session: ToolSession = {
    today: "2026-12-05", account: async () => account, nextResultId: () => "r0", charts: new Map(),
    results: new Map<string, unknown>([
      ["r1", { groups: SPENDING.map((value, index) => ({ key: { purchaseMonth: monthField(`2026-${String(index + 1).padStart(2, "0")}`) }, COP: { sum: money(new Decimal(value), "COP") } })) }],
      ["r2", { baseline: { months: months(TODAY_PLAN, 1, 2027) }, scenarios: [{ months: months(WITH_PURCHASE, 1, 2027) }] }],
    ]),
  };
  const bars = await chart(session, {
    title: "Restaurantes · 2026",
    layers: [{ mark: "bar", source: { resultId: "r1", path: "groups" }, encoding: { x: { field: "key.purchaseMonth" }, y: { field: "COP.sum", title: "Gasto" } } }],
  });
  const lines = await chart(session, {
    title: "Pago mínimo con la compra",
    layers: [
      { mark: "line", series: "Hoy", source: { resultId: "r2", path: "baseline.months" }, encoding: { x: { field: "paymentMonth" }, y: { field: "total.COP", title: "Pago" } } },
      { mark: "line", series: "Con la compra", source: { resultId: "r2", path: "scenarios.0.months" }, encoding: { x: { field: "paymentMonth" }, y: { field: "total.COP", title: "Pago" } } },
    ],
  });
  return [session.charts.get(bars.chartId)!, session.charts.get(lines.chartId)!];
}

/** A conversation with fictitious data for the gallery: an answer with its chart, tags and follow-ups, and a failure. */
export async function gallerySampleConversation(): Promise<Conversation> {
  const [bars] = await gallerySampleCharts();
  return {
    nextId: 3,
    turns: [
      {
        id: 1, question: "¿Cuánto he gastado en restaurantes este año?", status: "done", activity: null, draft: "",
        answer: {
          text: "Llevas **$1.840.900** en restaurantes en 2026, por mes de compra. Tu mes más alto fue septiembre, con $212.300.\n\n- Promedio: unos $167.000 al mes\n- Diciembre: $180.000 Estimado",
          followUps: ["¿Y en mercado?", "Grafícalo por tarjeta"], unverified: ["$167.000"],
        },
        consulted: ["Movimientos por fecha de compra", "Categoría Restaurantes"], assumptions: ["Diciembre con el gasto de los últimos meses."],
        engineAssumptions: [], method: { simulations: [], code: [{ input: "print(sum([142000, 118500]))", output: "260500" }] }, charts: [bars!], failure: null,
      },
      {
        id: 2, question: "¿Cuánto pago en marzo con la Visa?", status: "failed", activity: null, draft: "", answer: null,
        consulted: [], assumptions: [], engineAssumptions: [], method: { simulations: [], code: [] }, charts: [], failure: "api_error",
      },
    ],
  };
}

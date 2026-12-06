import { describe, expect, it } from "vitest";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { memoryDataSource } from "../account";
import { chart } from "../chart";
import { findForbidden, type ChartPayload } from "../chart-safety";
import { consult } from "../consult";
import { createToolSession, ToolError, type ToolSession } from "../session";
import { simulate } from "../simulate";

const session = () => createToolSession(memoryDataSource(assistantSnapshot()), ASSISTANT_TODAY);

/** A session with the results the charts read: spending by category, payments by month and card, and a simulation. */
async function prepared() {
  const tools = session();
  const categories = await consult(tools, { dataset: "movements", groupBy: ["category"], filters: { currency: "COP", from: "2026-12-01", to: "2026-12-31" }, sort: { by: "value", dir: "desc" } });
  const byCard = await consult(tools, { dataset: "charges", groupBy: ["paymentMonth", "card"], filters: { paymentMonthFrom: "2027-01", paymentMonthTo: "2027-06" } });
  const dollars = await consult(tools, { dataset: "charges", groupBy: ["paymentMonth"], filters: { currency: "USD", paymentMonthFrom: "2027-01", paymentMonthTo: "2027-06" } });
  const movements = await consult(tools, { dataset: "movements", filters: { from: "2026-12-01", to: "2026-12-31" } });
  const scenario = await simulate(tools, {
    scenarios: [{ name: "Con la compra", facts: [{ type: "purchase", cardId: "card-a", date: "2027-02-10", amount: "2400000", currency: "COP", installments: 12 }] }],
    assumptions: ["Compra con la Visa."], detail: "monthly",
  });
  return { tools, ids: { categories: categories.resultId as string, byCard: byCard.resultId as string, dollars: dollars.resultId as string, movements: movements.resultId as string, scenario: scenario.resultId } };
}

async function draw(tools: ToolSession, input: unknown): Promise<ChartPayload> {
  const result = await chart(tools, input);
  return tools.charts.get(result.chartId)!;
}

async function refused(tools: ToolSession, input: unknown) {
  try {
    await chart(tools, input);
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return { code: (error as ToolError).code, message: (error as ToolError).message };
  }
  throw new Error("La gráfica debía fallar.");
}

/** Every string Vega evaluates as an expression. */
function expressions(spec: unknown): string[] {
  const found: string[] = [];
  const walk = (value: unknown, key: string) => {
    if (typeof value === "string" && ["expr", "signal", "update", "init", "test"].includes(key)) found.push(value);
    else if (Array.isArray(value)) value.forEach((item) => walk(item, key));
    else if (value && typeof value === "object") Object.entries(value).forEach(([name, item]) => walk(item, name));
  };
  walk(spec, "");
  return found;
}

const bar = (resultId: string, extra: Record<string, unknown> = {}) => ({
  title: "Gasto por categoría", layers: [{ mark: "bar", source: { resultId, path: "groups" }, encoding: { x: { field: "key.category" }, y: { field: "COP.sum", title: "Gasto" } }, ...extra }],
});

describe("Graficar: compilación (D79)", () => {
  it("dibuja gasto por categoría con las filas del resultado, sin que el modelo copie cifras", async () => {
    const { tools, ids } = await prepared();
    const result = await chart(tools, bar(ids.categories));
    expect(result).toMatchObject({ chartId: "c1", title: "Gasto por categoría", currency: "COP", layers: [{ rows: 4, omitted: 0 }] });
    const payload = tools.charts.get("c1")!;
    expect(payload.data.layer0![0]).toEqual({ x: "Viajes", x_order: 0, x_label: "Viajes", y: 1200000, y_label: "$1.200.000", est: "Registrado" });
    expect(payload.table.columns).toEqual([{ key: "c0", label: "Categoría", numeric: false }, { key: "c1", label: "Gasto", numeric: true }]);
    expect(payload.table.rows[0]).toEqual({ c0: "Viajes", c1: "$1.200.000" });
    expect(payload.spec.$schema).toBeUndefined();
    expect(findForbidden(payload.spec)).toBeNull();
    // Pesos on the axis with the locale of Colombia; the theme uses tokens, not colors.
    expect(JSON.stringify(payload.spec)).toContain("\"format\":\"$,.0f\"");
    expect(payload.spec.config).toMatchObject({ locale: { number: { decimal: ",", thousands: ".", currency: ["$", ""] } }, axis: { labelColor: "ac:text-3" } });
    expect(JSON.stringify(payload.spec)).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("grafica dólares aparte, con su formato", async () => {
    const { tools, ids } = await prepared();
    const payload = await draw(tools, { title: "Dólares por mes", layers: [{ mark: "line", source: { resultId: ids.dollars, path: "groups" }, encoding: { x: { field: "key.paymentMonth" }, y: { field: "USD.sum" } } }] });
    expect(payload.currency).toBe("USD");
    expect(payload.spec.config).toMatchObject({ locale: { number: { currency: ["US$ ", ""] } } });
    expect(JSON.stringify(payload.spec)).toContain("\"format\":\"$,.2~f\"");
    expect(payload.data.layer0!.map((row) => row.x)).toEqual(["ene", "feb", "mar", "abr", "may", "jun"]);
    expect(payload.data.layer0![0]).toMatchObject({ x_label: "Enero 2027", y_label: expect.stringMatching(/^US\$ /) });
  });

  it("colorea cada tarjeta con su color de identidad y apila o agrupa las barras", async () => {
    const { tools, ids } = await prepared();
    const input = (stack: string | null) => ({
      title: "Pagos por tarjeta", stack,
      layers: [{ mark: "bar", source: { resultId: ids.byCard, path: "groups" }, encoding: { x: { field: "key.paymentMonth" }, y: { field: "COP.sum" }, color: { field: "key.card", title: "Tarjeta" } } }],
    });
    const stacked = await draw(tools, input("stacked"));
    const scale = (stacked.spec.scales as Array<Record<string, unknown>>).find((item) => item.name === "color")!;
    expect(scale).toMatchObject({ domain: ["Visa ficticia ···· 1111", "Mastercard ficticia ···· 2222", "Tarjeta archivada ···· 3333"], range: ["ac:card-3", "ac:card-2", "ac:card-6"] });
    // Card names never end up inside an expression: the stack follows the result's order.
    for (const expression of expressions(stacked.spec)) expect(expression).not.toMatch(/ficticia|archivada/);
    expect(JSON.stringify(stacked.spec)).toContain("\"type\":\"stack\"");
    const grouped = await draw(tools, input("grouped"));
    expect(JSON.stringify(grouped.spec)).not.toContain("\"type\":\"stack\"");
    expect(JSON.stringify(grouped.spec)).toContain("xOffset");
  });

  it("compara Hoy y un escenario en dos capas, con lo estimado punteado y unido", async () => {
    const { tools, ids } = await prepared();
    const layer = (series: string, path: string) => ({ mark: "line", series, source: { resultId: ids.scenario, path }, encoding: { x: { field: "paymentMonth" }, y: { field: "total.COP", title: "Pago mínimo" }, color: { field: "series" } } });
    const payload = await draw(tools, { title: "Pago mínimo con la compra", layers: [layer("Hoy", "baseline.months"), layer("Con la compra", "scenarios.0.months")] });
    const scale = (payload.spec.scales as Array<Record<string, unknown>>).find((item) => item.name === "color")!;
    expect(scale).toMatchObject({ domain: ["Hoy", "Con la compra"], range: ["ac:dashed", "ac:primary"] });
    expect(JSON.stringify(payload.spec)).toContain("strokeDash");
    const rows = payload.data.layer0!;
    const recorded = rows.filter((row) => row.est === "Registrado");
    // The last recorded month repeats as estimated, so the dashed line starts where the solid one ends.
    expect(rows.filter((row) => row.x === recorded.at(-1)!.x).map((row) => row.est)).toEqual(["Registrado", "Estimado"]);
    expect(payload.table.columns.map((column) => column.label)).toEqual(["Serie", "Mes de pago", "Pago mínimo", "Estado"]);
    expect(payload.table.rows.length).toBe(payload.data.layer0!.length - 1 + payload.data.layer1!.length - 1);
  });

  it("abre una lista anidada y agrupa fechas en el tiempo", async () => {
    const { tools, ids } = await prepared();
    const nested = await draw(tools, {
      title: "Deuda por tarjeta", layers: [{ mark: "area", source: { resultId: ids.scenario, path: "scenarios.0.months", unnest: "byCard" },
        encoding: { x: { field: "parent.paymentMonth", timeUnit: "yearmonth" }, y: { field: "debtAfterCutoff.COP" }, color: { field: "card" } } }],
    });
    expect(nested.data.layer0![0]).toMatchObject({ x: expect.stringMatching(/^\d{4}-\d{2}-01$/), color: expect.stringContaining("ficticia") });
    expect(JSON.stringify(nested.spec)).toContain("utc");
    const pesos = await consult(tools, { dataset: "movements", filters: { currency: "COP", from: "2026-12-01", to: "2026-12-31" } });
    const daily = await draw(tools, {
      title: "Compras de diciembre", layers: [{ mark: "point", source: { resultId: pesos.resultId as string, path: "rows" },
        encoding: { x: { field: "date", timeUnit: "yearmonthdate" }, y: { field: "amount" }, tooltip: [{ field: "merchant", title: "Comercio" }, { field: "installments" }] } }],
    });
    expect(daily.currency).toBe("COP");
    expect(daily.table.columns.map((column) => column.label)).toEqual(["Fecha", "Valor", "Comercio", "Cuotas"]);
  });

  it("dibuja torta, reglas, texto y puntos por fecha", async () => {
    const { tools, ids } = await prepared();
    const pie = await draw(tools, { title: "Gasto por categoría", layers: [{ mark: "arc", source: { resultId: ids.categories, path: "groups" }, encoding: { theta: { field: "COP.sum" }, color: { field: "key.category" } } }] });
    expect((pie.spec.marks as Array<{ type: string }>)[0]!.type).toBe("arc");
    expect(pie.table.columns.map((column) => column.label)).toEqual(["Total", "Categoría"]);
    const withRule = await draw(tools, {
      title: "Gasto y promedio",
      layers: [bar(ids.categories).layers[0], { mark: "rule", source: { resultId: ids.categories, path: "groups" }, encoding: { y: { field: "COP.sum" } } }],
    });
    expect((withRule.spec.marks as unknown[]).length).toBeGreaterThanOrEqual(2);
    const labels = await draw(tools, { title: "Gasto con etiquetas", layers: [bar(ids.categories).layers[0], { mark: "text", source: { resultId: ids.categories, path: "groups" }, encoding: { x: { field: "key.category" }, y: { field: "COP.sum" }, text: { field: "COP.sum" } } }] });
    expect(labels.data.layer1![0]).toMatchObject({ text_label: "$1.200.000" });
    const sorted = await draw(tools, bar(ids.categories, { encoding: { x: { field: "key.category", sort: "value-descending" }, y: { field: "COP.sum" } } }));
    expect(JSON.stringify(sorted.spec)).toContain("\"order\":\"descending\"");
    const counts = await draw(tools, bar(ids.categories, { encoding: { x: { field: "key.category", sort: "descending" }, y: { field: "COP.count", title: "Compras" }, xOffset: { field: "key.category" } } }));
    expect(counts.currency).toBeNull();
    expect(counts.data.layer0![0]).toMatchObject({ y_label: "1" });
  });
});

describe("Graficar: lo que rechaza (D79)", () => {
  it("rechaza URL, imágenes, enlaces, expresiones, transformaciones, parámetros y selecciones en cualquier nivel", async () => {
    const { tools, ids } = await prepared();
    const base = bar(ids.categories);
    const layer = base.layers[0]!;
    const attempts: unknown[] = [
      { ...base, layers: [{ ...layer, source: { ...layer.source, url: "https://x.test/data.json" } }] },
      { ...base, data: { url: "https://x.test/data.json" } },
      { ...base, layers: [{ ...layer, mark: "image" }] },
      { ...base, layers: [{ ...layer, encoding: { ...layer.encoding, href: { field: "key.category" } } }] },
      { ...base, layers: [{ ...layer, encoding: { ...layer.encoding, url: { field: "key.category" } } }] },
      { ...base, layers: [{ ...layer, transform: [{ calculate: "datum.x * 2", as: "y" }] }] },
      { ...base, layers: [{ ...layer, transform: [{ filter: "datum.y > 0" }] }] },
      { ...base, params: [{ name: "p", select: "interval" }] },
      { ...base, layers: [{ ...layer, selection: { brush: { type: "interval" } } }] },
      { ...base, layers: [{ ...layer, encoding: { ...layer.encoding, x: { field: "key.category", signal: "alert(1)" } } }] },
      { ...base, layers: [{ ...layer, encoding: { ...layer.encoding, y: { field: "COP.sum", title: { expr: "alert(1)" } } } }] },
      { ...base, title: { signal: "alert(1)" } },
      { ...base, datasets: { a: [] } },
      { ...base, usermeta: { embedOptions: { loader: {} } } },
      { ...base, config: { background: "red" } },
      { ...base, $schema: "https://x.test/schema.json" },
    ];
    for (const attempt of attempts) expect((await refused(tools, attempt)).code, JSON.stringify(attempt).slice(0, 120)).toBe("invalid_chart");
  });

  it("rechaza títulos con comillas, llaves, barras invertidas o enlaces", async () => {
    const { tools, ids } = await prepared();
    for (const title of ["Gasto\"});alert(1)//", "Gasto {x}", "Gasto \\u0022", "Mira https://x.test", "Ver www.x.test", "<img src=x>"]) {
      expect((await refused(tools, { ...bar(ids.categories), title })).message).toContain("sin comillas");
    }
    const axis = bar(ids.categories, { encoding: { x: { field: "key.category" }, y: { field: "COP.sum", title: "a'b" } } });
    expect((await refused(tools, axis)).code).toBe("invalid_chart");
  });

  it("rechaza una especificación demasiado grande, demasiadas filas y campos que no están en el resultado", async () => {
    const { tools, ids } = await prepared();
    expect((await refused(tools, { ...bar(ids.categories), padding: "x".repeat(21_000) })).message).toContain("20 KB");
    expect((await refused(tools, bar(ids.categories, { encoding: { x: { field: "key.category" }, y: { field: "USD.sum" } } }))).message).toContain("Ninguna fila");
    expect((await refused(tools, bar(ids.categories, { source: { resultId: ids.categories, path: "groups.0.key" } }))).message).toContain("no es una lista");
    expect((await refused(tools, bar(ids.categories, { source: { resultId: ids.categories, path: "groups", unnest: "nada" } }))).message).toContain("nada no es una lista");
    expect((await refused(tools, bar(ids.categories, { encoding: { x: { field: "constructor" }, y: { field: "COP.sum" } } }))).message).toContain("Ninguna fila");
    expect((await refused(tools, bar(ids.categories, { encoding: { x: { field: "key" }, y: { field: "COP.sum" } } }))).message).toContain("no es un valor");
    const many = session();
    many.results.set("r1", { rows: Array.from({ length: 501 }, (_, index) => ({ n: index, amount: { amount: "1.00", display: "$1" } })) });
    expect((await refused(many, { title: "Muchas", layers: [{ mark: "point", source: { resultId: "r1", path: "rows" }, encoding: { x: { field: "n" }, y: { field: "amount" } } }] })).message).toContain("501 filas");
  });

  it("rechaza un resultado de otro turno", async () => {
    const { ids } = await prepared();
    expect(await refused(session(), bar(ids.categories))).toEqual({ code: "unknown_id", message: "No existe el resultado r1 en este turno. Usa el resultId de una consulta o simulación de este turno." });
  });

  it("nunca pone pesos y dólares en la misma gráfica (D33)", async () => {
    const { tools, ids } = await prepared();
    const mixed = { title: "Compras", layers: [{ mark: "point", source: { resultId: ids.movements, path: "rows" }, encoding: { x: { field: "date" }, y: { field: "amount" } } }] };
    const movements = tools.results.get(ids.movements) as { rows: Array<{ amount: { display: string } }> };
    expect(movements.rows.some((row) => row.amount.display.startsWith("US$"))).toBe(true);
    expect((await refused(tools, mixed)).message).toContain("mezcla pesos y dólares");
    const twoLayers = { title: "Pesos y dólares", layers: [bar(ids.categories).layers[0], { mark: "line", source: { resultId: ids.dollars, path: "groups" }, encoding: { x: { field: "key.paymentMonth" }, y: { field: "USD.sum" } } }] };
    expect((await refused(tools, twoLayers)).message).toMatch(/mezcla/);
  });

  it("explica las formas que no aplican", async () => {
    const { tools, ids } = await prepared();
    const cases: Array<[unknown, string]> = [
      [{ title: "T", layers: [{ mark: "arc", source: { resultId: ids.categories, path: "groups" }, encoding: { x: { field: "key.category" }, theta: { field: "COP.sum" } } }] }, "sin x ni y"],
      [bar(ids.categories, { encoding: { x: { field: "key.category" }, y: { field: "COP.sum" }, theta: { field: "COP.sum" } } }), "theta solo aplica"],
      [bar(ids.categories, { encoding: { x: { field: "key.category" } } }), "indica x y y"],
      [{ title: "T", layers: [{ mark: "rule", source: { resultId: ids.categories, path: "groups" }, encoding: {} }] }, "indica x o y"],
      [bar(ids.categories, { mark: "text" }), "el canal text"],
      [bar(ids.categories, { mark: "line", encoding: { x: { field: "key.category" }, y: { field: "COP.sum" }, xOffset: { field: "key.category" } } }), "xOffset solo aplica"],
      [{ ...bar(ids.categories), stack: "grouped" }, "necesitan color"],
      [bar(ids.categories, { series: "Hoy", encoding: { x: { field: "key.category" }, y: { field: "COP.sum" }, color: { field: "key.category" } } }), "series o color"],
      [{ title: "T", layers: [{ mark: "arc", source: { resultId: ids.categories, path: "groups" }, encoding: { theta: { field: "COP.sum" } } }, bar(ids.categories).layers[0]] }, "Una torta va sola"],
      [bar(ids.categories, { encoding: { x: { field: "key.category" }, y: { field: "key.category" } } }), "debe ser un monto"],
      [bar(ids.categories, { encoding: { x: { field: "key.category" }, y: { field: "COP.sum" }, color: { field: "COP.sum" } } }), "no por un monto"],
      [{ title: "T", layers: [{ mark: "arc", source: { resultId: ids.categories, path: "groups" }, encoding: { theta: { field: "key.category" } } }] }, "theta necesita"],
      [bar(ids.categories, { encoding: { x: { field: "key.category", timeUnit: "month" }, y: { field: "COP.sum" } } }), "timeUnit solo aplica"],
      [{ title: "T", layers: [bar(ids.categories).layers[0], { mark: "line", source: { resultId: ids.byCard, path: "groups" }, encoding: { x: { field: "key.paymentMonth" }, y: { field: "COP.sum" } } }] }, "mezcla tipos"],
      [{ title: "T", layers: [{ ...bar(ids.categories).layers[0], series: "A" }, { ...bar(ids.categories).layers[0] }] }, "la otra también"],
      [{ title: "T", layers: [{ ...bar(ids.categories).layers[0], series: "A" }, { ...bar(ids.categories).layers[0], series: "A" }] }, "nombres distintos"],
    ];
    for (const [input, message] of cases) expect((await refused(tools, input)).message, message).toContain(message);
    const crowded = session();
    crowded.results.set("r1", { groups: Array.from({ length: 7 }, (_, index) => ({ key: { category: { id: `k${index}`, name: `Categoría ${index}` } }, COP: { sum: { amount: "10.00", display: "$10" } } })) });
    expect((await refused(crowded, { title: "T", layers: [{ mark: "bar", source: { resultId: "r1", path: "groups" }, encoding: { x: { field: "key.category" }, y: { field: "COP.sum" }, color: { field: "key.category" } } }] })).message).toContain("7 colores");
  });

  it("lee el valor completo cuando la ruta llega a su monto o a su texto", async () => {
    const { tools, ids } = await prepared();
    const payload = await draw(tools, { title: "Pagos", layers: [{ mark: "bar", source: { resultId: ids.dollars, path: "groups" }, encoding: { x: { field: "key.paymentMonth.display" }, y: { field: "USD.sum.amount" }, tooltip: [{ field: "USD.sum.display" }] } }] });
    expect(payload.data.layer0![0]).toMatchObject({ x: "ene", x_order: 0, y_label: expect.stringMatching(/^US\$ /), tip0: expect.stringMatching(/^US\$ /) });
    expect(payload.currency).toBe("USD");
    const tools2 = session();
    tools2.results.set("r1", { rows: [{ a: { name: 1 }, n: 1 }] });
    // A leaf of something that is not a presented value is read as it is: here a number.
    const plain = await draw(tools2, { title: "T", layers: [{ mark: "bar", source: { resultId: "r1", path: "rows" }, encoding: { x: { field: "a.name" }, y: { field: "n" } } }] });
    expect(plain.data.layer0![0]).toMatchObject({ x: 1 });
  });

  it("lee números, textos y sí o no del resultado, y omite las filas sin el campo", async () => {
    const tools = session();
    tools.results.set("r1", { rows: [{ name: "A", n: 2, ok: true }, { name: "B", n: 3, ok: false }, { name: "C" }] });
    const result = await chart(tools, { title: "Mixto", layers: [{ mark: "bar", source: { resultId: "r1", path: "rows" }, encoding: { x: { field: "name" }, y: { field: "n" }, color: { field: "ok" } } }] });
    expect(result.layers).toEqual([{ rows: 2, omitted: 1 }]);
    expect(tools.charts.get(result.chartId)!.data.layer0!.map((row) => row.color)).toEqual(["Sí", "No"]);
    tools.results.set("r2", { rows: [{ when: { date: "2027-01-05", display: "5 ene" }, n: 1 }, { when: { date: "2027-01-02", display: "2 ene" }, n: 2 }] });
    const dates = await chart(tools, { title: "Fechas", layers: [{ mark: "bar", source: { resultId: "r2", path: "rows" }, encoding: { x: { field: "when" }, y: { field: "n" } } }] });
    expect(tools.charts.get(dates.chartId)!.data.layer0!.map((row) => [row.x, row.x_order])).toEqual([["5 ene", 1], ["2 ene", 0]]);
    tools.results.set("r3", { rows: [{ name: "A", n: 1, unknown: [1] }] });
    expect((await refused(tools, { title: "T", layers: [{ mark: "bar", source: { resultId: "r3", path: "rows" }, encoding: { x: { field: "name" }, y: { field: "n" }, tooltip: [{ field: "unknown" }] } }] })).message).toContain("no es un valor");
  });
});

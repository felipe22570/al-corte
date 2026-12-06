import { describe, expect, it } from "vitest";
import { applyPalette, CHART_TOKENS, findForbidden, isPalette, isRenderMessage, isSafeText, safeLabel, type ChartPalette } from "../chart-safety";

const palette = Object.fromEntries(CHART_TOKENS.map((name, index) => [name, `#${String(index).padStart(6, "0")}`])) as ChartPalette;
const message = (extra: Record<string, unknown> = {}) => ({
  type: "render", spec: { marks: [] }, data: { layer0: [{ x: "ene", y: 1 }] }, palette, height: 180, colorScheme: "dark", fonts: [], ...extra,
});

describe("revisión de la especificación compilada (D79)", () => {
  it("encuentra URL, enlaces, imágenes, datos en línea y parámetros en cualquier nivel", () => {
    expect(findForbidden({ data: [{ name: "a", url: "https://x.test" }] })).toBe("spec.data[0].url");
    expect(findForbidden({ marks: [{ type: "group", marks: [{ type: "image" }] }] })).toBe("spec.marks[0].marks[0].type");
    expect(findForbidden({ marks: [{ encode: { update: { href: { value: "https://x.test" } } } }] })).toBe("spec.marks[0].encode.update.href");
    expect(findForbidden({ data: [{ name: "a", values: [1] }] })).toBe("spec.data[0].values");
    expect(findForbidden({ usermeta: {} })).toBe("spec.usermeta");
    expect(findForbidden({ signals: [{ name: "s", bind: { input: "range" } }] })).toBe("spec.signals[0].bind");
    // Tick values of an axis are not data.
    expect(findForbidden({ axes: [{ values: [1, 2] }], marks: [{ type: "rect" }] })).toBeNull();
  });
});

describe("tema y textos", () => {
  it("cambia los tokens por los colores del tema y deja lo demás igual", () => {
    expect(applyPalette({ fill: "ac:card-3", range: ["ac:dashed", "ac:primary"], n: 1, ok: true, none: null, text: "Hoy" }, palette))
      .toEqual({ fill: palette["card-3"], range: [palette.dashed, palette.primary], n: 1, ok: true, none: null, text: "Hoy" });
    expect(() => applyPalette({ fill: "ac:rojo" }, palette)).toThrow("Token desconocido: rojo");
  });

  it("acepta solo paletas completas de colores", () => {
    expect(isPalette(palette)).toBe(true);
    expect(isPalette({ ...palette, scrim: undefined, primary: "rgb(61 190 139)" })).toBe(true);
    expect(isPalette({ ...palette, primary: "url(https://x.test)" })).toBe(false);
    expect(isPalette({ ...palette, text: undefined })).toBe(false);
    expect(isPalette(null)).toBe(false);
  });

  it("deja texto simple y limpia los nombres de las tarjetas", () => {
    expect(isSafeText("Pago mínimo · 2027 (estimado)")).toBe(true);
    expect(isSafeText("a\"b")).toBe(false);
    expect(isSafeText("ver https://x.test")).toBe(false);
    expect(safeLabel("Visa \"Oro\" {1} ···· 1111")).toBe("Visa Oro 1 ···· 1111");
    expect(safeLabel("\"\"")).toBe("Sin nombre");
  });
});

describe("mensaje para la página aislada", () => {
  it("acepta solo un mensaje de dibujo completo y dentro de los límites", () => {
    expect(isRenderMessage(message())).toBe(true);
    expect(isRenderMessage(message({ fonts: [{ family: "Inter", weight: "400 600", data: new ArrayBuffer(8) }] }))).toBe(true);
    const invalid = [
      null, "render", message({ type: "otro" }), message({ palette: { ...palette, text: "javascript:x" } }), message({ colorScheme: "azul" }),
      message({ height: 10 }), message({ height: Number.NaN }), message({ spec: [] }), message({ spec: null }), message({ data: null }),
      message({ data: { otro: [] } }), message({ data: { layer0: {} } }), message({ data: { layer0: [{ x: { y: 1 } }] } }), message({ data: { layer0: [null] } }),
      message({ data: { layer0: Array.from({ length: 501 }, () => ({ x: 1 })) } }), message({ fonts: "Inter" }),
      message({ fonts: Array.from({ length: 9 }, () => ({ family: "Inter", weight: "400", data: new ArrayBuffer(1) })) }),
      message({ fonts: [{ family: "Inter\"", weight: "400", data: new ArrayBuffer(1) }] }), message({ fonts: [{ family: "Inter", weight: "bold", data: new ArrayBuffer(1) }] }),
      message({ fonts: [{ family: "Inter", weight: "400", data: "AAAA" }] }), message({ fonts: [{ family: "Inter", weight: "400", data: new ArrayBuffer(400_001) }] }),
    ];
    for (const item of invalid) expect(isRenderMessage(item), JSON.stringify(item)?.slice(0, 80)).toBe(false);
  });
});

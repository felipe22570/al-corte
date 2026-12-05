import { describe, expect, it } from "vitest";
import { sanitizeAnswer, splitFollowUps } from "../answer";
import { figureSources, unverifiedFigures } from "../verify-figures";

describe("formato de la respuesta (D82)", () => {
  it("conserva negrita y listas", () => {
    expect(sanitizeAnswer("Pagas **$1.760.345** en febrero.\n\n- Visa: **$1.376.545**\n* Mastercard\n+ Archivada\n1. Primero")).toBe(
      "Pagas **$1.760.345** en febrero.\n\n- Visa: **$1.376.545**\n- Mastercard\n- Archivada\n1. Primero",
    );
  });

  it("quita enlaces, imágenes, HTML, código, títulos, citas y cursivas", () => {
    const input = [
      "## Resumen", "> cita", "Mira [esta página](https://malo.test) o https://otra.test y www.tercera.test.", "![gráfica](https://x.test/a.png)",
      "<script>alert(1)</script><b>negrita html</b> <!-- nota --> <https://auto.test>", "```python", "print(1)", "```", "Usa `código` y *cursiva* y _otra_ pero no snake_case.",
      "", "", "", "Fin.",
    ].join("\n");
    expect(sanitizeAnswer(input)).toBe([
      "Resumen", "cita", "Mira esta página o  y", "", "alert(1)negrita html", "", "print(1)", "", "Usa código y cursiva y otra pero no snake_case.", "", "Fin.",
    ].join("\n"));
  });
});

describe("preguntas de seguimiento", () => {
  it("separa hasta dos preguntas después del encabezado", () => {
    expect(splitFollowUps("Respuesta.\n\n**Preguntas sugeridas:**\n- ¿Una?\n2) ¿Dos?\n- ¿Tres?")).toEqual({ body: "Respuesta.", followUps: ["¿Una?", "¿Dos?"] });
    expect(splitFollowUps("Solo respuesta.\n")).toEqual({ body: "Solo respuesta.", followUps: [] });
  });
});

describe("verificación de cifras (D77)", () => {
  const sources = figureSources([
    { minimum: { amount: "1376545.16", display: "$1.376.545" }, usd: { amount: "7.17", display: "US$ 7,17" }, utilization: "21%", rate: { display: "26,82% E.A." },
      cutoff: { date: "2027-01-15" }, count: 12, debt: { amount: "-30000.00" }, big: { amount: "3600000.00" } },
  ], ["{\"promedio\": \"1250000.50\", \"cambio\": 0.125}"]);

  it("acepta cifras que salen de un resultado o del código, con el redondeo con que se muestran", () => {
    expect(unverifiedFigures(
      "Pagas $1.376.545 y US$ 7,17; uso del 21 % y tasa de 26,82%. Corte el 15 ene o el 15 de enero. Promedio $1.250.001 y cambio de 12,5%. "
      + "Saldo a favor de -$30.000. Son $3,6 M o 3.600 mil... también $3.600 mil.", sources,
    )).toEqual([]);
  });

  it("marca montos, porcentajes y fechas que no aparecen", () => {
    expect(unverifiedFigures("Pagas $1.376.546, US$ 7,18 y $2 M; el 40 % vence el 16 ene o el 3 de marzo. En febrero pagas menos.", sources))
      .toEqual(["$1.376.546", "US$ 7,18", "$2 M", "40 %", "16 ene", "3 de marzo"]);
  });

  it("acepta un monto sin separador de miles", () => {
    expect(unverifiedFigures("Son $12 y US$ 7,17.", figureSources([{ value: 12 }], []))).toEqual(["US$ 7,17"]);
  });
});

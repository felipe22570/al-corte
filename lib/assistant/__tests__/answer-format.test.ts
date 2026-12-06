import { describe, expect, it } from "vitest";
import { parseAnswer, parseInline, plainAnswer } from "../answer-format";

describe("formato de la respuesta (D82)", () => {
  it("separa negrita, montos, Estimado y cifras sin verificar", () => {
    expect(parseInline("Pagas **$1.640.500 y US$ 9,00**. Estimado: $45.900 o -$1.081.100 el 10 feb.", ["-$1.081.100", "10 feb"])).toEqual([
      { kind: "text", text: "Pagas ", bold: false },
      { kind: "amount", text: "$1.640.500", bold: true }, { kind: "text", text: " y ", bold: true }, { kind: "amount", text: "US$ 9,00", bold: true },
      { kind: "text", text: ". ", bold: false }, { kind: "estimated" }, { kind: "text", text: ": ", bold: false },
      { kind: "amount", text: "$45.900", bold: false }, { kind: "text", text: " o ", bold: false },
      { kind: "amount", text: "-$1.081.100", bold: false }, { kind: "unverified" }, { kind: "text", text: " el ", bold: false },
      { kind: "text", text: "10 feb", bold: false }, { kind: "unverified" }, { kind: "text", text: ".", bold: false },
    ]);
    // "estimado" in a sentence stays text; only the tag word becomes the tag.
    expect(parseInline("es un valor estimado")).toEqual([{ kind: "text", text: "es un valor estimado", bold: false }]);
    expect(parseInline("a ** b")).toEqual([{ kind: "text", text: "a  b", bold: false }]);
  });

  it("arma párrafos y listas con viñetas o numeradas", () => {
    expect(parseAnswer("Primero.\nSigue.\n\n- Uno\n- Dos\n1. A\n2. B\nFinal.")).toEqual([
      { kind: "paragraph", content: [{ kind: "text", text: "Primero. Sigue.", bold: false }] },
      { kind: "list", ordered: false, items: [[{ kind: "text", text: "Uno", bold: false }], [{ kind: "text", text: "Dos", bold: false }]] },
      { kind: "list", ordered: true, items: [[{ kind: "text", text: "A", bold: false }], [{ kind: "text", text: "B", bold: false }]] },
      { kind: "paragraph", content: [{ kind: "text", text: "Final.", bold: false }] },
    ]);
    expect(parseAnswer("Texto\n- uno")[1]).toMatchObject({ kind: "list" });
  });

  it("nunca deja enlaces, imágenes, HTML ni código", () => {
    const blocks = parseAnswer("Mira [esto](https://x.test) ![a](https://x.test/a.png) <script>alert(1)</script> <b>hola</b> `code` www.x.test");
    const text = JSON.stringify(blocks);
    expect(text).not.toMatch(/https?:|<script|<b>|!\[|`|www\./);
    expect(text).toContain("esto");
  });

  it("da la respuesta en texto plano para el lector de pantalla", () => {
    expect(plainAnswer("Pagas **$100**.\n\n- Visa: $50\n- Mastercard: $50")).toBe("Pagas $100. Visa: $50 Mastercard: $50");
  });
});

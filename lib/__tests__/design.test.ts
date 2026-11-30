import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alCorteThemeColors } from "@/lib/brand";
import { lintSource } from "../../scripts/check-design.mjs";

const css = readFileSync("app/globals.css", "utf8");
function tokens(selector: string): Record<string, string> {
  const block = css.match(new RegExp(`${selector}\\s*\\{([^}]+)\\}`))?.[1] ?? "";
  return Object.fromEntries([...block.matchAll(/--ac-([\w-]+):\s*(#[\da-f]{6})\s*;/gi)].map((match) => [match[1]!, match[2]!]));
}
function luminance(hex: string) {
  const values = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0]! + 0.05) / (values[1]! + 0.05);
}

describe("design tokens (DESIGN.md)", () => {
  const themes = { dark: tokens('\\[data-ui-theme="dark"\\]'), light: tokens('\\[data-ui-theme="light"\\]') };

  it("keeps the values of DESIGN.md in both themes", () => {
    expect(themes.dark).toMatchObject({ ground: "#0d1014", surface: "#151a21", text: "#f3f5f8", primary: "#3dbe8b", "card-1": "#5b9dff" });
    expect(themes.light).toMatchObject({ ground: "#eef1f4", surface: "#ffffff", text: "#121820", primary: "#0f6b4f", "card-1": "#2f6fdb" });
    // Plan 54: blocks inside a white panel are a soft gray in the light theme; the main block inverts instead.
    expect(themes.light["surface-raised"]).toBe("#f3f5f8");
    // The light scrim is the text color at 50 % (rgb with alpha), so it is not a plain hex value.
    expect(Object.keys(themes.dark).filter((key) => key !== "scrim").sort()).toEqual(Object.keys(themes.light).sort());
    expect(css).toContain("--ac-scrim: rgb(18 24 32 / 0.5);");
    // The browser bar takes the page background of each theme.
    expect(alCorteThemeColors).toEqual({ light: themes.light.ground, dark: themes.dark.ground });
  });

  it("gives text a contrast of at least 4.5:1 on every surface where it is used, in both themes", () => {
    const pairs: Array<[string, string]> = [
      ...["text", "text-2", "text-3"].flatMap((text) => ["ground", "surface", "surface-raised"].map((background): [string, string] => [text, background])),
      ["text", "track"], ["text-2", "track"],
      ["on-primary", "primary"], ["primary", "primary-soft"], ["primary", "ground"], ["primary", "surface"], ["primary", "surface-raised"],
      ["warning", "warning-soft"], ["danger", "danger-soft"], ["danger", "ground"], ["danger", "surface"], ["ground", "text"],
      ["warning", "surface"], ["warning", "surface-raised"], ["danger", "surface-raised"],
    ];
    for (const [name, theme] of Object.entries(themes)) {
      for (const [text, background] of pairs) expect(contrast(theme[text]!, theme[background]!), `${name}: ${text} sobre ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("inverts the main block and gives every control a 44 px touch area on touch screens (plan 54)", () => {
    // The dark variant also applies inside an inverted block, so its own dark styles keep working on the light theme.
    expect(css).toContain('@custom-variant dark (&:is(.dark *, [data-ui-theme="dark"], [data-ui-theme="dark"] *));');
    const touch = css.match(/@media \(pointer: coarse\) \{([\s\S]+?)\n  \}\n/)?.[1] ?? "";
    expect(touch).toContain("width: max(100%, 44px);");
    expect(touch).toContain("height: max(100%, 44px);");
    expect(touch).toMatch(/:is\(a, button, summary, label:has\(> input\), \[role="radio"\], \[role="switch"\]\)::after/);
    // Inside the base layer, so position utilities (fixed, absolute) still win.
    expect(css.indexOf("@media (pointer: coarse)")).toBeGreaterThan(css.indexOf("@layer base {"));
  });

  it("uses Tailwind without its default scales, scanning only the app", () => {
    expect(css).toMatch(/@theme inline\s*\{\s*\/\*[^*]*\*\/\s*--\*: initial;/);
    expect(css).toContain('@import "tailwindcss" source(none);');
    expect(css).not.toMatch(/data-ui="v2"|--v2-|ui:/);
  });
});

describe("design lint", () => {
  const problems = (source: string, path = "components/example.tsx") => (lintSource(path, source) as Array<{ rule: string }>).map((problem) => problem.rule);

  it("accepts the app's tokens and routes", () => {
    expect(problems(`import { appRoutes } from "@/lib/routes";\nexport const a = <input type="hidden" role="switch" className="flex bg-surface text-support rounded-panel md:hidden [&_a]:text-danger" href={appRoutes.home} />;`)).toEqual([]);
    expect(problems(`const label = "Compra internacional";`)).toEqual([]);
  });

  it("rejects colors, default scales, shadows and hand-written /v2 links", () => {
    expect(problems(`const color = "#3DBE8B";`)).toEqual(["color literal"]);
    expect(problems(`const a = <div className="bg-[red]" />;`)).toEqual(["valor arbitrario de color o sombra"]);
    expect(problems(`const a = <div className="md:shadow-lg" />;`)).toEqual(["sombra no permitida"]);
    expect(problems(`const a = <div className="hover:bg-blue-500" />;`)).toEqual(["color de la paleta de Tailwind"]);
    expect(problems(`const a = <div className="text-sm" />;`)).toEqual(["tamaño de texto fuera de escala"]);
    expect(problems(`const a = <div className="rounded-lg" />;`)).toEqual(["radio fuera de escala"]);
    expect(problems(`const href = "/v2/tarjetas";`)).toEqual(["ruta /v2 escrita a mano: usa appRoutes de lib/routes.ts"]);
    expect(problems(`// design-allow: example\nconst color = "#fff";`)).toEqual([]);
  });
});

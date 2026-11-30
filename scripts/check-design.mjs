// Design rules of Al Corte (DESIGN.md): app/ and components/ use only the tokens of app/globals.css. Tailwind's default
// scales are turned off there (`--*: initial`), so a default class would silently render nothing: this lint names it.
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIRS = ["app", "components"];
const escape = /design-allow:\s*\S/;
const variants = String.raw`(?:[\w-]+:|\[[^\]]+\]:)*`;

const rules = [
  ["color literal", /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch)\(/i],
  ["emoji", /\p{Extended_Pictographic}/u],
  ["ruta /v2 escrita a mano: usa appRoutes de lib/routes.ts", /["'`]\/v2(?:[/"'`?#]|$)/],
  ["valor arbitrario de color o sombra", new RegExp(String.raw`(?<![\w-])${variants}(?:bg|text|border|fill|stroke|outline|ring|decoration|accent|from|via|to|shadow)-\[`)],
  ["sombra no permitida", new RegExp(String.raw`(?<![\w-])${variants}shadow(?:-[\w/]+)?(?![\w-])`)],
  ["color de la paleta de Tailwind", new RegExp(String.raw`(?<![\w-])${variants}(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|accent)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)(?:-\d+)?(?![\w-])`)],
  ["tamaño de texto fuera de escala", new RegExp(String.raw`(?<![\w-])${variants}text-(?:xs|sm|base|lg|[2-9]?xl)(?![\w-])`)],
  ["radio fuera de escala", new RegExp(String.raw`(?<![\w-])${variants}rounded(?:-[trblse]{1,2})?-(?:none|xs|sm|md|lg|[2-4]?xl)(?![\w-])`)],
];

/** Problems of one source file: rule name and line. A line after `design-allow: reason` is skipped. */
export function lintSource(path, source) {
  const problems = [];
  const lines = source.split("\n");
  lines.forEach((line, index) => {
    if (index > 0 && escape.test(lines[index - 1])) return;
    for (const [rule, pattern] of rules) if (pattern.test(line)) problems.push({ path, line: index + 1, rule });
  });
  return problems;
}

async function files(directory) {
  const result = [];
  for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (/\.(tsx|ts|jsx|js|mjs)$/.test(entry.name)) result.push(path.split(sep).join("/"));
  }
  return result;
}

export async function lintProject() {
  const problems = [];
  for (const directory of DIRS) {
    for (const path of await files(directory)) {
      if (/__tests__\/|\.test\.tsx?$/.test(path)) continue;
      problems.push(...lintSource(path, await readFile(resolve(root, path), "utf8")));
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = await lintProject();
  for (const problem of problems) console.error(`${problem.path}:${problem.line}: ${problem.rule}`);
  if (problems.length) process.exitCode = 1;
}

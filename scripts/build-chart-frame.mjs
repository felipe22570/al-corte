// Bundles the sandboxed chart page (step 61, D79): Vega, its expression interpreter and lib/assistant/chart-frame.ts in
// one IIFE served from public/assistant-chart/. Vega 6 ships ESM with bare imports, and the page has no import map, no
// inline scripts and no `unsafe-eval`. Runs before `next dev` and `next build`; the output is not committed.
import { build } from "esbuild";

await build({
  entryPoints: ["lib/assistant/chart-frame.ts"],
  outfile: "public/assistant-chart/frame.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "eof",
  logLevel: "warning",
});

/**
 * The sandboxed chart page (D79). Bundled by `scripts/build-chart-frame.mjs` into `public/assistant-chart/frame.js`, an
 * IIFE: nothing is left on `window`. It only draws what its parent window sends, re-checks it, parses with the AST and
 * the expression interpreter (no `eval`, no `unsafe-eval`), renders SVG and never touches the network.
 */
import { parse, View, type Loader, type Spec } from "vega";
import { expressionInterpreter } from "vega-interpreter";
import { applyPalette, findForbidden, isRenderMessage, type ChartRenderMessage } from "./chart-safety";

const refuse = () => Promise.reject(new Error("La gráfica no carga nada de la red."));
/** A loader that refuses everything: data travels inline and links or images are never loaded. */
const loader = { load: refuse, sanitize: refuse, http: refuse, file: refuse } as unknown as Loader;

const ownOrigin = new URL(window.location.href).origin;
const container = document.getElementById("chart") as HTMLDivElement;
let view: View | null = null;
const loadedFonts = new Set<string>();

function report(message: Record<string, unknown>) {
  // The parent checks the source window; only a height or a failure leaves the page.
  window.parent.postMessage(message, "*");
}

async function addFonts(fonts: ChartRenderMessage["fonts"]) {
  for (const font of fonts) {
    const key = `${font.family}:${font.weight}`;
    if (loadedFonts.has(key)) continue;
    try {
      const face = new FontFace(font.family, font.data, { weight: font.weight });
      document.fonts.add(await face.load());
      loadedFonts.add(key);
    } catch {
      // A font that does not load leaves the system font.
    }
  }
}

async function render(message: ChartRenderMessage) {
  const found = findForbidden(message.spec);
  if (found) throw new Error(`Clave no permitida: ${found}`);
  await addFonts(message.fonts);
  document.documentElement.style.colorScheme = message.colorScheme;
  container.style.height = `${message.height}px`;
  const spec = applyPalette(message.spec, message.palette) as Spec;
  const runtime = parse(spec, undefined, { ast: true });
  view?.finalize();
  view = new View(runtime, { expr: expressionInterpreter, loader, renderer: "svg", container, hover: true });
  for (const [name, rows] of Object.entries(message.data)) view.data(name, rows);
  await view.runAsync();
  report({ type: "rendered", height: Math.ceil(document.documentElement.scrollHeight) });
}

window.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.source !== window.parent || event.origin !== ownOrigin) return;
  // The app may start listening after this page loaded: it asks, and the page answers.
  if (event.data !== null && typeof event.data === "object" && (event.data as { type?: unknown }).type === "ping") report({ type: "ready" });
  else if (isRenderMessage(event.data)) render(event.data).catch(() => report({ type: "failed" }));
});

report({ type: "ready" });

"use client";

import { useEffect, useRef, useState } from "react";
import { CHART_TOKENS, type ChartPalette, type ChartPayload, type ChartRenderMessage } from "@/lib/assistant/chart-safety";
import { Button } from "../button";
import { Chip } from "../chip";
import { DataTable } from "../data-table";
import { Dialog } from "../dialog";

/** The sandboxed page of step 61 (public/assistant-chart). */
const CHART_PAGE = "/assistant-chart/index.html";

let fonts: Promise<ChartRenderMessage["fonts"]> | null = null;

/**
 * The page cannot load fonts (its policy has no `font-src`), so the app hands it the bytes of its own Inter: the faces
 * of `--font-ac-sans` found in the app's stylesheets, read once.
 */
function chartFonts(): Promise<ChartRenderMessage["fonts"]> {
  return fonts ??= (async () => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-ac-sans").split(",")[0]?.replace(/["']/g, "").trim();
    if (!family) return [];
    const faces: Array<{ url: string; weight: string }> = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSFontFaceRule) || rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim() !== family) continue;
        // Only the basic Latin face: Spanish text and figures need no other subset.
        const range = rule.style.getPropertyValue("unicode-range");
        if (range && !/(^|,)\s*U\+(\?\?|0+-0*FF)\s*(,|$)/i.test(range)) continue;
        const src = rule.style.getPropertyValue("src").match(/url\(["']?([^"')]+)["']?\)/)?.[1];
        if (!src) continue;
        // Relative to the stylesheet, not to the page.
        const url = new URL(src, sheet.href ?? window.location.href);
        if (url.origin === window.location.origin) faces.push({ url: url.href, weight: rule.style.getPropertyValue("font-weight").trim() || "400" });
      }
    }
    // A variable font serves several weights from one file: each file is read once.
    const files = new Map<string, Promise<ArrayBuffer | null>>();
    const read = (url: string) => {
      const known = files.get(url);
      if (known) return known;
      const data = fetch(url).then((response) => (response.ok ? response.arrayBuffer() : null)).catch(() => null);
      files.set(url, data);
      return data;
    };
    const loaded = await Promise.all(faces.slice(0, 8).map(async (face) => {
      const data = await read(face.url);
      return data ? { family: "Inter", weight: face.weight, data } : null;
    }));
    return loaded.filter((face) => face !== null);
  })();
}

function paletteOf(element: Element): { palette: ChartPalette; colorScheme: "light" | "dark" } {
  const style = getComputedStyle(element);
  const palette = Object.fromEntries(CHART_TOKENS.map((name) => [name, style.getPropertyValue(`--ac-${name}`).trim()])) as ChartPalette;
  return { palette, colorScheme: style.getPropertyValue("color-scheme").includes("dark") ? "dark" : "light" };
}

/**
 * One chart inside its sandbox (D79): `allow-scripts` without `allow-same-origin`, so it cannot read the session or the
 * app. It gets the specification, the rows and the theme by message, and answers with its height. Loaded only when a
 * chart is shown.
 */
function ChartFrame({ chart, height }: { chart: ChartPayload; height: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState(height);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = frame.current!;
    let ready = false;
    let cancelled = false;
    const send = async () => {
      const target = element.contentWindow;
      if (!ready || !target) return;
      const message: ChartRenderMessage = { type: "render", spec: chart.spec, data: chart.data, height, fonts: await chartFonts(), ...paletteOf(element) };
      // The sandboxed page has an opaque origin, so no target origin can name it; only this frame's window gets it.
      if (!cancelled) target.postMessage(message, "*");
    };
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== element.contentWindow || event.data === null || typeof event.data !== "object") return;
      const data = event.data as { type?: unknown; height?: unknown };
      if (data.type === "ready") {
        ready = true;
        void send();
      } else if (data.type === "rendered" && typeof data.height === "number" && Number.isFinite(data.height)) {
        setFailed(false);
        setFrameHeight(Math.min(Math.max(Math.round(data.height), 80), 1200));
      } else if (data.type === "failed") {
        setFailed(true);
      }
    };
    window.addEventListener("message", onMessage);
    // The page may have loaded before this effect ran: ask it now and again on each load.
    const ping = () => element.contentWindow?.postMessage({ type: "ping" }, "*");
    element.addEventListener("load", ping);
    ping();
    // Light and dark mode (and the dark hero blocks) change the palette: draw again.
    const observer = new MutationObserver(() => void send());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-ui-theme"] });
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
      element.removeEventListener("load", ping);
      observer.disconnect();
    };
  }, [chart, height]);

  return <>
    <iframe ref={frame} src={CHART_PAGE} title={chart.title} sandbox="allow-scripts" referrerPolicy="no-referrer"
      className="block w-full shrink-0 border-0" style={{ height: frameHeight }} hidden={failed} />
    {failed && <p className="m-0 text-support text-text-3">No pudimos dibujar la gráfica. Sus datos están en la tabla.</p>}
  </>;
}

function ChartTable({ chart }: { chart: ChartPayload }) {
  const rows: Array<Record<string, string>> = chart.table.rows.map((row, index) => ({ ...row, "@index": String(index) }));
  return <DataTable<Record<string, string>> caption={`Datos de ${chart.title}`} minWidth="0" rowKey={(row) => row["@index"]!} rows={rows}
    columns={chart.table.columns.map((column) => ({ key: column.key, header: column.label, align: column.numeric ? "right" : "left", cell: (row) => row[column.key] ?? "" }))} />;
}

/** A chart of the assistant with its table on demand ("Ver datos") and an enlarged view ("Ampliar", D80). No download. */
export function AssistantChart({ chart, height = 180 }: { chart: ChartPayload; height?: number }) {
  const [showData, setShowData] = useState(false);
  return <figure className="m-0 flex min-w-0 flex-col gap-2.5 rounded-block bg-surface p-3.5">
    <figcaption className="flex items-baseline justify-between gap-2 text-support text-text-2">
      <span className="min-w-0">{chart.title}{chart.estimated && <Chip variant="estimated" className="ml-1.5">Estimado</Chip>}</span>
      <span className="flex shrink-0 items-baseline gap-3">
        <Button variant="link" aria-expanded={showData} onClick={() => setShowData((value) => !value)}>{showData ? "Ocultar datos" : "Ver datos"}</Button>
        <Dialog title={chart.title} className="md:max-w-form" trigger={<Button variant="link">Ampliar</Button>}>
          <ChartFrame chart={chart} height={360} />
          <div className="shrink-0"><ChartTable chart={chart} /></div>
        </Dialog>
      </span>
    </figcaption>
    <ChartFrame chart={chart} height={height} />
    {showData && <ChartTable chart={chart} />}
  </figure>;
}

import type { ReactNode } from "react";
import { cx } from "./cx";
import { heroSurface, heroTheme } from "./panel";
import { Skeleton } from "./skeleton";

/** Pieces of a screen while it loads (estados.html, "Cargando"): each `loading.tsx` lists the ones its screen has. */
export type SkeletonBlock =
  | { kind: "hero" }
  | { kind: "stats" }
  | { kind: "panel"; rows: number }
  | { kind: "pair"; rows: number }
  | { kind: "chart" }
  | { kind: "form"; fields: number }
  | { kind: "upload" };

function Rows({ count }: { count: number }) {
  return <div className="flex flex-col">
    {Array.from({ length: count }, (_, index) => <div key={index} className="flex items-center justify-between gap-6 border-t border-line py-3.5">
      <span className="flex flex-col gap-2"><Skeleton className="h-3.5 w-36" /><Skeleton className="h-3 w-20" /></span>
      <Skeleton className="h-4 w-20" />
    </div>)}
  </div>;
}

function PanelBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("flex min-w-0 flex-col gap-4 rounded-panel bg-surface p-6 max-md:p-4", className)}>{children}</div>;
}

function Block({ block }: { block: SkeletonBlock }) {
  switch (block.kind) {
    case "hero":
      return <div {...heroTheme} className={cx("flex flex-col gap-4 rounded-hero p-7 max-md:p-5", heroSurface)}>
        <Skeleton className="h-3 w-40" /><Skeleton className="h-12 w-64 max-w-full" /><Skeleton className="h-3 w-28" />
      </div>;
    case "stats":
      return <PanelBox className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-6">
        {Array.from({ length: 4 }, (_, index) => <span key={index} className="flex flex-col gap-2.5"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-32" /></span>)}
      </PanelBox>;
    case "panel":
      return <PanelBox><Skeleton className="h-4 w-32" /><Rows count={block.rows} /></PanelBox>;
    case "pair":
      return <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-6 max-md:gap-3">
        <PanelBox><Skeleton className="h-4 w-28" /><Rows count={block.rows} /></PanelBox>
        <PanelBox><Skeleton className="h-4 w-28" /><Rows count={block.rows} /></PanelBox>
      </div>;
    case "chart":
      return <PanelBox><Skeleton className="h-4 w-24" /><Skeleton className="h-40 w-full" /><Rows count={3} /></PanelBox>;
    case "form":
      return <PanelBox>
        {Array.from({ length: block.fields }, (_, index) => <span key={index} className="flex flex-col gap-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-10 w-full" /></span>)}
        <Skeleton className="mt-2 h-10 w-32" />
      </PanelBox>;
    case "upload":
      return <div className="flex max-w-dialog flex-col items-center gap-3 rounded-panel border border-dashed border-dash p-8"><Skeleton className="h-5 w-40" /><Skeleton className="h-3 w-48" /><Skeleton className="h-10 w-32" /></div>;
  }
}

/**
 * Loading state of a screen (plan 54): the header and the shape of its blocks, so the page does not jump when the data
 * arrives. Announced once to screen readers; the shapes themselves are hidden from them.
 */
export function ScreenSkeleton({ blocks, narrow = false }: { blocks: SkeletonBlock[]; narrow?: boolean }) {
  return <div role="status" aria-label="Cargando" className={cx("flex w-full flex-col gap-6 max-md:gap-3", narrow && "mx-auto max-w-form")}>
    <span className="sr-only">Cargando…</span>
    <div className="flex flex-col gap-2.5 pt-1"><Skeleton className="h-3 w-28" /><Skeleton className="h-8 w-48" /></div>
    {blocks.map((block, index) => <Block key={index} block={block} />)}
  </div>;
}

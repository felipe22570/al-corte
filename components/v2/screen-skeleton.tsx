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
  return <div className="ui:flex ui:flex-col">
    {Array.from({ length: count }, (_, index) => <div key={index} className="ui:flex ui:items-center ui:justify-between ui:gap-6 ui:border-t ui:border-line ui:py-3.5">
      <span className="ui:flex ui:flex-col ui:gap-2"><Skeleton className="ui:h-3.5 ui:w-36" /><Skeleton className="ui:h-3 ui:w-20" /></span>
      <Skeleton className="ui:h-4 ui:w-20" />
    </div>)}
  </div>;
}

function PanelBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("ui:flex ui:min-w-0 ui:flex-col ui:gap-4 ui:rounded-panel ui:bg-surface ui:p-6 ui:max-md:p-4", className)}>{children}</div>;
}

function Block({ block }: { block: SkeletonBlock }) {
  switch (block.kind) {
    case "hero":
      return <div {...heroTheme} className={cx("ui:flex ui:flex-col ui:gap-4 ui:rounded-hero ui:p-7 ui:max-md:p-5", heroSurface)}>
        <Skeleton className="ui:h-3 ui:w-40" /><Skeleton className="ui:h-12 ui:w-64 ui:max-w-full" /><Skeleton className="ui:h-3 ui:w-28" />
      </div>;
    case "stats":
      return <PanelBox className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] ui:gap-6">
        {Array.from({ length: 4 }, (_, index) => <span key={index} className="ui:flex ui:flex-col ui:gap-2.5"><Skeleton className="ui:h-3 ui:w-24" /><Skeleton className="ui:h-7 ui:w-32" /></span>)}
      </PanelBox>;
    case "panel":
      return <PanelBox><Skeleton className="ui:h-4 ui:w-32" /><Rows count={block.rows} /></PanelBox>;
    case "pair":
      return <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] ui:gap-6 ui:max-md:gap-3">
        <PanelBox><Skeleton className="ui:h-4 ui:w-28" /><Rows count={block.rows} /></PanelBox>
        <PanelBox><Skeleton className="ui:h-4 ui:w-28" /><Rows count={block.rows} /></PanelBox>
      </div>;
    case "chart":
      return <PanelBox><Skeleton className="ui:h-4 ui:w-24" /><Skeleton className="ui:h-40 ui:w-full" /><Rows count={3} /></PanelBox>;
    case "form":
      return <PanelBox>
        {Array.from({ length: block.fields }, (_, index) => <span key={index} className="ui:flex ui:flex-col ui:gap-2"><Skeleton className="ui:h-3 ui:w-24" /><Skeleton className="ui:h-10 ui:w-full" /></span>)}
        <Skeleton className="ui:mt-2 ui:h-10 ui:w-32" />
      </PanelBox>;
    case "upload":
      return <div className="ui:flex ui:max-w-dialog ui:flex-col ui:items-center ui:gap-3 ui:rounded-panel ui:border ui:border-dashed ui:border-dash ui:p-8"><Skeleton className="ui:h-5 ui:w-40" /><Skeleton className="ui:h-3 ui:w-48" /><Skeleton className="ui:h-10 ui:w-32" /></div>;
  }
}

/**
 * Loading state of a screen (plan 54): the header and the shape of its blocks, so the page does not jump when the data
 * arrives. Announced once to screen readers; the shapes themselves are hidden from them.
 */
export function ScreenSkeleton({ blocks, narrow = false }: { blocks: SkeletonBlock[]; narrow?: boolean }) {
  return <div role="status" aria-label="Cargando" className={cx("ui:flex ui:w-full ui:flex-col ui:gap-6 ui:max-md:gap-3", narrow && "ui:mx-auto ui:max-w-form")}>
    <span className="ui:sr-only">Cargando…</span>
    <div className="ui:flex ui:flex-col ui:gap-2.5 ui:pt-1"><Skeleton className="ui:h-3 ui:w-28" /><Skeleton className="ui:h-8 ui:w-48" /></div>
    {blocks.map((block, index) => <Block key={index} block={block} />)}
  </div>;
}

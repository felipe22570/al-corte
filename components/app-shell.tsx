import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";
import { BottomNav } from "./bottom-nav";
import { SideNav } from "./side-nav";

/**
 * Frame of every screen: side navigation on a desktop, bottom navigation on a phone and the content centered up to
 * 1120 px. `aside` keeps room for a right panel (the future chat, D61) without changing the screens.
 */
export function AppShell({ draftCount, children, aside }: { draftCount: number; children: ReactNode; aside?: ReactNode }) {
  return <div className="flex min-h-dvh">
    <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface-raised focus:p-3">Saltar al contenido</a>
    <SideNav draftCount={draftCount} />
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="px-5 pt-4.5 pb-1.5 font-display text-wordmark md:hidden">{APP_NAME}</div>
      <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 px-3 pt-2.5 pb-32 outline-none md:px-10 md:pt-8 md:pb-14">
        <div className="mx-auto flex w-full max-w-content flex-col gap-6 max-md:gap-3">{children}</div>
      </main>
    </div>
    {aside && <aside className="hidden w-90 shrink-0 border-l border-line xl:block">{aside}</aside>}
    <BottomNav draftCount={draftCount} />
  </div>;
}

import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";
import { BottomNav } from "./bottom-nav";
import { SideNav } from "./side-nav";

/**
 * Frame of every screen: side navigation on a desktop, bottom navigation on a phone and the content centered up to
 * 1120 px. The assistant floats over it (D81); the bottom padding leaves room so its button never hides the last row.
 */
export function AppShell({ draftCount, children }: { draftCount: number; children: ReactNode }) {
  return <div className="flex min-h-dvh">
    <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface-raised focus:p-3">Saltar al contenido</a>
    <SideNav draftCount={draftCount} />
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="px-5 pt-4.5 pb-1.5 font-display text-wordmark md:hidden">{APP_NAME}</div>
      <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 px-3 pt-2.5 pb-44 outline-none md:px-10 md:pt-8 md:pb-24">
        <div className="mx-auto flex w-full max-w-content flex-col gap-6 max-md:gap-3">{children}</div>
      </main>
    </div>
    <BottomNav draftCount={draftCount} />
  </div>;
}

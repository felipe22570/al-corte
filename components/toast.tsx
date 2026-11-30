import type { ReactNode } from "react";
import { cx } from "./cx";

/** Confirmation after an action ("Movimiento guardado"), announced politely; `floating` pins it above the bottom navigation. */
export function Toast({ children, floating = false, className }: { children: ReactNode; floating?: boolean; className?: string }) {
  return <span role="status" className={cx("inline-flex rounded-block bg-text px-4 py-3 font-semibold text-ground",
    floating && "fixed bottom-24 left-1/2 z-50 -translate-x-1/2 md:bottom-8", className)}>{children}</span>;
}

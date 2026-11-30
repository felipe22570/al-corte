import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Empty or failed section (DESIGN.md, rule 7): a main empty state has a title and one action; a secondary one, a
 * single line and a link.
 */
export function EmptyState({ title, text, action, className }: { title?: ReactNode; text?: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={cx("flex min-h-37.5 flex-col items-center justify-center gap-3 rounded-panel bg-surface p-6 text-center", className)}>
    {title && <span className="font-display text-amount-sm">{title}</span>}
    {text && <span className="text-text-2">{text}</span>}
    {action}
  </div>;
}

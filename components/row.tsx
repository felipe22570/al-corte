import type { ReactNode } from "react";
import { cx } from "./cx";

/** A label and its value on one line, separated from the next by `line` (lists of a panel). Use inside `RowList`. */
export function Row({ label, value, detail, className }: { label: ReactNode; value: ReactNode; detail?: ReactNode; className?: string }) {
  return <div className={cx("flex min-w-0 items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0", className)}>
    <dt className="min-w-0">{label}{detail && <span className="text-text-3"> · {detail}</span>}</dt>
    <dd className="m-0 shrink-0 text-right tabular-nums">{value}</dd>
  </div>;
}

export function RowList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cx("m-0 flex flex-col", className)}>{children}</dl>;
}

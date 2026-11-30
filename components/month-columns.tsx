import Decimal from "decimal.js";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { CardColor } from "@/lib/card-colors";
import { cardBackground, cardColorVar } from "./card-dot";
import { cx } from "./cx";

export type MonthColumnSegment = { key: string; color: CardColor; value: Decimal | string; estimated?: boolean };
export type MonthColumn = {
  key: string; href?: string;
  /** Short month name ("Dic") and its state line ("Pagado", "Pagas el 2", "Estimado"). */
  label: string; caption: string;
  /** Formatted total shown above the column. */
  total: string;
  segments: MonthColumnSegment[];
  /** The month to pay now is highlighted; paid months are dimmed. */
  current?: boolean; settled?: boolean;
  /** "paid" uses the positive color; the state is always written, never only colored. */
  captionTone?: "paid" | "default";
};

/**
 * Height in px of each segment, proportional to the largest column. Segments of zero or negative value get no height:
 * the column shows its signed total as text (R7).
 */
export function monthColumnHeights(columns: Array<Pick<MonthColumn, "segments">>, maxPx = 150): number[][] {
  const positive = (segment: MonthColumnSegment) => Decimal.max(0, new Decimal(segment.value));
  const totals = columns.map((column) => column.segments.reduce((sum, segment) => sum.plus(positive(segment)), new Decimal(0)));
  const max = Decimal.max(0, ...totals);
  return columns.map((column) => column.segments.map((segment) => max.isZero() ? 0 : positive(segment).div(max).times(maxPx).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()));
}

/** Months as columns: real, open and estimated (pattern) by card, with a table below on each screen as the text alternative. */
export function MonthColumns({ columns, className }: { columns: MonthColumn[]; className?: string }) {
  const heights = monthColumnHeights(columns);
  return <div className={cx("overflow-x-auto", className)}>
    <div className="grid items-end gap-3.5" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(5.5rem, 1fr))` }}>
      {columns.map((column, index) => {
        const content = <>
          <span className={cx("tabular-nums", column.current ? "text-body font-semibold" : "text-support text-text-2")}>{column.total}</span>
          <span aria-hidden="true" className={cx("flex flex-col-reverse gap-0.75", column.settled && "opacity-45")}>
            {column.segments.map((segment, segmentIndex) => heights[index]![segmentIndex]! > 0 && <span key={segment.key}
              className={cx("block rounded-tag", segment.estimated ? "pattern-estimated" : cardBackground[segment.color])}
              style={{ height: `${heights[index]![segmentIndex]}px`, ...(segment.estimated ? { "--ac-pattern-color": cardColorVar(segment.color) } : {}) } as CSSProperties} />)}
          </span>
          <span className={cx("text-support", column.current && "font-semibold")}>
            {column.label}
            <span className={cx("block", column.captionTone === "paid" ? "text-primary" : column.current ? "text-text" : "text-text-2")}>{column.caption}</span>
          </span>
        </>;
        const classes = cx("flex flex-col gap-2 text-text no-underline", column.current && "-m-2.5 p-2.5 rounded-block bg-surface-raised");
        return column.href
          ? <Link key={column.key} href={column.href} data-button="" className={classes} aria-current={column.current ? "true" : undefined}>{content}</Link>
          : <div key={column.key} className={classes}>{content}</div>;
      })}
    </div>
  </div>;
}

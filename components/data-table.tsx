import type { ReactNode } from "react";
import { cx } from "./cx";

export type DataColumn<Row> = {
  key: string; header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Amounts go right-aligned in tabular figures. */
  align?: "left" | "right";
  className?: string;
};

/** Dense table with real headers and its own horizontal scroll (DESIGN.md: dense lists, not one card per row). */
export function DataTable<Row>({ columns, rows, rowKey, caption, minWidth = "45rem", className }: {
  columns: Array<DataColumn<Row>>; rows: Row[]; rowKey: (row: Row) => string;
  /** Accessible name of the table; hidden visually. */
  caption: string;
  minWidth?: string; className?: string;
}) {
  return <div className={cx("overflow-x-auto", className)}>
    <table className="w-full border-collapse text-body" style={{ minWidth }}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-left text-label uppercase text-text-3">
          {columns.map((column, index) => <th key={column.key} scope="col" className={cx("pb-2.5 font-semibold", index === 0 ? "pr-3" : "px-3", column.align === "right" && "text-right")}>{column.header}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => <tr key={rowKey(row)} className="border-t border-line">
          {columns.map((column, index) => <td key={column.key} className={cx("py-3", index === 0 ? "pr-3" : "px-3", column.align === "right" && "text-right tabular-nums", column.className)}>{column.cell(row)}</td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

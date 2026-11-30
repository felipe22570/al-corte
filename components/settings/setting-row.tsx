import type { ReactNode } from "react";
import { cx } from "../cx";

/** A row of Ajustes: what it is and a short detail on the left, its value or control on the right. */
export function SettingRow({ label, detail, children, className }: { label: ReactNode; detail?: ReactNode; children?: ReactNode; className?: string }) {
  return <div className={cx("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3.5", className)}>
    <span className="flex min-w-0 flex-col gap-0.5">
      <span>{label}</span>
      {detail && <span className="text-support text-text-3">{detail}</span>}
    </span>
    {children !== undefined && <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 text-right">{children}</span>}
  </div>;
}

import type { ReactNode } from "react";
import { cx } from "../cx";

/** A row of Ajustes: what it is and a short detail on the left, its value or control on the right. */
export function SettingRow({ label, detail, children, className }: { label: ReactNode; detail?: ReactNode; children?: ReactNode; className?: string }) {
  return <div className={cx("ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-x-4 ui:gap-y-2 ui:border-t ui:border-line ui:py-3.5", className)}>
    <span className="ui:flex ui:min-w-0 ui:flex-col ui:gap-0.5">
      <span>{label}</span>
      {detail && <span className="ui:text-support ui:text-text-3">{detail}</span>}
    </span>
    {children !== undefined && <span className="ui:ml-auto ui:flex ui:min-w-0 ui:flex-wrap ui:items-center ui:justify-end ui:gap-2 ui:text-right">{children}</span>}
  </div>;
}

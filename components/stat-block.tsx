import type { ReactNode } from "react";
import { cx } from "./cx";

/** A summary figure: small uppercase label, the value and an optional line below (Tarjeta, Mes). */
export function StatBlock({ label, value, hint, info, className }: { label: ReactNode; value: ReactNode; hint?: ReactNode; info?: ReactNode; className?: string }) {
  return <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
    <span className="inline-flex items-center gap-2 text-label uppercase text-text-3">{label}{info}</span>
    <span className="min-w-0">{value}</span>
    {hint && <span className="text-support text-text-3">{hint}</span>}
  </div>;
}

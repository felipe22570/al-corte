import type { ReactNode } from "react";
import { cx } from "./cx";

export type AlertTone = "danger" | "warning" | "neutral";

const tones: Record<AlertTone, { box: string; title: string; action: string }> = {
  danger: { box: "bg-danger-soft", title: "text-danger", action: "[&_a]:text-danger" },
  warning: { box: "bg-warning-soft", title: "text-warning", action: "[&_a]:text-warning" },
  neutral: { box: "border border-line bg-surface-raised dark:border-transparent", title: "text-text", action: "" },
};

/** One-line warning (problem, attention or neutral): a strong title, its detail and at most one action. */
export function Alert({ tone = "neutral", title, children, action }: { tone?: AlertTone; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return <div role="note" className={cx("flex flex-wrap items-center justify-between gap-3 rounded-block px-4 py-3.5", tones[tone].box)}>
    <span className="min-w-0">
      <span className={cx("font-semibold", tones[tone].title)}>{title}</span>
      {children && <span className={tone === "neutral" ? "text-text-3" : undefined}> · {children}</span>}
    </span>
    {action && <span className={cx("text-support", tones[tone].action)}>{action}</span>}
  </div>;
}

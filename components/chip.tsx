import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Status tags (DESIGN.md): green is paid or positive, amber is soon, red is a problem, the dashed border is
 * estimated. A state never depends on color alone: the tag always carries its text.
 */
export type ChipVariant = "paid" | "due" | "warning" | "danger" | "estimated" | "neutral";

const variants: Record<ChipVariant, string> = {
  paid: "px-2 py-0.5 bg-primary-soft text-primary font-semibold",
  due: "px-2 py-0.5 bg-text text-ground font-semibold",
  warning: "px-2 py-0.5 bg-warning-soft text-warning font-semibold",
  danger: "px-2 py-0.5 bg-danger-soft text-danger font-semibold",
  estimated: "px-1.75 py-px border border-dashed border-dash text-text-2",
  neutral: "px-2 py-0.5 bg-track text-text font-semibold",
};

export function Chip({ variant = "neutral", children, className }: { variant?: ChipVariant; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-tag text-tag", variants[variant], className)}>{children}</span>;
}

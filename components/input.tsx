import type { ComponentProps } from "react";
import { cx } from "./cx";

/**
 * Shared look of text fields and selects: 40 px (44 px and 16 px text on a phone), `ground` background, `field-border`.
 * Without a width, so each control sets its own (`w-full` or a fixed one) without conflicting classes.
 */
export const fieldControl = "h-10 max-md:h-11 min-w-0 rounded-control border border-field-border bg-ground px-3 text-input text-text placeholder:text-text-3 aria-invalid:border-danger disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(fieldControl, "w-full", className)} {...props} />;
}

/** Amount field: decimal keyboard and tabular figures. An empty field is not a zero: it shows its example (D66). */
export function AmountInput({ className, ...props }: Omit<ComponentProps<"input">, "type" | "inputMode">) {
  return <input type="text" inputMode="decimal" autoComplete="off" className={cx(fieldControl, "w-full tabular-nums", className)} {...props} />;
}

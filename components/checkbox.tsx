import type { ComponentProps, ReactNode } from "react";
import { cx } from "./cx";

/** Native checkbox in the primary color, with its label as the touch target. */
export function Checkbox({ label, className, ...props }: Omit<ComponentProps<"input">, "type"> & { label: ReactNode }) {
  return <label className={cx("inline-flex min-h-9 cursor-pointer items-center gap-2.5 pointer-coarse:min-h-11", className)}>
    <input type="checkbox" className="size-4.5 shrink-0 accent-primary" {...props} />
    <span>{label}</span>
  </label>;
}

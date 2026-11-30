import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cx } from "./cx";
import { fieldControl } from "./input";

/** Native select with the field look: keyboard and screen readers work as the platform does. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return <span className="relative block min-w-0">
    <select className={cx(fieldControl, "w-full appearance-none pr-9", className)} {...props}>{children}</select>
    <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-3" strokeWidth={1.75} />
  </span>;
}

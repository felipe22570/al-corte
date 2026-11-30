import { cx } from "./cx";

/** Placeholder while a section loads; size it with `h-*` and `w-*`. Hidden from screen readers. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx("block rounded-tag bg-track motion-safe:animate-pulse", className)} />;
}

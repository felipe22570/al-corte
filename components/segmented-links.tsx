import Link from "next/link";
import { cx } from "./cx";

/**
 * Segmented look for options that are pages ("Pesos · Dólares" in Registrar pago): each option is a link and the current
 * one carries `aria-current`.
 */
export function SegmentedLinks({ options, label, className }: { options: Array<{ href: string; label: string; current: boolean }>; label: string; className?: string }) {
  return <nav aria-label={label} className={cx("inline-flex gap-1 self-start rounded-control bg-ground p-1", className)}>
    {options.map((option) => <Link key={option.href} href={option.href} replace scroll={false} aria-current={option.current ? "page" : undefined} data-button=""
      className={cx("flex h-8 max-md:h-10 items-center rounded-item px-4 text-support no-underline", option.current ? "bg-track font-semibold text-text" : "font-medium text-text-2")}>
      {option.label}
    </Link>)}
  </nav>;
}

import Link from "next/link";
import { cx } from "./cx";

/**
 * Segmented look for options that are pages ("Pesos · Dólares" in Registrar pago): each option is a link and the current
 * one carries `aria-current`.
 */
export function SegmentedLinks({ options, label, className }: { options: Array<{ href: string; label: string; current: boolean }>; label: string; className?: string }) {
  return <nav aria-label={label} className={cx("ui:inline-flex ui:gap-1 ui:self-start ui:rounded-control ui:bg-ground ui:p-1", className)}>
    {options.map((option) => <Link key={option.href} href={option.href} replace scroll={false} aria-current={option.current ? "page" : undefined} data-v2-button=""
      className={cx("ui:flex ui:h-8 ui:max-md:h-10 ui:items-center ui:rounded-item ui:px-4 ui:text-support ui:no-underline", option.current ? "ui:bg-track ui:font-semibold ui:text-text" : "ui:font-medium ui:text-text-2")}>
      {option.label}
    </Link>)}
  </nav>;
}

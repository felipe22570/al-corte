import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Header of a screen: one h1 that names it (DESIGN.md, rules 1 and 2: no subtitle), an optional line above it
 * (date or path) and its actions. Detail screens get "‹ volver" on a phone.
 */
export function PageHeader({ title, eyebrow, trail, back, actions, className }: {
  title: ReactNode;
  /** A short line above the title, such as the date. */
  eyebrow?: ReactNode;
  /** Path to this screen on a desktop ("Tarjetas / Mastercard"). */
  trail?: Array<{ href: string; label: string }>;
  back?: { href: string; label?: string };
  actions?: ReactNode; className?: string;
}) {
  return <header className={cx("flex flex-wrap items-end justify-between gap-3", className)}>
    <div className="flex min-w-0 flex-col gap-1">
      {back && <Link href={back.href} className="inline-flex min-h-11 items-center gap-1 text-support md:hidden"><ChevronLeft aria-hidden="true" className="size-5" strokeWidth={1.75} />{back.label ?? "Volver"}</Link>}
      {trail && trail.length > 0 && <nav aria-label="Ruta" className="hidden text-support text-text-3 md:block">
        {trail.map((step, index) => <span key={step.href}>{index > 0 && " / "}<Link href={step.href} className="text-text-3">{step.label}</Link></span>)}
      </nav>}
      {eyebrow && <div className="text-support text-text-3">{eyebrow}</div>}
      <h1 className="m-0 font-display text-title">{title}</h1>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
  </header>;
}

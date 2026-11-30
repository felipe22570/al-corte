import type { ReactNode } from "react";
import { cx } from "./cx";

/** A panel (`surface`, 16 px radius, 24 px padding) with an optional h2 title and actions on the right. */
export function Panel({ title, titleId, actions, children, className, label }: {
  title?: ReactNode; titleId?: string; actions?: ReactNode; children: ReactNode; className?: string;
  /** Accessible name when the panel has no visible title. */
  label?: string;
}) {
  return <section aria-labelledby={title && titleId ? titleId : undefined} aria-label={!title ? label : undefined}
    className={cx("flex min-w-0 flex-col gap-4 rounded-panel bg-surface p-6 max-md:p-4", className)}>
    {(title || actions) && <div className="flex flex-wrap items-baseline justify-between gap-2">
      {title && <h2 id={titleId} className="m-0 text-heading">{title}</h2>}
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>}
    {children}
  </section>;
}

/**
 * The main block of a screen always uses the dark colors: on the dark theme it is `surface-raised` as before, and on the
 * light theme it inverts, so it stands apart from the white panels (plan 54, option B approved by the owner).
 */
export const heroTheme = { "data-ui-theme": "dark" } as const;
/** Classes every main block needs with `heroTheme`: its own text color, since inherited colors were resolved outside it. */
export const heroSurface = "bg-surface-raised text-text";

/** The main block of a screen (18 px radius, 28 px padding): it answers the screen's question. */
export function HeroPanel({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return <section aria-label={label} {...heroTheme} className={cx("min-w-0 rounded-hero p-7 max-md:p-5", heroSurface, className)}>{children}</section>;
}

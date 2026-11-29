import type { ReactNode } from "react";
import { cx } from "./cx";

/** A panel (`surface`, 16 px radius, 24 px padding) with an optional h2 title and actions on the right. */
export function Panel({ title, titleId, actions, children, className, label }: {
  title?: ReactNode; titleId?: string; actions?: ReactNode; children: ReactNode; className?: string;
  /** Accessible name when the panel has no visible title. */
  label?: string;
}) {
  return <section aria-labelledby={title && titleId ? titleId : undefined} aria-label={!title ? label : undefined}
    className={cx("ui:flex ui:min-w-0 ui:flex-col ui:gap-4 ui:rounded-panel ui:bg-surface ui:p-6 ui:max-md:p-4", className)}>
    {(title || actions) && <div className="ui:flex ui:flex-wrap ui:items-baseline ui:justify-between ui:gap-2">
      {title && <h2 id={titleId} className="ui:m-0 ui:text-heading">{title}</h2>}
      {actions && <div className="ui:flex ui:flex-wrap ui:items-center ui:gap-3">{actions}</div>}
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
export const heroSurface = "ui:bg-surface-raised ui:text-text";

/** The main block of a screen (18 px radius, 28 px padding): it answers the screen's question. */
export function HeroPanel({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return <section aria-label={label} {...heroTheme} className={cx("ui:min-w-0 ui:rounded-hero ui:p-7 ui:max-md:p-5", heroSurface, className)}>{children}</section>;
}

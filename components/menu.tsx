"use client";

import { Menu as Primitive } from "@base-ui/react/menu";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { buttonClasses } from "./button";
import { cx } from "./cx";
import { useOverlayContainer } from "./overlay-root";

const item = "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-item px-3 py-2 text-left text-body no-underline outline-none data-highlighted:bg-track data-disabled:pointer-events-none data-disabled:opacity-50 pointer-coarse:min-h-11";

/**
 * The "···" menu of secondary actions (DESIGN.md). `label` names the default "···" button for screen readers
 * ("Más opciones del extracto"); a custom `trigger` shows `triggerContent` as its visible name instead.
 */
export function Menu({ label, trigger, triggerContent, children, align = "end", side = "bottom" }: {
  label?: string; trigger?: ReactElement; triggerContent?: ReactNode; children: ReactNode; align?: "start" | "center" | "end"; side?: "top" | "bottom";
}) {
  const container = useOverlayContainer();
  return <Primitive.Root>
    {trigger
      ? <Primitive.Trigger render={trigger}>{triggerContent}</Primitive.Trigger>
      : <Primitive.Trigger aria-label={label} render={<button type="button" className={buttonClasses("more")} />}>
        <Ellipsis aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </Primitive.Trigger>}
    <Primitive.Portal container={container}>
      <Primitive.Positioner sideOffset={6} align={align} side={side} className="z-50">
        <Primitive.Popup className="flex min-w-44 flex-col rounded-block border border-field-border bg-surface-raised p-1.5 text-text outline-none">{children}</Primitive.Popup>
      </Primitive.Positioner>
    </Primitive.Portal>
  </Primitive.Root>;
}

export function MenuItem({ children, onClick, danger, disabled }: { children: ReactNode; onClick?: () => void; danger?: boolean; disabled?: boolean }) {
  return <Primitive.Item onClick={onClick} disabled={disabled} className={cx(item, danger && "text-danger")}>{children}</Primitive.Item>;
}

export function MenuLink({ href, children, badge }: { href: string; children: ReactNode; badge?: ReactNode }) {
  return <Primitive.LinkItem render={<Link href={href} data-button="" />} className={cx(item, "justify-between text-text")}>{children}{badge}</Primitive.LinkItem>;
}

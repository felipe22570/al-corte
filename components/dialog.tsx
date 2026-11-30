"use client";

import { Dialog as Primitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { buttonClasses } from "./button";
import { cx } from "./cx";
import { useOverlayContainer } from "./overlay-root";

/**
 * Short forms and confirmations (D61): focus trapped, Escape and the close button close it, and it fills the screen on a
 * phone. Controlled with `open`/`onOpenChange`, or opened by `trigger`.
 */
export function Dialog({ title, trigger, open, onOpenChange, children, footer, className }: {
  title: string; trigger?: ReactElement; open?: boolean; onOpenChange?: (open: boolean) => void;
  children: ReactNode; footer?: ReactNode; className?: string;
}) {
  const container = useOverlayContainer();
  return <Primitive.Root open={open} onOpenChange={onOpenChange}>
    {trigger && <Primitive.Trigger render={trigger} />}
    <Primitive.Portal container={container}>
      <Primitive.Backdrop className="fixed inset-0 z-40 bg-scrim dark:opacity-80" />
      <Primitive.Popup className={cx(
        "fixed z-50 flex flex-col gap-4 overflow-y-auto bg-surface p-6 text-text outline-none",
        "inset-0 md:inset-auto md:left-1/2 md:top-16 md:max-h-[calc(100dvh-8rem)] md:w-full md:max-w-dialog md:-translate-x-1/2 md:rounded-hero md:border md:border-track",
        className)}>
        <div className="flex items-center justify-between gap-3">
          <Primitive.Title className="m-0 font-display text-dialog-title">{title}</Primitive.Title>
          <Primitive.Close aria-label="Cerrar" className={buttonClasses("icon")}><X aria-hidden="true" className="size-5" strokeWidth={1.75} /></Primitive.Close>
        </div>
        {children}
        {footer && <div className="flex flex-wrap items-center gap-4 pt-1">{footer}</div>}
      </Primitive.Popup>
    </Primitive.Portal>
  </Primitive.Root>;
}

/** A link-styled button that closes the dialog ("Cancelar"). */
export function DialogClose({ children }: { children: ReactNode }) {
  return <Primitive.Close className={buttonClasses("link")}>{children}</Primitive.Close>;
}

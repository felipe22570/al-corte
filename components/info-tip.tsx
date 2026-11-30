"use client";

import { Popover } from "@base-ui/react/popover";
import type { ReactNode } from "react";
import { useOverlayContainer } from "./overlay-root";

/**
 * Help on demand (DESIGN.md, rule 5): calculation notes open from an "i" button instead of staying on screen.
 * Opens on click or tap, so it works on a phone; Escape closes it.
 */
export function InfoTip({ children, label = "Qué es esto" }: { children: ReactNode; label?: string }) {
  const container = useOverlayContainer();
  return <Popover.Root>
    <Popover.Trigger aria-label={label} className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-strong-border bg-transparent p-0 align-middle text-tag font-semibold text-text-2 data-popup-open:border-primary data-popup-open:bg-primary-soft data-popup-open:text-primary pointer-coarse:size-7">i</Popover.Trigger>
    <Popover.Portal container={container}>
      <Popover.Positioner sideOffset={6} align="start" className="z-50">
        <Popover.Popup className="max-w-tip rounded-control bg-track px-3 py-2.5 text-support text-text outline-none">{children}</Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}

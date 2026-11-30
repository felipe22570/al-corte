"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";
import { segmentedTarget } from "./segmented";

/**
 * Sections that are tabs on a phone and side by side on a desktop (Tarjeta: extracto abierto, cuotas, suscripciones). On a
 * desktop the tab list is hidden and every panel shows; on a phone only the selected one.
 */
export function ResponsiveTabs({ items, label, className, panelsClassName = "md:grid-cols-[repeat(auto-fit,minmax(min(100%,21.25rem),1fr))]" }: {
  items: Array<{ key: string; label: string; content: ReactNode; className?: string }>; label: string; className?: string;
  /** Desktop layout of the panels (grid columns); each item may add its own placement. */
  panelsClassName?: string;
}) {
  const id = useId();
  const [selected, setSelected] = useState(items[0]?.key ?? "");
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const options = items.map((item) => ({ value: item.key, label: item.label }));
  const onKeyDown = (event: KeyboardEvent) => {
    const next = segmentedTarget(options, selected, event.key);
    if (next === null) return;
    event.preventDefault();
    setSelected(next);
    refs.current.get(next)?.focus();
  };
  return <div className={cx("flex min-w-0 flex-col gap-3", className)}>
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 rounded-control bg-ground p-1 md:hidden">
      {items.map((item) => {
        const active = item.key === selected;
        return <button key={item.key} ref={(element) => { if (element) refs.current.set(item.key, element); else refs.current.delete(item.key); }}
          type="button" role="tab" id={`${id}-${item.key}-tab`} aria-selected={active} aria-controls={`${id}-${item.key}`} tabIndex={active ? 0 : -1} onClick={() => setSelected(item.key)}
          className={cx("h-10 flex-1 cursor-pointer rounded-item px-2 text-support", active ? "bg-track font-semibold text-text" : "bg-transparent font-medium text-text-2")}>{item.label}</button>;
      })}
    </div>
    <div className={cx("grid min-w-0 items-start gap-6", panelsClassName)}>
      {items.map((item) => <div key={item.key} id={`${id}-${item.key}`} role="tabpanel" aria-labelledby={`${id}-${item.key}-tab`}
        className={cx("min-w-0", item.className, item.key !== selected && "max-md:hidden")}>{item.content}</div>)}
    </div>
  </div>;
}

"use client";

import { useState } from "react";
import { cx } from "./cx";

/** On/off control (Ajustes: captura de alertas). Controlled with `checked`, or uncontrolled with `defaultChecked`. */
export function Switch({ label, checked, defaultChecked = false, onCheckedChange, disabled, name, className }: {
  label: string; checked?: boolean; defaultChecked?: boolean; onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean; name?: string; className?: string;
}) {
  const [own, setOwn] = useState(defaultChecked);
  const on = checked ?? own;
  const toggle = () => {
    if (checked === undefined) setOwn(!on);
    onCheckedChange?.(!on);
  };
  return <>
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={toggle}
      className={cx("flex h-7 w-12 shrink-0 cursor-pointer rounded-full p-0.75 disabled:cursor-not-allowed disabled:opacity-50", on ? "justify-end bg-primary" : "justify-start bg-track", className)}>
      <span aria-hidden="true" className={cx("block size-5.5 rounded-full", on ? "bg-on-primary" : "bg-text-2")} />
    </button>
    {name && <input type="hidden" name={name} value={on ? "on" : "off"} />}
  </>;
}

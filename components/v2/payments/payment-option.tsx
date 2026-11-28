import type { ReactNode } from "react";
import { cx } from "../cx";
import { Skeleton } from "../skeleton";

/**
 * One of the three ways to pay a statement (Mínimo, Total, Otro valor, D37) with its amount. A native radio button, so
 * arrows move between options; the selected one gets the primary border.
 */
export function PaymentOption({ name, value, label, amount, checked, loading, disabled, onSelect }: {
  name: string; value: string; label: string;
  /** Formatted amount; "—" when there is none yet. */
  amount: ReactNode;
  checked: boolean; loading?: boolean; disabled?: boolean; onSelect: () => void;
}) {
  return <label className={cx(
    "ui:flex ui:min-w-0 ui:flex-[1_1_9.5rem] ui:cursor-pointer ui:flex-col ui:gap-0.5 ui:rounded-control ui:px-3.5 ui:py-3",
    "ui:max-sm:min-h-12 ui:max-sm:flex-row ui:max-sm:items-center ui:max-sm:justify-between ui:max-sm:gap-3",
    "ui:has-focus-visible:outline-2 ui:has-focus-visible:outline-offset-2 ui:has-focus-visible:outline-primary",
    checked ? "ui:border-2 ui:border-primary ui:bg-primary-soft ui:py-2.75 ui:px-3.25" : "ui:border ui:border-field-border ui:bg-ground",
    disabled && "ui:cursor-not-allowed ui:opacity-50",
  )}>
    <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onSelect} className="ui:sr-only" />
    <span className="ui:text-support ui:text-text-2">{label}</span>
    {loading ? <Skeleton className="ui:my-1 ui:h-5 ui:w-24" /> : <span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{amount}</span>}
  </label>;
}

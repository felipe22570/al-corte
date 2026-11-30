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
    "flex min-w-0 flex-[1_1_9.5rem] cursor-pointer flex-col gap-0.5 rounded-control px-3.5 py-3",
    "max-sm:min-h-12 max-sm:flex-row max-sm:items-center max-sm:justify-between max-sm:gap-3",
    "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
    checked ? "border-2 border-primary bg-primary-soft py-2.75 px-3.25" : "border border-field-border bg-ground",
    disabled && "cursor-not-allowed opacity-50",
  )}>
    <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onSelect} className="sr-only" />
    <span className="text-support text-text-2">{label}</span>
    {loading ? <Skeleton className="my-1 h-5 w-24" /> : <span className="font-display text-amount-sm tabular-nums">{amount}</span>}
  </label>;
}

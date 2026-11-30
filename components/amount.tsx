import type Decimal from "decimal.js";
import type { Currency } from "@/lib/domain/money";
import { formatMoney } from "@/lib/format";
import { cx } from "./cx";

type Value = Decimal | string;
export type Money = { value: Value; currency: Currency };
export type AmountSize = "hero" | "lg" | "md" | "sm" | "body";

function isZero(value: Value): boolean {
  return Number(value.toString()) === 0;
}

/**
 * Pesos and dollars are never added (D33): pesos lead and dollars follow as "y US$ 9,00". A statement only in dollars
 * leads with dollars instead of "$0".
 */
export function currencyPair(cop: Value, usd: Value): { main: Money; second: Money | null } {
  if (isZero(cop) && !isZero(usd)) return { main: { value: usd, currency: "USD" }, second: null };
  return { main: { value: cop, currency: "COP" }, second: isZero(usd) ? null : { value: usd, currency: "USD" } };
}

/** Text of an amount with its second currency and COP reference, as screen readers and plain text read it. */
export function amountText(main: Money, second?: Money | null, equivalent?: Value | null): string {
  return [
    formatMoney(main.value, main.currency),
    second && !isZero(second.value) ? `y ${formatMoney(second.value, second.currency)}` : null,
    equivalent !== undefined && equivalent !== null ? `≈ ${formatMoney(equivalent, "COP")}` : null,
  ].filter(Boolean).join(" ");
}

const mainSizes: Record<AmountSize, string> = {
  hero: "text-hero",
  lg: "text-amount-lg",
  md: "text-amount",
  sm: "text-amount-sm",
  body: "text-body font-semibold",
};
const secondSizes: Record<AmountSize, string> = {
  hero: "text-second",
  lg: "text-second",
  md: "text-support font-medium",
  sm: "text-support font-medium",
  body: "text-support",
};

/**
 * An amount in tabular figures (DESIGN.md): main value in Space Grotesk, the other currency next to it in
 * `text-2` and, for dollars, an optional COP reference with "≈". A zero second currency is not shown.
 */
export function Amount({ value, currency, second, equivalent, size = "body", stacked = false, className }: Money & {
  second?: Money | null; equivalent?: Value | null; size?: AmountSize;
  /** One currency per line, aligned to the end (lists) or to the start (summary figures). */
  stacked?: boolean | "start"; className?: string;
}) {
  const showSecond = second && !isZero(second.value);
  return <span className={cx("inline-flex min-w-0 tabular-nums", stacked === "start" ? "flex-col items-start" : stacked ? "flex-col items-end" : "flex-wrap items-baseline gap-x-3 gap-y-1", className)}>
    <span className={cx(size === "body" ? "" : "font-display", mainSizes[size])}>{formatMoney(value, currency)}</span>
    {showSecond && <span className={cx(size === "body" ? "" : "font-display", "text-text-2", secondSizes[size])}>y {formatMoney(second.value, second.currency)}</span>}
    {equivalent !== undefined && equivalent !== null && <span className="text-support text-text-3">≈ {formatMoney(equivalent, "COP")}</span>}
  </span>;
}

/** Pesos and dollars of one figure (D33): pesos lead, dollars follow, and an amount only in dollars leads with dollars. */
export function AmountPair({ cop, usd, size = "body", stacked = false, className }: { cop: Value; usd: Value; size?: AmountSize; stacked?: boolean | "start"; className?: string }) {
  const pair = currencyPair(cop, usd);
  return <Amount {...pair.main} second={pair.second} size={size} stacked={stacked} className={className} />;
}

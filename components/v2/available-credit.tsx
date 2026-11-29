import Decimal from "decimal.js";
import type { ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { cx } from "./cx";

/** Text of the available credit (D2); over the limit it names the excess instead of a negative amount. */
export function availableCreditText(available: Decimal): { overLimit: boolean; text: string } {
  if (!available.isNegative()) return { overLimit: false, text: formatMoney(available, "COP") };
  const excess = available.abs();
  return { overLimit: true, text: excess.lessThan(1) ? `Sobrecupo menor a ${formatMoney("1", "COP")}` : `Sobrecupo de ${formatMoney(excess, "COP")}` };
}

/** Available credit with its style; a sobrecupo is a problem state, in red and with text (AGENTS.md). */
export function AvailableCredit({ available, className, suffix }: { available: Decimal; className?: string; suffix?: ReactNode }) {
  const { overLimit, text } = availableCreditText(available);
  if (overLimit) return <span className={cx(className, "ui:text-danger")}>{text}</span>;
  return <><span className={className}>{text}</span>{suffix}</>;
}

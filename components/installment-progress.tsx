import type { CardColor } from "@/lib/card-colors";
import { cardBackground } from "./card-dot";
import { Chip } from "./chip";
import { cx } from "./cx";

/** Progress of an installment plan: the current installment over the effective count, clamped to the plan. */
export function installmentProgress(current: number, count: number) {
  const total = Math.max(1, Math.floor(count));
  const at = Math.min(total, Math.max(1, Math.floor(current)));
  return { current: at, count: total, percent: Math.round((at / total) * 100), last: at === total };
}

/** "3 de 9" with a thin bar; the last installment says so (Tarjeta, Movimiento). */
export function InstallmentProgress({ current, count, showBar = true, color, className }: { current: number; count: number; showBar?: boolean; color?: CardColor; className?: string }) {
  const progress = installmentProgress(current, count);
  return <span className={cx("inline-flex flex-col gap-1", className)}>
    <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
      <span>{progress.current} de {progress.count}</span>
      {progress.last && <Chip variant="neutral">Última cuota</Chip>}
    </span>
    {showBar && <span role="img" aria-label={`Cuota ${progress.current} de ${progress.count}`} className="block h-1 w-16 overflow-hidden rounded-bar bg-track">
      <span className={cx("block h-full", color ? cardBackground[color] : "bg-text-2")} style={{ width: `${progress.percent}%` }} />
    </span>}
  </span>;
}

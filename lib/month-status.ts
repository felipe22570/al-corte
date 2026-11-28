import type { MonthStatus } from "@/lib/domain/months";
import type { StatusTone } from "@/lib/ui-status";

type Label = { text: string; tone: StatusTone };

/**
 * Month states from R7 and D65, always with text; color is never the only signal. The current interface keeps its
 * "Pendiente" (D62); the new one says "Por pagar".
 */
export const monthStatusLabels: Record<MonthStatus, Label> = {
  overdue: { text: "Vencido", tone: "danger" },
  pending: { text: "Pendiente", tone: "neutral" },
  open: { text: "Abierto", tone: "neutral" },
  paid: { text: "Pagado", tone: "ok" },
  estimated: { text: "Estimado", tone: "neutral" },
};

/** Statement states inside a month; virtual statements are projections without payment action. */
export const statementStatusLabels: Record<"overdue" | "pending" | "paid" | "virtual", Label> = {
  overdue: monthStatusLabels.overdue,
  pending: monthStatusLabels.pending,
  paid: monthStatusLabels.paid,
  virtual: { text: "Previsto", tone: "neutral" },
};

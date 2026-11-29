import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Actions of a long form (Registrar pago, Conciliar, Tarjeta, Importar). On a phone they stay fixed above the bottom
 * navigation so the main action is always at hand, as in Nuevo gasto (plan 54); on a desktop they follow the form.
 */
export function FormActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("ui:flex ui:flex-wrap ui:items-center ui:gap-4",
    "ui:max-md:sticky ui:max-md:bottom-21 ui:max-md:z-20 ui:max-md:-mx-3 ui:max-md:border-t ui:max-md:border-line ui:max-md:bg-ground ui:max-md:px-3 ui:max-md:py-3", className)}>{children}</div>;
}

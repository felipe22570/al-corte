import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Actions of a long form (Registrar pago, Conciliar, Tarjeta, Importar). On a phone they stay fixed above the bottom
 * navigation so the main action is always at hand, as in Nuevo gasto (plan 54); on a desktop they follow the form.
 */
export function FormActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div data-form-actions="" className={cx("flex flex-wrap items-center gap-4",
    "max-md:sticky max-md:bottom-21 max-md:z-20 max-md:-mx-3 max-md:border-t max-md:border-line max-md:bg-ground max-md:px-3 max-md:py-3", className)}>{children}</div>;
}

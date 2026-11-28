import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort } from "@/lib/format";
import type { StatementFormBase } from "@/lib/queries/statement-forms";
import { v2Routes } from "@/lib/routes";
import { cx } from "../cx";
import { EmptyState } from "../empty-state";
import { cutoffMonthName } from "../months/month-model";
import { PageHeader } from "../page-header";

/**
 * Frame of the two statement forms (Registrar pago, Conciliar): path back to the card and the statement, the title and,
 * while the statement is still open, the empty state instead of the form ("Podrás registrar pagos cuando corte").
 */
export function StatementFormPage({ data, title, today, chip, openNote, wide = false, children }: {
  data: Pick<StatementFormBase, "card" | "cutoff" | "closed" | "statement">; title: string; today: IsoDate;
  /** Tag next to the title (Conciliado). */
  chip?: ReactNode;
  openNote: string;
  /** Conciliar uses the content width (1120 px); Registrar pago, the form width. */
  wide?: boolean;
  children: ReactNode;
}) {
  const { card, cutoff } = data;
  const statementHref = v2Routes.statement(card.id, cutoff);
  const statementLabel = `Extracto de ${cutoffMonthName(cutoff)}`;
  return <div className={cx("ui:mx-auto ui:flex ui:w-full ui:flex-col ui:gap-6 ui:max-md:gap-3", !wide && "ui:max-w-form")}>
    <PageHeader trail={[{ href: v2Routes.card(card.id), label: card.name }, { href: statementHref, label: statementLabel }]} back={{ href: statementHref, label: statementLabel }}
      title={title} actions={chip} />
    {data.closed && data.statement ? children : <EmptyState text={data.closed ? "Aún no hay movimientos en este extracto." : `Corta el ${formatDateShort(cutoff, today)}`}
      action={!data.closed && <span className="ui:text-support ui:text-text-3">{openNote}</span>} />}
  </div>;
}

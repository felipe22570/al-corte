import Link from "next/link";
import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import type { PaymentMonthSummary } from "@/lib/domain/months";
import { formatMonth } from "@/lib/format";
import { v2Routes } from "@/lib/routes";
import { AmountPair } from "../amount";
import { Chip } from "../chip";
import { cx } from "../cx";
import { cardMonthAmount, monthChip, monthStateDetail, type CardIdentity } from "./month-model";

export type MonthGroup = { key: string; title?: string; months: PaymentMonthSummary[]; footer?: ReactNode };

function MonthCell({ value }: { value: { cop: PaymentMonthSummary["total"]; usd: PaymentMonthSummary["totalUsd"] } | null }) {
  if (!value) return <span className="ui:text-text-3">—</span>;
  return <AmountPair cop={value.cop} usd={value.usd} stacked />;
}

/** Payment months as a dense table (Inicio, Meses): state, one column per card and the total, each row linked to its month. */
export function MonthsTable({ groups, cards, today, caption }: { groups: MonthGroup[]; cards: CardIdentity[]; today: IsoDate; caption: string }) {
  const columns = 3 + cards.length;
  return <div className="ui:overflow-x-auto">
    <table className="ui:w-full ui:border-collapse ui:text-body" style={{ minWidth: `${Math.max(36, 20 + cards.length * 9)}rem` }}>
      <caption className="ui:sr-only">{caption}</caption>
      <thead>
        <tr className="ui:text-left ui:text-label ui:uppercase ui:text-text-3">
          <th scope="col" className="ui:pr-3 ui:pb-2.5 ui:font-semibold">Mes</th>
          <th scope="col" className="ui:px-3 ui:pb-2.5 ui:font-semibold">Estado</th>
          {cards.map((card) => <th key={card.id} scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold">{card.name}</th>)}
          <th scope="col" className="ui:pl-3 ui:pb-2.5 ui:text-right ui:font-semibold">Total</th>
        </tr>
      </thead>
      {groups.map((group) => <tbody key={group.key}>
        {group.title && <tr><th scope="rowgroup" colSpan={columns} className="ui:border-t ui:border-line ui:pt-4 ui:pb-2 ui:text-left ui:text-label ui:uppercase ui:text-text-3">{group.title}</th></tr>}
        {group.months.map((month) => {
          const chip = monthChip(month);
          const detail = monthStateDetail(month, today);
          const empty = month.statements.length === 0;
          return <tr key={month.month} className="ui:border-t ui:border-line">
            <th scope="row" className="ui:py-3 ui:pr-3 ui:text-left ui:font-normal">{empty ? formatMonth(month.month, "long") : <Link href={v2Routes.month(month.month)}>{formatMonth(month.month, "long")}</Link>}</th>
            <td className="ui:px-3 ui:py-3"><span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-2"><Chip variant={chip.variant}>{chip.label}</Chip>{detail && <span className="ui:text-support ui:text-text-3">{detail}</span>}</span></td>
            {cards.map((card) => <td key={card.id} className="ui:px-3 ui:py-3 ui:text-right"><MonthCell value={empty ? null : cardMonthAmount(month, card.id)} /></td>)}
            <td className={cx("ui:py-3 ui:pl-3 ui:text-right", !empty && "ui:font-semibold")}><MonthCell value={empty ? null : { cop: month.total, usd: month.totalUsd }} /></td>
          </tr>;
        })}
        {group.footer && <tr><td colSpan={columns} className="ui:border-t ui:border-line ui:pt-3 ui:text-support">{group.footer}</td></tr>}
      </tbody>)}
    </table>
  </div>;
}

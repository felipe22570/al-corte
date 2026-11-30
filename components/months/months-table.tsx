import Link from "next/link";
import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import type { PaymentMonthSummary } from "@/lib/domain/months";
import { formatMonth } from "@/lib/format";
import { appRoutes } from "@/lib/routes";
import { AmountPair } from "../amount";
import { Chip } from "../chip";
import { cx } from "../cx";
import { cardMonthAmount, monthChip, monthStateDetail, type CardIdentity } from "./month-model";

export type MonthGroup = { key: string; title?: string; months: PaymentMonthSummary[]; footer?: ReactNode };

function MonthCell({ value }: { value: { cop: PaymentMonthSummary["total"]; usd: PaymentMonthSummary["totalUsd"] } | null }) {
  if (!value) return <span className="text-text-3">—</span>;
  return <AmountPair cop={value.cop} usd={value.usd} stacked />;
}

/** Payment months as a dense table (Inicio, Meses): state, one column per card and the total, each row linked to its month. */
export function MonthsTable({ groups, cards, today, caption }: { groups: MonthGroup[]; cards: CardIdentity[]; today: IsoDate; caption: string }) {
  const columns = 3 + cards.length;
  return <div className="overflow-x-auto">
    <table className="w-full border-collapse text-body" style={{ minWidth: `${Math.max(36, 20 + cards.length * 9)}rem` }}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-left text-label uppercase text-text-3">
          <th scope="col" className="pr-3 pb-2.5 font-semibold">Mes</th>
          <th scope="col" className="px-3 pb-2.5 font-semibold">Estado</th>
          {cards.map((card) => <th key={card.id} scope="col" className="px-3 pb-2.5 text-right font-semibold">{card.name}</th>)}
          <th scope="col" className="pl-3 pb-2.5 text-right font-semibold">Total</th>
        </tr>
      </thead>
      {groups.map((group) => <tbody key={group.key}>
        {group.title && <tr><th scope="rowgroup" colSpan={columns} className="border-t border-line pt-4 pb-2 text-left text-label uppercase text-text-3">{group.title}</th></tr>}
        {group.months.map((month) => {
          const chip = monthChip(month);
          const detail = monthStateDetail(month, today);
          const empty = month.statements.length === 0;
          return <tr key={month.month} className="border-t border-line">
            <th scope="row" className="py-3 pr-3 text-left font-normal">{empty ? formatMonth(month.month, "long") : <Link href={appRoutes.month(month.month)}>{formatMonth(month.month, "long")}</Link>}</th>
            <td className="px-3 py-3"><span className="inline-flex flex-wrap items-center gap-2"><Chip variant={chip.variant}>{chip.label}</Chip>{detail && <span className="text-support text-text-3">{detail}</span>}</span></td>
            {cards.map((card) => <td key={card.id} className="px-3 py-3 text-right"><MonthCell value={empty ? null : cardMonthAmount(month, card.id)} /></td>)}
            <td className={cx("py-3 pl-3 text-right", !empty && "font-semibold")}><MonthCell value={empty ? null : { cop: month.total, usd: month.totalUsd }} /></td>
          </tr>;
        })}
        {group.footer && <tr><td colSpan={columns} className="border-t border-line pt-3 text-support">{group.footer}</td></tr>}
      </tbody>)}
    </table>
  </div>;
}

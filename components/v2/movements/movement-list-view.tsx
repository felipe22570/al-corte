import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { IsoDate } from "@/lib/domain/dates";
import { formatMoney, formatSignedMoney } from "@/lib/format";
import type { HistoryRow } from "@/lib/history-types";
import type { MovementList } from "@/lib/queries/movement-view";
import { v2Routes } from "@/lib/routes";
import { AmountPair } from "../amount";
import { buttonClasses, ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { EmptyState } from "../empty-state";
import { PageHeader } from "../page-header";
import { MovementFilters } from "./movement-filters";
import { dayGroups, dayLabel, isCredit, monthTitle, movementKind, movementTotals, shiftMonth } from "./movement-model";

/** Movements shown per "Ver más". */
export const MOVEMENTS_PAGE = 100;

type Filters = { mes: string; tarjeta?: string; categoria?: string; tipo?: string; q?: string; pagina: number };

function query(filters: Filters, change: Partial<Filters>) {
  const next = { ...filters, ...change };
  return { mes: next.mes, tarjeta: next.tarjeta, categoria: next.categoria, tipo: next.tipo, q: next.q, pagina: next.pagina > 1 ? next.pagina : undefined };
}

function amountOf(row: HistoryRow) {
  return isCredit(row.type) ? formatSignedMoney(row.amount, row.currency, "credit") : formatMoney(row.amount, row.currency);
}

/** Movimientos (plan 51, F7): the purchase month with arrows, filters in one row and a dense list by day. */
export function MovementListView({ data, filters, today }: { data: MovementList; filters: Filters; today: IsoDate }) {
  const { cards, categories, filtered, positions, hasFilters } = data;
  const currentMonth = today.slice(0, 7);
  const shown = filtered.slice(0, filters.pagina * MOVEMENTS_PAGE);
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const categoryName = (id: string | null) => (id && categories.find((category) => category.id === id)?.name) || "Sin categoría";
  const totals = movementTotals(filtered);
  const arrow = (month: string, label: string, Icon: typeof ChevronLeft) => <Link href={v2Routes.movements(query(filters, { mes: month, pagina: 1 }))} aria-label={label} data-v2-button="" className={buttonClasses("more")}>
    <Icon aria-hidden="true" className="ui:size-5" strokeWidth={1.75} />
  </Link>;
  const next = shiftMonth(filters.mes, 1);
  return <>
    <PageHeader title="Movimientos" actions={<div className="ui:flex ui:items-center ui:gap-2">
      <span className="ui:mr-1 ui:text-support ui:text-text-3 ui:max-md:sr-only">Mes de compra</span>
      {arrow(shiftMonth(filters.mes, -1), "Mes anterior", ChevronLeft)}
      <span className="ui:min-w-32.5 ui:text-center ui:font-semibold ui:max-md:min-w-24">{monthTitle(filters.mes)}</span>
      {next <= currentMonth ? arrow(next, "Mes siguiente", ChevronRight) : <span aria-hidden="true" className="ui:size-9 ui:max-md:size-11" />}
    </div>} />
    <MovementFilters filters={filters} cards={cards} categories={categories} />
    {!shown.length ? <EmptyState {...(hasFilters ? { text: "Sin movimientos con estos filtros" } : { title: `Sin movimientos en ${monthTitle(filters.mes).split(" ")[0]!.toLocaleLowerCase("es-CO")}` })}
      action={hasFilters ? <ButtonLink href={v2Routes.movements({ mes: filters.mes })}>Limpiar filtros</ButtonLink>
        : cards.length ? <ButtonLink href={v2Routes.newMovement()} variant="soft">Nuevo gasto</ButtonLink> : <Link href={v2Routes.newCard}>Agregar una tarjeta</Link>} />
      : <section aria-label="Lista de movimientos" className="ui:flex ui:min-w-0 ui:flex-col ui:rounded-panel ui:bg-surface ui:px-6 ui:pt-2 ui:pb-6 ui:max-md:bg-transparent ui:max-md:p-0">
        {/* Desktop: one table with a header row per day. */}
        <table className="ui:w-full ui:border-collapse ui:max-md:hidden">
          <caption className="ui:sr-only">Movimientos de {monthTitle(filters.mes)}</caption>
          <thead className="ui:sr-only"><tr><th scope="col">Comercio</th><th scope="col">Categoría</th><th scope="col">Tarjeta</th><th scope="col">Tipo</th><th scope="col">Valor</th></tr></thead>
          {dayGroups(shown).map((group) => <tbody key={group.date}>
            <tr>
              <th scope="rowgroup" colSpan={4} className="ui:pt-5 ui:pb-2 ui:text-left ui:text-support ui:font-semibold ui:text-text-2">{dayLabel(group.date, today)}</th>
              <td className="ui:pt-5 ui:pb-2 ui:text-right ui:text-support ui:text-text-2"><AmountPair cop={group.totals.COP} usd={group.totals.USD} className="ui:justify-end" /></td>
            </tr>
            {group.rows.map((row) => {
              const card = cardById.get(row.card_id);
              return <tr key={row.id} className="ui:border-t ui:border-line">
                <td className="ui:py-2.5 ui:pr-3"><Link href={v2Routes.movement(row.id)} className="ui:text-text ui:no-underline">{row.merchant || movementKind(row)}</Link></td>
                <td className="ui:px-3 ui:py-2.5 ui:text-text-3">{categoryName(row.category_id)}</td>
                <td className="ui:whitespace-nowrap ui:px-3 ui:py-2.5">{card && <span className="ui:inline-flex ui:items-center ui:gap-2"><CardDot color={card.color} size="sm" />{card.name}</span>}</td>
                <td className="ui:whitespace-nowrap ui:px-3 ui:py-2.5 ui:text-text-2">{movementKind(row, positions.get(row.id))}</td>
                <td className="ui:whitespace-nowrap ui:py-2.5 ui:pl-3 ui:text-right ui:font-semibold ui:tabular-nums">{amountOf(row)}</td>
              </tr>;
            })}
          </tbody>)}
        </table>
        {/* Phone: one block per day, as in movimientos-movil.html. */}
        <div className="ui:flex ui:flex-col ui:md:hidden">
          {dayGroups(shown).map((group) => <section key={group.date} aria-label={dayLabel(group.date, today)} className="ui:flex ui:flex-col">
            <div className="ui:flex ui:justify-between ui:gap-3 ui:px-1 ui:pt-3.5 ui:pb-1.5 ui:text-support ui:font-semibold ui:text-text-2">
              <span>{dayLabel(group.date, today)}</span><AmountPair cop={group.totals.COP} usd={group.totals.USD} className="ui:justify-end" />
            </div>
            <div className="ui:flex ui:flex-col ui:rounded-panel ui:bg-surface ui:px-4 ui:py-1">
              {group.rows.map((row) => {
                const card = cardById.get(row.card_id);
                return <Link key={row.id} href={v2Routes.movement(row.id)} data-v2-button="" className="ui:flex ui:min-h-14 ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-2 ui:text-text ui:no-underline ui:first:border-t-0">
                  <span className="ui:flex ui:min-w-0 ui:items-center ui:gap-2.5">
                    {card && <CardDot color={card.color} size="sm" />}
                    <span className="ui:min-w-0">{row.merchant || movementKind(row)}{card && <span className="ui:sr-only">, {card.name} ···· {card.last4}</span>}<span className="ui:block ui:text-support ui:text-text-3">{[row.category_id || !isCredit(row.type) ? categoryName(row.category_id) : null, movementKind(row, positions.get(row.id))].filter(Boolean).join(" · ")}</span></span>
                  </span>
                  <span className="ui:whitespace-nowrap ui:font-semibold ui:tabular-nums">{amountOf(row)}</span>
                </Link>;
              })}
            </div>
          </section>)}
        </div>
        <div className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:pt-4 ui:max-md:mt-3 ui:max-md:border-0 ui:max-md:px-1">
          <span className="ui:inline-flex ui:flex-wrap ui:gap-x-1.5">{filtered.length} {filtered.length === 1 ? "movimiento" : "movimientos"} ·<AmountPair cop={totals.COP} usd={totals.USD} /></span>
          {filtered.length > shown.length && <Link href={v2Routes.movements(query(filters, { pagina: filters.pagina + 1 }))} scroll={false}>Ver más</Link>}
        </div>
      </section>}
  </>;
}

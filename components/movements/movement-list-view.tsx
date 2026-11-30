import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { IsoDate } from "@/lib/domain/dates";
import { formatMoney, formatSignedMoney } from "@/lib/format";
import type { HistoryRow } from "@/lib/history-types";
import type { MovementList } from "@/lib/queries/movement-view";
import { appRoutes } from "@/lib/routes";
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
  const arrow = (month: string, label: string, Icon: typeof ChevronLeft) => <Link href={appRoutes.movements(query(filters, { mes: month, pagina: 1 }))} aria-label={label} data-button="" className={buttonClasses("more")}>
    <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
  </Link>;
  const next = shiftMonth(filters.mes, 1);
  return <>
    <PageHeader title="Movimientos" actions={<div className="flex items-center gap-2">
      <span className="mr-1 text-support text-text-3 max-md:sr-only">Mes de compra</span>
      {arrow(shiftMonth(filters.mes, -1), "Mes anterior", ChevronLeft)}
      <span className="min-w-32.5 text-center font-semibold max-md:min-w-24">{monthTitle(filters.mes)}</span>
      {next <= currentMonth ? arrow(next, "Mes siguiente", ChevronRight) : <span aria-hidden="true" className="size-9 max-md:size-11" />}
    </div>} />
    <MovementFilters filters={filters} cards={cards} categories={categories} />
    {!shown.length ? <EmptyState {...(hasFilters ? { text: "Sin movimientos con estos filtros" } : { title: `Sin movimientos en ${monthTitle(filters.mes).split(" ")[0]!.toLocaleLowerCase("es-CO")}` })}
      action={hasFilters ? <ButtonLink href={appRoutes.movements({ mes: filters.mes })}>Limpiar filtros</ButtonLink>
        : cards.length ? <ButtonLink href={appRoutes.newMovement()} variant="soft">Nuevo gasto</ButtonLink> : <Link href={appRoutes.newCard}>Agregar una tarjeta</Link>} />
      : <section aria-label="Lista de movimientos" className="flex min-w-0 flex-col rounded-panel bg-surface px-6 pt-2 pb-6 max-md:bg-transparent max-md:p-0">
        {/* Desktop: one table with a header row per day. */}
        <table className="w-full border-collapse max-md:hidden">
          <caption className="sr-only">Movimientos de {monthTitle(filters.mes)}</caption>
          <thead className="sr-only"><tr><th scope="col">Comercio</th><th scope="col">Categoría</th><th scope="col">Tarjeta</th><th scope="col">Tipo</th><th scope="col">Valor</th></tr></thead>
          {dayGroups(shown).map((group) => <tbody key={group.date}>
            <tr>
              <th scope="rowgroup" colSpan={4} className="pt-5 pb-2 text-left text-support font-semibold text-text-2">{dayLabel(group.date, today)}</th>
              <td className="pt-5 pb-2 text-right text-support text-text-2"><AmountPair cop={group.totals.COP} usd={group.totals.USD} className="justify-end" /></td>
            </tr>
            {group.rows.map((row) => {
              const card = cardById.get(row.card_id);
              return <tr key={row.id} className="border-t border-line">
                <td className="py-2.5 pr-3"><Link href={appRoutes.movement(row.id)} className="text-text no-underline">{row.merchant || movementKind(row)}</Link></td>
                <td className="px-3 py-2.5 text-text-3">{categoryName(row.category_id)}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{card && <span className="inline-flex items-center gap-2"><CardDot color={card.color} size="sm" />{card.name}</span>}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{movementKind(row, positions.get(row.id))}</td>
                <td className="whitespace-nowrap py-2.5 pl-3 text-right font-semibold tabular-nums">{amountOf(row)}</td>
              </tr>;
            })}
          </tbody>)}
        </table>
        {/* Phone: one block per day, as in movimientos-movil.html. */}
        <div className="flex flex-col md:hidden">
          {dayGroups(shown).map((group) => <section key={group.date} aria-label={dayLabel(group.date, today)} className="flex flex-col">
            <div className="flex justify-between gap-3 px-1 pt-3.5 pb-1.5 text-support font-semibold text-text-2">
              <span>{dayLabel(group.date, today)}</span><AmountPair cop={group.totals.COP} usd={group.totals.USD} className="justify-end" />
            </div>
            <div className="flex flex-col rounded-panel bg-surface px-4 py-1">
              {group.rows.map((row) => {
                const card = cardById.get(row.card_id);
                return <Link key={row.id} href={appRoutes.movement(row.id)} data-button="" className="flex min-h-14 items-center justify-between gap-3 border-t border-line py-2 text-text no-underline first:border-t-0">
                  <span className="flex min-w-0 items-center gap-2.5">
                    {card && <CardDot color={card.color} size="sm" />}
                    <span className="min-w-0">{row.merchant || movementKind(row)}{card && <span className="sr-only">, {card.name} ···· {card.last4}</span>}<span className="block text-support text-text-3">{[row.category_id || !isCredit(row.type) ? categoryName(row.category_id) : null, movementKind(row, positions.get(row.id))].filter(Boolean).join(" · ")}</span></span>
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums">{amountOf(row)}</span>
                </Link>;
              })}
            </div>
          </section>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 max-md:mt-3 max-md:border-0 max-md:px-1">
          <span className="inline-flex flex-wrap gap-x-1.5">{filtered.length} {filtered.length === 1 ? "movimiento" : "movimientos"} ·<AmountPair cop={totals.COP} usd={totals.USD} /></span>
          {filtered.length > shown.length && <Link href={appRoutes.movements(query(filters, { pagina: filters.pagina + 1 }))} scroll={false}>Ver más</Link>}
        </div>
      </section>}
  </>;
}

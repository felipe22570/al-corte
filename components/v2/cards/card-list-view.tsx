import Link from "next/link";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatMoney, formatPercent } from "@/lib/format";
import type { CardList, CardListEntry } from "@/lib/queries/card-list";
import { v2Routes } from "@/lib/routes";
import { AmountPair } from "../amount";
import { ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { EmptyState } from "../empty-state";
import { PageHeader } from "../page-header";
import { Panel } from "../panel";
import { StatBlock } from "../stat-block";
import { AvailableCredit } from "../available-credit";
import { UtilizationBar } from "../utilization-bar";
import { cardCounts, cardTerms } from "./card-model";
import { UnarchiveCardButton } from "./unarchive-card-button";

function Figure({ label, cop, usd, detail, estimated, big = false }: { label: string; cop: CardListEntry["open"]["cop"]; usd: CardListEntry["open"]["usd"]; detail?: string | null; estimated?: boolean; big?: boolean }) {
  return <StatBlock label={label}
    value={<AmountPair cop={cop} usd={usd} size={big ? "md" : "sm"} stacked="start" />}
    hint={(detail || estimated) && <span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-2">{detail}{estimated && <Chip variant="estimated">Estimado</Chip>}</span>} />;
}

function CardRow({ entry, today }: { entry: CardListEntry; today: IsoDate }) {
  const { card, nextPayment, debt, open } = entry;
  const counts = cardCounts(entry.installmentsInProgress.length, entry.subscriptions);
  return <section aria-labelledby={`tarjeta-${card.id}`} className="ui:flex ui:min-w-0 ui:flex-col ui:gap-5 ui:rounded-panel ui:bg-surface ui:p-6 ui:max-md:p-4">
    <div className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3">
      <span className="ui:flex ui:min-w-0 ui:flex-wrap ui:items-center ui:gap-x-3 ui:gap-y-1">
        <CardDot color={card.color} className="ui:size-4" />
        <h2 id={`tarjeta-${card.id}`} className="ui:m-0 ui:font-display ui:text-amount-sm"><Link href={v2Routes.card(card.id)} className="ui:text-text ui:no-underline">{card.name} {card.bank}</Link></h2>
        <span className="ui:text-support ui:text-text-3">{cardTerms(card)}</span>
      </span>
      {counts && <span className="ui:text-support ui:text-text-2">{counts}</span>}
    </div>
    <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,12.5rem),1fr))] ui:gap-6">
      {nextPayment
        ? <Figure big label="Próximo pago" cop={nextPayment.cop} usd={nextPayment.usd} estimated={nextPayment.estimated} detail={nextPayment.dueDate < today ? `Venció el ${formatDateShort(nextPayment.dueDate, today)}` : formatDateShort(nextPayment.dueDate, today)} />
        : <StatBlock label="Próximo pago" value={<span className="ui:font-display ui:text-amount-sm">Al día</span>} />}
      <StatBlock label="Cupo disponible" value={<AvailableCredit available={card.available} className="ui:font-display ui:text-amount-sm ui:tabular-nums" />}
        hint={<span className="ui:flex ui:flex-col ui:gap-1.5"><UtilizationBar percent={card.utilization.times(100).toNumber()} color={card.color} /><span>{formatPercent(card.utilization)} usado de {formatMoney(card.creditLimit ?? card.available.plus(card.used), "COP")}</span></span>} />
      {debt && <Figure label="Deuda total" cop={debt.cop} usd={debt.usd} estimated={debt.estimated} />}
      <Figure label="Extracto abierto" cop={open.cop} usd={open.usd} estimated={open.estimated} detail={`Corta el ${formatDateShort(open.cutoffDate, today)}`} />
    </div>
  </section>;
}

/** Tarjetas of the new interface (plan 49): each active card with its four figures and the archived ones apart. */
export function CardListView({ list, today }: { list: CardList; today: IsoDate }) {
  const add = <ButtonLink href={v2Routes.newCard}>Agregar tarjeta</ButtonLink>;
  return <>
    <PageHeader title="Tarjetas" actions={list.active.length > 0 && add} />
    {list.active.length === 0 && <EmptyState title="Agrega tu primera tarjeta" action={<ButtonLink href={v2Routes.newCard} variant="primary">Agregar tarjeta</ButtonLink>} />}
    {list.active.map((entry) => <CardRow key={entry.card.id} entry={entry} today={today} />)}
    {list.archived.length > 0 && <Panel title="Archivadas" titleId="tarjetas-archivadas">
      <div className="ui:flex ui:flex-col">
        {list.archived.map((entry, index) => <div key={entry.card.id} className={index > 0 ? "ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-3" : "ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:py-3"}>
          <span className="ui:flex ui:min-w-0 ui:flex-wrap ui:items-center ui:gap-x-2.5 ui:gap-y-1">
            <CardDot color={entry.card.color} />
            <span>{entry.card.name} {entry.card.bank}</span>
            <span className="ui:text-support ui:text-text-3">···· {entry.card.last4}{entry.card.used.isZero() ? " · sin saldo" : ""}</span>
            {!entry.card.used.isZero() && <span className="ui:text-support ui:text-text-3">· saldo <AmountPair cop={entry.card.copUsed ?? entry.card.used} usd={entry.card.usdNet ?? "0"} /></span>}
          </span>
          <span className="ui:flex ui:items-center ui:gap-4 ui:text-support">
            <Link href={v2Routes.card(entry.card.id)}>Ver historial</Link>
            <UnarchiveCardButton id={entry.card.id} name={entry.card.name} />
          </span>
        </div>)}
      </div>
    </Panel>}
  </>;
}

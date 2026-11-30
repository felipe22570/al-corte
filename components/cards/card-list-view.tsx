import Link from "next/link";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatMoney, formatPercent } from "@/lib/format";
import type { CardList, CardListEntry } from "@/lib/queries/card-list";
import { appRoutes } from "@/lib/routes";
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
    hint={(detail || estimated) && <span className="inline-flex flex-wrap items-center gap-2">{detail}{estimated && <Chip variant="estimated">Estimado</Chip>}</span>} />;
}

function CardRow({ entry, today }: { entry: CardListEntry; today: IsoDate }) {
  const { card, nextPayment, debt, open } = entry;
  const counts = cardCounts(entry.installmentsInProgress.length, entry.subscriptions);
  return <section aria-labelledby={`tarjeta-${card.id}`} className="flex min-w-0 flex-col gap-5 rounded-panel bg-surface p-6 max-md:p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <CardDot color={card.color} className="size-4" />
        <h2 id={`tarjeta-${card.id}`} className="m-0 font-display text-amount-sm"><Link href={appRoutes.card(card.id)} className="text-text no-underline">{card.name} {card.bank}</Link></h2>
        <span className="text-support text-text-3">{cardTerms(card)}</span>
      </span>
      {counts && <span className="text-support text-text-2">{counts}</span>}
    </div>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12.5rem),1fr))] gap-6">
      {nextPayment
        ? <Figure big label="Próximo pago" cop={nextPayment.cop} usd={nextPayment.usd} estimated={nextPayment.estimated} detail={nextPayment.dueDate < today ? `Venció el ${formatDateShort(nextPayment.dueDate, today)}` : formatDateShort(nextPayment.dueDate, today)} />
        : <StatBlock label="Próximo pago" value={<span className="font-display text-amount-sm">Al día</span>} />}
      <StatBlock label="Cupo disponible" value={<AvailableCredit available={card.available} className="font-display text-amount-sm tabular-nums" />}
        hint={<span className="flex flex-col gap-1.5"><UtilizationBar percent={card.utilization.times(100).toNumber()} color={card.color} /><span>{formatPercent(card.utilization)} usado de {formatMoney(card.creditLimit ?? card.available.plus(card.used), "COP")}</span></span>} />
      {debt && <Figure label="Deuda total" cop={debt.cop} usd={debt.usd} estimated={debt.estimated} />}
      <Figure label="Extracto abierto" cop={open.cop} usd={open.usd} estimated={open.estimated} detail={`Corta el ${formatDateShort(open.cutoffDate, today)}`} />
    </div>
  </section>;
}

/** Tarjetas (plan 49): each active card with its four figures and the archived ones apart. */
export function CardListView({ list, today }: { list: CardList; today: IsoDate }) {
  const add = <ButtonLink href={appRoutes.newCard}>Agregar tarjeta</ButtonLink>;
  return <>
    <PageHeader title="Tarjetas" actions={list.active.length > 0 && add} />
    {list.active.length === 0 && <EmptyState title="Agrega tu primera tarjeta" action={<ButtonLink href={appRoutes.newCard} variant="primary">Agregar tarjeta</ButtonLink>} />}
    {list.active.map((entry) => <CardRow key={entry.card.id} entry={entry} today={today} />)}
    {list.archived.length > 0 && <Panel title="Archivadas" titleId="tarjetas-archivadas">
      <div className="flex flex-col">
        {list.archived.map((entry, index) => <div key={entry.card.id} className={index > 0 ? "flex flex-wrap items-center justify-between gap-3 border-t border-line py-3" : "flex flex-wrap items-center justify-between gap-3 py-3"}>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <CardDot color={entry.card.color} />
            <span>{entry.card.name} {entry.card.bank}</span>
            <span className="text-support text-text-3">···· {entry.card.last4}{entry.card.used.isZero() ? " · sin saldo" : ""}</span>
            {!entry.card.used.isZero() && <span className="text-support text-text-3">· saldo <AmountPair cop={entry.card.copUsed ?? entry.card.used} usd={entry.card.usdNet ?? "0"} /></span>}
          </span>
          <span className="flex items-center gap-4 text-support">
            <Link href={appRoutes.card(entry.card.id)}>Ver historial</Link>
            <UnarchiveCardButton id={entry.card.id} name={entry.card.name} />
          </span>
        </div>)}
      </div>
    </Panel>}
  </>;
}

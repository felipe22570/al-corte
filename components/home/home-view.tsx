import Link from "next/link";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateLong, formatMoney, formatMonth, formatPercent } from "@/lib/format";
import type { AttentionItem, Home } from "@/lib/queries/home";
import { appRoutes } from "@/lib/routes";
import { Alert } from "../alert";
import { Amount, AmountPair, currencyPair } from "../amount";
import { ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { EmptyState } from "../empty-state";
import { InfoTip } from "../info-tip";
import { MonthColumns } from "../month-columns";
import { cardsInMonths, cutoffMonthName, homeMonthColumns, homeMonthRows, monthChip, orderedMonths, relativeDays, weekdayDate, type CardIdentity } from "../months/month-model";
import { MonthsTable } from "../months/months-table";
import { HeroPanel, Panel } from "../panel";
import { PageHeader } from "../page-header";
import { SavedToast } from "../saved-toast";
import { Row, RowList } from "../row";
import { StackedBar } from "../stacked-bar";
import { AvailableCredit } from "../available-credit";
import { UtilizationBar } from "../utilization-bar";

function NextPayment({ home, cards, today }: { home: Home; cards: Map<string, CardIdentity>; today: IsoDate }) {
  const next = home.nextPayment;
  if (!next) {
    // Nothing cut to pay: the current month leads, with its state ("Sin extractos" when it has none).
    const current = home.overview.current;
    const chip = monthChip(current);
    const pair = currencyPair(current.total, current.totalUsd);
    return <HeroPanel label="Este mes">
      <div className="flex flex-col gap-3">
        <span className="inline-flex flex-wrap items-center gap-2 text-label uppercase text-text-2">{formatMonth(current.month, "long")} <Chip variant={chip.variant}>{chip.label}</Chip></span>
        {current.statements.length > 0 && <Amount size="hero" {...pair.main} second={pair.second} />}
        {current.statements.length > 0 && <Link href={appRoutes.month(current.month)} className="text-support">Ver {formatMonth(current.month, "name")}</Link>}
      </div>
    </HeroPanel>;
  }
  const pair = currencyPair(next.cop, next.usd);
  return <HeroPanel label="Próximo pago">
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] items-center gap-8 max-md:gap-5">
      <div className="flex flex-col gap-3">
        <span className="text-label uppercase text-text-2">Próximo pago · {weekdayDate(next.dueDate, today)} · {relativeDays(next.dueDate, today)}</span>
        <Amount size="hero" {...pair.main} second={pair.second} />
        <span className="flex flex-wrap items-center gap-4">
          {next.estimated && <Chip variant="estimated">Estimado</Chip>}
          <Link href={appRoutes.month(next.month)} className="text-support">Ver {formatMonth(next.month, "name")}</Link>
        </span>
      </div>
      <div className="flex flex-col gap-3.5">
        <StackedBar items={next.statements.map((statement) => ({ key: statement.statementId, label: cards.get(statement.cardId)?.name ?? "Tarjeta", color: cards.get(statement.cardId)?.color ?? "card-6", value: statement.cop }))} />
        {next.statements.map((statement, index) => {
          const card = cards.get(statement.cardId);
          return <div key={statement.statementId} className={index > 0 ? "flex items-center justify-between gap-3 border-t border-field-border pt-3.5" : "flex items-center justify-between gap-3"}>
            <span className="flex min-w-0 items-center gap-2.5">
              {card && <CardDot color={card.color} />}
              <span className="min-w-0"><Link href={appRoutes.card(statement.cardId)} className="text-text no-underline">{card?.name ?? "Tarjeta"}</Link><span className="block text-support text-text-3">···· {card?.last4}</span></span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <AmountPair size="sm" cop={statement.cop} usd={statement.usd} stacked />
              <Link href={appRoutes.statementPayment(statement.cardId, statement.cutoffDate)} className="text-support">Registrar pago</Link>
            </span>
          </div>;
        })}
      </div>
    </div>
  </HeroPanel>;
}

function Cards({ home }: { home: Home }) {
  const used = home.creditUsed;
  const help = "Saldo usado de todas tus tarjetas, incluidas las archivadas con saldo. No es la deuda de un extracto.";
  return <Panel title="Tarjetas" titleId="inicio-tarjetas" actions={<span className="inline-flex flex-wrap items-center gap-2 text-support text-text-2">
    Cupo usado<InfoTip>{used.fxEstimated ? `${help} Sin TRM vigente, los dólares se valoran con la TRM de cada compra.` : help}</InfoTip>
    <span className="font-semibold text-text"><AmountPair cop={used.cop} usd={used.usd} /></span>
  </span>}>
    {home.activeCards.map((card, index) => <div key={card.id} className={index > 0 ? "flex flex-col gap-2 border-t border-line pt-4" : "flex flex-col gap-2"}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="flex items-center gap-2"><CardDot color={card.color} size="sm" /><Link href={appRoutes.card(card.id)} className="text-text no-underline">{card.name} ···· {card.last4}</Link></span>
        <span><AvailableCredit available={card.available} className="font-display text-amount-sm tabular-nums" suffix={<> <span className="text-support text-text-3">disponibles</span></>} /></span>
      </div>
      <UtilizationBar percent={card.utilization.times(100).toNumber()} color={card.color} />
      <span className="text-support text-text-3">{formatPercent(card.utilization)} usado de {formatMoney(card.creditLimit ?? card.available.plus(card.used), "COP")}</span>
    </div>)}
  </Panel>;
}

function attentionRow(item: AttentionItem, cards: Map<string, CardIdentity>) {
  const name = (cardId: string) => cards.get(cardId)?.name ?? "Tarjeta";
  const amount = (cop: AttentionItem & { kind: "overdue" | "due_soon" }) => [formatMoney(cop.statement.cop, "COP"), cop.statement.usd.isZero() ? null : formatMoney(cop.statement.usd, "USD")].filter(Boolean).join(" y ");
  switch (item.kind) {
    case "overdue":
      return <Row key={`o-${item.statement.statementId}`} label={<span className="font-semibold text-danger">Extracto vencido</span>} detail={`${name(item.statement.cardId)} · ${amount(item)}`}
        value={<Link href={appRoutes.month(item.statement.month)} className="text-support">Ver {formatMonth(item.statement.month, "name")}</Link>} />;
    case "due_soon":
      return <Row key={`d-${item.statement.statementId}`} label={<span className="font-semibold text-warning">{item.days === 0 ? "Vence hoy" : item.days === 1 ? "Vence mañana" : `Vence en ${item.days} días`}</span>} detail={`${name(item.statement.cardId)} · ${amount(item)}`}
        value={<Link href={appRoutes.statementPayment(item.statement.cardId, item.statement.cutoffDate)} className="text-support">Registrar pago</Link>} />;
    case "drafts":
      return <Row key="drafts" label={item.count === 1 ? "1 movimiento por confirmar" : `${item.count} movimientos por confirmar`} value={<Link href={appRoutes.drafts} className="text-support">Revisar</Link>} />;
    case "reconcile":
      return <Row key={`r-${item.cardId}-${item.cutoffDate}`} label={`Extracto de ${cutoffMonthName(item.cutoffDate)}`} detail={name(item.cardId)}
        value={<Link href={appRoutes.statementReconcile(item.cardId, item.cutoffDate)} className="text-support">Conciliar</Link>} />;
    case "price_change":
      return <Row key={`p-${item.draftId}`} label={`${item.name} cobró ${formatMoney(item.charged, item.currency)}`} detail={`esperado ${formatMoney(item.expected, item.currency)}`}
        value={<Link href={appRoutes.drafts} className="text-support">Confirmar</Link>} />;
  }
}

/** Inicio (plan 48): next payment, cards with "Cupo usado", "Para atender" and payment months. */
export function HomeView({ home, today, saved = false }: { home: Home; today: IsoDate; /** Back from Nuevo gasto (plan 51). */ saved?: boolean }) {
  const identities: CardIdentity[] = home.cards.map((card) => ({ id: card.id, name: card.name, last4: card.last4, color: card.color, archived: card.archived }));
  const byId = new Map(identities.map((card) => [card.id, card]));
  const months = orderedMonths(home.overview);
  const highlighted = home.nextPayment?.month ?? home.overview.current.month;
  const columns = homeMonthColumns({ months, cards: identities, highlighted, today, href: appRoutes.month });
  const rows = homeMonthRows(months, highlighted);
  const tableCards = cardsInMonths(rows, identities);
  const shown = months.filter((month) => columns.some((column) => column.key === month.month));
  const legendCards = identities.filter((card) => shown.some((month) => month.cards.some((item) => item.cardId === card.id)));
  const incomplete = months.some((month) => !month.complete);
  const lastFuture = home.overview.future.at(-1)?.month;
  if (!home.cards.length) {
    return <>
      <PageHeader eyebrow={formatDateLong(today, today)} title="Inicio" />
      <EmptyState title="Agrega tu primera tarjeta" action={<ButtonLink href={appRoutes.newCard} variant="primary">Agregar tarjeta</ButtonLink>} />
    </>;
  }
  return <>
    {saved && <SavedToast text="Gasto guardado" />}
    <PageHeader eyebrow={formatDateLong(today, today)} title="Inicio" />
    <NextPayment home={home} cards={byId} today={today} />
    {incomplete && <Alert tone="warning" title="Falta la TRM" action={<Link href={appRoutes.month(home.overview.current.month)}>Ver detalle</Link>}>Cobros en dólares sin equivalente en pesos</Alert>}
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21.25rem),1fr))] items-start gap-6 max-md:gap-3">
      {home.activeCards.length > 0 && <Cards home={home} />}
      {home.attention.length > 0 && <Panel title="Para atender" titleId="inicio-atender" actions={<Chip>{home.attention.length}</Chip>}>
        <RowList>{home.attention.map((item) => attentionRow(item, byId))}</RowList>
      </Panel>}
    </div>
    <Panel title="Meses" titleId="inicio-meses" actions={<span className="flex flex-wrap items-center gap-4 text-support text-text-2">
      {legendCards.map((card) => <span key={card.id} className="flex items-center gap-1.5"><CardDot color={card.color} />{card.name}</span>)}
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-bar pattern-estimated-sm" />Estimado</span>
    </span>}>
      <MonthColumns columns={columns} />
      <MonthsTable caption="Meses de pago" cards={tableCards} today={today} groups={[{ key: "meses", months: rows }]} />
      <div className="flex flex-wrap items-center gap-4 text-support">
        <Link href={appRoutes.months}>Ver todos</Link>
        {home.overview.hasLaterCommitments && lastFuture && <span className="text-text-3">Tienes compromisos después de {formatMonth(lastFuture, "long").toLocaleLowerCase("es-CO")}</span>}
      </div>
    </Panel>
  </>;
}

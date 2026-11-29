import Link from "next/link";
import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import { confirmedPaymentTotal, monthOpenGrowth, paymentMonth, previousPaymentMonth } from "@/lib/domain/months";
import { formatDateShort, formatMoney, formatMonth, formatSignedMoney, formatSpendingComparison } from "@/lib/format";
import type { MonthPage } from "@/lib/queries/month-page";
import { v2Routes } from "@/lib/routes";
import { Alert } from "../alert";
import { Amount, AmountPair, currencyPair } from "../amount";
import { ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { cx } from "../cx";
import { InfoTip } from "../info-tip";
import { HeroPanel, Panel } from "../panel";
import { PageHeader } from "../page-header";
import { stackedBarSegments } from "../stacked-bar";
import { StatBlock } from "../stat-block";
import {
  canRegisterPayment, categoryRows, conceptRows, cutoffMonthName, groupMonthStatements, monthChip, monthDueDate, paymentMarks,
  projectedSubscriptions, relativeDays, statementChip, statementEstimated, statementTotals, weekdayDate, type CardIdentity, type ConceptRow,
} from "./month-model";
import { StatementMarkMenu } from "./statement-mark-menu";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const conceptFills = ["ui:bg-text", "ui:bg-text-2", "ui:bg-text-3", "ui:bg-dash", "ui:bg-strong-border"];
const th = "ui:pb-2.5 ui:font-semibold";

function HeroCaption({ page, today }: { page: MonthPage; today: IsoDate }) {
  const { month } = page;
  const due = monthDueDate(month);
  if (!due) return <span className="ui:text-label ui:uppercase ui:text-text-2">Sin extractos</span>;
  const date = weekdayDate(due, today).toLocaleLowerCase("es-CO");
  if (month.status === "estimated") return <span className="ui:inline-flex ui:items-center ui:gap-2 ui:text-label ui:uppercase ui:text-text-2">Total estimado · pagas el {date}<InfoTip>Se sumará lo que gastes antes de cada corte.</InfoTip></span>;
  if (month.status === "open") return <span className="ui:text-label ui:uppercase ui:text-text-2">Pagas el {date} · aún puede crecer</span>;
  if (month.status === "paid") return <span className="ui:text-label ui:uppercase ui:text-text-2">Fecha límite · {date}</span>;
  return <span className="ui:text-label ui:uppercase ui:text-text-2">{due < today ? `Venció el ${date}` : `Pagas el ${date}`} · {relativeDays(due, today)}</span>;
}

function Comparison({ page }: { page: MonthPage }) {
  const { month, previous, comparison } = page;
  const previousMonth = previousPaymentMonth(month.month);
  if (!previousMonth) return null;
  const label = `Vs. ${formatMonth(previousMonth, "name")}`;
  if (comparison.kind !== "comparable" || !previous) {
    const text = month.hasOpenStatements ? "Mes en curso" : month.hasProjection ? "Estimado" : "Comparación no disponible";
    return <StatBlock label={label} value={<span className="ui:font-display ui:text-amount-sm">{text}</span>} />;
  }
  return <StatBlock label={label} value={<span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{comparison.diff.isZero() ? "Igual" : formatSignedMoney(comparison.diff, "COP", comparison.diff.gt(0) ? "credit" : "charge")}</span>}
    hint={[comparison.diff.isZero() ? null : formatSpendingComparison(month.total, previous.total, previous.month), comparison.usd && !comparison.usd.diff.isZero() ? `En dólares: ${formatSignedMoney(comparison.usd.diff, "USD", comparison.usd.diff.gt(0) ? "credit" : "charge")}` : null].filter(Boolean).join(" · ") || undefined} />;
}

function ConceptList({ rows, currency }: { rows: ConceptRow[]; currency: "COP" | "USD" }) {
  return <div className="ui:flex ui:flex-col">
    {rows.map((row, index) => <div key={row.key} className={cx("ui:flex ui:items-center ui:justify-between ui:gap-3 ui:py-2.25", index > 0 && "ui:border-t ui:border-line")}>
      <span className="ui:inline-flex ui:items-center ui:gap-2">{currency === "COP" && <span aria-hidden="true" className={cx("ui:size-2.5 ui:rounded-bar", conceptFills[Math.min(index, conceptFills.length - 1)])} />}{row.label}{row.estimated && <Chip variant="estimated">Estimado</Chip>}</span>
      <span className={cx("ui:tabular-nums", index === 0 && currency === "COP" && "ui:font-semibold")}>{formatMoney(row.amount, currency)}</span>
    </div>)}
  </div>;
}

function HeroStats({ page, today }: { page: MonthPage; today: IsoDate }) {
  const { month, purchases, breakdown, usdBreakdown } = page;
  const monthName = formatMonth(month.month, "name");
  const stats: ReactNode[] = [];
  if (month.status === "estimated") {
    // A month made only of statements that do not exist yet: its concepts, pesos and dollars together.
    const usd = usdBreakdown ? new Map(conceptRows(usdBreakdown).map((row) => [row.key, row])) : new Map();
    const rows = conceptRows(breakdown);
    const keys = [...new Set([...rows.map((row) => row.key), ...usd.keys()])];
    return <div className="ui:flex ui:flex-col">
      {keys.map((key, index) => {
        const cop = rows.find((row) => row.key === key);
        const dollars = usd.get(key);
        return <div key={key} className={cx("ui:flex ui:items-center ui:justify-between ui:gap-3 ui:py-2.25", index > 0 && "ui:border-t ui:border-field-border")}>
          <span className="ui:inline-flex ui:items-center ui:gap-2">{cop?.label ?? dollars?.label}{(cop?.estimated || dollars?.estimated) && <Chip variant="estimated">Estimado</Chip>}</span>
          <AmountPair cop={cop?.amount ?? "0"} usd={dollars?.amount ?? "0"} />
        </div>;
      })}
    </div>;
  }
  if (month.debt && !month.hasOpenStatements) {
    const estimated = month.statements.some((statement) => statement.origin === "real" && statementEstimated(statement));
    stats.push(<StatBlock key="debt" label="Deuda total" value={<AmountPair size="sm" cop={month.debt.COP} usd={month.debt.USD} stacked="start" />} hint={estimated ? <Chip variant="estimated">Estimado</Chip> : undefined} />);
  }
  if (month.hasOpenStatements) {
    if (month.kind === "current" && month.billed.gt(0)) {
      stats.push(<StatBlock key="billed" label="Ya facturado" value={<span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(month.billed, "COP")}</span>} />);
      stats.push(<StatBlock key="growth" label="Aún puede crecer" info={<InfoTip>Lo registrado en extractos que aún no cortan y los cobros previstos de suscripciones.</InfoTip>} value={<span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(monthOpenGrowth(month), "COP")}</span>} />);
    } else {
      const projected = projectedSubscriptions(month);
      stats.push(<StatBlock key="recorded" label="Registrado" value={<AmountPair size="sm" cop={month.total.minus(month.projected)} usd={month.totalUsd.minus(month.projectedUsd)} stacked="start" />} />);
      if (!month.projected.isZero() || !month.projectedUsd.isZero()) stats.push(<StatBlock key="projected" label="Previsto" info={<InfoTip>Cobros de suscripciones que caen antes del corte.</InfoTip>}
        value={<AmountPair size="sm" cop={month.projected} usd={month.projectedUsd} stacked="start" />} hint={projected.count ? (projected.count === 1 ? "1 suscripción" : `${projected.count} suscripciones`) : undefined} />);
    }
  }
  stats.push(<Comparison key="comparison" page={page} />);
  if (!purchases.isZero()) stats.push(<StatBlock key="purchases" label={`Compras de ${monthName}`} info={<InfoTip>Lo comprado en {monthName}, según la fecha de compra, no la de pago.</InfoTip>} value={<span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(purchases, "COP")}</span>} />);
  const hasCut = month.statements.some((statement) => statement.origin === "real" && statement.cutoffDate < today);
  if (hasCut && month.status !== "paid" && (!month.pendingConfirmation.eq(month.total) || !month.pendingConfirmationUsd.eq(month.totalUsd))) {
    stats.push(<StatBlock key="pending" label="Pendiente de confirmar pago" info={<InfoTip>Suma de extractos sin marcar como pagados. No descuenta abonos registrados.</InfoTip>}
      value={<AmountPair size="sm" cop={month.pendingConfirmation} usd={month.pendingConfirmationUsd} stacked="start" />} />);
  }
  const confirmed = confirmedPaymentTotal(month);
  if (month.status !== "paid" && confirmed.gt(0)) stats.push(<StatBlock key="confirmed" label="Marcado como pagado" value={<span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(confirmed, "COP")}</span>} />);
  return <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] ui:gap-5">{stats}</div>;
}

/** Due date of one statement (F9): cards of the same payment month can be due on different days. */
function dueText(statement: { dueDate: IsoDate }, today: IsoDate): string {
  return `pagas el ${formatDateShort(statement.dueDate, today)}`;
}

function StatementsPanel({ page, cards, today }: { page: MonthPage; cards: CardIdentity[]; today: IsoDate }) {
  const groups = groupMonthStatements(page.month, cards, today);
  const cardLabel = (card: CardIdentity | undefined, detail: string) => <span className="ui:flex ui:items-center ui:gap-2.5">
    {card && <CardDot color={card.color} />}
    <span>{card ? `${card.name} ···· ${card.last4}` : "Tarjeta"}<span className="ui:block ui:text-support ui:text-text-3">{detail}</span></span>
  </span>;
  return <Panel title="Extractos" titleId="mes-extractos">
    {groups.cut.length > 0 && <div className="ui:overflow-x-auto">
      <table className="ui:w-full ui:min-w-205 ui:border-collapse ui:text-body">
        <caption className="ui:sr-only">Extractos cortados del mes</caption>
        <thead><tr className="ui:text-left ui:text-label ui:uppercase ui:text-text-3">
          <th scope="col" className={cx(th, "ui:pr-3")}>Tarjeta</th>
          <th scope="col" className={cx(th, "ui:px-3 ui:text-right")}>Pago mínimo</th>
          <th scope="col" className={cx(th, "ui:px-3 ui:text-right")}><span className="ui:inline-flex ui:items-center ui:gap-2">Deuda total<InfoTip>Todo lo pendiente de ese extracto. El ahorro es lo que dejas de pagar en intereses si la pagas completa.</InfoTip></span></th>
          <th scope="col" className={cx(th, "ui:px-3")}>Estado</th>
          <th scope="col" className={cx(th, "ui:pl-3 ui:text-right")}>Acciones</th>
        </tr></thead>
        <tbody>{groups.cut.map(({ statement, card }) => {
          const totals = statementTotals(statement);
          const chip = statementChip(statement, today);
          const savings = statement.id ? page.savings.get(statement.id) : undefined;
          const saved = [savings?.COP && !savings.COP.isZero() ? formatMoney(savings.COP, "COP") : null, savings?.USD && !savings.USD.isZero() ? formatMoney(savings.USD, "USD") : null].filter(Boolean);
          const context = `${card?.name ?? "Tarjeta"} · corte ${formatDateShort(statement.cutoffDate, today)}`;
          return <tr key={statement.id} className="ui:border-t ui:border-line">
            <td className="ui:py-3.5 ui:pr-3">{cardLabel(card, `${statement.periodStart ? `${formatDateShort(statement.periodStart, today)} – ${formatDateShort(statement.cutoffDate, today)}` : `Corte ${formatDateShort(statement.cutoffDate, today)}`} · ${dueText(statement, today)}`)}</td>
            <td className="ui:px-3 ui:py-3.5 ui:text-right"><span className="ui:inline-flex ui:flex-col ui:items-end ui:gap-1"><AmountPair size="sm" cop={totals.cop} usd={totals.usd} stacked />{statementEstimated(statement) && <Chip variant="estimated">Estimado</Chip>}</span></td>
            <td className="ui:px-3 ui:py-3.5 ui:text-right ui:text-text-2">
              {statement.debt && <AmountPair cop={statement.debt.COP} usd={statement.debt.USD} stacked className="ui:font-normal" />}
              {saved.length > 0 && <span className="ui:mt-1 ui:flex ui:flex-wrap ui:items-center ui:justify-end ui:gap-2 ui:text-support">Ahorro {saved.join(" y ")}<Chip variant="estimated">Estimado</Chip></span>}
            </td>
            <td className="ui:px-3 ui:py-3.5"><Chip variant={chip.variant}>{chip.label}</Chip></td>
            <td className="ui:py-3.5 ui:pl-3 ui:text-right"><span className="ui:inline-flex ui:items-center ui:justify-end ui:gap-4 ui:whitespace-nowrap ui:text-support">
              <Link href={v2Routes.statement(statement.cardId, statement.cutoffDate)}>Ver extracto</Link>
              {canRegisterPayment(statement, today) && <Link href={v2Routes.statementPayment(statement.cardId, statement.cutoffDate)}>Registrar pago</Link>}
              {statement.id && <StatementMarkMenu statementId={statement.id} marks={paymentMarks(statement)} today={today} context={context} />}
            </span></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {groups.open.length > 0 && <div className="ui:overflow-x-auto">
      <table className="ui:w-full ui:min-w-180 ui:border-collapse ui:text-body">
        <caption className="ui:sr-only">Extractos abiertos del mes</caption>
        <thead><tr className="ui:text-left ui:text-label ui:uppercase ui:text-text-3">
          <th scope="col" className={cx(th, "ui:pr-3")}>Tarjeta</th>
          <th scope="col" className={cx(th, "ui:px-3 ui:text-right")}>Registrado</th>
          <th scope="col" className={cx(th, "ui:px-3 ui:text-right")}>Previsto</th>
          <th scope="col" className={cx(th, "ui:px-3 ui:text-right")}>Total</th>
          <th scope="col" className={cx(th, "ui:px-3")}>Estado</th>
          <th scope="col" className={cx(th, "ui:pl-3 ui:text-right")}>Acciones</th>
        </tr></thead>
        <tbody>{groups.open.map(({ statement, card }) => {
          const totals = statementTotals(statement);
          return <tr key={statement.id} className="ui:border-t ui:border-line">
            <td className="ui:py-3.5 ui:pr-3">{cardLabel(card, `Corta el ${formatDateShort(statement.cutoffDate, today)} · ${dueText(statement, today)}`)}</td>
            <td className="ui:px-3 ui:py-3.5 ui:text-right"><AmountPair cop={totals.recordedCop} usd={totals.recordedUsd} stacked className="ui:font-normal" /></td>
            <td className="ui:px-3 ui:py-3.5 ui:text-right ui:text-text-2">{totals.projectedCop.isZero() && totals.projectedUsd.isZero() ? "—" : <AmountPair cop={totals.projectedCop} usd={totals.projectedUsd} stacked className="ui:font-normal" />}</td>
            <td className="ui:px-3 ui:py-3.5 ui:text-right"><AmountPair cop={totals.cop} usd={totals.usd} stacked /></td>
            <td className="ui:px-3 ui:py-3.5"><Chip variant="estimated">Abierto</Chip></td>
            <td className="ui:py-3.5 ui:pl-3 ui:text-right ui:text-support"><Link href={v2Routes.card(statement.cardId)}>Ver tarjeta</Link></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {groups.virtual.length > 0 && <div className="ui:flex ui:flex-col">
      {groups.virtual.map(({ statement, card }, index) => {
        const totals = statementTotals(statement);
        return <div key={`${statement.cardId}-${statement.cutoffDate}`} className={cx("ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:py-3", (index > 0 || groups.cut.length + groups.open.length > 0) && "ui:border-t ui:border-line")}>
          {cardLabel(card, `Corta el ${formatDateShort(statement.cutoffDate, today)} · ${dueText(statement, today)} · aún no existe`)}
          <span className="ui:flex ui:items-center ui:gap-3"><Chip variant="estimated">Estimado</Chip><AmountPair cop={totals.cop} usd={totals.usd} /></span>
        </div>;
      })}
    </div>}
  </Panel>;
}

function ConceptsPanel({ page }: { page: MonthPage }) {
  const { month, breakdown, usdBreakdown } = page;
  const rows = conceptRows(breakdown);
  const usdRows = usdBreakdown ? conceptRows(usdBreakdown) : [];
  if (!rows.length && !usdRows.length && breakdown.payments.isZero()) return null;
  const segments = stackedBarSegments(rows.map((row) => ({ key: row.key, label: row.label, color: "card-6", value: row.amount })));
  return <Panel title="Por concepto" titleId="mes-conceptos">
    {segments && segments.length > 1 && <div role="img" aria-label={segments.map((segment) => `${segment.label} ${segment.percent} por ciento`).join(", ")} className="ui:flex ui:h-3.5 ui:gap-0.75">
      {segments.map((segment) => <span key={segment.key} className={cx("ui:min-w-1 ui:rounded-bar", conceptFills[Math.min(rows.findIndex((row) => row.key === segment.key), conceptFills.length - 1)])} style={{ flex: `${segment.percent} 1 0` }} />)}
    </div>}
    {rows.length > 0 && <ConceptList rows={rows} currency="COP" />}
    {!breakdown.payments.isZero() && <div className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:pt-2.25 ui:text-text-2">
      <span className="ui:inline-flex ui:items-center ui:gap-2">Abonos registrados<InfoTip>Se registran aparte y no restan del total del mes.</InfoTip></span>
      <span className="ui:tabular-nums">{formatMoney(breakdown.payments, "COP")}</span>
    </div>}
    {usdBreakdown && usdRows.length > 0 && <div className="ui:mt-2 ui:flex ui:flex-col ui:border-t ui:border-track ui:pt-3.5">
      <div className="ui:flex ui:items-baseline ui:justify-between ui:gap-3">
        <span className="ui:text-label ui:uppercase ui:text-text-3">Dólares</span>
        <span className="ui:text-support ui:tabular-nums ui:text-text-3">{formatMoney(usdBreakdown.total, "USD")}{month.complete ? ` · ≈ ${formatMoney(month.usdEquivalentCop, "COP")}` : " · sin equivalente en pesos"}</span>
      </div>
      <ConceptList rows={usdRows} currency="USD" />
    </div>}
  </Panel>;
}

function CategoriesPanel({ page }: { page: MonthPage }) {
  const { rows, uncategorized } = categoryRows(page.breakdown, page.categories, page.month.statements);
  if (!rows.length && !uncategorized) return null;
  return <Panel title="Por categoría" titleId="mes-categorias" actions={page.usdBreakdown ? <InfoTip>Cargos en pesos del mes de pago. Los dólares van aparte.</InfoTip> : undefined}>
    <div className="ui:flex ui:flex-col ui:gap-3">
      {rows.map((row) => <div key={row.id} className="ui:flex ui:flex-col ui:gap-1.25">
        <div className="ui:flex ui:justify-between ui:gap-3"><span>{row.name}</span><span className="ui:tabular-nums">{formatMoney(row.amount, "COP")}</span></div>
        <div aria-hidden="true" className="ui:h-1.5 ui:rounded-bar ui:bg-track"><div className="ui:h-full ui:rounded-bar ui:bg-text-2" style={{ width: `${row.share}%` }} /></div>
      </div>)}
      {uncategorized && <div className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:rounded-control ui:border ui:border-dashed ui:border-dash ui:px-3 ui:py-2.5">
        <span>Sin categoría<span className="ui:block ui:text-support ui:text-text-3">{uncategorized.count === 1 ? "1 cargo" : `${uncategorized.count} cargos`}</span></span>
        <span className="ui:tabular-nums">{formatMoney(uncategorized.amount, "COP")}</span>
      </div>}
    </div>
  </Panel>;
}

/** A payment month (plan 48): closed, with open statements or estimated, with its statements, concepts and categories. */
export function MonthView({ page, today }: { page: MonthPage; today: IsoDate }) {
  const { month, neighbors, overdue, toReview, subscriptionNames } = page;
  const cards: CardIdentity[] = page.cards.map((card) => ({ id: card.id, name: card.name, last4: card.last4, color: card.color, archived: card.archived }));
  const chip = monthChip(month);
  const pair = currencyPair(month.total, month.totalUsd);
  const reviews = toReview.filter((review) => paymentMonth(review.dueDate) === month.month);
  const firstOverdue = [...overdue.months.keys()].sort()[0];
  const neighbor = (key: string | null, direction: string) => key && <ButtonLink href={v2Routes.month(key)} aria-label={`Mes ${direction}: ${formatMonth(key, "long")}`}>{capitalize(formatMonth(key, "name"))}</ButtonLink>;
  return <>
    <PageHeader trail={[{ href: v2Routes.home, label: "Inicio" }, { href: v2Routes.months, label: "Meses" }]} back={{ href: v2Routes.months, label: "Meses" }}
      title={<span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-3">{formatMonth(month.month, "long")}<Chip variant={chip.variant}>{chip.label}</Chip></span>}
      actions={(neighbors.previous || neighbors.next) && <nav aria-label="Navegación de meses" className="ui:flex ui:gap-2">{neighbor(neighbors.previous, "anterior")}{neighbor(neighbors.next, "siguiente")}</nav>} />
    {month.kind === "current" && firstOverdue && <Alert tone="danger" title="Extractos vencidos" action={<Link href={v2Routes.month(firstOverdue)}>Ver {formatMonth(firstOverdue, "name")}</Link>}>
      {[formatMoney(overdue.total, "COP"), overdue.totalUsd.isZero() ? null : formatMoney(overdue.totalUsd, "USD")].filter(Boolean).join(" y ")} sin marcar como pagados
    </Alert>}
    {reviews.map((review) => <Alert key={`${review.cardId}-${review.cutoffDate}`} title={`Extracto de ${cutoffMonthName(review.cutoffDate)}`} action={<Link href={v2Routes.statementReconcile(review.cardId, review.cutoffDate)}>Conciliar</Link>}>
      {cards.find((card) => card.id === review.cardId)?.name ?? "Tarjeta"} sin conciliar
    </Alert>)}
    {!month.complete && <Alert tone="warning" title="Falta la TRM">
      {month.unconvertedCharges.map((charge) => `${subscriptionNames[charge.subscriptionId] ?? "Suscripción"} ${formatDateShort(charge.date, today)}: ${formatMoney(charge.amountUsd, "USD")}`).join(" · ")} sin equivalente en pesos
    </Alert>}
    <HeroPanel label="Total del mes">
      <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,18.75rem),1fr))] ui:items-center ui:gap-8 ui:max-md:gap-5">
        <div className="ui:flex ui:flex-col ui:gap-3">
          <HeroCaption page={page} today={today} />
          {month.statements.length > 0 && <Amount size="hero" {...pair.main} second={pair.second} />}
          {month.total.isNegative() && <span><Chip variant="neutral">Saldo a favor</Chip></span>}
        </div>
        {month.statements.length > 0 && <HeroStats page={page} today={today} />}
      </div>
    </HeroPanel>
    {month.statements.length > 0 && <StatementsPanel page={page} cards={cards} today={today} />}
    {month.status !== "estimated" && <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,21.25rem),1fr))] ui:items-start ui:gap-6 ui:max-md:gap-3">
      <ConceptsPanel page={page} />
      <CategoriesPanel page={page} />
    </div>}
  </>;
}

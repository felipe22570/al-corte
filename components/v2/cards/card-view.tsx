import Decimal from "decimal.js";
import Link from "next/link";
import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatMoney, formatPercent, formatRate } from "@/lib/format";
import type { CardOverview, OpenStatementGroups } from "@/lib/queries/card-overview";
import type { StatementEntry } from "@/lib/queries/statement-detail";
import { v2Routes } from "@/lib/routes";
import { AmountPair } from "../amount";
import { ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { cx } from "../cx";
import { InfoTip } from "../info-tip";
import { InstallmentProgress } from "../installment-progress";
import { MonthColumns } from "../month-columns";
import { cutoffMonthName, relativeDays, weekdayDate } from "../months/month-model";
import { PageHeader } from "../page-header";
import { heroSurface, heroTheme, Panel } from "../panel";
import { ResponsiveTabs } from "../tabs";
import { AvailableCredit } from "../available-credit";
import { UtilizationBar } from "../utilization-bar";
import { cardMonthColumns, cardTerms, entryKind, purchaseEnd, purchaseTerms } from "./card-model";

/** Installment purchases shown before "Ver las N". */
const PURCHASE_PREVIEW = 6;

type Totals = Record<Currency, Decimal>;
const zero = (): Totals => ({ COP: new Decimal(0), USD: new Decimal(0) });

/** The open statement of every currency as one list per group, pesos and dollars next to each other (D33). */
function mergeGroups(groups: OpenStatementGroups[]) {
  const sum = (pick: (group: OpenStatementGroups) => Decimal) => groups.reduce((totals, group) => ({ ...totals, [group.currency]: totals[group.currency].plus(pick(group)) }), zero());
  const entriesTotal = (entries: StatementEntry[]) => entries.reduce((sum, entry) => sum.plus(entry.amount), new Decimal(0));
  return {
    newPurchases: groups.flatMap((group) => group.newPurchases).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
    newPurchasesTotal: sum((group) => entriesTotal(group.newPurchases)),
    installments: groups.flatMap((group) => group.installments),
    installmentsTotal: sum((group) => entriesTotal(group.installments)),
    charged: groups.flatMap((group) => group.subscriptions.charged),
    projected: groups.flatMap((group) => group.subscriptions.projected),
    subscriptionsTotal: sum((group) => entriesTotal(group.subscriptions.charged).plus(group.subscriptions.projected.reduce((total, charge) => total.plus(charge.amount), new Decimal(0)))),
    interest: sum((group) => group.interest.total),
    interestEstimated: groups.some((group) => group.interest.estimated),
    others: groups.flatMap((group) => group.others.map((other) => ({ ...other, currency: group.currency }))),
    total: sum((group) => group.total),
  };
}

function GroupHeader({ label, totals }: { label: string; totals: Totals }) {
  return <div className="ui:flex ui:justify-between ui:gap-3 ui:text-label ui:uppercase ui:text-text-3"><span>{label}</span><AmountPair cop={totals.COP} usd={totals.USD} className="ui:normal-case ui:tracking-normal" /></div>;
}

function Line({ name, detail, amount, children }: { name: ReactNode; detail?: string; amount: ReactNode; children?: ReactNode }) {
  return <div className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-2">
    <span className="ui:min-w-0">{name}{detail && <span className="ui:text-text-3"> · {detail}</span>}{children}</span>
    <span className="ui:shrink-0 ui:tabular-nums">{amount}</span>
  </div>;
}

function OpenStatementPanel({ overview, today }: { overview: CardOverview; today: IsoDate }) {
  const { openStatement } = overview;
  const merged = mergeGroups(openStatement.groups);
  const names = new Map(overview.subscriptions.map(({ subscription }) => [subscription.id, subscription.name]));
  const empty = !merged.newPurchases.length && !merged.installments.length && !merged.charged.length && !merged.projected.length && merged.interest.COP.isZero() && merged.interest.USD.isZero() && !merged.others.length;
  return <Panel title="Extracto abierto" titleId="tarjeta-abierto" actions={<AmountPair cop={merged.total.COP} usd={merged.total.USD} className="ui:font-display ui:text-heading" />}>
    <span className="ui:-mt-3 ui:text-support ui:text-text-3">{formatDateShort(openStatement.periodStart, today)} – {formatDateShort(openStatement.cutoffDate, today)}</span>
    {empty && <span className="ui:text-text-2">Sin movimientos en este periodo.</span>}
    {merged.newPurchases.length > 0 && <div className="ui:flex ui:flex-col ui:gap-1.5">
      <GroupHeader label="Compras nuevas" totals={merged.newPurchasesTotal} />
      {merged.newPurchases.map((entry) => <Line key={entry.id} name={<Link href={v2Routes.movement(entry.transactionId)} className="ui:text-text ui:no-underline">{entry.merchant || "Compra"}</Link>}
        detail={[entry.date ? formatDateShort(entry.date, today) : null, entry.kind === "installment" ? entryKind(entry, "installments") : null].filter(Boolean).join(" · ")}
        amount={formatMoney(entry.amount, entry.currency)} />)}
    </div>}
    {merged.installments.length > 0 && <div className="ui:flex ui:flex-col ui:gap-1.5">
      <GroupHeader label="Cuotas" totals={merged.installmentsTotal} />
      <Line name={merged.installments.length === 1 ? "1 compra" : `${merged.installments.length} compras`} amount={<Link href="#cuotas" className="ui:text-support">Ver</Link>} />
    </div>}
    {(merged.charged.length > 0 || merged.projected.length > 0) && <div className="ui:flex ui:flex-col ui:gap-1.5">
      <GroupHeader label="Suscripciones" totals={merged.subscriptionsTotal} />
      {merged.charged.map((entry) => <Line key={entry.id} name={entry.merchant || "Suscripción"} detail={[entry.date ? formatDateShort(entry.date, today) : null, entry.kind === "installment" ? entryKind(entry, "installments") : null].filter(Boolean).join(" · ")} amount={formatMoney(entry.amount, entry.currency)} />)}
      {merged.projected.map((charge) => <Line key={`${charge.subscriptionId}-${charge.date}`} name={names.get(charge.subscriptionId) ?? "Suscripción"} detail={formatDateShort(charge.date, today)}
        amount={<span className="ui:text-text-2">{formatMoney(charge.amount, charge.currency)}</span>}><span className="ui:ml-1"><Chip variant="estimated">Previsto</Chip></span></Line>)}
    </div>}
    {merged.others.map((other) => <Line key={`${other.key}-${other.currency}`} name={({ cash_advances: "Avances y comisiones", handling_fees: "Cuota de manejo", insurance: "Seguros", adjustments: "Ajustes", refunds: "Devoluciones" } as Record<string, string>)[other.key] ?? other.key}
      amount={formatMoney(other.key === "refunds" ? new Decimal(other.total).negated() : other.total, other.currency)} />)}
    {!(merged.interest.COP.isZero() && merged.interest.USD.isZero()) && <div className={cx("ui:flex ui:items-center ui:justify-between ui:gap-3 ui:rounded-control ui:px-3.5 ui:py-3", merged.interestEstimated ? "ui:border ui:border-dashed ui:border-dash" : "ui:bg-surface-raised")}>
      <span className="ui:inline-flex ui:items-center ui:gap-2">Intereses{merged.interestEstimated && <Chip variant="estimated">Estimado</Chip>}</span>
      <AmountPair cop={merged.interest.COP} usd={merged.interest.USD} className={merged.interestEstimated ? "ui:font-normal ui:text-text-2" : undefined} />
    </div>}
  </Panel>;
}

function SubscriptionsPanel({ overview, today }: { overview: CardOverview; today: IsoDate }) {
  if (!overview.subscriptions.length) return null;
  return <Panel title="Suscripciones" titleId="tarjeta-suscripciones" actions={<Link href={v2Routes.subscriptions} className="ui:text-support">Gestionar</Link>}>
    <div className="ui:flex ui:flex-col">
      {overview.subscriptions.map(({ subscription, nextCharge }) => <div key={subscription.id} className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-2.5">
        <span>{subscription.name}<span className="ui:block ui:text-support ui:text-text-3">{[nextCharge ? formatDateShort(nextCharge, today) : subscription.status === "paused" ? "Pausada" : null, (subscription.installmentsCount ?? 1) > 1 ? `${subscription.installmentsCount} cuotas` : null, subscription.frequency === "yearly" ? "Anual" : null].filter(Boolean).join(" · ")}</span></span>
        <span className="ui:tabular-nums">{formatMoney(subscription.amount, subscription.currency)}</span>
      </div>)}
      <div className="ui:flex ui:justify-between ui:gap-3 ui:border-t ui:border-track ui:pt-3 ui:font-semibold"><span>Al mes</span><AmountPair cop={overview.monthlyCost.COP} usd={overview.monthlyCost.USD} /></div>
    </div>
  </Panel>;
}

function PurchasesPanel({ overview, today, all }: { overview: CardOverview; today: IsoDate; all: boolean }) {
  const purchases = overview.activePurchases;
  if (!purchases.length) return <Panel title="Cuotas en curso" titleId="tarjeta-cuotas"><span className="ui:text-text-2">Sin compras a cuotas en curso.</span></Panel>;
  const shown = all ? purchases : purchases.slice(0, PURCHASE_PREVIEW);
  const pending = overview.pendingPrincipal;
  return <Panel title="Cuotas en curso" titleId="tarjeta-cuotas" actions={purchases.length > shown.length && <Link href={`${v2Routes.card(overview.card.id)}?cuotas=todas#cuotas`} scroll={false} className="ui:text-support">Ver las {purchases.length}</Link>}>
    <span className="ui:-mt-3 ui:text-support ui:text-text-3">{purchases.length === 1 ? "1 compra" : `${purchases.length} compras`} · <AmountPair cop={pending.COP} usd={pending.USD} className="ui:font-normal" /> pendientes</span>
    <div className="ui:overflow-x-auto">
      <table className="ui:w-full ui:min-w-170 ui:border-collapse ui:text-body">
        <caption className="ui:sr-only">Compras y avances a cuotas en curso</caption>
        <thead><tr className="ui:text-left ui:text-label ui:uppercase ui:text-text-3">
          <th scope="col" className="ui:pr-3 ui:pb-2.5 ui:font-semibold">Compra</th>
          <th scope="col" className="ui:w-48 ui:px-3 ui:pb-2.5 ui:font-semibold">Avance</th>
          <th scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold">Cuota</th>
          <th scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold">Saldo</th>
          <th scope="col" className="ui:pl-3 ui:pb-2.5 ui:text-right ui:font-semibold">Termina</th>
        </tr></thead>
        <tbody>{shown.map(({ purchase, progress, currentInstallment, lastCutoffDate }) => <tr key={purchase.id} className="ui:border-t ui:border-line">
          <td className="ui:py-3 ui:pr-3"><Link href={v2Routes.movement(purchase.id)} className="ui:text-text ui:no-underline">{purchase.merchant || (purchase.type === "cash_advance" ? "Avance" : "Compra")}</Link><span className="ui:block ui:text-support ui:text-text-3">{purchaseTerms(purchase, today)}</span></td>
          <td className="ui:px-3 ui:py-3"><InstallmentProgress current={progress.current} count={progress.count} color={overview.card.color} /></td>
          <td className="ui:px-3 ui:py-3 ui:text-right ui:tabular-nums">{formatMoney(currentInstallment.total, purchase.currency)}</td>
          <td className="ui:px-3 ui:py-3 ui:text-right ui:font-semibold ui:tabular-nums">{formatMoney(progress.pendingPrincipal, purchase.currency)}</td>
          <td className="ui:py-3 ui:pl-3 ui:text-right ui:text-text-2">{purchaseEnd(lastCutoffDate) ?? "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </Panel>;
}

/** Tarjeta of the new interface (plan 49): summary, open statement grouped, subscriptions, installments and statements by month. */
export function CardView({ overview, today, allPurchases, historyHref }: { overview: CardOverview; today: IsoDate; allPurchases: boolean; historyHref: string | null }) {
  const { card, credit, nextPayment, debt, openFigures, reviews, statementColumns } = overview;
  const columns = cardMonthColumns(statementColumns, card.color, (column) => column.statementId ? v2Routes.statement(card.id, column.cutoffDate) : undefined,
    (column) => column.cop.isZero() && !column.usd.isZero() ? formatMoney(column.usd, "USD") : formatMoney(column.cop, "COP"));
  const help = credit.fxEstimated ? "Sin TRM vigente, la deuda en dólares se valora con la TRM de cada compra." : "La deuda en dólares se valora con la TRM vigente.";
  const rate = credit.purchaseRateEa ? ` · ${formatRate(credit.purchaseRateEa)}` : "";
  return <>
    <PageHeader trail={[{ href: v2Routes.cards, label: "Tarjetas" }]} back={{ href: v2Routes.cards, label: "Tarjetas" }}
      eyebrow={undefined}
      title={<span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-3"><CardDot color={card.color} className="ui:size-4" />{card.name} {card.bank}{card.archived_at && <Chip>Archivada</Chip>}</span>}
      actions={<ButtonLink href={v2Routes.editCard(card.id)}>Editar tarjeta</ButtonLink>} />
    <p className="ui:-mt-4 ui:mb-0 ui:text-support ui:text-text-2 ui:max-md:-mt-2">{cardTerms({ last4: card.last4, cutoffDay: card.cutoff_day, paymentDay: card.payment_day })}{rate}</p>
    <section aria-label="Resumen" className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,14.375rem),1fr))] ui:gap-px ui:overflow-hidden ui:rounded-panel ui:bg-surface">
      <div {...heroTheme} className={cx("ui:flex ui:flex-col ui:gap-2.5 ui:p-6 ui:max-md:p-5", heroSurface)}>
        <span className="ui:text-label ui:uppercase ui:text-text-2">Próximo pago</span>
        {nextPayment ? <>
          <AmountPair size="lg" cop={nextPayment.cop} usd={nextPayment.usd} />
          <span className="ui:flex ui:flex-wrap ui:items-center ui:gap-2 ui:text-support ui:text-text-2">{weekdayDate(nextPayment.dueDate, today)} · {relativeDays(nextPayment.dueDate, today)}
            <Chip variant={nextPayment.dueDate < today ? "danger" : "due"}>{nextPayment.dueDate < today ? "Vencido" : "Por pagar"}</Chip>{nextPayment.estimated && <Chip variant="estimated">Estimado</Chip>}</span>
          <span className="ui:mt-1.5 ui:flex ui:flex-wrap ui:items-center ui:gap-4">
            <ButtonLink href={v2Routes.statementPayment(card.id, nextPayment.cutoffDate)} variant="primary">Registrar pago</ButtonLink>
            <Link href={v2Routes.statement(card.id, nextPayment.cutoffDate)} className="ui:text-support">Ver extracto</Link>
          </span>
        </> : <><span className="ui:font-display ui:text-amount">Al día</span><Link href={v2Routes.statement(card.id, openFigures.cutoffDate)} className="ui:text-support">Ver extracto abierto</Link></>}
      </div>
      <div className="ui:flex ui:flex-col ui:gap-2.5 ui:bg-surface ui:p-6 ui:max-md:p-5">
        <span className="ui:inline-flex ui:items-center ui:gap-2 ui:text-label ui:uppercase ui:text-text-3">Cupo disponible<InfoTip>{help}</InfoTip></span>
        <AvailableCredit available={credit.available} className="ui:font-display ui:text-amount ui:tabular-nums" />
        <UtilizationBar percent={credit.utilization.times(100).toNumber()} color={card.color} />
        <span className="ui:text-support ui:text-text-2">{formatPercent(credit.utilization)} usado de {formatMoney(credit.creditLimit ?? credit.available.plus(credit.used), "COP")}</span>
      </div>
      {debt && <div className="ui:flex ui:flex-col ui:gap-2.5 ui:bg-surface ui:p-6 ui:max-md:p-5">
        <span className="ui:text-label ui:uppercase ui:text-text-3">Deuda total</span>
        <AmountPair size="md" cop={debt.cop} usd={debt.usd} stacked="start" />
        {debt.estimated && <span><Chip variant="estimated">Estimado</Chip></span>}
      </div>}
      <div className="ui:flex ui:flex-col ui:gap-2.5 ui:bg-surface ui:p-6 ui:max-md:p-5">
        <span className="ui:text-label ui:uppercase ui:text-text-3">Extracto abierto</span>
        <AmountPair size="md" cop={openFigures.cop} usd={openFigures.usd} stacked="start" />
        <span className="ui:text-support ui:text-text-3">Corta el {formatDateShort(openFigures.cutoffDate, today)}</span>
      </div>
    </section>
    <ResponsiveTabs label="Secciones de la tarjeta" panelsClassName="ui:md:grid-cols-2" items={[
      { key: "abierto", label: "Extracto abierto", content: <OpenStatementPanel overview={overview} today={today} /> },
      { key: "cuotas", label: "Cuotas", className: "ui:md:order-3 ui:md:col-span-full", content: <div id="cuotas" className="ui:scroll-mt-4"><PurchasesPanel overview={overview} today={today} all={allPurchases} /></div> },
      { key: "suscripciones", label: "Suscripciones", className: "ui:md:order-2", content: <div className="ui:flex ui:flex-col ui:gap-6">
        <SubscriptionsPanel overview={overview} today={today} />
        {reviews.length > 0 && <section aria-label="Para atender" className="ui:flex ui:flex-col ui:gap-3 ui:rounded-panel ui:bg-surface ui:px-6 ui:py-5 ui:dark:bg-surface-raised">
          <span className="ui:text-label ui:uppercase ui:text-text-2">Para atender</span>
          {reviews.map((review) => <div key={review.cutoffDate} className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3">
            <span>Extracto de {cutoffMonthName(review.cutoffDate)}</span>
            <ButtonLink href={v2Routes.statementReconcile(card.id, review.cutoffDate)}>Conciliar</ButtonLink>
          </div>)}
        </section>}
        {!overview.subscriptions.length && !reviews.length && <span className="ui:text-text-2 ui:md:hidden">Sin suscripciones en esta tarjeta.</span>}
      </div> },
    ]} />
    {columns.length > 0 && <Panel title="Extractos" titleId="tarjeta-extractos" actions={<span className="ui:flex ui:flex-wrap ui:items-center ui:gap-4 ui:text-support ui:text-text-2">
      <span className="ui:flex ui:items-center ui:gap-1.5"><CardDot color={card.color} />Real</span>
      <span className="ui:flex ui:items-center ui:gap-1.5"><span aria-hidden="true" className="ui:size-3 ui:rounded-bar ui:pattern-estimated-sm" />Estimado</span>
      {historyHref && <Link href={historyHref} scroll={false}>Ver anteriores</Link>}
    </span>}>
      <MonthColumns columns={columns} />
    </Panel>}
  </>;
}

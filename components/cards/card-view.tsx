import Decimal from "decimal.js";
import Link from "next/link";
import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatMoney, formatPercent, formatRate } from "@/lib/format";
import type { CardOverview, OpenStatementGroups } from "@/lib/queries/card-overview";
import type { StatementEntry } from "@/lib/queries/statement-detail";
import { appRoutes } from "@/lib/routes";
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
  return <div className="flex justify-between gap-3 text-label uppercase text-text-3"><span>{label}</span><AmountPair cop={totals.COP} usd={totals.USD} className="normal-case tracking-normal" /></div>;
}

function Line({ name, detail, amount, children }: { name: ReactNode; detail?: string; amount: ReactNode; children?: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-t border-line py-2">
    <span className="min-w-0">{name}{detail && <span className="text-text-3"> · {detail}</span>}{children}</span>
    <span className="shrink-0 tabular-nums">{amount}</span>
  </div>;
}

function OpenStatementPanel({ overview, today }: { overview: CardOverview; today: IsoDate }) {
  const { openStatement } = overview;
  const merged = mergeGroups(openStatement.groups);
  const names = new Map(overview.subscriptions.map(({ subscription }) => [subscription.id, subscription.name]));
  const empty = !merged.newPurchases.length && !merged.installments.length && !merged.charged.length && !merged.projected.length && merged.interest.COP.isZero() && merged.interest.USD.isZero() && !merged.others.length;
  return <Panel title="Extracto abierto" titleId="tarjeta-abierto" actions={<AmountPair cop={merged.total.COP} usd={merged.total.USD} className="font-display text-heading" />}>
    <span className="-mt-3 text-support text-text-3">{formatDateShort(openStatement.periodStart, today)} – {formatDateShort(openStatement.cutoffDate, today)}</span>
    {empty && <span className="text-text-2">Sin movimientos en este periodo.</span>}
    {merged.newPurchases.length > 0 && <div className="flex flex-col gap-1.5">
      <GroupHeader label="Compras nuevas" totals={merged.newPurchasesTotal} />
      {merged.newPurchases.map((entry) => <Line key={entry.id} name={<Link href={appRoutes.movement(entry.transactionId)} className="text-text no-underline">{entry.merchant || "Compra"}</Link>}
        detail={[entry.date ? formatDateShort(entry.date, today) : null, entry.kind === "installment" ? entryKind(entry, "installments") : null].filter(Boolean).join(" · ")}
        amount={formatMoney(entry.amount, entry.currency)} />)}
    </div>}
    {merged.installments.length > 0 && <div className="flex flex-col gap-1.5">
      <GroupHeader label="Cuotas" totals={merged.installmentsTotal} />
      <Line name={merged.installments.length === 1 ? "1 compra" : `${merged.installments.length} compras`} amount={<Link href="#cuotas" className="text-support">Ver</Link>} />
    </div>}
    {(merged.charged.length > 0 || merged.projected.length > 0) && <div className="flex flex-col gap-1.5">
      <GroupHeader label="Suscripciones" totals={merged.subscriptionsTotal} />
      {merged.charged.map((entry) => <Line key={entry.id} name={entry.merchant || "Suscripción"} detail={[entry.date ? formatDateShort(entry.date, today) : null, entry.kind === "installment" ? entryKind(entry, "installments") : null].filter(Boolean).join(" · ")} amount={formatMoney(entry.amount, entry.currency)} />)}
      {merged.projected.map((charge) => <Line key={`${charge.subscriptionId}-${charge.date}`} name={names.get(charge.subscriptionId) ?? "Suscripción"} detail={formatDateShort(charge.date, today)}
        amount={<span className="text-text-2">{formatMoney(charge.amount, charge.currency)}</span>}><span className="ml-1"><Chip variant="estimated">Previsto</Chip></span></Line>)}
    </div>}
    {merged.others.map((other) => <Line key={`${other.key}-${other.currency}`} name={({ cash_advances: "Avances y comisiones", handling_fees: "Cuota de manejo", insurance: "Seguros", adjustments: "Ajustes", refunds: "Devoluciones" } as Record<string, string>)[other.key] ?? other.key}
      amount={formatMoney(other.key === "refunds" ? new Decimal(other.total).negated() : other.total, other.currency)} />)}
    {!(merged.interest.COP.isZero() && merged.interest.USD.isZero()) && <div className={cx("flex items-center justify-between gap-3 rounded-control px-3.5 py-3", merged.interestEstimated ? "border border-dashed border-dash" : "bg-surface-raised")}>
      <span className="inline-flex items-center gap-2">Intereses{merged.interestEstimated && <Chip variant="estimated">Estimado</Chip>}</span>
      <AmountPair cop={merged.interest.COP} usd={merged.interest.USD} className={merged.interestEstimated ? "font-normal text-text-2" : undefined} />
    </div>}
  </Panel>;
}

function SubscriptionsPanel({ overview, today }: { overview: CardOverview; today: IsoDate }) {
  if (!overview.subscriptions.length) return null;
  return <Panel title="Suscripciones" titleId="tarjeta-suscripciones" actions={<Link href={appRoutes.subscriptions} className="text-support">Gestionar</Link>}>
    <div className="flex flex-col">
      {overview.subscriptions.map(({ subscription, nextCharge }) => <div key={subscription.id} className="flex items-center justify-between gap-3 border-t border-line py-2.5">
        <span>{subscription.name}<span className="block text-support text-text-3">{[nextCharge ? formatDateShort(nextCharge, today) : subscription.status === "paused" ? "Pausada" : null, (subscription.installmentsCount ?? 1) > 1 ? `${subscription.installmentsCount} cuotas` : null, subscription.frequency === "yearly" ? "Anual" : null].filter(Boolean).join(" · ")}</span></span>
        <span className="tabular-nums">{formatMoney(subscription.amount, subscription.currency)}</span>
      </div>)}
      <div className="flex justify-between gap-3 border-t border-track pt-3 font-semibold"><span>Al mes</span><AmountPair cop={overview.monthlyCost.COP} usd={overview.monthlyCost.USD} /></div>
    </div>
  </Panel>;
}

function PurchasesPanel({ overview, today, all }: { overview: CardOverview; today: IsoDate; all: boolean }) {
  const purchases = overview.activePurchases;
  if (!purchases.length) return <Panel title="Cuotas en curso" titleId="tarjeta-cuotas"><span className="text-text-2">Sin compras a cuotas en curso.</span></Panel>;
  const shown = all ? purchases : purchases.slice(0, PURCHASE_PREVIEW);
  const pending = overview.pendingPrincipal;
  return <Panel title="Cuotas en curso" titleId="tarjeta-cuotas" actions={purchases.length > shown.length && <Link href={`${appRoutes.card(overview.card.id)}?cuotas=todas#cuotas`} scroll={false} className="text-support">Ver las {purchases.length}</Link>}>
    <span className="-mt-3 text-support text-text-3">{purchases.length === 1 ? "1 compra" : `${purchases.length} compras`} · <AmountPair cop={pending.COP} usd={pending.USD} className="font-normal" /> pendientes</span>
    <div className="overflow-x-auto">
      <table className="w-full min-w-170 border-collapse text-body">
        <caption className="sr-only">Compras y avances a cuotas en curso</caption>
        <thead><tr className="text-left text-label uppercase text-text-3">
          <th scope="col" className="pr-3 pb-2.5 font-semibold">Compra</th>
          <th scope="col" className="w-48 px-3 pb-2.5 font-semibold">Avance</th>
          <th scope="col" className="px-3 pb-2.5 text-right font-semibold">Cuota</th>
          <th scope="col" className="px-3 pb-2.5 text-right font-semibold">Saldo</th>
          <th scope="col" className="pl-3 pb-2.5 text-right font-semibold">Termina</th>
        </tr></thead>
        <tbody>{shown.map(({ purchase, progress, currentInstallment, lastCutoffDate }) => <tr key={purchase.id} className="border-t border-line">
          <td className="py-3 pr-3"><Link href={appRoutes.movement(purchase.id)} className="text-text no-underline">{purchase.merchant || (purchase.type === "cash_advance" ? "Avance" : "Compra")}</Link><span className="block text-support text-text-3">{purchaseTerms(purchase, today)}</span></td>
          <td className="px-3 py-3"><InstallmentProgress current={progress.current} count={progress.count} color={overview.card.color} /></td>
          <td className="px-3 py-3 text-right tabular-nums">{formatMoney(currentInstallment.total, purchase.currency)}</td>
          <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatMoney(progress.pendingPrincipal, purchase.currency)}</td>
          <td className="py-3 pl-3 text-right text-text-2">{purchaseEnd(lastCutoffDate) ?? "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </Panel>;
}

/** Tarjeta (plan 49): summary, open statement grouped, subscriptions, installments and statements by month. */
export function CardView({ overview, today, allPurchases, historyHref }: { overview: CardOverview; today: IsoDate; allPurchases: boolean; historyHref: string | null }) {
  const { card, credit, nextPayment, debt, openFigures, reviews, statementColumns } = overview;
  const columns = cardMonthColumns(statementColumns, card.color, (column) => column.statementId ? appRoutes.statement(card.id, column.cutoffDate) : undefined,
    (column) => column.cop.isZero() && !column.usd.isZero() ? formatMoney(column.usd, "USD") : formatMoney(column.cop, "COP"));
  const help = credit.fxEstimated ? "Sin TRM vigente, la deuda en dólares se valora con la TRM de cada compra." : "La deuda en dólares se valora con la TRM vigente.";
  const rate = credit.purchaseRateEa ? ` · ${formatRate(credit.purchaseRateEa)}` : "";
  return <>
    <PageHeader trail={[{ href: appRoutes.cards, label: "Tarjetas" }]} back={{ href: appRoutes.cards, label: "Tarjetas" }}
      eyebrow={undefined}
      title={<span className="inline-flex flex-wrap items-center gap-3"><CardDot color={card.color} className="size-4" />{card.name} {card.bank}{card.archived_at && <Chip>Archivada</Chip>}</span>}
      actions={<ButtonLink href={appRoutes.editCard(card.id)}>Editar tarjeta</ButtonLink>} />
    <p className="-mt-4 mb-0 text-support text-text-2 max-md:-mt-2">{cardTerms({ last4: card.last4, cutoffDay: card.cutoff_day, paymentDay: card.payment_day })}{rate}</p>
    <section aria-label="Resumen" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14.375rem),1fr))] gap-px overflow-hidden rounded-panel bg-surface">
      <div {...heroTheme} className={cx("flex flex-col gap-2.5 p-6 max-md:p-5", heroSurface)}>
        <span className="text-label uppercase text-text-2">Próximo pago</span>
        {nextPayment ? <>
          <AmountPair size="lg" cop={nextPayment.cop} usd={nextPayment.usd} />
          <span className="flex flex-wrap items-center gap-2 text-support text-text-2">{weekdayDate(nextPayment.dueDate, today)} · {relativeDays(nextPayment.dueDate, today)}
            <Chip variant={nextPayment.dueDate < today ? "danger" : "due"}>{nextPayment.dueDate < today ? "Vencido" : "Por pagar"}</Chip>{nextPayment.estimated && <Chip variant="estimated">Estimado</Chip>}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-4">
            <ButtonLink href={appRoutes.statementPayment(card.id, nextPayment.cutoffDate)} variant="primary">Registrar pago</ButtonLink>
            <Link href={appRoutes.statement(card.id, nextPayment.cutoffDate)} className="text-support">Ver extracto</Link>
          </span>
        </> : <><span className="font-display text-amount">Al día</span><Link href={appRoutes.statement(card.id, openFigures.cutoffDate)} className="text-support">Ver extracto abierto</Link></>}
      </div>
      <div className="flex flex-col gap-2.5 bg-surface p-6 max-md:p-5">
        <span className="inline-flex items-center gap-2 text-label uppercase text-text-3">Cupo disponible<InfoTip>{help}</InfoTip></span>
        <AvailableCredit available={credit.available} className="font-display text-amount tabular-nums" />
        <UtilizationBar percent={credit.utilization.times(100).toNumber()} color={card.color} />
        <span className="text-support text-text-2">{formatPercent(credit.utilization)} usado de {formatMoney(credit.creditLimit ?? credit.available.plus(credit.used), "COP")}</span>
      </div>
      {debt && <div className="flex flex-col gap-2.5 bg-surface p-6 max-md:p-5">
        <span className="text-label uppercase text-text-3">Deuda total</span>
        <AmountPair size="md" cop={debt.cop} usd={debt.usd} stacked="start" />
        {debt.estimated && <span><Chip variant="estimated">Estimado</Chip></span>}
      </div>}
      <div className="flex flex-col gap-2.5 bg-surface p-6 max-md:p-5">
        <span className="text-label uppercase text-text-3">Extracto abierto</span>
        <AmountPair size="md" cop={openFigures.cop} usd={openFigures.usd} stacked="start" />
        <span className="text-support text-text-3">Corta el {formatDateShort(openFigures.cutoffDate, today)}</span>
      </div>
    </section>
    <ResponsiveTabs label="Secciones de la tarjeta" panelsClassName="md:grid-cols-2" items={[
      { key: "abierto", label: "Extracto abierto", content: <OpenStatementPanel overview={overview} today={today} /> },
      { key: "cuotas", label: "Cuotas", className: "md:order-3 md:col-span-full", content: <div id="cuotas" className="scroll-mt-4"><PurchasesPanel overview={overview} today={today} all={allPurchases} /></div> },
      { key: "suscripciones", label: "Suscripciones", className: "md:order-2", content: <div className="flex flex-col gap-6">
        <SubscriptionsPanel overview={overview} today={today} />
        {reviews.length > 0 && <section aria-label="Para atender" className="flex flex-col gap-3 rounded-panel bg-surface px-6 py-5 dark:bg-surface-raised">
          <span className="text-label uppercase text-text-2">Para atender</span>
          {reviews.map((review) => <div key={review.cutoffDate} className="flex flex-wrap items-center justify-between gap-3">
            <span>Extracto de {cutoffMonthName(review.cutoffDate)}</span>
            <ButtonLink href={appRoutes.statementReconcile(card.id, review.cutoffDate)}>Conciliar</ButtonLink>
          </div>)}
        </section>}
        {!overview.subscriptions.length && !reviews.length && <span className="text-text-2 md:hidden">Sin suscripciones en esta tarjeta.</span>}
      </div> },
    ]} />
    {columns.length > 0 && <Panel title="Extractos" titleId="tarjeta-extractos" actions={<span className="flex flex-wrap items-center gap-4 text-support text-text-2">
      <span className="flex items-center gap-1.5"><CardDot color={card.color} />Real</span>
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-bar pattern-estimated-sm" />Estimado</span>
      {historyHref && <Link href={historyHref} scroll={false}>Ver anteriores</Link>}
    </span>}>
      <MonthColumns columns={columns} />
    </Panel>}
  </>;
}

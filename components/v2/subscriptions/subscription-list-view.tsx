import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatMoney } from "@/lib/format";
import type { SubscriptionList } from "@/lib/queries/subscription-list";
import { v2Routes } from "@/lib/routes";
import type { SubscriptionRecord } from "@/lib/subscription-types";
import { Alert } from "../alert";
import { amountText, AmountPair, currencyPair } from "../amount";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { cx } from "../cx";
import { EmptyState } from "../empty-state";
import { PageHeader } from "../page-header";
import { HeroPanel, Panel } from "../panel";
import { StatBlock } from "../stat-block";
import { AddSubscriptionButton } from "./add-subscription-button";
import { SubscriptionActions } from "./subscription-actions";
import { costByCurrency, inTrial, subscriptionGroups, subscriptionTags, upcomingCharge } from "./subscription-model";

function Rows({ rows, list, today, titled = true }: { rows: Array<{ subscription: SubscriptionRecord; next: IsoDate | null }>; list: SubscriptionList; today: IsoDate; titled?: boolean }) {
  return <ul className="ui:m-0 ui:flex ui:list-none ui:flex-col ui:p-0">
    {rows.map(({ subscription, next }) => {
      const installment = subscription.installmentsCount > 1 ? list.installments[subscription.id] : undefined;
      return <li key={subscription.id} id={`suscripcion-${subscription.id}`}
        className={cx("ui:grid ui:grid-cols-[minmax(0,1fr)_auto_auto] ui:items-center ui:gap-x-4 ui:gap-y-1 ui:border-t ui:border-line ui:py-3 ui:md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto_auto]", !titled && "ui:first:border-t-0")}>
        <span className="ui:flex ui:min-w-0 ui:flex-wrap ui:items-center ui:gap-x-2.5 ui:gap-y-1">
          <span className="ui:wrap-anywhere">{subscription.name}</span>
          {subscriptionTags(subscription, today).map((tag) => <Chip key={tag.label} variant={tag.variant}>{tag.label}</Chip>)}
        </span>
        <span className="ui:text-text-2 ui:max-md:col-start-1 ui:max-md:row-start-2 ui:max-md:text-support">{next ? formatDateShort(next, today) : null}</span>
        <span className="ui:flex ui:flex-col ui:items-end ui:text-right ui:max-md:col-start-2 ui:max-md:row-span-2 ui:max-md:row-start-1">
          <span className={cx("ui:tabular-nums", inTrial(subscription, today) || subscription.status !== "active" ? "ui:text-text-2" : "ui:font-semibold")}>{formatMoney(subscription.amount, subscription.currency)}</span>
          {installment && <span className="ui:text-support ui:text-text-3 ui:tabular-nums">{formatMoney(installment, subscription.currency)} por cuota</span>}
        </span>
        <span className="ui:max-md:col-start-3 ui:max-md:row-span-2 ui:max-md:row-start-1">
          <SubscriptionActions subscription={subscription} cards={list.activeCards} categories={list.categories} today={today}
            charges={list.charges.filter((charge) => charge.subscription_id === subscription.id).slice(0, 3)} />
        </span>
      </li>;
    })}
  </ul>;
}

/**
 * Suscripciones of the new interface (plan 53, F4): monthly and yearly cost in pesos and dollars apart, the next charge,
 * one panel per card and the cancelled ones folded. Price changes are not shown here (docs/design-v2.md).
 */
export function SubscriptionListView({ list, today }: { list: SubscriptionList; today: IsoDate }) {
  const groups = subscriptionGroups(list.subscriptions, list.cards, list.charges, today);
  const cancelled = list.subscriptions.filter((item) => item.status === "cancelled");
  const cost = costByCurrency(list.subscriptions);
  const upcoming = upcomingCharge(groups);
  return <>
    <PageHeader title="Suscripciones" actions={list.subscriptions.length > 0 && <AddSubscriptionButton cards={list.activeCards} categories={list.categories} today={today} />} />
    {!list.activeCards.length && <Alert title="Sin tarjetas activas" action={<Link href={v2Routes.settings}>Ir a Ajustes</Link>}>Agrega una para registrar suscripciones.</Alert>}
    {list.subscriptions.length === 0 ? <EmptyState text="Sin suscripciones" action={list.activeCards.length > 0 && <AddSubscriptionButton cards={list.activeCards} categories={list.categories} today={today} variant="link" />} /> : <>
      {groups.length > 0 && <HeroPanel label="Costo de las suscripciones">
        <div className="ui:flex ui:flex-wrap ui:items-end ui:gap-x-10 ui:gap-y-5">
          <StatBlock label="Al mes" value={<AmountPair cop={cost.monthly.COP} usd={cost.monthly.USD} size="lg" />} />
          <StatBlock label="Al año" value={<AmountPair cop={cost.yearly.COP} usd={cost.yearly.USD} size="sm" />} />
          {upcoming && <StatBlock label="Próximo cobro" value={`${upcoming.subscription.name} · ${formatDateShort(upcoming.next!, today)}`} />}
        </div>
      </HeroPanel>}
      {groups.map((group) => {
        const key = group.card?.id ?? "sin-tarjeta";
        const pair = currencyPair(group.monthly.COP, group.monthly.USD);
        return <Panel key={key} titleId={`suscripciones-${key}`}
          title={<span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-x-2.5 ui:gap-y-1">{group.card && <CardDot color={group.card.color} />}{group.card ? `${group.card.name} ···· ${group.card.last4}` : "Tarjeta"}{group.card?.archived_at && <Chip>Archivada</Chip>}</span>}
          actions={!group.monthly.COP.isZero() || !group.monthly.USD.isZero() ? <span className="ui:text-text-2 ui:tabular-nums">{amountText(pair.main, pair.second)} al mes</span> : undefined}>
          <Rows rows={group.rows} list={list} today={today} />
        </Panel>;
      })}
      {cancelled.length > 0 && <details className="ui:group">
        <summary className="ui:inline-flex ui:min-h-11 ui:cursor-pointer ui:list-none ui:items-center ui:gap-1.5 ui:text-support ui:text-primary ui:underline ui:underline-offset-2 ui:[&::-webkit-details-marker]:hidden">
          {cancelled.length === 1 ? "1 cancelada" : `${cancelled.length} canceladas`}<ChevronDown aria-hidden="true" className="ui:size-4 ui:transition-transform ui:group-open:rotate-180" strokeWidth={1.75} />
        </summary>
        <Panel label="Canceladas" className="ui:mt-3"><Rows rows={cancelled.map((subscription) => ({ subscription, next: null }))} list={list} today={today} titled={false} /></Panel>
      </details>}
    </>}
  </>;
}

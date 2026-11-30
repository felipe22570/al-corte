import Decimal from "decimal.js";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { bankDifference } from "@/lib/domain/balances";
import { daysBetween, type IsoDate } from "@/lib/domain/dates";
import { exchangeDifference } from "@/lib/domain/fx-difference";
import type { Currency } from "@/lib/domain/money";
import { isWithinMonthProjectionWindow, paymentMonth } from "@/lib/domain/months";
import { formatDateShort, formatExchangeRate, formatMoney, formatMonth, formatSignedMoney } from "@/lib/format";
import type { CurrencySummary } from "@/lib/queries/statement-balances";
import type { StatementEntry } from "@/lib/queries/statement-detail";
import type { StatementView as StatementData } from "@/lib/queries/statement-view";
import { appRoutes } from "@/lib/routes";
import { buttonClasses, ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { cx } from "../cx";
import { EmptyState } from "../empty-state";
import { InfoTip } from "../info-tip";
import { cutoffMonthName, weekdayDate } from "../months/month-model";
import { ReopenReconciliationButton, StatementMarkButton } from "../months/statement-mark-menu";
import { PageHeader } from "../page-header";
import { Panel } from "../panel";
import { currencyTitles, entryKind, paymentKindLabels, statementPageChip } from "./card-model";

/** Statement charges shown before "Ver los N". */
const ENTRY_PREVIEW = 6;
const conceptLabels: Record<string, string> = {
  installments: "Cuotas", single_purchases: "Compras", subscriptions: "Suscripciones", cash_advances: "Avances y comisiones",
  interest: "Intereses", handling_fees: "Cuota de manejo", insurance: "Seguros", adjustments: "Ajustes", refunds: "Devoluciones",
};
const conceptOrder = ["installments", "single_purchases", "subscriptions", "cash_advances", "interest", "handling_fees", "insurance", "adjustments", "refunds"];

function BankLine({ calculated, real, currency }: { calculated: Decimal; real: Decimal | null; currency: Currency }) {
  if (!real) return null;
  const difference = bankDifference(calculated, real);
  return <span className="inline-flex flex-wrap items-center gap-1.5 text-support tabular-nums text-text-3">
    Banco {formatMoney(real, currency)}
    {difference ? <Chip variant="warning">{formatSignedMoney(difference, currency, difference.gt(0) ? "credit" : "charge")}</Chip> : <Chip variant="paid">Cuadra</Chip>}
  </span>;
}

function Figure({ label, value, currency, equivalent, real, estimated }: { label: string; value: Decimal; currency: Currency; equivalent?: Decimal | null; real: Decimal | null; estimated: boolean }) {
  return <div className="flex flex-col gap-1">
    <span className="text-support text-text-2">{label}</span>
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className="font-display text-amount tabular-nums">{formatMoney(value, currency)}</span>
      {equivalent && <span className="text-support text-text-3 tabular-nums">≈ {formatMoney(equivalent, "COP")}</span>}
    </span>
    {estimated && <span><Chip variant="estimated">Estimado</Chip></span>}
    <BankLine calculated={value} real={real} currency={currency} />
  </div>;
}

function CurrencyBlock({ data, summary, today }: { data: StatementData; summary: CurrencySummary; today: IsoDate }) {
  const { statement, closed, paidFor, paidWithPesos, savings, payments, card, cutoff } = data;
  const currency = summary.currency;
  const estimated = summary.estimatedInterest.gt(0);
  const paid = !!summary.paidAt;
  const several = data.visible.length > 1;
  const pesoPayments = currency === "USD" ? payments.filter((payment) => payment.currency === "USD" && payment.copDebited) : [];
  const difference = currency === "USD" && paidWithPesos.usd.gt(0) ? exchangeDifference({ paidUsd: paidWithPesos.usd, paidCop: paidWithPesos.cop, chargesUsd: summary.minimum, chargesCop: summary.equivalentCop }) : null;
  const saving = savings?.[currency];
  const context = `${card.name} · corte ${formatDateShort(cutoff, today)}`;
  return <div className="flex min-w-0 flex-col gap-3.5 rounded-panel bg-surface p-6 max-md:p-4">
    <span className="text-label uppercase text-text-2">{currencyTitles[currency]}</span>
    <div className="flex flex-wrap gap-8">
      <Figure label="Pago mínimo" value={summary.minimum} currency={currency} equivalent={currency === "USD" ? summary.equivalentCop : null} real={summary.realMinimum} estimated={estimated} />
      <Figure label="Deuda total" value={summary.debt} currency={currency} real={summary.realTotal} estimated={estimated} />
    </div>
    {statement && closed && <div className="flex flex-col">
      {paidFor[currency] && <div className="flex items-center justify-between gap-3 border-t border-track py-2.5">
        <span>Pagos registrados</span><span className="font-semibold tabular-nums">{formatMoney(paidFor[currency]!, currency)}</span>
      </div>}
      {pesoPayments.map((payment) => <div key={payment.id} className="flex items-center justify-between gap-3 border-t border-line py-2.5">
        <span>Pagado en pesos<span className="text-text-3"> · {formatDateShort(payment.date, today)}{payment.rate ? ` · tasa ${formatExchangeRate(payment.rate)}` : ""}</span></span>
        <span className="tabular-nums">{formatMoney(payment.amountCop, "COP")}</span>
      </div>)}
      {difference && <div className="flex items-center justify-between gap-3 border-t border-line py-2.5">
        <span className="inline-flex items-center gap-2">Diferencia cambiaria<InfoTip>Pesos pagados frente al equivalente con la TRM de cada compra ({formatMoney(difference.reference, "COP")}).</InfoTip></span>
        <span className="tabular-nums">{difference.difference.isZero() ? "$0" : formatSignedMoney(difference.difference, "COP", difference.difference.gt(0) ? "credit" : "charge")}</span>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-2.5">
        {paid
          ? <span>Pagado<span className="text-text-3"> · {formatDateShort(summary.paidAt!.slice(0, 10), today)}</span></span>
          : saving && saving.gt(0) ? <span className="inline-flex flex-wrap items-center gap-2">Ahorro al pagar el total <span className="tabular-nums">{formatMoney(saving, currency)}</span><Chip variant="estimated">Estimado</Chip></span> : <span />}
        <StatementMarkButton statementId={statement.id} currency={currency} paid={paid} today={today} context={context} several={several} />
      </div>
    </div>}
  </div>;
}

function ConceptsPanel({ data }: { data: StatementData }) {
  const byCurrency = new Map(data.breakdowns.map((breakdown) => [breakdown.summary.currency, breakdown]));
  const currencies = data.breakdowns.map((breakdown) => breakdown.summary.currency);
  const rows = conceptOrder.flatMap((key) => {
    const cells = currencies.map((currency) => byCurrency.get(currency)!.concepts.find((concept) => concept.key === key)!);
    if (cells.every((cell) => new Decimal(cell.total).isZero())) return [];
    const entries = cells.flatMap((cell) => cell.entries);
    const purchases = new Set(entries.map((entry) => entry.transactionId)).size;
    const detail = key === "installments" ? `${purchases} ${purchases === 1 ? "compra" : "compras"}` : key === "single_purchases" ? `${entries.length} de una cuota` : null;
    return [{ key, label: conceptLabels[key]!, detail, cells, estimated: cells.some((cell) => cell.estimated) }];
  });
  if (!rows.length) return null;
  const several = currencies.length > 1;
  return <Panel title="Por concepto" titleId="extracto-conceptos">
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-body">
        <caption className="sr-only">Cargos del extracto por concepto</caption>
        <thead><tr className="text-left text-label uppercase text-text-3">
          <th scope="col" className="pr-3 pb-2.5 font-semibold">Concepto</th>
          {currencies.map((currency) => <th key={currency} scope="col" className="px-3 pb-2.5 text-right font-semibold last:pr-0">{several ? currencyTitles[currency] : "Valor"}</th>)}
        </tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.key} className="border-t border-line">
            <th scope="row" className="py-2.5 pr-3 text-left font-normal"><span className="inline-flex flex-wrap items-center gap-2">{row.label}{row.detail && <span className="text-text-3">· {row.detail}</span>}{row.estimated && <Chip variant="estimated">Estimado</Chip>}</span></th>
            {row.cells.map((cell, index) => {
              const amount = new Decimal(cell.total);
              return <td key={currencies[index]} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums last:pr-0">{amount.isZero() ? <span className="text-text-3">—</span> : formatMoney(row.key === "refunds" ? amount.negated() : amount, currencies[index]!)}</td>;
            })}
          </tr>)}
          <tr className="border-t border-track font-semibold">
            <th scope="row" className="pt-3 pr-3 text-left">Pago mínimo</th>
            {currencies.map((currency) => <td key={currency} className="whitespace-nowrap px-3 pt-3 text-right tabular-nums last:pr-0">{formatMoney(byCurrency.get(currency)!.summary.minimum, currency)}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  </Panel>;
}

function PaymentsPanel({ data, today }: { data: StatementData; today: IsoDate }) {
  if (!data.payments.length) return null;
  return <Panel title="Pagos y abonos" titleId="extracto-pagos">
    <div className="flex flex-col">
      {data.payments.map((payment) => {
        const prepaid = payment.prepayments.reduce((sum, item) => sum.plus(item.amount), new Decimal(0));
        const detail = [
          payment.copDebited && payment.currency === "USD" ? `En dólares, pagado con ${formatMoney(payment.amountCop, "COP")}` : null,
          payment.kind === "other" && prepaid.gt(0) ? `Cubre el mínimo · abono de ${formatMoney(prepaid, payment.currency)}${payment.prepayments.length === 1 ? ` a ${payment.prepayments[0]!.merchant || "una compra"}` : ""}` : null,
          payment.prepayments.some((item) => item.assumed) ? "Supuesto: compra más antigua" : null,
        ].filter(Boolean).join(" · ");
        return <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0">
          <span className="min-w-0"><Link href={appRoutes.movement(payment.id)} className="text-text no-underline">{formatDateShort(payment.date, today)} · Pago{payment.kind ? ` · ${paymentKindLabels[payment.kind]}` : ""}</Link>{detail && <span className="block text-support text-text-3">{detail}</span>}</span>
          <span className="tabular-nums">{formatMoney(payment.amount, payment.currency)}</span>
        </div>;
      })}
    </div>
  </Panel>;
}

function EntriesPanel({ data, today, all, moreHref }: { data: StatementData; today: IsoDate; all: boolean; moreHref: string }) {
  const entries = data.breakdowns.flatMap((breakdown) => breakdown.concepts.flatMap((concept) => concept.entries.map((entry) => ({ entry, concept: concept.key }))))
    .sort((a, b) => (b.entry.date ?? "").localeCompare(a.entry.date ?? "") || a.entry.id.localeCompare(b.entry.id));
  if (!entries.length) return null;
  const shown = all ? entries : entries.slice(0, ENTRY_PREVIEW);
  const category = (entry: StatementEntry) => entry.categoryId ? data.categories.get(entry.categoryId) ?? "Sin categoría" : "Sin categoría";
  return <Panel title="Movimientos" titleId="extracto-movimientos" actions={entries.length > shown.length && <Link href={moreHref} scroll={false} className="text-support">Ver los {entries.length}</Link>}>
    <div className="flex flex-col">
      {shown.map(({ entry, concept }) => <div key={entry.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-line py-2.5 first:border-t-0 max-md:grid-cols-[minmax(0,1fr)_auto]">
        <span className="text-support text-text-3 max-md:hidden">{entry.date ? formatDateShort(entry.date, today) : ""}</span>
        <span className="min-w-0"><Link href={appRoutes.movement(entry.transactionId)} className="text-text no-underline">{entry.merchant || conceptLabels[concept]}</Link>
          {!["interest", "handling_fees", "insurance"].includes(concept) && <span className="text-text-3"> · {category(entry)}</span>}
          <span className="block text-support text-text-3 md:hidden">{[entry.date ? formatDateShort(entry.date, today) : null, entryKind(entry, concept)].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="text-support text-text-2 max-md:hidden">{entryKind(entry, concept)}{entry.prepaid ? " · con abono" : ""}</span>
        <span className="whitespace-nowrap text-right tabular-nums">{formatMoney(concept === "refunds" ? new Decimal(entry.amount).negated() : entry.amount, entry.currency)}</span>
      </div>)}
    </div>
  </Panel>;
}

/** Extracto (plan 49): balances per currency, bank values, concepts, payments and charges. */
export function StatementView({ data, today, allEntries, moreHref }: { data: StatementData; today: IsoDate; allEntries: boolean; moreHref: string }) {
  const { card, statement, period, neighbors, closed, paidAt, visible, reconciledByCurrency, cutoff } = data;
  const days = daysBetween(today, period.dueDate);
  const chip = statementPageChip({ saved: !!statement, closed, paidAt, dueDate: period.dueDate, today, days });
  const reconciled = visible.filter((summary) => reconciledByCurrency[summary.currency]).map((summary) => summary.currency);
  const fullyReconciled = !!statement && reconciled.length === visible.length && visible.length > 0;
  const toPay = !!statement && closed && !paidAt;
  const month = paymentMonth(period.dueDate);
  const arrow = (target: string | undefined, label: string, Icon: typeof ChevronLeft) => target
    ? <Link href={appRoutes.statement(card.id, target)} aria-label={label} data-button="" className={buttonClasses("more")}><Icon aria-hidden="true" className="size-5" strokeWidth={1.75} /></Link>
    : null;
  return <>
    <PageHeader trail={[{ href: appRoutes.cards, label: "Tarjetas" }, { href: appRoutes.card(card.id), label: card.name }]} back={{ href: appRoutes.card(card.id), label: card.name }}
      title={`Extracto de ${cutoffMonthName(cutoff)}`}
      actions={<>
        {arrow(neighbors.previous, "Extracto anterior", ChevronLeft)}{arrow(neighbors.next, "Extracto siguiente", ChevronRight)}
        {fullyReconciled ? <ReopenReconciliationButton statementId={statement!.id} currencies={reconciled} today={today} />
          : statement && closed && <ButtonLink href={appRoutes.statementReconcile(card.id, cutoff)}>Conciliar</ButtonLink>}
        {toPay && <ButtonLink href={appRoutes.statementPayment(card.id, cutoff)} variant="primary">Registrar pago</ButtonLink>}
      </>} />
    <div className="-mt-3 flex flex-wrap items-center gap-2.5 text-support text-text-2 max-md:mt-0">
      <CardDot color={card.color} size="sm" />
      <span>{card.name} ···· {card.last4}</span>
      <span>· {formatDateShort(period.periodStart, today)} – {formatDateShort(cutoff, today)}</span>
      {!paidAt && <span>· {period.dueDate < today ? "Venció el" : "Pagas el"} {weekdayDate(period.dueDate, today).toLocaleLowerCase("es-CO")}</span>}
      <Chip variant={chip.variant}>{chip.label}</Chip>
      {statement && closed && (fullyReconciled ? <Chip variant="paid">Conciliado</Chip> : <Chip variant="estimated">Sin conciliar</Chip>)}
      {statement && isWithinMonthProjectionWindow(period.dueDate, today) && <Link href={appRoutes.month(month)}>Mes de pago: {formatMonth(month, "name")}</Link>}
    </div>
    {!closed && <EmptyState text={`Corta el ${formatDateShort(cutoff, today)}`} action={<span className="text-support text-text-3">Podrás registrar pagos cuando corte</span>} />}
    {statement && <section aria-label="Totales" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-6 max-md:gap-3">
      {visible.map((summary) => <CurrencyBlock key={summary.currency} data={data} summary={summary} today={today} />)}
    </section>}
    {!statement && closed && <EmptyState text="Aún no hay movimientos en este extracto." />}
    {statement && <div className={cx("grid items-start gap-6 max-md:gap-3", data.payments.length > 0 && "grid-cols-[repeat(auto-fit,minmax(min(100%,21.25rem),1fr))]")}>
      <ConceptsPanel data={data} />
      <PaymentsPanel data={data} today={today} />
    </div>}
    {statement && <EntriesPanel data={data} today={today} all={allEntries} moreHref={moreHref} />}
  </>;
}

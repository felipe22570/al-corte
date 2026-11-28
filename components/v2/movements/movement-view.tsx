import Decimal from "decimal.js";
import Link from "next/link";
import type { ReactNode } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import { installmentProgress, type InstallmentRow } from "@/lib/domain/installments";
import { isWithinMonthProjectionWindow, paymentMonth } from "@/lib/domain/months";
import { formatDateShort, formatExchangeRate, formatMoney, formatMonth, formatPercent, formatRate } from "@/lib/format";
import type { MovementView as MovementData } from "@/lib/queries/movement-view";
import { v2Routes } from "@/lib/routes";
import { ButtonLink } from "../button";
import { CardDot, cardBackground } from "../card-dot";
import { Chip, type ChipVariant } from "../chip";
import { cx } from "../cx";
import { HeroPanel, Panel } from "../panel";
import { PageHeader } from "../page-header";
import { InfoTip } from "../info-tip";
import { Row, RowList } from "../row";
import { InstallmentChangeDialog } from "./installment-change-dialog";
import { DeleteMovementButton, UndoChangeButton } from "./movement-actions";
import { deleteWarning, effectLabels, installmentStateLabel, installmentTableRows, statementName, typeLabels, type InstallmentTableRow } from "./movement-model";

const sourceLabels: Record<string, string> = { manual: "Registro manual", import: "Importado", email: "Correo", system: "Sistema", subscription: "Suscripción" };
const paymentKindLabels: Record<string, string> = { minimum: "Pago mínimo", total: "Pago total", other: "Otro valor" };
const stateChips: Partial<Record<InstallmentTableRow["state"], ChipVariant>> = { paid: "paid", due: "due", overdue: "danger", open: "estimated" };

function toRows(items: MovementData["items"]): InstallmentRow[] {
  return items.map((item) => ({
    number: item.number, cutoffDate: item.cutoffDate, beforeTracking: item.beforeTracking, principal: new Decimal(item.principal), interest: new Decimal(item.interest),
    total: new Decimal(item.total), balanceAfter: new Decimal(item.balanceAfter), principalCop: new Decimal(item.principalCop), interestCop: new Decimal(item.interestCop), totalCop: new Decimal(item.totalCop),
  }));
}

function InstallmentsPanel({ data, today, all, moreHref }: { data: MovementData; today: IsoDate; all: boolean; moreHref: string }) {
  const { items, states, currency } = data;
  const table = installmentTableRows(items, states, today);
  const rows = all ? table.rows : table.visible;
  // The plan diff of step 51: interest, total and balance when the card charges interest in each installment; COP in dollars.
  const withInterest = items.some((item) => !new Decimal(item.interest).isZero());
  const cell = "ui:whitespace-nowrap ui:px-3 ui:py-2.5 ui:text-right ui:tabular-nums";
  return <Panel title="Cuotas" titleId="movimiento-cuotas" actions={!all && table.hidden > 0 && <Link href={moreHref} scroll={false} className="ui:text-support">Ver las {table.hidden} restantes</Link>}>
    <div className="ui:overflow-x-auto">
      <table className="ui:w-full ui:border-collapse">
        <caption className="ui:sr-only">Plan de cuotas</caption>
        <thead><tr className="ui:text-left ui:text-label ui:uppercase ui:text-text-3">
          <th scope="col" className="ui:pr-3 ui:pb-2.5 ui:font-semibold">N.º</th>
          <th scope="col" className="ui:px-3 ui:pb-2.5 ui:font-semibold">Extracto</th>
          <th scope="col" className={cx("ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold", withInterest && "ui:max-md:hidden")}>Capital</th>
          {withInterest && <><th scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold ui:max-md:hidden">Interés</th><th scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold ui:max-md:pr-0">Total</th></>}
          {currency === "USD" && <th scope="col" className="ui:whitespace-nowrap ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold ui:max-md:hidden">En pesos</th>}
          {withInterest && <th scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold ui:max-md:hidden">Saldo</th>}
          <th scope="col" className="ui:pl-3 ui:pb-2.5 ui:font-semibold ui:max-md:hidden">Estado</th>
        </tr></thead>
        <tbody>{rows.map((row) => {
          const variant = stateChips[row.state];
          const label = installmentStateLabel(row.state, row.dueDate, today);
          const state = variant ? <Chip variant={variant}>{label}</Chip> : <span className="ui:text-support ui:text-text-3">{label}</span>;
          return <tr key={row.key} aria-current={row.current ? "true" : undefined} className={cx("ui:border-t ui:border-line", row.state === "before_tracking" && "ui:text-text-3")}>
            <th scope="row" className="ui:py-2.5 ui:pr-3 ui:text-left ui:font-normal ui:tabular-nums">{row.numbers}</th>
            <td className="ui:px-3 ui:py-2.5 ui:md:whitespace-nowrap">{row.statement || "—"}
              {/* On a phone the state folds under the statement. */}
              <span className="ui:mt-1 ui:block ui:md:hidden">{state}</span>
            </td>
            <td className={cx(cell, withInterest && "ui:max-md:hidden", !withInterest && "ui:max-md:pr-0")}>{formatMoney(row.principal, currency)}</td>
            {withInterest && <><td className={cx(cell, "ui:max-md:hidden")}>{formatMoney(row.interest, currency)}</td><td className={cx(cell, "ui:max-md:pr-0")}>{formatMoney(row.total, currency)}</td></>}
            {currency === "USD" && <td className={cx(cell, "ui:text-text-2 ui:max-md:hidden")}>{formatMoney(row.totalCop, "COP")}</td>}
            {withInterest && <td className={cx(cell, "ui:text-text-2 ui:max-md:hidden")}>{row.balanceAfter ? formatMoney(row.balanceAfter, currency) : "—"}</td>}
            <td className="ui:whitespace-nowrap ui:py-2.5 ui:pl-3 ui:max-md:hidden">{state}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </Panel>;
}

function DeferralPanel({ data }: { data: MovementData }) {
  const { deferral, currency, card } = data;
  if (!deferral || deferral.total.isZero()) return null;
  const onBalance = card.interest_mode === "on_balance";
  return <Panel title="Costo de diferir" titleId="movimiento-costo" actions={<span className="ui:inline-flex ui:items-center ui:gap-2"><Chip variant="estimated">Estimado</Chip>{onBalance && <InfoTip>Tu banco cobra los intereses sobre el saldo en una sola línea por extracto y no los reparte por compra.</InfoTip>}</span>}>
    <span className="ui:inline-flex ui:flex-wrap ui:items-baseline ui:gap-x-3">
      <span className="ui:font-display ui:text-amount ui:tabular-nums">{formatMoney(deferral.total, currency)}</span>
      <span className="ui:text-text-2">{formatPercent(deferral.percent)} más</span>
    </span>
    <RowList>
      <Row label="Hasta el último corte" value={formatMoney(deferral.accrued, currency)} />
      <Row label="Por venir" value={formatMoney(deferral.pending, currency)} />
    </RowList>
    {deferral.copReference && <span className="ui:text-support ui:text-text-3">≈ {formatMoney(deferral.copReference.total, "COP")} con la TRM de la compra</span>}
  </Panel>;
}

function HistoryPanel({ data, today }: { data: MovementData; today: IsoDate }) {
  const { transaction, prepayments, counterparts, statements, latestChangeId, currency } = data;
  if (!prepayments.length) return null;
  const isPayment = transaction.type === "payment";
  const line = (key: string, label: ReactNode, detail: ReactNode, value: ReactNode) => <div key={key} className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-2.5 ui:first:border-t-0">
    <span className="ui:min-w-0">{label}<span className="ui:block ui:text-support ui:text-text-3">{detail}</span></span>
    <span className="ui:shrink-0 ui:text-right ui:tabular-nums">{value}</span>
  </div>;
  return <Panel title={isPayment ? "Abonos de este pago" : "Historial"} titleId="movimiento-historial" className="ui:gap-2">
    <div className="ui:flex ui:flex-col">{[...prepayments].reverse().map((item) => {
      if (item.remaining_installments !== null) {
        return line(item.id, `Cambio a ${item.remaining_installments} ${item.remaining_installments === 1 ? "cuota restante" : "cuotas restantes"}`,
          `Desde la próxima sin facturar${item.effective_date ? ` · ${formatDateShort(item.effective_date, today)}` : ""}`,
          latestChangeId === item.id ? <UndoChangeButton changeId={item.id} /> : null);
      }
      const corrected = item.statement_id ? statements.get(item.statement_id) : undefined;
      if (corrected && item.bank_balance) {
        return line(item.id, "Saldo del banco aplicado",
          <>Al conciliar <Link href={v2Routes.statementReconcile(transaction.card_id, corrected.cutoff_date)}>{statementName(corrected.cutoff_date, today).toLocaleLowerCase("es-CO")}</Link></>,
          formatMoney(item.bank_balance, currency));
      }
      const counterpartId = isPayment ? item.transaction_id : item.payment_id;
      const counterpart = counterpartId ? counterparts.get(counterpartId) : undefined;
      const single = isPayment ? counterpart?.installments_count === 1 : data.items.length === 0;
      const effect = single ? "baja el cargo en su extracto" : effectLabels[item.effect] ?? "";
      const assumed = item.assumed ? " · supuesto: la más antigua" : "";
      if (isPayment) {
        const name = counterpart?.merchant || typeLabels[counterpart?.type ?? ""] || "Compra";
        return line(item.id, counterpart ? <Link href={v2Routes.movement(counterpart.id)} className="ui:text-text">{name}</Link> : name, `${effect.replace(/^./, (letter) => letter.toUpperCase())}${assumed}`, formatMoney(item.amount, currency));
      }
      return line(item.id, "Abono a capital",
        <>{counterpart ? `${formatDateShort(counterpart.date, today)} · ` : ""}{effect}{assumed}{counterpart && <> · <Link href={v2Routes.movement(counterpart.id)}>ver pago</Link></>}</>,
        formatMoney(item.amount, currency));
    })}</div>
  </Panel>;
}

function DataPanel({ data, today }: { data: MovementData; today: IsoDate }) {
  const { transaction, category, statement, paidStatement, advanceFee, subscriptionName } = data;
  const link = (href: string, label: string) => <Link href={href}>{label}</Link>;
  return <Panel label="Datos">
    <RowList>
      <Row label="Tipo" value={typeLabels[transaction.type] ?? transaction.type} />
      {advanceFee && <Row label="Comisión" value={formatMoney(advanceFee, "COP")} />}
      {transaction.type !== "payment" && <Row label="Categoría" value={category?.name ?? "Sin categoría"} />}
      <Row label="Extracto" value={link(v2Routes.statement(transaction.card_id, statement.cutoff_date), statementName(statement.cutoff_date, today))} />
      {isWithinMonthProjectionWindow(statement.due_date, today) && <Row label="Mes de pago" value={link(v2Routes.month(paymentMonth(statement.due_date)), formatMonth(paymentMonth(statement.due_date), "long"))} />}
      {paidStatement && <Row label="Cubre el extracto" value={<>{link(v2Routes.statement(transaction.card_id, paidStatement.cutoff_date), statementName(paidStatement.cutoff_date, today))}{transaction.payment_kind && <span className="ui:text-text-3"> · {paymentKindLabels[transaction.payment_kind]}</span>}</>} />}
      <Row label="Origen" value={transaction.subscription_id ? link(v2Routes.subscription(transaction.subscription_id), subscriptionName ? `Suscripción ${subscriptionName}` : "Suscripción") : sourceLabels[transaction.source] ?? transaction.source} />
      {transaction.note && <Row label="Nota" value={<span className="ui:whitespace-pre-wrap ui:text-left">{transaction.note}</span>} />}
    </RowList>
  </Panel>;
}

/** Movimiento (plan 51): value, progress of its plan, installments, cost of deferring, plan history and data. */
export function MovementView({ data, today, allInstallments, moreHref }: { data: MovementData; today: IsoDate; allInstallments: boolean; moreHref: string }) {
  const { transaction, card, items, unbilled, editable, prepayments, childrenCount, currency } = data;
  const type = typeLabels[transaction.type] ?? "Movimiento";
  const title = transaction.merchant || type;
  const rows = toRows(items);
  const progress = rows.length > 1 ? installmentProgress(rows, today) : null;
  const currentRow = progress ? rows[progress.current - 1] : undefined;
  const lastCutoff = rows.at(-1)?.cutoffDate ?? null;
  const firstUnbilled = rows.find((row) => !row.beforeTracking && row.cutoffDate! >= today)?.cutoffDate ?? null;
  const pendingPrincipal = progress?.pendingPrincipal ?? new Decimal(0);
  const terms = [
    `${card.name} ···· ${card.last4}`, formatDateShort(transaction.date, today),
    transaction.type === "purchase" || transaction.type === "cash_advance" ? transaction.interest_free ? "Sin intereses" : rows.length > 1 && transaction.rate_ea_applied ? formatRate(transaction.rate_ea_applied) : null : null,
  ].filter(Boolean).join(" · ");
  const canChange = editable && rows.length > 1 && unbilled > 0;
  // Interest per installment or dollars add columns: the installments then take the whole width.
  const wide = currency === "USD" || items.some((item) => !new Decimal(item.interest).isZero());
  return <>
    <PageHeader trail={[{ href: v2Routes.movements(), label: "Movimientos" }]} back={{ href: v2Routes.movements(), label: "Movimientos" }} eyebrow={<span className="ui:md:hidden">{type}</span>}
      title={title}
      actions={<>
        {canChange && <InstallmentChangeDialog transactionId={transaction.id} label={title} currency={currency} remaining={unbilled} pending={pendingPrincipal.toFixed()} firstUnbilledCutoff={firstUnbilled} />}
        {editable && <ButtonLink href={v2Routes.editMovement(transaction.id)}>Editar</ButtonLink>}
      </>} />
    <HeroPanel label="Resumen" className="ui:grid ui:items-center ui:gap-6 ui:md:grid-cols-2">
      <div className="ui:flex ui:min-w-0 ui:flex-col ui:gap-1.5">
        <span className="ui:text-label ui:uppercase ui:text-text-3">Valor</span>
        <span className="ui:font-display ui:text-amount-lg ui:tabular-nums">{formatMoney(transaction.amount, currency)}</span>
        {currency === "USD" && <span className="ui:text-support ui:text-text-3">≈ {formatMoney(transaction.amount_cop, "COP")}{transaction.fx_rate ? ` · TRM ${formatExchangeRate(transaction.fx_rate)}` : ""}</span>}
        <span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-2 ui:text-support ui:text-text-2"><CardDot color={card.color} size="sm" />{terms}</span>
      </div>
      {progress && currentRow && <div className="ui:flex ui:min-w-0 ui:flex-col ui:gap-2">
        <div className="ui:flex ui:flex-wrap ui:items-baseline ui:justify-between ui:gap-3">
          <span className="ui:font-semibold">Cuota {progress.current} de {progress.count}</span>
          <span className="ui:text-text-2"><span className="ui:font-semibold ui:tabular-nums ui:text-text">{formatMoney(currentRow.total, currency)}</span> al mes</span>
        </div>
        <span role="img" aria-label={`${progress.current} de ${progress.count} cuotas`} className="ui:block ui:h-1.5 ui:overflow-hidden ui:rounded-bar ui:bg-track">
          <span className={cx("ui:block ui:h-full", cardBackground[card.color])} style={{ width: `${Math.round((progress.current / progress.count) * 100)}%` }} />
        </span>
        <div className="ui:flex ui:flex-wrap ui:items-baseline ui:justify-between ui:gap-3 ui:text-support ui:text-text-2">
          <span>Saldo <span className="ui:font-semibold ui:tabular-nums ui:text-text">{formatMoney(pendingPrincipal, currency)}</span></span>
          {lastCutoff && <span>{pendingPrincipal.isZero() ? "Terminó" : "Termina"} {formatMonth(lastCutoff.slice(0, 7))}</span>}
        </div>
      </div>}
    </HeroPanel>
    {items.length > 1 && !wide ? <div className="ui:grid ui:items-start ui:gap-6 ui:max-md:gap-3 ui:lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <InstallmentsPanel data={data} today={today} all={allInstallments} moreHref={moreHref} />
      <div className="ui:flex ui:min-w-0 ui:flex-col ui:gap-6 ui:max-md:gap-3">
        <DeferralPanel data={data} />
        <HistoryPanel data={data} today={today} />
        <DataPanel data={data} today={today} />
      </div>
    </div> : <>
      {items.length > 1 && <InstallmentsPanel data={data} today={today} all={allInstallments} moreHref={moreHref} />}
      <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,21.25rem),1fr))] ui:items-start ui:gap-6 ui:max-md:gap-3">
        <DeferralPanel data={data} />
        <HistoryPanel data={data} today={today} />
        <DataPanel data={data} today={today} />
      </div>
    </>}
    {editable && <DeleteMovementButton id={transaction.id} warning={deleteWarning({ installments: items.length, childrenCount, prepayments: prepayments.filter((item) => item.payment_id === transaction.id).length })} />}
  </>;
}

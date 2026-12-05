import "server-only";

import Decimal from "decimal.js";
import { z } from "zod";
import { addMonths, compareIsoDates, isValidIsoDate, monthKey, type IsoDate } from "@/lib/domain/dates";
import { deferralCostSummary } from "@/lib/domain/deferral-cost";
import { habitualSpendingByCard, medianRange } from "@/lib/domain/habitual-spending";
import { buildInstallmentPlan, installmentProgress, isInstallmentCompleted } from "@/lib/domain/installments";
import { normalizeMerchant } from "@/lib/domain/merchant-suggestions";
import type { Currency } from "@/lib/domain/money";
import {
  buildMonths, chargeAmountIn, chargeCurrency, currencyPaidAt, monthStatus, paymentMonth, projectStatements, statementKnownTotal, statementUsdTotal,
} from "@/lib/domain/months";
import { roundMoney } from "@/lib/domain/money";
import { cardCredit, pendingPrincipalAfter, projectionInputOf } from "@/lib/domain/scenarios";
import { dueDateFor } from "@/lib/domain/statements";
import { monthlyEquivalent, nextChargeDate, yearlyEquivalent } from "@/lib/domain/subscriptions";
import { formatPercent } from "@/lib/format";
import type { AssistantAccount } from "./account";
import {
  byCurrency, cardLabel, categoryLabel, conceptLabels, dateField, money, monthField, rateField, statusLabels, typeLabels, type ByCurrency, type Money,
} from "./present";
import { ToolError, type ToolSession } from "./session";

export const CONSULT_DATASETS = ["movements", "charges", "statements", "months", "plans", "cards", "subscriptions", "payments", "habitual"] as const;
export const CONSULT_GROUPS = ["purchaseMonth", "paymentMonth", "card", "category", "merchant", "type", "concept", "currency"] as const;
export const CONSULT_METRICS = ["sum", "count", "avg", "min", "max", "median"] as const;
export const DEFAULT_ROW_LIMIT = 50;
export const MAX_ROW_LIMIT = 200;
export const MAX_GROUPS = 120;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha YYYY-MM-DD");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe("Mes YYYY-MM");

export const consultInput = z.object({
  dataset: z.enum(CONSULT_DATASETS).describe(
    "movements: movimientos registrados por fecha de compra (D5). charges: cargos por mes de pago (R7), reales y previstos. statements: extractos por moneda. "
    + "months: meses de pago. plans: compras y avances a cuotas. cards: tarjetas con cupo de hoy. subscriptions: suscripciones. payments: pagos y abonos. "
    + "habitual: gasto habitual por extracto de cada tarjeta (mediana y rango de los últimos 6 extractos cortados).",
  ),
  filters: z.object({
    from: isoDate.optional(), to: isoDate.optional(),
    paymentMonthFrom: month.optional(), paymentMonthTo: month.optional(),
    cardIds: z.array(z.string().min(1).max(64)).max(20).optional(),
    categoryIds: z.array(z.string().min(1).max(64)).max(50).optional().describe("\"none\" para los cargos sin categoría"),
    merchant: z.string().min(1).max(80).optional().describe("Texto del comercio; se compara sin tildes ni mayúsculas"),
    types: z.array(z.string().min(1).max(32)).max(12).optional().describe("Tipos de movimiento, o conceptos en charges"),
    currency: z.enum(["COP", "USD"]).optional(),
    origin: z.enum(["real", "projected"]).optional(),
    status: z.array(z.string().min(1).max(32)).max(6).optional(),
  }).optional(),
  groupBy: z.array(z.enum(CONSULT_GROUPS)).max(2).optional(),
  metrics: z.array(z.enum(CONSULT_METRICS)).min(1).max(6).optional(),
  sort: z.object({ by: z.enum(["value", "date", "key"]), dir: z.enum(["asc", "desc"]) }).optional(),
  limit: z.number().int().min(1).max(MAX_ROW_LIMIT).optional(),
});
export type ConsultInput = z.infer<typeof consultInput>;
type Filters = NonNullable<ConsultInput["filters"]>;
type FilterKey = keyof Filters;
type GroupKey = typeof CONSULT_GROUPS[number];
type Metric = typeof CONSULT_METRICS[number];

/**
 * Which month a result speaks of: purchase date (D5), payment month (R7), today's state, the date of each payment, or
 * the statements already cut (habitual spending, D75).
 */
export type Criterion = "purchase_date_D5" | "payment_month_R7" | "snapshot_today" | "payment_date" | "cut_statements_D75";

type Item = {
  date: IsoDate | null; purchaseMonth: string | null; paymentMonth: string | null;
  cardId: string | null; categoryId: string | null | undefined; merchant: string | null;
  type: string | null; concept: string | null; currency: Currency; value: Decimal;
  origin: "real" | "projected" | null; status: string | null;
  sortKey: string; row: Record<string, unknown>;
};
type Context = { account: AssistantAccount; today: IsoDate; projection: () => ReturnType<typeof projectStatements> };
type Dataset = {
  criterion: Criterion;
  filters: FilterKey[];
  groups: GroupKey[];
  types?: readonly string[];
  defaultTypes?: string[];
  statuses?: readonly string[];
  /** What `value` adds up; null when the dataset only lists rows. */
  value: string | null;
  defaultSort: { by: "value" | "date" | "key"; dir: "asc" | "desc" };
  notes?: (ctx: Context) => string[];
  build(ctx: Context): Item[];
};

const MOVEMENT_TYPES = ["purchase", "cash_advance", "advance_fee", "payment", "handling_fee", "interest", "late_interest", "insurance", "refund", "adjustment"] as const;
const CHARGE_CONCEPTS = ["installments", "single_purchases", "subscriptions", "cash_advances", "interest", "handling_fees", "insurance", "adjustments", "refunds"] as const;
const ZERO = new Decimal(0);
const sum = (values: Decimal[]) => values.reduce((total, value) => total.plus(value), ZERO);

function blank(): Omit<Item, "currency" | "value" | "sortKey" | "row"> {
  return { date: null, purchaseMonth: null, paymentMonth: null, cardId: null, categoryId: undefined, merchant: null, type: null, concept: null, origin: null, status: null };
}

function statementOf(account: AssistantAccount, statementId: string | null | undefined) {
  return account.data.statements.find((statement) => statement.id === statementId);
}

const datasets: Record<typeof CONSULT_DATASETS[number], Dataset> = {
  movements: {
    criterion: "purchase_date_D5",
    filters: ["from", "to", "cardIds", "categoryIds", "merchant", "types", "currency"],
    groups: ["purchaseMonth", "card", "category", "merchant", "type", "currency"],
    types: MOVEMENT_TYPES, defaultTypes: ["purchase", "cash_advance", "refund"],
    value: "Valor completo de cada movimiento en su moneda; las devoluciones restan (D5).",
    defaultSort: { by: "date", dir: "desc" },
    build: ({ account, today }) => account.data.movements.map((movement) => ({
      ...blank(), date: movement.date, purchaseMonth: monthKey(movement.date), cardId: movement.cardId, categoryId: movement.categoryId,
      merchant: account.merchants[movement.id] ?? null, type: movement.type, currency: movement.currency, origin: "real",
      value: movement.type === "refund" ? movement.amount.negated() : movement.amount, sortKey: `${movement.date}:${movement.id}`,
      row: {
        id: movement.id, date: dateField(movement.date, today), card: cardLabel(account, movement.cardId), category: categoryLabel(account, movement.categoryId),
        merchant: account.merchants[movement.id] ?? null, type: { value: movement.type, label: typeLabels[movement.type] }, installments: movement.installmentsCount,
        amount: money(movement.amount, movement.currency),
        ...(movement.currency === "USD" ? { copReference: money(movement.amountCop, "COP") } : {}),
      },
    })),
  },
  charges: {
    criterion: "payment_month_R7",
    filters: ["paymentMonthFrom", "paymentMonthTo", "cardIds", "categoryIds", "merchant", "types", "currency", "origin"],
    groups: ["paymentMonth", "card", "category", "merchant", "concept", "currency"],
    types: CHARGE_CONCEPTS,
    value: "Lo que cada cargo suma al pago de su mes: cuotas por su valor, no la compra completa; las devoluciones restan (R5, D28).",
    defaultSort: { by: "key", dir: "asc" },
    notes: ({ projection }) => projection().hasLaterCommitments ? ["Hay compromisos posteriores a los 12 meses proyectados."] : [],
    build: ({ account, today, projection }) => projection().statements.flatMap((statement) => statement.charges.flatMap((charge) => {
      if (charge.concept === "payments") return [];
      const currency = chargeCurrency(charge);
      const amount = chargeAmountIn(charge, currency)!;
      const subscription = account.data.subscriptions.find((item) => item.id === charge.subscriptionId);
      const merchant = charge.transactionId ? account.merchants[charge.transactionId] ?? null : subscription?.name ?? null;
      const due = paymentMonth(statement.dueDate);
      return [{
        ...blank(), date: charge.date ?? null, paymentMonth: due, cardId: statement.cardId, categoryId: charge.categoryId, merchant,
        concept: charge.concept, currency, origin: charge.origin, value: charge.concept === "refunds" ? amount.negated() : amount,
        sortKey: `${due}:${statement.cardId}:${charge.id}`,
        row: {
          paymentMonth: monthField(due), card: cardLabel(account, statement.cardId),
          statement: { cutoff: dateField(statement.cutoffDate, today), due: dateField(statement.dueDate, today) },
          concept: { value: charge.concept, label: conceptLabels[charge.concept] }, category: categoryLabel(account, charge.categoryId), merchant,
          amount: money(amount, currency), origin: charge.origin, estimated: !!charge.estimated || charge.origin === "projected",
          ...(charge.transactionId ? { transactionId: charge.transactionId } : {}), ...(charge.subscriptionId ? { subscriptionId: charge.subscriptionId } : {}),
        },
      } satisfies Item];
    })),
  },
  statements: {
    criterion: "payment_month_R7",
    filters: ["from", "to", "paymentMonthFrom", "paymentMonthTo", "cardIds", "currency", "origin", "status"],
    groups: ["paymentMonth", "card", "currency"],
    statuses: ["overdue", "pending", "open", "estimated", "paid"],
    value: "Pago mínimo de cada extracto en su moneda (R8).",
    defaultSort: { by: "key", dir: "asc" },
    build: ({ account, today, projection }) => projection().statements.flatMap((statement) => {
      const saved = statementOf(account, statement.id);
      const status = monthStatus([statement], today)!;
      const due = paymentMonth(statement.dueDate);
      return (["COP", "USD"] as const).flatMap((currency) => {
        const minimum = currency === "COP" ? statementKnownTotal(statement) : statementUsdTotal(statement);
        const pending = pendingPrincipalAfter(account.data.targets, statement.cardId, statement.cutoffDate, currency);
        const used = statement.charges.some((charge) => chargeCurrency(charge) === currency);
        if (currency === "USD" && !used && pending.isZero()) return [];
        const bank = statement.id ? account.bank[statement.id]?.[currency] : undefined;
        const paidAt = currencyPaidAt(statement, currency);
        const reconciledAt = saved?.reconciledByCurrency?.[currency] ?? null;
        return [{
          ...blank(), date: statement.cutoffDate, paymentMonth: due, cardId: statement.cardId, currency, value: minimum,
          origin: statement.origin === "real" ? "real" : "projected", status, sortKey: `${due}:${statement.cardId}:${statement.cutoffDate}:${currency}`,
          row: {
            card: cardLabel(account, statement.cardId), currency, paymentMonth: monthField(due),
            cutoff: dateField(statement.cutoffDate, today), due: dateField(statement.dueDate, today),
            status: { value: status, label: statusLabels[status] }, origin: statement.origin,
            minimum: money(minimum, currency), totalDebt: money(minimum.plus(pending), currency),
            estimated: statement.origin === "virtual" || statement.charges.some((charge) => charge.estimated || charge.origin === "projected"),
            ...(bank?.realMinimum ? { bankMinimum: money(bank.realMinimum, currency) } : {}),
            ...(bank?.realTotal ? { bankTotal: money(bank.realTotal, currency) } : {}),
            markedPaid: paidAt !== null, reconciled: reconciledAt !== null,
          },
        } satisfies Item];
      });
    }),
  },
  months: {
    criterion: "payment_month_R7",
    filters: ["paymentMonthFrom", "paymentMonthTo", "status"],
    groups: [],
    statuses: ["overdue", "pending", "open", "estimated", "paid"],
    value: null,
    defaultSort: { by: "key", dir: "asc" },
    notes: ({ projection }) => projection().hasLaterCommitments ? ["Hay compromisos posteriores a los 12 meses proyectados."] : [],
    build: ({ account, today, projection }) => buildMonths(projection().statements, today).map((summary) => ({
      ...blank(), paymentMonth: summary.month, currency: "COP" as const, value: summary.total, status: summary.status, sortKey: summary.month,
      row: {
        paymentMonth: monthField(summary.month), kind: summary.kind,
        status: summary.status ? { value: summary.status, label: statusLabels[summary.status] } : { value: null, label: "Sin extractos" },
        total: byCurrency({ COP: summary.total, USD: summary.totalUsd }),
        billed: money(summary.billed, "COP"), openRecorded: money(summary.openRecorded, "COP"), projected: money(summary.projected, "COP"),
        pendingConfirmation: byCurrency({ COP: summary.pendingConfirmation, USD: summary.pendingConfirmationUsd }),
        ...(summary.debt ? { totalDebt: byCurrency(summary.debt) } : {}),
        ...(summary.totalUsd.isZero() ? {} : { usdCopReference: summary.complete ? money(summary.usdEquivalentCop, "COP") : null }),
        estimated: summary.hasProjection || summary.hasOpenStatements || summary.statements.some((statement) => statement.charges?.some((charge) => charge.estimated)),
        byCard: summary.cards.map((card) => ({ card: cardLabel(account, card.cardId), total: byCurrency({ COP: card.total, USD: card.totalUsd }) })),
      },
    })),
  },
  plans: {
    criterion: "snapshot_today",
    filters: ["from", "to", "cardIds", "categoryIds", "merchant", "types", "currency", "status"],
    groups: ["purchaseMonth", "card", "category", "merchant", "type", "currency"],
    types: ["purchase", "cash_advance"], statuses: ["in_progress", "finished"],
    value: "Capital pendiente de cada compra a cuotas, en su moneda.",
    defaultSort: { by: "date", dir: "desc" },
    build: ({ account, today }) => account.data.targets.filter((target) => target.installmentsCount > 1 && (target.type === "purchase" || target.type === "cash_advance")).map((target) => {
      const card = account.data.cards.find((item) => item.id === target.cardId)!;
      const tracked = target.rows.filter((row) => !row.beforeTracking);
      const progress = installmentProgress(target.rows, today);
      const finished = target.rows.every((row) => isInstallmentCompleted(row, today));
      const current = target.rows.find((row) => row.number === progress.current)!;
      const last = tracked.at(-1);
      const lastDue = last ? account.data.statements.find((item) => item.cardId === target.cardId && item.cutoffDate === last.cutoffDate)?.dueDate ?? dueDateFor(card.paymentDay, last.cutoffDate!) : null;
      const cost = deferralCostSummary({
        amount: target.terms.amount, currency: target.currency, fxRate: target.terms.fxRate, purchaseDate: target.date, rateEa: target.rateEa, interestFree: target.interestFree,
        interestMode: card.interestMode, cutoffDay: card.cutoffDay, installmentsCount: target.rows.length, rows: target.rows,
        prepayments: account.prepayments.filter((item) => item.transactionId === target.id).flatMap((item) => {
          const payment = account.data.movements.find((movement) => movement.id === item.paymentId);
          const statement = statementOf(account, payment?.statementId);
          return payment && statement ? [{ cutoffDate: statement.cutoffDate, date: payment.date, amount: item.amount }] : [];
        }),
      }, today);
      const status = finished ? "finished" : "in_progress";
      return {
        ...blank(), date: target.date, purchaseMonth: monthKey(target.date), cardId: target.cardId, categoryId: target.categoryId,
        merchant: account.merchants[target.id] ?? null, type: target.type, currency: target.currency, value: progress.pendingPrincipal, status,
        sortKey: `${target.date}:${target.id}`,
        row: {
          transactionId: target.id, card: cardLabel(account, target.cardId), merchant: account.merchants[target.id] ?? null, category: categoryLabel(account, target.categoryId),
          type: { value: target.type, label: typeLabels[target.type] }, date: dateField(target.date, today), amount: money(target.terms.amount, target.currency),
          status: { value: status, label: statusLabels[status] },
          installment: { current: progress.current, count: progress.count, display: `Cuota ${progress.current} de ${progress.count}`, value: money(current.total, target.currency) },
          pendingPrincipal: money(progress.pendingPrincipal, target.currency),
          ...(last && lastDue ? { lastInstallment: { cutoff: dateField(last.cutoffDate!, today), due: dateField(lastDue, today), paymentMonth: monthField(paymentMonth(lastDue)) } } : {}),
          interestFree: target.interestFree, ...(target.rateEa && !target.interestFree ? { rate: rateField(target.rateEa) } : {}),
          estimatedInterest: { accrued: money(cost.accrued, target.currency), pending: money(cost.pending, target.currency), total: money(cost.total, target.currency) },
        },
      } satisfies Item;
    }),
  },
  cards: {
    criterion: "snapshot_today",
    filters: ["cardIds", "status"],
    groups: [],
    statuses: ["active", "archived"],
    value: null,
    defaultSort: { by: "key", dir: "asc" },
    build: ({ account, today }) => account.data.cards.map((card) => {
      const credit = cardCredit({
        creditLimit: card.creditLimit, asOf: today, fxRate: account.data.fxRate,
        movements: account.data.movements.filter((movement) => movement.cardId === card.id),
        rows: account.data.targets.filter((target) => target.cardId === card.id).flatMap((target) => target.rows.map((row) => ({ ...row, currency: target.currency }))),
      });
      const label = cardLabel(account, card.id);
      const status = card.archived ? "archived" : "active";
      return {
        ...blank(), cardId: card.id, currency: "COP" as const, value: credit.available, status, sortKey: `${label.name}:${card.id}`,
        row: {
          card: label, bank: account.cards.find((item) => item.id === card.id)?.bank ?? null, status: { value: status, label: statusLabels[status] },
          creditLimit: money(card.creditLimit, "COP"), available: money(credit.available, "COP"), utilization: formatPercent(credit.utilization),
          creditUsed: byCurrency({ COP: credit.copUsed, USD: credit.usdNet }), creditEstimated: credit.fxEstimated,
          cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, purchaseRate: rateField(card.purchaseRateEa), advanceRate: rateField(card.advanceRateEa),
          advanceFee: money(card.advanceFee, "COP"), handlingFee: money(card.handlingFee, "COP"),
          interestMode: card.interestMode, amortizationMethod: card.amortizationMethod, allocationRule: card.allocationRule,
          usdDefaultInstallments: card.usdDefaultInstallments,
        },
      } satisfies Item;
    }),
  },
  subscriptions: {
    criterion: "snapshot_today",
    filters: ["cardIds", "categoryIds", "merchant", "currency", "status"],
    groups: ["card", "category", "currency"],
    statuses: ["active", "paused", "cancelled"],
    value: "Costo mensual equivalente de cada suscripción en su moneda (F4).",
    defaultSort: { by: "key", dir: "asc" },
    build: ({ account, today }) => account.data.subscriptions.map((subscription) => {
      const card = account.data.cards.find((item) => item.id === subscription.cardId)!;
      const monthly = roundMoney(monthlyEquivalent(subscription.amount, subscription.frequency), subscription.currency);
      const next = card.archived ? null : nextChargeDate({ ...subscription, trialEndsAt: subscription.trialEndsAt ?? null }, today);
      const count = subscription.installmentsCount ?? 1;
      const installment = count > 1 ? buildInstallmentPlan({
        principal: subscription.amount, count, annualRateEa: card.purchaseRateEa, method: card.amortizationMethod, interestFree: false, currency: subscription.currency,
        fxRate: subscription.currency === "USD" ? account.data.fxRate ?? new Decimal(1) : undefined, cutoffDay: card.cutoffDay, purchaseDate: next ?? today, interestMode: card.interestMode,
      }).firstInstallment.total : null;
      return {
        ...blank(), cardId: subscription.cardId, categoryId: subscription.categoryId, merchant: subscription.name ?? null, currency: subscription.currency,
        value: subscription.status === "active" ? monthly : ZERO, status: subscription.status, sortKey: `${subscription.name ?? ""}:${subscription.id}`,
        row: {
          subscriptionId: subscription.id, name: subscription.name ?? null, card: cardLabel(account, subscription.cardId), category: categoryLabel(account, subscription.categoryId),
          status: { value: subscription.status, label: statusLabels[subscription.status] }, amount: money(subscription.amount, subscription.currency),
          frequency: subscription.frequency, billingDay: subscription.billingDay, start: dateField(subscription.startDate, today),
          ...(subscription.trialEndsAt ? { trialEnds: dateField(subscription.trialEndsAt, today) } : {}),
          ...(next ? { nextCharge: dateField(next, today) } : {}),
          monthlyCost: money(monthly, subscription.currency), yearlyCost: money(yearlyEquivalent(subscription.amount, subscription.frequency), subscription.currency),
          installments: count, ...(installment ? { installmentPerCharge: money(installment, subscription.currency) } : {}),
        },
      } satisfies Item;
    }),
  },
  payments: {
    criterion: "payment_date",
    filters: ["from", "to", "cardIds", "currency"],
    groups: ["purchaseMonth", "card", "currency"],
    value: "Valor de cada pago en su moneda.",
    defaultSort: { by: "date", dir: "desc" },
    build: ({ account, today }) => account.data.movements.filter((movement) => movement.type === "payment").map((payment) => {
      const covered = statementOf(account, payment.paidStatementId);
      return {
        ...blank(), date: payment.date, purchaseMonth: monthKey(payment.date), cardId: payment.cardId, currency: payment.currency, value: payment.amount, origin: "real",
        sortKey: `${payment.date}:${payment.id}`,
        row: {
          id: payment.id, date: dateField(payment.date, today), card: cardLabel(account, payment.cardId), amount: money(payment.amount, payment.currency),
          ...(payment.currency === "USD" ? { copPaid: money(payment.amountCop, "COP") } : {}),
          kind: account.paymentKinds[payment.id] ?? null,
          ...(covered ? { covers: { cutoff: dateField(covered.cutoffDate, today), due: dateField(covered.dueDate, today), paymentMonth: monthField(paymentMonth(covered.dueDate)) } } : {}),
          prepayments: account.prepayments.filter((item) => item.paymentId === payment.id).map((item) => ({
            transactionId: item.transactionId, merchant: account.merchants[item.transactionId] ?? null, amount: money(item.amount, payment.currency),
            effect: item.effect, assumedOrder: item.assumed,
          })),
        },
      } satisfies Item;
    }),
  },
  habitual: {
    criterion: "cut_statements_D75",
    filters: ["cardIds", "status"],
    groups: [],
    statuses: ["ok", "insufficient"],
    value: null,
    defaultSort: { by: "key", dir: "asc" },
    notes: () => [
      "Gasto habitual (D75): mediana por extracto de las compras y avances de una cuota y sus comisiones, en los últimos 6 extractos cortados. Es estimado y va aparte de lo comprometido.",
      "Con menos de 3 extractos cortados no hay datos suficientes.",
    ],
    build: ({ account, today }) => {
      const cutoffs = new Map(account.data.statements.map((statement) => [statement.id, statement.cutoffDate]));
      const spending = habitualSpendingByCard({
        cardIds: account.data.cards.filter((card) => !card.archived).map((card) => card.id), statements: account.data.statements, today,
        charges: account.data.movements.map((movement) => ({ ...movement, statementCutoff: cutoffs.get(movement.statementId)! })),
      });
      return spending.map((item) => ({
        ...blank(), cardId: item.cardId, currency: "COP" as const, value: ZERO, status: item.status, sortKey: `${cardLabel(account, item.cardId).name}:${item.cardId}`,
        row: {
          card: cardLabel(account, item.cardId), statements: item.statements.length,
          status: { value: item.status, label: item.status === "ok" ? "Con datos" : "Sin datos suficientes" },
          ...(item.status === "ok" ? {
            perStatement: Object.fromEntries((["COP", "USD"] as const).filter((currency) => currency === "COP" || !item.byCurrency.USD.max.isZero()).map((currency) => [currency, {
              median: money(item.byCurrency[currency].median, currency), min: money(item.byCurrency[currency].min, currency), max: money(item.byCurrency[currency].max, currency),
            }])),
            estimated: true,
          } : {}),
        },
      } satisfies Item));
    },
  },
};

function fail(code: "invalid_filter" | "unknown_id" | "range_out_of_data", message: string): never {
  throw new ToolError(code, message);
}

const FILTER_NAMES: Record<FilterKey, string> = {
  from: "from", to: "to", paymentMonthFrom: "paymentMonthFrom", paymentMonthTo: "paymentMonthTo", cardIds: "cardIds", categoryIds: "categoryIds",
  merchant: "merchant", types: "types", currency: "currency", origin: "origin", status: "status",
};

/** Checks the filters against the dataset and the data: unknown ids, unsupported filters and ranges without data. */
function resolveFilters(name: typeof CONSULT_DATASETS[number], dataset: Dataset, input: ConsultInput, ctx: Context, dataStart: IsoDate | null) {
  // An empty list filters nothing: the model sometimes sends `status: []`.
  const filters = Object.fromEntries(Object.entries(input.filters ?? {}).filter(([, value]) => !(Array.isArray(value) && value.length === 0))) as Filters;
  for (const key of Object.keys(filters) as FilterKey[]) {
    if (!dataset.filters.includes(key)) fail("invalid_filter", `El filtro ${FILTER_NAMES[key]} no aplica a ${name}. Filtros admitidos: ${dataset.filters.join(", ") || "ninguno"}.`);
  }
  for (const key of input.groupBy ?? []) {
    if (!dataset.groups.includes(key)) fail("invalid_filter", `${name} no se agrupa por ${key}. Agrupaciones admitidas: ${dataset.groups.join(", ") || "ninguna"}.`);
  }
  if (!dataset.value && input.metrics) fail("invalid_filter", `${name} solo lista filas; no admite métricas.`);
  for (const key of ["from", "to"] as const) if (filters[key] && !isValidIsoDate(filters[key])) fail("invalid_filter", `La fecha ${filters[key]} no existe.`);
  if (filters.from && filters.to && filters.from > filters.to) fail("invalid_filter", "La fecha inicial es posterior a la final.");
  if (filters.paymentMonthFrom && filters.paymentMonthTo && filters.paymentMonthFrom > filters.paymentMonthTo) fail("invalid_filter", "El mes inicial es posterior al final.");
  const { account } = ctx;
  for (const id of filters.cardIds ?? []) if (!account.data.cards.some((card) => card.id === id)) fail("unknown_id", `No existe la tarjeta ${id}. Consulta cards para ver las tarjetas.`);
  for (const id of filters.categoryIds ?? []) {
    if (id !== "none" && !account.categories.some((category) => category.id === id)) fail("unknown_id", `No existe la categoría ${id}.`);
  }
  for (const type of filters.types ?? []) if (!dataset.types!.includes(type)) fail("invalid_filter", `El tipo ${type} no existe en ${name}. Tipos: ${dataset.types!.join(", ")}.`);
  for (const status of filters.status ?? []) if (!dataset.statuses!.includes(status)) fail("invalid_filter", `El estado ${status} no existe en ${name}. Estados: ${dataset.statuses!.join(", ")}.`);
  if (dataStart === null && (filters.from || filters.to || filters.paymentMonthFrom || filters.paymentMonthTo)) fail("range_out_of_data", "Todavía no hay movimientos registrados.");
  if (filters.to && dataStart && filters.to < dataStart) fail("range_out_of_data", `No hay datos antes del ${dataStart}, el primer movimiento registrado.`);
  if (filters.from && filters.from > ctx.today && (name === "movements" || name === "payments")) fail("range_out_of_data", `No hay movimientos después de hoy (${ctx.today}). Para el futuro usa charges o Simular.`);
  const lastMonth = monthKey(addMonths(`${monthKey(ctx.today)}-01`, 12));
  if (filters.paymentMonthFrom && filters.paymentMonthFrom > lastMonth) fail("range_out_of_data", `La proyección llega hasta ${lastMonth}. Para meses posteriores usa Simular.`);
  if (filters.paymentMonthTo && dataStart && filters.paymentMonthTo < monthKey(dataStart)) fail("range_out_of_data", `No hay datos antes del ${dataStart}, el primer movimiento registrado.`);
  const defaultTypes = !filters.types && dataset.defaultTypes ? dataset.defaultTypes : null;
  return { filters: { ...filters, types: filters.types ?? defaultTypes ?? undefined }, defaultTypes };
}

function matches(item: Item, filters: Filters, conceptTypes: boolean): boolean {
  if (filters.from && (!item.date || item.date < filters.from)) return false;
  if (filters.to && (!item.date || item.date > filters.to)) return false;
  if (filters.paymentMonthFrom && item.paymentMonth! < filters.paymentMonthFrom) return false;
  if (filters.paymentMonthTo && item.paymentMonth! > filters.paymentMonthTo) return false;
  if (filters.cardIds && !filters.cardIds.includes(item.cardId!)) return false;
  if (filters.categoryIds && !filters.categoryIds.includes(item.categoryId ?? "none")) return false;
  if (filters.merchant && !normalizeMerchant(item.merchant ?? "").includes(normalizeMerchant(filters.merchant))) return false;
  if (filters.types && !filters.types.includes((conceptTypes ? item.concept : item.type)!)) return false;
  if (filters.currency && item.currency !== filters.currency) return false;
  if (filters.origin && item.origin !== filters.origin) return false;
  if (filters.status && !filters.status.includes(item.status!)) return false;
  return true;
}

type Stats = Partial<Record<Metric, Money | number>>;

function stats(values: Decimal[], currency: Currency, metrics: Metric[]): Stats {
  const result: Stats = {};
  for (const metric of metrics) {
    if (metric === "count") result.count = values.length;
    else if (metric === "sum") result.sum = money(sum(values), currency);
    else if (metric === "avg") result.avg = money(roundMoney(sum(values).div(values.length), currency), currency);
    else result[metric] = money(medianRange(values, currency)[metric === "median" ? "median" : metric], currency);
  }
  return result;
}

function perCurrency(items: Item[], metrics: Metric[]): ByCurrency<Stats> {
  const result: ByCurrency<Stats> = {};
  for (const currency of ["COP", "USD"] as const) {
    const values = items.filter((item) => item.currency === currency).map((item) => item.value);
    if (values.length) result[currency] = stats(values, currency, metrics);
  }
  return result;
}

function groupKey(item: Item, key: GroupKey, ctx: Context): { id: string; value: unknown } {
  switch (key) {
    case "purchaseMonth": return { id: item.purchaseMonth!, value: monthField(item.purchaseMonth!) };
    case "paymentMonth": return { id: item.paymentMonth!, value: monthField(item.paymentMonth!) };
    case "card": return { id: item.cardId!, value: cardLabel(ctx.account, item.cardId!) };
    case "category": return { id: item.categoryId ?? "none", value: categoryLabel(ctx.account, item.categoryId ?? null) };
    case "merchant": return { id: normalizeMerchant(item.merchant ?? ""), value: item.merchant ?? "Sin comercio" };
    case "type": return { id: item.type!, value: { value: item.type, label: typeLabels[item.type!] } };
    case "concept": return { id: item.concept!, value: { value: item.concept, label: conceptLabels[item.concept!] } };
    case "currency": return { id: item.currency, value: item.currency };
  }
}

/** The value used to sort groups: pesos first, dollars when a group has no pesos. */
function groupValue(stats: ByCurrency<Stats>): Decimal {
  const first = stats.COP ?? stats.USD!;
  const metric = first.sum ?? first.avg ?? first.median ?? first.max ?? first.min;
  return metric === undefined ? new Decimal(first.count as number) : new Decimal((metric as Money).amount);
}

function direction(dir: "asc" | "desc") {
  return dir === "asc" ? 1 : -1;
}

/**
 * Consultar (R12, D67): flexible reads of the account with filters, groups and aggregates. Pesos and dollars never add up
 * (D33), every result states its criterion (D5 or R7) and money goes as decimal text with its display.
 */
export async function consult(session: ToolSession, rawInput: unknown) {
  const parsed = consultInput.safeParse(rawInput);
  if (!parsed.success) fail("invalid_filter", `Entrada inválida: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "entrada"} (${issue.message})`).join("; ")}.`);
  const input = parsed.data;
  const account = await session.account();
  let projected: ReturnType<typeof projectStatements> | undefined;
  const ctx: Context = { account, today: session.today, projection: () => (projected ??= projectStatements(projectionInputOf(account.data))) };
  const dataset = datasets[input.dataset];
  const dataStart = account.data.movements.reduce<IsoDate | null>((first, movement) => (first === null || compareIsoDates(movement.date, first) < 0 ? movement.date : first), null);
  const { filters, defaultTypes } = resolveFilters(input.dataset, dataset, input, ctx, dataStart);
  const items = dataset.build(ctx).filter((item) => matches(item, filters, input.dataset === "charges"));
  const metrics = input.metrics ?? ["sum", "count"];
  // Groups have no date of their own: by default they go by key; rows by the dataset's natural order.
  const sort = input.sort ?? (input.groupBy?.length ? { by: "key" as const, dir: "asc" as const } : dataset.defaultSort);
  const limit = input.limit ?? DEFAULT_ROW_LIMIT;
  const notes = [...dataset.notes?.(ctx) ?? []];
  if (defaultTypes) notes.push(`Sin filtro de tipo se cuentan ${defaultTypes.map((type) => typeLabels[type]!.toLocaleLowerCase("es-CO")).join(", ")} (D5).`);
  if (items.some((item) => item.currency === "USD")) notes.push("Los dólares van aparte de los pesos; nunca se suman (D33).");
  if (!account.data.fxRate && items.some((item) => item.currency === "USD")) notes.push("No hay TRM: falta el equivalente en pesos de los dólares.");

  const result: Record<string, unknown> = {
    resultId: session.nextResultId(), dataset: input.dataset, criterion: dataset.criterion, asOf: session.today,
    dataStart: dataStart ? dateField(dataStart, session.today) : null,
    filtersResolved: {
      ...filters,
      ...(filters.cardIds ? { cardIds: filters.cardIds.map((id) => cardLabel(account, id)) } : {}),
      ...(filters.categoryIds ? { categoryIds: filters.categoryIds.map((id) => categoryLabel(account, id === "none" ? null : id)) } : {}),
    },
    ...(dataset.value ? { value: dataset.value } : {}),
  };
  if (input.groupBy?.length) {
    const groups = new Map<string, { key: Record<string, unknown>; items: Item[] }>();
    for (const item of items) {
      const keys = input.groupBy.map((key) => [key, groupKey(item, key, ctx)] as const);
      const id = keys.map(([, key]) => key.id).join("|");
      const group = groups.get(id) ?? { key: Object.fromEntries(keys.map(([name, key]) => [name, key.value])), items: [] };
      group.items.push(item);
      groups.set(id, group);
    }
    if (groups.size > MAX_GROUPS) throw new ToolError("too_many_groups", `Salen ${groups.size} grupos y el máximo es ${MAX_GROUPS}. Filtra más o agrupa por algo más general.`);
    const list = [...groups].map(([id, group]) => ({ id, key: group.key, byCurrency: perCurrency(group.items, metrics) }));
    list.sort((a, b) => direction(sort.dir) * (sort.by === "value" ? groupValue(a.byCurrency).comparedTo(groupValue(b.byCurrency)) : a.id.localeCompare(b.id)));
    result.groups = list.map(({ key, byCurrency: values }) => ({ key, ...values }));
  } else {
    const ordered = [...items].sort((a, b) => direction(sort.dir) * (sort.by === "value" ? a.value.comparedTo(b.value)
      : sort.by === "date" ? (a.date ?? "").localeCompare(b.date ?? "") || a.sortKey.localeCompare(b.sortKey) : a.sortKey.localeCompare(b.sortKey)));
    if (dataset.value) result.totals = perCurrency(items, metrics);
    result.rows = ordered.slice(0, limit).map((item) => item.row);
  }
  result.totalRows = items.length;
  result.truncated = !input.groupBy?.length && items.length > limit;
  result.notes = notes;
  session.results.set(result.resultId as string, result);
  return result;
}

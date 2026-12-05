import Decimal from "decimal.js";
import { addDays, addMonths, compareIsoDates, monthKey, parseIsoDate, type IsoDate } from "./dates";
import { habitualRecorded, habitualSpendingByCard, habitualTopUp, type CardHabitualSpending, type HabitualCharge } from "./habitual-spending";
import { changeInstallments } from "./installment-changes";
import { MAX_NEW_INSTALLMENTS, type AmortizationMethod, type InstallmentRow } from "./installments";
import type { BalanceInterestInstallment, InterestMode } from "./interest";
import { roundMoney, toCop, type Currency } from "./money";
import {
  chargeAmountIn, chargeCurrency, currencyPaidAt, paymentMonth, projectStatements, statementKnownTotal, statementUsdTotal, subscriptionChargePlans,
  type MonthCharge, type PrepaymentBasis, type ProjectedCharge, type ProjectedInterestBasis, type ProjectedStatement, type ProjectionInput, type SavedStatement, type SubscriptionChargePlan,
} from "./months";
import {
  applyPrepayment, buildPaymentPlan, pendingAt, pendingMinimum, prepaymentInterestWeight,
  type AllocationRule, type PaymentKind, type PaymentTarget, type PrepaymentEffect,
} from "./payments";
import { monthlyRateFromEA } from "./rates";
import { dueDateFor, periodStartFor, shiftStatement, statementCutoffFor } from "./statements";
import type { Frequency, SubscriptionStatus } from "./subscriptions";
import { statementItemsFromMovements } from "./totals";
import { buildTransactionPlan } from "./transaction-plan";

type MovementType = ProjectionInput["movements"][number]["type"];
type MovementSource = NonNullable<ProjectionInput["movements"][number]["source"]>;

/** A card with every condition the simulation needs (R2, R3, R8, R9, D41). */
export type ScenarioCard = {
  id: string; archived: boolean; cutoffDay: number; paymentDay: number; creditLimit: Decimal;
  purchaseRateEa: Decimal; advanceRateEa: Decimal; advanceFee: Decimal; handlingFee: Decimal;
  amortizationMethod: AmortizationMethod; interestMode: InterestMode; allocationRule: AllocationRule;
  /** D34: installments of a purchase in dollars by default. */
  usdDefaultInstallments: number;
};

/** A saved statement, with the bank's minimum per currency when registered (R9: payments apply to the bank's figure). */
export type ScenarioStatement = SavedStatement & { bankMinimum?: Partial<Record<Currency, Decimal>> };

/** Every registered movement of the account, at its gross amount, as `card_balances` reads it (D2). */
export type ScenarioMovement = {
  id: string; cardId: string; statementId: string; type: MovementType; date: IsoDate;
  amount: Decimal; currency: Currency; amountCop: Decimal; fxRate: Decimal | null;
  installmentsCount: number; source: MovementSource; categoryId: string | null; subscriptionId: string | null;
  /** Payments only: the statement they cover (D37). */
  paidStatementId?: string | null;
};

/**
 * A purchase, advance, fee or adjustment that can receive prepayments, with its current plan (R9). Prepayments carry
 * their date: the payment date, or the cutoff of the statement a correction applies to.
 */
export type ScenarioTarget = PaymentTarget & { cardId: string; categoryId: string | null; rateEa: Decimal | null };

export type ScenarioSubscription = {
  id: string; name?: string; cardId: string; categoryId: string | null; amount: Decimal; currency: Currency;
  frequency: Frequency; billingDay: number; startDate: IsoDate; status: SubscriptionStatus; trialEndsAt?: IsoDate | null;
  installmentsCount?: number;
};

/** The account as it is today: what the screens read, plus the plans and conditions the facts need. */
export type ScenarioInput = {
  today: IsoDate;
  /** Latest TRM (D4), or null when unavailable. */
  fxRate: Decimal | null;
  cards: ScenarioCard[];
  statements: ScenarioStatement[];
  movements: ScenarioMovement[];
  targets: ScenarioTarget[];
  prepaymentBases?: PrepaymentBasis[];
  subscriptions: ScenarioSubscription[];
};

const ZERO = new Decimal(0);
const sum = (values: Decimal[]) => values.reduce((total, value) => total.plus(value), ZERO);

/**
 * Principal still to be billed after `cutoffDate`, in one currency, of the card's purchases and advances in installments
 * billed up to that cutoff: rows after it plus prepayments made after it (R8, as `statement_currency_totals` computes it).
 */
export function pendingPrincipalAfter(targets: ScenarioTarget[], cardId: string, cutoffDate: IsoDate, currency: Currency): Decimal {
  return sum(targets.filter((target) => target.cardId === cardId && target.currency === currency && target.installmentsCount > 1
    && compareIsoDates(target.statementCutoff, cutoffDate) <= 0).flatMap((target) => [
    ...target.rows.filter((row) => !row.beforeTracking && compareIsoDates(row.cutoffDate!, cutoffDate) > 0).map((row) => row.principal),
    ...target.prepayments.filter((item) => item.date !== undefined && compareIsoDates(item.date, cutoffDate) > 0).map((item) => item.amount),
  ]));
}

/**
 * The projection input the screens build from the same data (lib/queries): single charges net of their prepayments,
 * installments from the plans with their on-balance basis, and the debt of each saved statement.
 */
export function projectionInputOf(input: ScenarioInput): ProjectionInput {
  const statementIds = new Map(input.statements.map((statement) => [`${statement.cardId}:${statement.cutoffDate}`, statement.id]));
  const singleTargets = new Map(input.targets.filter((target) => !target.rows.length).map((target) => [target.id, target]));
  return {
    cards: input.cards.map((card) => ({
      id: card.id, cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, archived: card.archived, handlingFee: card.handlingFee,
      interestMode: card.interestMode, purchaseRateEa: card.purchaseRateEa, amortizationMethod: card.amortizationMethod,
    })),
    statements: input.statements.map((statement) => ({
      ...statement,
      pendingPrincipal: {
        COP: pendingPrincipalAfter(input.targets, statement.cardId, statement.cutoffDate, "COP"),
        USD: pendingPrincipalAfter(input.targets, statement.cardId, statement.cutoffDate, "USD"),
      },
    })),
    movements: input.movements.map((movement) => {
      const target = movement.installmentsCount === 1 ? singleTargets.get(movement.id) : undefined;
      const prepaid = target ? sum(target.prepayments.map((item) => item.amount)) : ZERO;
      const prepaidCop = target ? sum(target.prepayments.map((item) => item.amountCop)) : ZERO;
      return {
        id: movement.id, statementId: movement.statementId, type: movement.type, amountCop: movement.amountCop.minus(prepaidCop),
        amount: movement.amount.minus(prepaid), currency: movement.currency, fxRate: movement.fxRate, installmentsCount: movement.installmentsCount,
        source: movement.source, categoryId: movement.categoryId, subscriptionId: movement.subscriptionId, date: movement.date,
      };
    }),
    installments: input.targets.flatMap((target) => target.rows.filter((row) => !row.beforeTracking).map((row) => {
      const statementId = statementIds.get(`${target.cardId}:${row.cutoffDate}`);
      if (!statementId) throw new Error("Falta el extracto de una cuota.");
      return {
        id: `${target.id}:${row.number}`, statementId, categoryId: target.categoryId, totalCop: row.totalCop, total: row.total, currency: target.currency, transactionId: target.id,
        interestBasis: {
          principal: row.principal, balanceAfter: row.balanceAfter, purchaseDate: target.date, rateEa: target.rateEa,
          interestFree: target.interestFree, currency: target.currency, fxRate: target.terms.fxRate,
        },
      };
    })),
    prepaymentBases: input.prepaymentBases ?? [],
    subscriptions: input.subscriptions.map((subscription) => ({
      id: subscription.id, cardId: subscription.cardId, categoryId: subscription.categoryId, amount: subscription.amount, currency: subscription.currency,
      frequency: subscription.frequency, billingDay: subscription.billingDay, startDate: subscription.startDate, status: subscription.status,
      trialEndsAt: subscription.trialEndsAt ?? null, installmentsCount: subscription.installmentsCount ?? 1,
    })),
    fxRate: input.fxRate,
    today: input.today,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Credit (D73): a copy of `card_balances` (D2, D52) that the simulation can evaluate at any date.

export type CreditMovement = { type: string; currency: Currency; amount: Decimal; amountCop: Decimal | null };
export type CreditRow = Pick<InstallmentRow, "principal" | "interest" | "cutoffDate" | "beforeTracking"> & { currency: Currency; principalCop: Decimal; interestCop: Decimal };

/**
 * D2 with D52, as the view computes it: every charge counts at its full value and payments and refunds subtract; the
 * interest of installments billed up to `asOf` adds; principal paid before tracking subtracts (D31). Pesos stay in pesos
 * and the net dollar debt is valued at the TRM; without TRM, at the reference of each movement, marked as estimated.
 */
export function cardCredit(input: { creditLimit: Decimal; movements: CreditMovement[]; rows: CreditRow[]; asOf: IsoDate; fxRate: Decimal | null }) {
  const net: Record<Currency, Decimal> = { COP: ZERO, USD: ZERO };
  let usdReference = ZERO;
  let referenceComplete = true;
  for (const movement of input.movements) {
    const sign = movement.type === "payment" || movement.type === "refund" ? -1 : 1;
    net[movement.currency] = net[movement.currency].plus(movement.amount.times(sign));
    if (movement.currency === "USD") {
      if (movement.amountCop === null) referenceComplete = false;
      else usdReference = usdReference.plus(movement.amountCop.times(sign));
    }
  }
  for (const row of input.rows) {
    const sign = row.beforeTracking ? -1 : 1;
    if (!row.beforeTracking && compareIsoDates(row.cutoffDate!, input.asOf) > 0) continue;
    net[row.currency] = net[row.currency].plus((row.beforeTracking ? row.principal : row.interest).times(sign));
    if (row.currency === "USD") usdReference = usdReference.plus((row.beforeTracking ? row.principalCop : row.interestCop).times(sign));
  }
  const usdCop = input.fxRate ? roundMoney(net.USD.times(input.fxRate), "COP") : usdReference;
  const used = net.COP.plus(usdCop);
  return {
    used, available: input.creditLimit.minus(used), utilization: input.creditLimit.isZero() ? ZERO : used.div(input.creditLimit),
    copUsed: net.COP, usdNet: net.USD, fxRate: input.fxRate, fxEstimated: input.fxRate === null,
    /** False when a dollar movement without TRM leaves the reference incomplete (only used without TRM). */
    referenceComplete,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Scenarios (R12, D70–D75).

/** Shortest and longest horizon of a simulation, in payment months after the current one (D70). */
export const MIN_SCENARIO_MONTHS = 12;
export const MAX_SCENARIO_MONTHS = 72;

/** A hypothetical fact. Amounts in the fact's currency (pesos by default); dates from the open period of its card (D71). */
export type ScenarioFact =
  | { type: "purchase"; cardId: string; date: IsoDate; amount: Decimal; currency?: Currency; installments?: number; interestFree?: boolean; categoryId?: string | null }
  | { type: "cash_advance"; cardId: string; date: IsoDate; amount: Decimal; installments?: number; fee?: Decimal }
  | { type: "payment"; cardId: string; date: IsoDate; kind: PaymentKind; currency?: Currency; amount?: Decimal; statementCutoff?: IsoDate; effect?: PrepaymentEffect }
  | { type: "prepayment"; transactionId: string; date: IsoDate; amount: Decimal; effect?: PrepaymentEffect }
  /** `date` is the start; the billing day is its day unless given (R4: a missing day is the last of the month). */
  | { type: "new_subscription"; cardId: string; date: IsoDate; amount: Decimal; currency?: Currency; frequency?: Frequency; billingDay?: number; installments?: number; categoryId?: string | null }
  | { type: "stop_subscription"; subscriptionId: string; date: IsoDate; mode: "pause" | "cancel" }
  | { type: "installment_change"; transactionId: string; date: IsoDate; remaining: number };

/** D72: how the statements without a payment mark are paid on their due date, for the debt and the credit of each month. */
export type PaymentPolicy = "minimum" | "total" | "none";

export type ScenarioOptions = {
  policy?: PaymentPolicy;
  /** D74: another rate per card, for the hypothetical facts and the on-balance estimates of statements not cut yet. */
  rates?: Record<string, { purchaseRateEa?: Decimal; advanceRateEa?: Decimal }>;
  /** Another TRM: only COP equivalents and the valuation of the credit change. */
  fxRate?: Decimal;
  /** D75: adds the habitual spending of each card, as an estimate apart from what is committed. */
  habitual?: boolean;
  /** Payment month ("YYYY-MM") the result must reach, beyond the automatic horizon; still up to 72 months (D70). */
  untilMonth?: string;
};

export type ScenarioAssumption =
  | { kind: "payment_policy"; policy: PaymentPolicy }
  | { kind: "fx_rate"; fxRate: Decimal | null; source: "latest" | "scenario" }
  | { kind: "rate"; cardId: string; purchaseRateEa: Decimal | null; advanceRateEa: Decimal | null }
  | { kind: "default_installments"; factIndex: number; installments: number }
  | { kind: "payment_statement"; factIndex: number; cutoffDate: IsoDate }
  /** D38: Bancolombia does not publish the order within a level; "oldest first" is assumed. */
  | { kind: "allocation_assumed"; factIndex: number; cardId: string; transactionIds: string[] }
  | { kind: "prepayment_on_top"; factIndex: number }
  | { kind: "overdue_untouched"; cardId: string; cutoffDate: IsoDate; dueDate: IsoDate }
  | { kind: "no_late_interest" }
  | { kind: "estimated_interest" }
  | { kind: "habitual_spending"; cards: CardHabitualSpending[] }
  | { kind: "horizon_capped"; lastMonth: string };

/** A rejected fact, with a message in Spanish for the owner. */
export class ScenarioError extends Error {
  constructor(message: string, readonly factIndex: number | null) {
    super(message);
    this.name = "ScenarioError";
  }
}

export type ScenarioFigures = {
  /** Minimum payment of the statement (R5, D33), habitual spending included when asked. */
  minimum: Decimal;
  /** Total debt after the cutoff (R8): minimum plus principal still to be billed. */
  debt: Decimal;
  /** Interest billed in the statement: interest charges, real or estimated, plus the interest inside installments. */
  interest: Decimal;
  /** Part of `minimum` that is habitual spending (D75); zero without it. */
  habitual: Decimal;
};
export type ScenarioCardMonth = {
  cardId: string;
  statements: Array<{ cutoffDate: IsoDate; dueDate: IsoDate; origin: "real" | "virtual" }>;
  byCurrency: Record<Currency, ScenarioFigures>;
  /** COP reference of the dollar minimum; null when some dollar charge lacks TRM (D33). */
  usdEquivalentCop: Decimal | null;
  /** Credit available after the assumed payment, at `availableAsOf` (D2, D52, D73). */
  available: Decimal;
  availableAsOf: IsoDate;
  /** Not cut yet, virtual, or with estimated interest or habitual spending. */
  estimated: boolean;
};
export type ScenarioMonth = { month: string; cards: ScenarioCardMonth[]; totals: Record<Currency, ScenarioFigures>; estimated: boolean };
export type ScenarioPayment = { cardId: string; statementCutoff: IsoDate | null; date: IsoDate; currency: Currency; amount: Decimal; source: "policy" | "fact" };
export type ScenarioRun = { months: ScenarioMonth[]; payments: ScenarioPayment[]; assumptions: ScenarioAssumption[] };
export type ScenarioDifference = {
  month: string; cardId: string;
  minimum: Record<Currency, Decimal>; debt: Record<Currency, Decimal>; interest: Record<Currency, Decimal>; available: Decimal;
};
export type ScenarioResult = {
  horizonMonths: number;
  /** "Hoy": the same engine without facts nor options, with the same policy and habitual spending. */
  baseline: ScenarioRun;
  scenario: ScenarioRun;
  differences: ScenarioDifference[];
  keyDates: {
    firstAffectedMonth: string | null;
    /** Within the horizon; `simulatedInstallmentsAfterHorizon` tells that the view does not reach the end of them. */
    lastSimulatedInstallmentMonth: string | null; simulatedInstallmentsAfterHorizon: boolean;
    debtFreeMonth: string | null;
  };
  /** Interest of the scenario minus "Hoy" over the horizon, per currency (never summed, D33). */
  interestDifference: Record<Currency, Decimal>;
  assumptions: ScenarioAssumption[];
};

type Origin = "real" | "hypothetical" | "projected" | "habitual";
type SimTarget = ScenarioTarget & { origin: Origin; hypotheticalFrom: number | null; copKnown: boolean; subscriptionId?: string };
type SimMovement = Omit<ScenarioMovement, "statementId" | "amountCop" | "paidStatementId"> & {
  statementId: string | null; cutoffDate: IsoDate; amountCop: Decimal | null; paidKey: string | null; origin: Origin;
};
type SimSubscription = ScenarioSubscription & { stopFrom: IsoDate | null };
type QueuedCharge = { subscriptionId: string; plan: SubscriptionChargePlan };
type State = {
  movements: SimMovement[]; targets: SimTarget[]; subscriptions: SimSubscription[]; queue: QueuedCharge[];
  bases: ProjectedInterestBasis[]; paid: Map<string, Record<Currency, Decimal>>; payments: ScenarioPayment[]; assumptions: ScenarioAssumption[];
};
type Context = {
  input: ScenarioInput; options: ScenarioOptions; policy: PaymentPolicy; fxRate: Decimal | null; today: IsoDate; currentMonth: string;
  horizonMonths: number; endDate: IsoDate; maxDate: IsoDate;
  /** Cards with the scenario's rates (D74), used by the hypothetical facts and the projected subscriptions. */
  cards: Map<string, ScenarioCard>;
  saved: Map<string, ScenarioStatement>; cutoffById: Map<string, IsoDate>;
};

const CURRENCIES: Currency[] = ["COP", "USD"];
const keyOf = (cardId: string, cutoffDate: IsoDate) => `${cardId}:${cutoffDate}`;
const zeroByCurrency = (): Record<Currency, Decimal> => ({ COP: ZERO, USD: ZERO });
const zeroFigures = (): ScenarioFigures => ({ minimum: ZERO, debt: ZERO, interest: ZERO, habitual: ZERO });

function monthsBetween(from: string, to: string): number {
  const a = parseIsoDate(`${from}-01`);
  const b = parseIsoDate(`${to}-01`);
  return (b.year - a.year) * 12 + b.month - a.month;
}
function lastDayOf(month: string): IsoDate {
  return addDays(addMonths(`${month}-01`, 1), -1);
}

function guard<T>(factIndex: number, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof ScenarioError) throw error;
    throw new ScenarioError((error as Error).message, factIndex);
  }
}

function projectionCard(card: ScenarioCard) {
  return {
    id: card.id, cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, archived: card.archived, handlingFee: card.handlingFee,
    interestMode: card.interestMode, purchaseRateEa: card.purchaseRateEa, amortizationMethod: card.amortizationMethod,
  };
}

function scenarioCards(input: ScenarioInput, options: ScenarioOptions): Map<string, ScenarioCard> {
  return new Map(input.cards.map((card) => {
    const rate = options.rates?.[card.id];
    return [card.id, { ...card, purchaseRateEa: rate?.purchaseRateEa ?? card.purchaseRateEa, advanceRateEa: rate?.advanceRateEa ?? card.advanceRateEa }];
  }));
}

/** D74: on-balance estimates of statements not cut yet use the scenario's rate; facts already carry it in their plan. */
function basisRate(ctx: Context, target: SimTarget, cutoffDate: IsoDate): Decimal | null {
  const rate = ctx.options.rates?.[target.cardId];
  if (!rate || target.origin !== "real" || compareIsoDates(cutoffDate, ctx.today) < 0) return target.rateEa;
  // Only purchases and advances have installments or receive weighted prepayments.
  return (target.type === "cash_advance" ? rate.advanceRateEa : rate.purchaseRateEa) ?? target.rateEa;
}

/**
 * The scenario's state as a projection: real data where nothing changed, and the rest placed by card and cutoff. With
 * `cardId`, only that card up to the horizon: statements of different cards never share charges.
 */
function toProjection(ctx: Context, state: State, horizonMonths: number, cardId?: string): ProjectionInput {
  const windowEnd = lastDayOf(monthKey(addMonths(`${ctx.currentMonth}-01`, horizonMonths)));
  const keep = (itemCardId: string, cutoffDate: IsoDate) => (cardId === undefined || itemCardId === cardId) && compareIsoDates(cutoffDate, windowEnd) <= 0;
  const singles = new Map(state.targets.filter((target) => !target.rows.length).map((target) => [target.id, target]));
  const movements: ProjectionInput["movements"] = [];
  const projectedCharges: ProjectedCharge[] = [];
  for (const movement of state.movements) {
    if (!keep(movement.cardId, movement.cutoffDate)) continue;
    const target = movement.installmentsCount === 1 ? singles.get(movement.id) : undefined;
    const prepaid = sum(target?.prepayments.map((item) => item.amount) ?? []);
    const prepaidCop = sum(target?.prepayments.map((item) => item.amountCop) ?? []);
    const amount = movement.amount.minus(prepaid);
    if (movement.origin === "real") {
      movements.push({
        id: movement.id, statementId: movement.statementId!, type: movement.type, amountCop: movement.amountCop!.minus(prepaidCop), amount, currency: movement.currency,
        fxRate: movement.fxRate, installmentsCount: movement.installmentsCount, source: movement.source, categoryId: movement.categoryId,
        subscriptionId: movement.subscriptionId, date: movement.date,
      });
      continue;
    }
    const item = movement.type === "payment" ? undefined : statementItemsFromMovements([{ type: movement.type, amountCop: amount, installmentsCount: movement.installmentsCount, source: movement.source }], [])[0];
    if (!item) continue;
    projectedCharges.push({
      id: movement.id, cardId: movement.cardId, cutoffDate: movement.cutoffDate, concept: item.concept, categoryId: movement.categoryId, amount, currency: movement.currency,
      amountCop: movement.amountCop === null ? null : movement.amountCop.minus(prepaidCop), fxRate: movement.fxRate,
      subscriptionId: movement.subscriptionId ?? undefined, date: movement.date,
      ...(movement.origin === "habitual" ? { habitual: true } : movement.origin === "projected" ? {} : { transactionId: movement.id }),
    });
  }
  const installments: ProjectionInput["installments"] = [];
  for (const target of state.targets) {
    for (const row of target.rows) {
      if (row.beforeTracking || !keep(target.cardId, row.cutoffDate!)) continue;
      const interestBasis: BalanceInterestInstallment = {
        principal: row.principal, balanceAfter: row.balanceAfter, purchaseDate: target.date, rateEa: basisRate(ctx, target, row.cutoffDate!),
        interestFree: target.interestFree, currency: target.currency, fxRate: target.terms.fxRate,
      };
      const id = `${target.id}:${row.number}`;
      if (target.origin === "real" && (target.hypotheticalFrom === null || row.number < target.hypotheticalFrom)) {
        const statement = ctx.saved.get(keyOf(target.cardId, row.cutoffDate!));
        if (!statement) throw new Error("Falta el extracto de una cuota.");
        installments.push({ id, statementId: statement.id, categoryId: target.categoryId, totalCop: row.totalCop, total: row.total, currency: target.currency, transactionId: target.id, interestBasis });
        continue;
      }
      projectedCharges.push({
        id, cardId: target.cardId, cutoffDate: row.cutoffDate!, concept: "installments", categoryId: target.categoryId, amount: row.total, currency: target.currency,
        amountCop: target.copKnown ? row.totalCop : null, fxRate: target.copKnown ? target.terms.fxRate : null, subscriptionId: target.subscriptionId, date: target.date, interestBasis,
        ...(target.origin === "projected" ? {} : { transactionId: target.id }),
      });
    }
  }
  const statements = ctx.input.statements.filter((statement) => keep(statement.cardId, statement.cutoffDate));
  const statementIds = new Set(statements.map((statement) => statement.id));
  return {
    cards: [...ctx.cards.values()].filter((card) => cardId === undefined || card.id === cardId).map(projectionCard), statements, movements, installments,
    prepaymentBases: (ctx.input.prepaymentBases ?? []).filter((basis) => statementIds.has(basis.statementId)), subscriptions: [], fxRate: ctx.fxRate, today: ctx.today,
    horizonMonths, projectedCharges, projectedBases: state.bases.filter((basis) => keep(basis.cardId, basis.cutoffDate)),
  };
}

function project(ctx: Context, state: State): ProjectedStatement[] {
  return projectStatements(toProjection(ctx, state, ctx.horizonMonths)).statements;
}

/** The projection needed to know one statement: its card, up to its payment month. */
function projectStatement(ctx: Context, state: State, cardId: string, cutoffDate: IsoDate, dueDate: IsoDate): ProjectedStatement | undefined {
  const input = toProjection(ctx, state, Math.max(0, monthsBetween(ctx.currentMonth, paymentMonth(dueDate))), cardId);
  return projectStatements(input).statements.find((statement) => statement.cutoffDate === cutoffDate);
}

function minimumIn(statement: ProjectedStatement | undefined, currency: Currency): Decimal {
  if (!statement) return ZERO;
  return currency === "COP" ? statementKnownTotal(statement) : statementUsdTotal(statement);
}

function copOfMovement(ctx: Context, amount: Decimal, currency: Currency): Decimal | null {
  if (currency === "COP") return amount;
  return ctx.fxRate ? roundMoney(amount.times(ctx.fxRate), "COP") : null;
}

function initialState(ctx: Context): State {
  const { input } = ctx;
  const movements: SimMovement[] = input.movements.map((movement) => {
    const cutoffDate = ctx.cutoffById.get(movement.statementId);
    if (!cutoffDate) throw new Error("Un movimiento no tiene extracto.");
    const paidCutoff = movement.paidStatementId ? ctx.cutoffById.get(movement.paidStatementId) : undefined;
    return { ...movement, cutoffDate, paidKey: paidCutoff ? keyOf(movement.cardId, paidCutoff) : null, origin: "real" };
  });
  const paid = new Map<string, Record<Currency, Decimal>>();
  for (const movement of movements) {
    if (movement.type !== "payment" || !movement.paidKey) continue;
    const totals = paid.get(movement.paidKey) ?? zeroByCurrency();
    totals[movement.currency] = totals[movement.currency].plus(movement.amount);
    paid.set(movement.paidKey, totals);
  }
  const state: State = {
    movements, paid, payments: [], bases: [], queue: [], assumptions: [],
    targets: input.targets.map((target) => ({ ...target, rows: [...target.rows], prepayments: [...target.prepayments], origin: "real", hypotheticalFrom: null, copKnown: true })),
    subscriptions: input.subscriptions.map((subscription) => ({ ...subscription, stopFrom: null })),
  };
  const charged = new Set(movements.filter((movement) => movement.subscriptionId).map((movement) => `${movement.subscriptionId}:${movement.date}`));
  for (const subscription of state.subscriptions) queueSubscription(ctx, state, subscription, ctx.today, charged);
  if (ctx.options.habitual) addHabitualSpending(ctx, state);
  return state;
}

function queueSubscription(ctx: Context, state: State, subscription: SimSubscription, from: IsoDate, charged: Set<string>) {
  const card = ctx.cards.get(subscription.cardId)!;
  const projectable = { ...subscription, trialEndsAt: subscription.trialEndsAt ?? null, installmentsCount: subscription.installmentsCount ?? 1 };
  for (const plan of subscriptionChargePlans(projectionCard(card), projectable, from, ctx.endDate, ctx.fxRate, charged)) state.queue.push({ subscriptionId: subscription.id, plan });
  state.queue.sort((a, b) => compareIsoDates(a.plan.date, b.plan.date) || a.subscriptionId.localeCompare(b.subscriptionId));
}

/** A projected subscription charge becomes part of the account on its date, like the daily job does (R4, D35). */
function chargeSubscription(ctx: Context, state: State, queued: QueuedCharge) {
  const subscription = state.subscriptions.find((item) => item.id === queued.subscriptionId)!;
  const card = ctx.cards.get(subscription.cardId)!;
  const { plan } = queued;
  const id = `subscription:${subscription.id}:${plan.date}`;
  const currency = subscription.currency;
  const fxRate = currency === "USD" ? ctx.fxRate ?? new Decimal(1) : null;
  const rows = plan.rows ?? [];
  state.movements.push({
    id, cardId: card.id, statementId: null, cutoffDate: rows[0]?.cutoffDate ?? statementCutoffFor(card.cutoffDay, plan.date), type: "purchase", date: plan.date,
    amount: plan.amount, currency, amountCop: plan.amountCop, fxRate: currency === "USD" ? ctx.fxRate : null, installmentsCount: Math.max(rows.length, 1),
    source: "subscription", categoryId: subscription.categoryId, subscriptionId: subscription.id, paidKey: null, origin: "projected",
  });
  state.targets.push({
    id, cardId: card.id, categoryId: subscription.categoryId, rateEa: card.purchaseRateEa, type: "purchase", date: plan.date, currency,
    installmentsCount: Math.max(rows.length, 1), interestFree: false, isInternational: currency === "USD",
    statementCutoff: rows[0]?.cutoffDate ?? statementCutoffFor(card.cutoffDay, plan.date),
    terms: {
      amount: plan.amount, amountCop: plan.amountCop ?? toCop(plan.amount, "USD", fxRate!), currency, fxRate, method: card.amortizationMethod,
      monthlyRate: rows.length > 1 && card.interestMode !== "on_balance" ? monthlyRateFromEA(card.purchaseRateEa) : ZERO,
    },
    rows, prepayments: [], origin: "projected", hypotheticalFrom: 1, copKnown: plan.amountCop !== null, subscriptionId: subscription.id,
  });
}

/** D75: each statement not cut yet adds the median of its card; the open one only what is missing up to it. */
function addHabitualSpending(ctx: Context, state: State) {
  const charges: HabitualCharge[] = ctx.input.movements.map((movement) => ({
    cardId: movement.cardId, statementCutoff: ctx.cutoffById.get(movement.statementId)!, date: movement.date, type: movement.type, source: movement.source,
    installmentsCount: movement.installmentsCount, currency: movement.currency, amount: movement.amount, amountCop: movement.amountCop, categoryId: movement.categoryId,
  }));
  const active = ctx.input.cards.filter((card) => !card.archived);
  const cards = habitualSpendingByCard({ cardIds: active.map((card) => card.id), statements: ctx.input.statements, charges, today: ctx.today });
  state.assumptions.push({ kind: "habitual_spending", cards });
  const lastMonth = monthKey(ctx.endDate);
  for (const spending of cards) {
    if (spending.status !== "ok") continue;
    const card = ctx.cards.get(spending.cardId)!;
    const open = statementCutoffFor(card.cutoffDay, ctx.today);
    for (let cutoff = open; paymentMonth(dueDateFor(card.paymentDay, cutoff)) <= lastMonth; cutoff = shiftStatement(card.cutoffDay, cutoff, 1)) {
      const recorded = cutoff === open ? habitualRecorded(charges, card.id, cutoff) : zeroByCurrency();
      for (const currency of CURRENCIES) {
        const amount = habitualTopUp(spending.byCurrency[currency].median, recorded[currency]);
        if (amount.isZero()) continue;
        state.movements.push({
          id: `habitual:${card.id}:${cutoff}:${currency}`, cardId: card.id, statementId: null, cutoffDate: cutoff, type: "purchase", date: cutoff, amount, currency,
          amountCop: copOfMovement(ctx, amount, currency), fxRate: currency === "USD" ? ctx.fxRate : null, installmentsCount: 1, source: "manual",
          categoryId: null, subscriptionId: null, paidKey: null, origin: "habitual",
        });
      }
    }
  }
}

function cardFor(ctx: Context, cardId: string, factIndex: number, activeOnly: boolean): ScenarioCard {
  const card = ctx.cards.get(cardId);
  if (!card) throw new ScenarioError("La tarjeta no existe.", factIndex);
  if (activeOnly && card.archived) throw new ScenarioError("La tarjeta está archivada.", factIndex);
  return card;
}

/** D71: facts start in the open period of their card and stay inside the longest horizon. */
function checkDate(ctx: Context, card: ScenarioCard, date: IsoDate, factIndex: number) {
  const open = statementCutoffFor(card.cutoffDay, ctx.today);
  const start = ctx.saved.get(keyOf(card.id, open))?.periodStart ?? periodStartFor(card.cutoffDay, open);
  if (compareIsoDates(date, start) < 0) throw new ScenarioError(`Los hechos empiezan en el periodo abierto de la tarjeta, desde el ${start}.`, factIndex);
  if (compareIsoDates(date, ctx.maxDate) > 0) throw new ScenarioError(`La fecha supera el horizonte de ${MAX_SCENARIO_MONTHS} meses.`, factIndex);
}

function checkInstallments(installments: number, factIndex: number) {
  if (!Number.isInteger(installments) || installments < 1 || installments > MAX_NEW_INSTALLMENTS) throw new ScenarioError(`Elige entre 1 y ${MAX_NEW_INSTALLMENTS} cuotas.`, factIndex);
}

function defaultInstallments(state: State, card: ScenarioCard, currency: Currency, given: number | undefined, factIndex: number): number {
  if (given !== undefined) return given;
  const installments = currency === "USD" ? card.usdDefaultInstallments : 1;
  state.assumptions.push({ kind: "default_installments", factIndex, installments });
  return installments;
}

function markHypothetical(target: SimTarget, fromNumber: number) {
  if (target.origin === "real") target.hypotheticalFrom = Math.min(target.hypotheticalFrom ?? fromNumber, fromNumber);
}

/** A prepayment applied to a plan (R9): billed rows stay, the rest is rebuilt, and on-balance interest prorates by days. */
function recordPrepayment(ctx: Context, state: State, card: ScenarioCard, target: SimTarget, prepayment: { amount: Decimal; amountCop: Decimal; rows: InstallmentRow[] | null; replacedFromNumber: number | null }, date: IsoDate) {
  target.prepayments.push({ amount: prepayment.amount, amountCop: prepayment.amountCop, date });
  if (prepayment.rows) {
    target.rows = target.rows.filter((row) => row.number < prepayment.replacedFromNumber!).concat(prepayment.rows);
    markHypothetical(target, prepayment.replacedFromNumber!);
  }
  if (card.interestMode !== "on_balance" || target.installmentsCount < 2) return;
  const cutoffDate = statementCutoffFor(card.cutoffDay, date);
  const periodStart = ctx.saved.get(keyOf(card.id, cutoffDate))?.periodStart ?? periodStartFor(card.cutoffDay, cutoffDate);
  state.bases.push({ cardId: card.id, cutoffDate, basis: {
    principal: prepayment.amount, balanceAfter: ZERO, purchaseDate: target.date, rateEa: basisRate(ctx, target, cutoffDate), interestFree: target.interestFree,
    currency: target.currency, fxRate: target.terms.fxRate, weight: prepaymentInterestWeight(periodStart, cutoffDate, date),
  } });
}

/** A payment of the scenario: it lowers the credit used and counts toward the statement it covers (D37). */
function recordPayment(ctx: Context, state: State, payment: { id: string; card: ScenarioCard; date: IsoDate; currency: Currency; amount: Decimal; paidCutoff: IsoDate | null; source: ScenarioPayment["source"] }) {
  const { card, date, currency, amount } = payment;
  const cutoffDate = statementCutoffFor(card.cutoffDay, date);
  const paidKey = payment.paidCutoff ? keyOf(card.id, payment.paidCutoff) : null;
  state.movements.push({
    id: payment.id, cardId: card.id, statementId: ctx.saved.get(keyOf(card.id, cutoffDate))?.id ?? null, cutoffDate, type: "payment", date, amount, currency,
    amountCop: copOfMovement(ctx, amount, currency), fxRate: currency === "USD" ? ctx.fxRate : null, installmentsCount: 1, source: "manual",
    categoryId: null, subscriptionId: null, paidKey, origin: "hypothetical",
  });
  if (paidKey) {
    const totals = state.paid.get(paidKey) ?? zeroByCurrency();
    totals[currency] = totals[currency].plus(amount);
    state.paid.set(paidKey, totals);
  }
  state.payments.push({ cardId: card.id, statementCutoff: payment.paidCutoff, date, currency, amount, source: payment.source });
}

/** Pays a statement in one currency with `buildPaymentPlan` (D37, D38), without the date limits of real payments. */
function payStatement(ctx: Context, state: State, request: {
  id: string; card: ScenarioCard; statement: ProjectedStatement | undefined; cutoffDate: IsoDate; date: IsoDate; currency: Currency; kind: PaymentKind;
  amount?: Decimal; effect: PrepaymentEffect; source: ScenarioPayment["source"];
}) {
  const { card, currency, date } = request;
  const key = keyOf(card.id, request.cutoffDate);
  const pending = pendingMinimum({
    calculated: minimumIn(request.statement, currency), bankMinimum: ctx.saved.get(key)?.bankMinimum?.[currency] ?? null, paid: state.paid.get(key)?.[currency] ?? ZERO,
  });
  const targets = state.targets.filter((target) => target.cardId === card.id);
  const plan = buildPaymentPlan({
    kind: request.kind, currency, date, statementCutoff: request.cutoffDate, pending, amount: request.amount, targets, rule: card.allocationRule, effect: request.effect,
  });
  recordPayment(ctx, state, { id: request.id, card, date, currency, amount: plan.amount, paidCutoff: request.cutoffDate, source: request.source });
  for (const prepayment of plan.prepayments) recordPrepayment(ctx, state, card, targets.find((target) => target.id === prepayment.transactionId)!, prepayment, date);
  return plan;
}

function applyFact(ctx: Context, state: State, fact: ScenarioFact, index: number) {
  switch (fact.type) {
    case "purchase":
    case "cash_advance": {
      const card = cardFor(ctx, fact.cardId, index, true);
      checkDate(ctx, card, fact.date, index);
      const currency = fact.type === "purchase" ? fact.currency ?? "COP" : "COP";
      const installments = defaultInstallments(state, card, currency, fact.installments, index);
      checkInstallments(installments, index);
      if (!fact.amount.gt(0)) throw new ScenarioError("El valor debe ser mayor que cero.", index);
      if (currency === "USD" && !ctx.fxRate) throw new ScenarioError("Falta la TRM para simular una compra en dólares. Indica una TRM.", index);
      const plan = buildTransactionPlan({
        cardId: card.id, type: fact.type, date: fact.date, amount: fact.amount.toFixed(), currency, fxRate: currency === "USD" ? ctx.fxRate!.toFixed() : null,
        installmentsCount: installments, interestFree: fact.type === "purchase" ? fact.interestFree ?? false : false, categoryId: fact.type === "purchase" ? fact.categoryId ?? null : null,
        merchant: "", note: "", advanceFee: fact.type === "cash_advance" && fact.fee ? fact.fee.toFixed() : null,
      }, {
        id: card.id, cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, purchaseRateEa: card.purchaseRateEa.toFixed(), advanceRateEa: card.advanceRateEa.toFixed(),
        advanceFee: card.advanceFee.toFixed(), amortizationMethod: card.amortizationMethod, interestMode: card.interestMode,
      });
      const { payload } = plan;
      const id = `scenario:${index}`;
      const amountCop = new Decimal(payload.amount_cop);
      const fxRate = payload.fx_rate === null ? null : new Decimal(payload.fx_rate);
      const count = payload.installments_count;
      // Purchases and advances always freeze their rate (R2).
      const rateEa = new Decimal(payload.rate_ea_applied!);
      state.movements.push({
        id, cardId: card.id, statementId: null, cutoffDate: plan.firstCutoff, type: fact.type, date: fact.date, amount: fact.amount, currency, amountCop, fxRate,
        installmentsCount: count, source: "manual", categoryId: payload.category_id, subscriptionId: null, paidKey: null, origin: "hypothetical",
      });
      state.targets.push({
        id, cardId: card.id, categoryId: payload.category_id, rateEa, type: fact.type, date: fact.date, currency, installmentsCount: count,
        interestFree: payload.interest_free, isInternational: payload.is_international, statementCutoff: plan.firstCutoff,
        terms: {
          amount: fact.amount, amountCop, currency, fxRate, method: card.amortizationMethod,
          monthlyRate: count === 1 || payload.interest_free || card.interestMode === "on_balance" ? ZERO : monthlyRateFromEA(rateEa),
        },
        rows: count > 1 ? plan.rows : [], prepayments: [], origin: "hypothetical", hypotheticalFrom: 1, copKnown: true,
      });
      const fee = new Decimal(payload.advance_fee);
      if (fee.gt(0)) {
        state.movements.push({
          id: `${id}:fee`, cardId: card.id, statementId: null, cutoffDate: plan.firstCutoff, type: "advance_fee", date: fact.date, amount: fee, currency: "COP", amountCop: fee,
          fxRate: null, installmentsCount: 1, source: "manual", categoryId: null, subscriptionId: null, paidKey: null, origin: "hypothetical",
        });
        state.targets.push({
          id: `${id}:fee`, cardId: card.id, categoryId: null, rateEa: null, type: "advance_fee", date: fact.date, currency: "COP", installmentsCount: 1, interestFree: false,
          isInternational: false, statementCutoff: plan.firstCutoff, terms: { amount: fee, amountCop: fee, currency: "COP", fxRate: null, method: card.amortizationMethod, monthlyRate: ZERO },
          rows: [], prepayments: [], origin: "hypothetical", hypotheticalFrom: 1, copKnown: true,
        });
      }
      return;
    }
    case "payment": {
      const card = cardFor(ctx, fact.cardId, index, false);
      checkDate(ctx, card, fact.date, index);
      let cutoffDate = fact.statementCutoff;
      if (!cutoffDate) {
        cutoffDate = shiftStatement(card.cutoffDay, statementCutoffFor(card.cutoffDay, fact.date), -1);
        state.assumptions.push({ kind: "payment_statement", factIndex: index, cutoffDate });
      }
      if (compareIsoDates(cutoffDate, fact.date) >= 0) throw new ScenarioError("Solo puedes simular el pago de un extracto ya cortado en la fecha del pago.", index);
      const saved = ctx.saved.get(keyOf(card.id, cutoffDate));
      const statement = projectStatement(ctx, state, card.id, cutoffDate, saved?.dueDate ?? dueDateFor(card.paymentDay, cutoffDate));
      const plan = payStatement(ctx, state, {
        id: `scenario:${index}`, card, statement, cutoffDate, date: fact.date, currency: fact.currency ?? "COP", kind: fact.kind, amount: fact.amount,
        effect: fact.effect ?? "reduce_term", source: "fact",
      });
      const assumed = plan.prepayments.filter((prepayment) => prepayment.assumed).map((prepayment) => prepayment.transactionId);
      if (assumed.length) state.assumptions.push({ kind: "allocation_assumed", factIndex: index, cardId: card.id, transactionIds: assumed });
      return;
    }
    case "prepayment": {
      const target = state.targets.find((item) => item.id === fact.transactionId);
      if (!target) throw new ScenarioError("La compra no existe.", index);
      const card = cardFor(ctx, target.cardId, index, false);
      checkDate(ctx, card, fact.date, index);
      const applied = applyPrepayment({ target, amount: fact.amount, date: fact.date, effect: fact.effect ?? "reduce_term" });
      recordPayment(ctx, state, { id: `scenario:${index}`, card, date: fact.date, currency: target.currency, amount: fact.amount, paidCutoff: null, source: "fact" });
      recordPrepayment(ctx, state, card, target, { amount: fact.amount, ...applied }, fact.date);
      state.assumptions.push({ kind: "prepayment_on_top", factIndex: index });
      return;
    }
    case "installment_change": {
      const target = state.targets.find((item) => item.id === fact.transactionId);
      if (!target || target.installmentsCount < 2) throw new ScenarioError("Esa compra no tiene cuotas que cambiar.", index);
      const card = cardFor(ctx, target.cardId, index, false);
      checkDate(ctx, card, fact.date, index);
      const change = changeInstallments({
        target, remaining: fact.remaining, date: fact.date, cutoffDay: card.cutoffDay,
        interestRate: target.interestFree ? ZERO : monthlyRateFromEA(target.rateEa!),
      });
      target.rows = target.rows.filter((row) => row.number < change.replacedFromNumber).concat(change.rows);
      markHypothetical(target, change.replacedFromNumber);
      return;
    }
    case "new_subscription": {
      const card = cardFor(ctx, fact.cardId, index, true);
      checkDate(ctx, card, fact.date, index);
      if (!fact.amount.gt(0)) throw new ScenarioError("El valor debe ser mayor que cero.", index);
      const currency = fact.currency ?? "COP";
      const installments = defaultInstallments(state, card, currency, fact.installments, index);
      checkInstallments(installments, index);
      const subscription: SimSubscription = {
        id: `scenario:${index}`, cardId: card.id, categoryId: fact.categoryId ?? null, amount: fact.amount, currency, frequency: fact.frequency ?? "monthly",
        billingDay: fact.billingDay ?? parseIsoDate(fact.date).day, startDate: fact.date, status: "active", installmentsCount: installments, stopFrom: null,
      };
      state.subscriptions.push(subscription);
      queueSubscription(ctx, state, subscription, fact.date, new Set());
      return;
    }
    case "stop_subscription": {
      const subscription = state.subscriptions.find((item) => item.id === fact.subscriptionId);
      if (!subscription) throw new ScenarioError("La suscripción no existe.", index);
      if (subscription.status !== "active" || subscription.stopFrom) throw new ScenarioError("La suscripción ya no está activa.", index);
      checkDate(ctx, ctx.cards.get(subscription.cardId)!, fact.date, index);
      subscription.stopFrom = fact.date;
      state.queue = state.queue.filter((queued) => queued.subscriptionId !== subscription.id || compareIsoDates(queued.plan.date, fact.date) < 0);
      return;
    }
  }
}

/** Statements the policy may pay: saved ones still due, and every cutoff of active cards from the open one (D72). */
function policyStatements(ctx: Context): Array<{ cardId: string; cutoffDate: IsoDate; dueDate: IsoDate }> {
  const lastMonth = monthKey(ctx.endDate);
  const found = new Map<string, { cardId: string; cutoffDate: IsoDate; dueDate: IsoDate }>();
  for (const statement of ctx.input.statements) {
    if (compareIsoDates(statement.dueDate, ctx.today) >= 0 && paymentMonth(statement.dueDate) <= lastMonth) {
      found.set(keyOf(statement.cardId, statement.cutoffDate), { cardId: statement.cardId, cutoffDate: statement.cutoffDate, dueDate: statement.dueDate });
    }
  }
  for (const card of ctx.input.cards) {
    if (card.archived) continue;
    for (let cutoff = statementCutoffFor(card.cutoffDay, ctx.today); ; cutoff = shiftStatement(card.cutoffDay, cutoff, 1)) {
      const dueDate = dueDateFor(card.paymentDay, cutoff);
      if (paymentMonth(dueDate) > lastMonth) break;
      const key = keyOf(card.id, cutoff);
      if (!found.has(key) && !ctx.saved.has(key)) found.set(key, { cardId: card.id, cutoffDate: cutoff, dueDate });
    }
  }
  return [...found.values()].sort((a, b) => compareIsoDates(a.dueDate, b.dueDate) || a.cardId.localeCompare(b.cardId));
}

/** D72: on its due date, each statement without a mark is paid by the policy, after the facts of that day. */
function applyPolicy(ctx: Context, state: State, due: { cardId: string; cutoffDate: IsoDate; dueDate: IsoDate }) {
  const card = ctx.cards.get(due.cardId)!;
  const statement = projectStatement(ctx, state, due.cardId, due.cutoffDate, due.dueDate);
  if (!statement) return;
  for (const currency of CURRENCIES) {
    if (currencyPaidAt(statement, currency)) continue;
    const key = keyOf(card.id, due.cutoffDate);
    const pending = pendingMinimum({ calculated: minimumIn(statement, currency), bankMinimum: ctx.saved.get(key)?.bankMinimum?.[currency] ?? null, paid: state.paid.get(key)?.[currency] ?? ZERO });
    const debt = state.targets.some((target) => target.cardId === card.id && target.currency === currency && target.rows.length
      && compareIsoDates(target.statementCutoff, due.cutoffDate) <= 0 && pendingAt(target, due.dueDate).gt(0));
    if (!pending.gt(0) && !(ctx.policy === "total" && debt)) continue;
    payStatement(ctx, state, {
      id: `policy:${key}:${currency}`, card, statement, cutoffDate: due.cutoffDate, date: due.dueDate, currency, kind: ctx.policy === "total" ? "total" : "minimum",
      effect: "reduce_term", source: "policy",
    });
  }
}

/** Runs the facts, the subscription charges and the policy payments in date order; on the same day, in that order. */
function runEvents(ctx: Context, state: State, facts: ScenarioFact[]) {
  const ordered = facts.map((fact, index) => ({ fact, index })).sort((a, b) => compareIsoDates(a.fact.date, b.fact.date) || a.index - b.index);
  const dues = ctx.policy === "none" ? [] : policyStatements(ctx);
  let factAt = 0;
  let dueAt = 0;
  for (;;) {
    const charge = state.queue[0];
    const next = ordered[factAt];
    const due = dues[dueAt];
    const dates = [charge?.plan.date, next?.fact.date, due?.dueDate].filter((date): date is IsoDate => date !== undefined);
    if (!dates.length) return;
    const first = dates.reduce((min, date) => (compareIsoDates(date, min) < 0 ? date : min));
    if (charge && charge.plan.date === first) {
      state.queue.shift();
      chargeSubscription(ctx, state, charge);
    } else if (next && next.fact.date === first) {
      factAt += 1;
      guard(next.index, () => applyFact(ctx, state, next.fact, next.index));
    } else {
      dueAt += 1;
      applyPolicy(ctx, state, due!);
    }
  }
}

function summarize(ctx: Context, state: State): ScenarioRun {
  const statements = project(ctx, state);
  const lastMonth = monthKey(ctx.endDate);
  const rowInterest = new Map<string, Decimal>();
  for (const target of state.targets) {
    for (const row of target.rows) {
      if (row.beforeTracking) continue;
      const key = `${keyOf(target.cardId, row.cutoffDate!)}:${target.currency}`;
      rowInterest.set(key, (rowInterest.get(key) ?? ZERO).plus(row.interest));
    }
  }
  const months = new Map<string, Map<string, ProjectedStatement[]>>();
  for (const statement of statements) {
    const month = paymentMonth(statement.dueDate);
    if (month < ctx.currentMonth || month > lastMonth) continue;
    const cards = months.get(month) ?? new Map<string, ProjectedStatement[]>();
    cards.set(statement.cardId, [...cards.get(statement.cardId) ?? [], statement]);
    months.set(month, cards);
  }
  const result: ScenarioMonth[] = [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, cards]) => {
    const totals = { COP: zeroFigures(), USD: zeroFigures() };
    const cardMonths = [...cards].sort(([a], [b]) => a.localeCompare(b)).map(([cardId, items]): ScenarioCardMonth => {
      const byCurrency = { COP: zeroFigures(), USD: zeroFigures() };
      for (const statement of items) {
        for (const currency of CURRENCIES) {
          const amounts = (keep: (charge: MonthCharge) => boolean | undefined) => sum(statement.charges.filter(keep).flatMap((charge) => chargeAmountIn(charge, currency) ?? []));
          const minimum = minimumIn(statement, currency);
          const figures = byCurrency[currency];
          figures.minimum = figures.minimum.plus(minimum);
          figures.debt = figures.debt.plus(minimum).plus(pendingPrincipalAfter(state.targets, cardId, statement.cutoffDate, currency));
          figures.interest = figures.interest.plus(amounts((charge) => charge.concept === "interest")).plus(rowInterest.get(`${keyOf(cardId, statement.cutoffDate)}:${currency}`) ?? ZERO);
          figures.habitual = figures.habitual.plus(amounts((charge) => charge.habitual));
        }
      }
      for (const currency of CURRENCIES) {
        for (const field of ["minimum", "debt", "interest", "habitual"] as const) totals[currency][field] = totals[currency][field].plus(byCurrency[currency][field]);
      }
      const availableAsOf = items.map((statement) => statement.dueDate).reduce((latest, date) => (compareIsoDates(date, latest) > 0 ? date : latest), ctx.today);
      return {
        cardId, byCurrency,
        statements: items.map((statement) => ({ cutoffDate: statement.cutoffDate, dueDate: statement.dueDate, origin: statement.origin })),
        usdEquivalentCop: items.some((statement) => statement.unconvertedCharges.length) ? null : sum(items.map((statement) => statement.usdEquivalentCop)),
        available: creditAt(ctx, state, statements, cardId, availableAsOf).available, availableAsOf,
        estimated: items.some((statement) => statement.origin === "virtual" || compareIsoDates(statement.cutoffDate, ctx.today) >= 0
          || statement.charges.some((charge) => charge.estimated || charge.habitual)),
      };
    });
    return { month, cards: cardMonths, totals, estimated: cardMonths.some((card) => card.estimated) };
  });
  const assumptions = [...state.assumptions];
  for (const statement of statements) {
    if (statement.origin === "real" && !statement.paidAt && compareIsoDates(statement.dueDate, ctx.today) < 0) {
      assumptions.push({ kind: "overdue_untouched", cardId: statement.cardId, cutoffDate: statement.cutoffDate, dueDate: statement.dueDate });
    }
  }
  if (statements.some((statement) => paymentMonth(statement.dueDate) >= ctx.currentMonth && statement.charges.some((charge) => charge.estimated))) {
    assumptions.push({ kind: "estimated_interest" });
  }
  return { months: result, payments: state.payments, assumptions };
}

/** Credit of a card at `asOf`: real movements, the scenario's ones up to that date, and projected fees and interest already cut. */
function creditAt(ctx: Context, state: State, statements: ProjectedStatement[], cardId: string, asOf: IsoDate) {
  const card = ctx.input.cards.find((item) => item.id === cardId)!;
  const movements: CreditMovement[] = state.movements
    .filter((movement) => movement.cardId === cardId && (movement.origin === "real" || compareIsoDates(movement.date, asOf) <= 0))
    .map((movement) => ({ type: movement.type, currency: movement.currency, amount: movement.amount, amountCop: movement.amountCop }));
  for (const statement of statements) {
    if (statement.cardId !== cardId || compareIsoDates(statement.cutoffDate, asOf) > 0) continue;
    for (const charge of statement.charges) {
      const projectedFee = charge.concept === "handling_fees" && charge.origin === "projected";
      if (!charge.estimated && !projectedFee) continue;
      const currency = chargeCurrency(charge);
      movements.push({ type: projectedFee ? "handling_fee" : "interest", currency, amount: chargeAmountIn(charge, currency)!, amountCop: charge.amountCop });
    }
  }
  const rows: CreditRow[] = state.targets.filter((target) => target.cardId === cardId)
    .flatMap((target) => target.rows.map((row) => ({ ...row, currency: target.currency })));
  return cardCredit({ creditLimit: card.creditLimit, movements, rows, asOf, fxRate: ctx.fxRate });
}

function context(input: ScenarioInput, options: ScenarioOptions, horizonMonths: number): Context {
  const currentMonth = monthKey(input.today);
  return {
    input, options, policy: options.policy ?? "minimum", fxRate: options.fxRate ?? input.fxRate, today: input.today, currentMonth, horizonMonths,
    endDate: lastDayOf(monthKey(addMonths(`${currentMonth}-01`, horizonMonths))),
    maxDate: lastDayOf(monthKey(addMonths(`${currentMonth}-01`, MAX_SCENARIO_MONTHS))),
    cards: scenarioCards(input, options),
    saved: new Map(input.statements.map((statement) => [keyOf(statement.cardId, statement.cutoffDate), statement])),
    cutoffById: new Map(input.statements.map((statement) => [statement.id, statement.cutoffDate])),
  };
}

function run(input: ScenarioInput, facts: ScenarioFact[], options: ScenarioOptions, horizonMonths: number): { run: ScenarioRun; state: State; ctx: Context } {
  const ctx = context(input, options, horizonMonths);
  const state = initialState(ctx);
  state.assumptions.unshift({ kind: "payment_policy", policy: ctx.policy }, { kind: "fx_rate", fxRate: ctx.fxRate, source: options.fxRate ? "scenario" : "latest" });
  for (const [cardId, rate] of Object.entries(options.rates ?? {})) {
    state.assumptions.push({ kind: "rate", cardId, purchaseRateEa: rate.purchaseRateEa ?? null, advanceRateEa: rate.advanceRateEa ?? null });
  }
  runEvents(ctx, state, facts);
  const result = summarize(ctx, state);
  if (ctx.policy === "none" || result.assumptions.some((item) => item.kind === "overdue_untouched")) result.assumptions.push({ kind: "no_late_interest" });
  return { run: result, state, ctx };
}

/**
 * D70: the longest of 12 months and the last payment month with installments of the facts, up to 72. Computed from the
 * facts alone: prepayments and payments only shorten plans.
 */
export function scenarioHorizon(input: ScenarioInput, facts: ScenarioFact[], untilMonth?: string): { months: number; capped: boolean; lastMonth: string } {
  const currentMonth = monthKey(input.today);
  let last = untilMonth && untilMonth > currentMonth ? untilMonth : currentMonth;
  for (const fact of facts) {
    const target = "transactionId" in fact ? input.targets.find((item) => item.id === fact.transactionId) : undefined;
    const subscription = fact.type === "stop_subscription" ? input.subscriptions.find((item) => item.id === fact.subscriptionId) : undefined;
    const card = input.cards.find((item) => item.id === ("cardId" in fact ? fact.cardId : target?.cardId ?? subscription?.cardId));
    if (!card) continue;
    const open = statementCutoffFor(card.cutoffDay, fact.date);
    const count = fact.type === "purchase" || fact.type === "new_subscription" ? fact.installments ?? ((fact.currency ?? "COP") === "USD" ? card.usdDefaultInstallments : 1)
      : fact.type === "cash_advance" ? fact.installments ?? 1
        : fact.type === "installment_change" ? fact.remaining : 1;
    const lastCutoff = shiftStatement(card.cutoffDay, open, Math.max(1, Math.min(count, MAX_NEW_INSTALLMENTS)) - 1);
    const month = paymentMonth(dueDateFor(card.paymentDay, lastCutoff));
    if (month > last) last = month;
  }
  const months = monthsBetween(currentMonth, last);
  return { months: Math.min(Math.max(months, MIN_SCENARIO_MONTHS), MAX_SCENARIO_MONTHS), capped: months > MAX_SCENARIO_MONTHS, lastMonth: last };
}

function differenceOf(baseline: ScenarioRun, scenario: ScenarioRun): ScenarioDifference[] {
  const index = (runResult: ScenarioRun) => new Map(runResult.months.flatMap((month) => month.cards.map((card) => [`${month.month}|${card.cardId}`, card] as const)));
  const before = index(baseline);
  const after = index(scenario);
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort();
  return keys.flatMap((key) => {
    const [month, cardId] = key.split("|") as [string, string];
    const a = before.get(key);
    const b = after.get(key);
    const field = (name: keyof ScenarioFigures) => Object.fromEntries(CURRENCIES.map((currency) =>
      [currency, (b?.byCurrency[currency][name] ?? ZERO).minus(a?.byCurrency[currency][name] ?? ZERO)])) as Record<Currency, Decimal>;
    const difference: ScenarioDifference = {
      month, cardId, minimum: field("minimum"), debt: field("debt"), interest: field("interest"),
      available: (b?.available ?? ZERO).minus(a?.available ?? ZERO),
    };
    const changed = [difference.available, ...CURRENCIES.flatMap((currency) => [difference.minimum[currency], difference.debt[currency], difference.interest[currency]])].some((value) => !value.isZero());
    return changed ? [difference] : [];
  });
}

/** Last payment month with installments of what was simulated: new plans, changed plans and new deferred subscriptions. */
function simulatedInstallments(ctx: Context, state: State): { lastMonth: string | null; afterHorizon: boolean } {
  const horizonEnd = monthKey(ctx.endDate);
  let lastMonth: string | null = null;
  let afterHorizon = false;
  for (const target of state.targets) {
    const simulated = target.origin === "hypothetical" || (target.origin === "real" && target.hypotheticalFrom !== null)
      || (target.origin === "projected" && target.subscriptionId?.startsWith("scenario:"));
    if (!simulated) continue;
    const card = ctx.cards.get(target.cardId)!;
    for (const row of target.rows) {
      if (row.beforeTracking || (target.hypotheticalFrom !== null && row.number < target.hypotheticalFrom)) continue;
      const month = paymentMonth(ctx.saved.get(keyOf(card.id, row.cutoffDate!))?.dueDate ?? dueDateFor(card.paymentDay, row.cutoffDate!));
      if (month > horizonEnd) afterHorizon = true;
      else if (lastMonth === null || month > lastMonth) lastMonth = month;
    }
  }
  return { lastMonth, afterHorizon };
}

/** First month from which no statement carries principal still to be billed, through the end of the horizon. */
function debtFreeMonth(scenario: ScenarioRun): string | null {
  let candidate: string | null = null;
  for (const month of scenario.months) {
    const owes = month.cards.some((card) => CURRENCIES.some((currency) => card.byCurrency[currency].debt.gt(card.byCurrency[currency].minimum)));
    if (owes) candidate = null;
    else candidate ??= month.month;
  }
  return candidate;
}

/**
 * R12, D70–D75: simulates hypothetical facts with the same functions as the screens, without writing anything, and
 * compares the result with "Hoy" month by month, card by card and currency by currency.
 */
export function simulateScenario(input: ScenarioInput, facts: ScenarioFact[], options: ScenarioOptions = {}): ScenarioResult {
  const horizon = scenarioHorizon(input, facts, options.untilMonth);
  const shared: ScenarioOptions = { policy: options.policy, habitual: options.habitual };
  const baseline = run(input, [], shared, horizon.months).run;
  const scenario = run(input, facts, options, horizon.months);
  const assumptions = [...scenario.run.assumptions];
  if (horizon.capped) assumptions.push({ kind: "horizon_capped", lastMonth: horizon.lastMonth });
  const differences = differenceOf(baseline, scenario.run);
  const interest = (runResult: ScenarioRun, currency: Currency) => sum(runResult.months.map((month) => month.totals[currency].interest));
  const installments = simulatedInstallments(scenario.ctx, scenario.state);
  return {
    horizonMonths: horizon.months, baseline, scenario: scenario.run, differences, assumptions,
    keyDates: {
      firstAffectedMonth: differences[0]?.month ?? null,
      lastSimulatedInstallmentMonth: installments.lastMonth, simulatedInstallmentsAfterHorizon: installments.afterHorizon,
      debtFreeMonth: debtFreeMonth(scenario.run),
    },
    interestDifference: { COP: interest(scenario.run, "COP").minus(interest(baseline, "COP")), USD: interest(scenario.run, "USD").minus(interest(baseline, "USD")) },
  };
}

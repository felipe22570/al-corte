import Decimal from "decimal.js";
import { addDays, addMonths, compareIsoDates, daysInMonth, monthKey, parseIsoDate, type IsoDate } from "./dates";
import { statementPaidAt } from "./balances";
import { buildInstallmentPlan, type AmortizationMethod, type InstallmentRow } from "./installments";
import { paidUsdEquivalent } from "./fx-difference";
import { estimateBalanceInterest, type BalanceInterestInstallment, type InterestMode } from "./interest";
import { toCop, type Currency } from "./money";
import { prepaymentInterestWeight } from "./payments";
import { statementCutoffFor, statementPeriod, shiftStatement } from "./statements";
import { chargeDatesBetween, type Frequency, type SubscriptionStatus } from "./subscriptions";
import { compareMonths, monthlySpending, statementItemsFromMovements, statementTotals, type StatementConcept } from "./totals";

export type ProjectableSubscription = {
  startDate: IsoDate;
  frequency: Frequency;
  billingDay: number;
  status: SubscriptionStatus;
  trialEndsAt?: IsoDate | null;
  /** Scenarios only: paused or cancelled from this date, inclusive. */
  stopFrom?: IsoDate | null;
  cardArchived: boolean;
};

export function paymentMonth(dueDate: IsoDate): string {
  return monthKey(dueDate);
}

export function parsePaymentMonth(value: string): string | null {
  if (!/^\d{4}-\d{2}$/.test(value)) return null;
  try {
    return monthKey(`${value}-01`);
  } catch {
    return null;
  }
}

export function previousPaymentMonth(month: string): string | null {
  if (month === "0001-01") return null;
  return paymentMonth(addMonths(`${month}-01`, -1));
}

export function monthDateBounds(month: string): { first: IsoDate; last: IsoDate } {
  const first = `${month}-01`;
  const { year, month: number } = parseIsoDate(first);
  return { first, last: `${month}-${daysInMonth(year, number)}` };
}

export function purchaseMonthSpending(transactions: Parameters<typeof monthlySpending>[0], month: string): Decimal {
  return monthlySpending(transactions, month);
}

export function availablePaymentMonths(today: IsoDate, savedDueDates: IsoDate[], futureMonths: string[]): string[] {
  const current = paymentMonth(today);
  const end = paymentMonth(addMonths(`${current}-01`, 12));
  return [...new Set([
    current,
    ...savedDueDates.map(paymentMonth).filter((month) => month < current),
    ...futureMonths.filter((month) => month > current && month <= end && parsePaymentMonth(month) !== null),
  ])].sort();
}

export function historyMonthCapacity(blocks: string | undefined): number {
  if (!blocks || !/^[1-9]\d*$/.test(blocks)) return 12;
  const capacity = Number(blocks) * 12;
  return Number.isSafeInteger(capacity) ? capacity : 12;
}

export function historyMonthNextBlock(blocks: string | undefined): string {
  return String(historyMonthCapacity(blocks) / 12 + 1);
}

export function historyMonthPage(dueDates: IsoDate[], today: IsoDate, pageSize: number, before?: string): { months: string[]; nextBefore: string | null } {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error("Tamaño de página inválido");
  const currentMonth = monthKey(today);
  if (before !== undefined) monthKey(`${before}-01`);
  const months = [...new Set(dueDates.map(paymentMonth))]
    .filter((month) => month < currentMonth && (before === undefined || month < before))
    .sort((a, b) => b.localeCompare(a));
  const page = months.slice(0, pageSize);
  return { months: page, nextBefore: months.length > pageSize ? page[page.length - 1]! : null };
}

export function selectMonthStatementScope<T extends { dueDate: IsoDate; paidAt: string | null }>(
  statements: T[], today: IsoDate, pageSize: number, before?: string,
) {
  const history = historyMonthPage(statements.map((statement) => statement.dueDate), today, pageSize, before);
  const current = paymentMonth(today);
  const selected = new Set(history.months);
  return {
    history,
    statements: statements.filter((statement) =>
      paymentMonth(statement.dueDate) >= current || selected.has(paymentMonth(statement.dueDate))
      || (!statement.paidAt && compareIsoDates(statement.dueDate, today) < 0)),
  };
}

export function isWithinMonthProjectionWindow(dueDate: IsoDate, today: IsoDate): boolean {
  const current = paymentMonth(today);
  const end = paymentMonth(addMonths(`${current}-01`, 12));
  return paymentMonth(dueDate) <= end;
}

export function projectSubscriptionCharges(
  subscription: ProjectableSubscription,
  from: IsoDate,
  to: IsoDate,
): IsoDate[] {
  if (subscription.cardArchived) return [];
  const dates = chargeDatesBetween(subscription, from, to);
  const stopFrom = subscription.stopFrom;
  return stopFrom ? dates.filter((date) => compareIsoDates(date, stopFrom) < 0) : dates;
}

export type UnconvertedCharge = {
  subscriptionId: string;
  date: IsoDate;
  amountUsd: Decimal;
};

export type MonthStatement = {
  id?: string;
  cardId: string;
  origin: "real" | "virtual";
  periodStart?: IsoDate;
  cutoffDate: IsoDate;
  dueDate: IsoDate;
  /** Paid when every currency with charges is marked (D33). */
  paidAt: string | null;
  /** Payment mark per currency; a missing currency falls back to `paidAt`. */
  paidByCurrency?: Partial<Record<Currency, string | null>>;
  /** Charges in pesos (D33): registered in the statement and projected. */
  recordedTotal: Decimal;
  projectedTotal: Decimal;
  /** Charges in dollars, never converted into the peso totals (D33). */
  recordedUsd?: Decimal;
  projectedUsd?: Decimal;
  /** COP reference for the dollar charges; incomplete when `unconvertedCharges` is not empty. */
  usdEquivalentCop?: Decimal;
  /** Total debt per currency at the cutoff (R8): minimum payment plus principal still to be billed. Real statements only. */
  debt?: Record<Currency, Decimal>;
  unconvertedCharges: UnconvertedCharge[];
  charges?: MonthCharge[];
};

/** Peso total of the statement (minimum payment in COP, D33). */
export function statementKnownTotal(statement: Pick<MonthStatement, "recordedTotal" | "projectedTotal">): Decimal {
  return statement.recordedTotal.plus(statement.projectedTotal);
}

/** Dollar total of the statement, shown apart from the peso total (D33). */
export function statementUsdTotal(statement: Pick<MonthStatement, "recordedUsd" | "projectedUsd">): Decimal {
  return (statement.recordedUsd ?? new Decimal(0)).plus(statement.projectedUsd ?? new Decimal(0));
}

/** Payment mark of one currency of a statement (D33). */
export function currencyPaidAt(statement: Pick<MonthStatement, "paidAt" | "paidByCurrency">, currency: Currency): string | null {
  const mark = statement.paidByCurrency?.[currency];
  return mark === undefined ? statement.paidAt : mark;
}

export type MonthCharge = {
  id: string;
  origin: "real" | "projected";
  concept: StatementConcept;
  categoryId: string | null;
  amountCop: Decimal | null;
  amount?: Decimal;
  currency?: Currency;
  fxRate?: Decimal | null;
  subscriptionId?: string;
  date?: IsoDate;
  /** On-balance interest estimated by R8 because the real one is not registered yet; part of the calculated total. */
  estimated?: boolean;
  /** Assistant scenarios only: habitual spending estimated by D75, never shown on the screens (D20). */
  habitual?: boolean;
  /** The movement behind the charge: itself, or the purchase of an installment (assistant, step 58). */
  transactionId?: string;
};

/**
 * A charge the projection does not read from a saved statement: it goes to the statement of its card and cutoff, saved or
 * virtual, inside the horizon. Projected subscription charges use it, and so do the facts of a scenario.
 */
export type ProjectedCharge = {
  id: string; cardId: string; cutoffDate: IsoDate; concept: StatementConcept; categoryId: string | null;
  amount: Decimal; currency: Currency;
  /** COP reference; null for dollars without TRM, which stay in dollars (D33). */
  amountCop: Decimal | null;
  /** TRM of a dollar charge; the projection's TRM when missing. */
  fxRate?: Decimal | null;
  subscriptionId?: string; date?: IsoDate; transactionId?: string;
  /** Installment of an on-balance card (D32): its statement carries the estimated interest on this basis. */
  interestBasis?: BalanceInterestInstallment;
  habitual?: boolean;
};

/** An on-balance basis placed by card and cutoff (a prepayment of a scenario, already weighted by days, R9). */
export type ProjectedInterestBasis = { cardId: string; cutoffDate: IsoDate; basis: BalanceInterestInstallment };

type ProjectionCard = {
  id: string; cutoffDay: number; paymentDay: number; archived: boolean; handlingFee: Decimal; interestMode?: InterestMode;
  /** Terms for projected deferred subscription charges (D35); 0 % and fixed principal when missing. */
  purchaseRateEa?: Decimal; amortizationMethod?: AmortizationMethod;
};
export type SavedStatement = {
  id: string; cardId: string; periodStart: IsoDate; cutoffDate: IsoDate; dueDate: IsoDate;
  /** Paid in every currency with charges; without `paidByCurrency` it applies to all currencies. */
  paidAt: string | null;
  paidByCurrency?: Partial<Record<Currency, string | null>>;
  /** Principal still to be billed after this statement, per currency (statement_currency_totals). */
  pendingPrincipal?: Partial<Record<Currency, Decimal>>;
  /** Reconciled with the bank per currency (D39): its interest is known, so no estimate is added. */
  reconciledByCurrency?: Partial<Record<Currency, string | null>>;
  /** Reconciled in every currency with charges (D39). */
  reconciledAt?: string | null;
  /** Dollar payments for this statement with the exact pesos debited (D56). */
  usdPaidWithPesos?: Array<{ usd: Decimal; cop: Decimal }>;
};
type Movement = Parameters<typeof statementItemsFromMovements>[0][number] & {
  id: string; statementId: string; categoryId: string | null; subscriptionId?: string | null; date: IsoDate;
  amount?: Decimal; currency?: Currency; fxRate?: Decimal | null;
};
type Installment = {
  id: string; statementId: string; categoryId: string | null; totalCop: Decimal;
  /** The purchase or advance the installment belongs to. */
  transactionId?: string;
  /** Installment total in the purchase currency (D33); defaults to `totalCop` in COP. */
  total?: Decimal; currency?: Currency;
  /** Needed only for on-balance cards (D32). */
  interestBasis?: BalanceInterestInstallment;
};
type ProjectionSubscription = Omit<ProjectableSubscription, "cardArchived"> & {
  id: string; cardId: string; categoryId: string | null; amount: Decimal; currency: Currency;
  /** Each charge is a purchase in this many installments (D35); 1 when missing. */
  installmentsCount?: number;
};
/** A prepayment made in the period of a real statement (R9): its basis is weighted by the days before its date. */
export type PrepaymentBasis = { statementId: string; date: IsoDate; basis: BalanceInterestInstallment };
export type ProjectionInput = {
  cards: ProjectionCard[]; statements: SavedStatement[]; movements: Movement[]; installments: Installment[];
  prepaymentBases?: PrepaymentBasis[];
  subscriptions: ProjectionSubscription[];
  /** Resolved by the caller using D4, or null when unavailable. */
  fxRate: Decimal | null;
  today: IsoDate;
  /** Payment months after the current one (D21: 12 on the screens; up to 72 in simulations, D70). */
  horizonMonths?: number;
  /** Charges placed by card and cutoff, after the subscriptions (scenarios). */
  projectedCharges?: ProjectedCharge[];
  projectedBases?: ProjectedInterestBasis[];
};

/** A projected charge of a subscription (R4): its full value, or its installments when deferred (D35). */
export type SubscriptionChargePlan = { date: IsoDate; amount: Decimal; amountCop: Decimal | null; rows: InstallmentRow[] | null };

/**
 * Charges of a subscription from `from` to `to`, skipping the dates already charged for real (R7 dedupe). A deferred one is
 * a purchase in its installments with the card's purchase terms; dollars without TRM keep their amount and lack their COP.
 */
export function subscriptionChargePlans(card: ProjectionCard, subscription: ProjectionSubscription, from: IsoDate, to: IsoDate, fxRate: Decimal | null, realChargeKeys: Set<string>): SubscriptionChargePlan[] {
  return projectSubscriptionCharges({ ...subscription, cardArchived: card.archived }, from, to)
    .filter((date) => !realChargeKeys.has(`${subscription.id}:${date}`))
    .map((date) => {
      const count = subscription.installmentsCount ?? 1;
      const amountCop = subscription.currency === "USD" ? fxRate === null ? null : toCop(subscription.amount, "USD", fxRate) : subscription.amount;
      if (count === 1) return { date, amount: subscription.amount, amountCop, rows: null };
      const plan = buildInstallmentPlan({
        principal: subscription.amount, count, annualRateEa: card.purchaseRateEa ?? new Decimal(0), method: card.amortizationMethod ?? "fixed_principal",
        interestFree: false, currency: subscription.currency, fxRate: subscription.currency === "USD" ? fxRate ?? new Decimal(1) : undefined,
        cutoffDay: card.cutoffDay, purchaseDate: date, interestMode: card.interestMode,
      });
      return { date, amount: subscription.amount, amountCop, rows: plan.rows };
    });
}

/** The statement charges of a subscription charge: one subscription charge, or one installment per statement (D35). */
export function subscriptionProjectedCharges(card: ProjectionCard, subscription: ProjectionSubscription, plan: SubscriptionChargePlan, fxRate: Decimal | null): ProjectedCharge[] {
  const base = { cardId: card.id, categoryId: subscription.categoryId, currency: subscription.currency, subscriptionId: subscription.id, date: plan.date };
  if (!plan.rows) {
    return [{ ...base, id: `subscription:${subscription.id}:${plan.date}`, cutoffDate: statementCutoffFor(card.cutoffDay, plan.date), concept: "subscriptions", amount: plan.amount, amountCop: plan.amountCop }];
  }
  return plan.rows.map((row) => ({
    ...base, id: `subscription:${subscription.id}:${plan.date}:${row.number}`, cutoffDate: row.cutoffDate!, concept: "installments" as const, amount: row.total,
    amountCop: subscription.currency === "USD" && fxRate === null ? null : row.totalCop,
    interestBasis: {
      principal: row.principal, balanceAfter: row.balanceAfter, purchaseDate: plan.date, rateEa: card.purchaseRateEa ?? null, interestFree: false,
      currency: subscription.currency, fxRate: subscription.currency === "USD" ? fxRate ?? new Decimal(1) : null,
    },
  }));
}
export type ProjectedStatement = MonthStatement & { charges: MonthCharge[]; recordedUsd: Decimal; projectedUsd: Decimal; usdEquivalentCop: Decimal };

const CURRENCIES: Currency[] = ["COP", "USD"];
export function chargeCurrency(charge: MonthCharge): Currency {
  return charge.currency ?? "COP";
}
/** Amount of the charge in `currency`, or null when it is billed in the other one (D33). */
export function chargeAmountIn(charge: MonthCharge, currency: Currency): Decimal | null {
  if (chargeCurrency(charge) !== currency) return null;
  return charge.amount ?? charge.amountCop;
}
function totalIn(charges: MonthCharge[], currency: Currency): Decimal {
  return statementTotals(charges.flatMap((charge) => {
    const amount = chargeAmountIn(charge, currency);
    return amount === null ? [] : [{ concept: charge.concept, amountCop: amount }];
  })).total;
}

export function projectStatements(input: ProjectionInput): { statements: ProjectedStatement[]; hasLaterCommitments: boolean } {
  const currentMonth = monthKey(input.today);
  const lastMonth = monthKey(addMonths(`${currentMonth}-01`, input.horizonMonths ?? 12));
  const endDate = addDays(addMonths(`${lastMonth}-01`, 1), -1);
  const chargesByStatement = new Map<string, Array<MonthCharge & { amountCop: Decimal }>>();
  const realChargeKeys = new Set<string>();

  for (const movement of input.movements) {
    if (movement.subscriptionId) realChargeKeys.add(`${movement.subscriptionId}:${movement.date}`);
    const item = statementItemsFromMovements([movement], [])[0];
    if (!item) continue;
    const charges = chargesByStatement.get(movement.statementId) ?? [];
    charges.push({ id: movement.id, origin: "real", concept: item.concept, categoryId: movement.categoryId,
      amountCop: item.amountCop, amount: movement.amount ?? item.amountCop, currency: movement.currency ?? "COP", fxRate: movement.fxRate,
      subscriptionId: movement.subscriptionId ?? undefined, date: movement.date, transactionId: movement.id });
    chargesByStatement.set(movement.statementId, charges);
  }
  const interestBasis = new Map<string, BalanceInterestInstallment[]>();
  for (const installment of input.installments) {
    const charges = chargesByStatement.get(installment.statementId) ?? [];
    charges.push({ id: installment.id, origin: "real", concept: "installments", categoryId: installment.categoryId, amountCop: installment.totalCop,
      amount: installment.total ?? installment.totalCop, currency: installment.currency ?? "COP", transactionId: installment.transactionId });
    chargesByStatement.set(installment.statementId, charges);
    if (installment.interestBasis) interestBasis.set(installment.statementId, [...interestBasis.get(installment.statementId) ?? [], installment.interestBasis]);
  }
  const interestModes = new Map(input.cards.map((card) => [card.id, card.interestMode]));
  const savedById = new Map(input.statements.map((s) => [s.id, s]));
  for (const prepayment of input.prepaymentBases ?? []) {
    const s = savedById.get(prepayment.statementId);
    if (!s) continue;
    const weight = prepaymentInterestWeight(s.periodStart, s.cutoffDate, prepayment.date);
    interestBasis.set(s.id, [...interestBasis.get(s.id) ?? [], { ...prepayment.basis, weight }]);
  }

  const result: ProjectedStatement[] = input.statements.filter((s) => paymentMonth(s.dueDate) <= lastMonth).map((s) => {
    const charges = chargesByStatement.get(s.id) ?? [];
    // D32: without a real interest charge in a currency, on-balance statements carry the R8 estimate in their calculated
    // total. A currency reconciled with the bank (D39) already has its real interest, even when it is zero.
    if (interestModes.get(s.cardId) === "on_balance") {
      const estimate = estimateBalanceInterest(interestBasis.get(s.id) ?? [], s.periodStart);
      for (const currency of CURRENCIES) {
        const known = s.reconciledByCurrency?.[currency] || charges.some((charge) => charge.concept === "interest" && chargeCurrency(charge) === currency);
        if (!known && estimate.byCurrency[currency].gt(0)) charges.push({ id: `interest:${s.id}:${currency}`, origin: "real", concept: "interest", categoryId: null,
          amount: estimate.byCurrency[currency], currency, amountCop: estimate.copByCurrency[currency], estimated: true });
      }
    }
    const recordedTotal = totalIn(charges, "COP");
    const recordedUsd = totalIn(charges, "USD");
    const paidByCurrency = { COP: s.paidByCurrency?.COP ?? s.paidAt, USD: s.paidByCurrency?.USD ?? s.paidAt };
    const currencies = CURRENCIES.filter((currency) => charges.some((charge) => charge.concept !== "payments" && chargeCurrency(charge) === currency));
    const statement: ProjectedStatement = {
      id: s.id, cardId: s.cardId, periodStart: s.periodStart, cutoffDate: s.cutoffDate, dueDate: s.dueDate,
      origin: "real", paidAt: statementPaidAt(paidByCurrency, currencies), paidByCurrency,
      recordedTotal, projectedTotal: new Decimal(0), recordedUsd, projectedUsd: new Decimal(0),
      usdEquivalentCop: statementTotals(charges.filter((charge) => chargeCurrency(charge) === "USD").map((charge) => ({ concept: charge.concept, amountCop: charge.amountCop }))).total,
      unconvertedCharges: [], charges,
    };
    // D56: once paid with pesos, the paid part of the dollars counts at the pesos actually paid; the rest keeps its reference.
    if (s.usdPaidWithPesos?.length) statement.usdEquivalentCop = paidUsdEquivalent({ totalUsd: recordedUsd, referenceCop: statement.usdEquivalentCop, payments: s.usdPaidWithPesos });
    if (s.pendingPrincipal) statement.debt = { COP: recordedTotal.plus(s.pendingPrincipal.COP ?? 0), USD: recordedUsd.plus(s.pendingPrincipal.USD ?? 0) };
    return statement;
  });
  const hasLaterCommitments = input.statements.some((s) => paymentMonth(s.dueDate) > lastMonth);
  const byCutoff = new Map(result.map((s) => [`${s.cardId}:${s.cutoffDate}`, s]));
  const savedCutoffs = new Set(input.statements.map((s) => `${s.cardId}:${s.cutoffDate}`));

  function getStatement(card: ProjectionCard, date: IsoDate): ProjectedStatement | null {
    const period = statementPeriod(card, date);
    const key = `${card.id}:${period.cutoffDate}`;
    const existing = byCutoff.get(key);
    if (existing) return paymentMonth(existing.dueDate) >= currentMonth && paymentMonth(existing.dueDate) <= lastMonth ? existing : null;
    if (savedCutoffs.has(key)) return null;
    const dueMonth = paymentMonth(period.dueDate);
    if (dueMonth < currentMonth || dueMonth > lastMonth) return null;
    const statement: ProjectedStatement = {
      cardId: card.id, origin: "virtual", ...period, paidAt: null,
      recordedTotal: new Decimal(0), projectedTotal: new Decimal(0), recordedUsd: new Decimal(0), projectedUsd: new Decimal(0),
      usdEquivalentCop: new Decimal(0), unconvertedCharges: [], charges: [],
    };
    byCutoff.set(key, statement);
    result.push(statement);
    if (card.handlingFee.gt(0)) {
      statement.projectedTotal = statement.projectedTotal.plus(card.handlingFee);
      statement.charges.push({ id: `handling:${key}`, origin: "projected", concept: "handling_fees", categoryId: null, amountCop: card.handlingFee, amount: card.handlingFee, currency: "COP" });
    }
    return statement;
  }

  const projectedInterestBasis = new Map<ProjectedStatement, BalanceInterestInstallment[]>();
  const cardsById = new Map(input.cards.map((card) => [card.id, card]));
  function cardOf(cardId: string): ProjectionCard {
    const card = cardsById.get(cardId);
    if (!card) throw new Error("Un cargo previsto no tiene tarjeta.");
    return card;
  }
  function addBasis(statement: ProjectedStatement, basis: BalanceInterestInstallment) {
    if (interestModes.get(statement.cardId) !== "on_balance") return;
    projectedInterestBasis.set(statement, [...projectedInterestBasis.get(statement) ?? [], basis]);
  }
  /** Adds a projected charge to the statement of its cutoff; dollars stay in dollars and only lack their COP reference without TRM (D33). */
  function addProjected(card: ProjectionCard, charge: ProjectedCharge) {
    const statement = getStatement(card, charge.cutoffDate);
    if (!statement) return;
    statement.charges.push({ id: charge.id, origin: "projected", concept: charge.concept, categoryId: charge.categoryId, amountCop: charge.amountCop,
      amount: charge.amount, currency: charge.currency, fxRate: charge.currency === "USD" ? charge.fxRate ?? input.fxRate : null,
      subscriptionId: charge.subscriptionId, date: charge.date, transactionId: charge.transactionId, ...(charge.habitual ? { habitual: true } : {}) });
    if (charge.currency === "COP") statement.projectedTotal = statement.projectedTotal.plus(charge.amount);
    else {
      statement.projectedUsd = statement.projectedUsd.plus(charge.amount);
      if (charge.amountCop) statement.usdEquivalentCop = statement.usdEquivalentCop.plus(charge.amountCop);
      else statement.unconvertedCharges.push({ subscriptionId: charge.subscriptionId ?? charge.id, date: charge.date ?? charge.cutoffDate, amountUsd: charge.amount });
    }
    if (charge.interestBasis) addBasis(statement, charge.interestBasis);
  }

  for (const card of input.cards) {
    if (card.archived) continue;
    if (card.handlingFee.gt(0)) {
      let cutoff = statementPeriod(card, input.today).cutoffDate;
      while (cutoff <= endDate) {
        getStatement(card, cutoff);
        cutoff = shiftStatement(card.cutoffDay, cutoff, 1);
      }
    }
    // D35: a deferred charge adds one installment to each following statement within the horizon, never its full value.
    for (const subscription of input.subscriptions.filter((s) => s.cardId === card.id)) {
      for (const plan of subscriptionChargePlans(card, subscription, input.today, endDate, input.fxRate, realChargeKeys)) {
        for (const charge of subscriptionProjectedCharges(card, subscription, plan, input.fxRate)) addProjected(card, charge);
      }
    }
  }
  for (const charge of input.projectedCharges ?? []) addProjected(cardOf(charge.cardId), charge);
  for (const item of input.projectedBases ?? []) {
    const statement = getStatement(cardOf(item.cardId), item.cutoffDate);
    if (statement) addBasis(statement, item.basis);
  }
  // D32: projected installments of on-balance cards carry their interest as an estimate, unless the real interest is registered.
  for (const [statement, bases] of projectedInterestBasis) {
    if (statement.charges.some((charge) => charge.concept === "interest" && !charge.estimated)) continue;
    const estimate = estimateBalanceInterest(bases, statement.periodStart!);
    for (const currency of CURRENCIES) {
      const amount = estimate.byCurrency[currency];
      if (amount.isZero()) continue;
      const amountCop = currency === "USD" && input.fxRate === null ? null : estimate.copByCurrency[currency];
      statement.charges.push({ id: `interest:projected:${statement.cardId}:${statement.cutoffDate}:${currency}`, origin: "projected", concept: "interest",
        categoryId: null, amount, currency, amountCop, estimated: true });
      if (currency === "COP") statement.projectedTotal = statement.projectedTotal.plus(amount);
      else {
        statement.projectedUsd = statement.projectedUsd.plus(amount);
        if (amountCop) statement.usdEquivalentCop = statement.usdEquivalentCop.plus(amountCop);
      }
    }
  }
  return { statements: result, hasLaterCommitments };
}

export type MonthStatus = "overdue" | "pending" | "open" | "estimated" | "paid";

/** D65: state of a month from its statements, by priority. Projected charges in a real statement do not change it. */
export function monthStatus(statements: Array<Pick<MonthStatement, "origin" | "cutoffDate" | "dueDate" | "paidAt">>, today: IsoDate): MonthStatus | null {
  if (!statements.length) return null;
  const real = statements.filter((statement) => statement.origin === "real");
  const cut = (statement: Pick<MonthStatement, "cutoffDate">) => compareIsoDates(statement.cutoffDate, today) < 0;
  if (real.some((statement) => !statement.paidAt && compareIsoDates(statement.dueDate, today) < 0)) return "overdue";
  if (real.some((statement) => !statement.paidAt && cut(statement))) return "pending";
  if (real.some((statement) => !cut(statement))) return "open";
  if (real.length < statements.length) return "estimated";
  return "paid";
}

export type PaymentMonthSummary = {
  month: string;
  kind: "past" | "current" | "future";
  /**
   * D65: read from the month's statements, whatever the month: overdue (real, unpaid, due before today), pending ("Por
   * pagar": real, cut and unpaid), open (real, not cut yet), estimated (virtual), paid (all real, cut and marked). Null only
   * for the current month without statements ("Sin extractos").
   */
  status: MonthStatus | null;
  statements: MonthStatement[];
  /** Pesos to pay in the month (D33); dollars go apart in `totalUsd`. */
  total: Decimal;
  billed: Decimal;
  openRecorded: Decimal;
  projected: Decimal;
  pendingConfirmation: Decimal;
  totalUsd: Decimal;
  /** Dollar part of `totalUsd` that is still projected. */
  projectedUsd: Decimal;
  pendingConfirmationUsd: Decimal;
  /** COP reference for the dollar charges, complete only when `complete`. */
  usdEquivalentCop: Decimal;
  /** Total debt of the month's real statements per currency (R8), secondary data; null without real statements. */
  debt: Record<Currency, Decimal> | null;
  /** False when some dollar projection lacks TRM: only the COP reference is incomplete (D33). */
  complete: boolean;
  unconvertedCharges: UnconvertedCharge[];
  hasOpenStatements: boolean;
  hasProjection: boolean;
  cards: MonthCardSummary[];
  canUseProportionalBar: boolean;
};

export type MonthCardSummary = {
  cardId: string;
  total: Decimal;
  totalUsd: Decimal;
  complete: boolean;
  statements: Array<{ statement: MonthStatement; status: "virtual" | "paid" | "overdue" | "pending" }>;
};

/** Calculated total of real statements already marked as paid (D26); not a payment balance. */
export function confirmedPaymentTotal(month: PaymentMonthSummary): Decimal {
  return month.statements.reduce((sum, statement) =>
    statement.origin === "real" && currencyPaidAt(statement, "COP") ? sum.plus(statement.recordedTotal) : sum, new Decimal(0));
}

/** "Aún puede crecer" (D19): recorded in open statements plus known projected charges. */
export function monthOpenGrowth(month: PaymentMonthSummary): Decimal {
  return month.openRecorded.plus(month.projected);
}

export function cardCompositionPercentages(month: PaymentMonthSummary): Array<{ cardId: string; percent: number }> | null {
  if (!month.canUseProportionalBar) return null;
  const shares = month.cards.map((card, index) => {
    const exact = card.total.div(month.total).times(100);
    const rounded = exact.floor();
    return { cardId: card.cardId, index, percent: rounded.toNumber(), remainder: exact.minus(rounded) };
  });
  const remaining = 100 - shares.reduce((sum, item) => sum + item.percent, 0);
  const byRemainder = [...shares].sort((a, b) => b.remainder.comparedTo(a.remainder) || a.index - b.index);
  for (const item of byRemainder.slice(0, remaining)) item.percent += 1;
  return shares.map(({ cardId, percent }) => ({ cardId, percent }));
}

export function buildMonths(statements: MonthStatement[], today: IsoDate): PaymentMonthSummary[] {
  const currentMonth = monthKey(today);
  const groups = new Map<string, MonthStatement[]>([[currentMonth, []]]);
  for (const statement of statements) {
    const month = paymentMonth(statement.dueDate);
    const group = groups.get(month) ?? [];
    group.push(statement);
    groups.set(month, group);
  }

  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([month, group]) => {
    const kind = month < currentMonth ? "past" : month > currentMonth ? "future" : "current";
    let billed = new Decimal(0);
    let openRecorded = new Decimal(0);
    let projected = new Decimal(0);
    let pendingConfirmation = new Decimal(0);
    let totalUsd = new Decimal(0);
    let pendingConfirmationUsd = new Decimal(0);
    let projectedUsd = new Decimal(0);
    let usdEquivalentCop = new Decimal(0);
    const debt = { COP: new Decimal(0), USD: new Decimal(0) };
    let hasDebt = false;
    let hasProjection = false;
    const unconvertedCharges: UnconvertedCharge[] = [];
    const cards = new Map<string, MonthCardSummary>();

    for (const statement of group) {
      const card = cards.get(statement.cardId) ?? { cardId: statement.cardId, total: new Decimal(0), totalUsd: new Decimal(0), complete: true, statements: [] };
      const status = statement.origin === "virtual" ? "virtual" : statement.paidAt ? "paid"
        : compareIsoDates(statement.dueDate, today) < 0 ? "overdue" : "pending";
      card.statements.push({ statement, status });
      if (statement.origin === "real") card.total = card.total.plus(statement.recordedTotal);
      card.total = card.total.plus(statement.projectedTotal);
      card.totalUsd = card.totalUsd.plus(statementUsdTotal(statement));
      totalUsd = totalUsd.plus(statementUsdTotal(statement));
      projectedUsd = projectedUsd.plus(statement.projectedUsd ?? 0);
      usdEquivalentCop = usdEquivalentCop.plus(statement.usdEquivalentCop ?? 0);
      card.complete = card.complete && statement.unconvertedCharges.length === 0;
      cards.set(statement.cardId, card);
      if (statement.origin === "real") {
        if (compareIsoDates(statement.cutoffDate, today) < 0) billed = billed.plus(statement.recordedTotal);
        else openRecorded = openRecorded.plus(statement.recordedTotal);
        if (!currencyPaidAt(statement, "COP")) pendingConfirmation = pendingConfirmation.plus(statement.recordedTotal);
        if (!currencyPaidAt(statement, "USD")) pendingConfirmationUsd = pendingConfirmationUsd.plus(statement.recordedUsd ?? 0);
        if (statement.debt) {
          hasDebt = true;
          debt.COP = debt.COP.plus(statement.debt.COP);
          debt.USD = debt.USD.plus(statement.debt.USD);
        }
      }
      projected = projected.plus(statement.projectedTotal);
      unconvertedCharges.push(...statement.unconvertedCharges);
      if (statement.origin === "virtual" || !statement.projectedTotal.isZero() || statement.unconvertedCharges.length > 0
        || statement.charges?.some((charge) => charge.origin === "projected")) hasProjection = true;
    }

    return {
      month, kind, status: monthStatus(group, today), statements: group,
      total: billed.plus(openRecorded).plus(projected),
      billed, openRecorded, projected, pendingConfirmation, totalUsd, projectedUsd, pendingConfirmationUsd, usdEquivalentCop, debt: hasDebt ? debt : null,
      complete: unconvertedCharges.length === 0, unconvertedCharges,
      hasOpenStatements: group.some((statement) => compareIsoDates(statement.cutoffDate, today) >= 0),
      hasProjection, cards: [...cards.values()],
      canUseProportionalBar: billed.plus(openRecorded).plus(projected).gt(0) && [...cards.values()].every((card) => card.total.gte(0)),
    };
  });
}

/** Breakdown of the month's charges in one currency (D28, D33): pesos by default, dollars apart. */
export function monthBreakdown(statements: MonthStatement[], currency: Currency = "COP") {
  const names: StatementConcept[] = ["single_purchases", "installments", "subscriptions", "cash_advances", "interest", "handling_fees", "insurance", "adjustments", "refunds", "payments"];
  const concepts = Object.fromEntries(names.map((name) => [name, new Decimal(0)])) as Record<StatementConcept, Decimal>;
  const categories = new Map<string | null, Decimal>();
  let total = new Decimal(0);
  let payments = new Decimal(0);
  let estimatedInterest = false;
  for (const statement of statements) {
    for (const charge of statement.charges ?? []) {
      const value = chargeAmountIn(charge, currency);
      if (value === null) continue;
      if (charge.estimated) estimatedInterest = true;
      if (charge.concept === "payments") {
        payments = payments.plus(value);
        concepts.payments = concepts.payments.plus(value);
        continue;
      }
      const amount = charge.concept === "refunds" ? value.negated() : value;
      concepts[charge.concept] = concepts[charge.concept].plus(amount);
      categories.set(charge.categoryId, (categories.get(charge.categoryId) ?? new Decimal(0)).plus(amount));
      total = total.plus(amount);
    }
  }
  return { concepts, categories, total, payments, estimatedInterest };
}

export function overdueStatements(statements: MonthStatement[], today: IsoDate) {
  const months = new Map<string, MonthStatement[]>();
  let total = new Decimal(0);
  let totalUsd = new Decimal(0);
  for (const statement of statements) {
    const month = paymentMonth(statement.dueDate);
    if (statement.origin !== "real" || statement.paidAt || month >= monthKey(today) || compareIsoDates(statement.dueDate, today) >= 0) continue;
    const group = months.get(month) ?? [];
    group.push(statement);
    months.set(month, group);
    if (!currencyPaidAt(statement, "COP")) total = total.plus(statement.recordedTotal);
    if (!currencyPaidAt(statement, "USD")) totalUsd = totalUsd.plus(statement.recordedUsd ?? 0);
  }
  return { months, total, totalUsd };
}

/**
 * D29, D65: compares two consecutive payment months only when both have statements, all real and cut, without projections,
 * also after the current month.
 */
export function monthComparison(current: PaymentMonthSummary | undefined, previous: PaymentMonthSummary | undefined) {
  if (!current || !previous
    || current.statements.length === 0 || previous.statements.length === 0
    || current.hasOpenStatements || previous.hasOpenStatements || current.hasProjection || previous.hasProjection
    || monthKey(addMonths(`${current.month}-01`, -1)) !== previous.month) {
    return { kind: "unavailable" as const };
  }
  // D33: pesos and dollars are compared separately; a missing TRM no longer blocks the comparison.
  const usd = current.totalUsd.isZero() && previous.totalUsd.isZero() ? null : compareMonths(current.totalUsd, previous.totalUsd);
  return { kind: "comparable" as const, ...compareMonths(current.total, previous.total), usd };
}

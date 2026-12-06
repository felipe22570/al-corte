/**
 * Fictitious account for the assistant (D87): no data of the owner. It is built the way the RPCs store the data, so the
 * scenario engine, the screens and the evals read exactly the same account.
 *
 * Today is Wednesday 20 January 2027.
 * - Card A (on balance, cutoff 15, payment 2): in-progress fridge (installment 5 of 10), laptop in 12 with a prepayment
 *   of $600.000 that shortened it to 10, course in dollars in 36, cash advance in 4 with its fee, monthly streaming and
 *   an AI tool in dollars deferred to 36 installments.
 * - Card B (per installment, cutoff 31, payment 5): trip in 6 installments, annual antivirus, paused gym and a refund.
 * - Card C (archived, per installment, cutoff 10, payment 25): furniture in 12 installments with balance left.
 */
import Decimal from "decimal.js";
import type { AssistantAccount } from "@/lib/assistant/account";
import { statementPaidAt } from "../../balances";
import type { IsoDate } from "../../dates";
import type { InstallmentRow } from "../../installments";
import type { Currency } from "../../money";
import type { PrepaymentBasis } from "../../months";
import { applyPrepayment, type PaymentKind, type PrepaymentEffect } from "../../payments";
import { monthlyRateFromEA } from "../../rates";
import type { ScenarioCard, ScenarioInput, ScenarioMovement, ScenarioStatement, ScenarioSubscription, ScenarioTarget } from "../../scenarios";
import { statementCutoffFor, statementPeriod } from "../../statements";
import { buildTransactionPlan, type TransactionInProgress } from "../../transaction-plan";

export const ASSISTANT_TODAY = "2027-01-20";
export const ASSISTANT_FX_RATE = new Decimal("4200");

/** Monthly rates of exactly 2 %, 1.5 %, 2.5 % and 1.8 % (R2: i = (1 + EA)^(1/12) − 1). */
export const RATES = {
  twoPercent: new Decimal("0.268241794562545318301696"),
  onePointFive: new Decimal("0.195618171461535251632836"),
  twoPointFive: new Decimal("0.344888824246298437223358"),
  onePointEight: new Decimal("0.238720531575527997291378"),
};

export const CATEGORIES = {
  market: "cat-mercado", restaurants: "cat-restaurantes", technology: "cat-tecnologia", home: "cat-hogar",
  travel: "cat-viajes", subscriptions: "cat-suscripciones", education: "cat-educacion",
};

type PurchaseOptions = {
  id: string; cardId: string; type?: "purchase" | "cash_advance"; date: IsoDate; amount: string; currency?: Currency; fxRate?: string;
  installments: number; categoryId?: string | null; interestFree?: boolean; inProgress?: TransactionInProgress;
  source?: ScenarioMovement["source"]; subscriptionId?: string; advanceFee?: string;
};

export class AccountBuilder {
  private cards = new Map<string, ScenarioCard>();
  private statements = new Map<string, ScenarioStatement>();
  private movements: ScenarioMovement[] = [];
  private targets: ScenarioTarget[] = [];
  private bases: PrepaymentBasis[] = [];
  private subscriptions: ScenarioSubscription[] = [];
  private paymentKinds: Record<string, PaymentKind> = {};
  private prepaymentRecords: AssistantAccount["prepayments"] = [];

  constructor(private today: IsoDate, private fxRate: Decimal | null) {}

  card(card: ScenarioCard) {
    this.cards.set(card.id, card);
    return this;
  }

  private cardOf(cardId: string) {
    const card = this.cards.get(cardId);
    if (!card) throw new Error(`Tarjeta desconocida: ${cardId}`);
    return card;
  }

  /** ensure_statement: creates the statement of a cutoff with its handling fee (D1). */
  statement(cardId: string, cutoffDate: IsoDate): ScenarioStatement {
    const key = `${cardId}:${cutoffDate}`;
    const existing = this.statements.get(key);
    if (existing) return existing;
    const card = this.cardOf(cardId);
    const period = statementPeriod(card, cutoffDate);
    if (period.cutoffDate !== cutoffDate) throw new Error(`Corte inválido: ${key}`);
    const statement: ScenarioStatement = { id: `st:${key}`, cardId, ...period, paidAt: null, paidByCurrency: { COP: null, USD: null } };
    this.statements.set(key, statement);
    if (card.handlingFee.gt(0)) {
      this.movements.push({
        id: `handling:${key}`, cardId, statementId: statement.id, type: "handling_fee", date: cutoffDate, amount: card.handlingFee, currency: "COP",
        amountCop: card.handlingFee, fxRate: null, installmentsCount: 1, source: "system", categoryId: null, subscriptionId: null,
      });
    }
    return statement;
  }

  private statementOfDate(cardId: string, date: IsoDate) {
    return this.statement(cardId, statementCutoffFor(this.cardOf(cardId).cutoffDay, date));
  }

  /** register_transaction: a purchase or advance with its installments, statements and advance fee. */
  purchase(options: PurchaseOptions) {
    const card = this.cardOf(options.cardId);
    const type = options.type ?? "purchase";
    const currency = options.currency ?? "COP";
    const plan = buildTransactionPlan({
      cardId: card.id, type, date: options.date, amount: options.amount, currency, fxRate: options.fxRate ?? null,
      installmentsCount: options.installments, interestFree: options.interestFree ?? false, categoryId: options.categoryId ?? null,
      merchant: options.id, note: "", advanceFee: options.advanceFee ?? null, inProgress: options.inProgress ?? null,
    }, {
      id: card.id, cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, purchaseRateEa: card.purchaseRateEa.toString(),
      advanceRateEa: card.advanceRateEa.toString(), advanceFee: card.advanceFee.toString(), amortizationMethod: card.amortizationMethod, interestMode: card.interestMode,
    });
    const statement = this.statement(card.id, plan.firstCutoff);
    const { payload } = plan;
    const count = payload.installments_count;
    this.movements.push({
      id: options.id, cardId: card.id, statementId: statement.id, type, date: options.date, amount: new Decimal(payload.amount), currency,
      amountCop: new Decimal(payload.amount_cop), fxRate: payload.fx_rate === null ? null : new Decimal(payload.fx_rate), installmentsCount: count,
      source: options.source ?? "manual", categoryId: payload.category_id, subscriptionId: options.subscriptionId ?? null,
    });
    const rows: InstallmentRow[] = count > 1 ? plan.rows : [];
    for (const row of rows) if (row.cutoffDate) this.statement(card.id, row.cutoffDate);
    const rateEa = payload.rate_ea_applied === null ? null : new Decimal(payload.rate_ea_applied);
    const monthlyRate = count === 1 || payload.interest_free || card.interestMode === "on_balance" || rateEa === null ? new Decimal(0) : monthlyRateFromEA(rateEa);
    this.targets.push({
      id: options.id, cardId: card.id, categoryId: payload.category_id, rateEa, type, date: options.date, currency, installmentsCount: count,
      interestFree: payload.interest_free, isInternational: payload.is_international, statementCutoff: plan.firstCutoff,
      terms: { amount: new Decimal(payload.amount), amountCop: new Decimal(payload.amount_cop), currency, fxRate: payload.fx_rate === null ? null : new Decimal(payload.fx_rate), method: card.amortizationMethod, monthlyRate },
      rows, prepayments: [],
    });
    if (type === "cash_advance" && new Decimal(payload.advance_fee).gt(0)) {
      const fee = new Decimal(payload.advance_fee);
      this.movements.push({
        id: `${options.id}:fee`, cardId: card.id, statementId: statement.id, type: "advance_fee", date: options.date, amount: fee, currency: "COP",
        amountCop: fee, fxRate: null, installmentsCount: 1, source: options.source ?? "manual", categoryId: null, subscriptionId: null,
      });
      this.targets.push({
        id: `${options.id}:fee`, cardId: card.id, categoryId: null, rateEa: null, type: "advance_fee", date: options.date, currency: "COP", installmentsCount: 1,
        interestFree: false, isInternational: false, statementCutoff: plan.firstCutoff,
        terms: { amount: fee, amountCop: fee, currency: "COP", fxRate: null, method: card.amortizationMethod, monthlyRate: new Decimal(0) }, rows: [], prepayments: [],
      });
    }
    return this;
  }

  /** A single charge that is not a purchase: interest, insurance, refund or adjustment. */
  charge(options: { id: string; cardId: string; date: IsoDate; type: "interest" | "insurance" | "refund" | "adjustment"; amount: string; currency?: Currency; fxRate?: string; categoryId?: string | null }) {
    const statement = this.statementOfDate(options.cardId, options.date);
    const currency = options.currency ?? "COP";
    const amount = new Decimal(options.amount);
    const fxRate = options.fxRate ? new Decimal(options.fxRate) : null;
    this.movements.push({
      id: options.id, cardId: options.cardId, statementId: statement.id, type: options.type, date: options.date, amount, currency,
      amountCop: fxRate ? amount.times(fxRate).toDecimalPlaces(2) : amount, fxRate, installmentsCount: 1, source: "manual",
      categoryId: options.categoryId ?? null, subscriptionId: null,
    });
    return this;
  }

  /** register_payment: the payment in the statement of its date, covering `paidCutoff`, with directed prepayments. */
  payment(options: { id: string; cardId: string; date: IsoDate; amount: string; currency?: Currency; fxRate?: string; paidCutoff: IsoDate; kind?: PaymentKind; prepayments?: Array<{ targetId: string; amount: string; effect?: PrepaymentEffect }> }) {
    const card = this.cardOf(options.cardId);
    const statement = this.statementOfDate(card.id, options.date);
    const paid = this.statement(card.id, options.paidCutoff);
    const currency = options.currency ?? "COP";
    const amount = new Decimal(options.amount);
    const fxRate = options.fxRate ? new Decimal(options.fxRate) : null;
    this.movements.push({
      id: options.id, cardId: card.id, statementId: statement.id, type: "payment", date: options.date, amount, currency,
      amountCop: fxRate ? amount.times(fxRate).toDecimalPlaces(2) : amount, fxRate, installmentsCount: 1, source: "manual",
      categoryId: null, subscriptionId: null, paidStatementId: paid.id,
    });
    this.paymentKinds[options.id] = options.kind ?? "other";
    for (const prepayment of options.prepayments ?? []) {
      const target = this.targets.find((item) => item.id === prepayment.targetId);
      if (!target) throw new Error(`Compra desconocida: ${prepayment.targetId}`);
      const value = new Decimal(prepayment.amount);
      const applied = applyPrepayment({ target, amount: value, date: options.date, effect: prepayment.effect ?? "reduce_term" });
      target.prepayments.push({ amount: value, amountCop: applied.amountCop, date: options.date });
      this.prepaymentRecords.push({ paymentId: options.id, transactionId: target.id, amount: value, effect: prepayment.effect ?? "reduce_term", assumed: false });
      if (applied.rows) {
        target.rows = target.rows.filter((row) => row.number < applied.replacedFromNumber!).concat(applied.rows);
        for (const row of applied.rows) this.statement(card.id, row.cutoffDate!);
      }
      if (card.interestMode === "on_balance" && target.installmentsCount > 1) {
        this.bases.push({ statementId: statement.id, date: options.date, basis: {
          principal: value, balanceAfter: new Decimal(0), purchaseDate: target.date, rateEa: target.rateEa, interestFree: target.interestFree,
          currency: target.currency, fxRate: target.terms.fxRate,
        } });
      }
    }
    return this;
  }

  markPaid(cardId: string, cutoffDate: IsoDate, currency: Currency, at: string) {
    const statement = this.statement(cardId, cutoffDate);
    statement.paidByCurrency = { ...statement.paidByCurrency, [currency]: at };
    return this;
  }

  subscription(subscription: ScenarioSubscription) {
    this.subscriptions.push(subscription);
    return this;
  }

  /** What a payment recorded besides the engine's data: its kind (D37) and its prepayments (R9). */
  paymentDetails() {
    return { paymentKinds: { ...this.paymentKinds }, prepayments: [...this.prepaymentRecords] };
  }

  build(): ScenarioInput {
    const statements = [...this.statements.values()].map((statement) => {
      // D33: a statement is paid once every currency with movements or installments is marked.
      const currencies = (["COP", "USD"] as const).filter((currency) =>
        this.movements.some((movement) => movement.statementId === statement.id && movement.currency === currency)
        || this.targets.some((target) => target.currency === currency && target.cardId === statement.cardId && target.rows.some((row) => row.cutoffDate === statement.cutoffDate)));
      return { ...statement, paidAt: statementPaidAt(statement.paidByCurrency ?? {}, [...currencies]) };
    });
    return {
      today: this.today, fxRate: this.fxRate, cards: [...this.cards.values()], statements,
      movements: this.movements.map((movement) => ({ ...movement })),
      targets: this.targets.map((target) => ({ ...target, rows: [...target.rows], prepayments: [...target.prepayments] })),
      prepaymentBases: [...this.bases], subscriptions: this.subscriptions.map((subscription) => ({ ...subscription })),
    };
  }
}

export const CARD_A: ScenarioCard = {
  id: "card-a", archived: false, cutoffDay: 15, paymentDay: 2, creditLimit: new Decimal("8000000"),
  purchaseRateEa: RATES.twoPercent, advanceRateEa: RATES.twoPointFive, advanceFee: new Decimal("30000"), handlingFee: new Decimal("30000"),
  amortizationMethod: "fixed_principal", interestMode: "on_balance", allocationRule: "bancolombia_priority", usdDefaultInstallments: 36,
};
export const CARD_B: ScenarioCard = {
  id: "card-b", archived: false, cutoffDay: 31, paymentDay: 5, creditLimit: new Decimal("5000000"),
  purchaseRateEa: RATES.onePointFive, advanceRateEa: RATES.twoPointFive, advanceFee: new Decimal("20000"), handlingFee: new Decimal("0"),
  amortizationMethod: "fixed_principal", interestMode: "per_installment", allocationRule: "oldest_first", usdDefaultInstallments: 1,
};
export const CARD_C: ScenarioCard = {
  id: "card-c", archived: true, cutoffDay: 10, paymentDay: 25, creditLimit: new Decimal("2000000"),
  purchaseRateEa: RATES.onePointEight, advanceRateEa: RATES.twoPointFive, advanceFee: new Decimal("0"), handlingFee: new Decimal("0"),
  amortizationMethod: "fixed_principal", interestMode: "per_installment", allocationRule: "oldest_first", usdDefaultInstallments: 1,
};

/** Builds the account; `fxRate` can be removed to test a missing TRM. */
export function assistantAccount(options: { fxRate?: Decimal | null } = {}): ScenarioInput {
  return assistantBuilder(options).build();
}

function assistantBuilder(options: { fxRate?: Decimal | null }): AccountBuilder {
  const builder = new AccountBuilder(ASSISTANT_TODAY, options.fxRate === undefined ? ASSISTANT_FX_RATE : options.fxRate);
  builder.card(CARD_A).card(CARD_B).card(CARD_C);

  // Card A. Fridge bought before Al Corte: installment 5 of 10 billed on 15 October (D49), $200.000 each.
  builder.purchase({ id: "a-fridge", cardId: "card-a", date: "2026-06-10", amount: "2000000", installments: 10, categoryId: CATEGORIES.home,
    inProgress: { currentInstallment: 5, balanceAfter: null, trackedFromCutoff: "2026-10-15" } });
  builder.purchase({ id: "a-market-oct", cardId: "card-a", date: "2026-10-01", amount: "320000", installments: 1, categoryId: CATEGORIES.market });
  builder.purchase({ id: "a-stream-oct", cardId: "card-a", date: "2026-10-08", amount: "45900", installments: 1, categoryId: CATEGORIES.subscriptions, source: "subscription", subscriptionId: "sub-stream" });
  builder.charge({ id: "a-interest-oct", cardId: "card-a", date: "2026-10-15", type: "interest", amount: "24000" });
  builder.purchase({ id: "a-market-nov", cardId: "card-a", date: "2026-11-03", amount: "410000", installments: 1, categoryId: CATEGORIES.market });
  builder.purchase({ id: "a-stream-nov", cardId: "card-a", date: "2026-11-08", amount: "45900", installments: 1, categoryId: CATEGORIES.subscriptions, source: "subscription", subscriptionId: "sub-stream" });
  builder.charge({ id: "a-interest-nov", cardId: "card-a", date: "2026-11-15", type: "interest", amount: "20000" });
  // Laptop: $3.600.000 in 12 installments of $300.000, principal only (D32).
  builder.purchase({ id: "a-laptop", cardId: "card-a", date: "2026-11-20", amount: "3600000", installments: 12, categoryId: CATEGORIES.technology });
  builder.purchase({ id: "a-course", cardId: "card-a", date: "2026-12-01", amount: "120", currency: "USD", fxRate: "4000", installments: 36, categoryId: CATEGORIES.education });
  builder.purchase({ id: "a-market-dec", cardId: "card-a", date: "2026-12-04", amount: "380000", installments: 1, categoryId: CATEGORIES.market });
  builder.purchase({ id: "a-stream-dec", cardId: "card-a", date: "2026-12-08", amount: "45900", installments: 1, categoryId: CATEGORIES.subscriptions, source: "subscription", subscriptionId: "sub-stream" });
  builder.purchase({ id: "a-restaurant-dec", cardId: "card-a", date: "2026-12-10", amount: "95000", installments: 1, categoryId: CATEGORIES.restaurants });
  builder.purchase({ id: "a-ai-dec", cardId: "card-a", date: "2026-12-12", amount: "20", currency: "USD", fxRate: "4000", installments: 36, categoryId: CATEGORIES.subscriptions, source: "subscription", subscriptionId: "sub-ai" });
  builder.charge({ id: "a-interest-dec", cardId: "card-a", date: "2026-12-15", type: "interest", amount: "16000" });
  builder.purchase({ id: "a-market-dec2", cardId: "card-a", date: "2026-12-28", amount: "450000", installments: 1, categoryId: CATEGORIES.market });
  builder.purchase({ id: "a-advance", cardId: "card-a", type: "cash_advance", date: "2027-01-05", amount: "1000000", installments: 4 });
  builder.purchase({ id: "a-stream-jan", cardId: "card-a", date: "2027-01-08", amount: "45900", installments: 1, categoryId: CATEGORIES.subscriptions, source: "subscription", subscriptionId: "sub-stream" });
  builder.purchase({ id: "a-ai-jan", cardId: "card-a", date: "2027-01-12", amount: "20", currency: "USD", fxRate: "4100", installments: 36, categoryId: CATEGORIES.subscriptions, source: "subscription", subscriptionId: "sub-ai" });
  builder.purchase({ id: "a-market-jan", cardId: "card-a", date: "2027-01-17", amount: "120000", installments: 1, categoryId: CATEGORIES.market });
  // Payments: October and November statements in full; December with $600.000 more as a prepayment to the laptop.
  builder.payment({ id: "a-pay-oct", cardId: "card-a", date: "2026-11-01", amount: "619900", paidCutoff: "2026-10-15", kind: "total" }).markPaid("card-a", "2026-10-15", "COP", "2026-11-01");
  builder.payment({ id: "a-pay-nov", cardId: "card-a", date: "2026-12-01", amount: "705900", paidCutoff: "2026-11-15", kind: "minimum" }).markPaid("card-a", "2026-11-15", "COP", "2026-12-01");
  builder.payment({ id: "a-pay-dec", cardId: "card-a", date: "2026-12-28", amount: "1666900", paidCutoff: "2026-12-15",
    prepayments: [{ targetId: "a-laptop", amount: "600000" }] }).markPaid("card-a", "2026-12-15", "COP", "2026-12-28");
  builder.payment({ id: "a-pay-dec-usd", cardId: "card-a", date: "2026-12-28", amount: "4", currency: "USD", fxRate: "4150", paidCutoff: "2026-12-15", kind: "total" }).markPaid("card-a", "2026-12-15", "USD", "2026-12-28");
  builder.subscription({ id: "sub-stream", name: "Streaming", cardId: "card-a", categoryId: CATEGORIES.subscriptions, amount: new Decimal("45900"), currency: "COP",
    frequency: "monthly", billingDay: 8, startDate: "2026-09-08", status: "active", installmentsCount: 1 });
  builder.subscription({ id: "sub-ai", name: "Asistente IA", cardId: "card-a", categoryId: CATEGORIES.subscriptions, amount: new Decimal("20"), currency: "USD",
    frequency: "monthly", billingDay: 12, startDate: "2026-12-12", status: "active", installmentsCount: 36 });

  // Card B. Trip: $1.200.000 in 6 installments at 1,5 % M.V., interest in each installment.
  builder.purchase({ id: "b-restaurant-nov", cardId: "card-b", date: "2026-11-15", amount: "150000", installments: 1, categoryId: CATEGORIES.restaurants });
  builder.purchase({ id: "b-market-dec", cardId: "card-b", date: "2026-12-05", amount: "210000", installments: 1, categoryId: CATEGORIES.market });
  builder.purchase({ id: "b-trip", cardId: "card-b", date: "2026-12-20", amount: "1200000", installments: 6, categoryId: CATEGORIES.travel });
  builder.purchase({ id: "b-restaurant-jan", cardId: "card-b", date: "2027-01-10", amount: "88000", installments: 1, categoryId: CATEGORIES.restaurants });
  builder.charge({ id: "b-refund-jan", cardId: "card-b", date: "2027-01-12", type: "refund", amount: "30000", categoryId: CATEGORIES.restaurants });
  builder.payment({ id: "b-pay-nov", cardId: "card-b", date: "2026-12-05", amount: "150000", paidCutoff: "2026-11-30" }).markPaid("card-b", "2026-11-30", "COP", "2026-12-05");
  builder.payment({ id: "b-pay-dec", cardId: "card-b", date: "2027-01-05", amount: "428000", paidCutoff: "2026-12-31" }).markPaid("card-b", "2026-12-31", "COP", "2027-01-05");
  builder.subscription({ id: "sub-antivirus", name: "Antivirus", cardId: "card-b", categoryId: CATEGORIES.subscriptions, amount: new Decimal("119900"), currency: "COP",
    frequency: "yearly", billingDay: 3, startDate: "2026-03-03", status: "active", installmentsCount: 1 });
  builder.subscription({ id: "sub-gym", name: "Gimnasio", cardId: "card-b", categoryId: null, amount: new Decimal("99000"), currency: "COP",
    frequency: "monthly", billingDay: 1, startDate: "2026-05-01", status: "paused", installmentsCount: 1 });

  // Card C, archived: furniture in 12 installments at 1,8 % M.V.; paid through the December statement.
  builder.purchase({ id: "c-furniture", cardId: "card-c", date: "2026-08-01", amount: "1200000", installments: 12, categoryId: CATEGORIES.home });
  const furniture = builder.build().targets.find((target) => target.id === "c-furniture")!;
  for (const row of furniture.rows.filter((item) => item.cutoffDate! <= "2026-12-10")) {
    const period = statementPeriod(CARD_C, row.cutoffDate!);
    builder.payment({ id: `c-pay-${row.number}`, cardId: "card-c", date: period.dueDate, amount: row.total.toFixed(2), paidCutoff: row.cutoffDate!, kind: "minimum" })
      .markPaid("card-c", row.cutoffDate!, "COP", period.dueDate);
  }
  return builder;
}

/** Merchants of the fictitious account, as the alerts and the owner would write them. */
const MERCHANTS: Record<string, string> = {
  "a-fridge": "Hogar Ficticio Nevera", "a-market-oct": "Mercado Ejemplo", "a-market-nov": "Mercado Ejemplo", "a-market-dec": "Mercado Ejemplo",
  "a-market-dec2": "Mercado Ejemplo", "a-market-jan": "Mercado Ejemplo", "a-stream-oct": "Streaming Demo", "a-stream-nov": "Streaming Demo",
  "a-stream-dec": "Streaming Demo", "a-stream-jan": "Streaming Demo", "a-laptop": "Tienda Tecnología Demo", "a-course": "Curso en Línea Demo",
  "a-restaurant-dec": "Restaurante Prueba", "a-ai-dec": "Asistente IA Demo", "a-ai-jan": "Asistente IA Demo", "a-advance": "Cajero Ficticio",
  "b-restaurant-nov": "Restaurante Prueba", "b-market-dec": "Mercado Ejemplo", "b-trip": "Aerolínea Ficticia", "b-restaurant-jan": "Café Ejemplo",
  "b-refund-jan": "Café Ejemplo", "c-furniture": "Muebles Demo",
};

/** The fictitious account as the assistant's tools read it (step 58), with the labels a real account has. */
export function assistantSnapshot(options: { fxRate?: Decimal | null } = {}): AssistantAccount {
  const builder = assistantBuilder(options);
  const data = builder.build();
  return {
    data,
    cards: [
      { id: "card-a", name: "Visa ficticia", bank: "Banco Ficticio", last4: "1111", color: "card-3" },
      { id: "card-b", name: "Mastercard ficticia", bank: "Banco Ficticio", last4: "2222", color: "card-2" },
      { id: "card-c", name: "Tarjeta archivada", bank: "Otro Banco", last4: "3333", color: "card-6" },
    ],
    categories: [
      { id: CATEGORIES.market, name: "Mercado" }, { id: CATEGORIES.restaurants, name: "Restaurantes" }, { id: CATEGORIES.technology, name: "Tecnología" },
      { id: CATEGORIES.home, name: "Hogar" }, { id: CATEGORIES.travel, name: "Viajes" }, { id: CATEGORIES.subscriptions, name: "Suscripciones" },
      { id: CATEGORIES.education, name: "Educación" },
    ],
    merchants: Object.fromEntries(data.movements.map((movement) => [movement.id, MERCHANTS[movement.id] ?? null])),
    bank: {},
    ...builder.paymentDetails(),
  };
}

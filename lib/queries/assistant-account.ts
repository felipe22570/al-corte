import Decimal from "decimal.js";
import type { AssistantAccount, AssistantDataSource } from "@/lib/assistant/account";
import { statementPaidAt } from "@/lib/domain/balances";
import type { IsoDate } from "@/lib/domain/dates";
import type { AmortizationMethod, InstallmentRow } from "@/lib/domain/installments";
import type { InterestMode } from "@/lib/domain/interest";
import type { Currency } from "@/lib/domain/money";
import type { PrepaymentBasis } from "@/lib/domain/months";
import type { AllocationRule, PaymentKind, PrepaymentEffect, PrepaymentTargetType } from "@/lib/domain/payments";
import { monthlyRateFromEA } from "@/lib/domain/rates";
import { statementReconciledAt } from "@/lib/domain/reconciliation";
import type { ScenarioMovement, ScenarioStatement, ScenarioTarget } from "@/lib/domain/scenarios";
import { fetchAllPages } from "@/lib/paginate";
import type { createClient } from "@/lib/supabase/server";
import { createSupabaseMonthSource } from "./supabase-months";

type Client = Awaited<ReturnType<typeof createClient>>;
type RawCard = {
  id: string; name: string; bank: string; last4: string; color: string; archived_at: string | null; credit_limit: string; cutoff_day: number; payment_day: number;
  purchase_rate_ea: string; advance_rate_ea: string; advance_fee: string; handling_fee: string; amortization_method: AmortizationMethod; interest_mode: InterestMode;
  payment_allocation_rule: AllocationRule; usd_default_installments: number;
};
type RawStatement = { id: string; card_id: string; period_start: IsoDate; cutoff_date: IsoDate; due_date: IsoDate };
type RawMark = { statement_id: string; currency: Currency; real_minimum: string | null; real_total: string | null; paid_at: string | null; reconciled_at: string | null };
type RawTransaction = {
  id: string; card_id: string; statement_id: string; category_id: string | null; type: ScenarioMovement["type"]; date: IsoDate; merchant: string | null;
  amount: string; amount_cop: string; currency: Currency; fx_rate: string | null; installments_count: number; source: ScenarioMovement["source"];
  subscription_id: string | null; paid_statement_id: string | null; payment_kind: PaymentKind | null; interest_free: boolean; is_international: boolean;
  rate_ea_applied: string | null; cop_debited: boolean;
};
type RawInstallment = {
  transaction_id: string; statement_id: string | null; before_tracking: boolean; number: number;
  principal: string; interest: string; total: string; balance_after: string; principal_cop: string; interest_cop: string; total_cop: string;
};
type RawPrepayment = {
  transaction_id: string; payment_id: string | null; statement_id: string | null; amount: string; amount_cop: string; effect: PrepaymentEffect | null;
  assumed: boolean; effective_date: IsoDate | null;
};
type RawSubscription = {
  id: string; name: string; card_id: string; category_id: string | null; amount: string; currency: Currency; frequency: "monthly" | "yearly";
  billing_day: number; start_date: IsoDate; trial_ends_at: IsoDate | null; status: "active" | "paused" | "cancelled"; installments_count: number;
};

const TARGET_TYPES: PrepaymentTargetType[] = ["purchase", "cash_advance", "advance_fee", "adjustment"];
const decimal = (value: string | null) => (value === null ? null : new Decimal(value));

/**
 * The whole account for the assistant (step 58), read once per turn: every statement, movement, plan and subscription,
 * without the 12-month window of the month screens. Never the notes of the movements (D83) nor the drafts (D85).
 */
export async function loadAssistantAccount(client: Client, userId: string, today: IsoDate): Promise<AssistantAccount> {
  const [cards, categories, statements, marks, transactions, installments, prepayments, subscriptions, fxRate] = await Promise.all([
    fetchAllPages((from, to) => client.from("cards").select("id,name,bank,last4,color,archived_at,credit_limit::text,cutoff_day,payment_day,purchase_rate_ea::text,advance_rate_ea::text,advance_fee::text,handling_fee::text,amortization_method,interest_mode,payment_allocation_rule,usd_default_installments").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("categories").select("id,name").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("statements").select("id,card_id,period_start,cutoff_date,due_date").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("statement_balances").select("statement_id,currency,real_minimum::text,real_total::text,paid_at,reconciled_at").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("transactions").select("id,card_id,statement_id,category_id,type,date,merchant,amount::text,amount_cop::text,currency,fx_rate::text,installments_count,source,subscription_id,paid_statement_id,payment_kind,interest_free,is_international,rate_ea_applied::text,cop_debited").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("installments").select("transaction_id,statement_id,before_tracking,number,principal::text,interest::text,total::text,balance_after::text,principal_cop::text,interest_cop::text,total_cop::text").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("principal_prepayments").select("transaction_id,payment_id,statement_id,amount::text,amount_cop::text,effect,assumed,effective_date").eq("user_id", userId).order("id").range(from, to)),
    fetchAllPages((from, to) => client.from("subscriptions").select("id,name,card_id,category_id,amount::text,currency,frequency,billing_day,start_date,trial_ends_at,status,installments_count").eq("user_id", userId).order("id").range(from, to)),
    createSupabaseMonthSource(client, userId).loadFxRate(),
  ]);
  const rawCards = cards as unknown as RawCard[];
  const rawStatements = statements as unknown as RawStatement[];
  const rawTransactions = transactions as unknown as RawTransaction[];
  const rawInstallments = (installments as unknown as RawInstallment[]).sort((a, b) => a.number - b.number);
  const rawPrepayments = prepayments as unknown as RawPrepayment[];
  const statementById = new Map(rawStatements.map((statement) => [statement.id, statement]));
  const transactionById = new Map(rawTransactions.map((transaction) => [transaction.id, transaction]));
  const cardById = new Map(rawCards.map((card) => [card.id, card]));

  // D33: a statement is paid once every currency with movements or installments is marked.
  const currencies = new Map<string, Set<Currency>>();
  const addCurrency = (statementId: string, currency: Currency) => currencies.set(statementId, (currencies.get(statementId) ?? new Set()).add(currency));
  for (const transaction of rawTransactions) addCurrency(transaction.statement_id, transaction.currency);
  for (const row of rawInstallments) if (row.statement_id) addCurrency(row.statement_id, transactionById.get(row.transaction_id)!.currency);
  const marksByStatement = new Map<string, RawMark[]>();
  for (const mark of marks as unknown as RawMark[]) marksByStatement.set(mark.statement_id, [...marksByStatement.get(mark.statement_id) ?? [], mark]);
  const paidWithPesos = new Map<string, Array<{ usd: Decimal; cop: Decimal }>>();
  for (const payment of rawTransactions.filter((item) => item.type === "payment" && item.currency === "USD" && item.cop_debited && item.paid_statement_id)) {
    paidWithPesos.set(payment.paid_statement_id!, [...paidWithPesos.get(payment.paid_statement_id!) ?? [], { usd: new Decimal(payment.amount), cop: new Decimal(payment.amount_cop) }]);
  }
  const bank: AssistantAccount["bank"] = {};
  const scenarioStatements: ScenarioStatement[] = rawStatements.map((statement) => {
    const statementMarks = marksByStatement.get(statement.id) ?? [];
    const mark = (currency: Currency) => statementMarks.find((item) => item.currency === currency);
    const charged = [...currencies.get(statement.id) ?? []];
    const paidByCurrency = { COP: mark("COP")?.paid_at ?? null, USD: mark("USD")?.paid_at ?? null };
    const reconciledByCurrency = { COP: mark("COP")?.reconciled_at ?? null, USD: mark("USD")?.reconciled_at ?? null };
    const bankMinimum: Partial<Record<Currency, Decimal>> = {};
    for (const item of statementMarks) {
      if (item.real_minimum !== null) bankMinimum[item.currency] = new Decimal(item.real_minimum);
      if (item.real_minimum !== null || item.real_total !== null) bank[statement.id] = { ...bank[statement.id], [item.currency]: { realMinimum: decimal(item.real_minimum), realTotal: decimal(item.real_total) } };
    }
    return {
      id: statement.id, cardId: statement.card_id, periodStart: statement.period_start, cutoffDate: statement.cutoff_date, dueDate: statement.due_date,
      paidAt: statementPaidAt(paidByCurrency, charged), paidByCurrency, reconciledByCurrency, reconciledAt: statementReconciledAt(reconciledByCurrency, charged),
      bankMinimum, usdPaidWithPesos: paidWithPesos.get(statement.id),
    };
  });

  const rowsByTransaction = new Map<string, InstallmentRow[]>();
  for (const row of rawInstallments) {
    rowsByTransaction.set(row.transaction_id, [...rowsByTransaction.get(row.transaction_id) ?? [], {
      number: row.number, principal: new Decimal(row.principal), interest: new Decimal(row.interest), total: new Decimal(row.total), balanceAfter: new Decimal(row.balance_after),
      cutoffDate: row.statement_id ? statementById.get(row.statement_id)!.cutoff_date : null, beforeTracking: row.before_tracking,
      principalCop: new Decimal(row.principal_cop), interestCop: new Decimal(row.interest_cop), totalCop: new Decimal(row.total_cop),
    }]);
  }
  // A prepayment takes effect on the payment date; a correction on the cutoff it corrects; a change of installments on its date.
  const prepaymentDate = (item: RawPrepayment) => item.payment_id ? transactionById.get(item.payment_id)!.date
    : item.statement_id ? statementById.get(item.statement_id)!.cutoff_date : item.effective_date!;
  const targets: ScenarioTarget[] = rawTransactions.filter((transaction) => TARGET_TYPES.includes(transaction.type as PrepaymentTargetType)).map((transaction) => {
    const card = cardById.get(transaction.card_id)!;
    const rateEa = decimal(transaction.rate_ea_applied);
    return {
      id: transaction.id, cardId: transaction.card_id, categoryId: transaction.category_id, rateEa, type: transaction.type as PrepaymentTargetType, date: transaction.date,
      currency: transaction.currency, installmentsCount: transaction.installments_count, interestFree: transaction.interest_free, isInternational: transaction.is_international,
      statementCutoff: statementById.get(transaction.statement_id)!.cutoff_date,
      terms: {
        amount: new Decimal(transaction.amount), amountCop: new Decimal(transaction.amount_cop), currency: transaction.currency, fxRate: decimal(transaction.fx_rate),
        method: card.amortization_method,
        // Same rule as buildInstallmentPlan: no interest inside one-installment, interest-free or on-balance plans.
        monthlyRate: transaction.installments_count > 1 && !transaction.interest_free && card.interest_mode !== "on_balance" && rateEa ? monthlyRateFromEA(rateEa) : new Decimal(0),
      },
      rows: transaction.installments_count > 1 ? rowsByTransaction.get(transaction.id) ?? [] : [],
      prepayments: rawPrepayments.filter((item) => item.transaction_id === transaction.id).map((item) => ({ amount: new Decimal(item.amount), amountCop: new Decimal(item.amount_cop), date: prepaymentDate(item) })),
    };
  });
  // R9: prepayments made by a payment during a statement period prorate the on-balance estimate (as loadPrepaymentBases).
  const prepaymentBases: PrepaymentBasis[] = rawPrepayments.flatMap((item) => {
    const payment = item.payment_id ? transactionById.get(item.payment_id)! : null;
    const purchase = transactionById.get(item.transaction_id)!;
    if (!payment || purchase.installments_count === 1) return [];
    return [{ statementId: payment.statement_id, date: payment.date, basis: {
      principal: new Decimal(item.amount), balanceAfter: new Decimal(0), purchaseDate: purchase.date, rateEa: decimal(purchase.rate_ea_applied),
      interestFree: purchase.interest_free, currency: purchase.currency, fxRate: decimal(purchase.fx_rate),
    } }];
  });

  return {
    data: {
      today, fxRate,
      cards: rawCards.map((card) => ({
        id: card.id, archived: card.archived_at !== null, cutoffDay: card.cutoff_day, paymentDay: card.payment_day, creditLimit: new Decimal(card.credit_limit),
        purchaseRateEa: new Decimal(card.purchase_rate_ea), advanceRateEa: new Decimal(card.advance_rate_ea), advanceFee: new Decimal(card.advance_fee),
        handlingFee: new Decimal(card.handling_fee), amortizationMethod: card.amortization_method, interestMode: card.interest_mode,
        allocationRule: card.payment_allocation_rule, usdDefaultInstallments: card.usd_default_installments,
      })),
      statements: scenarioStatements,
      movements: rawTransactions.map((transaction) => ({
        id: transaction.id, cardId: transaction.card_id, statementId: transaction.statement_id, type: transaction.type, date: transaction.date,
        amount: new Decimal(transaction.amount), currency: transaction.currency, amountCop: new Decimal(transaction.amount_cop), fxRate: decimal(transaction.fx_rate),
        installmentsCount: transaction.installments_count, source: transaction.source, categoryId: transaction.category_id, subscriptionId: transaction.subscription_id,
        paidStatementId: transaction.paid_statement_id,
      })),
      targets, prepaymentBases,
      subscriptions: (subscriptions as unknown as RawSubscription[]).map((subscription) => ({
        id: subscription.id, name: subscription.name, cardId: subscription.card_id, categoryId: subscription.category_id, amount: new Decimal(subscription.amount),
        currency: subscription.currency, frequency: subscription.frequency, billingDay: subscription.billing_day, startDate: subscription.start_date,
        trialEndsAt: subscription.trial_ends_at, status: subscription.status, installmentsCount: subscription.installments_count,
      })),
    },
    cards: rawCards.map((card) => ({ id: card.id, name: card.name, bank: card.bank, last4: card.last4, color: card.color })),
    categories: categories as Array<{ id: string; name: string }>,
    merchants: Object.fromEntries(rawTransactions.map((transaction) => [transaction.id, transaction.merchant])),
    bank,
    paymentKinds: Object.fromEntries(rawTransactions.filter((transaction) => transaction.type === "payment").map((transaction) => [transaction.id, transaction.payment_kind])),
    prepayments: rawPrepayments.filter((item) => item.payment_id).map((item) => ({
      paymentId: item.payment_id!, transactionId: item.transaction_id, amount: new Decimal(item.amount), effect: item.effect, assumed: item.assumed,
    })),
  };
}

/** The assistant's data source over Supabase, with RLS through the user's own client. */
export function createSupabaseAssistantSource(client: Client, userId: string): AssistantDataSource {
  return { load: (today) => loadAssistantAccount(client, userId, today) };
}

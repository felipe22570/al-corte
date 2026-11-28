import Decimal from "decimal.js";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import type { ServerClient } from "@/lib/supabase/require-user";
import { loadStatementDetail } from "./statement-detail";

type RawPayment = { id: string; date: IsoDate; currency: Currency; amount: string; amount_cop: string; payment_kind: "minimum" | "total" | "other" | null; cop_debited: boolean };
type RawPrepayment = { payment_id: string; transaction_id: string; amount: string; effect: "reduce_term" | "reduce_installment"; assumed: boolean };
type RawTarget = { id: string; merchant: string | null; type: string; installments_count: number };

/** A payment registered for a statement (D37) with the prepayments it made (R9) and, for dollars paid with pesos, the bank rate (D56). */
export type StatementPayment = {
  id: string; date: IsoDate; currency: Currency; amount: string; amountCop: string;
  kind: "minimum" | "total" | "other" | null;
  copDebited: boolean;
  /** Pesos per dollar the bank charged, derived from the pesos debited (4 decimals). */
  rate: Decimal | null;
  prepayments: Array<{ transactionId: string; merchant: string | null; type: string; installmentsCount: number; amount: string; effect: RawPrepayment["effect"]; assumed: boolean }>;
};

/** Pure assembly of the payments of a statement with their prepayments, oldest first. */
export function statementPayments(payments: RawPayment[], prepayments: RawPrepayment[], targets: RawTarget[]): StatementPayment[] {
  const byId = new Map(targets.map((target) => [target.id, target]));
  return [...payments].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((payment) => ({
    id: payment.id, date: payment.date, currency: payment.currency, amount: payment.amount, amountCop: payment.amount_cop,
    kind: payment.payment_kind, copDebited: payment.cop_debited,
    rate: payment.currency === "USD" && payment.cop_debited && new Decimal(payment.amount).gt(0) ? new Decimal(payment.amount_cop).div(payment.amount).toDecimalPlaces(4, Decimal.ROUND_HALF_UP) : null,
    prepayments: prepayments.filter((item) => item.payment_id === payment.id).map((item) => {
      const target = byId.get(item.transaction_id);
      return { transactionId: item.transaction_id, merchant: target?.merchant ?? null, type: target?.type ?? "purchase", installmentsCount: target?.installments_count ?? 1, amount: item.amount, effect: item.effect, assumed: item.assumed };
    }),
  }));
}

/** Payments registered for a statement, wherever their date places them (D37), with their prepayments (R9). */
export async function loadStatementPayments(supabase: ServerClient, userId: string, statementId: string): Promise<StatementPayment[]> {
  const paymentsResult = await supabase.from("transactions").select("id,date,currency,amount::text,amount_cop::text,payment_kind,cop_debited").eq("user_id", userId).eq("paid_statement_id", statementId).eq("type", "payment").order("date");
  if (paymentsResult.error) throw new Error("No pudimos consultar los pagos del extracto.");
  const payments = (paymentsResult.data ?? []) as unknown as RawPayment[];
  if (!payments.length) return [];
  const prepaymentsResult = await supabase.from("principal_prepayments").select("payment_id,transaction_id,amount::text,effect,assumed").eq("user_id", userId).in("payment_id", payments.map((payment) => payment.id)).order("created_at");
  if (prepaymentsResult.error) throw new Error("No pudimos consultar los abonos del extracto.");
  const prepayments = (prepaymentsResult.data ?? []) as unknown as RawPrepayment[];
  const targetIds = [...new Set(prepayments.map((item) => item.transaction_id))];
  const targetsResult = targetIds.length ? await supabase.from("transactions").select("id,merchant,type,installments_count").eq("user_id", userId).in("id", targetIds) : { data: [], error: null };
  if (targetsResult.error) throw new Error("No pudimos consultar las compras de los abonos.");
  return statementPayments(payments, prepayments, (targetsResult.data ?? []) as unknown as RawTarget[]);
}

export type StatementView = NonNullable<Awaited<ReturnType<typeof loadStatementView>>>;

/** Extracto of the new interface: the statement detail plus its payments with prepayments and the category names of its charges. */
export async function loadStatementView(supabase: ServerClient, userId: string, cardId: string, cutoff: IsoDate, today: IsoDate) {
  const detail = await loadStatementDetail(supabase, userId, cardId, cutoff, today);
  if (!detail) return null;
  const [payments, categoriesResult] = await Promise.all([
    detail.statement ? loadStatementPayments(supabase, userId, detail.statement.id) : Promise.resolve([]),
    supabase.from("categories").select("id,name").eq("user_id", userId),
  ]);
  if (categoriesResult.error) throw new Error("No pudimos consultar las categorías.");
  return { ...detail, payments, categories: new Map(((categoriesResult.data ?? []) as Array<{ id: string; name: string }>).map((category) => [category.id, category.name])) };
}

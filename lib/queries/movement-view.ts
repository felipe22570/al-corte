import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { statementCutoffFor } from "@/lib/domain/statements";
import { fetchAllPages } from "@/lib/paginate";
import type { ServerClient } from "@/lib/supabase/require-user";
import type { HistoryFilters } from "@/lib/validation/history-filters";
import { loadHistory } from "./history";
import { loadTransactionDetail, type DetailInstallment, type DetailStatement } from "./transaction-detail";

type RawPlanRow = { transaction_id: string; statement_id: string | null; before_tracking: boolean };

function batches<T>(items: T[], size = 100): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

/** Position of an installment plan: installments of the effective plan and those billed by today (previous ones included). */
export type PlanPosition = { billed: number; count: number };

/**
 * Billed installments of each plan (R7): paid before tracking, or in a statement cut before today. A statement cutting
 * today is still open.
 */
export function planPositions(rows: RawPlanRow[], cutoffs: Map<string, IsoDate>, today: IsoDate): Map<string, PlanPosition> {
  const result = new Map<string, PlanPosition>();
  for (const row of rows) {
    const current = result.get(row.transaction_id) ?? { billed: 0, count: 0 };
    const cutoff = row.statement_id ? cutoffs.get(row.statement_id) : undefined;
    const billed = row.before_tracking || (cutoff !== undefined && cutoff < today);
    result.set(row.transaction_id, { billed: current.billed + (billed ? 1 : 0), count: current.count + 1 });
  }
  return result;
}

export type MovementList = Awaited<ReturnType<typeof loadMovementList>>;

/** Movimientos of the new interface: the purchase-month history (F7, D5) plus the position of each installment plan. */
export async function loadMovementList(supabase: ServerClient, userId: string, filters: HistoryFilters, today: IsoDate) {
  const history = await loadHistory(supabase, userId, filters, Number.MAX_SAFE_INTEGER);
  const ids = history.filtered.filter((row) => row.installments_count > 1).map((row) => row.id);
  if (!ids.length) return { ...history, positions: new Map<string, PlanPosition>() };
  const rows = (await Promise.all(batches(ids).map((group) => fetchAllPages((from, to) =>
    supabase.from("installments").select("transaction_id,statement_id,before_tracking").eq("user_id", userId).in("transaction_id", group).order("id").range(from, to))))).flat() as unknown as RawPlanRow[];
  const statementIds = [...new Set(rows.flatMap((row) => row.statement_id ? [row.statement_id] : []))];
  const statements = (await Promise.all(batches(statementIds).map((group) => fetchAllPages((from, to) =>
    supabase.from("statements").select("id,cutoff_date").eq("user_id", userId).in("id", group).order("id").range(from, to))))).flat() as unknown as Array<{ id: string; cutoff_date: IsoDate }>;
  return { ...history, positions: planPositions(rows, new Map(statements.map((item) => [item.id, item.cutoff_date])), today) };
}

export type InstallmentState = "before_tracking" | "paid" | "overdue" | "due" | "open" | "future";

/**
 * State of each installment by its statement (R7, D26): paid before Al Corte, paid (its currency marked), overdue, to pay,
 * open (the period that holds today) or future.
 */
export function installmentStates(input: {
  items: DetailInstallment[]; statements: Map<string, DetailStatement>; paidStatementIds: Set<string>; cutoffDay: number; today: IsoDate;
}): Array<{ number: number; state: InstallmentState; dueDate: IsoDate | null }> {
  const byCutoff = new Map([...input.statements.values()].map((statement) => [statement.cutoff_date, statement]));
  const openCutoff = statementCutoffFor(input.cutoffDay, input.today);
  return input.items.map((item) => {
    if (item.beforeTracking || !item.cutoffDate) return { number: item.number, state: "before_tracking", dueDate: null };
    const statement = byCutoff.get(item.cutoffDate);
    const dueDate = statement?.due_date ?? null;
    if (item.cutoffDate >= input.today) return { number: item.number, state: item.cutoffDate === openCutoff ? "open" : "future", dueDate };
    if (statement && input.paidStatementIds.has(statement.id)) return { number: item.number, state: "paid", dueDate };
    return { number: item.number, state: dueDate && dueDate < input.today ? "overdue" : "due", dueDate };
  });
}

export type MovementView = NonNullable<Awaited<ReturnType<typeof loadMovementView>>>;

/**
 * Movimiento of the new interface: the movement detail plus the state of each installment, the advance fee (D41) and the
 * name of its subscription. Null when the movement does not exist.
 */
export async function loadMovementView(supabase: ServerClient, userId: string, id: string, today: IsoDate) {
  const detail = await loadTransactionDetail(supabase, userId, id, today);
  if (!detail) return null;
  const { transaction, items, statements, card } = detail;
  const statementIds = [...new Set(items.flatMap((item) => {
    const statement = [...statements.values()].find((entry) => entry.cutoff_date === item.cutoffDate);
    return statement ? [statement.id] : [];
  }))];
  const [paidResult, feeResult, subscriptionResult] = await Promise.all([
    statementIds.length
      ? supabase.from("statement_balances").select("statement_id").eq("user_id", userId).eq("currency", transaction.currency).in("statement_id", statementIds).not("paid_at", "is", null)
      : Promise.resolve({ data: [], error: null }),
    transaction.type === "cash_advance" ? supabase.from("transactions").select("amount::text").eq("user_id", userId).eq("parent_id", id).eq("type", "advance_fee").maybeSingle() : Promise.resolve({ data: null, error: null }),
    transaction.subscription_id ? supabase.from("subscriptions").select("name").eq("user_id", userId).eq("id", transaction.subscription_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (paidResult.error || feeResult.error || subscriptionResult.error) throw new Error("No pudimos consultar los detalles del movimiento.");
  const paidStatementIds = new Set(((paidResult.data ?? []) as Array<{ statement_id: string }>).map((row) => row.statement_id));
  return {
    ...detail,
    states: installmentStates({ items, statements, paidStatementIds, cutoffDay: card.cutoff_day, today }),
    advanceFee: (feeResult.data as { amount: string } | null)?.amount ?? null,
    subscriptionName: (subscriptionResult.data as { name: string } | null)?.name ?? null,
    currency: transaction.currency as Currency,
  };
}

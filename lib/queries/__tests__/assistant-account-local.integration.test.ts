import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { memoryDataSource, type AssistantAccount } from "@/lib/assistant/account";
import { CONSULT_DATASETS, consult } from "@/lib/assistant/consult";
import { createToolSession } from "@/lib/assistant/session";
import { simulate } from "@/lib/assistant/simulate";
import { ASSISTANT_TODAY, assistantSnapshot } from "@/lib/domain/__tests__/fixtures/assistant-account";
import { todayInBogota } from "@/lib/domain/dates";
import { paymentMonth } from "@/lib/domain/months";
import { monthlyRateFromEA } from "@/lib/domain/rates";
import { cardCredit } from "@/lib/domain/scenarios";
import { loadAssistantAccount } from "../assistant-account";
import { loadInstallmentPurchasesByCard } from "../card-list";
import { loadInterestEstimates } from "../interest-estimates";
import { loadMonthOverview } from "../months";
import { loadStatementBalances, summarizeStatementBalances } from "../statement-balances";
import { createSupabaseMonthSource } from "../supabase-months";

const enabled = process.env.AL_CORTE_LOCAL_DB_TEST === "1";
const NOTE = "NOTA PRIVADA DEL DUEÑO";

const sql = (input: string) => execFileSync("docker", ["exec", "-i", "supabase_db_al-corte", "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-q", "-At"], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const q = (value: unknown) => (value === null || value === undefined ? "null" : typeof value === "boolean" ? String(value) : `'${String(value).replace(/'/g, "''")}'`);

/** Writes the fictitious account as the RPCs store it, with a uuid for each id of the fixture. */
function insertAccount(account: AssistantAccount, userId: string, uuid: (id: string) => string) {
  const { data } = account;
  // D9 creates the initial categories with the user; the account brings its own.
  const rows: string[] = [`insert into auth.users (id,email) values (${q(userId)}, ${q(`${userId}@example.test`)});`, `delete from public.categories where user_id = ${q(userId)};`];
  for (const card of data.cards) {
    const label = account.cards.find((item) => item.id === card.id)!;
    rows.push(`insert into public.cards (id,user_id,name,bank,network,last4,credit_limit,cutoff_day,payment_day,purchase_rate_ea,advance_rate_ea,advance_fee,handling_fee,amortization_method,interest_mode,payment_allocation_rule,usd_default_installments,archived_at)
      values (${q(uuid(card.id))},${q(userId)},${q(label.name)},${q(label.bank)},'Visa',${q(label.last4)},${card.creditLimit},${card.cutoffDay},${card.paymentDay},${card.purchaseRateEa},${card.advanceRateEa},${card.advanceFee},${card.handlingFee},${q(card.amortizationMethod)},${q(card.interestMode)},${q(card.allocationRule)},${card.usdDefaultInstallments},${card.archived ? "now()" : "null"});`);
  }
  for (const category of account.categories) rows.push(`insert into public.categories (id,user_id,name,icon) values (${q(uuid(category.id))},${q(userId)},${q(category.name)},'tags');`);
  for (const statement of data.statements) {
    rows.push(`insert into public.statements (id,user_id,card_id,period_start,cutoff_date,due_date) values (${q(uuid(statement.id))},${q(userId)},${q(uuid(statement.cardId))},${q(statement.periodStart)},${q(statement.cutoffDate)},${q(statement.dueDate)});`);
    for (const [currency, paidAt] of Object.entries(statement.paidByCurrency ?? {})) {
      if (paidAt) rows.push(`insert into public.statement_balances (user_id,statement_id,currency,paid_at) values (${q(userId)},${q(uuid(statement.id))},${q(currency)},${q(`${paidAt}T12:00:00-05:00`)});`);
    }
  }
  for (const subscription of data.subscriptions) {
    rows.push(`insert into public.subscriptions (id,user_id,card_id,category_id,name,amount,currency,frequency,billing_day,start_date,trial_ends_at,status,installments_count)
      values (${q(uuid(subscription.id))},${q(userId)},${q(uuid(subscription.cardId))},${q(subscription.categoryId && uuid(subscription.categoryId))},${q(subscription.name)},${subscription.amount},${q(subscription.currency)},${q(subscription.frequency)},${subscription.billingDay},${q(subscription.startDate)},${q(subscription.trialEndsAt)},${q(subscription.status)},${subscription.installmentsCount ?? 1});`);
  }
  for (const movement of data.movements) {
    const target = data.targets.find((item) => item.id === movement.id);
    const prior = target?.rows.filter((row) => row.beforeTracking) ?? [];
    const priorPaid = prior.reduce((total, row) => total.plus(row.principal), new Decimal(0));
    const international = movement.type === "purchase" || movement.type === "cash_advance" ? target?.isInternational ?? false : false;
    rows.push(`insert into public.transactions (id,user_id,card_id,statement_id,category_id,type,date,merchant,amount,currency,fx_rate,amount_cop,installments_count,interest_free,rate_ea_applied,subscription_id,source,paid_statement_id,payment_kind,is_international,prior_installments,prior_principal_paid,note)
      values (${q(uuid(movement.id))},${q(userId)},${q(uuid(movement.cardId))},${q(uuid(movement.statementId))},${q(movement.categoryId && uuid(movement.categoryId))},${q(movement.type)},${q(movement.date)},${q(account.merchants[movement.id])},${movement.amount},${q(movement.currency)},${q(movement.fxRate?.toString())},${movement.amountCop},${movement.installmentsCount},${target?.interestFree ?? false},${q(target?.rateEa?.toString())},${q(movement.subscriptionId && uuid(movement.subscriptionId))},${q(movement.source)},${q(movement.paidStatementId && uuid(movement.paidStatementId))},${q(account.paymentKinds[movement.id])},${international},${prior.length},${priorPaid},${q(NOTE)});`);
  }
  for (const target of data.targets) {
    for (const row of target.rows) {
      const statement = row.cutoffDate ? data.statements.find((item) => item.cardId === target.cardId && item.cutoffDate === row.cutoffDate)! : null;
      rows.push(`insert into public.installments (user_id,transaction_id,statement_id,number,principal,interest,total,balance_after,principal_cop,interest_cop,total_cop,before_tracking)
        values (${q(userId)},${q(uuid(target.id))},${q(statement && uuid(statement.id))},${row.number},${row.principal},${row.interest},${row.total},${row.balanceAfter},${row.principalCop},${row.interestCop},${row.totalCop},${row.beforeTracking});`);
    }
  }
  for (const prepayment of account.prepayments) {
    const amountCop = data.targets.find((item) => item.id === prepayment.transactionId)!.prepayments.find((item) => item.amount.equals(prepayment.amount))!.amountCop;
    rows.push(`insert into public.principal_prepayments (user_id,payment_id,transaction_id,amount,amount_cop,effect,assumed) values (${q(userId)},${q(uuid(prepayment.paymentId))},${q(uuid(prepayment.transactionId))},${prepayment.amount},${amountCop},${q(prepayment.effect)},${prepayment.assumed});`);
  }
  sql(`begin;\n${rows.join("\n")}\ncommit;`);
}

/** The account as the database keeps it: rates with 6 decimals (numeric(9,6)), and the plan rates derived from them. */
function stored(account: AssistantAccount): AssistantAccount {
  const rate = (value: Decimal) => value.toDecimalPlaces(6);
  const { data } = account;
  return {
    ...account,
    data: {
      ...data,
      cards: data.cards.map((card) => ({ ...card, purchaseRateEa: rate(card.purchaseRateEa), advanceRateEa: rate(card.advanceRateEa) })),
      targets: data.targets.map((target) => ({
        ...target, rateEa: target.rateEa && rate(target.rateEa),
        terms: { ...target.terms, monthlyRate: target.terms.monthlyRate.isZero() ? target.terms.monthlyRate : monthlyRateFromEA(rate(target.rateEa!)) },
      })),
      prepaymentBases: data.prepaymentBases?.map((item) => ({ ...item, basis: { ...item.basis, rateEa: item.basis.rateEa && rate(item.basis.rateEa) } })),
    },
  };
}

/** Arrays compared as sets: the database orders by uuid and the fixture by its own ids. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, canonical(item)]));
  return value;
}

describe.skipIf(!enabled)("cuenta del asistente en Supabase local", () => {
  it("lee la cuenta ficticia igual que la fuente en memoria y cuadra con las pantallas y las vistas", async () => {
    const userId = randomUUID();
    const ids = new Map<string, string>();
    const uuid = (id: string) => {
      if (!ids.has(id)) ids.set(id, randomUUID());
      return ids.get(id)!;
    };
    const fixture = assistantSnapshot();
    const envText = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], { encoding: "utf8" });
    const env = Object.fromEntries(envText.split("\n").flatMap((line) => {
      const match = /^([A-Z_]+)="(.*)"$/.exec(line);
      return match ? [[match[1], match[2]]] : [];
    }));
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
    const signature = createHmac("sha256", env.JWT_SECRET!).update(`${header}.${payload}`).digest("base64url");
    const client = createClient("http://127.0.0.1:54321", env.ANON_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${header}.${payload}.${signature}` } } });
    let created = false;
    try {
      insertAccount(fixture, userId, uuid);
      created = true;
      const loaded = await loadAssistantAccount(client as never, userId, ASSISTANT_TODAY);
      const reverse = new Map([...ids].map(([id, value]) => [value, id]));
      const unmap = (value: unknown) => JSON.parse(JSON.stringify(value).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (match) => reverse.get(match) ?? match));

      // Same answers from Supabase and from memory, dataset by dataset (the TRM is the one the database gives).
      const memory = memoryDataSource(stored(assistantSnapshot({ fxRate: loaded.data.fxRate })));
      const fromDb = createToolSession({ load: async () => loaded }, ASSISTANT_TODAY);
      const fromMemory = createToolSession(memory, ASSISTANT_TODAY);
      for (const dataset of CONSULT_DATASETS) {
        const inputs = dataset === "charges" ? [{ dataset, filters: { paymentMonthTo: "2027-03" }, limit: 200 }, { dataset, filters: { paymentMonthFrom: "2027-04" }, limit: 200 }] : [{ dataset, limit: 200 }];
        for (const input of inputs) {
          const [db, mem] = [unmap(await consult(fromDb, input)), await consult(fromMemory, input)];
          expect(db.truncated, dataset).toBe(false);
          expect(canonical(db), dataset).toEqual(canonical(JSON.parse(JSON.stringify(mem))));
        }
      }
      const scenario = { scenarios: [{ name: "Compra", facts: [{ type: "purchase", cardId: uuid("card-a"), date: "2027-02-10", amount: "2400000", installments: 12 }] }], detail: "monthly", assumptions: [] };
      const simulated = unmap(await simulate(fromDb, scenario));
      expect(canonical(simulated)).toEqual(canonical(JSON.parse(JSON.stringify(await simulate(fromMemory, { ...scenario, scenarios: [{ name: "Compra", facts: [{ ...scenario.scenarios[0]!.facts[0]!, cardId: "card-a" }] }] })))));
      expect(JSON.stringify(simulated)).not.toContain(NOTE);

      // Months as the month screens read them (D21: history in blocks, current and 12 future months).
      const overview = await loadMonthOverview(createSupabaseMonthSource(client as never, userId), ASSISTANT_TODAY);
      const months = unmap(await consult(fromDb, { dataset: "months", limit: 200 })).rows as Array<{ paymentMonth: { month: string }; total: { COP: { amount: string }; USD?: { amount: string } }; status: { value: string | null } }>;
      for (const month of [...overview.history, overview.current, ...overview.future]) {
        const row = months.find((item) => item.paymentMonth.month === month.month)!;
        expect([row.total.COP.amount, row.total.USD?.amount ?? "0.00", row.status.value], month.month).toEqual([month.total.toFixed(2), month.totalUsd.toFixed(2), month.status]);
      }

      // Statements already cut as the card and statement pages read them (statement_currency_totals plus the R8 estimate).
      const cut = loaded.data.statements.filter((statement) => statement.cutoffDate < ASSISTANT_TODAY);
      const balances = await loadStatementBalances(client as never, userId, cut.map((statement) => statement.id));
      // As the card pages do: the R8 estimate only for on-balance cards (D32).
      const onBalance = cut.filter((statement) => loaded.data.cards.find((card) => card.id === statement.cardId)!.interestMode === "on_balance");
      const estimates = await loadInterestEstimates(client as never, userId, onBalance.map((statement) => ({ id: statement.id, period_start: statement.periodStart, cutoff_date: statement.cutoffDate })));
      const statementRows = (await consult(fromDb, { dataset: "statements", filters: { to: ASSISTANT_TODAY }, limit: 200 })).rows as Array<{ card: { id: string }; cutoff: { date: string }; currency: string; minimum: { amount: string }; totalDebt: { amount: string } }>;
      let compared = 0;
      for (const statement of cut) {
        for (const summary of summarizeStatementBalances(balances.get(statement.id), estimates.get(statement.id)).summaries) {
          const row = statementRows.find((item) => item.card.id === statement.cardId && item.cutoff.date === statement.cutoffDate && item.currency === summary.currency)!;
          expect([row.minimum.amount, row.totalDebt.amount], `${statement.cutoffDate} ${summary.currency}`).toEqual([summary.minimum.toFixed(2), summary.debt.toFixed(2)]);
          compared += 1;
        }
      }
      expect(compared).toBeGreaterThan(10);

      // Simular "Hoy": the debt of the January statement of card A, as statement_currency_totals gives it.
      const january = cut.find((statement) => statement.cardId === uuid("card-a") && statement.cutoffDate === "2027-01-15")!;
      const today = unmap(await simulate(fromDb, { scenarios: [{ name: "Hoy", facts: [] }], detail: "monthly", assumptions: [] }));
      const february = today.baseline.months.find((month: { paymentMonth: { month: string } }) => month.paymentMonth.month === paymentMonth(january.dueDate));
      const summary = summarizeStatementBalances(balances.get(january.id), estimates.get(january.id)).summaries;
      expect(february.byCard.find((card: { card: { id: string } }) => card.card.id === "card-a").debtAfterCutoff).toEqual({
        COP: { amount: summary[0]!.debt.toFixed(2), display: expect.any(String) }, USD: { amount: summary[1]!.debt.toFixed(2), display: expect.any(String) },
      });

      // Plans in progress as the card list reads them.
      const purchases = await loadInstallmentPurchasesByCard(client as never, userId, ASSISTANT_TODAY);
      const plans = (await consult(fromDb, { dataset: "plans", filters: { status: ["in_progress"] }, limit: 200 })).rows as Array<{ transactionId: string; installment: { current: number; count: number }; pendingPrincipal: { amount: string }; lastInstallment?: { cutoff: { date: string } } }>;
      const active = [...purchases.values()].flat();
      expect(plans.map((plan) => plan.transactionId).sort()).toEqual(active.map((entry) => entry.purchase.id).sort());
      for (const entry of active) {
        const plan = plans.find((item) => item.transactionId === entry.purchase.id)!;
        expect([plan.installment.current, plan.installment.count, plan.pendingPrincipal.amount, plan.lastInstallment?.cutoff.date])
          .toEqual([entry.progress.current, entry.progress.count, entry.progress.pendingPrincipal.toFixed(2), entry.lastCutoffDate]);
      }

      // D73: the copy of card_balances gives the view's credit, with its date (today in Bogotá) and its TRM.
      const view = JSON.parse(sql(`select coalesce(json_agg(json_build_object('card_id', card_id, 'used', used::text, 'available', available::text, 'cop_used', cop_used::text, 'usd_net', usd_net::text)), '[]') from public.card_balances where user_id = ${q(userId)};`)) as Array<Record<string, string>>;
      const rate = sql("select usd_cop::text from public.fx_rates order by date desc limit 1;").trim();
      for (const card of loaded.data.cards) {
        const credit = cardCredit({
          creditLimit: card.creditLimit, asOf: todayInBogota(), fxRate: rate ? new Decimal(rate) : null,
          movements: loaded.data.movements.filter((movement) => movement.cardId === card.id),
          rows: loaded.data.targets.filter((target) => target.cardId === card.id).flatMap((target) => target.rows.map((row) => ({ ...row, currency: target.currency }))),
        });
        const row = view.find((item) => item.card_id === card.id)!;
        expect([credit.used, credit.available, credit.copUsed, credit.usdNet].map((value) => value.toFixed(2)), card.id)
          .toEqual([row.used!, row.available!, row.cop_used!, row.usd_net!].map((value) => new Decimal(value).toFixed(2)));
      }

      // The note of the movements never leaves (D83).
      expect(JSON.stringify(loaded)).not.toContain(NOTE);
    } finally {
      if (created) sql(`delete from auth.users where id = '${userId}';`);
    }
  }, 60000);
});

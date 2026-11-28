import { describe, expect, it } from "vitest";
import { installmentStates, planPositions } from "../movement-view";
import type { DetailInstallment, DetailStatement } from "../transaction-detail";

const today = "2026-11-28";

describe("plan positions (Movimientos)", () => {
  it("counts installments billed by today, previous ones included, on the effective plan", () => {
    const cutoffs = new Map([["s10", "2026-10-25"], ["s11", "2026-11-25"], ["s12", "2026-12-25"], ["s28", "2026-11-28"]]);
    const positions = planPositions([
      { transaction_id: "a", statement_id: null, before_tracking: true },
      { transaction_id: "a", statement_id: "s10", before_tracking: false },
      { transaction_id: "a", statement_id: "s11", before_tracking: false },
      { transaction_id: "a", statement_id: "s12", before_tracking: false },
      // A statement cutting today is still open (R7).
      { transaction_id: "b", statement_id: "s28", before_tracking: false },
      { transaction_id: "b", statement_id: "s12", before_tracking: false },
      { transaction_id: "c", statement_id: "missing", before_tracking: false },
    ], cutoffs, today);
    expect(Object.fromEntries(positions)).toEqual({ a: { billed: 3, count: 4 }, b: { billed: 0, count: 2 }, c: { billed: 0, count: 1 } });
  });
});

describe("installment states (Movimiento)", () => {
  const item = (number: number, cutoffDate: string | null, beforeTracking = false): DetailInstallment => ({
    number, cutoffDate, beforeTracking, principal: "100", interest: "0", total: "100", balanceAfter: "0", principalCop: "100", interestCop: "0", totalCop: "100",
  });
  const statements = new Map<string, DetailStatement>([
    ["s9", { id: "s9", cutoff_date: "2026-09-25", due_date: "2026-10-10" }],
    ["s10", { id: "s10", cutoff_date: "2026-10-25", due_date: "2026-11-10" }],
    ["s11", { id: "s11", cutoff_date: "2026-11-25", due_date: "2026-12-10" }],
    ["s12", { id: "s12", cutoff_date: "2026-12-25", due_date: "2027-01-10" }],
  ]);

  it("tells previous, paid, overdue, to pay, open and future installments apart", () => {
    const states = installmentStates({
      items: [item(1, null, true), item(2, "2026-09-25"), item(3, "2026-10-25"), item(4, "2026-11-25"), item(5, "2026-12-25"), item(6, "2027-01-25")],
      statements, paidStatementIds: new Set(["s9"]), cutoffDay: 25, today,
    });
    expect(states).toEqual([
      { number: 1, state: "before_tracking", dueDate: null },
      { number: 2, state: "paid", dueDate: "2026-10-10" },
      { number: 3, state: "overdue", dueDate: "2026-11-10" },
      { number: 4, state: "due", dueDate: "2026-12-10" },
      { number: 5, state: "open", dueDate: "2027-01-10" },
      { number: 6, state: "future", dueDate: null },
    ]);
  });
});

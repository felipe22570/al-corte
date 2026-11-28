import { describe, expect, it } from "vitest";
import { aiBudget, bogotaMoment, countByCategory } from "../settings-page";

describe("settings page helpers (plan 53)", () => {
  it("reads a timestamp as a business day and time in Bogotá", () => {
    expect(bogotaMoment("2026-11-28T17:27:00Z")).toEqual({ date: "2026-11-28", time: "12:27" });
    // 02:10 UTC is still the previous day in Bogotá (UTC − 5).
    expect(bogotaMoment("2026-11-29T02:10:00Z")).toEqual({ date: "2026-11-28", time: "21:10" });
  });

  it("counts movements per category and skips the ones without one", () => {
    expect(countByCategory([{ category_id: "a" }, { category_id: "b" }, { category_id: "a" }, { category_id: null }])).toEqual({ a: 2, b: 1 });
    expect(countByCategory([])).toEqual({});
  });

  it("shows the server's AI budget, or the default when it is missing or invalid", () => {
    expect(aiBudget({ AI_MONTHLY_BUDGET_USD: "2.50" })).toBe("2.5");
    expect(aiBudget({})).toBe("5");
    expect(aiBudget({ AI_MONTHLY_BUDGET_USD: "cinco" })).toBe("5");
  });
});

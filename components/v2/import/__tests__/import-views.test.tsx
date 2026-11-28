import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewRow, ReviewStatement } from "@/lib/import/monthly-review";
import type { ImportVerification } from "@/lib/import/run-monthly-import";

vi.mock("@/lib/actions/statement-import", () => ({ reviewStatementImport: vi.fn(), saveStatementImport: vi.fn() }));

import { ImportFlow } from "../import-flow";
import { decisionCounts, reviewCounts, rowDetail, saveLabel, savedTitle, statementCurrencies, verificationRows } from "../import-model";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const statement: ReviewStatement = {
  cardId: "master", cardName: "Mastercard", last4: "7788", color: "card-2", cutoffDate: "2026-12-15", dueDate: "2027-01-02",
  bank: [{ currency: "COP", minimum: "1074800", total: "3512600" }, { currency: "USD", minimum: null, total: "154" }], bankAvailable: "10981300",
};
const verification = (currency: "COP" | "USD", values: Partial<ImportVerification>): ImportVerification => ({
  cardId: "master", cutoffDate: "2026-12-15", currency, minimum: "0", debt: "0", realMinimum: null, realTotal: null, available: null, trm: null, usdNet: "0", ...values,
});
const after = [verification("COP", { minimum: "1074800", debt: "3512599.40", available: "10981300" }), verification("USD", { minimum: "9", debt: "150" })];
const before = [verification("COP", { minimum: "982400", debt: "3420200", available: "11073700" })];
const row = (key: string, status: ReviewRow["status"], extra: Partial<ReviewRow> = {}): ReviewRow => ({
  key, cardId: "master", type: "purchase", date: "2026-12-04", merchant: key, amount: "18900", currency: "COP", statementCutoff: "2026-12-15", status, ...extra,
});

describe("import model", () => {
  it("compares each figure with the bank before and after, within the bank's rounding (R8)", () => {
    expect(verificationRows(statement, "COP", after, before)).toEqual([
      { label: "Pago mínimo", bank: "1074800", before: "982400", after: "1074800", matches: true, difference: null },
      // The bank rounds up to one peso: 3.512.600 against 3.512.599,40 still matches.
      { label: "Deuda total", bank: "3512600", before: "3420200", after: "3512599.40", matches: true, difference: null },
      { label: "Cupo disponible", bank: "10981300", before: "11073700", after: "10981300", matches: true, difference: null },
    ]);
    expect(verificationRows(statement, "USD", after)).toEqual([
      { label: "Pago mínimo", bank: null, before: null, after: "9", matches: null, difference: null },
      { label: "Deuda total", bank: "154", before: null, after: "150", matches: false, difference: "4" },
    ]);
    expect(verificationRows({ ...statement, cardId: "otra" }, "COP", after)).toEqual([]);
    expect(statementCurrencies(statement, after)).toEqual(["COP", "USD"]);
  });

  it("counts the groups and describes each line", () => {
    const rows = [row("a", "new"), row("b", "new"), row("c", "conflict", { match: { id: "t", amount: "23400", merchant: "Uber", date: "2026-12-02" } }), row("d", "registered"), row("e", "payment_registered"), row("p", "payment_missing", { type: "payment" })];
    expect(reviewCounts(rows)).toEqual([{ label: "2 nuevos", variant: "paid" }, { label: "1 en conflicto", variant: "danger" }, { label: "2 ya registrados", variant: "neutral" }, { label: "1 pago", variant: "warning" }]);
    expect(reviewCounts([row("a", "new")])).toEqual([{ label: "1 nuevo", variant: "paid" }]);
    expect(rowDetail(rows[2]!)).toBe('Registraste "Uber" por el mismo valor');
    expect(rowDetail(row("s", "conflict", { reason: "subscription_amount", match: { id: "t", amount: "44900", merchant: null, date: "2026-12-07" } }))).toBe("Tu suscripción cobró $44.900");
    expect(rowDetail(row("x", "statement_conflict", { type: "interest", match: { id: "t", amount: "40000", merchant: null, date: "2026-12-15" } }))).toBe("En Al Corte es de $40.000");
    expect(rowDetail(row("b", "blocked", { blocked: "Falta la TRM del 2026-12-03." }))).toBe("Falta la TRM del 2026-12-03.");
    expect(rowDetail(row("b", "blocked"))).toBe("No se puede importar");
    expect(rowDetail(rows[5]!)).toBe("Pago · no se importa");
    expect([rowDetail(row("n", "new")), rowDetail(row("i", "new", { type: "interest" })), rowDetail(row("q", "new", { type: "otro" })), rowDetail(row("m", "new", { installment: { current: 1, count: 3 } }))])
      .toEqual(["Una cuota", "Interés", "Movimiento", "Cuota 1 de 3"]);
    expect(rowDetail(row("v", "new", { type: "cash_advance", fee: "6840" }))).toBe("Avance · comisión $6.840");
  });

  it("names the main action and the result from the decisions", () => {
    const counts = decisionCounts({ a: "import", b: "import", c: "link", d: "skip" });
    expect(counts).toEqual({ create: 2, link: 1 });
    expect([saveLabel(counts), saveLabel({ create: 1, link: 0 }), saveLabel({ create: 0, link: 1 }), saveLabel({ create: 0, link: 0 })]).toEqual(["Importar 2 movimientos", "Importar 1 movimiento", "Enlazar 1", "Importar 0 movimientos"]);
    expect([savedTitle(4, 0), savedTitle(1, 2)]).toEqual(["4 movimientos importados", "1 movimiento importado y 2 enlazados"]);
  });
});

describe("Importar extracto", () => {
  it("starts asking for the file, which is never stored", () => {
    const content = text(renderToStaticMarkup(<ImportFlow today="2026-12-20" />));
    expect(content).toContain("Sube el extracto");
    expect(content).toContain("JSON de hasta 1 MB. No se guarda.");
    expect(content).toContain("Elegir archivo");
  });
});

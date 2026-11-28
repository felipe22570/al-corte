import Decimal from "decimal.js";
import { bankDifference } from "@/lib/domain/balances";
import type { Currency } from "@/lib/domain/money";
import { formatMoney } from "@/lib/format";
import type { ImportDecision, ReviewRow, ReviewStatement, ReviewStatus } from "@/lib/import/monthly-review";
import type { ImportVerification } from "@/lib/import/run-monthly-import";
import { typeLabels } from "../movements/movement-model";

/** A calculated value against the bank's: "Cuadra" within the bank's rounding (R8), or the difference. */
export type CheckResult = { bank: string | null; before: string | null; after: string; matches: boolean | null; difference: string | null };
export type CheckRow = CheckResult & { label: string };

function check(bank: string | null, before: string | null, after: string): CheckResult {
  const difference = bank ? bankDifference(new Decimal(after), new Decimal(bank)) : null;
  return { bank, before, after, matches: bank ? difference === null : null, difference: difference ? difference.toFixed() : null };
}

/**
 * Verification of one statement and currency (F22): minimum payment, total debt and, in pesos, available credit, each with
 * the bank's value of the file, the value before the import and the value after it.
 */
export function verificationRows(statement: ReviewStatement, currency: Currency, after: ImportVerification[], before?: ImportVerification[]): CheckRow[] {
  const find = (list: ImportVerification[] | undefined) => list?.find((item) => item.cardId === statement.cardId && item.cutoffDate === statement.cutoffDate && item.currency === currency);
  const now = find(after);
  if (!now) return [];
  const then = find(before);
  const bank = statement.bank.find((item) => item.currency === currency);
  const rows: CheckRow[] = [
    { label: "Pago mínimo", ...check(bank?.minimum ?? null, then?.minimum ?? null, now.minimum) },
    { label: "Deuda total", ...check(bank?.total ?? null, then?.debt ?? null, now.debt) },
  ];
  if (currency === "COP" && now.available) rows.push({ label: "Cupo disponible", ...check(statement.bankAvailable, then?.available ?? null, now.available) });
  return rows;
}

/** Currencies verified for a statement, pesos first. */
export function statementCurrencies(statement: ReviewStatement, after: ImportVerification[]): Currency[] {
  return (["COP", "USD"] as const).filter((currency) => after.some((item) => item.cardId === statement.cardId && item.cutoffDate === statement.cutoffDate && item.currency === currency));
}

/** Rows of the review by group, in the order the owner decides them; registered ones go folded at the end. */
export const reviewGroups: Array<{ status: ReviewStatus; title: string }> = [
  { status: "conflict", title: "En conflicto" },
  { status: "new", title: "Nuevos" },
  { status: "statement_conflict", title: "Revisar al conciliar" },
  { status: "blocked", title: "No se pueden importar" },
  { status: "payment_missing", title: "Pagos del archivo" },
];

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Counts of the header of Movimientos: "4 nuevos · 1 en conflicto · 27 ya registrados · 1 pago", only the ones with a value. */
export function reviewCounts(rows: ReviewRow[]): Array<{ label: string; variant: "paid" | "danger" | "neutral" | "warning" }> {
  const count = (...statuses: ReviewStatus[]) => rows.filter((row) => statuses.includes(row.status)).length;
  const items = [
    { count: count("new"), label: (n: number) => plural(n, "nuevo", "nuevos"), variant: "paid" as const },
    { count: count("conflict"), label: (n: number) => `${n} en conflicto`, variant: "danger" as const },
    { count: count("registered", "payment_registered"), label: (n: number) => plural(n, "ya registrado", "ya registrados"), variant: "neutral" as const },
    { count: count("payment_missing"), label: (n: number) => plural(n, "pago", "pagos"), variant: "warning" as const },
  ];
  return items.filter((item) => item.count > 0).map((item) => ({ label: item.label(item.count), variant: item.variant }));
}

/** Second line of a row: what the bank billed, or how it differs from what is already in Al Corte. */
export function rowDetail(row: ReviewRow): string {
  switch (row.status) {
    case "conflict":
      return row.reason === "subscription_amount"
        ? `Tu suscripción cobró ${formatMoney(row.match!.amount, row.currency)}`
        : `Registraste "${row.match?.merchant || "Sin comercio"}" por el mismo valor`;
    case "statement_conflict":
      return `En Al Corte es de ${formatMoney(row.match!.amount, row.currency)}`;
    case "blocked":
      return row.blocked ?? "No se puede importar";
    case "payment_missing":
    case "payment_registered":
      return "Pago · no se importa";
    default: {
      const kind = row.installment ? `Cuota ${row.installment.current} de ${row.installment.count}` : row.type === "purchase" ? "Una cuota" : typeLabels[row.type] ?? "Movimiento";
      return row.fee ? `${kind} · comisión ${formatMoney(row.fee, "COP")}` : kind;
    }
  }
}

/** What saving does with the decisions: movements to create and conflicts to link ("Es el mismo" only stores the key). */
export function decisionCounts(decisions: Record<string, ImportDecision>): { create: number; link: number } {
  const values = Object.values(decisions);
  return { create: values.filter((value) => value === "import").length, link: values.filter((value) => value === "link").length };
}

/** Label of the main action: "Importar 4 movimientos", or "Enlazar 1" when only links are left. */
export function saveLabel({ create, link }: { create: number; link: number }): string {
  if (create === 0 && link > 0) return `Enlazar ${link}`;
  return `Importar ${plural(create, "movimiento", "movimientos")}`;
}

/** "4 movimientos importados" and the links, after saving. */
export function savedTitle(created: number, linked: number): string {
  const main = `${plural(created, "movimiento importado", "movimientos importados")}`;
  return linked ? `${main} y ${plural(linked, "enlazado", "enlazados")}` : main;
}

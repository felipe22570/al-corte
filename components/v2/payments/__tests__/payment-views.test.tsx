import Decimal from "decimal.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PaymentCandidateView, PaymentPreview, PaymentPrepaymentView } from "@/lib/payment-types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/v2/tarjetas" }));

import { SegmentedLinks } from "../../segmented-links";
import { PaymentForm } from "../payment-form";
import {
  allocationHelp, candidateSublabel, monthlyRateInput, parseAmountField, prepaymentOutcome, purchaseBalanceResult, rateEquivalent, reconcileRows,
  type ReconcileCalculated,
} from "../payment-model";
import { distributionReady, PrepaymentTable } from "../prepayment-table";
import { ReconcileForm, type ReconcileCurrency } from "../reconcile-form";
import { StatementFormPage } from "../statement-form-page";

const today = "2026-11-28";
const candidate = (id: string, extra: Partial<PaymentCandidateView> = {}): PaymentCandidateView => ({ id, label: id, detail: `Compra del 7 nov · 1 cuota`, pending: "100000", plan: null, ...extra });
const applied = (transactionId: string, extra: Partial<PaymentPrepaymentView> = {}): PaymentPrepaymentView => ({ transactionId, amount: "50000", assumed: false, remainingInstallments: 2, nextInstallment: "100000", ...extra });
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("payment model", () => {
  it("reads amounts as the bank prints them, keeping empty apart from zero (D66)", () => {
    expect(parseAmountField("")).toBeNull();
    expect(parseAmountField("1.234,5")?.toString()).toBe("1234.5");
    expect(parseAmountField("0")?.toString()).toBe("0");
    expect(parseAmountField("1,2,3")).toBeUndefined();
    expect(parseAmountField("2,1003", 4)?.toString()).toBe("2.1003");
  });

  it("names each purchase by its installment once billed", () => {
    expect(candidateSublabel(candidate("a", { plan: { count: 12, billed: 4, unbilled: 8 } }))).toBe("Cuota 4 de 12");
    expect(candidateSublabel(candidate("a", { plan: { count: 3, billed: 0, unbilled: 3 }, detail: "Compra del 20 nov · 3 cuotas" }))).toBe("Compra del 20 nov · 3 cuotas");
    expect(candidateSublabel(candidate("a"))).toBe("Compra del 7 nov · 1 cuota");
  });

  it("says what is left of each purchase after the prepayment (R9)", () => {
    const plan = { count: 24, billed: 1, unbilled: 23 };
    const base = { candidate: candidate("a", { pending: "641667", plan }), edited: false, effect: "reduce_term" as const, currency: "COP" as const };
    const reduced = prepaymentOutcome({ ...base, entered: new Decimal(133887), applied: applied("a", { remainingInstallments: 18 }) });
    expect([reduced.left?.toString(), reduced.note]).toEqual(["507780", "De 23 a 18 cuotas"]);
    expect(prepaymentOutcome({ ...base, entered: new Decimal(1000), applied: applied("a", { remainingInstallments: 23 }) }).note).toBe("Quedan 23 cuotas");
    expect(prepaymentOutcome({ ...base, candidate: candidate("a", { pending: "100", plan: { count: 3, billed: 1, unbilled: 2 } }), entered: new Decimal(50), applied: applied("a", { remainingInstallments: 1 }) }).note).toBe("De 2 a 1 cuota");
    expect(prepaymentOutcome({ ...base, effect: "reduce_installment", entered: new Decimal(1000), applied: applied("a", { remainingInstallments: 23, nextInstallment: "27855.09" }) }).note).toBe("23 cuotas de $27.855");
    expect(prepaymentOutcome({ ...base, entered: new Decimal(641667), applied: applied("a", { remainingInstallments: 0 }) })).toEqual({ left: new Decimal(0), note: "Termina" });
    expect(prepaymentOutcome({ ...base, candidate: candidate("b"), entered: new Decimal(10), applied: applied("b", { remainingInstallments: null, nextInstallment: null }) }).note).toBe("Baja el cargo en su extracto");
    // Once the owner changes the distribution the server's plan no longer applies; an invalid or excessive amount shows no balance.
    expect(prepaymentOutcome({ ...base, edited: true, entered: new Decimal(1000), applied: applied("a") })).toEqual({ left: new Decimal(640667), note: null });
    expect(prepaymentOutcome({ ...base, entered: undefined, applied: undefined })).toEqual({ left: null, note: null });
    expect(prepaymentOutcome({ ...base, entered: new Decimal(700000), applied: undefined })).toEqual({ left: null, note: null });
    expect(prepaymentOutcome({ ...base, entered: null, applied: undefined })).toEqual({ left: new Decimal(641667), note: null });
  });

  it("explains whose order the proposal follows (D38)", () => {
    expect(["bancolombia_priority", "oldest_first", "directed"].map((rule) => allocationHelp(rule as never))).toEqual([
      "Orden de tu banco. Puedes cambiar cada abono.", "Primero la compra más antigua. Puedes cambiar cada abono.", "Elige a qué compras abonas.",
    ]);
  });

  const calculated: ReconcileCalculated = { minimum: "1640500", debt: "4180300", interest: "45000", estimated: true, lateRegistered: null };
  const empty = { minimum: "", debt: "", interest: "", late: "" };

  it("compares Al Corte with the bank: empty fields have no result and late interest has no calculated value (D39, D66)", () => {
    const { rows, invalid } = reconcileRows(calculated, empty, [], {});
    expect(invalid).toBe(false);
    expect(rows.map((row) => [row.label, row.alCorte?.toString() ?? null, row.estimated, row.result])).toEqual([
      ["Pago mínimo", "1640500", true, null], ["Deuda total", "4180300", true, null], ["Intereses", "45000", true, null], ["Intereses de mora", null, false, null],
    ]);
    const late = (value: string) => reconcileRows(calculated, { ...empty, late: value }, [], {}).rows[3]!.result;
    expect(late("0")).toEqual({ kind: "ok" });
    expect(late("3.500")).toEqual({ kind: "difference", value: new Decimal(3500) });
  });

  it("replaces the estimated interest with the bank's and adjusts the minimum and the debt", () => {
    const { rows } = reconcileRows(calculated, { minimum: "1.642.700", debt: "4.182.500", interest: "47.200", late: "" }, [], {});
    expect(rows.map((row) => [row.alCorte?.toString(), row.estimated, row.result])).toEqual([
      ["1642700", false, { kind: "ok" }], ["4182500", false, { kind: "ok" }], ["45000", true, { kind: "difference", value: new Decimal(2200) }], [undefined, false, null],
    ]);
    // Within the bank's rounding (up to one peso up) it matches; below it, it is a difference.
    expect(reconcileRows({ ...calculated, estimated: false }, { ...empty, minimum: "1.640.501" }, [], {}).rows[0]!.result).toEqual({ kind: "ok" });
    expect(reconcileRows({ ...calculated, estimated: false }, { ...empty, minimum: "1.640.000" }, [], {}).rows[0]!.result).toEqual({ kind: "difference", value: new Decimal(-500) });
  });

  it("compares current interest without the registered late interest and moves the debt with the bank balances", () => {
    const registered = { ...calculated, estimated: false, interest: "50000", lateRegistered: "5000" };
    expect(reconcileRows(registered, empty, [], {}).rows[2]!.alCorte?.toString()).toBe("45000");
    const purchases = [{ id: "p", calculated: "64.56", bankBalance: null }, { id: "q", calculated: "100", bankBalance: "90" }];
    const { rows, invalid } = reconcileRows({ ...registered, debt: "148.20" }, empty, purchases, { p: "58,10", q: "90" });
    expect(invalid).toBe(false);
    expect(rows[1]!.alCorte?.toString()).toBe("141.74");
    expect(reconcileRows(registered, { ...empty, debt: "abc" }, purchases, {}).invalid).toBe(true);
    expect(reconcileRows(registered, empty, purchases, { p: "1,2,3" }).invalid).toBe(true);
  });

  it("shows the result of the bank balance of each purchase", () => {
    expect(purchaseBalanceResult({ id: "p", calculated: "64.56", bankBalance: null }, "")).toBeNull();
    expect(purchaseBalanceResult({ id: "p", calculated: "64.56", bankBalance: null }, "64,56")).toEqual({ kind: "ok" });
    expect(purchaseBalanceResult({ id: "p", calculated: "64.56", bankBalance: null }, "58,10")).toEqual({ kind: "difference", value: new Decimal("-6.46") });
    expect(purchaseBalanceResult({ id: "p", calculated: "64.56", bankBalance: "58.10" }, "58,10")).toEqual({ kind: "adjusted" });
  });

  it("writes the purchase rate as the bank prints it and its equivalent", () => {
    expect(monthlyRateInput(null)).toBe("");
    expect(monthlyRateInput("0.283288")).toBe("2,1003");
    expect(rateEquivalent("2,1003", "mv")).toBe("Equivale a 28,33% E.A.");
    expect(rateEquivalent("28,3288", "ea")).toBe("Equivale a 2,1003% M.V.");
    expect([rateEquivalent("", "mv"), rateEquivalent("abc", "mv"), rateEquivalent("0", "mv")]).toEqual([null, null, null]);
  });
});

const preview = (extra: Partial<PaymentPreview> = {}): PaymentPreview => ({
  kind: "other", currency: "COP", rule: "bancolombia_priority", effect: "reduce_term", amount: "2000000", pending: "1640500", minimumAmount: "1640500", totalAmount: "4180300",
  toMinimum: "1640500", coversMinimum: true, prepayable: "359500", allocatable: "359500", leftover: "0",
  candidates: [
    candidate("Farmatodo", { pending: "75700", plan: { count: 2, billed: 1, unbilled: 1 } }),
    candidate("Avance", { pending: "641667", plan: { count: 24, billed: 1, unbilled: 23 } }),
  ],
  prepayments: [applied("Farmatodo", { amount: "75700", remainingInstallments: 0 }), applied("Avance", { amount: "283800", assumed: true, remainingInstallments: 13 })],
  ...extra,
});

describe("Registrar pago", () => {
  it("offers the minimum, the total and another value; dollars add the pesos switch", () => {
    const html = renderToStaticMarkup(<PaymentForm statementId="s" currency="COP" today={today} cutoff="2026-11-15" backHref="/extracto" />);
    expect(text(html)).toContain("Mínimo");
    expect(text(html)).toContain("Otro valor —");
    expect(html).toContain('type="radio"');
    expect(html).toContain('min="2026-11-16"');
    expect(html).toContain('max="2026-11-28"');
    expect(html).not.toContain("Pagué con pesos");
    expect(text(html)).toContain("Guardar pago");
    expect(html).toContain('href="/extracto"');
    expect(renderToStaticMarkup(<PaymentForm statementId="s" currency="USD" today={today} cutoff="2026-11-15" backHref="/extracto" />)).toContain('aria-label="Pagué con pesos"');
  });

  it("distributes the prepayment with the bank's order, its assumptions and what is left", () => {
    const html = renderToStaticMarkup(<PrepaymentTable preview={preview()} currency="COP" distribution={{ Farmatodo: "75.700", Avance: "283.800" }} onDistributionChange={() => {}} effect="reduce_term" onEffectChange={() => {}} />);
    const content = text(html);
    expect(content).toContain("Abono a capital");
    expect(content).toContain("Reducir plazo");
    expect(content).toContain("Cuota 1 de 24");
    expect(content).toContain("Termina");
    expect(content).toContain("De 23 a 13 cuotas");
    expect(content).toContain("Supuesto");
    expect(content).toContain("Orden de tu banco. Puedes cambiar cada abono.");
    expect(distributionReady(preview(), { Farmatodo: "75.700", Avance: "283.800" })).toBe(true);
    const short = renderToStaticMarkup(<PrepaymentTable preview={preview()} currency="COP" distribution={{ Farmatodo: "75.700", Avance: "200.000" }} onDistributionChange={() => {}} effect="reduce_term" onEffectChange={() => {}} />);
    expect(text(short)).toContain("Falta repartir $83.800.");
    expect(text(short)).not.toContain("De 23 a 13 cuotas");
    expect(distributionReady(preview(), { Farmatodo: "75.700", Avance: "200.000" })).toBe(false);
    expect(distributionReady(preview(), { Farmatodo: "x" })).toBe(false);
  });

  it("switches the currency with links to each page", () => {
    const html = renderToStaticMarkup(<SegmentedLinks label="Moneda del pago" options={[{ href: "/pago", label: "Pesos", current: false }, { href: "/pago?moneda=usd", label: "Dólares", current: true }]} />);
    expect(html).toContain('aria-label="Moneda del pago"');
    expect(html).toMatch(/href="\/pago\?moneda=usd"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/pago\?moneda=usd"/);
  });
});

const currencies: ReconcileCurrency[] = [
  { currency: "COP", calculated: { minimum: "1640500", debt: "4180300", interest: "47200", estimated: false, lateRegistered: null }, bank: { minimum: "1640500", debt: null, interest: null, lateInterest: null },
    purchases: [{ id: "a", label: "Avance sucursal virtual", detail: "20 oct", calculated: "641667", bankBalance: null }] },
  { currency: "USD", calculated: { minimum: "9", debt: "148.20", interest: "3.82", estimated: true, lateRegistered: null }, bank: { minimum: null, debt: null, interest: null, lateInterest: null },
    purchases: [{ id: "b", label: "Curso", detail: "3 nov", calculated: "64.56", bankBalance: "58.10" }] },
];

describe("Conciliar", () => {
  it("shows Al Corte against the bank per currency, the rate and the balances per purchase", () => {
    const content = text(renderToStaticMarkup(<ReconcileForm statementId="s" today={today} backHref="/extracto" currencies={currencies} rateEa="0.283288" reconciled={false} />));
    expect(content).toContain("Pesos Al Corte Banco Resultado");
    expect(content).toContain("Dólares Al Corte Banco Resultado");
    expect(content).toContain("Cuadra");
    expect(content).toContain("Intereses de mora");
    expect(content).toContain("Estimado");
    expect(content).toContain("Equivale a 28,33% E.A.");
    expect(content).toContain("Saldo por compra");
    expect(content).toContain("Plan ajustado al saldo del banco");
    expect(content).toContain("Guardar conciliación");
    expect(content).toContain("Guardar sin conciliar");
    expect(content).not.toContain("Reabrir");
  });

  it("keeps the mark of a reconciled statement and offers to reopen it", () => {
    const content = text(renderToStaticMarkup(<ReconcileForm statementId="s" today={today} backHref="/extracto" currencies={currencies.slice(0, 1)} rateEa={null} reconciled />));
    expect(content).toContain("Guardar cambios");
    expect(content).toContain("Reabrir conciliación");
    expect(content).not.toContain("Guardar sin conciliar");
    expect(content).not.toContain("Dólares");
  });

  it("shows the form only for a cut statement", () => {
    const base = { card: { id: "c", name: "Visa", last4: "4521", color: "card-1" as const }, cutoff: "2026-12-15", statement: { id: "s" } };
    const open = text(renderToStaticMarkup(<StatementFormPage data={{ ...base, closed: false }} title="Registrar pago" today={today} openNote="Podrás registrar pagos cuando corte"><p>Formulario</p></StatementFormPage>));
    expect(open).toContain("Corta el 15 dic");
    expect(open).toContain("Podrás registrar pagos cuando corte");
    expect(open).not.toContain("Formulario");
    expect(open).toContain("Extracto de diciembre");
    const cut = text(renderToStaticMarkup(<StatementFormPage data={{ ...base, closed: true }} title="Conciliar" today={today} openNote="x" wide><p>Formulario</p></StatementFormPage>));
    expect(cut).toContain("Formulario");
    expect(text(renderToStaticMarkup(<StatementFormPage data={{ ...base, closed: true, statement: null }} title="Conciliar" today={today} openNote="x"><p>Formulario</p></StatementFormPage>))).toContain("Aún no hay movimientos en este extracto.");
  });
});

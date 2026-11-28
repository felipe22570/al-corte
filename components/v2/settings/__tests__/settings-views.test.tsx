import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SettingsPage } from "@/lib/queries/settings-page";
import type { CardRecord } from "@/lib/settings-types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/v2/ajustes" }));
vi.mock("@/lib/actions/auth", () => ({ signOut: vi.fn() }));

import { CardForm } from "../card-form";
import { cardFormDefaults, cardFormHints, cardFormInput } from "../card-form-model";
import { SettingsView } from "../settings-view";
import { aiUsageText, cardTermsLine, lastAlertText, rateDateText, relativeDay, trmText } from "../settings-model";

const today = "2026-11-22";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const card = (extra: Partial<CardRecord> = {}): CardRecord => ({
  id: "visa", name: "Visa", bank: "Banco Andino", network: "Visa", last4: "4521", creditLimit: "10000000.00", advanceFee: "6840.00", handlingFee: "0.00",
  cutoffDay: 15, paymentDay: 2, purchaseRateEa: "0.2833", advanceRateEa: "0.285", amortizationMethod: "fixed_principal", interestMode: "on_balance",
  usdDefaultInstallments: 36, paymentAllocationRule: "bancolombia_priority", hasInstallmentPurchases: true, color: "card-1", archivedAt: null, ...extra,
});

describe("settings model", () => {
  it("writes AI spending, the latest alert, the TRM and a card's terms", () => {
    expect(aiUsageText("0.2234", "5")).toEqual({ spent: "US$ 0,22", budget: "5,00" });
    expect([relativeDay(today, today), relativeDay("2026-11-21", today), relativeDay("2026-11-02", today)]).toEqual(["hoy", "ayer", "2 nov"]);
    expect(lastAlertText({ date: today, time: "12:27" }, today)).toBe("Última alerta hoy, 12:27");
    expect(lastAlertText(null, today)).toBe("Sin alertas todavía");
    expect([rateDateText(today, today), rateDateText("2026-11-21", today), rateDateText("2026-11-14", today)]).toEqual(["Hoy, 22 nov", "Ayer, 21 nov", "14 nov"]);
    expect(trmText("3461.92")).toBe("$3.461,92");
    expect(cardTermsLine(card())).toBe("Corte 15 · Pago 2 · 28,33% E.A. · Intereses sobre saldo");
    expect(cardTermsLine(card({ interestMode: "per_installment" }))).toContain("Intereses en cada cuota");
  });
});

describe("card form model", () => {
  it("starts a new card empty with the first free color, and an existing one in Colombian format", () => {
    expect(cardFormDefaults(null, ["card-1", "card-3"])).toMatchObject({ name: "", creditLimit: "", advanceFee: "", purchaseRateEa: "", usdDefaultInstallments: "", color: "card-2", network: "Visa" });
    expect(cardFormDefaults(null, ["card-1", "card-2", "card-3", "card-4", "card-5", "card-6"]).color).toBe("card-1");
    expect(cardFormDefaults(card(), [])).toMatchObject({ creditLimit: "10.000.000", advanceFee: "6.840", handlingFee: "0", purchaseRateEa: "28,33", advanceRateEa: "28,5", cutoffDay: 15, usdDefaultInstallments: 36 });
  });

  it("reads empty optional costs as no cost and keeps typed values", () => {
    expect(cardFormInput({ ...cardFormDefaults(null, []), advanceFee: " ", handlingFee: "", usdDefaultInstallments: "" })).toMatchObject({ advanceFee: "0", handlingFee: "0", usdDefaultInstallments: 1 });
    expect(cardFormInput({ ...cardFormDefaults(card(), []) })).toMatchObject({ advanceFee: "6.840", usdDefaultInstallments: 36 });
  });

  it("shows help only when the field that motivates it changes", () => {
    const values = cardFormDefaults(card(), []);
    expect(cardFormHints(card(), values)).toEqual({ cycle: null, rates: null });
    expect(cardFormHints(card(), { ...values, cutoffDay: "16" }).cycle).toBe("El corte nuevo solo afecta movimientos nuevos");
    expect(cardFormHints(card(), { ...values, paymentDay: "5" }).cycle).toBe("El día de pago nuevo solo afecta movimientos nuevos");
    expect(cardFormHints(card(), { ...values, advanceRateEa: "30" }).rates).toBe("Las tasas nuevas no cambian cuotas existentes");
    expect(cardFormHints(null, values)).toEqual({ cycle: null, rates: null });
  });
});

const page = (extra: Partial<SettingsPage> = {}): SettingsPage => {
  const active = [card(), card({ id: "master", name: "Mastercard", last4: "7788", color: "card-2", interestMode: "per_installment", creditLimit: "15000000.00" })];
  const archived = [card({ id: "old", name: "Visa vieja", bank: "Banco del Sur", last4: "2099", color: "card-6", archivedAt: "2026-10-01T00:00:00Z" })];
  const categories = [{ id: "c1", name: "Mercado", icon: "shopping-cart", archivedAt: null }, { id: "c2", name: "Ropa", icon: "ellipsis", archivedAt: null }];
  return {
    cards: [...active, ...archived], activeCards: active, archivedCards: archived, categories, activeCategories: categories, captureEnabled: true,
    aliases: [{ id: "a1", cardId: "master", last4: "3310" }], categoryCounts: { c1: 42 }, lastAlert: { date: today, time: "12:27" },
    aiUsage: { spent: "0.22", budget: "5" }, latestRate: { date: today, usdCop: "3461.92" }, ...extra,
  };
};

describe("Ajustes", () => {
  it("shows cards, categories with counts, capture, data and account", () => {
    const html = renderToStaticMarkup(<SettingsView data={page()} email="tu@correo.com" today={today} />);
    const content = text(html);
    for (const expected of ["Visa Banco Andino ···· 4521", "Corte 15 · Pago 2 · 28,33% E.A. · Intereses sobre saldo", "Cupo $10.000.000", "Editar", "Visa vieja Banco del Sur ···· 2099", "Archivada", "Desarchivar",
      "Categorías", "Mercado 42", "Ropa", "Recibir alertas de compra", "Última alerta hoy, 12:27", "Otros números de tarjeta", "···· 3310", "Uso de IA este mes", "US$ 0,22", "de 5,00",
      "Importar extracto", "JSON completo", "CSV", "TRM", "Hoy, 22 nov", "$3.461,92", "Tema", "Sistema", "Correo", "tu@correo.com", "Cerrar sesión"]) expect(content).toContain(expected);
    expect(html).toContain('href="/v2/ajustes/tarjetas/visa"');
    expect(html).toContain('href="/v2/ajustes/importar"');
    expect(html).toContain('href="/ajustes/exportar?formato=json"');
    expect(html).toContain('href="/ajustes/exportar?formato=csv&amp;tabla=transactions"');
    // The 13 tables of the export, not the 5 of the mockup.
    expect(html.match(/<option value="[a-z_]+"/g)?.filter((option) => !option.includes("master") && !option.includes("visa"))).toHaveLength(13);
    expect(content).not.toContain("archivadas");
  });

  it("leaves out what has no value", () => {
    const content = text(renderToStaticMarkup(<SettingsView data={page({ cards: [], activeCards: [], archivedCards: [], activeCategories: [], aliases: [], lastAlert: null, latestRate: null })} email={null} today={today} />));
    expect(content).toContain("Sin tarjetas");
    expect(content).toContain("Sin categorías");
    expect(content).toContain("Sin alertas todavía");
    // The CSV list names those tables too, so the rows are checked by their own text.
    expect(content).not.toContain("Virtuales o reexpedidas");
    expect(content).not.toContain("$3.461,92");
    expect(content).not.toContain("Correo");
  });
});

describe("Formulario de tarjeta", () => {
  it("edits a card in four blocks, without the prepayment effect, with the interest mode locked", () => {
    const content = text(renderToStaticMarkup(<CardForm card={card()} usedColors={["card-1"]} />));
    for (const expected of ["Tarjeta", "Ciclo y cupo", "Tasas y cargos", "Cómo cobra el banco", "Franquicia", "American Express", "Cuotas en dólares", "Capital fijo", "Bloqueado", "Sobre el saldo", "Orden de Bancolombia", "Guardar", "Cancelar", "Archivar tarjeta"]) expect(content).toContain(expected);
    expect(content).not.toContain("Efecto del abono");
    expect(content).not.toContain("solo afecta movimientos nuevos");
  });

  it("creates a card with empty fields and their examples", () => {
    const html = renderToStaticMarkup(<CardForm card={null} usedColors={[]} />);
    expect(html).toContain('placeholder="Visa Oro"');
    expect(html).toContain('placeholder="10.000.000"');
    expect(text(html)).toContain("En cada cuota");
    expect(text(html)).not.toContain("Archivar tarjeta");
    expect(text(html)).not.toContain("Bloqueado");
  });
});

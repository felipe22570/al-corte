import { describe, expect, it } from "vitest";
import { appRoutes, revalidationPatterns, safeInternalPath } from "@/lib/routes";

describe("app routes", () => {
  it("builds every screen at its definitive path", () => {
    expect(appRoutes.home).toBe("/");
    expect(appRoutes.months).toBe("/meses");
    expect(appRoutes.month("2026-12")).toBe("/meses/2026-12");
    expect(appRoutes.cards).toBe("/tarjetas");
    expect(appRoutes.card("c1")).toBe("/tarjetas/c1");
    expect(appRoutes.statement("c1", "2026-11-15")).toBe("/tarjetas/c1/extractos/2026-11-15");
    expect(appRoutes.statementPayment("c1", "2026-11-15")).toBe("/tarjetas/c1/extractos/2026-11-15/pago");
    expect(appRoutes.statementReconcile("c1", "2026-11-15")).toBe("/tarjetas/c1/extractos/2026-11-15/conciliar");
    expect(appRoutes.movements()).toBe("/movimientos");
    expect(appRoutes.movements({ mes: "2026-11", tarjeta: "c1", q: "", tipo: undefined, pagina: 2 })).toBe("/movimientos?mes=2026-11&tarjeta=c1&pagina=2");
    expect(appRoutes.movement("t1")).toBe("/movimientos/t1");
    expect(appRoutes.editMovement("t1")).toBe("/movimientos/t1/editar");
    expect(appRoutes.newMovement()).toBe("/movimientos/nuevo");
    expect(appRoutes.newMovement({ draftId: "d1" })).toBe("/movimientos/nuevo?borrador=d1");
    expect(appRoutes.drafts).toBe("/por-confirmar");
    expect(appRoutes.subscriptions).toBe("/suscripciones");
    expect(appRoutes.subscription("s1")).toBe("/suscripciones#suscripcion-s1");
    expect(appRoutes.settings).toBe("/ajustes");
    expect(appRoutes.newCard).toBe("/ajustes/tarjetas/nueva");
    expect(appRoutes.editCard("c1")).toBe("/ajustes/tarjetas/c1");
    expect(appRoutes.importStatement).toBe("/ajustes/importar");
    expect(appRoutes.exportData({ formato: "csv", tabla: "cards" })).toBe("/ajustes/exportar?formato=csv&tabla=cards");
    expect(appRoutes.exportData({ formato: "json" })).toBe("/ajustes/exportar?formato=json");
    expect(appRoutes.login).toBe("/login");
  });

  it("lists the revalidation patterns, with the layout first and dynamic ones as pages", () => {
    const patterns = revalidationPatterns();
    expect(patterns[0]).toEqual({ path: "/", type: "layout" });
    expect(patterns).toContainEqual({ path: "/" });
    expect(patterns).toContainEqual({ path: "/meses/[mes]", type: "page" });
    expect(patterns).toContainEqual({ path: "/tarjetas/[id]/extractos/[cutoff]/pago", type: "page" });
    expect(patterns.filter(({ path }) => path.includes("[")).every(({ type }) => type === "page")).toBe(true);
    expect(patterns.every(({ path }) => !path.startsWith("/v2"))).toBe(true);
  });
});

describe("safe internal path", () => {
  it("keeps internal paths with their query and fragment", () => {
    expect(safeInternalPath("/tarjetas/c1", "/")).toBe("/tarjetas/c1");
    expect(safeInternalPath("/movimientos?mes=2026-11#x", "/")).toBe("/movimientos?mes=2026-11#x");
  });

  it("falls back for anything that could leave the app", () => {
    for (const value of ["https://example.com", "//example.com", "/\\example.com", "\\\\example.com", "javascript:alert(1)", "tarjetas", "", "/a\nb", "/a\u0000", 42, null, undefined, `/${"a".repeat(1100)}`]) {
      expect(safeInternalPath(value, "/")).toBe("/");
    }
  });
});

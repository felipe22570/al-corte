import { beforeEach, expect, it, vi } from "vitest";

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath }));
import { revalidateCaptureViews, revalidateFinancialViews, revalidateStatementViews } from "@/lib/revalidate-views";

beforeEach(() => revalidatePath.mockClear());

it("invalidates every affected route pattern including old and new payment months", () => {
  revalidateFinancialViews();
  expect(revalidatePath).toHaveBeenCalledWith("/");
  expect(revalidatePath).toHaveBeenCalledWith("/movimientos");
  expect(revalidatePath).toHaveBeenCalledWith("/meses/[mes]", "page");
  expect(revalidatePath).toHaveBeenCalledWith("/tarjetas/[id]", "page");
  expect(revalidatePath).toHaveBeenCalledWith("/tarjetas/[id]/extractos/[cutoff]", "page");
  expect(revalidatePath).toHaveBeenCalledWith("/movimientos/[id]", "page");
  expect(revalidatePath).toHaveBeenCalledWith("/movimientos/nuevo");
  expect(revalidatePath).toHaveBeenCalledWith("/movimientos/[id]/editar", "page");
});

it("invalidates the layout with the navigation counter and every screen pattern", () => {
  revalidateFinancialViews();
  expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  expect(revalidatePath).toHaveBeenCalledWith("/tarjetas");
  expect(revalidatePath).toHaveBeenCalledWith("/tarjetas/[id]/extractos/[cutoff]/conciliar", "page");
  expect(revalidatePath).toHaveBeenCalledWith("/por-confirmar");
  expect(revalidatePath.mock.calls.every(([path]) => !String(path).startsWith("/v2"))).toBe(true);
});

it("invalidates the statement, its card and its payment month", () => {
  revalidateStatementViews({ card_id: "c1", cutoff_date: "2026-11-15", due_date: "2026-12-02" });
  expect(revalidatePath).toHaveBeenCalledWith("/tarjetas/c1");
  expect(revalidatePath).toHaveBeenCalledWith("/tarjetas/c1/extractos/2026-11-15");
  expect(revalidatePath).toHaveBeenCalledWith("/meses/2026-12");
  expect(revalidatePath).toHaveBeenCalledWith("/");
  expect(revalidatePath).toHaveBeenCalledWith("/meses/[mes]", "page");
});

it("invalidates capture settings", () => {
  revalidateCaptureViews();
  for (const path of ["/ajustes", "/", "/por-confirmar"]) expect(revalidatePath).toHaveBeenCalledWith(path);
});

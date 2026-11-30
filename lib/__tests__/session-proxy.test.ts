import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ claims: null as Record<string, unknown> | null }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: auth.claims ? { claims: auth.claims } : null, error: null }) } }),
}));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "http://127.0.0.1:54321", publishableKey: "publishable" }) }));

import { requiresSession, updateSession } from "@/lib/supabase/proxy";

const request = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));

describe("session proxy", () => {
  beforeEach(() => { auth.claims = null; });

  it("sends any screen without a session to the login", async () => {
    for (const path of ["/", "/tarjetas", "/meses/2026-12", "/movimientos/nuevo?borrador=x", "/ajustes/exportar"]) {
      const response = await updateSession(request(path));
      expect(response.status).toBe(307);
      expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
      expect(new URL(response.headers.get("location")!).search).toBe("");
    }
  });

  it("lets a screen through with a session", async () => {
    auth.claims = { sub: "owner" };
    const response = await updateSession(request("/tarjetas"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("leaves the login, the callback, the ingest route and static files open", async () => {
    for (const path of ["/login", "/auth/callback?code=x", "/api/ingest/alerts", "/icon.svg"]) {
      const response = await updateSession(request(path));
      expect(response.headers.get("location")).toBeNull();
    }
    expect(requiresSession("/")).toBe(true);
    expect(requiresSession("/login")).toBe(false);
    expect(requiresSession("/loginx")).toBe(true);
    expect(requiresSession("/authx")).toBe(true);
  });
});

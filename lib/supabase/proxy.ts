import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { appRoutes } from "@/lib/routes";
import { getSupabaseEnv } from "./env";

/** Prefixes that answer without a session: the magic-link callback and the signed alert ingest (R10). */
const PUBLIC_PREFIXES = ["/auth/", "/api/"];

/**
 * Paths that need a session before rendering: every screen of the app. The app layout checks it too; the proxy also does
 * so no page or loading skeleton streams without a session. The login, the public routes and static files stay open.
 */
export function requiresSession(pathname: string): boolean {
  if (pathname === appRoutes.login || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return false;
  // Metadata files such as /icon.svg or /robots.txt.
  return !/\.[a-z0-9]+$/i.test(pathname.split("/").at(-1) ?? "");
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = getSupabaseEnv();
  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { data } = await supabase.auth.getClaims();

  if (!data?.claims && requiresSession(request.nextUrl.pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    const redirect = NextResponse.redirect(login);
    // Keep any cookie the session refresh changed (for example, a cleared expired session).
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  return response;
}

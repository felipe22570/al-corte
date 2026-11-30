/** App routes (D63): every link is built here, so no screen writes a path by hand. */
type QueryValue = string | number | null | undefined;

function withQuery(path: string, query: Record<string, QueryValue> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export const appRoutes = {
  home: "/",
  months: "/meses",
  month: (month: string) => `/meses/${month}`,
  cards: "/tarjetas",
  card: (cardId: string) => `/tarjetas/${cardId}`,
  statement: (cardId: string, cutoffDate: string) => `/tarjetas/${cardId}/extractos/${cutoffDate}`,
  statementPayment: (cardId: string, cutoffDate: string) => `/tarjetas/${cardId}/extractos/${cutoffDate}/pago`,
  statementReconcile: (cardId: string, cutoffDate: string) => `/tarjetas/${cardId}/extractos/${cutoffDate}/conciliar`,
  movements: (query?: Record<string, QueryValue>) => withQuery("/movimientos", query),
  movement: (id: string) => `/movimientos/${id}`,
  editMovement: (id: string) => `/movimientos/${id}/editar`,
  newMovement: (options: { draftId?: string } = {}) => withQuery("/movimientos/nuevo", { borrador: options.draftId }),
  drafts: "/por-confirmar",
  subscriptions: "/suscripciones",
  subscription: (id: string) => `/suscripciones#suscripcion-${id}`,
  settings: "/ajustes",
  newCard: "/ajustes/tarjetas/nueva",
  editCard: (cardId: string) => `/ajustes/tarjetas/${cardId}`,
  importStatement: "/ajustes/importar",
  exportData: (query: { formato: "json" | "csv"; tabla?: string }) => withQuery("/ajustes/exportar", query),
  login: "/login",
};

export type AppRoutes = typeof appRoutes;

/** Route patterns for `revalidatePath`; dynamic ones need the `page` type. */
export function revalidationPatterns(): Array<{ path: string; type?: "page" | "layout" }> {
  const routes = appRoutes;
  return [
    // The layout carries the navigation counter and covers every page beneath it.
    { path: routes.home, type: "layout" },
    { path: routes.home },
    { path: routes.months },
    { path: routes.cards },
    { path: routes.movements() },
    { path: routes.newMovement() },
    { path: routes.drafts },
    { path: routes.subscriptions },
    { path: routes.settings },
    { path: routes.newCard },
    { path: routes.importStatement },
    { path: routes.month("[mes]"), type: "page" },
    { path: routes.card("[id]"), type: "page" },
    { path: routes.statement("[id]", "[cutoff]"), type: "page" },
    { path: routes.statementPayment("[id]", "[cutoff]"), type: "page" },
    { path: routes.statementReconcile("[id]", "[cutoff]"), type: "page" },
    { path: routes.movement("[id]"), type: "page" },
    { path: routes.editMovement("[id]"), type: "page" },
    { path: routes.editCard("[id]"), type: "page" },
  ];
}

/**
 * A destination received from the client, accepted only as an internal path of the app (no scheme, host, protocol-relative
 * `//`, backslashes or control characters). Returns `fallback` otherwise, so an action never redirects outside the app.
 */
export function safeInternalPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const parsed = new URL(value, "http://al-corte.invalid");
    if (parsed.origin !== "http://al-corte.invalid") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

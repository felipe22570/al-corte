import { revalidatePath } from "next/cache";
import { paymentMonth } from "@/lib/domain/months";
import { appRoutes, revalidationPatterns } from "@/lib/routes";

/**
 * Financial writes can affect multiple installments, historical comparisons,
 * projections and identities. Route patterns cover both previous and new
 * references without relying on Next.js's temporary router-cache behavior.
 */
export function revalidateFinancialViews() {
  for (const { path, type } of revalidationPatterns()) {
    if (type) revalidatePath(path, type);
    else revalidatePath(path);
  }
}

/** A statement change: its card, the statement, its payment month and home, then every financial view. */
export function revalidateStatementViews(statement: { card_id: string; cutoff_date: string; due_date: string }) {
  revalidatePath(appRoutes.card(statement.card_id));
  revalidatePath(appRoutes.statement(statement.card_id, statement.cutoff_date));
  revalidatePath(appRoutes.month(paymentMonth(statement.due_date)));
  revalidatePath(appRoutes.home);
  revalidateFinancialViews();
}

/** Capture settings and card aliases: settings, home and the drafts inbox. */
export function revalidateCaptureViews() {
  revalidatePath(appRoutes.settings);
  revalidatePath(appRoutes.home);
  revalidatePath(appRoutes.drafts);
}

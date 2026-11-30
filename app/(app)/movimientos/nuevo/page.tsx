import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { ExpenseForm } from "@/components/movements/expense-form";
import { PageHeader } from "@/components/page-header";
import { todayInBogota } from "@/lib/domain/dates";
import { loadNewTransactionForm } from "@/lib/queries/transaction-form";
import { appRoutes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ borrador?: string }> }): Promise<Metadata> {
  return { title: (await searchParams).borrador ? "Confirmar movimiento" : "Nuevo gasto" };
}

/** Nuevo gasto (plan 51, F2) and, with `?borrador=`, confirming a captured draft with every field (plan 52, F18). */
export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ borrador?: string }> }) {
  const { borrador } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const form = await loadNewTransactionForm(supabase, user.id, today, borrador);
  // A draft that is no longer open goes back to the inbox.
  if (!form) redirect(appRoutes.drafts);
  const { cards, categories, latestRate, existingCutoffs, merchantHistory, captured } = form;
  const header = captured
    ? <PageHeader title="Confirmar movimiento" trail={[{ href: appRoutes.drafts, label: "Por confirmar" }]} back={{ href: appRoutes.drafts, label: "Por confirmar" }} />
    : <PageHeader title="Nuevo gasto" back={{ href: appRoutes.home, label: "Inicio" }} />;
  return <div className="mx-auto flex w-full max-w-245 flex-col gap-6 max-md:gap-3">
    {header}
    {cards.length
      ? <ExpenseForm userId={user.id} cards={cards} categories={categories} today={today} latestRate={latestRate} existingCutoffs={existingCutoffs} merchantHistory={merchantHistory} captured={captured} />
      : <EmptyState title="Sin tarjetas" text="Agrega una tarjeta para registrar gastos." action={<Link href={appRoutes.newCard}>Agregar tarjeta</Link>} />}
  </div>;
}

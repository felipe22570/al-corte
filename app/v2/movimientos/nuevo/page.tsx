import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/v2/empty-state";
import { ExpenseForm } from "@/components/v2/movements/expense-form";
import { PageHeader } from "@/components/v2/page-header";
import { todayInBogota } from "@/lib/domain/dates";
import { loadNewTransactionForm } from "@/lib/queries/transaction-form";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ borrador?: string }> }): Promise<Metadata> {
  return { title: (await searchParams).borrador ? "Confirmar movimiento" : "Nuevo gasto" };
}

/** Nuevo gasto (plan 51, F2) and, with `?borrador=`, confirming a captured draft with every field (plan 52, F18). */
export default async function V2NewExpensePage({ searchParams }: { searchParams: Promise<{ borrador?: string }> }) {
  const { borrador } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const form = await loadNewTransactionForm(supabase, user.id, today, borrador);
  // A draft that is no longer open goes back to the inbox.
  if (!form) redirect(v2Routes.drafts);
  const { cards, categories, latestRate, existingCutoffs, merchantHistory, captured } = form;
  const header = captured
    ? <PageHeader title="Confirmar movimiento" trail={[{ href: v2Routes.drafts, label: "Por confirmar" }]} back={{ href: v2Routes.drafts, label: "Por confirmar" }} />
    : <PageHeader title="Nuevo gasto" back={{ href: v2Routes.home, label: "Inicio" }} />;
  return <div className="ui:mx-auto ui:flex ui:w-full ui:max-w-245 ui:flex-col ui:gap-6 ui:max-md:gap-3">
    {header}
    {cards.length
      ? <ExpenseForm userId={user.id} cards={cards} categories={categories} today={today} latestRate={latestRate} existingCutoffs={existingCutoffs} merchantHistory={merchantHistory} captured={captured} />
      : <EmptyState title="Sin tarjetas" text="Agrega una tarjeta para registrar gastos." action={<Link href={v2Routes.newCard}>Agregar tarjeta</Link>} />}
  </div>;
}

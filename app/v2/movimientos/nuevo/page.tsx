import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/v2/empty-state";
import { ExpenseForm } from "@/components/v2/movements/expense-form";
import { PageHeader } from "@/components/v2/page-header";
import { todayInBogota } from "@/lib/domain/dates";
import { loadNewTransactionForm } from "@/lib/queries/transaction-form";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Nuevo gasto" };

/** Nuevo gasto (plan 51, F2). Confirming a captured draft (`?borrador=`) arrives in step 52. */
export default async function V2NewExpensePage() {
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const form = (await loadNewTransactionForm(supabase, user.id, today))!;
  const { cards, categories, latestRate, existingCutoffs, merchantHistory } = form;
  return <div className="ui:mx-auto ui:flex ui:w-full ui:max-w-245 ui:flex-col ui:gap-6 ui:max-md:gap-3">
    <PageHeader title="Nuevo gasto" back={{ href: v2Routes.home, label: "Inicio" }} />
    {cards.length
      ? <ExpenseForm userId={user.id} cards={cards} categories={categories} today={today} latestRate={latestRate} existingCutoffs={existingCutoffs} merchantHistory={merchantHistory} />
      : <EmptyState title="Sin tarjetas" text="Agrega una tarjeta para registrar gastos." action={<Link href={v2Routes.newCard}>Agregar tarjeta</Link>} />}
  </div>;
}

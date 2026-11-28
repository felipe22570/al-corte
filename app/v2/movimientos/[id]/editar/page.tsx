import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Alert } from "@/components/v2/alert";
import { DetailsForm } from "@/components/v2/movements/details-form";
import { ExpenseForm } from "@/components/v2/movements/expense-form";
import { PageHeader } from "@/components/v2/page-header";
import { todayInBogota } from "@/lib/domain/dates";
import { loadTransactionEditForm } from "@/lib/queries/transaction-form";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Editar movimiento" };

export default async function V2EditMovementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const form = await loadTransactionEditForm(supabase, user.id, id, today);
  if (!form) notFound();
  const header = (title: string) => <PageHeader trail={[{ href: v2Routes.movements(), label: "Movimientos" }, { href: v2Routes.movement(id), label: title }]} back={{ href: v2Routes.movement(id), label: "Movimiento" }} title="Editar movimiento" />;
  if (form.mode === "details") {
    return <div className="ui:mx-auto ui:flex ui:w-full ui:max-w-215 ui:flex-col ui:gap-6 ui:max-md:gap-3">
      {header(form.details.merchant || "Movimiento")}
      <DetailsForm id={id} payment={form.type === "payment"} categories={form.categories} initial={form.details} locked={form.locked} today={today} />
    </div>;
  }
  const { cards, categories, existingCutoffs, latestRate, cardArchived, categoryArchived, original, hasPaidInstallments, initial } = form;
  return <div className="ui:mx-auto ui:flex ui:w-full ui:max-w-245 ui:flex-col ui:gap-6 ui:max-md:gap-3">
    {header(initial.merchant || "Movimiento")}
    {cardArchived && <Alert tone="warning" title="Tarjeta archivada">Elige una tarjeta activa para guardar.</Alert>}
    {categoryArchived && <Alert tone="warning" title="Categoría archivada">Elige otra o Sin categoría para guardar.</Alert>}
    {cards.length
      ? <ExpenseForm userId={user.id} cards={cards} categories={categories} today={today} latestRate={latestRate} existingCutoffs={existingCutoffs} edit={{ id, original, hasPaidInstallments, initial }} />
      : <Alert tone="warning" title="Sin tarjetas activas">Necesitas una tarjeta activa para editar este movimiento.</Alert>}
  </div>;
}

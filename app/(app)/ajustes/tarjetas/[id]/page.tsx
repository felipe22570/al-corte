import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CardForm } from "@/components/settings/card-form";
import { PageHeader } from "@/components/page-header";
import { loadCardForm } from "@/lib/queries/settings-page";
import { appRoutes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Editar tarjeta" };

export default async function EditCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, user } = await requireUser();
  const data = await loadCardForm(supabase, user.id, id);
  if (!data?.card) notFound();
  return <div className="mx-auto flex w-full max-w-form flex-col gap-6 max-md:gap-3">
    <PageHeader title="Editar tarjeta" back={{ href: appRoutes.settings, label: "Ajustes" }} trail={[{ href: appRoutes.settings, label: "Ajustes" }, { href: appRoutes.cards, label: "Tarjetas" }]} />
    <CardForm card={data.card} usedColors={data.usedColors} />
  </div>;
}

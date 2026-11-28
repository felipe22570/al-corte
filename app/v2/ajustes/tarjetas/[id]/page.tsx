import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CardForm } from "@/components/v2/settings/card-form";
import { PageHeader } from "@/components/v2/page-header";
import { loadCardForm } from "@/lib/queries/settings-page";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Editar tarjeta" };

export default async function V2EditCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, user } = await requireUser();
  const data = await loadCardForm(supabase, user.id, id);
  if (!data?.card) notFound();
  return <div className="ui:mx-auto ui:flex ui:w-full ui:max-w-form ui:flex-col ui:gap-6 ui:max-md:gap-3">
    <PageHeader title="Editar tarjeta" back={{ href: v2Routes.settings, label: "Ajustes" }} trail={[{ href: v2Routes.settings, label: "Ajustes" }, { href: v2Routes.cards, label: "Tarjetas" }]} />
    <CardForm card={data.card} usedColors={data.usedColors} />
  </div>;
}

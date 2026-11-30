import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CardForm } from "@/components/settings/card-form";
import { PageHeader } from "@/components/page-header";
import { loadCardForm } from "@/lib/queries/settings-page";
import { appRoutes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Nueva tarjeta" };

export default async function NewCardPage() {
  const { supabase, user } = await requireUser();
  const data = await loadCardForm(supabase, user.id, null);
  if (!data) notFound();
  return <div className="mx-auto flex w-full max-w-form flex-col gap-6 max-md:gap-3">
    <PageHeader title="Nueva tarjeta" back={{ href: appRoutes.settings, label: "Ajustes" }} trail={[{ href: appRoutes.settings, label: "Ajustes" }, { href: appRoutes.cards, label: "Tarjetas" }]} />
    <CardForm card={null} usedColors={data.usedColors} />
  </div>;
}

import type { Metadata } from "next";
import Link from "next/link";
import { DraftList } from "@/components/v2/drafts/draft-list";
import { EmptyState } from "@/components/v2/empty-state";
import { PageHeader } from "@/components/v2/page-header";
import { SavedToast } from "@/components/v2/saved-toast";
import { todayInBogota } from "@/lib/domain/dates";
import { loadDraftReview } from "@/lib/queries/draft-review";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Por confirmar" };

export default async function V2DraftsPage({ searchParams }: { searchParams: Promise<{ confirmado?: string }> }) {
  const { confirmado } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const { drafts, cards, categories, cardLabels, captureEnabled } = await loadDraftReview(supabase, user.id, today);
  const count = drafts.length;
  return <div className="ui:mx-auto ui:flex ui:w-full ui:max-w-245 ui:flex-col ui:gap-6 ui:max-md:gap-3">
    <PageHeader title="Por confirmar" back={{ href: v2Routes.home, label: "Inicio" }}
      actions={<span className="ui:text-support ui:text-text-2">{count > 0 && `${count} ${count === 1 ? "movimiento" : "movimientos"} · `}captura {captureEnabled ? "activa" : "apagada"}</span>} />
    {count === 0
      ? <EmptyState title="Nada por confirmar" text="Las alertas de tus tarjetas llegan aquí."
        action={!captureEnabled && <Link href={v2Routes.settings}>Activar en Ajustes</Link>} />
      : <DraftList drafts={drafts} cards={cards} categories={categories} labels={Object.fromEntries(cardLabels)} today={today} />}
    {confirmado === "1" && <SavedToast text="Movimiento confirmado" />}
  </div>;
}

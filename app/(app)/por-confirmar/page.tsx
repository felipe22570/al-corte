import type { Metadata } from "next";
import Link from "next/link";
import { DraftList } from "@/components/drafts/draft-list";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SavedToast } from "@/components/saved-toast";
import { todayInBogota } from "@/lib/domain/dates";
import { loadDraftReview } from "@/lib/queries/draft-review";
import { appRoutes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Por confirmar" };

export default async function DraftsPage({ searchParams }: { searchParams: Promise<{ confirmado?: string }> }) {
  const { confirmado } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const { drafts, cards, categories, cardLabels, captureEnabled } = await loadDraftReview(supabase, user.id, today);
  const count = drafts.length;
  return <div className="mx-auto flex w-full max-w-245 flex-col gap-6 max-md:gap-3">
    <PageHeader title="Por confirmar" back={{ href: appRoutes.home, label: "Inicio" }}
      actions={<span className="text-support text-text-2">{count > 0 && `${count} ${count === 1 ? "movimiento" : "movimientos"} · `}captura {captureEnabled ? "activa" : "apagada"}</span>} />
    {count === 0
      ? <EmptyState title="Nada por confirmar" text="Las alertas de tus tarjetas llegan aquí."
        action={!captureEnabled && <Link href={appRoutes.settings}>Activar en Ajustes</Link>} />
      : <DraftList drafts={drafts} cards={cards} categories={categories} labels={Object.fromEntries(cardLabels)} today={today} />}
    {confirmado === "1" && <SavedToast text="Movimiento confirmado" />}
  </div>;
}

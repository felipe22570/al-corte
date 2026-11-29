import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { MovementView } from "@/components/v2/movements/movement-view";
import { SavedToast } from "@/components/v2/saved-toast";
import { todayInBogota } from "@/lib/domain/dates";
import { loadMovementView } from "@/lib/queries/movement-view";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Movimiento" };

export default async function V2MovementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cuotas?: string; actualizado?: string }> }) {
  const { id } = await params;
  const { cuotas, actualizado } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const data = await loadMovementView(supabase, user.id, id, today);
  if (!data) notFound();
  return <>
    <MovementView data={data} today={today} allInstallments={cuotas === "todas"} moreHref={`${v2Routes.movement(id)}?cuotas=todas`} />
    {actualizado === "1" && <SavedToast text="Movimiento actualizado" />}
  </>;
}

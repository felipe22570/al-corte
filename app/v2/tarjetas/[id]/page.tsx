import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CardView } from "@/components/v2/cards/card-view";
import { todayInBogota } from "@/lib/domain/dates";
import { historyMonthCapacity, historyMonthNextBlock } from "@/lib/domain/months";
import { loadCardOverview } from "@/lib/queries/card-overview";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Tarjeta" };

export default async function V2CardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cuotas?: string; historial?: string }> }) {
  const { id } = await params;
  const { cuotas, historial } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const overview = await loadCardOverview(supabase, user.id, id, today, { historySize: historyMonthCapacity(historial) });
  if (!overview) notFound();
  const query = new URLSearchParams({ historial: historyMonthNextBlock(historial), ...(cuotas === "todas" ? { cuotas } : {}) });
  return <CardView overview={overview} today={today} allPurchases={cuotas === "todas"} historyHref={overview.historyNextBefore ? `${v2Routes.card(id)}?${query}` : null} />;
}

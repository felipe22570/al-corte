import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StatementView } from "@/components/v2/cards/statement-view";
import { isValidIsoDate, todayInBogota } from "@/lib/domain/dates";
import { loadStatementView } from "@/lib/queries/statement-view";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Extracto" };

export default async function V2StatementPage({ params, searchParams }: { params: Promise<{ id: string; cutoff: string }>; searchParams: Promise<{ movimientos?: string }> }) {
  const { id, cutoff } = await params;
  const { movimientos } = await searchParams;
  if (!z.uuid().safeParse(id).success || !isValidIsoDate(cutoff)) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const data = await loadStatementView(supabase, user.id, id, cutoff, today);
  if (!data) notFound();
  return <StatementView data={data} today={today} allEntries={movimientos === "todos"} moreHref={`${v2Routes.statement(id, cutoff)}?movimientos=todos`} />;
}

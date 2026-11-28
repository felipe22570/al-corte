import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MonthView } from "@/components/v2/months/month-view";
import { todayInBogota } from "@/lib/domain/dates";
import { parsePaymentMonth } from "@/lib/domain/months";
import { formatMonth } from "@/lib/format";
import { loadMonthPage } from "@/lib/queries/month-page";
import { requireUser } from "@/lib/supabase/require-user";

export async function generateMetadata({ params }: { params: Promise<{ mes: string }> }): Promise<Metadata> {
  const { mes } = await params;
  return { title: parsePaymentMonth(mes) ? formatMonth(mes, "long") : "Mes" };
}

export default async function V2MonthPage({ params }: { params: Promise<{ mes: string }> }) {
  const { mes } = await params;
  if (!parsePaymentMonth(mes)) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const page = await loadMonthPage(supabase, user.id, today, mes);
  if (!page) notFound();
  return <MonthView page={page} today={today} />;
}

import type { Metadata } from "next";
import { HomeView } from "@/components/v2/home/home-view";
import { todayInBogota } from "@/lib/domain/dates";
import { loadHome } from "@/lib/queries/home";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Inicio" };

export default async function V2HomePage({ searchParams }: { searchParams: Promise<{ guardado?: string }> }) {
  const { guardado } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  return <HomeView home={await loadHome(supabase, user.id, today)} today={today} saved={guardado === "1"} />;
}

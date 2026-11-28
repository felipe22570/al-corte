import type { Metadata } from "next";
import { CardListView } from "@/components/v2/cards/card-list-view";
import { todayInBogota } from "@/lib/domain/dates";
import { loadCardList } from "@/lib/queries/card-list";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Tarjetas" };

export default async function V2CardsPage() {
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  return <CardListView list={await loadCardList(supabase, user.id, today)} today={today} />;
}

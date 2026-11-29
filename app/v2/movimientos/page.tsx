import type { Metadata } from "next";
import { MovementListView } from "@/components/v2/movements/movement-list-view";
import { SavedToast } from "@/components/v2/saved-toast";
import { todayInBogota } from "@/lib/domain/dates";
import { loadMovementList } from "@/lib/queries/movement-view";
import { requireUser } from "@/lib/supabase/require-user";
import { parseHistoryFilters } from "@/lib/validation/history-filters";

export const metadata: Metadata = { title: "Movimientos" };

export default async function V2MovementsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const params = await searchParams;
  // D5: Movimientos filters by purchase month; the current one by default.
  const filters = parseHistoryFilters(params, today.slice(0, 7));
  return <>
    <MovementListView data={await loadMovementList(supabase, user.id, filters, today)} filters={filters} today={today} />
    {params.eliminado === "1" && <SavedToast text="Movimiento eliminado" />}
  </>;
}

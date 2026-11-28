import type { Metadata } from "next";
import { SavedToast } from "@/components/v2/saved-toast";
import { SettingsView } from "@/components/v2/settings/settings-view";
import { todayInBogota } from "@/lib/domain/dates";
import { loadSettingsPage } from "@/lib/queries/settings-page";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Ajustes" };

const notices: Record<string, string> = { guardada: "Tarjeta guardada", archivada: "Tarjeta archivada" };

export default async function V2SettingsPage({ searchParams }: { searchParams: Promise<{ tarjeta?: string }> }) {
  const { tarjeta } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const notice = tarjeta && Object.hasOwn(notices, tarjeta) ? notices[tarjeta] : null;
  return <>
    <SettingsView data={await loadSettingsPage(supabase, user.id, today)} email={user.email ?? null} today={today} />
    {notice && <SavedToast text={notice} />}
  </>;
}

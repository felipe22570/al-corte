import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Assistant } from "@/components/assistant/assistant";
import { OverlayRoot } from "@/components/overlay-root";
import { countOpenDrafts } from "@/lib/queries/drafts";
import { requireUser } from "@/lib/supabase/require-user";

/**
 * Every screen behind the session: navigation with the drafts counter, checked here and in the proxy, and the assistant,
 * mounted here so its conversation follows the navigation (D84).
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { supabase, user } = await requireUser();
  const draftCount = await countOpenDrafts(supabase, user.id);
  return <>
    <AppShell draftCount={draftCount}>{children}</AppShell>
    <Assistant />
    <OverlayRoot />
  </>;
}

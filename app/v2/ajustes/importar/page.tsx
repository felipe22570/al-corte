import type { Metadata } from "next";
import { ImportFlow } from "@/components/v2/import/import-flow";
import { PageHeader } from "@/components/v2/page-header";
import { todayInBogota } from "@/lib/domain/dates";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Importar extracto" };

export default async function V2ImportPage() {
  await requireUser();
  return <>
    <PageHeader title="Importar extracto" back={{ href: v2Routes.settings, label: "Ajustes" }} trail={[{ href: v2Routes.settings, label: "Ajustes" }, { href: v2Routes.importStatement, label: "Importar" }]} />
    <ImportFlow today={todayInBogota()} />
  </>;
}

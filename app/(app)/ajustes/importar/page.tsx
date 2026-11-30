import type { Metadata } from "next";
import { ImportFlow } from "@/components/import/import-flow";
import { PageHeader } from "@/components/page-header";
import { todayInBogota } from "@/lib/domain/dates";
import { appRoutes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Importar extracto" };

export default async function ImportPage() {
  await requireUser();
  return <>
    <PageHeader title="Importar extracto" back={{ href: appRoutes.settings, label: "Ajustes" }} trail={[{ href: appRoutes.settings, label: "Ajustes" }, { href: appRoutes.importStatement, label: "Importar" }]} />
    <ImportFlow today={todayInBogota()} />
  </>;
}

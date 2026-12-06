import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DesignCatalog } from "@/components/design-catalog";
import { gallerySampleCharts, gallerySampleConversation } from "@/lib/assistant/chart-samples";

export const metadata: Metadata = { title: "Componentes" };

function ThemeColumn({ theme, title, children }: { theme: "dark" | "light"; title: string; children: ReactNode }) {
  return <section data-ui-theme={theme} aria-labelledby={`tema-${theme}`} className="flex min-w-0 flex-col gap-4 rounded-hero bg-ground p-6 text-text max-md:p-3">
    <h2 id={`tema-${theme}`} className="m-0 text-label uppercase text-text-3">{title}</h2>
    {children}
  </section>;
}

/**
 * Internal gallery of the components and states (equivalent to docs/mockups/v2/estados.html), for the owner to
 * review them in both themes. Behind the session like every screen.
 */
export default async function DesignGalleryPage() {
  const [charts, conversation] = await Promise.all([gallerySampleCharts(), gallerySampleConversation()]);
  return <>
    <h1 className="m-0 font-display text-title">Componentes</h1>
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <ThemeColumn theme="dark" title="Oscuro"><DesignCatalog idPrefix="oscuro" charts={charts} conversation={conversation} /></ThemeColumn>
      <ThemeColumn theme="light" title="Claro"><DesignCatalog idPrefix="claro" charts={charts} conversation={conversation} /></ThemeColumn>
    </div>
  </>;
}

import Link from "next/link";
import { signOut } from "@/lib/actions/auth";
import type { IsoDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/format";
import type { SettingsPage } from "@/lib/queries/settings-page";
import { appRoutes } from "@/lib/routes";
import { Button, ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { UnarchiveCardButton } from "../cards/unarchive-card-button";
import { Chip } from "../chip";
import { PageHeader } from "../page-header";
import { Panel } from "../panel";
import { BackupLinks } from "./backup-links";
import { CapturePanel } from "./capture-panel";
import { CategoryTags } from "./category-tags";
import { SettingRow } from "./setting-row";
import { cardTermsLine, rateDateText, trmText } from "./settings-model";
import { ThemeControl } from "./theme-control";

/**
 * Ajustes (plan 53): cards (with the archived ones to unarchive), categories with their number of
 * movements, email capture, data (import, backup and TRM in force), appearance and account. No main action.
 */
export function SettingsView({ data, email, today }: { data: SettingsPage; email: string | null; today: IsoDate }) {
  return <>
    <PageHeader title="Ajustes" />
    <Panel title="Tarjetas" titleId="ajustes-tarjetas" actions={<ButtonLink href={appRoutes.newCard}>Agregar</ButtonLink>}>
      <div>
      {data.cards.length === 0 && <SettingRow label="Sin tarjetas" detail="Agrega la primera para empezar." />}
      {data.activeCards.map((card) => <SettingRow key={card.id}
        label={<span className="inline-flex min-w-0 items-center gap-2.5"><CardDot color={card.color} /><Link href={appRoutes.card(card.id)} className="wrap-anywhere text-text no-underline">{card.name} {card.bank} ···· {card.last4}</Link></span>}
        detail={<span className="block pl-5.5">{cardTermsLine(card)}</span>}>
        <span className="tabular-nums text-text-2">Cupo <span className="text-text">{formatMoney(card.creditLimit, "COP")}</span></span>
        <ButtonLink href={appRoutes.editCard(card.id)} variant="link" aria-label={`Editar ${card.name}`}>Editar</ButtonLink>
      </SettingRow>)}
      {data.archivedCards.map((card) => <SettingRow key={card.id}
        label={<span className="inline-flex min-w-0 flex-wrap items-center gap-2.5 text-text-2"><CardDot color={card.color} className="opacity-50" />{card.name} {card.bank} ···· {card.last4}<Chip>Archivada</Chip></span>}>
        <UnarchiveCardButton id={card.id} name={card.name} />
      </SettingRow>)}
      </div>
    </Panel>
    <section aria-labelledby="ajustes-categorias" className="flex min-w-0 flex-col gap-4 rounded-panel bg-surface p-6 max-md:p-4">
      <CategoryTags categories={data.activeCategories} counts={data.categoryCounts} />
    </section>
    <CapturePanel enabled={data.captureEnabled} cards={data.activeCards.map((card) => ({ id: card.id, name: card.name, last4: card.last4, color: card.color }))}
      aliases={data.aliases} lastAlert={data.lastAlert} aiUsage={data.aiUsage} today={today} />
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] items-start gap-6 max-md:gap-3">
      <Panel title="Datos" titleId="ajustes-datos">
        <div>
        <SettingRow label="Importar extracto"><ButtonLink href={appRoutes.importStatement} variant="link">Importar</ButtonLink></SettingRow>
        <SettingRow label="Respaldo"><BackupLinks /></SettingRow>
        {data.latestRate && <SettingRow label="TRM" detail={rateDateText(data.latestRate.date, today)}>
          <span className="tabular-nums">{trmText(data.latestRate.usdCop)}</span>
        </SettingRow>}
        </div>
      </Panel>
      <Panel title="Apariencia y cuenta" titleId="ajustes-cuenta">
        <div>
        <SettingRow label="Tema"><ThemeControl /></SettingRow>
        {email && <SettingRow label="Correo"><span className="wrap-anywhere text-text-2">{email}</span></SettingRow>}
        <SettingRow label="Sesión">
          <form action={signOut}><Button type="submit" variant="link">Cerrar sesión</Button></form>
        </SettingRow>
        </div>
      </Panel>
    </div>
  </>;
}

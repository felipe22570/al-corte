import Link from "next/link";
import { signOut } from "@/lib/actions/auth";
import type { IsoDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/format";
import type { SettingsPage } from "@/lib/queries/settings-page";
import { v2Routes } from "@/lib/routes";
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
 * Ajustes of the new interface (plan 53): cards (with the archived ones to unarchive), categories with their number of
 * movements, email capture, data (import, backup and TRM in force), appearance and account. No main action.
 */
export function SettingsView({ data, email, today }: { data: SettingsPage; email: string | null; today: IsoDate }) {
  return <>
    <PageHeader title="Ajustes" />
    <Panel title="Tarjetas" titleId="ajustes-tarjetas" actions={<ButtonLink href={v2Routes.newCard}>Agregar</ButtonLink>}>
      <div>
      {data.cards.length === 0 && <SettingRow label="Sin tarjetas" detail="Agrega la primera para empezar." />}
      {data.activeCards.map((card) => <SettingRow key={card.id}
        label={<span className="ui:inline-flex ui:min-w-0 ui:items-center ui:gap-2.5"><CardDot color={card.color} /><Link href={v2Routes.card(card.id)} className="ui:wrap-anywhere ui:text-text ui:no-underline">{card.name} {card.bank} ···· {card.last4}</Link></span>}
        detail={<span className="ui:block ui:pl-5.5">{cardTermsLine(card)}</span>}>
        <span className="ui:tabular-nums ui:text-text-2">Cupo <span className="ui:text-text">{formatMoney(card.creditLimit, "COP")}</span></span>
        <ButtonLink href={v2Routes.editCard(card.id)} variant="link" aria-label={`Editar ${card.name}`}>Editar</ButtonLink>
      </SettingRow>)}
      {data.archivedCards.map((card) => <SettingRow key={card.id}
        label={<span className="ui:inline-flex ui:min-w-0 ui:flex-wrap ui:items-center ui:gap-2.5 ui:text-text-2"><CardDot color={card.color} className="ui:opacity-50" />{card.name} {card.bank} ···· {card.last4}<Chip>Archivada</Chip></span>}>
        <UnarchiveCardButton id={card.id} name={card.name} />
      </SettingRow>)}
      </div>
    </Panel>
    <section aria-labelledby="ajustes-categorias" className="ui:flex ui:min-w-0 ui:flex-col ui:gap-4 ui:rounded-panel ui:bg-surface ui:p-6 ui:max-md:p-4">
      <CategoryTags categories={data.activeCategories} counts={data.categoryCounts} />
    </section>
    <CapturePanel enabled={data.captureEnabled} cards={data.activeCards.map((card) => ({ id: card.id, name: card.name, last4: card.last4, color: card.color }))}
      aliases={data.aliases} lastAlert={data.lastAlert} aiUsage={data.aiUsage} today={today} />
    <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] ui:items-start ui:gap-6 ui:max-md:gap-3">
      <Panel title="Datos" titleId="ajustes-datos">
        <div>
        <SettingRow label="Importar extracto"><ButtonLink href={v2Routes.importStatement} variant="link">Importar</ButtonLink></SettingRow>
        <SettingRow label="Respaldo"><BackupLinks /></SettingRow>
        {data.latestRate && <SettingRow label="TRM" detail={rateDateText(data.latestRate.date, today)}>
          <span className="ui:tabular-nums">{trmText(data.latestRate.usdCop)}</span>
        </SettingRow>}
        </div>
      </Panel>
      <Panel title="Apariencia y cuenta" titleId="ajustes-cuenta">
        <div>
        <SettingRow label="Tema"><ThemeControl /></SettingRow>
        {email && <SettingRow label="Correo"><span className="ui:wrap-anywhere ui:text-text-2">{email}</span></SettingRow>}
        <SettingRow label="Sesión">
          <form action={signOut}><Button type="submit" variant="link">Cerrar sesión</Button></form>
        </SettingRow>
        </div>
      </Panel>
    </div>
  </>;
}

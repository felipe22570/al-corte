import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/v2/alert";
import { cardsInMonths, type CardIdentity } from "@/components/v2/months/month-model";
import { MonthsTable, type MonthGroup } from "@/components/v2/months/months-table";
import { PageHeader } from "@/components/v2/page-header";
import { Panel } from "@/components/v2/panel";
import { todayInBogota } from "@/lib/domain/dates";
import { historyMonthCapacity, historyMonthNextBlock } from "@/lib/domain/months";
import { formatMonth } from "@/lib/format";
import { loadMonthList } from "@/lib/queries/month-list";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Meses" };

/** Future months shown before "Ver N meses más". */
const FUTURE_PREVIEW = 5;

export default async function V2MonthsPage({ searchParams }: { searchParams: Promise<{ historial?: string; proximos?: string }> }) {
  const { historial, proximos } = await searchParams;
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const { overview, cards } = await loadMonthList(supabase, user.id, today, historyMonthCapacity(historial));
  const allFuture = proximos === "todos";
  const future = allFuture ? overview.future : overview.future.slice(0, FUTURE_PREVIEW);
  const hidden = overview.future.length - future.length;
  const identities: CardIdentity[] = cards.map((card) => ({ id: card.id, name: card.name, last4: card.last4, color: card.color, archived: card.archived }));
  const shown = [overview.current, ...future, ...overview.history];
  const lastFuture = overview.future.at(-1)?.month;
  const overdueMonths = [...overview.overdue.months.keys()].sort();
  const query = (values: Record<string, string | undefined>) => {
    const params = new URLSearchParams(Object.entries(values).filter((entry): entry is [string, string] => !!entry[1]));
    return params.size ? `${v2Routes.months}?${params}` : v2Routes.months;
  };
  const groups: MonthGroup[] = [
    { key: "actual", title: "Este mes", months: [overview.current] },
    ...(overview.future.length ? [{
      key: "proximos", title: "Próximos", months: future,
      footer: (hidden > 0 || (overview.hasLaterCommitments && lastFuture)) && <span className="ui:flex ui:flex-wrap ui:gap-4">
        {hidden > 0 && <Link href={query({ proximos: "todos", historial })} scroll={false}>Ver {hidden === 1 ? "1 mes más" : `${hidden} meses más`}</Link>}
        {overview.hasLaterCommitments && lastFuture && <span className="ui:text-text-3">Tienes compromisos después de {formatMonth(lastFuture, "long").toLocaleLowerCase("es-CO")}</span>}
      </span>,
    }] : []),
    ...(overview.history.length ? [{
      key: "anteriores", title: "Anteriores", months: overview.history,
      footer: overview.historyNextBefore && <Link href={query({ historial: historyMonthNextBlock(historial), proximos: allFuture ? "todos" : undefined })} scroll={false}>Cargar 12 más</Link>,
    }] : []),
  ];
  return <>
    <PageHeader trail={[{ href: v2Routes.home, label: "Inicio" }]} back={{ href: v2Routes.home, label: "Inicio" }} title="Meses" />
    {overdueMonths.length > 0 && <Alert tone="danger" title="Extractos vencidos" action={<span className="ui:flex ui:flex-wrap ui:gap-x-4 ui:gap-y-1">
      {/* D23: every affected month is reachable from the alert. */}
      {overdueMonths.map((month) => <Link key={month} href={v2Routes.month(month)}>Ver {formatMonth(month, overdueMonths.some((other) => other.slice(0, 4) !== month.slice(0, 4)) ? "long" : "name").toLocaleLowerCase("es-CO")}</Link>)}
    </span>}>sin marcar como pagados</Alert>}
    <Panel label="Meses de pago">
      <MonthsTable caption="Meses de pago" cards={cardsInMonths(shown, identities)} today={today} groups={groups} />
    </Panel>
  </>;
}

import Decimal from "decimal.js";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatMoney, formatPercent, formatRate } from "@/lib/format";
import { Alert } from "../alert";
import { Chip } from "../chip";
import { cx } from "../cx";
import { InfoTip } from "../info-tip";
import { heroSurface, heroTheme } from "../panel";
import { Row, RowList } from "../row";

/** What "Así queda" shows (F3, F10, F21): computed by the form from the same plan it saves. */
export type ExpenseSummaryData = {
  currency: Currency;
  firstInstallment: string;
  firstInstallmentCop: string | null;
  count: number;
  firstCutoff: IsoDate;
  dueDate: IsoDate;
  /** Estimated interest of the plan (D54); null when the type has no installments. */
  interest: Decimal | null;
  amount: Decimal;
  percent: Decimal | null;
  exceedsThreshold: boolean;
  onBalance: boolean;
  /** In-progress purchase (F10, D49). */
  tracking: { current: number; count: number; original: number | null; alone: boolean } | null;
  /** D41: an advance shows its rate and fee. */
  advance: { rateEa: string; fee: string } | null;
};

const RATE_NOTE = "Se conserva la tasa original si mantienes la tarjeta y el tipo. Si los cambias, se usa la vigente.";

function head(data: ExpenseSummaryData) {
  if (data.tracking) return `Cuota ${data.tracking.current} de ${data.tracking.count}`;
  return data.count > 1 ? `al mes · ${data.count} cuotas` : "Una cuota";
}

/** What the plan adds below its numbers: in-progress notes and the 20 % alert (F10, F21). Shared by both layouts. */
function SummaryNotes({ data, today }: { data: ExpenseSummaryData; today: IsoDate }) {
  const { tracking } = data;
  const left = tracking ? tracking.count - tracking.current : 0;
  return <>
    {tracking && <span className="ui:text-support ui:text-text-3">{left === 0 ? "Es la última cuota." : left === 1 ? "Te falta 1 cuota después de esta." : `Te faltan ${left} cuotas después de esta.`}</span>}
    {tracking?.original && <span className="ui:text-support ui:text-text-3">Según tu saldo, el plan queda en {tracking.count} cuotas en lugar de {tracking.original}.</span>}
    {tracking?.alone && <span className="ui:text-support ui:text-text-3">El extracto del {formatDateShort(data.firstCutoff, today)} solo tendrá esta cuota.</span>}
    {data.exceedsThreshold && !tracking && data.percent && <Alert title={`Diferir cuesta un ${formatPercent(data.percent)} más`} />}
  </>;
}

/** "Así queda": installment, first cutoff and payment, estimated interest and total, as the plan will be saved. */
export function ExpenseSummary({ data, today, rateNote }: { data: ExpenseSummaryData; today: IsoDate; rateNote?: boolean }) {
  const { currency, interest, tracking } = data;
  return <section aria-label="Así queda" {...heroTheme} className={cx("ui:flex ui:min-w-0 ui:flex-col ui:gap-4 ui:rounded-hero ui:p-6", heroSurface)}>
    <span className="ui:inline-flex ui:items-center ui:gap-2 ui:text-label ui:uppercase ui:text-text-3">Así queda{rateNote && <InfoTip>{RATE_NOTE}</InfoTip>}</span>
    <div className="ui:flex ui:flex-col ui:gap-1">
      <span className="ui:inline-flex ui:flex-wrap ui:items-baseline ui:gap-x-2">
        <span className="ui:font-display ui:text-amount ui:tabular-nums">{formatMoney(data.firstInstallment, currency)}</span>
        <span className="ui:text-text-2">{head(data)}</span>
      </span>
      {data.firstInstallmentCop && <span className="ui:text-support ui:text-text-3">≈ {formatMoney(data.firstInstallmentCop, "COP")}</span>}
    </div>
    <RowList>
      <Row label="Corte" value={formatDateShort(data.firstCutoff, today)} />
      <Row label={tracking ? "Pago" : "Primer pago"} value={formatDateShort(data.dueDate, today)} />
      {interest && <Row label={<span className="ui:inline-flex ui:items-center ui:gap-2">{tracking ? "Intereses restantes" : "Intereses"}{!interest.isZero() && <Chip variant="estimated">Estimado</Chip>}{data.onBalance && <InfoTip>Tu banco cobra los intereses sobre el saldo, en una línea de cada extracto.</InfoTip>}</span>}
        value={interest.isZero() ? "Sin intereses" : formatMoney(interest, currency)} />}
      {interest && !interest.isZero() && !tracking && <Row label="Total" value={formatMoney(data.amount.plus(interest), currency)} />}
      {data.advance && <Row label="Tasa de avances" value={formatRate(data.advance.rateEa)} />}
      {data.advance && <Row label="Comisión" value={tracking ? "Sin comisión nueva" : formatMoney(data.advance.fee, "COP")} />}
    </RowList>
    <SummaryNotes data={data} today={today} />
  </section>;
}

/** The phone line above "Guardar": the installment, its estimated interest, and the cutoff and payment it lands on. */
export function ExpenseSummaryLine({ data, today }: { data: ExpenseSummaryData; today: IsoDate }) {
  const { currency, interest } = data;
  return <span className="ui:flex ui:flex-col ui:gap-1">
    <span className="ui:flex ui:flex-wrap ui:items-baseline ui:justify-between ui:gap-x-3 ui:gap-y-1">
      <span><span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(data.firstInstallment, currency)}</span> <span className="ui:text-text-2">{data.tracking ? `cuota ${data.tracking.current} de ${data.tracking.count}` : data.count > 1 ? "al mes" : "una cuota"}</span></span>
      {interest && !interest.isZero() && <span className="ui:inline-flex ui:items-center ui:gap-2 ui:text-support ui:text-text-2">Intereses {formatMoney(interest, currency)}<Chip variant="estimated">Estimado</Chip></span>}
    </span>
    <span className="ui:text-support ui:text-text-3">Corte {formatDateShort(data.firstCutoff, today)} · {data.tracking ? "pago" : "primer pago"} {formatDateShort(data.dueDate, today)}</span>
  </span>;
}

/** On phones "Así queda" is hidden: its notes, the 20 % alert and the advance rate go in the form instead (F10, F21, D41). */
export function ExpenseSummaryNotes({ data, today, rateNote }: { data: ExpenseSummaryData; today: IsoDate; rateNote?: boolean }) {
  const { tracking } = data;
  const hasNotes = !!tracking || (data.exceedsThreshold && !!data.percent) || !!data.advance || !!rateNote;
  if (!hasNotes) return null;
  return <div className="ui:flex ui:flex-col ui:gap-2">
    {rateNote && <span className="ui:inline-flex ui:items-center ui:gap-2 ui:text-support ui:text-text-3">Tasa al editar<InfoTip>{RATE_NOTE}</InfoTip></span>}
    {data.advance && <span className="ui:text-support ui:text-text-3">Tasa de avances {formatRate(data.advance.rateEa)}{tracking ? " · sin comisión nueva" : ""}</span>}
    <SummaryNotes data={data} today={today} />
  </div>;
}

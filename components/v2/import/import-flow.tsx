"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { reviewStatementImport, saveStatementImport } from "@/lib/actions/statement-import";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatExchangeRate, formatMoney } from "@/lib/format";
import type { ImportDecision, ReviewRow, ReviewStatement } from "@/lib/import/monthly-review";
import type { ImportRunResult, ImportVerification } from "@/lib/import/run-monthly-import";
import { v2Routes } from "@/lib/routes";
import { FormActions } from "../form-actions";
import { Alert } from "../alert";
import { Button, ButtonLink, buttonClasses } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { cx } from "../cx";
import { InfoTip } from "../info-tip";
import { Panel } from "../panel";
import { Segmented } from "../segmented";
import { decisionCounts, reviewCounts, reviewGroups, rowDetail, saveLabel, savedTitle, statementCurrencies, verificationRows, type CheckRow } from "./import-model";

type Done = Extract<ImportRunResult, { ok: true }>;
const conflictOptions: Array<{ value: ImportDecision; label: string }> = [{ value: "skip", label: "No importar" }, { value: "link", label: "Es el mismo" }, { value: "import", label: "Nuevo" }];
const currencyNames = { COP: "Pesos", USD: "Dólares" } as const;

function statementLabel(statement: ReviewStatement, today: IsoDate): string {
  return `${statement.cardName} ···· ${statement.last4} · corte ${formatDateShort(statement.cutoffDate, today)}`;
}

function Result({ row, currency }: { row: CheckRow; currency: "COP" | "USD" }) {
  if (row.matches === null) return <span className="ui:text-text-3">—</span>;
  if (row.matches) return <Chip variant="paid">Cuadra</Chip>;
  const difference = Number(row.difference) > 0 ? `+${formatMoney(row.difference!, currency)}` : formatMoney(row.difference!, currency);
  return <span className="ui:inline-flex ui:items-center ui:gap-2"><span className="ui:tabular-nums ui:text-text-2">{difference}</span><Chip variant="warning">Revisar</Chip></span>;
}

/** Bank, before, after and result of each figure of a statement and currency (importar.html). */
function VerificationTable({ statement, verification, before }: { statement: ReviewStatement; verification: ImportVerification[]; before?: ImportVerification[] }) {
  return <>{statementCurrencies(statement, verification).map((currency) => {
    const rows = verificationRows(statement, currency, verification, before);
    const current = verification.find((item) => item.cardId === statement.cardId && item.cutoffDate === statement.cutoffDate && item.currency === currency);
    const kept = current && statement.bank.some((item) => item.currency === currency && ((item.minimum && current.realMinimum && Number(item.minimum) !== Number(current.realMinimum)) || (item.total && current.realTotal && Number(item.total) !== Number(current.realTotal))));
    return <div key={currency} className="ui:overflow-x-auto">
      <table className="ui:w-full ui:min-w-136 ui:border-collapse ui:text-body">
        <caption className="ui:sr-only">Verificación en {currencyNames[currency].toLowerCase()}</caption>
        <thead><tr className="ui:text-label ui:uppercase ui:text-text-3">
          <th scope="col" className="ui:pb-2.5 ui:pr-3 ui:text-left ui:font-semibold">{currencyNames[currency]}</th>
          {["Banco", "Antes", "Después", "Resultado"].map((header) => <th key={header} scope="col" className="ui:px-3 ui:pb-2.5 ui:text-right ui:font-semibold ui:last:pr-0">{header}</th>)}
        </tr></thead>
        <tbody>{rows.map((row) => <tr key={row.label} className="ui:border-t ui:border-line">
          <th scope="row" className="ui:py-3 ui:pr-3 ui:text-left ui:font-normal">
            <span className="ui:inline-flex ui:items-center ui:gap-2">{row.label}
              {row.label === "Cupo disponible" && current && Number(current.usdNet) !== 0 && <InfoTip label="Cómo se valoran los dólares">{current.trm ? `Dólares con la TRM del corte: ${formatExchangeRate(current.trm)}.` : "Falta la TRM del corte: usa la vigente y puede no coincidir con el banco."}</InfoTip>}
            </span>
          </th>
          <td className="ui:px-3 ui:py-3 ui:text-right ui:tabular-nums">{row.bank ? formatMoney(row.bank, currency) : "—"}</td>
          <td className="ui:px-3 ui:py-3 ui:text-right ui:tabular-nums ui:text-text-2">{row.before ? formatMoney(row.before, currency) : "—"}</td>
          <td className="ui:px-3 ui:py-3 ui:text-right ui:tabular-nums">{formatMoney(row.after, currency)}</td>
          <td className="ui:py-3 ui:pl-3 ui:text-right"><Result row={row} currency={currency} /></td>
        </tr>)}</tbody>
      </table>
      {kept && <p className="ui:m-0 ui:pt-2 ui:text-support ui:text-text-3">Se conservan los valores del banco que ya tenías.</p>}
    </div>;
  })}</>;
}

function ReviewLine({ row, today, showCard, children }: { row: ReviewRow; today: IsoDate; showCard: string | null; children?: ReactNode }) {
  // On a phone the conflict choice takes its own line; a checkbox or a link stays next to the amount.
  const wide = row.status === "conflict";
  return <li className="ui:grid ui:grid-cols-[minmax(0,1fr)_auto_auto] ui:items-center ui:gap-x-4 ui:gap-y-2 ui:border-t ui:border-line ui:py-3 ui:md:grid-cols-[4.5rem_minmax(0,1fr)_8rem_auto]">
    <span className="ui:text-text-2 ui:max-md:hidden">{formatDateShort(row.date, today)}</span>
    <span className="ui:flex ui:min-w-0 ui:flex-col ui:gap-0.5">
      <span className="ui:wrap-anywhere">{row.merchant || "Sin comercio"}</span>
      <span className="ui:text-support ui:text-text-3"><span className="ui:md:hidden">{formatDateShort(row.date, today)} · </span>{showCard && `${showCard} · `}{rowDetail(row)}</span>
    </span>
    <span className="ui:text-right ui:font-semibold ui:tabular-nums">{formatMoney(row.amount, row.currency)}</span>
    <span className={cx("ui:flex ui:justify-end", wide && "ui:max-md:col-span-3")}>{children}</span>
  </li>;
}

/**
 * Importar extracto of the new interface (plan 53, F22): choosing the file reviews it right away; the review shows the
 * verification against the bank (before and after), the lines by group and the file's payments, which are never imported
 * and are offered to "Registrar pago". The file stays in the browser and travels on each review and on saving (D55).
 */
export function ImportFlow({ today }: { today: IsoDate }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Done | null>(null);
  const [before, setBefore] = useState<ImportVerification[] | undefined>(undefined);
  const [saved, setSaved] = useState<Done | null>(null);
  const [decisions, setDecisions] = useState<Record<string, ImportDecision>>({});
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function send(action: typeof reviewStatementImport, chosen: Record<string, ImportDecision>, done: (result: Done) => void, options: { file?: File; baseline?: boolean } = {}) {
    const selected = options.file ?? file;
    if (!selected) return;
    const data = new FormData();
    data.set("file", selected);
    data.set("decisions", JSON.stringify(chosen));
    if (options.baseline) data.set("baseline", "1");
    setError("");
    startTransition(async () => {
      let result: ImportRunResult;
      try { result = await action(data); } catch { result = { ok: false, error: "No pudimos revisar el archivo. No se guardó nada." }; }
      // A failed first review leaves the error screen; a failed save or decision keeps the review on screen.
      if (!result.ok) { setError(result.error); if (options.baseline) setPreview(null); return; }
      done(result);
    });
  }
  function choose(selected: File | null) {
    if (!selected) return;
    setFile(selected); setPreview(null); setSaved(null); setDecisions({}); setBefore(undefined);
    send(reviewStatementImport, {}, (result) => { setPreview(result); setDecisions(result.decisions); setBefore(result.before); }, { file: selected, baseline: true });
  }
  const decide = (key: string, decision: ImportDecision) => {
    const chosen = { ...decisions, [key]: decision };
    setDecisions(chosen);
    send(reviewStatementImport, chosen, (result) => setPreview(result));
  };
  function reset() {
    setFile(null); setPreview(null); setSaved(null); setDecisions({}); setBefore(undefined); setError("");
    if (input.current) input.current.value = "";
  }
  const pick = () => { if (input.current) { input.current.value = ""; input.current.click(); } };
  const fileInput = <input ref={input} type="file" accept="application/json,.json" className="ui:sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => choose(event.target.files?.[0] ?? null)} />;

  if (saved) {
    const missing = saved.review.rows.filter((row) => row.status === "payment_missing");
    return <Panel title={savedTitle(saved.created, saved.linked)} titleId="importar-resultado" className="ui:max-w-dialog ui:w-full">
      <div role="status" className="ui:sr-only">{savedTitle(saved.created, saved.linked)}</div>
      {saved.review.statements.map((statement) => <div key={`${statement.cardId}:${statement.cutoffDate}`} className="ui:flex ui:flex-col">
        {saved.review.statements.length > 1 && <span className="ui:pb-2 ui:text-support ui:text-text-3">{statementLabel(statement, today)}</span>}
        {statementCurrencies(statement, saved.verification).flatMap((currency) => verificationRows(statement, currency, saved.verification).map((row) =>
          <div key={`${currency}-${row.label}`} className="ui:flex ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-3">
            <span>{row.label}</span>
            <span className="ui:inline-flex ui:items-center ui:gap-2"><span className="ui:tabular-nums">{formatMoney(row.after, currency)}</span><Result row={row} currency={currency} /></span>
          </div>))}
      </div>)}
      {missing.map((row) => <div key={row.key} className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-3">
        <span>Pago sin registrar · <span className="ui:tabular-nums ui:text-text-2">{formatMoney(row.amount, row.currency)}</span></span>
        <ButtonLink href={v2Routes.statementPayment(row.cardId, row.statementCutoff)} variant="link">Registrar pago</ButtonLink>
      </div>)}
      <div className="ui:flex ui:flex-wrap ui:items-center ui:gap-4 ui:pt-2">
        {saved.review.statements.map((statement, index) => <ButtonLink key={`${statement.cardId}:${statement.cutoffDate}`} href={v2Routes.statementReconcile(statement.cardId, statement.cutoffDate)} variant={index === 0 ? "primary" : "secondary"}>
          {saved.review.statements.length > 1 ? `Conciliar ···· ${statement.last4}` : "Conciliar extracto"}
        </ButtonLink>)}
        <ButtonLink href={v2Routes.movements()} variant="link">Ver movimientos</ButtonLink>
        <Button variant="link" onClick={reset}>Importar otro</Button>
      </div>
    </Panel>;
  }

  if (!preview) {
    return <div className="ui:grid ui:grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] ui:items-start ui:gap-6">
      {fileInput}
      {error && file
        ? <Panel label="Archivo inválido">
          <Alert tone="danger" title="No pudimos leer el archivo">{error}</Alert>
          <span><Button onClick={pick} disabled={pending}>Elegir otro archivo</Button></span>
        </Panel>
        : <section aria-label="Subir extracto" className="ui:flex ui:flex-col ui:items-center ui:gap-3 ui:rounded-panel ui:border ui:border-dashed ui:border-dash ui:p-8 ui:text-center">
          <h2 className="ui:m-0 ui:font-display ui:text-amount-sm">Sube el extracto</h2>
          <span className="ui:inline-flex ui:items-center ui:gap-2 ui:text-support ui:text-text-2">JSON de hasta 1 MB. No se guarda.
            <InfoTip label="Qué archivo subir">Un archivo al-corte-import v1 preparado desde el PDF del banco. Solo agrega lo que falta: nunca cambia ni borra tus movimientos.</InfoTip>
          </span>
          <Button variant="primary" onClick={pick} disabled={pending}>{pending ? "Revisando…" : "Elegir archivo"}</Button>
        </section>}
    </div>;
  }

  const counts = decisionCounts(decisions);
  const several = new Set(preview.review.statements.map((statement) => statement.cardId)).size > 1;
  const cardLabel = (cardId: string) => several ? `···· ${preview.review.statements.find((statement) => statement.cardId === cardId)?.last4 ?? ""}` : null;
  const registered = preview.review.rows.filter((row) => row.status === "registered" || row.status === "payment_registered");
  return <>
    {fileInput}
    <div className="ui:flex ui:flex-wrap ui:items-center ui:gap-x-4 ui:gap-y-2 ui:text-support ui:text-text-2">
      {preview.review.statements.map((statement) => <span key={`${statement.cardId}:${statement.cutoffDate}`} className="ui:inline-flex ui:items-center ui:gap-2"><CardDot color={statement.color} size="sm" />{statementLabel(statement, today)}</span>)}
      {file && <Chip>{file.name}</Chip>}
      <Button variant="link" onClick={pick} disabled={pending}>Cambiar archivo</Button>
    </div>
    {preview.review.warnings.length > 0 && <Alert tone="warning" title="Revisa el archivo">{preview.review.warnings.join(" ")}</Alert>}
    <Panel title="Verificación" titleId="importar-verificacion">
      {preview.review.statements.map((statement) => <div key={`${statement.cardId}:${statement.cutoffDate}`} className="ui:flex ui:flex-col ui:gap-2">
        {preview.review.statements.length > 1 && <span className="ui:text-support ui:text-text-3">{statementLabel(statement, today)}</span>}
        <VerificationTable statement={statement} verification={preview.verification} before={before} />
      </div>)}
    </Panel>
    <Panel title="Movimientos" titleId="importar-movimientos" actions={<span className="ui:flex ui:flex-wrap ui:gap-2">{reviewCounts(preview.review.rows).map((item) => <Chip key={item.label} variant={item.variant}>{item.label}</Chip>)}</span>}>
      {reviewGroups.map((group) => {
        const rows = preview.review.rows.filter((row) => row.status === group.status);
        if (!rows.length) return null;
        return <section key={group.status} aria-label={group.title} className="ui:flex ui:flex-col">
          <h3 className="ui:m-0 ui:pb-2.5 ui:text-label ui:uppercase ui:text-text-3">{group.title}</h3>
          <ul className="ui:m-0 ui:list-none ui:p-0">{rows.map((row) => <ReviewLine key={row.key} row={row} today={today} showCard={cardLabel(row.cardId)}>
            {row.status === "new" && <input type="checkbox" aria-label={`Importar ${row.merchant || "movimiento"} del ${formatDateShort(row.date, today)}`} className="ui:size-5 ui:accent-primary ui:pointer-coarse:size-6"
              checked={decisions[row.key] !== "skip"} disabled={pending} onChange={(event) => decide(row.key, event.target.checked ? "import" : "skip")} />}
            {row.status === "conflict" && <Segmented label={`Qué hacer con ${row.merchant || "este movimiento"}`} options={conflictOptions} value={decisions[row.key] ?? "skip"} onValueChange={(value) => decide(row.key, value)} />}
            {row.status === "statement_conflict" && <ButtonLink href={v2Routes.statementReconcile(row.cardId, row.statementCutoff)} variant="link">Conciliar</ButtonLink>}
            {row.status === "payment_missing" && <ButtonLink href={v2Routes.statementPayment(row.cardId, row.statementCutoff)} variant="link">Registrar pago</ButtonLink>}
          </ReviewLine>)}</ul>
        </section>;
      })}
      {registered.length > 0 && <details className="ui:group">
        <summary className={cx(buttonClasses("link"), "ui:list-none ui:[&::-webkit-details-marker]:hidden")}>{registered.length === 1 ? "Ver 1 ya registrado" : `Ver los ${registered.length} ya registrados`}<ChevronDown aria-hidden="true" className="ui:size-4 ui:transition-transform ui:group-open:rotate-180" strokeWidth={1.75} /></summary>
        <ul className="ui:m-0 ui:list-none ui:p-0 ui:pt-2">{registered.map((row) => <ReviewLine key={row.key} row={row} today={today} showCard={cardLabel(row.cardId)}>
          {row.match && row.status === "registered" && <Link href={v2Routes.movement(row.match.id)} className="ui:text-support">Ver<span className="ui:sr-only"> {row.merchant}</span></Link>}
        </ReviewLine>)}</ul>
      </details>}
    </Panel>
    {error && <Alert tone="danger" title="No se guardó nada">{error}</Alert>}
    <FormActions>
      <Button variant="primary" className="ui:max-md:flex-1" disabled={pending || (counts.create === 0 && counts.link === 0)} onClick={() => send(saveStatementImport, decisions, (result) => setSaved(result))}>{saveLabel(counts)}</Button>
      <Button variant="link" disabled={pending} onClick={reset}>Cancelar</Button>
      {pending && <span role="status" className="ui:text-support ui:text-text-3">Actualizando…</span>}
    </FormActions>
  </>;
}

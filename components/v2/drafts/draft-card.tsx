"use client";

import { useId, useState } from "react";
import { confirmDraft, discardDraft, linkDraft } from "@/lib/actions/drafts";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatMoney } from "@/lib/format";
import type { ReviewDraft } from "@/lib/queries/draft-review";
import { v2Routes } from "@/lib/routes";
import type { TransactionCardOption, TransactionCategoryOption } from "@/lib/transaction-options";
import type { CardColor } from "@/lib/card-colors";
import { Button, ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Chip } from "../chip";
import { Dialog, DialogClose } from "../dialog";
import { Field } from "../field";
import { InfoTip } from "../info-tip";
import { Input } from "../input";
import { Menu, MenuItem, MenuLink } from "../menu";
import { Select } from "../select";
import { Stepper } from "../stepper";
import { canConfirm, confirmValues, draftCutoff, draftMoment, draftName, draftTags } from "./draft-model";

export type DraftCardLabel = { id: string; name: string; last4: string; color: CardColor };

/**
 * One captured draft of "Por confirmar" (plan 52, F18): name, installments and category editable in place, "Confirmar"
 * with the values on screen, "Es el mismo" for a movement already registered (D46), and "Editar todo" and "Descartar"
 * in the menu. The alert phrase and the reason of the AI suggestion show on demand (D47).
 */
export function DraftCard({ item, cards, categories, labels, today, onDone }: {
  item: ReviewDraft; cards: TransactionCardOption[]; categories: TransactionCategoryOption[]; labels: Record<string, DraftCardLabel>; today: IsoDate;
  onDone: (message: string) => void;
}) {
  const { draft, values, history } = item;
  const id = useId();
  const name = draftName(draft);
  const [merchant, setMerchant] = useState(values.merchant ?? "");
  const [count, setCount] = useState(Math.min(36, Math.max(1, Number(values.installmentsCount) || 1)));
  const [categoryId, setCategoryId] = useState(values.categoryId ?? "");
  const [cardId, setCardId] = useState(values.cardId);
  const [mode, setMode] = useState<"match" | "confirm">(draft.candidates.length ? "match" : "confirm");
  const [candidateId, setCandidateId] = useState(draft.candidates[0]?.id ?? "");
  const [showPhrase, setShowPhrase] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [choosingCategory, setChoosingCategory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const card = cards.find((option) => option.id === cardId);
  const label = cardId ? labels[cardId] : undefined;
  const allowsInstallments = values.type === "purchase" || values.type === "cash_advance";
  const unknownCard = draft.status === "unknown_card" || !values.cardId;
  const ready = canConfirm(values, cardId);
  const cutoff = draftCutoff(card?.cutoffDay, values.date);
  const tags = draftTags(draft, history, today);
  const moment = draftMoment(draft.occurredOn, draft.occurredTime, today);
  const editHref = v2Routes.newMovement({ draftId: draft.id });
  // A hint only (D66): "Confirmar" keeps the currency of the alert, so the owner must see it on every screen size.
  const billingHint = draft.suggestions?.billingCurrency && draft.suggestions.billingCurrency !== draft.currency
    ? <span className="ui:text-support ui:text-text-3">Se factura en {draft.suggestions.billingCurrency === "USD" ? "dólares" : "pesos"}</span> : null;

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, message: string) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (!result.ok) { setError(result.error ?? "No pudimos completar la acción. Intenta de nuevo."); return; }
      setDiscarding(false);
      onDone(message);
    } catch {
      setError("No pudimos completar la acción. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  const confirm = () => run(() => confirmDraft(draft.id, confirmValues(values, { merchant, installmentsCount: count, categoryId, cardId })), "Movimiento confirmado");

  const categorySelect = (selectId: string) => <Select id={selectId} value={categoryId} disabled={busy} onChange={(event) => setCategoryId(event.target.value)} className="ui:h-9 ui:max-md:h-11">
    <option value="">Sin categoría</option>
    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
  </Select>;

  const primary = mode === "match"
    ? <>
      <Button variant="primary" className="ui:h-9 ui:max-md:h-11 ui:max-md:px-3" disabled={busy || !candidateId} onClick={() => void run(() => linkDraft(draft.id, candidateId), "Unido al registrado")}>Es el mismo</Button>
      <Button disabled={busy} onClick={() => setMode("confirm")}>Es otro</Button>
    </>
    : ready ? <Button variant="primary" className="ui:h-9 ui:max-md:h-11 ui:max-md:px-3" disabled={busy} onClick={() => void confirm()}>{busy ? "Guardando…" : "Confirmar"}</Button>
      : <ButtonLink href={editHref} variant="primary" className="ui:h-9 ui:max-md:h-11 ui:max-md:px-3">Editar todo</ButtonLink>;

  return <article aria-labelledby={`${id}-name`} className="ui:flex ui:min-w-0 ui:flex-col ui:gap-3.5 ui:rounded-panel ui:bg-surface ui:px-5 ui:py-4.5 ui:max-md:p-4">
    <div className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3">
      <span className="ui:flex ui:min-w-0 ui:flex-wrap ui:items-center ui:gap-2.5 ui:text-support ui:text-text-2">
        <span id={`${id}-name`} className="ui:sr-only">{name}</span>
        {moment && <span>{moment}</span>}
        {label ? <span className="ui:inline-flex ui:items-center ui:gap-2"><CardDot color={label.color} size="sm" />{label.name} ···· {label.last4}</span>
          : <span>{draft.last4 ? `T.Cred ···· ${draft.last4}` : "Tarjeta sin leer"}</span>}
        {tags.map((tag) => <Chip key={tag.label} variant={tag.variant}>{tag.label}</Chip>)}
        {draft.suggestions && <InfoTip label="Por qué se sugiere">Sugerido por IA · confianza {draft.suggestions.confidence}.{draft.suggestions.reason ? ` ${draft.suggestions.reason}` : ""}</InfoTip>}
      </span>
      <span className="ui:flex ui:flex-col ui:items-end ui:max-md:hidden">
        {draft.amount && draft.currency && <span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(draft.amount, draft.currency)}</span>}
        {billingHint}
      </span>
    </div>

    <div className="ui:grid ui:grid-cols-[minmax(0,1fr)_auto] ui:items-end ui:gap-3 ui:md:flex ui:md:flex-wrap">
      <Field id={`${id}-merchant`} label={<span className="ui:max-md:sr-only">Nombre</span>} className="ui:md:order-1 ui:md:flex-[2_1_15rem]">
        <Input id={`${id}-merchant`} value={merchant} disabled={busy} onChange={(event) => setMerchant(event.target.value)} maxLength={200} className="ui:h-9 ui:max-md:h-11" />
      </Field>
      <span className="ui:flex ui:flex-col ui:items-end ui:self-center ui:md:hidden">
        {draft.amount && draft.currency && <span className="ui:font-display ui:text-amount-sm ui:tabular-nums">{formatMoney(draft.amount, draft.currency)}</span>}
        {billingHint}
      </span>
      {unknownCard && <Field id={`${id}-card`} label="Tarjeta" className="ui:col-span-2 ui:md:order-4 ui:md:flex-[1_1_12rem]">
        <Select id={`${id}-card`} value={cardId} disabled={busy} onChange={(event) => setCardId(event.target.value)} className="ui:h-9 ui:max-md:h-11">
          <option value="" disabled>Asignar tarjeta</option>
          {cards.map((option) => <option key={option.id} value={option.id}>Es mi {option.name} ···· {option.last4}</option>)}
        </Select>
      </Field>}
      {/* On a phone installments and actions share one row; on a desktop they join the fields row (display: contents). */}
      <div className="ui:col-span-2 ui:flex ui:flex-wrap ui:items-end ui:justify-between ui:gap-x-2 ui:gap-y-2 ui:md:contents">
        {allowsInstallments && <div className="ui:flex ui:flex-col ui:gap-1.5 ui:md:order-2">
          <span className="ui:text-support ui:text-text-2 ui:max-md:sr-only">Cuotas</span>
          <Stepper id={`${id}-count`} label="Cuotas" min={1} max={36} value={count} onValueChange={setCount} compact />
        </div>}
        <Field id={`${id}-category`} label="Categoría" className="ui:md:order-3 ui:md:flex-[1_1_10.5rem] ui:max-md:hidden">{categorySelect(`${id}-category`)}</Field>
        <span className="ui:ml-auto ui:flex ui:items-center ui:justify-end ui:gap-1.5 ui:md:order-5 ui:md:gap-2">
          {primary}
          <Menu label={`Más acciones de ${name}`}>
            {!(mode === "confirm" && !ready) && <MenuLink href={editHref}>Editar todo</MenuLink>}
            <MenuItem onClick={() => setChoosingCategory(true)}>Categoría · {categories.find((category) => category.id === categoryId)?.name ?? "Sin categoría"}</MenuItem>
            <MenuItem danger onClick={() => { setError(""); setDiscarding(true); }}>Descartar</MenuItem>
          </Menu>
        </span>
      </div>
    </div>

    {mode === "match" && draft.candidates.length > 1 && <div role="radiogroup" aria-label="Movimiento que coincide" className="ui:flex ui:flex-col ui:gap-1">
      {draft.candidates.map((candidate) => <label key={candidate.id} className="ui:flex ui:min-h-9 ui:cursor-pointer ui:items-center ui:gap-2.5 ui:pointer-coarse:min-h-11">
        <input type="radio" name={`${id}-candidate`} checked={candidateId === candidate.id} onChange={() => setCandidateId(candidate.id)} className="ui:size-4.5 ui:accent-primary" />
        <span>{candidate.merchant || "Sin comercio"}<span className="ui:text-text-3"> · {formatDateShort(candidate.date, today)} · {formatMoney(candidate.amount, candidate.currency)}</span></span>
      </label>)}
    </div>}
    {mode === "match" && draft.candidates.length === 1 && <span className="ui:text-support ui:text-text-2">Coincide con {draft.candidates[0]!.merchant || "un movimiento sin comercio"} · {formatDateShort(draft.candidates[0]!.date, today)}</span>}

    <div className="ui:flex ui:flex-wrap ui:items-center ui:gap-3.5 ui:text-support ui:text-text-3">
      {(cutoff || draft.subscription) && <span>{[cutoff ? `Extracto con corte ${formatDateShort(cutoff, today)}` : null, draft.subscription ? `suscripción ${draft.subscription.name}` : null].filter(Boolean).join(" · ")}</span>}
      <Button variant="link" aria-expanded={showPhrase} onClick={() => setShowPhrase(!showPhrase)}>{showPhrase ? "Ocultar alerta" : "Ver alerta"}</Button>
    </div>
    {showPhrase && <p className="ui:m-0 ui:rounded-control ui:bg-ground ui:px-3 ui:py-2.5 ui:text-support ui:text-text-2 ui:[overflow-wrap:anywhere]">{draft.phrase}</p>}
    {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}

    <Dialog title="Descartar" open={discarding} onOpenChange={setDiscarding}
      footer={<><Button variant="danger" disabled={busy} onClick={() => void run(() => discardDraft(draft.id), "Descartado")}>{busy ? "Descartando…" : "Descartar"}</Button><DialogClose>Cancelar</DialogClose></>}>
      <p className="ui:m-0 ui:text-text-2">Se descarta {name}. No vuelve a aparecer aunque el correo llegue otra vez.</p>
      {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    </Dialog>
    <Dialog title="Categoría" open={choosingCategory} onOpenChange={setChoosingCategory} footer={<Button variant="primary" onClick={() => setChoosingCategory(false)}>Listo</Button>}>
      <Field id={`${id}-category-dialog`} label="Categoría">{categorySelect(`${id}-category-dialog`)}</Field>
    </Dialog>
  </article>;
}


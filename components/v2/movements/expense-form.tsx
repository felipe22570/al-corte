"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { confirmDraft, discardDraft } from "@/lib/actions/drafts";
import { createTransaction, updateTransaction } from "@/lib/actions/transactions";
import { storageKey } from "@/lib/brand";
import type { IsoDate } from "@/lib/domain/dates";
import { deferralCostSummary } from "@/lib/domain/deferral-cost";
import { normalizeMerchant, recentMerchantNames, suggestFromHistory, type MerchantHistoryRow } from "@/lib/domain/merchant-suggestions";
import { lastClosedCutoff, statementCutoffFor } from "@/lib/domain/statements";
import { buildTransactionPlan, type TransactionPlanInput } from "@/lib/domain/transaction-plan";
import { formatDateShort } from "@/lib/format";
import { applySuggestion, currencyEffects, revertSuggestion, type SuggestionField, type SuggestionPatch } from "@/lib/merchant-suggestion-form";
import { formatAmountInput } from "@/lib/money-input";
import { v2Routes } from "@/lib/routes";
import type { TransactionCardOption, TransactionCategoryOption } from "@/lib/transaction-options";
import { capturedWithHistory } from "@/lib/draft-form";
import type { CapturedDraftStart } from "@/lib/queries/transaction-form";
import { decodeTransactionFormDraft, encodeTransactionFormDraft, transactionFormDraftKey } from "@/lib/transaction-form-draft";
import { transactionSchema, type TransactionInput } from "@/lib/validation/transaction";
import { Alert } from "../alert";
import { Button } from "../button";
import { Checkbox } from "../checkbox";
import { Chip } from "../chip";
import { cx } from "../cx";
import { Dialog, DialogClose } from "../dialog";
import { fieldControl, Input } from "../input";
import { InfoTip } from "../info-tip";
import { Segmented } from "../segmented";
import { Select } from "../select";
import { Stepper } from "../stepper";
import { ExpenseSummary, ExpenseSummaryLine, ExpenseSummaryNotes, type ExpenseSummaryData } from "./expense-summary";
import { formTypes, suggestionParts, typeLabels } from "./movement-model";

const suggestionFields: SuggestionField[] = ["categoryId", "currency", "fxRate", "installmentsCount", "isInternational", "interestFree"];
const noHistory: MerchantHistoryRow[] = [];
const kindOptions = [{ value: "purchase" as const, label: "Compra" }, { value: "cash_advance" as const, label: "Avance" }];
const currencyOptions = [{ value: "COP" as const, label: "COP" }, { value: "USD" as const, label: "USD" }];

/** On a phone a field is a row: label on the left, a borderless control on the right (nuevo-gasto-movil.html). */
const rowControl = "ui:max-md:w-auto ui:max-md:min-w-0 ui:max-md:max-w-full ui:max-md:border-0 ui:max-md:bg-transparent ui:max-md:px-0 ui:max-md:text-right";

function FormRow({ id, label, error, hint, children, className }: { id: string; label: ReactNode; error?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return <div className={cx("ui:flex ui:min-w-0 ui:flex-col ui:gap-1.5", className)}>
    <div className="ui:flex ui:min-w-0 ui:flex-col ui:gap-1.5 ui:max-md:min-h-13 ui:max-md:flex-row ui:max-md:items-center ui:max-md:justify-between ui:max-md:gap-3">
      <label htmlFor={id} className="ui:shrink-0 ui:text-support ui:text-text-2 ui:max-md:text-body ui:max-md:text-text">{label}</label>
      <div className="ui:min-w-0 ui:max-md:flex ui:max-md:flex-1 ui:max-md:justify-end">{children}</div>
    </div>
    {hint && !error && <span id={`${id}-hint`} className="ui:text-support ui:text-text-3">{hint}</span>}
    {error && <span id={`${id}-error`} role="alert" className="ui:text-support ui:text-danger">{error}</span>}
  </div>;
}

export type ExpenseFormEdit = { id: string; initial: TransactionInput; original: { cardId: string; type: TransactionPlanInput["type"]; rateEaApplied: string | null }; hasPaidInstallments: boolean };

/**
 * Nuevo gasto and Editar (plan 51, F2): the movement with its plan preview "Así queda" (F3, F21). Merchant history fills
 * only the fields the owner did not touch (D53), the form keeps a draft in the tab for 24 hours, and an in-progress
 * purchase copies installment k and the balance from the bank (D49).
 */
export function ExpenseForm({ userId, cards, categories, today, latestRate, existingCutoffs = {}, merchantHistory = noHistory, edit, captured }: {
  userId: string; cards: TransactionCardOption[]; categories: TransactionCategoryOption[]; today: IsoDate; latestRate: string | null;
  existingCutoffs?: Record<string, string[]>; merchantHistory?: MerchantHistoryRow[]; edit?: ExpenseFormEdit;
  /** A captured draft being confirmed (F18, plan 52): prefilled with the alert, its AI suggestions and merchant history. */
  captured?: CapturedDraftStart;
}) {
  const router = useRouter();
  const [serverError, setServerError] = useState("");
  const [draftNotice, setDraftNotice] = useState<"" | "saved" | "restored" | "unavailable">("");
  const [ready, setReady] = useState(false);
  const skipDraft = useRef(false);
  const options = useRef<HTMLDetailsElement>(null);
  // D53: fields the owner changed, recorded from their own handlers rather than the form's dirty state.
  const touched = useRef(new Set<SuggestionField>(captured?.touched));
  const applied = useRef<{ id: string; cardId: string; name: string; previous: SuggestionPatch } | null>(null);
  const dismissed = useRef(new Set<string>());
  const [suggestion, setSuggestion] = useState<{ tag: string; fields: string } | null>(null);
  const defaults = useMemo<TransactionInput>(() => captured?.values ?? edit?.initial ?? {
    cardId: cards[0]?.id ?? "", type: "purchase", date: today, amount: "", currency: "COP", fxRate: "", installmentsCount: "1", interestFree: false, isInternational: false,
    advanceFee: "", categoryId: "", merchant: "", note: "", inProgress: false, currentInstallment: "", balanceAfter: "", trackedFromCutoff: "",
  }, [captured, edit, cards, today]);
  const pristine = useRef(JSON.stringify(defaults));
  const baseline = captured ? JSON.stringify({ captured: captured.id, values: captured.values }) : edit ? JSON.stringify({ initial: edit.initial, original: edit.original }) : "new";
  const draftKey = transactionFormDraftKey(userId, captured ? `captured-${captured.id}` : edit?.id);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState("");
  const form = useForm<TransactionInput>({ resolver: zodResolver(transactionSchema, undefined, { raw: true }), defaultValues: defaults });
  const { reset, subscribe, formState: { isDirty, errors, isSubmitting } } = form;

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      // Restore only after hydration, without changing the server-rendered defaults.
      await Promise.resolve();
      if (cancelled) return;
      let initial = defaults;
      let recovered = false;
      try {
        const restored = decodeTransactionFormDraft(sessionStorage.getItem(draftKey), baseline);
        if (restored) {
          recovered = true;
          // Everything in a restored draft counts as the owner's choice (D53).
          touched.current = new Set(suggestionFields);
          setDraftNotice("restored");
          initial = { ...restored, cardId: cards.some((card) => card.id === restored.cardId) ? restored.cardId : "", categoryId: categories.some((category) => category.id === restored.categoryId) ? restored.categoryId : "" };
        } else {
          sessionStorage.removeItem(draftKey);
        }
      } catch { setDraftNotice("unavailable"); }
      if (captured && !recovered) {
        // The same starting values "Confirmar" uses in the inbox: merchant history completes what the alert and AI left free (D53).
        const withHistory = capturedWithHistory({ values: initial, touched: captured.touched }, merchantHistory, { cardIds: cards.map((card) => card.id), categoryIds: categories.map((category) => category.id), latestRate });
        if (withHistory.history) {
          initial = withHistory.values;
          const found = withHistory.history.suggestion;
          applied.current = { id: found.id, cardId: initial.cardId, name: normalizeMerchant(initial.merchant ?? ""), previous: withHistory.history.previous };
          setSuggestion(suggestionParts(found, withHistory.history.patch, today, found.cardId === initial.cardId ? undefined : cards.find((card) => card.id === found.cardId)?.name));
        }
      }
      if (!edit && !captured && !recovered) {
        try {
          const lastCard = localStorage.getItem(storageKey("last-card-id"));
          if (lastCard && cards.some((card) => card.id === lastCard)) initial = { ...defaults, cardId: lastCard };
        } catch { /* La preferencia es opcional. */ }
      }
      skipDraft.current = true;
      pristine.current = JSON.stringify(recovered ? defaults : initial);
      reset(initial, { keepDefaultValues: recovered });
      skipDraft.current = false;
      setReady(true);
    }
    void initialize();
    return () => { cancelled = true; };
  }, [defaults, reset, draftKey, baseline, cards, categories, edit, captured, merchantHistory, latestRate, today]);

  const values = useWatch({ control: form.control });
  const suggestionsOn = !edit && merchantHistory.length > 0;
  const merchantNames = useMemo(() => suggestionsOn ? recentMerchantNames(merchantHistory) : [], [suggestionsOn, merchantHistory]);
  const selectedCard = cards.find((card) => card.id === values.cardId);
  const allowsInstallments = values.type === "purchase" || values.type === "cash_advance";
  const count = Number(values.installmentsCount) || 1;
  const canTrackPrior = allowsInstallments && count > 1;
  const closedCutoff = selectedCard ? lastClosedCutoff(selectedCard.cutoffDay, today) : "";
  const trackedOptions = useMemo(() => {
    if (!selectedCard) return [];
    const open = statementCutoffFor(selectedCard.cutoffDay, today);
    const list = [{ value: closedCutoff, label: `Corte del ${formatDateShort(closedCutoff, today)} · último cerrado` }, { value: open, label: `Corte del ${formatDateShort(open, today)} · abierto` }];
    const original = edit?.initial.trackedFromCutoff;
    if (original && edit.initial.cardId === selectedCard.id && original !== closedCutoff && original !== open) list.unshift({ value: original, label: `Corte del ${formatDateShort(original, today)}` });
    return list;
  }, [selectedCard, closedCutoff, today, edit]);
  const fixedPayment = selectedCard?.amortizationMethod === "french";
  const parsed = transactionSchema.safeParse(values);
  let preview: ReturnType<typeof buildTransactionPlan> | null = null;
  let previewError = "";
  if (parsed.success && selectedCard) {
    try { preview = buildTransactionPlan(parsed.data, selectedCard, edit?.original); }
    catch (error) { previewError = parsed.data.inProgress && error instanceof Error ? `${error.message}${error.message.endsWith(".") ? "" : "."}` : "No pudimos calcular las cuotas. Revisa valor y cantidad."; }
  }
  // F21 (R11, D54): interest of the plan with the card rule; everything about the future is an estimate.
  const cost = preview && allowsInstallments ? deferralCostSummary(preview.deferral, today) : null;
  const summary: ExpenseSummaryData | null = preview && parsed.success && allowsInstallments && selectedCard ? {
    currency: parsed.data.currency, firstInstallment: preview.firstInstallment, firstInstallmentCop: parsed.data.currency === "USD" ? preview.firstInstallmentCop : null,
    count: preview.payload.installments_count, firstCutoff: preview.firstCutoff, dueDate: preview.dueDate, interest: cost?.total ?? null, amount: preview.deferral.amount,
    percent: cost?.percent ?? null, exceedsThreshold: !!cost?.exceedsThreshold, onBalance: selectedCard.interestMode === "on_balance" && count > 1 && !parsed.data.interestFree,
    tracking: parsed.data.inProgress ? {
      current: parsed.data.inProgress.currentInstallment, count: preview.payload.installments_count, original: preview.payload.original_installments_count,
      alone: !(existingCutoffs[selectedCard.id] ?? []).includes(preview.firstCutoff),
    } : null,
    advance: parsed.data.type === "cash_advance" ? { rateEa: selectedCard.advanceRateEa, fee: preview.advanceFee } : null,
  } : null;

  useEffect(() => {
    if (!ready) return;
    return subscribe({ formState: { values: true }, callback: ({ values: current }) => {
      if (skipDraft.current) return;
      try {
        if (JSON.stringify(current) === pristine.current) {
          sessionStorage.removeItem(draftKey);
          setDraftNotice("");
          return;
        }
        sessionStorage.setItem(draftKey, encodeTransactionFormDraft(current, baseline));
        setDraftNotice((notice) => notice === "restored" ? "restored" : "saved");
      } catch { setDraftNotice("unavailable"); }
    } });
  }, [ready, subscribe, draftKey, baseline]);

  useEffect(() => {
    if (!ready || !values.inProgress) return;
    if (!canTrackPrior) form.setValue("inProgress", false, { shouldDirty: true });
    else if (trackedOptions.length && !trackedOptions.some((option) => option.value === values.trackedFromCutoff)) form.setValue("trackedFromCutoff", closedCutoff, { shouldDirty: true });
    // R8 defines the bank balance with the fixed principal P/N; fixed-payment cards only use k.
    if (fixedPayment && values.balanceAfter) form.setValue("balanceAfter", "", { shouldDirty: true });
  }, [ready, form, canTrackPrior, trackedOptions, closedCutoff, fixedPayment, values.inProgress, values.trackedFromCutoff, values.balanceAfter]);

  useEffect(() => {
    if (ready && document.activeElement === document.body) document.getElementById("expense-amount")?.focus();
  }, [ready]);

  useEffect(() => {
    if (draftNotice !== "unavailable" || !isDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draftNotice, isDirty]);

  function discardFormDraft() {
    try {
      sessionStorage.removeItem(draftKey);
      skipDraft.current = true;
      pristine.current = JSON.stringify(defaults);
      form.reset(defaults);
      skipDraft.current = false;
      touched.current = new Set(captured?.touched);
      applied.current = null;
      dismissed.current = new Set();
      setSuggestion(null);
      setDraftNotice("");
      setServerError("");
    } catch { setDraftNotice("unavailable"); }
  }

  // F20 (R11, D53): last purchase with this merchant, only in "Nuevo gasto".
  const touch = (field: SuggestionField) => { touched.current.add(field); };
  function setFields(patch: SuggestionPatch) {
    for (const [field, value] of Object.entries(patch)) form.setValue(field as SuggestionField, value as never, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  }
  function clearSuggestion() {
    if (applied.current) setFields(revertSuggestion(applied.current.previous, touched.current));
    applied.current = null;
    setSuggestion(null);
  }
  function evaluateSuggestion(merchant: string) {
    if (!suggestionsOn) return;
    const { cardId, type } = form.getValues();
    const name = normalizeMerchant(merchant);
    const found = dismissed.current.has(name) ? null : suggestFromHistory({ merchant, cardId, type }, merchantHistory, cards.map((card) => card.id));
    if (found && applied.current?.id === found.id && applied.current.cardId === cardId) return;
    clearSuggestion();
    if (!found) return;
    const { patch, previous } = applySuggestion(form.getValues(), found, touched.current, { latestRate, categoryIds: categories.map((category) => category.id) });
    if (!Object.keys(patch).length) return;
    setFields(patch);
    applied.current = { id: found.id, cardId, name, previous };
    setSuggestion(suggestionParts(found, patch, today, found.cardId === cardId ? undefined : cards.find((card) => card.id === found.cardId)?.name));
  }
  function dismissSuggestion() {
    if (applied.current) dismissed.current.add(applied.current.name);
    clearSuggestion();
  }
  const backHref = captured ? v2Routes.drafts : edit ? v2Routes.movement(edit.id) : v2Routes.home;
  function cancel() {
    if (draftNotice === "unavailable" && isDirty && !window.confirm("No pudimos guardar el borrador. ¿Quieres salir y perder los cambios?")) return;
    router.push(backHref);
  }

  async function discard() {
    if (!captured) return;
    setDiscardError("");
    try {
      const result = await discardDraft(captured.id);
      if (!result.ok) { setDiscardError(result.error); return; }
      skipDraft.current = true;
      try { sessionStorage.removeItem(draftKey); } catch { /* El borrador ya se descartó. */ }
      router.push(v2Routes.drafts);
    } catch { setDiscardError("No pudimos descartar el movimiento. Intenta de nuevo."); }
  }

  function changeType(value: TransactionPlanInput["type"]) {
    clearSuggestion();
    form.setValue("type", value, { shouldDirty: true });
    if (value !== "purchase" && value !== "cash_advance") form.setValue("installmentsCount", "1");
    if (value !== "purchase") form.setValue("interestFree", false);
    if (value !== "purchase" && value !== "cash_advance") form.setValue("isInternational", false);
    form.setValue("advanceFee", value === "cash_advance" && selectedCard ? formatAmountInput(selectedCard.advanceFee) : "");
    evaluateSuggestion(form.getValues("merchant") ?? "");
  }
  function changeCurrency(value: "COP" | "USD") {
    touch("currency");
    form.setValue("currency", value, { shouldDirty: true });
    const effects = currencyEffects(value, latestRate);
    form.setValue("fxRate", effects.fxRate);
    form.setValue("isInternational", effects.isInternational);
    if (value === "USD" && allowsInstallments && selectedCard?.usdDefaultInstallments) form.setValue("installmentsCount", String(selectedCard.usdDefaultInstallments), { shouldDirty: true });
  }
  function setCount(next: number) {
    touch("installmentsCount");
    form.setValue("installmentsCount", String(next), { shouldValidate: true, shouldDirty: true });
  }

  const submit = (event: FormEvent<HTMLFormElement>) => form.handleSubmit(async (input) => {
    setServerError("");
    let result;
    try { result = captured ? await confirmDraft(captured.id, input) : edit ? await updateTransaction(edit.id, input) : await createTransaction(input); }
    catch { setServerError("No pudimos guardar el movimiento. Intenta de nuevo."); return; }
    if (!result.ok) {
      setServerError(result.error);
      if ("errors" in result && result.errors) for (const [field, messages] of Object.entries(result.errors)) {
        if (messages?.[0]) form.setError(field as FieldPath<TransactionInput>, { message: messages[0] });
      }
      return;
    }
    try { localStorage.setItem(storageKey("last-card-id"), input.cardId); } catch { /* La preferencia es opcional. */ }
    skipDraft.current = true;
    try { sessionStorage.removeItem(draftKey); } catch { /* El movimiento ya se guardó. */ }
    router.push(captured ? `${v2Routes.drafts}?confirmado=1` : edit ? `${v2Routes.movement(edit.id)}?actualizado=1` : `${v2Routes.home}?guardado=1`);
  }, (failed) => {
    setServerError("Revisa los campos señalados antes de guardar.");
    if (["type", "interestFree", "note", "isInternational"].some((field) => field in failed) && options.current) options.current.open = true;
  })(event);

  const errorOf = (field: FieldPath<TransactionInput>) => errors[field]?.message ? String(errors[field]!.message) : undefined;
  const aria = (field: FieldPath<TransactionInput>, id: string, hint?: boolean) => ({
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": [hint ? `${id}-hint` : null, errors[field] ? `${id}-error` : null].filter(Boolean).join(" ") || undefined,
  });
  const merchantField = form.register("merchant");
  const cardField = form.register("cardId");
  const categoryField = form.register("categoryId");
  const fxField = form.register("fxRate");
  const interestFreeField = form.register("interestFree");
  const internationalField = form.register("isInternational");
  const kind = values.type === "purchase" || values.type === "cash_advance" ? values.type : null;

  return <form onSubmit={submit} noValidate className={cx("ui:grid ui:items-start ui:gap-6 ui:max-md:gap-3", summary && "ui:lg:grid-cols-2")}>
    <fieldset disabled={!ready || isSubmitting} className="ui:m-0 ui:flex ui:min-w-0 ui:flex-col ui:gap-4.5 ui:rounded-panel ui:border-0 ui:bg-surface ui:p-6 ui:max-md:gap-0 ui:max-md:p-4">
      <legend className="ui:sr-only">Datos del gasto</legend>
      {!ready && <span role="status" className="ui:text-support ui:text-text-3">Preparando el formulario…</span>}
      {draftNotice === "restored" && <span role="status" className="ui:text-support ui:text-text-3">Recuperamos tu borrador de esta pestaña.</span>}
      {serverError && <span role="alert" className="ui:rounded-block ui:bg-danger-soft ui:px-4 ui:py-3 ui:text-danger">{serverError}</span>}
      {edit?.hasPaidInstallments && <Alert tone="warning" title="Cuotas en extractos pagados">Al guardar se regeneran todas.</Alert>}
      {captured && <div className="ui:rounded-block ui:bg-ground ui:px-4 ui:py-3 ui:text-support ui:text-text-2 ui:[overflow-wrap:anywhere] ui:max-md:mb-3"><span className="ui:mb-1 ui:block ui:text-label ui:uppercase ui:text-text-3">Alerta del correo</span>{captured.phrase}</div>}
      {captured?.readByAi && <Alert tone="warning" title="Leído con IA">Revisa el valor, la fecha y la tarjeta</Alert>}
      {captured?.unknownCard && <Alert tone="warning" title={captured.last4 ? `Tarjeta ···· ${captured.last4} no registrada` : "Tarjeta sin leer"}>Elige la tarjeta</Alert>}

      <div className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:max-md:pb-3">
        {kind ? <Segmented label="Tipo de movimiento" options={kindOptions} value={kind} onValueChange={changeType} />
          : <span className="ui:inline-flex ui:items-center ui:gap-3"><Chip variant="neutral">{typeLabels[values.type ?? ""]}</Chip><Button variant="link" onClick={() => changeType("purchase")}>Cambiar a compra</Button></span>}
      </div>

      <div className="ui:flex ui:flex-col ui:gap-1.5 ui:max-md:pb-3">
        <label htmlFor="expense-amount" className="ui:text-support ui:text-text-2">Valor</label>
        <div className={cx("ui:flex ui:items-center ui:gap-2 ui:rounded-control ui:border ui:border-field-border ui:bg-ground ui:px-3.5 ui:focus-within:border-primary", errors.amount && "ui:border-danger")}>
          <span aria-hidden="true" className="ui:font-display ui:text-amount ui:text-text-2">{values.currency === "USD" ? "US$" : "$"}</span>
          <input id="expense-amount" inputMode="decimal" autoComplete="off" placeholder="0" className="ui:h-14 ui:min-w-0 ui:flex-1 ui:border-0 ui:bg-transparent ui:font-display ui:text-amount ui:tabular-nums ui:text-text ui:outline-none ui:placeholder:text-text-3"
            {...aria("amount", "expense-amount")} {...form.register("amount")} />
          <Segmented label="Moneda" options={currencyOptions} value={values.currency === "USD" ? "USD" : "COP"} onValueChange={changeCurrency} className="ui:self-center" />
        </div>
        {errorOf("amount") && <span id="expense-amount-error" role="alert" className="ui:text-support ui:text-danger">{errorOf("amount")}</span>}
        {captured?.billingCurrency && values.currency !== captured.billingCurrency && <span className="ui:inline-flex ui:flex-wrap ui:items-center ui:gap-2 ui:text-support ui:text-text-2">
          <Chip variant="neutral">Se factura en {captured.billingCurrency === "USD" ? "dólares" : "pesos"}</Chip>
          <InfoTip>Sugerencia de la IA. Si tu banco lo factura así, cambia la moneda antes de confirmar.</InfoTip>
        </span>}
      </div>

      {values.currency === "USD" && <FormRow id="expense-rate" label="TRM" error={errorOf("fxRate")} className="ui:max-md:border-t ui:max-md:border-line">
        <Input id="expense-rate" inputMode="decimal" autoComplete="off" className={cx("ui:tabular-nums", rowControl)} {...aria("fxRate", "expense-rate")} {...fxField}
          onChange={(event) => { touch("fxRate"); void fxField.onChange(event); }} />
      </FormRow>}

      <div className="ui:grid ui:grid-cols-1 ui:gap-4.5 ui:max-md:gap-0 ui:md:grid-cols-2">
        <FormRow id="expense-card" label="Tarjeta" error={errorOf("cardId")} className="ui:max-md:border-t ui:max-md:border-line">
          <Select id="expense-card" className={cx("ui:max-md:ml-auto", rowControl, "ui:max-md:pr-7")} {...aria("cardId", "expense-card")} {...cardField} onChange={(event) => {
            void cardField.onChange(event);
            const card = cards.find((item) => item.id === event.target.value);
            if (form.getValues("type") === "cash_advance" && card) form.setValue("advanceFee", formatAmountInput(card.advanceFee));
            if (applied.current) evaluateSuggestion(form.getValues("merchant") ?? "");
          }}>
            <option value="" disabled>Elige una tarjeta</option>
            {cards.map((card) => <option key={card.id} value={card.id}>{card.name} ···· {card.last4}</option>)}
          </Select>
        </FormRow>
        <FormRow id="expense-date" label="Fecha" error={errorOf("date")} className="ui:max-md:order-1 ui:max-md:border-t ui:max-md:border-line">
          <Input id="expense-date" type="date" className={rowControl} {...aria("date", "expense-date")} {...form.register("date")} />
        </FormRow>
        <FormRow id="expense-merchant" label="Comercio" error={errorOf("merchant")} className="ui:md:col-span-2 ui:max-md:border-t ui:max-md:border-line">
          <Input id="expense-merchant" autoComplete="off" placeholder="Por ejemplo Éxito" list={merchantNames.length ? "expense-merchant-options" : undefined} className={rowControl} {...aria("merchant", "expense-merchant")} {...merchantField}
            onChange={(event) => { void merchantField.onChange(event); if (merchantNames.includes(event.target.value)) evaluateSuggestion(event.target.value); }}
            onBlur={(event) => { void merchantField.onBlur(event); evaluateSuggestion(event.target.value); }} />
          {merchantNames.length > 0 && <datalist id="expense-merchant-options">{merchantNames.map((name) => <option key={name} value={name} />)}</datalist>}
        </FormRow>
        {suggestion && <div role="status" className="ui:flex ui:flex-wrap ui:items-center ui:gap-2.5 ui:text-support ui:text-text-2 ui:md:col-span-2 ui:max-md:pb-2">
          <Chip variant="neutral">{suggestion.tag}</Chip>{suggestion.fields}<Button variant="link" onClick={dismissSuggestion}>Quitar</Button>
        </div>}
        <FormRow id="expense-category" label="Categoría" error={errorOf("categoryId")} className="ui:max-md:border-t ui:max-md:border-line">
          <Select id="expense-category" className={cx("ui:max-md:ml-auto", rowControl, "ui:max-md:pr-7")} {...aria("categoryId", "expense-category")} {...categoryField}
            onChange={(event) => { touch("categoryId"); void categoryField.onChange(event); }}>
            <option value="">Sin categoría</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </Select>
        </FormRow>
        {allowsInstallments && <FormRow id="expense-count" label="Cuotas" error={errorOf("installmentsCount")} className="ui:max-md:border-t ui:max-md:border-line">
          <Stepper id="expense-count" label="Cuotas" min={1} max={36} value={Math.min(36, Math.max(1, count))} onValueChange={setCount} invalid={!!errors.installmentsCount} />
        </FormRow>}
      </div>

      {values.type === "cash_advance" && !values.inProgress && <FormRow id="expense-advance-fee" label="Comisión" error={errorOf("advanceFee")} className="ui:max-md:border-t ui:max-md:border-line"
        hint={<span className="ui:max-md:hidden">La de tu tarjeta; cámbiala si el banco cobró otra.</span>}>
        <Input id="expense-advance-fee" inputMode="decimal" autoComplete="off" placeholder={selectedCard ? formatAmountInput(selectedCard.advanceFee) : "0"} className={cx("ui:tabular-nums", rowControl)} {...aria("advanceFee", "expense-advance-fee", true)} {...form.register("advanceFee")} />
      </FormRow>}

      {(values.type === "purchase" || canTrackPrior) && <div className="ui:flex ui:flex-wrap ui:gap-x-6 ui:max-md:border-t ui:max-md:border-line ui:max-md:py-1">
        {values.type === "purchase" && <Checkbox label="Sin intereses" {...interestFreeField} onChange={(event) => { touch("interestFree"); void interestFreeField.onChange(event); }} />}
        {canTrackPrior && <Checkbox label="Ya pagué cuotas" {...aria("inProgress", "expense-in-progress")} {...form.register("inProgress")} />}
      </div>}
      {errorOf("inProgress") && <span id="expense-in-progress-error" role="alert" className="ui:text-support ui:text-danger">{errorOf("inProgress")}</span>}

      {canTrackPrior && values.inProgress && <fieldset className="ui:m-0 ui:flex ui:min-w-0 ui:flex-col ui:gap-3 ui:rounded-block ui:border-0 ui:bg-surface-raised ui:p-4 ui:max-md:my-2">
        <legend className="ui:float-left ui:mb-1 ui:text-support ui:text-text-2">Copia {fixedPayment ? "la cuota" : "la cuota y el saldo"} de tu último extracto</legend>
        <div className="ui:clear-both ui:grid ui:grid-cols-1 ui:gap-3 ui:sm:grid-cols-2">
          <FormRow id="expense-current" label={`Cuota (de ${count})`} error={errorOf("currentInstallment")}>
            <Input id="expense-current" inputMode="numeric" autoComplete="off" placeholder="2" className={cx("ui:tabular-nums", rowControl)} {...aria("currentInstallment", "expense-current")} {...form.register("currentInstallment")} />
          </FormRow>
          {!fixedPayment && <FormRow id="expense-balance" label="Saldo pendiente" error={errorOf("balanceAfter")} hint="Opcional">
            <Input id="expense-balance" inputMode="decimal" autoComplete="off" placeholder="112.965" className={cx("ui:tabular-nums", rowControl)} {...aria("balanceAfter", "expense-balance", true)} {...form.register("balanceAfter")} />
          </FormRow>}
          <FormRow id="expense-tracked" label="Extracto de esa cuota" error={errorOf("trackedFromCutoff")} className="ui:sm:col-span-2">
            <Select id="expense-tracked" className={cx("ui:max-md:ml-auto", rowControl, "ui:max-md:pr-7")} {...aria("trackedFromCutoff", "expense-tracked")} {...form.register("trackedFromCutoff")}>
              {trackedOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </FormRow>
        </div>
      </fieldset>}

      <details ref={options} className="ui:group ui:max-md:border-t ui:max-md:border-line">
        <summary className="ui:flex ui:min-h-11 ui:cursor-pointer ui:list-none ui:items-center ui:justify-between ui:gap-2 ui:text-support ui:font-semibold ui:text-text-2 ui:max-md:min-h-13 ui:max-md:text-body ui:max-md:font-normal ui:max-md:text-text ui:[&::-webkit-details-marker]:hidden">
          Más opciones<ChevronDown aria-hidden="true" className="ui:size-5 ui:transition-transform ui:group-open:rotate-180" strokeWidth={1.75} />
        </summary>
        <div className="ui:flex ui:flex-col ui:gap-4 ui:pt-2 ui:pb-2">
          <div className="ui:grid ui:grid-cols-1 ui:gap-4 ui:md:grid-cols-2">
            <FormRow id="expense-type" label="Tipo" error={errorOf("type")}>
              <Select id="expense-type" className={cx("ui:max-md:ml-auto", rowControl, "ui:max-md:pr-7")} value={values.type} onChange={(event) => changeType(event.target.value as TransactionPlanInput["type"])} {...aria("type", "expense-type")}>
                {formTypes.map((type) => <option key={type} value={type}>{typeLabels[type]}</option>)}
              </Select>
            </FormRow>
            <FormRow id="expense-note" label="Nota" error={errorOf("note")}>
              <textarea id="expense-note" rows={1} placeholder="Opcional" className={cx(fieldControl, "ui:w-full ui:resize-y ui:py-2", rowControl, "ui:max-md:min-h-10")} {...aria("note", "expense-note")} {...form.register("note")} />
            </FormRow>
          </div>
          {allowsInstallments && <span className="ui:inline-flex ui:items-center ui:gap-2">
            <Checkbox label={values.type === "cash_advance" ? "Avance internacional" : "Compra internacional"} {...internationalField} onChange={(event) => { touch("isInternational"); void internationalField.onChange(event); }} />
            <InfoTip>Define en qué orden recibe abonos a capital.</InfoTip>
          </span>}
        </div>
      </details>

      {summary && <div className="ui:md:hidden ui:max-md:pt-3"><ExpenseSummaryNotes data={summary} today={today} rateNote={!!edit} /></div>}
      {previewError && <span role="alert" className="ui:text-support ui:text-danger">{previewError}</span>}
      {draftNotice && <span className="ui:flex ui:flex-wrap ui:items-center ui:gap-3 ui:text-support ui:max-md:pt-3">
        <span role="status" className={draftNotice === "unavailable" ? "ui:text-warning" : "ui:text-text-3"}>{draftNotice === "unavailable" ? "No pudimos guardar el borrador. No cierres esta pestaña." : "Borrador guardado en esta pestaña"}</span>
        {draftNotice !== "unavailable" && <Button variant="link" onClick={discardFormDraft}>{edit || captured ? "Deshacer cambios" : "Descartar borrador"}</Button>}
      </span>}

      <div className="ui:flex ui:flex-col ui:gap-3 ui:max-md:sticky ui:max-md:bottom-21 ui:max-md:z-20 ui:max-md:-mx-4 ui:max-md:-mb-4 ui:max-md:mt-3 ui:max-md:rounded-b-panel ui:max-md:border-t ui:max-md:border-line ui:max-md:bg-surface ui:max-md:p-4">
        {summary && <span className="ui:md:hidden"><ExpenseSummaryLine data={summary} today={today} /></span>}
        <span className="ui:flex ui:flex-wrap ui:items-center ui:gap-4">
          <Button type="submit" variant="primary" disabled={isSubmitting || !!previewError} className="ui:max-md:flex-1">{isSubmitting ? "Guardando…" : captured ? "Confirmar" : "Guardar"}</Button>
          <Button variant="link" onClick={cancel}>Cancelar</Button>
          {captured && <Button variant="danger-link" className="ui:ml-auto" onClick={() => { setDiscardError(""); setDiscarding(true); }}>Descartar</Button>}
        </span>
      </div>
    </fieldset>
    {summary && <aside className="ui:lg:sticky ui:lg:top-8 ui:max-md:hidden"><ExpenseSummary data={summary} today={today} rateNote={!!edit} /></aside>}
    {captured && <Dialog title="Descartar" open={discarding} onOpenChange={setDiscarding}
      footer={<><Button variant="danger" onClick={() => void discard()}>Descartar</Button><DialogClose>Cancelar</DialogClose></>}>
      <p className="ui:m-0 ui:text-text-2">No vuelve a aparecer aunque el correo llegue otra vez.</p>
      {discardError && <span role="alert" className="ui:text-support ui:text-danger">{discardError}</span>}
    </Dialog>}
  </form>;
}

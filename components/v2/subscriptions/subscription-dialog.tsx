"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { createSubscription, updateSubscription } from "@/lib/actions/subscriptions";
import type { IsoDate } from "@/lib/domain/dates";
import { formatAmountInput } from "@/lib/money-input";
import type { SubscriptionCard, SubscriptionCategory, SubscriptionRecord } from "@/lib/subscription-types";
import { subscriptionSchema, type SubscriptionInput } from "@/lib/validation/subscription";
import { Alert } from "../alert";
import { Button } from "../button";
import { Dialog, DialogClose } from "../dialog";
import { describedBy, Field, FieldGroup } from "../field";
import { AmountInput, Input } from "../input";
import { Segmented } from "../segmented";
import { Select } from "../select";

const currencyOptions = [{ value: "COP" as const, label: "COP" }, { value: "USD" as const, label: "USD" }];
const frequencyOptions = [{ value: "monthly" as const, label: "Mensual" }, { value: "yearly" as const, label: "Anual" }];
const optionFields: Array<FieldPath<SubscriptionInput>> = ["categoryId", "startDate", "trialEndsAt", "installmentsCount"];

/** Starting values of the dialog: a new subscription is born active, on the first card, starting today (D66). */
export function subscriptionDefaults(cards: SubscriptionCard[], today: IsoDate, subscription?: SubscriptionRecord): SubscriptionInput {
  return {
    name: subscription?.name ?? "", cardId: subscription?.cardId ?? cards[0]?.id ?? "", categoryId: subscription?.categoryId ?? "",
    amount: subscription ? formatAmountInput(subscription.amount) : "", currency: subscription?.currency ?? "COP", frequency: subscription?.frequency ?? "monthly",
    billingDay: subscription?.billingDay ?? "", startDate: subscription?.startDate ?? today, trialEndsAt: subscription?.trialEndsAt ?? "",
    installmentsCount: String(subscription?.installmentsCount ?? 1),
  };
}

/**
 * Nueva or Editar suscripción in a dialog (plan 53, D61, D66): six visible fields and the rest in "Más opciones". It has
 * no status field: a new one is born active and the status changes from the "···" menu. Dollars preload the card's
 * default installments (D34, D35).
 */
export function SubscriptionDialog({ cards, categories, today, subscription, trigger, open, onOpenChange, onSaved }: {
  cards: SubscriptionCard[]; categories: SubscriptionCategory[]; today: IsoDate; subscription?: SubscriptionRecord;
  trigger?: ReactElement; open?: boolean; onOpenChange?: (open: boolean) => void;
  /** Called with the confirmation to show after the dialog closes. */
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const options = useRef<HTMLDetailsElement>(null);
  const [own, setOwn] = useState(false);
  const [serverError, setServerError] = useState("");
  const shown = open ?? own;
  const defaults = () => subscriptionDefaults(cards, today, subscription);
  const form = useForm<SubscriptionInput>({ resolver: zodResolver(subscriptionSchema, undefined, { raw: true }), defaultValues: defaults() });
  const [currency, frequency, cardId] = useWatch({ control: form.control, name: ["currency", "frequency", "cardId"] });
  const errors = form.formState.errors;
  const error = (field: FieldPath<SubscriptionInput>) => errors[field]?.message ? String(errors[field]?.message) : undefined;
  const aria = (field: FieldPath<SubscriptionInput>, id: string) => ({ id, "aria-invalid": errors[field] ? true : undefined, "aria-describedby": describedBy(id, undefined, error(field)) });
  const setOpen = (next: boolean) => {
    if (next) { form.reset(defaults()); setServerError(""); }
    if (open === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  const preloadUsdInstallments = (nextCurrency: string, nextCardId: string) => {
    const installments = cards.find((card) => card.id === nextCardId)?.usdDefaultInstallments;
    if (nextCurrency === "USD" && installments) form.setValue("installmentsCount", String(installments), { shouldDirty: true });
  };
  const save = async (input: SubscriptionInput) => {
    setServerError("");
    try {
      const result = subscription ? await updateSubscription(subscription.id, input) : await createSubscription(input);
      if (!result.ok) { setServerError(result.error); return; }
      setOpen(false);
      onSaved(result.warning ? "Guardada. El cobro de hoy no se generó." : "Suscripción guardada");
      router.refresh();
    } catch { setServerError("No pudimos guardar la suscripción. Intenta de nuevo."); }
  };
  // Errors in a folded field open "Más opciones" so they can be seen.
  const submit = (event: FormEvent<HTMLFormElement>) => form.handleSubmit(save, (invalid) => {
    if (optionFields.some((field) => invalid[field]) && options.current) options.current.open = true;
  })(event);
  const missingCard = subscription && !cards.some((card) => card.id === subscription.cardId);
  const missingCategory = subscription?.categoryId && !categories.some((category) => category.id === subscription.categoryId);
  const busy = form.formState.isSubmitting;
  const id = subscription ? `subscription-${subscription.id}` : "subscription-new";

  return <Dialog title={subscription ? "Editar suscripción" : "Nueva suscripción"} trigger={trigger} open={shown} onOpenChange={setOpen}
    footer={<><Button type="submit" form={`${id}-form`} variant="primary" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button><DialogClose>Cancelar</DialogClose></>}>
    <form id={`${id}-form`} noValidate onSubmit={(event) => void submit(event)} className="ui:flex ui:flex-col ui:gap-4">
      {(missingCard || missingCategory) && <Alert tone="warning" title="Tarjeta o categoría archivada">Elige otra antes de guardar.</Alert>}
      <Field id={`${id}-name`} label="Nombre" error={error("name")}>
        <Input autoComplete="off" placeholder="Netflix" {...aria("name", `${id}-name`)} {...form.register("name")} />
      </Field>
      <Field id={`${id}-card`} label="Tarjeta" error={error("cardId")}>
        <Select {...aria("cardId", `${id}-card`)} {...form.register("cardId", { onChange: (event) => preloadUsdInstallments(currency, event.target.value) })}>
          {missingCard && <option value={subscription.cardId} disabled>Tarjeta archivada</option>}
          {cards.map((card) => <option key={card.id} value={card.id}>{card.name} ···· {card.last4}</option>)}
        </Select>
      </Field>
      <div className="ui:grid ui:grid-cols-[minmax(0,1fr)_auto] ui:items-end ui:gap-3">
        <Field id={`${id}-amount`} label="Valor" error={error("amount")}>
          <AmountInput placeholder={currency === "USD" ? "15,99" : "44.900"} {...aria("amount", `${id}-amount`)} {...form.register("amount")} />
        </Field>
        <span className="ui:flex">
          <Segmented label="Moneda" options={currencyOptions} value={currency}
            onValueChange={(value) => { form.setValue("currency", value, { shouldDirty: true }); preloadUsdInstallments(value, cardId); }} />
        </span>
      </div>
      <div className="ui:grid ui:grid-cols-[auto_minmax(0,1fr)] ui:items-end ui:gap-3">
        <FieldGroup label="Frecuencia" labelId={`${id}-frequency`}>
          <Segmented labelledBy={`${id}-frequency`} options={frequencyOptions} value={frequency} onValueChange={(value) => form.setValue("frequency", value, { shouldDirty: true })} />
        </FieldGroup>
        <Field id={`${id}-day`} label="Día de cobro" error={error("billingDay")}>
          <Input inputMode="numeric" autoComplete="off" placeholder="15" {...aria("billingDay", `${id}-day`)} {...form.register("billingDay")} />
        </Field>
      </div>
      <details ref={options} className="ui:group">
        <summary className="ui:flex ui:min-h-11 ui:w-fit ui:cursor-pointer ui:list-none ui:items-center ui:gap-1.5 ui:text-support ui:font-semibold ui:text-primary ui:[&::-webkit-details-marker]:hidden">
          <ChevronDown aria-hidden="true" className="ui:size-4 ui:-rotate-90 ui:transition-transform ui:group-open:rotate-0" strokeWidth={1.75} />Más opciones
        </summary>
        <div className="ui:flex ui:flex-col ui:gap-4 ui:pt-2">
          <Field id={`${id}-category`} label="Categoría" error={error("categoryId")}>
            <Select {...aria("categoryId", `${id}-category`)} {...form.register("categoryId")}>
              <option value="">Sin categoría</option>
              {missingCategory && <option value={subscription.categoryId!} disabled>Categoría archivada</option>}
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </Select>
          </Field>
          <div className="ui:grid ui:grid-cols-2 ui:gap-3">
            <Field id={`${id}-start`} label="Inicio" error={error("startDate")}>
              <Input type="date" {...aria("startDate", `${id}-start`)} {...form.register("startDate")} />
            </Field>
            <Field id={`${id}-trial`} label="Fin de prueba" error={error("trialEndsAt")}>
              <Input type="date" {...aria("trialEndsAt", `${id}-trial`)} {...form.register("trialEndsAt")} />
            </Field>
          </div>
          <Field id={`${id}-installments`} label="Cuotas" error={error("installmentsCount")} className="ui:w-28">
            <Input inputMode="numeric" autoComplete="off" {...aria("installmentsCount", `${id}-installments`)} {...form.register("installmentsCount")} />
          </Field>
        </div>
      </details>
      {serverError && <span role="alert" className="ui:text-support ui:text-danger">{serverError}</span>}
    </form>
  </Dialog>;
}

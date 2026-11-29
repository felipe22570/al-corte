"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useForm, useWatch, type FieldPath, type Resolver } from "react-hook-form";
import { archiveCard, createCard, updateCard } from "@/lib/actions/cards";
import { CARD_COLORS, type CardColor } from "@/lib/card-colors";
import { v2Routes } from "@/lib/routes";
import type { CardRecord } from "@/lib/settings-types";
import { cardSchema, type CardInput } from "@/lib/validation/card";
import { FormActions } from "../form-actions";
import { Button, ButtonLink } from "../button";
import { cardBackground } from "../card-dot";
import { Chip } from "../chip";
import { cx } from "../cx";
import { Dialog, DialogClose } from "../dialog";
import { describedBy, Field } from "../field";
import { InfoTip } from "../info-tip";
import { AmountInput, Input } from "../input";
import { Panel } from "../panel";
import { Segmented } from "../segmented";
import { Select } from "../select";
import { cardFormDefaults, cardFormHints, cardFormInput, colorNames } from "./card-form-model";

const networks = ["Visa", "Mastercard", "American Express", "Diners", "Otra"] as const;
const methodOptions = [{ value: "fixed_principal" as const, label: "Capital fijo" }, { value: "french" as const, label: "Cuota fija" }];
const interestOptions = [{ value: "on_balance" as const, label: "Sobre el saldo" }, { value: "per_installment" as const, label: "En cada cuota" }];
const schemaResolver = zodResolver(cardSchema, undefined, { raw: true });
/** Empty optional costs are read as no cost before validating (D66: the field stays empty, not a typed zero). */
const resolver: Resolver<CardInput> = (values, context, options) => schemaResolver(cardFormInput(values), context, options);
const grid = "ui:grid ui:grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] ui:gap-4";

function BankRow({ label, labelId, children }: { label: ReactNode; labelId: string; children: ReactNode }) {
  return <div role="group" aria-labelledby={labelId} className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:border-t ui:border-line ui:py-3.5">
    <span id={labelId} className="ui:inline-flex ui:items-center ui:gap-2">{label}</span>
    {children}
  </div>;
}

/**
 * Nueva and Editar tarjeta in a page (plan 53, F1): the same four blocks for both. The card does not store an effect for
 * prepayments (it is chosen in each payment, D66). Help appears only when the field that motivates it changes, and the
 * interest mode is locked while the card has purchases in several installments (D32).
 */
export function CardForm({ card, usedColors }: { card: CardRecord | null; usedColors: CardColor[] }) {
  const router = useRouter();
  const [serverError, setServerError] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const [archiveBusy, setArchiveBusy] = useState(false);
  const form = useForm<CardInput>({ resolver, defaultValues: cardFormDefaults(card, usedColors) });
  const [color, amortizationMethod, interestMode, cutoffDay, paymentDay, purchaseRateEa, advanceRateEa] = useWatch({ control: form.control, name: ["color", "amortizationMethod", "interestMode", "cutoffDay", "paymentDay", "purchaseRateEa", "advanceRateEa"] });
  const hints = cardFormHints(card, { cutoffDay, paymentDay, purchaseRateEa, advanceRateEa });
  const locked = !!card?.hasInstallmentPurchases;
  const errors = form.formState.errors;
  const error = (field: FieldPath<CardInput>) => errors[field]?.message ? String(errors[field]?.message) : undefined;
  const aria = (field: FieldPath<CardInput>, hint?: string | null) => ({ id: `card-${field}`, "aria-invalid": errors[field] ? true : undefined, "aria-describedby": describedBy(`card-${field}`, hint, error(field)) });
  const busy = form.formState.isSubmitting;

  const submit = form.handleSubmit(async (values) => {
    setServerError("");
    try {
      const result = card ? await updateCard(card.id, values) : await createCard(values);
      if (!result.ok) { setServerError(result.error); return; }
      router.push(`${v2Routes.settings}?tarjeta=guardada`);
    } catch { setServerError("No pudimos guardar la tarjeta. Intenta de nuevo."); }
  }, (invalid) => {
    document.getElementById(`card-${Object.keys(invalid)[0]}`)?.focus();
  });
  async function archive() {
    if (!card) return;
    setArchiveBusy(true);
    setArchiveError("");
    try {
      const result = await archiveCard(card.id);
      if (!result.ok) { setArchiveError(result.error); return; }
      router.push(`${v2Routes.settings}?tarjeta=archivada`);
    } catch { setArchiveError("No pudimos archivar la tarjeta. Intenta de nuevo."); }
    finally { setArchiveBusy(false); }
  }
  // Optional fields: an empty value means no cost (or a single installment in dollars).
  const optional = (field: "advanceFee" | "handlingFee", label: string) => <Field id={`card-${field}`} label={label} error={error(field)}>
    <AmountInput placeholder="0" {...aria(field)} {...form.register(field)} />
  </Field>;

  return <form noValidate onSubmit={(event) => void submit(event)} className="ui:flex ui:flex-col ui:gap-6 ui:max-md:gap-3">
    <Panel title="Tarjeta" titleId="tarjeta-datos">
      <div className={grid}>
        <Field id="card-name" label="Nombre" error={error("name")}><Input autoComplete="off" placeholder="Visa Oro" {...aria("name")} {...form.register("name")} /></Field>
        <Field id="card-bank" label="Banco" error={error("bank")}><Input autoComplete="off" placeholder="Tu banco" {...aria("bank")} {...form.register("bank")} /></Field>
        <Field id="card-network" label="Franquicia" error={error("network")}>
          <Select {...aria("network")} {...form.register("network")}>{networks.map((network) => <option key={network} value={network}>{network}</option>)}</Select>
        </Field>
        <Field id="card-last4" label="Últimos 4 dígitos" error={error("last4")}><Input inputMode="numeric" autoComplete="off" maxLength={4} placeholder="0000" {...aria("last4")} {...form.register("last4")} /></Field>
      </div>
      <div role="radiogroup" aria-labelledby="card-color-label" className="ui:flex ui:flex-col ui:gap-1.5">
        <span id="card-color-label" className="ui:text-support ui:text-text-2">Color</span>
        <span className="ui:flex ui:flex-wrap ui:gap-2 ui:md:gap-2.5">
          {CARD_COLORS.map((value) => <label key={value} className={cx("ui:relative ui:size-8 ui:cursor-pointer ui:rounded-control ui:border-2 ui:has-focus-visible:outline-2 ui:has-focus-visible:outline-primary ui:pointer-coarse:size-11", cardBackground[value], value === color ? "ui:border-text" : "ui:border-transparent")}>
            <input type="radio" value={value} aria-label={colorNames[value]} className="ui:sr-only" {...form.register("color")} />
          </label>)}
        </span>
      </div>
    </Panel>
    <Panel title="Ciclo y cupo" titleId="tarjeta-ciclo">
      <div className="ui:grid ui:grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] ui:gap-4">
        <Field id="card-creditLimit" label="Cupo" error={error("creditLimit")}><AmountInput placeholder="10.000.000" {...aria("creditLimit")} {...form.register("creditLimit")} /></Field>
        <Field id="card-cutoffDay" label="Día de corte" error={error("cutoffDay")}><Input inputMode="numeric" autoComplete="off" placeholder="15" {...aria("cutoffDay", hints.cycle)} {...form.register("cutoffDay")} /></Field>
        <Field id="card-paymentDay" label="Día de pago" error={error("paymentDay")}><Input inputMode="numeric" autoComplete="off" placeholder="2" {...aria("paymentDay", hints.cycle)} {...form.register("paymentDay")} /></Field>
      </div>
      {hints.cycle && <span role="status" className="ui:text-support ui:text-warning">{hints.cycle}</span>}
    </Panel>
    <Panel title="Tasas y cargos" titleId="tarjeta-tasas">
      <div className={grid}>
        <Field id="card-purchaseRateEa" label="Tasa de compras (% E.A.)" error={error("purchaseRateEa")}><AmountInput placeholder="28,33" {...aria("purchaseRateEa", hints.rates)} {...form.register("purchaseRateEa")} /></Field>
        <Field id="card-advanceRateEa" label="Tasa de avances (% E.A.)" error={error("advanceRateEa")}><AmountInput placeholder="28,33" {...aria("advanceRateEa", hints.rates)} {...form.register("advanceRateEa")} /></Field>
        {optional("advanceFee", "Comisión por avance")}
        {optional("handlingFee", "Cuota de manejo")}
        <Field id="card-usdDefaultInstallments" label="Cuotas en dólares" error={error("usdDefaultInstallments")}><Input inputMode="numeric" autoComplete="off" placeholder="1" {...aria("usdDefaultInstallments")} {...form.register("usdDefaultInstallments")} /></Field>
      </div>
      {hints.rates && <span role="status" className="ui:text-support ui:text-warning">{hints.rates}</span>}
    </Panel>
    <Panel title="Cómo cobra el banco" titleId="tarjeta-cobro">
      <div>
        <BankRow label="Cuotas" labelId="card-method-label">
          <Segmented labelledBy="card-method-label" options={methodOptions} value={amortizationMethod} onValueChange={(value) => form.setValue("amortizationMethod", value, { shouldDirty: true })} />
        </BankRow>
        <BankRow labelId="card-interest-label" label={<>Intereses{locked && <><Chip>Bloqueado</Chip><InfoTip label="Por qué está bloqueado">No se puede cambiar: la tarjeta ya tiene compras a cuotas.</InfoTip></>}</>}>
          {locked
            ? <span className="ui:text-text-2">{interestOptions.find((option) => option.value === interestMode)?.label}</span>
            : <Segmented labelledBy="card-interest-label" options={interestOptions} value={interestMode} onValueChange={(value) => form.setValue("interestMode", value, { shouldDirty: true })} />}
        </BankRow>
        <BankRow labelId="card-allocation-label" label={<>Abonos a capital<InfoTip label="Qué son los abonos a capital">Cómo aplica tu banco lo que pagas por encima del mínimo. Davivienda y Falabella abonan a la compra más antigua.</InfoTip></>}>
          <span className="ui:w-full ui:md:w-64">
            <Select aria-labelledby="card-allocation-label" {...form.register("paymentAllocationRule")}>
              <option value="bancolombia_priority">Orden de Bancolombia</option>
              <option value="oldest_first">Compra más antigua primero</option>
              <option value="directed">Yo elijo la compra</option>
            </Select>
          </span>
        </BankRow>
      </div>
    </Panel>
    {serverError && <span role="alert" className="ui:text-support ui:text-danger">{serverError}</span>}
    <FormActions>
      <Button type="submit" variant="primary" disabled={busy} className="ui:max-md:flex-1">{busy ? "Guardando…" : "Guardar"}</Button>
      <ButtonLink href={v2Routes.settings} variant="link">Cancelar</ButtonLink>
      {card && <Dialog title={`¿Archivar ${card.name}?`} open={archiving} onOpenChange={(next) => { setArchiving(next); setArchiveError(""); }}
        trigger={<Button variant="danger-link" className="ui:ml-auto">Archivar tarjeta</Button>}
        footer={<><Button variant="danger" disabled={archiveBusy} onClick={() => void archive()}>{archiveBusy ? "Guardando…" : "Archivar tarjeta"}</Button><DialogClose>Volver</DialogClose></>}>
        <p className="ui:m-0 ui:text-text-2">Conserva su historial y puedes desarchivarla en Ajustes.</p>
        {archiveError && <span role="alert" className="ui:text-support ui:text-danger">{archiveError}</span>}
      </Dialog>}
    </FormActions>
  </form>;
}

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { updateTransactionDetails } from "@/lib/actions/transactions";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { formatDateShort, formatMoney } from "@/lib/format";
import { v2Routes } from "@/lib/routes";
import type { TransactionCategoryOption } from "@/lib/transaction-options";
import { transactionDetailsSchema } from "@/lib/validation/transaction";
import { Alert } from "../alert";
import { Button } from "../button";
import { describedBy, Field } from "../field";
import { fieldControl, Input } from "../input";
import { InfoTip } from "../info-tip";
import { Panel } from "../panel";
import { Select } from "../select";
import { cx } from "../cx";

type DetailsInput = z.input<typeof transactionDetailsSchema>;
export type LockedValues = { amount: string; currency: Currency; date: IsoDate; installmentsCount: number; cardName: string | null };

/**
 * Editar of a movement whose amounts are fixed by prepayments, bank balances or installment changes, or a payment that
 * covers a statement (R9): only merchant, category and note change; the rest shows as it is.
 */
export function DetailsForm({ id, payment, categories, initial, locked, today }: {
  id: string; payment: boolean; categories: TransactionCategoryOption[]; initial: DetailsInput; locked: LockedValues; today: IsoDate;
}) {
  const router = useRouter();
  const [serverError, setServerError] = useState("");
  const form = useForm<DetailsInput>({ resolver: zodResolver(transactionDetailsSchema, undefined, { raw: true }), defaultValues: initial });
  const error = (field: keyof DetailsInput) => form.formState.errors[field]?.message;
  const onSubmit = form.handleSubmit(async (input) => {
    setServerError("");
    try {
      const result = await updateTransactionDetails(id, input);
      if (!result.ok) { setServerError(result.error); return; }
      router.push(v2Routes.movement(id));
    } catch { setServerError("No pudimos actualizar el movimiento. Revisa tu conexión e intenta de nuevo."); }
  });
  const disabled = (label: string, value: string) => <Field id={`${id}-${label}`} label={label}>
    <Input id={`${id}-${label}`} value={value} disabled readOnly className="ui:tabular-nums" />
  </Field>;
  return <form onSubmit={onSubmit} noValidate className="ui:flex ui:flex-col ui:gap-6 ui:max-md:gap-3">
    <Alert tone="warning" title={payment ? "Cubre un extracto" : "Tiene abonos o cambios de cuotas"} action={<InfoTip>{payment
      ? "Para cambiar su valor o su fecha, bórralo y regístralo de nuevo desde el extracto."
      : "Para cambiar su valor, deshaz primero los abonos o los cambios desde su detalle."}</InfoTip>}>Solo puedes cambiar comercio, categoría y nota</Alert>
    {serverError && <span role="alert" className="ui:rounded-block ui:bg-danger-soft ui:px-4 ui:py-3 ui:text-danger">{serverError}</span>}
    <Panel label="Datos editables">
      <div className="ui:grid ui:grid-cols-1 ui:gap-4 ui:md:grid-cols-2">
        <Field id="details-merchant" label="Comercio" error={error("merchant")}>
          <Input id="details-merchant" autoComplete="off" aria-invalid={error("merchant") ? true : undefined} aria-describedby={describedBy("details-merchant", undefined, error("merchant"))} {...form.register("merchant")} />
        </Field>
        <Field id="details-category" label="Categoría">
          <Select id="details-category" {...form.register("categoryId")}>
            <option value="">Sin categoría</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </Select>
        </Field>
      </div>
      <Field id="details-note" label="Nota" error={error("note")}>
        <textarea id="details-note" rows={2} placeholder="Opcional" className={cx(fieldControl, "ui:h-auto ui:w-full ui:resize-y ui:py-2")} aria-invalid={error("note") ? true : undefined}
          aria-describedby={describedBy("details-note", undefined, error("note"))} {...form.register("note")} />
      </Field>
    </Panel>
    <Panel label="Datos bloqueados">
      <span className="ui:text-label ui:uppercase ui:text-text-3">No se pueden cambiar</span>
      <div className="ui:grid ui:grid-cols-1 ui:gap-4 ui:sm:grid-cols-2 ui:lg:grid-cols-4">
        {disabled("Valor", formatMoney(locked.amount, locked.currency))}
        {disabled("Tarjeta", locked.cardName ?? "—")}
        {disabled("Fecha", formatDateShort(locked.date, today))}
        {!payment && disabled("Cuotas", String(locked.installmentsCount))}
      </div>
    </Panel>
    <div className="ui:flex ui:flex-wrap ui:items-center ui:gap-4">
      <Button type="submit" variant="primary" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Guardando…" : "Guardar"}</Button>
      <Button variant="link" onClick={() => router.push(v2Routes.movement(id))}>Cancelar</Button>
    </div>
  </form>;
}

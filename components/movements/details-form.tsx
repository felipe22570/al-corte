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
import { appRoutes } from "@/lib/routes";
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
      router.push(`${appRoutes.movement(id)}?actualizado=1`);
    } catch { setServerError("No pudimos actualizar el movimiento. Revisa tu conexión."); }
  });
  const disabled = (label: string, value: string) => <Field id={`${id}-${label}`} label={label}>
    <Input id={`${id}-${label}`} value={value} disabled readOnly className="tabular-nums" />
  </Field>;
  return <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 max-md:gap-3">
    <Alert tone="warning" title={payment ? "Cubre un extracto" : "Tiene abonos o cambios de cuotas"} action={<InfoTip>{payment
      ? "Para cambiar valor o fecha, bórralo y regístralo de nuevo."
      : "Para cambiar el valor, deshaz antes sus abonos o cambios."}</InfoTip>}>Solo puedes cambiar comercio, categoría y nota</Alert>
    {serverError && <span role="alert" className="rounded-block bg-danger-soft px-4 py-3 text-danger">{serverError}</span>}
    <Panel label="Datos editables">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
        <textarea id="details-note" rows={2} placeholder="Opcional" className={cx(fieldControl, "h-auto w-full resize-y py-2")} aria-invalid={error("note") ? true : undefined}
          aria-describedby={describedBy("details-note", undefined, error("note"))} {...form.register("note")} />
      </Field>
    </Panel>
    <Panel label="Datos bloqueados">
      <span className="text-label uppercase text-text-3">No se pueden cambiar</span>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {disabled("Valor", formatMoney(locked.amount, locked.currency))}
        {disabled("Tarjeta", locked.cardName ?? "—")}
        {disabled("Fecha", formatDateShort(locked.date, today))}
        {!payment && disabled("Cuotas", String(locked.installmentsCount))}
      </div>
    </Panel>
    <div className="flex flex-wrap items-center gap-4">
      <Button type="submit" variant="primary" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Guardando…" : "Guardar"}</Button>
      <Button variant="link" onClick={() => router.push(appRoutes.movement(id))}>Cancelar</Button>
    </div>
  </form>;
}

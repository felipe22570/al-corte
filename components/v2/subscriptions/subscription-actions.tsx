"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setSubscriptionStatus } from "@/lib/actions/subscriptions";
import type { IsoDate } from "@/lib/domain/dates";
import { formatDateShort, formatMoney } from "@/lib/format";
import type { SubscriptionChargeRow } from "@/lib/queries/subscription-list";
import { v2Routes } from "@/lib/routes";
import type { SubscriptionCard, SubscriptionCategory, SubscriptionRecord } from "@/lib/subscription-types";
import { Button } from "../button";
import { Dialog, DialogClose } from "../dialog";
import { Menu, MenuItem } from "../menu";
import { useToast } from "../use-toast";
import { SubscriptionDialog } from "./subscription-dialog";

type Status = SubscriptionRecord["status"];

/**
 * The "···" menu of a subscription (plan 53): edit in a dialog, pause or reactivate, cancel with a confirmation and its
 * latest charges. A cancelled one can still be edited and keeps its charges, as in the current interface.
 */
export function SubscriptionActions({ subscription, cards, categories, charges, today }: {
  subscription: SubscriptionRecord; cards: SubscriptionCard[]; categories: SubscriptionCategory[];
  /** Latest charges of this subscription, newest first. */
  charges: SubscriptionChargeRow[]; today: IsoDate;
}) {
  const router = useRouter();
  const { toast, show } = useToast();
  const [dialog, setDialog] = useState<"edit" | "cancel" | "charges" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = subscription.name;

  async function change(status: Status, message: string) {
    setBusy(true);
    setError("");
    try {
      const result = await setSubscriptionStatus(subscription.id, status);
      if (!result.ok) { setError(result.error); return; }
      setDialog(null);
      show(message);
      router.refresh();
    } catch {
      setError("No pudimos actualizar la suscripción.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Menu label={`Más opciones de ${name}`}>
      <MenuItem onClick={() => setDialog("edit")}>Editar</MenuItem>
      {subscription.status === "active" && <MenuItem disabled={busy} onClick={() => void change("paused", "Suscripción pausada")}>Pausar</MenuItem>}
      {subscription.status === "paused" && <MenuItem disabled={busy} onClick={() => void change("active", "Suscripción reactivada")}>Reactivar</MenuItem>}
      {charges.length > 0 && <MenuItem onClick={() => setDialog("charges")}>Últimos cobros</MenuItem>}
      {subscription.status !== "cancelled" && <MenuItem danger onClick={() => { setError(""); setDialog("cancel"); }}>Cancelar</MenuItem>}
    </Menu>
    <SubscriptionDialog cards={cards} categories={categories} today={today} subscription={subscription} open={dialog === "edit"} onOpenChange={(open) => setDialog(open ? "edit" : null)} onSaved={show} />
    <Dialog title={`¿Cancelar ${name}?`} open={dialog === "cancel"} onOpenChange={(open) => setDialog(open ? "cancel" : null)}
      footer={<><Button variant="danger" disabled={busy} onClick={() => void change("cancelled", "Suscripción cancelada")}>{busy ? "Guardando…" : "Cancelar suscripción"}</Button><DialogClose>Volver</DialogClose></>}>
      <p className="ui:m-0 ui:text-text-2">Deja de generar cobros en Al Corte. No la cancela con el proveedor.</p>
      {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    </Dialog>
    <Dialog title="Últimos cobros" open={dialog === "charges"} onOpenChange={(open) => setDialog(open ? "charges" : null)}>
      <ul className="ui:m-0 ui:flex ui:list-none ui:flex-col ui:p-0">
        {charges.map((charge) => <li key={charge.id} className="ui:border-t ui:border-line ui:first:border-t-0">
          <Link href={v2Routes.movement(charge.id)} className="ui:flex ui:min-h-11 ui:items-center ui:justify-between ui:gap-3 ui:text-text">
            <span>{formatDateShort(charge.date, today)}</span>
            <span className="ui:tabular-nums ui:font-semibold">{formatMoney(charge.amount, charge.currency)}</span>
          </Link>
        </li>)}
      </ul>
    </Dialog>
    {error && dialog === null && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    {toast}
  </>;
}

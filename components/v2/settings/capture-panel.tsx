"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { addCardAlias, removeCardAlias, setCaptureEnabled } from "@/lib/actions/capture";
import type { CardColor } from "@/lib/card-colors";
import type { IsoDate } from "@/lib/domain/dates";
import { v2Routes } from "@/lib/routes";
import { Button, ButtonLink } from "../button";
import { CardDot } from "../card-dot";
import { Input } from "../input";
import { Select } from "../select";
import { Switch } from "../switch";
import { SettingRow } from "./setting-row";
import { aiUsageText, lastAlertText } from "./settings-model";

type CaptureCard = { id: string; name: string; last4: string; color: CardColor };
type CaptureAlias = { id: string; cardId: string; last4: string };

/**
 * Captura de alertas (F18, D44, D51): the on/off switch with the latest alert, other last 4 digits of the cards and the
 * AI spending of the month. The signing secret is not managed here; rotating it is a documented procedure.
 */
export function CapturePanel({ enabled, cards, aliases, lastAlert, aiUsage, today }: {
  enabled: boolean; cards: CaptureCard[]; aliases: CaptureAlias[]; lastAlert: { date: IsoDate; time: string } | null;
  aiUsage: { spent: string; budget: string }; today: IsoDate;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [cardId, setCardId] = useState(cards[0]?.id ?? "");
  const [last4, setLast4] = useState("");

  function run(action: () => Promise<{ ok: boolean; error?: string }>, onDone?: () => void) {
    startTransition(async () => {
      setError("");
      try {
        const result = await action();
        if (!result.ok) setError(result.error ?? "No pudimos guardar el cambio. Intenta de nuevo.");
        else { onDone?.(); router.refresh(); }
      } catch { setError("No pudimos guardar el cambio. Intenta de nuevo."); }
    });
  }
  const add = (event: FormEvent) => {
    event.preventDefault();
    run(() => addCardAlias({ cardId, last4 }), () => setLast4(""));
  };
  const usage = aiUsageText(aiUsage.spent, aiUsage.budget);
  const cardOf = (id: string) => cards.find((card) => card.id === id);

  return <section aria-labelledby="ajustes-captura" className="ui:flex ui:min-w-0 ui:flex-col ui:rounded-panel ui:bg-surface ui:p-6 ui:max-md:p-4">
    <div className="ui:flex ui:flex-wrap ui:items-baseline ui:justify-between ui:gap-2 ui:pb-4">
      <h2 id="ajustes-captura" className="ui:m-0 ui:text-heading">Captura de alertas</h2>
      <ButtonLink href={v2Routes.drafts} variant="link">Ver por confirmar</ButtonLink>
    </div>
    <SettingRow label="Recibir alertas de compra" detail={lastAlertText(lastAlert, today)}>
      <Switch label="Recibir alertas de compra" checked={enabled} disabled={pending} onCheckedChange={(next) => run(() => setCaptureEnabled(next))} />
    </SettingRow>
    {cards.length > 0 && <SettingRow label="Otros números de tarjeta" detail="Virtuales o reexpedidas">
      {aliases.map((alias) => {
        const card = cardOf(alias.cardId);
        return <span key={alias.id} className="ui:inline-flex ui:h-9 ui:items-center ui:gap-2 ui:rounded-control ui:bg-surface-raised ui:pl-3 ui:tabular-nums ui:max-md:h-11">
          {card && <CardDot color={card.color} size="sm" />}<span title={card?.name}>···· {alias.last4}</span>
          <button type="button" aria-label={`Quitar ···· ${alias.last4}${card ? ` de ${card.name}` : ""}`} disabled={pending} onClick={() => run(() => removeCardAlias(alias.id))}
            className="ui:inline-flex ui:size-9 ui:cursor-pointer ui:items-center ui:justify-center ui:border-0 ui:bg-transparent ui:text-text-3 ui:max-md:size-11"><X aria-hidden="true" className="ui:size-4" strokeWidth={1.75} /></button>
        </span>;
      })}
      <form onSubmit={add} className="ui:flex ui:flex-wrap ui:items-center ui:justify-end ui:gap-2">
        {cards.length > 1 && <Select aria-label="Tarjeta" value={cardId} disabled={pending} onChange={(event) => setCardId(event.target.value)}>
          {cards.map((card) => <option key={card.id} value={card.id}>{card.name} ···· {card.last4}</option>)}
        </Select>}
        <span className="ui:w-28">
          <Input aria-label="Últimos 4 dígitos" placeholder="Últimos 4" inputMode="numeric" autoComplete="off" maxLength={4} value={last4} disabled={pending}
            onChange={(event) => setLast4(event.target.value.replace(/\D/g, "").slice(0, 4))} />
        </span>
        <Button type="submit" disabled={pending || last4.length !== 4}>Agregar</Button>
      </form>
    </SettingRow>}
    <SettingRow label="Uso de IA este mes">
      <span className="ui:tabular-nums">{usage.spent} <span className="ui:text-text-3">de {usage.budget}</span></span>
    </SettingRow>
    {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
  </section>;
}

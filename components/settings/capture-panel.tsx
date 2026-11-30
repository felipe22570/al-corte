"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { addCardAlias, removeCardAlias, setCaptureEnabled } from "@/lib/actions/capture";
import type { CardColor } from "@/lib/card-colors";
import type { IsoDate } from "@/lib/domain/dates";
import { appRoutes } from "@/lib/routes";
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

  return <section aria-labelledby="ajustes-captura" className="flex min-w-0 flex-col rounded-panel bg-surface p-6 max-md:p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
      <h2 id="ajustes-captura" className="m-0 text-heading">Captura de alertas</h2>
      <ButtonLink href={appRoutes.drafts} variant="link">Ver por confirmar</ButtonLink>
    </div>
    <SettingRow label="Recibir alertas de compra" detail={lastAlertText(lastAlert, today)}>
      <Switch label="Recibir alertas de compra" checked={enabled} disabled={pending} onCheckedChange={(next) => run(() => setCaptureEnabled(next))} />
    </SettingRow>
    {cards.length > 0 && <SettingRow label="Otros números de tarjeta" detail="Virtuales o reexpedidas">
      {aliases.map((alias) => {
        const card = cardOf(alias.cardId);
        return <span key={alias.id} className="inline-flex h-9 items-center gap-2 rounded-control bg-surface-raised pl-3 tabular-nums max-md:h-11">
          {card && <CardDot color={card.color} size="sm" />}<span title={card?.name}>···· {alias.last4}</span>
          <button type="button" aria-label={`Quitar ···· ${alias.last4}${card ? ` de ${card.name}` : ""}`} disabled={pending} onClick={() => run(() => removeCardAlias(alias.id))}
            className="inline-flex size-9 cursor-pointer items-center justify-center border-0 bg-transparent text-text-3 max-md:size-11"><X aria-hidden="true" className="size-4" strokeWidth={1.75} /></button>
        </span>;
      })}
      <form onSubmit={add} className="flex flex-wrap items-center justify-end gap-2">
        {cards.length > 1 && <Select aria-label="Tarjeta" value={cardId} disabled={pending} onChange={(event) => setCardId(event.target.value)}>
          {cards.map((card) => <option key={card.id} value={card.id}>{card.name} ···· {card.last4}</option>)}
        </Select>}
        <span className="w-28">
          <Input aria-label="Últimos 4 dígitos" placeholder="Últimos 4" inputMode="numeric" autoComplete="off" maxLength={4} value={last4} disabled={pending}
            onChange={(event) => setLast4(event.target.value.replace(/\D/g, "").slice(0, 4))} />
        </span>
        <Button type="submit" disabled={pending || last4.length !== 4}>Agregar</Button>
      </form>
    </SettingRow>}
    <SettingRow label="Uso de IA este mes">
      <span className="tabular-nums">{usage.spent} <span className="text-text-3">de {usage.budget}</span></span>
    </SettingRow>
    {error && <span role="alert" className="text-support text-danger">{error}</span>}
  </section>;
}

"use client";

import type { IsoDate } from "@/lib/domain/dates";
import type { SubscriptionCard, SubscriptionCategory } from "@/lib/subscription-types";
import { Button } from "../button";
import { useToast } from "../use-toast";
import { SubscriptionDialog } from "./subscription-dialog";

/** "Agregar", the main action of Suscripciones: opens the dialog of a new subscription. */
export function AddSubscriptionButton({ cards, categories, today, variant = "primary" }: {
  cards: SubscriptionCard[]; categories: SubscriptionCategory[]; today: IsoDate; variant?: "primary" | "link";
}) {
  const { toast, show } = useToast();
  return <>
    <SubscriptionDialog cards={cards} categories={categories} today={today} onSaved={show}
      trigger={<Button variant={variant} disabled={!cards.length}>Agregar</Button>} />
    {toast}
  </>;
}

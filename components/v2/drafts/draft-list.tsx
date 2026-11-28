"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { IsoDate } from "@/lib/domain/dates";
import type { ReviewDraft } from "@/lib/queries/draft-review";
import type { TransactionCardOption, TransactionCategoryOption } from "@/lib/transaction-options";
import { Toast } from "../toast";
import { DraftCard, type DraftCardLabel } from "./draft-card";

/** The drafts of "Por confirmar": after an action the list refreshes and a short notice says what happened. */
export function DraftList({ drafts, cards, categories, labels, today }: {
  drafts: ReviewDraft[]; cards: TransactionCardOption[]; categories: TransactionCategoryOption[]; labels: Record<string, DraftCardLabel>; today: IsoDate;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  return <>
    <div className="ui:flex ui:flex-col ui:gap-3">
      {drafts.map((item) => <DraftCard key={item.draft.id} item={item} cards={cards} categories={categories} labels={labels} today={today}
        onDone={(message) => { setNotice(message); router.refresh(); }} />)}
    </div>
    {notice && <Toast floating>{notice}</Toast>}
  </>;
}

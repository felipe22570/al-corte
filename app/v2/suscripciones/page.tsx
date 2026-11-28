import type { Metadata } from "next";
import { SubscriptionListView } from "@/components/v2/subscriptions/subscription-list-view";
import { todayInBogota } from "@/lib/domain/dates";
import { loadSubscriptionList } from "@/lib/queries/subscription-list";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Suscripciones" };

export default async function V2SubscriptionsPage() {
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  return <SubscriptionListView list={await loadSubscriptionList(supabase, user.id, today)} today={today} />;
}

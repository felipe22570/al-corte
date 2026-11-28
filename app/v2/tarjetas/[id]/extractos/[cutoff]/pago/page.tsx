import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PaymentForm } from "@/components/v2/payments/payment-form";
import { StatementFormPage } from "@/components/v2/payments/statement-form-page";
import { SegmentedLinks } from "@/components/v2/segmented-links";
import { isValidIsoDate, todayInBogota } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import { loadPaymentPage } from "@/lib/queries/statement-forms";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Registrar pago" };

const currencyLabels: Record<Currency, string> = { COP: "Pesos", USD: "Dólares" };

export default async function V2PaymentPage({ params, searchParams }: { params: Promise<{ id: string; cutoff: string }>; searchParams: Promise<{ moneda?: string }> }) {
  const { id, cutoff } = await params;
  const { moneda } = await searchParams;
  if (!z.uuid().safeParse(id).success || !isValidIsoDate(cutoff)) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const data = await loadPaymentPage(supabase, user.id, id, cutoff, today);
  if (!data) notFound();
  const currencies = data.visible.map((summary) => summary.currency);
  // D33: one payment per statement and currency; dollars only when the statement has them.
  const currency: Currency = moneda === "usd" && currencies.includes("USD") ? "USD" : currencies[0] ?? "COP";
  const href = (option: Currency) => `${v2Routes.statementPayment(id, cutoff)}${option === "USD" ? "?moneda=usd" : ""}`;
  return <StatementFormPage data={data} title="Registrar pago" today={today} openNote="Podrás registrar pagos cuando corte">
    {data.statement && <PaymentForm key={currency} statementId={data.statement.id} currency={currency} today={today} cutoff={cutoff} backHref={v2Routes.statement(id, cutoff)}
      currencySwitch={currencies.length > 1 && <SegmentedLinks label="Moneda del pago" options={currencies.map((option) => ({ href: href(option), label: currencyLabels[option], current: option === currency }))} />} />}
  </StatementFormPage>;
}

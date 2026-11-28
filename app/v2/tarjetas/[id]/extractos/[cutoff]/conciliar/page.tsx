import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Chip } from "@/components/v2/chip";
import { ReconcileForm, type ReconcileCurrency } from "@/components/v2/payments/reconcile-form";
import { StatementFormPage } from "@/components/v2/payments/statement-form-page";
import { isValidIsoDate, todayInBogota } from "@/lib/domain/dates";
import { formatDateShort } from "@/lib/format";
import { loadReconcilePage } from "@/lib/queries/statement-forms";
import { v2Routes } from "@/lib/routes";
import { requireUser } from "@/lib/supabase/require-user";

export const metadata: Metadata = { title: "Conciliar" };

export default async function V2ReconcilePage({ params }: { params: Promise<{ id: string; cutoff: string }> }) {
  const { id, cutoff } = await params;
  if (!z.uuid().safeParse(id).success || !isValidIsoDate(cutoff)) notFound();
  const { supabase, user } = await requireUser();
  const today = todayInBogota();
  const data = await loadReconcilePage(supabase, user.id, id, cutoff, today);
  if (!data) notFound();
  const currencies = data.closes.map((close): ReconcileCurrency => ({
    currency: close.currency,
    calculated: {
      minimum: close.calculated.minimum.toFixed(), debt: close.calculated.debt.toFixed(), interest: close.calculated.interest.toFixed(),
      estimated: close.calculated.estimated, lateRegistered: close.bank.lateInterest?.toFixed() ?? null,
    },
    bank: { minimum: close.bank.minimum?.toFixed() ?? null, debt: close.bank.debt?.toFixed() ?? null, interest: close.bank.interest?.toFixed() ?? null, lateInterest: close.bank.lateInterest?.toFixed() ?? null },
    purchases: close.purchases.map((purchase) => ({
      id: purchase.id, label: purchase.merchant || (purchase.type === "cash_advance" ? "Avance" : "Compra"), detail: formatDateShort(purchase.date, today),
      calculated: purchase.calculated.toFixed(), bankBalance: purchase.bankBalance?.toFixed() ?? null,
    })),
  }));
  const reconciled = data.closes.length > 0 && data.closes.every((close) => close.bank.reconciledAt);
  return <StatementFormPage data={data} title="Conciliar" today={today} openNote="Podrás conciliar cuando corte" wide chip={reconciled && <Chip variant="paid">Conciliado</Chip>}>
    {data.statement && <ReconcileForm statementId={data.statement.id} today={today} backHref={v2Routes.statement(id, cutoff)} currencies={currencies}
      rateEa={data.closes[0]?.bank.rateEa?.toFixed() ?? null} reconciled={reconciled} />}
  </StatementFormPage>;
}

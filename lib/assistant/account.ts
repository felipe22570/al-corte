import "server-only";

import type Decimal from "decimal.js";
import type { IsoDate } from "@/lib/domain/dates";
import type { Currency } from "@/lib/domain/money";
import type { PaymentKind, PrepaymentEffect } from "@/lib/domain/payments";
import type { ScenarioInput } from "@/lib/domain/scenarios";

/**
 * Everything the assistant's tools read, loaded once per turn: the account as the scenario engine takes it plus the labels
 * the answers need. Never the notes of the movements (D83) nor the drafts (D85).
 */
export type AssistantAccount = {
  data: ScenarioInput;
  /** `color` is the card's identity key (`card-1` to `card-6`), used by the chart series (D79). */
  cards: Array<{ id: string; name: string; bank: string; last4: string; color: string }>;
  categories: Array<{ id: string; name: string }>;
  /** Merchant of each movement, by id. */
  merchants: Record<string, string | null>;
  /** Values of the bank's statement per currency, as references (R8, D27). */
  bank: Record<string, Partial<Record<Currency, { realMinimum: Decimal | null; realTotal: Decimal | null }>>>;
  /** Kind of each payment (D37), by id. */
  paymentKinds: Record<string, PaymentKind | null>;
  /** Prepayments made by payments (R9), with their effect and whether the order was assumed (D38). */
  prepayments: Array<{ paymentId: string; transactionId: string; amount: Decimal; effect: PrepaymentEffect | null; assumed: boolean }>;
};

/** Where the tools read the account: Supabase in the app, memory in the evals (step 60). */
export type AssistantDataSource = { load(today: IsoDate): Promise<AssistantAccount> };

/** A fixed account, read as of the requested day. */
export function memoryDataSource(account: AssistantAccount): AssistantDataSource {
  return { load: async (today) => ({ ...account, data: { ...account.data, today } }) };
}

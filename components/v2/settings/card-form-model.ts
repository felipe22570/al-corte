import Decimal from "decimal.js";
import type { CardColor } from "@/lib/card-colors";
import { CARD_COLORS } from "@/lib/card-colors";
import { formatAmountInput } from "@/lib/money-input";
import type { CardRecord } from "@/lib/settings-types";
import type { CardInput } from "@/lib/validation/card";

/** Names of the card colors as the new palette shows them (docs/design-v2.md), for screen readers. */
export const colorNames: Record<CardColor, string> = {
  "card-1": "Azul", "card-2": "Naranja", "card-3": "Lila", "card-4": "Turquesa", "card-5": "Rosa", "card-6": "Gris",
};

const rateInput = (value: string) => new Decimal(value).times(100).toFixed().replace(".", ",");

/**
 * Starting values of the card form (plan 53). A new card starts with empty fields and their examples (an empty field is
 * not a zero, D66) and the first color no active card uses; an existing one shows its values in Colombian format.
 */
export function cardFormDefaults(card: CardRecord | null, usedColors: CardColor[]): CardInput {
  if (!card) {
    return {
      name: "", bank: "", network: "Visa", last4: "", creditLimit: "", advanceFee: "", handlingFee: "", cutoffDay: "", paymentDay: "",
      purchaseRateEa: "", advanceRateEa: "", amortizationMethod: "fixed_principal", interestMode: "per_installment", usdDefaultInstallments: "",
      paymentAllocationRule: "bancolombia_priority", color: CARD_COLORS.find((color) => !usedColors.includes(color)) ?? CARD_COLORS[0],
    };
  }
  return {
    name: card.name, bank: card.bank, network: card.network as CardInput["network"], last4: card.last4,
    creditLimit: formatAmountInput(card.creditLimit), advanceFee: formatAmountInput(card.advanceFee), handlingFee: formatAmountInput(card.handlingFee),
    cutoffDay: card.cutoffDay, paymentDay: card.paymentDay, purchaseRateEa: rateInput(card.purchaseRateEa), advanceRateEa: rateInput(card.advanceRateEa),
    amortizationMethod: card.amortizationMethod, interestMode: card.interestMode, usdDefaultInstallments: card.usdDefaultInstallments,
    paymentAllocationRule: card.paymentAllocationRule, color: card.color,
  };
}

/** Optional costs left empty are no cost, and empty installments in dollars are the default single one. */
export function cardFormInput(values: CardInput): CardInput {
  const blank = (value: unknown) => value === undefined || value === null || String(value).trim() === "";
  return {
    ...values,
    advanceFee: blank(values.advanceFee) ? "0" : values.advanceFee,
    handlingFee: blank(values.handlingFee) ? "0" : values.handlingFee,
    usdDefaultInstallments: blank(values.usdDefaultInstallments) ? 1 : values.usdDefaultInstallments,
  };
}

/**
 * Help that appears only when the field that motivates it changes (plan 53): new cutoff or payment days only affect new
 * movements (D10) and new rates do not change existing installments (F1).
 */
export function cardFormHints(card: CardRecord | null, values: Pick<CardInput, "cutoffDay" | "paymentDay" | "purchaseRateEa" | "advanceRateEa">): { cycle: string | null; rates: string | null } {
  if (!card) return { cycle: null, rates: null };
  const changed = (value: unknown, original: string) => String(value ?? "").trim() !== original;
  const cutoff = changed(values.cutoffDay, String(card.cutoffDay));
  const payment = changed(values.paymentDay, String(card.paymentDay));
  const rates = changed(values.purchaseRateEa, rateInput(card.purchaseRateEa)) || changed(values.advanceRateEa, rateInput(card.advanceRateEa));
  return {
    cycle: cutoff ? "El corte nuevo solo afecta movimientos nuevos" : payment ? "El día de pago nuevo solo afecta movimientos nuevos" : null,
    rates: rates ? "Las tasas nuevas no cambian cuotas existentes" : null,
  };
}

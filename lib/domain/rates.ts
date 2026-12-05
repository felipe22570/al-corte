import Decimal from "decimal.js";

const HighPrecisionDecimal = Decimal.clone({ precision: 40 });
/** The 40-digit power is the costliest step of a projection; a pure result per rate is safe to keep (simulations, step 57). */
const monthlyRates = new Map<string, Decimal>();

export function monthlyRateFromEA(annualRateEa: Decimal): Decimal {
  if (annualRateEa.lt(0)) throw new Error("La tasa anual no puede ser negativa");
  if (annualRateEa.isZero()) return new Decimal(0);
  const key = annualRateEa.toString();
  let rate = monthlyRates.get(key);
  if (!rate) {
    rate = new Decimal(new HighPrecisionDecimal(key).plus(1).pow(new HighPrecisionDecimal(1).div(12)).minus(1).toString());
    monthlyRates.set(key, rate);
  }
  return rate;
}

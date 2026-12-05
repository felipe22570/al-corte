import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { buildMonths, projectStatements, type MonthStatement } from "../months";
import { projectionInputOf } from "../scenarios";
import { ASSISTANT_TODAY, assistantAccount } from "./fixtures/assistant-account";

const money = (value: Decimal | undefined) => (value ?? new Decimal(0)).toFixed(2);

/** What the screens show for the fictitious account, in a compact text form: recorded before the scenario engine (step 57). */
function digest(fxRate?: null) {
  const projection = projectStatements(projectionInputOf(assistantAccount(fxRate === null ? { fxRate: null } : {})));
  const statement = (item: MonthStatement) => {
    const charges = [...item.charges ?? []].sort((a, b) => a.id.localeCompare(b.id))
      .map((charge) => `${charge.id}=${charge.concept}:${money(charge.amount ?? charge.amountCop ?? undefined)}${charge.currency === "USD" ? "USD" : ""}${charge.amountCop === null ? "?" : ""}${charge.estimated ? "~" : ""}`);
    return `  ${item.cardId} ${item.cutoffDate}->${item.dueDate} ${item.origin} paid=${item.paidAt ?? "-"} cop=${money(item.recordedTotal)}+${money(item.projectedTotal)} usd=${money(item.recordedUsd)}+${money(item.projectedUsd)} eq=${money(item.usdEquivalentCop)} debt=${item.debt ? `${money(item.debt.COP)}/${money(item.debt.USD)}` : "-"} unconverted=${item.unconvertedCharges.length}\n    ${charges.join(" ")}`;
  };
  const months = buildMonths(projection.statements, ASSISTANT_TODAY).map((month) => [
    `${month.month} ${month.kind} ${month.status} total=${money(month.total)} billed=${money(month.billed)} open=${money(month.openRecorded)} projected=${money(month.projected)} pending=${money(month.pendingConfirmation)} usd=${money(month.totalUsd)} eq=${money(month.usdEquivalentCop)} complete=${month.complete}`,
    ...[...month.statements].sort((a, b) => `${a.cardId}${a.cutoffDate}`.localeCompare(`${b.cardId}${b.cutoffDate}`)).map(statement),
  ].join("\n"));
  return `later=${projection.hasLaterCommitments}\n${months.join("\n")}`;
}

describe("pantallas sobre la cuenta ficticia (regresión del paso 57)", () => {
  it("conserva los meses, extractos y cargos con TRM", () => {
    expect(digest()).toMatchSnapshot();
  });

  it("conserva los meses, extractos y cargos sin TRM", () => {
    expect(digest(null)).toMatchSnapshot();
  });
});

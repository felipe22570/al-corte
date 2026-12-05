# Paso 58 — Consultar y Simular

- **Hito PRD:** H14 (parte 2 de 8)
- **Estado:** ✅ Terminado
- **Inicio:** 2026-12-05
- **Fin:** 2026-12-05
- **Commit:** 9625c81
- **Depende de:** 57
- **Decisiones aplicables (decididas, ver README):** D67, D70–D75, D83, D85

## Objetivo

Las dos herramientas de lectura del asistente, con contrato fijo, límites y paridad con las pantallas. Ninguna escribe datos.

## Contenido

**Ubicación y forma**

- [x] `lib/assistant/` solo de servidor (`import "server-only"`): esquemas Zod de entrada y salida, ejecutores y formato de salida. Los esquemas de entrada se envían con `strict: true`.
- [x] Los ejecutores reciben una fuente de datos (`AssistantDataSource`) con una implementación de Supabase y otra en memoria sobre la cuenta ficticia del paso 57, que usan las evals del paso 60.
- [x] Dinero siempre como texto decimal más `display` con `lib/format.ts` (`$1.284.500`, `US$ 15,99`); nunca números JSON. Fechas `YYYY-MM-DD` con su `display` corto.
- [x] Cada resultado lleva un `resultId` del turno, que usan Calcular y Graficar.
- [x] Errores como `tool_result` con `is_error`: `code` (`invalid_filter`, `unknown_id`, `too_many_groups`, `range_out_of_data`, `invalid_fact`) y mensaje en español. El ciclo admite dos reintentos por herramienta en cada turno (paso 59).
- [x] Tarjetas por nombre y últimos 4 dígitos; sin la nota de los movimientos (D83) ni borradores (D85).

**Consultar**

```
in:  { dataset: "movements" | "charges" | "statements" | "months" | "plans" | "cards" | "subscriptions" | "payments",
       filters?: { from?, to?: IsoDate; paymentMonthFrom?, paymentMonthTo?: "YYYY-MM"; cardIds?, categoryIds? (incluye "none");
                   merchant?: texto, comparado por nombre normalizado; types?; currency?; origin?: "real" | "projected"; status? },
       groupBy?: hasta 2 de "purchaseMonth" | "paymentMonth" | "card" | "category" | "merchant" | "type" | "concept" | "currency",
       metrics?: "sum" | "count" | "avg" | "min" | "max" | "median",
       sort?: { by: "value" | "date" | "key", dir: "asc" | "desc" },
       limit?: filas 50 por defecto (máximo 200); grupos hasta 120 }
out: { resultId, dataset, criterion: "purchase_date_D5" | "payment_month_R7" | "snapshot_today", asOf, dataStart,
       filtersResolved (con nombres), groups?: [{ key, COP?: { sum, sumDisplay, count, … }, USD?: { … } }],
       rows?, totalRows, truncated, notes[] }
```

- [x] `movements`: movimientos confirmados por fecha de compra con su valor completo (D5).
- [x] `charges`: cargos por mes de pago (R7) desde `projectStatements`: cuotas, cargos de una cuota, intereses reales y estimados, suscripciones cobradas y previstas, con `origin` y `estimated`. `MonthCharge` gana `transactionId` y comercio para agrupar por comercio.
- [x] `statements`: por extracto y moneda, corte, fecha límite, mes de pago, estado (D65), pago mínimo, deuda total, estimado, valores del banco y marcas de pagado y conciliado.
- [x] `months`: resúmenes de `buildMonths` (historial y 12 meses).
- [x] `plans`: compras y avances a cuotas, en curso y terminados: cuota actual y total, valor de la cuota, saldo, último corte, fecha límite y mes de pago de la última cuota, tasa e intereses estimados (R11).
- [x] `cards`, `subscriptions` (próximo cobro, costo por moneda, cuotas de las diferidas) y `payments` (extracto cubierto, tipo, valor, abonos y su efecto).
- [x] Pesos y dólares nunca se suman: cada grupo trae sus monedas por separado (D33). `dataStart` es el primer dato registrado, para responder "no hay datos" en lugar de cero.
- [x] Lo que falte en `lib/queries` se agrega ahí: filtros por rango y varias tarjetas o categorías en movimientos, listado de todos los extractos, `advance_rate_ea` y `advance_fee` en `loadCardDetails`, y carga de todas las compras a cuotas como `PaymentTarget` en lote (hoy `loadPlanTarget` carga una).

**Simular**

```
in:  { scenarios: 1 a 3 × { name, facts: Fact[] (hasta 10) },
       horizon?: { untilMonth?: "YYYY-MM" },            // automático y con tope de 72 meses (D70)
       options?: { rateEa?: [{ cardId, rateEa }], fxRate?, paymentPolicy?: "minimum" | "total" | "none", includeHabitual?: boolean },
       detail?: "summary" | "monthly", assumptions: string[] }
Fact = purchase           { cardId, date, amount, currency, installments 1–36, interestFree? }
     | cash_advance       { cardId, date, amount, installments, fee? }
     | payment            { cardId, cutoffDate, currency, kind: "minimum" | "total" | "other", amount?, date, effect? }
     | prepayment         { transactionId, amount, date, effect }
     | subscription_new   { cardId, amount, currency, frequency, billingDay, startDate, installments? }
     | subscription_stop  { subscriptionId, from, mode: "pause" | "cancel" }
     | installment_change { transactionId, remaining 1–36, date }
out: { resultId, asOf, horizonEnd, engineAssumptions[],
       baseline y scenarios[]: { months: [{ paymentMonth, byCard: [{ cardId, minimum{COP,USD}, debtAfterCutoff{COP,USD},
                  availableAfterPayment, estimatedInterest{COP,USD}, estimated }], total{COP,USD}, diffVsToday{COP,USD} }],
                  keyDates, interestDelta{COP,USD}, warnings[] } }
```

- [x] `detail: "summary"` devuelve solo los meses que cambian; `monthly`, todos hasta el horizonte.
- [x] Carga todos los extractos y cargos reales (sin la ventana de 12 meses de `loadMonthOverview`) y llama al motor del paso 57.
- [x] `assumptions` del modelo y `engineAssumptions` del motor se devuelven para "Supuse" (D78).

## Pruebas

- [x] Esquemas: entradas inválidas, límites de filas, grupos y hechos, y errores con su código.
- [x] Paridad con Supabase local y datos ficticios (`AL_CORTE_LOCAL_DB_TEST=1`): `months` igual a `loadMonthOverview`; `statements` igual a `loadStatementBalances`; `plans` igual a `loadInstallmentPurchasesByCard`; "Hoy" de Simular con el mismo cupo que `card_balances` y la misma deuda que `statement_currency_totals`.
- [x] Consultar por mes de compra y por mes de pago sobre la misma compra a cuotas da cifras distintas y lo dice en `criterion`.
- [x] Ningún resultado suma pesos y dólares; ninguna salida incluye notas ni borradores.
- [x] Fuente en memoria y fuente de Supabase dan el mismo resultado para la cuenta ficticia.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
supabase db reset && supabase test db
```

## Criterios de terminado

- Commit: `feat: add read-only assistant tools`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-12-05 — Implementado sin migraciones ni dependencias nuevas. `lib/assistant/` (solo servidor): `account.ts` (foto de la cuenta y fuente en memoria), `consult.ts`, `simulate.ts`, `present.ts` (dinero en texto con `display`, fechas, meses y etiquetas), `session.ts` (sesión del turno con `resultId` y `ToolError`) y `tools.ts` (definiciones con `strict: true` y ejecución con `is_error`). Las herramientas se llaman `consultar` y `simular`. Fuente de Supabase en `lib/queries/assistant-account.ts`.
- 2026-12-05 — Diferencias con el contrato del plan, a revisar en el paso 59:
  - La cuenta se lee completa una vez por turno (`loadAssistantAccount`) y los filtros se aplican en memoria, en lugar de extender cada cargador de `lib/queries`.
  - `MonthCharge` gana `transactionId`; el comercio lo resuelve la herramienta.
  - `payments` usa el criterio nuevo `payment_date`.
  - En Simular: montos y TRM como texto decimal; tasas como `purchaseRateEaPercent` y `advanceRateEaPercent` (porcentaje E.A.); `installments` opcional en compras, con el valor por defecto del motor declarado en "Supuse"; `subscription_new` admite `billingDay`.
  - Todos los escenarios comparten el horizonte más largo, para compararse mes a mes.
  - Cada tarjeta y mes da `interest` (real más estimado) y `diffVsToday` por tarjeta.
- 2026-12-05 — Decisiones menores: `movements` sin filtro de tipo cuenta compras, avances y devoluciones (D5), con las devoluciones restando. El filtro de comercio busca el texto dentro del nombre normalizado. `months` y `cards` solo listan filas (sin agrupar ni métricas). `charges` excluye los pagos. Los grupos se ordenan por clave por defecto. Un filtro o una agrupación que no aplica a un conjunto da `invalid_filter`, nunca se ignora.
- 2026-12-05 — Motor: `ScenarioOptions.untilMonth` (horizonte pedido, con tope de 72 meses) y `billingDay` en `new_subscription`, con pruebas.
- 2026-12-05 — Paridad con Supabase local (`assistant-account-local.integration.test.ts`): la cuenta ficticia se guarda con UUID y una nota privada. Consultar (8 conjuntos) y Simular dan lo mismo desde Supabase que desde memoria. Meses iguales a `loadMonthOverview`; extractos cortados iguales a `loadStatementBalances` con la estimación R8; deuda de "Hoy" igual a `statement_currency_totals`; compras en curso iguales a `loadInstallmentPurchasesByCard`; cupo igual a `card_balances` en la fecha real. La nota no sale. Hallazgo: la base guarda las tasas E.A. con 6 decimales (`numeric(9,6)`). La cuenta ficticia usa tasas exactas (2 % mensual), así que la comparación usa la cuenta con las tasas redondeadas como las guarda la base.
- 2026-12-05 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm test:coverage` en verde, también con `AL_CORTE_LOCAL_DB_TEST=1` (982 pruebas; dominio al 100 %). `supabase test db` en verde. No se corrió `supabase db reset`: el paso no tiene migraciones y borraría los datos del recorrido del paso 55 en la base local. Por esos datos fallaba `140-payments-prepayments.test.sql`, que leía `cards` sin filtrar; ahora filtra por la tarjeta de la prueba. `usage-local.integration.test.ts` pasa a 15 s, como las demás de integración: con cobertura y todo en paralelo superaba los 5 s.

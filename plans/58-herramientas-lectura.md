# Paso 58 — Consultar y Simular

- **Hito PRD:** H14 (parte 2 de 8)
- **Estado:** ⬜ Pendiente
- **Inicio:**
- **Fin:**
- **Commit:**
- **Depende de:** 57
- **Decisiones aplicables (decididas, ver README):** D67, D70–D75, D83, D85

## Objetivo

Las dos herramientas de lectura del asistente, con contrato fijo, límites y paridad con las pantallas. Ninguna escribe datos.

## Contenido

**Ubicación y forma**

- [ ] `lib/assistant/` solo de servidor (`import "server-only"`): esquemas Zod de entrada y salida, ejecutores y formato de salida. Los esquemas de entrada se envían con `strict: true`.
- [ ] Los ejecutores reciben una fuente de datos (`AssistantDataSource`) con una implementación de Supabase y otra en memoria sobre la cuenta ficticia del paso 57, que usan las evals del paso 60.
- [ ] Dinero siempre como texto decimal más `display` con `lib/format.ts` (`$1.284.500`, `US$ 15,99`); nunca números JSON. Fechas `YYYY-MM-DD` con su `display` corto.
- [ ] Cada resultado lleva un `resultId` del turno, que usan Calcular y Graficar.
- [ ] Errores como `tool_result` con `is_error`: `code` (`invalid_filter`, `unknown_id`, `too_many_groups`, `range_out_of_data`, `invalid_fact`) y mensaje en español. El ciclo admite dos reintentos por herramienta en cada turno (paso 59).
- [ ] Tarjetas por nombre y últimos 4 dígitos; sin la nota de los movimientos (D83) ni borradores (D85).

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

- [ ] `movements`: movimientos confirmados por fecha de compra con su valor completo (D5).
- [ ] `charges`: cargos por mes de pago (R7) desde `projectStatements`: cuotas, cargos de una cuota, intereses reales y estimados, suscripciones cobradas y previstas, con `origin` y `estimated`. `MonthCharge` gana `transactionId` y comercio para agrupar por comercio.
- [ ] `statements`: por extracto y moneda, corte, fecha límite, mes de pago, estado (D65), pago mínimo, deuda total, estimado, valores del banco y marcas de pagado y conciliado.
- [ ] `months`: resúmenes de `buildMonths` (historial y 12 meses).
- [ ] `plans`: compras y avances a cuotas, en curso y terminados: cuota actual y total, valor de la cuota, saldo, último corte, fecha límite y mes de pago de la última cuota, tasa e intereses estimados (R11).
- [ ] `cards`, `subscriptions` (próximo cobro, costo por moneda, cuotas de las diferidas) y `payments` (extracto cubierto, tipo, valor, abonos y su efecto).
- [ ] Pesos y dólares nunca se suman: cada grupo trae sus monedas por separado (D33). `dataStart` es el primer dato registrado, para responder "no hay datos" en lugar de cero.
- [ ] Lo que falte en `lib/queries` se agrega ahí: filtros por rango y varias tarjetas o categorías en movimientos, listado de todos los extractos, `advance_rate_ea` y `advance_fee` en `loadCardDetails`, y carga de todas las compras a cuotas como `PaymentTarget` en lote (hoy `loadPlanTarget` carga una).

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

- [ ] `detail: "summary"` devuelve solo los meses que cambian; `monthly`, todos hasta el horizonte.
- [ ] Carga todos los extractos y cargos reales (sin la ventana de 12 meses de `loadMonthOverview`) y llama al motor del paso 57.
- [ ] `assumptions` del modelo y `engineAssumptions` del motor se devuelven para "Supuse" (D78).

## Pruebas

- [ ] Esquemas: entradas inválidas, límites de filas, grupos y hechos, y errores con su código.
- [ ] Paridad con Supabase local y datos ficticios (`AL_CORTE_LOCAL_DB_TEST=1`): `months` igual a `loadMonthOverview`; `statements` igual a `loadStatementBalances`; `plans` igual a `loadInstallmentPurchasesByCard`; "Hoy" de Simular con el mismo cupo que `card_balances` y la misma deuda que `statement_currency_totals`.
- [ ] Consultar por mes de compra y por mes de pago sobre la misma compra a cuotas da cifras distintas y lo dice en `criterion`.
- [ ] Ningún resultado suma pesos y dólares; ninguna salida incluye notas ni borradores.
- [ ] Fuente en memoria y fuente de Supabase dan el mismo resultado para la cuenta ficticia.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
supabase db reset && supabase test db
```

## Criterios de terminado

- Commit: `feat: add read-only assistant tools`.

## Notas de progreso

<!-- Fecha — nota -->

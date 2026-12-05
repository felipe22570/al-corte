# Paso 57 — Motor de escenarios y datos de evaluación

- **Hito PRD:** H14 (parte 1 de 8)
- **Estado:** ✅ Terminado
- **Inicio:** 2026-12-05
- **Fin:** 2026-12-05
- **Commit:** d7ba1b7
- **Depende de:** 45 y 56 cerrados (H12 y H13 cerrados y congelamiento D59 levantado)
- **Decisiones aplicables (decididas, ver README):** D70–D75, D87

## Objetivo

Poder simular hechos hipotéticos sin tocar la base, con el mismo motor que usan las pantallas, y dejar listos desde el principio los datos ficticios y las respuestas esperadas con que se evaluará el asistente. Este paso no entrega nada visible.

## Situación de partida (verificada el 30 de noviembre de 2026)

`projectStatements` (`lib/domain/months.ts:235`) es pura, pero no acepta hechos hipotéticos tal como está:

- Agrupa los cargos por `statementId` de extractos guardados (`months.ts:239-251`) y solo recorre esos extractos (`months.ts:269`): un cargo en un extracto que aún no existe se pierde en silencio.
- El horizonte de 12 meses está fijo en `months.ts:236-238`, `297`, `305` y `308`.
- Los intereses estimados de extractos virtuales en `on_balance` solo se calculan para suscripciones diferidas (`months.ts:323-377`).
- Pagos, abonos y cambios de cuotas viven en `buildPaymentPlan`, `applyPrepayment` (`payments.ts`) y `changeInstallments` (`installment-changes.ts`), que operan sobre `PaymentTarget`; `paymentDateError` rechaza fechas futuras.
- La deuda total solo existe para extractos reales (vista `statement_currency_totals`) y el cupo solo en SQL (vista `card_balances`, D2 y D52). `availableCredit` de `totals.ts:33` es la fórmula anterior, sin dólares.
- `chargeDatesBetween` (`subscriptions.ts:16`) no admite pausar o cancelar desde una fecha.

## Contenido

**Cambios compatibles en `lib/domain/months.ts`**

- [x] `ProjectionInput.horizonMonths` (12 por defecto). `availablePaymentMonths`, `isWithinMonthProjectionWindow` y las pantallas siguen en 12 (D21); solo la simulación lo amplía (D70).
- [x] Cargos asignados por `(cardId, cutoffDate)` además de por `statementId`: si el extracto no existe, se crea virtual con `getStatement`, igual que hoy con suscripciones y manejo.
- [x] Estimación de intereses en `on_balance` para cuotas proyectadas de cualquier origen (no solo suscripciones diferidas), sin duplicar el interés real registrado (D32).
- [x] Suscripciones con fecha de pausa o cancelación opcional (`stopFrom`), solo usada por escenarios.
- [x] Las pantallas no cambian: prueba de regresión con las salidas actuales de `loadMonthOverview` y `loadMonthDetail` sobre los mismos datos.

**Motor de escenarios (`lib/domain/scenarios.ts`, puro)**

- [x] Entrada: tarjetas (con tasas de compra y avance, comisión de avance, modo de intereses, cupo), extractos reales, compras y avances a cuotas como `PaymentTarget` (condiciones, filas y abonos), cargos de una cuota, suscripciones, TRM y hoy.
- [x] La situación "Hoy" es el motor sin hechos. Debe dar los mismos meses que las pantallas en sus 12 meses, la misma deuda que `statement_currency_totals` y el mismo cupo que `card_balances` (la paridad con la base se prueba en el paso 58).
- [x] Hechos admitidos, aplicados en orden de fecha con las funciones existentes:
    - compra (`buildTransactionPlan`) y avance con su comisión (`buildCashAdvance`, D41);
    - pago de un extracto: mínimo, total u otro valor, con su efecto (`buildPaymentPlan`, sin `paymentDateError`; el mínimo de un extracto virtual sale de la proyección);
    - abono dirigido a una compra (`applyPrepayment`);
    - suscripción nueva, pausa o cancelación desde una fecha;
    - cambio de cuotas restantes (`changeInstallments`, D40 y D50).
- [x] Validaciones con mensaje en español: tarjeta activa, cuotas de 1 a 36 (D15), abono no mayor que el saldo, pago solo de un extracto ya cortado a la fecha del pago, fecha del hecho desde el inicio del periodo abierto de su tarjeta (D71).
- [x] Política de pago supuesta para los extractos sin marcar y los futuros (D72): `minimum` (por defecto), `total` o `none`, aplicada el día límite.
- [x] Opciones: tasa E.A. por tarjeta para los hechos hipotéticos y para los intereses estimados sobre saldo de extractos futuros, sin tocar las cuotas guardadas (D74); TRM distinta, que solo cambia equivalentes COP y la valoración del cupo.
- [x] Horizonte automático: el mayor entre 12 meses y el último mes con cuotas de lo simulado, con tope de 72 meses (D70).
- [x] Salida por mes de pago, tarjeta y moneda: pago mínimo, deuda total después del corte, cupo disponible después del pago (valoración D52, copiada en TypeScript, D73), intereses estimados y si la cifra es estimada; total por moneda sin sumar pesos y dólares (D33); diferencia frente a "Hoy"; fechas clave (primer mes afectado, último mes con cuotas de lo simulado, mes sin deuda) y diferencia de intereses por moneda. Supuestos del motor en una lista (TRM usada, política de pago, orden de abono "Supuesto" de D38).

**Gasto habitual (`lib/domain/habitual-spending.ts`, puro, D75)**

- [x] Por tarjeta: mediana de los cargos que la proyección no conoce (compras de una cuota, avances de una cuota y sus comisiones) en los últimos 6 extractos cortados, con rango mínimo–máximo. Con menos de 3 extractos cortados: "Sin datos suficientes".
- [x] Por categoría (mes de compra, D5): mediana y rango, solo como desglose; categorías con menos de 3 meses, "Sin datos suficientes".
- [x] En un escenario con gasto habitual: cada extracto futuro sin cortar suma la mediana de su tarjeta como cargo estimado aparte; el extracto abierto suma lo que falte hasta la mediana (nunca negativo). Nunca entra a las pantallas (D20).

**Datos y respuestas esperadas para las evals (D87)**

- [x] Cuenta ficticia en `lib/domain/__tests__/fixtures/assistant-account.ts`: una tarjeta `on_balance` con corte 15 y pago 2, otra `per_installment` con corte 31 y pago 5, compras a cuotas (una en curso), una compra en dólares a 36 cuotas, avance con comisión, suscripciones (una diferida, una anual), pagos, un abono y una tarjeta archivada con saldo. Sin datos del dueño.
- [x] `lib/ai/evals/fixtures/assistant.json`: preguntas con su respuesta esperada calculada a mano sobre esa cuenta, usadas aquí como pruebas del motor y en el paso 60 como evals del agente. Incluye al menos los casos de "Pruebas".

## Pruebas

- [x] Compra de $2.400.000 a 12 cuotas el 10 de febrero en la tarjeta con corte 15: febrero no cambia; entra al extracto del 15 de febrero, pagadero el 2 de marzo. En `on_balance` marzo sube solo el capital ($200.000) y el interés aparece desde el extracto siguiente; en `per_installment` marzo sube capital más interés.
- [x] Compra el día del corte y un día después; corte 31 en febrero y en meses de 30 días.
- [x] 6 frente a 12 cuotas: Σ capital = P en ambos; diferencia de intereses igual a la de `estimatedInterest` (R11).
- [x] Abono con reducir plazo y con reducir cuota; pago total que liquida las cuotas futuras; pago mínimo que no cambia el plan.
- [x] Cambio de cuotas restantes con plan efectivo de más de 36 cuotas.
- [x] Suscripción nueva, pausada y cancelada desde una fecha; diferida a 36 cuotas que acumula una cuota por cobro.
- [x] Dólares: deuda y pago mínimo en USD aparte; sin TRM, solo falta el equivalente COP.
- [x] Horizonte: compra a 36 cuotas en el mes 30 llega al mes 66; nada pasa de 72 meses.
- [x] "Hoy" sin hechos igual a las pantallas en los 12 meses; políticas `minimum`, `total` y `none` sobre la deuda y el cupo.
- [x] Rechazos: fecha en un extracto ya cortado, tarjeta archivada, 37 cuotas, abono mayor que el saldo.
- [x] Gasto habitual: con 2 extractos da "Sin datos suficientes"; con 6, mediana y rango; una compra excepcional no mueve la mediana; extracto abierto ya por encima de la mediana no suma nada.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
```

- [x] Cobertura de `lib/domain/` al 100 %.
- [x] Las pruebas existentes de meses y de pantallas pasan sin cambios.

## Criterios de terminado

- Commit: `feat: add scenario engine for simulations`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-12-05 — Implementado sin migraciones ni dependencias nuevas. `months.ts`: `horizonMonths`, `projectedCharges` y `projectedBases` por tarjeta y corte, `stopFrom` y la proyección de suscripciones extraída a `subscriptionChargePlans` y `subscriptionProjectedCharges`, que usan las pantallas y el motor. Antes de tocarlo se grabó `months-regression.test.ts` (salida de `projectStatements` y `buildMonths` sobre la cuenta ficticia, con y sin TRM), que sigue igual. Las pruebas de `lib/queries` pasan sin cambios.
- 2026-12-05 — Decisiones menores aprobadas con el plan: (1) el cupo de un mes es el del día límite después del pago supuesto, con los cargos reales, previstos e hipotéticos hasta ese día y los intereses estimados y el manejo de los extractos ya cortados; (2) la política no paga extractos vencidos antes de hoy ni marcados; los vencidos quedan en "Supuse" con "sin intereses de mora"; (3) el mínimo que paga la política es `pendingMinimum` (valor del banco si existe, menos lo pagado).
- 2026-12-05 — Otras decisiones de implementación: los cobros previstos de suscripciones se registran en el motor en su fecha, como el cron, para que el pago total también liquide las diferidas y para que entren en la deuda y el cupo. Los avances usan `buildTransactionPlan` y no `buildCashAdvance`, que no aplica intereses sobre saldo; por ahora solo en pesos. Un abono hipotético se suma al pago mínimo y no lo cubre ("Supuse"). Pausar y cancelar tienen el mismo efecto. "Hoy" corre con la misma política y el mismo gasto habitual que el escenario, para que las diferencias muestren solo los hechos. El horizonte se calcula desde los hechos, porque los pagos solo acortan los planes. "Último mes con cuotas de lo simulado" se recorta al horizonte y lleva `simulatedInstallmentsAfterHorizon`, porque una suscripción diferida recurrente nunca termina. Las bases de abonos reales no usan la tasa del escenario: solo afectan el periodo abierto.
- 2026-12-05 — Gasto habitual: excluye los cobros de suscripciones, que ya están proyectados. En la simulación entra en el mínimo, la deuda y el cupo, y se informa aparte (`habitual`). Por categoría: últimos 6 meses calendario completos desde el primer mes con datos, en pesos (D5), con ceros en los meses sin gasto.
- 2026-12-05 — Rendimiento: `monthlyRateFromEA` guarda sus resultados (función pura; era el 90 % del tiempo), y cada pago supuesto proyecta solo su tarjeta hasta su mes. Una compra a 36 cuotas en el mes 30 (66 meses) baja de 26 s a 1,8 s con la política de mínimo.
- 2026-12-05 — Cambios de apoyo: `buildTransactionPlan` expone `rows`; `months.ts` exporta `SavedStatement`, `PrepaymentBasis`, `chargeCurrency` y `chargeAmountIn`; la cobertura excluye `lib/domain/__tests__/**` (cuenta ficticia y ayudantes).
- 2026-12-05 — Hallazgo para decidir aparte: `card_balances` suma la cuota de manejo de todos los extractos creados, también los futuros que crean las cuotas. Una compra a 36 cuotas crea 36 extractos con su manejo, así que el cupo de las pantallas ya descuenta manejo futuro; en la cuenta ficticia son $750.000. El motor copia la vista (D73) y hereda el comportamiento.
- 2026-12-05 — `lib/ai/evals/fixtures/assistant.json`: 15 preguntas (13 con cifras calculadas a mano, una de escritura y una de instrucción en la pregunta). `assistant-evals.test.ts` las compara con el motor y todas coincidieron.
- 2026-12-05 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (892 pruebas) y `pnpm test:coverage` (dominio al 100 % en las cuatro métricas) en verde. No se corrieron las pruebas de integración con Supabase local (`AL_CORTE_LOCAL_DB_TEST`) porque Docker no está activo; el paso no tiene migraciones.

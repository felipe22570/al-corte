# Paso 50 — Registrar pago y Conciliar

- **Hito PRD:** H13 (parte 5 de 11)
- **Estado:** ✅ Terminado y verificado
- **Inicio:** 2026-11-28
- **Fin:** 2026-11-28
- **Commit:** 771be51
- **Depende de:** 49
- **Decisiones aplicables (decididas, ver README):** D37, D38, D39, D56, D66

## Objetivo

Los dos flujos del extracto, ahora como páginas propias.

## Pantallas

| Ruta | Mockup | Notas |
| --- | --- | --- |
| `/v2/tarjetas/[id]/extractos/[cutoff]/pago` | `registrar-pago.html, registrar-pago-dolares.html` | Mínimo, total u otro valor; reparto del abono editable con sus supuestos marcados; en dólares, "Pagué con pesos". |
| `/v2/tarjetas/[id]/extractos/[cutoff]/conciliar` | `conciliar.html` | Al Corte frente al banco, tasa y saldo por compra. |

## Contenido

- Reutilizan las acciones existentes de pagos, abonos y cierre mensual; no cambia ninguna regla (R9, D39).
- Pago: selector de moneda, tres opciones con su valor, indicador "Cubre el mínimo", efecto del abono (reducir plazo o cuota) y resultado por compra, con los supuestos marcados. Solo extractos ya cortados.
- El efecto del abono (reducir plazo por defecto o reducir cuota) se elige en cada pago; la tarjeta no guarda uno.
- Pago en dólares con pesos (D56): se escriben los pesos debitados; la tasa del banco se calcula y se muestra como texto.
- Conciliar: una fila por valor con su resultado ("Cuadra" o la diferencia), intereses estimados reemplazados por el valor del banco, saldo por compra opcional, tasa vigente y "Guardar sin conciliar" como acción secundaria.
- Las explicaciones de cálculo que hoy son notas pasan a `InfoTip`.

### Diferencias con los mockups

Los HTML de `docs/mockups/v2/` no se corrigen. Esta lista manda sobre ellos: lo dibujado que la app no hace no se implementa, y lo que la app hace aunque no esté dibujado se conserva (D59, D66).

| Mockup | Qué cambia al implementar |
| --- | --- |
| `registrar-pago-dolares.html` | "Tasa del banco" no es un campo: es texto calculado a partir de los pesos debitados (`components/statement-payment-form.tsx`). Se quita "Diferencia cambiaria" del formulario; se ve en el extracto. |
| `conciliar.html` | "Intereses de mora": "—" en Al Corte, campo del banco vacío con ejemplo y sin resultado hasta que se escriba un valor (D66: un campo vacío no es un cero). Los intereses de Al Corte llevan "Estimado" cuando aún no hay intereses del banco; que todo diga "Cuadra" solo es posible después de importar el extracto. El saldo por compra muestra "Cuadra" o la diferencia, no "Pasa de 36 a 33 cuotas" (calcularlo exigiría una vista previa nueva en el servidor). |

### Sin dibujar

Existe hoy y se conserva con los mismos componentes:

- La página de Conciliar cuando el extracto ya está conciliado, con "Reabrir" (dibujado en `extracto-pagado.html`).

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```


## Criterios de terminado

- Cada pantalla coincide con su mockup a 1440 px, salvo lo indicado en "Diferencias con los mockups" y "Sin dibujar" de este paso, funciona a 360 px sin scroll horizontal y usa datos reales.
- `git diff --stat` no muestra cambios en `app/(app)`, `app/(auth)`, `components/` (fuera de `components/v2`) ni `app/globals.css`.
- Verificaciones en verde.
- Commit: `feat: add v2 payment and reconciliation pages`.

## Notas de progreso

- 2026-11-28 — Plan aprobado con las cuatro recomendaciones: la vista previa del pago agrega a cada compra las cuotas del plan, facturadas y por facturar ("Cuota 1 de 2", "De 23 a 18 cuotas"), sin cambiar reglas; en Conciliar, los intereses comparan solo los corrientes, la mora muestra "—" y no tiene resultado hasta escribir un valor (0 cuadra), y el pago mínimo y la deuda de Al Corte se muestran ajustados con lo escrito; el saldo por compra muestra la diferencia en vez de "Pasa de 36 a 33 cuotas"; un solo "Guardar conciliación" guarda cada moneda en orden, con la tasa en la primera, y si falla una lo dice.
- 2026-11-28 — Datos: `previewPayment` agrega a cada compra `plan` (cuotas del plan efectivo, facturadas a la fecha del pago y por facturar); la interfaz actual lo ignora. Nuevo `lib/queries/statement-forms.ts` con `loadPaymentPage` y `loadReconcilePage` (tarjeta, extracto, si cortó, monedas visibles y marcas de conciliación; Conciliar agrega `loadCloseContext` por moneda), probado contra la base local en `page-loaders-local`.
- 2026-11-28 — Pantallas en `components/v2/payments/`: `PaymentForm` (selector de moneda con `SegmentedLinks` y `?moneda=usd`, `PaymentOption`, Valor solo con "Otro valor", Fecha entre el día siguiente al corte y hoy, "Pagué con pesos" con la tasa del banco como texto), `PrepaymentTable` (Compra, Saldo, Abono, Queda, efecto por pago, "Supuesto" con `InfoTip`), `ReconcileForm` (Al Corte, Banco y Resultado por moneda, tasa con su equivalente, saldo por compra con "Ver las N compras") y `StatementFormPage` (ruta, título y el vacío "Corta el 15 dic · Podrás registrar pagos cuando corte" mientras el extracto está abierto). La lógica de presentación vive en `payment-model.ts`, con pruebas. Guardar vuelve al Extracto; un error se queda en la página.
- 2026-11-28 — Decisiones de forma: Registrar pago usa el ancho de formulario y Conciliar el de contenido, como sus mockups. En celular las opciones de pago pasan a filas compactas y las dos tablas pliegan Al Corte o Saldo bajo el concepto, y el resultado o lo que queda bajo el campo, para no esconder los campos tras un scroll lateral. Un cargo de una cuota se describe con su fecha ("Compra del 20 nov · 1 cuota"), porque no tiene "Cuota k de N". Con el extracto conciliado, Conciliar ofrece "Guardar cambios" (conserva la marca) y "Reabrir conciliación", con la etiqueta "Conciliado" junto al título.
- 2026-11-28 — Comprobado en el navegador con datos ficticios a 1440 px en oscuro y a 360 px sin scroll horizontal: pago mínimo, otro valor con reparto, reducir plazo y cuota, "Falta repartir", dólares con pesos (tasa 3.846,1538), pago guardado que aparece en el Extracto, Conciliar con "Cuadra" y diferencias, conciliar, estado conciliado y reabrir, y extracto abierto. Luego borré el pago de prueba (deshace sus abonos), quité su marca de pagado y los valores del banco guardados, y la base local quedó como estaba.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (956 pruebas), `pnpm test:coverage` (dominio al 100 %), integración local (258 en `lib/`), `pnpm build` y `pnpm start` en verde. Sin cambios en `app/(app)`, `app/(auth)`, `components/` fuera de v2, `app/globals.css` ni `DESIGN.md`.

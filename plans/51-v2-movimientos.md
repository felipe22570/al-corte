# Paso 51 — Movimientos, detalle y Nuevo gasto

- **Hito PRD:** H13 (parte 6 de 11)
- **Estado:** ✅ Terminado y verificado
- **Inicio:** 2026-11-28
- **Fin:** 2026-11-28
- **Commit:** b8940e3
- **Depende de:** 48
- **Decisiones aplicables (decididas, ver README):** D6, D31, D40, D53, D54, D66

## Objetivo

Consultar y registrar movimientos con la densidad y la rapidez del diseño nuevo.

## Pantallas

| Ruta | Mockup | Notas |
| --- | --- | --- |
| `/v2/movimientos` | `movimientos.html, movimientos-movil.html` | Lista densa por día, filtros en una fila. |
| `/v2/movimientos/[id]` | `movimiento.html, movimiento-historial.html` | Avance de cuotas, plan, costo de diferir y datos; historial del plan y cuotas previas. |
| `/v2/movimientos/nuevo` | `nuevo-gasto.html, nuevo-gasto-movil.html` | Formulario con sugerencia por comercio y resumen "Así queda". |
| `/v2/movimientos/[id]/editar` | `nuevo-gasto.html, editar-movimiento.html` | Mismo formulario; con abonos o pago que cubre un extracto, solo comercio, categoría y nota. |

## Contenido

- "Cambiar cuotas" es un diálogo (`dialogos.html`) y solo aparece si quedan cuotas sin facturar. No hay "Abonar a capital" suelto: un abono solo nace al registrar un pago.
- El filtro de mes dice "Mes de compra"; el de tipo incluye todos los tipos; búsqueda por comercio o nota; "Limpiar filtros" cuando no hay resultados.
- "Compra · Avance" es un selector visible (D66): en los datos reales del 22 de noviembre, 71 de 84 movimientos son compras y 8 son avances, y un avance cambia la tasa y agrega comisión. Los demás tipos, la nota y "Compra internacional" van en "Más opciones".
- La vista previa ("Así queda") muestra cuota, corte y fecha de pago, intereses y total, como hoy.
- En celular, el formulario muestra valor, tarjeta, comercio, categoría, cuotas y fecha; lo demás va en "Más opciones". Campos de 16 px para evitar el zoom de iOS.
- La sugerencia por comercio (D53) se muestra como etiqueta con "Quitar"; nunca cambia campos ya tocados.
- El costo de diferir (D54) aparece en el resumen del formulario y en el detalle, siempre con la etiqueta "Estimado".
- Meta del PRD: registrar un gasto desde el celular en menos de 15 segundos.

### Diferencias con los mockups

Los HTML de `docs/mockups/v2/` no se corrigen. Esta lista manda sobre ellos: lo dibujado que la app no hace no se implementa, y lo que la app hace aunque no esté dibujado se conserva (D59, D66).

| Mockup | Qué cambia al implementar |
| --- | --- |
| `nuevo-gasto.html`, `nuevo-gasto-movil.html` | Sin "Cupo después": la vista previa no lo calcula. El tipo no queda solo en "Más opciones": "Compra · Avance" va a la vista. |
| `movimiento.html`, `movimiento-historial.html` | La tabla de cuotas incluye interés, total y saldo cuando la tarjeta cobra interés en cada cuota, y el equivalente en pesos en compras en dólares (`components/amortization-table.tsx`). Las cuotas previas dicen "Pagada antes de Al Corte" sin extracto (el ejemplo les pone "Julio y agosto"). En el costo de diferir, "Hasta hoy" pasa a "Hasta el último corte" (`components/deferral-cost.tsx`). En "Historial", el abono dice "reduce el plazo" o "reduce la cuota" en lugar de "de 12 a 11 cuotas", porque ese dato no se guarda. |
| `movimientos.html` | Sin la etiqueta "$75.700 al mes" en la fila (el mockup la pone en una sola compra sin un criterio claro). La columna de tipo dice "Cuota k de N" cuando ya se facturó alguna cuota y "N cuotas" si no. |
| `movimientos-movil.html` | Tarjeta, categoría y tipo se conservan en celular, detrás de "Filtros", para no perder los filtros que hoy existen. |

### Sin dibujar

Existe hoy y se conserva con los mismos componentes:

- Compra en dólares: equivalente en pesos y TRM usada, bajo el valor.
- Origen "Suscripción" con enlace, en "Datos".
- Deshacer el último cambio de cuotas: acción en su fila de "Historial".
- Detalle de un pago: "Cubre el extracto del…", tipo y abonos que hizo (resumido en "Pagos y abonos" de `extracto-pagado.html`).
- Comisión de avance e interés de mora: detalle sin "Editar".
- Campos que aparecen según el tipo y la moneda: comisión de un avance; TRM en dólares; cuota actual, saldo y extracto al marcar "Ya pagué cuotas".
- Edición sin restricciones con sus avisos: cuotas en extractos pagados, tarjeta archivada y categoría archivada.
- Borrador del formulario conservado en la pestaña hasta 24 horas, con "Descartar borrador" (en "Editar todo", "Deshacer cambios").

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```


## Criterios de terminado

- Cada pantalla coincide con su mockup a 1440 px, salvo lo indicado en "Diferencias con los mockups" y "Sin dibujar" de este paso, funciona a 360 px sin scroll horizontal y usa datos reales.
- `git diff --stat` no muestra cambios en `app/(app)`, `app/(auth)`, `components/` (fuera de `components/v2`) ni `app/globals.css`.
- Verificaciones en verde.
- Commit: `feat: add v2 transactions list, detail and expense form`.

## Notas de progreso

- 2026-11-28 — Plan aprobado con las siete recomendaciones: la orquestación del formulario se reescribe en v2 con los helpers de `lib/` (la copia sale en el paso 56); la lista muestra "Cuota k de N" cuando ya se facturó alguna cuota y "N cuotas" si no, sin la etiqueta "al mes"; totales por día y al pie en pesos y dólares por separado, con pagos y devoluciones restando, y "Ver más" de 100 en 100; las cuotas previas se agrupan en una fila y se muestran hasta la abierta más tres, con "Ver las N restantes"; el historial dice "reduce el plazo" o "reduce la cuota"; un gasto nuevo vuelve a Inicio con "Gasto guardado" y una edición al detalle; confirmar borradores queda para el paso 52.
- 2026-11-28 — Datos: nuevo `lib/queries/movement-view.ts` (solo v2) con `loadMovementList` (historial por mes de compra más la posición de cada plan de cuotas) y `loadMovementView` (detalle más el estado de cada cuota según su extracto, la comisión del avance y el nombre de la suscripción). El historial lee además `subscription_id` y la edición en modo "solo datos" devuelve los valores bloqueados (valor, tarjeta, fecha y cuotas); la interfaz actual los ignora. Probado con funciones puras y contra la base local.
- 2026-11-28 — Pantallas en `components/v2/movements/`: lista con flechas de mes de compra, filtros en una fila (los selectores se aplican al cambiar y la búsqueda con Enter) y tabla por día con totales en pesos y dólares por separado; detalle con resumen y avance del plan, cuotas (previas agrupadas, "Ver las N restantes"), costo de diferir, historial con "Deshacer" en el último cambio de cuotas, datos y "Eliminar movimiento" con diálogo; diálogo "Cambiar cuotas" con cuota, "Antes", "Termina" e intereses frente a los de hoy; formulario de gasto con "Compra · Avance", valor con COP/USD, sugerencia por comercio con "Quitar", borrador de la pestaña, compra en curso y "Así queda"; edición de solo datos con el panel "No se pueden cambiar". Un gasto nuevo vuelve a Inicio con el aviso "Gasto guardado". La lógica del formulario se reescribió en `expense-form.tsx` con los helpers de `lib/`; la copia de la interfaz actual sale en el paso 56.
- 2026-11-28 — Decisiones de forma: en celular el formulario usa filas (etiqueta a la izquierda, control a la derecha) y una barra fija sobre la navegación con la cuota, los intereses estimados y "Guardar"; la fecha va después de las cuotas, como en `nuevo-gasto-movil.html`. Las tablas de cuotas con interés o en dólares ocupan todo el ancho, y en celular se pliegan a N.º, Extracto con su estado debajo y Valor. Una nota vacía no se muestra en "Datos" (regla 7). "Sin intereses" y "Ya pagué cuotas" quedan sobre "Más opciones" también en celular.
- 2026-11-28 — Comprobado en el navegador con datos ficticios a 1440 px en oscuro y a 360 px sin scroll horizontal: lista, detalle de compra en pesos y en dólares, avance y pago, sugerencia por comercio, avance y dólares en el formulario, guardar con el aviso en Inicio, editar, cambiar cuotas, deshacer, eliminar y edición de solo datos. Después borré el gasto de prueba y los cinco extractos vacíos que había creado su plan, y la base local quedó como estaba.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (971 pruebas), `pnpm test:coverage` (dominio al 100 %), integración local (260 en `lib/`), `pnpm build` y `pnpm start` en verde. Sin cambios en `app/(app)`, `app/(auth)`, `components/` fuera de v2, `app/globals.css` ni `DESIGN.md`.

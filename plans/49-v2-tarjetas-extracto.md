# Paso 49 — Tarjetas, Tarjeta y Extracto

- **Hito PRD:** H13 (parte 4 de 11)
- **Estado:** ✅ Terminado y verificado
- **Inicio:** 2026-11-28
- **Fin:** 2026-11-28
- **Commit:** 58e398d
- **Depende de:** 48
- **Decisiones aplicables (decididas, ver README):** D31, D32, D33, D52, D61, D65, D66

## Objetivo

La sección nueva "Tarjetas": todo lo que pasa en cada tarjeta, en un solo lugar.

## Pantallas

| Ruta | Mockup | Notas |
| --- | --- | --- |
| `/v2/tarjetas` | `tarjetas.html` | Lista con próximo pago, cupo, deuda total y extracto abierto; archivadas con "Desarchivar". |
| `/v2/tarjetas/[id]` | `tarjeta.html, tarjeta-movil.html` | Resumen, extracto abierto agrupado, suscripciones, cuotas en curso y extractos. |
| `/v2/tarjetas/[id]/extractos/[cutoff]` | `extracto.html, extracto-pagado.html, extracto-movil.html` | Por pagar, y pagado y conciliado: valores del banco, pagos por moneda, dólares pagados con pesos y "Reabrir". |

## Contenido

- Extracto abierto agrupado en compras nuevas, cuotas, suscripciones (cobradas y previstas antes del corte) e intereses estimados; la suma coincide con el total del extracto.
- Cuotas en curso: avance (3 de 9), cuota, saldo y fecha de fin; "Última cuota" cuando aplica.
- Extractos como columnas por mes con real, abierto y estimado.
- En celular, extracto abierto, cuotas y suscripciones son pestañas.
- El cupo usa la TRM vigente (D52) sin nota permanente; el detalle va en ayuda a demanda.
- Extracto: pesos y dólares por separado, "Marcar pagado" y "Deshacer pagado" por moneda, ahorro estimado por pagar el total, valores del banco, pagos y abonos registrados, navegación al extracto anterior y siguiente y enlace a su mes de pago.
- **Intereses estimados (D66):** mientras el extracto no tenga los intereses del banco, el pago mínimo y la deuda total que los incluyen llevan la etiqueta "Estimado" en Tarjetas, Tarjeta y Extracto (hoy: "Incluye intereses estimados").
- La diferencia cambiaria y lo pagado en pesos se muestran en el extracto (D56), no en el formulario de pago.

### Diferencias con los mockups

Los HTML de `docs/mockups/v2/` no se corrigen. Esta lista manda sobre ellos: lo dibujado que la app no hace no se implementa, y lo que la app hace aunque no esté dibujado se conserva (D59, D66).

| Mockup | Qué cambia al implementar |
| --- | --- |
| `tarjetas.html`, `tarjeta.html`, `tarjeta-movil.html`, `tarjeta-claro.html`, `extracto.html`, `extracto-movil.html` | Ninguno muestra "Estimado" en el pago mínimo o la deuda total con intereses estimados: se agrega cuando aplica. En `extracto.html` los intereses ya son reales porque hay un cargo registrado. |

### Sin dibujar

Existe hoy y se conserva con los mismos componentes:

- Aviso de cupo calculado sin TRM vigente: cambia el texto de la ayuda a demanda.
- Destino de "Ver anteriores": la misma sección cargando 12 extractos más.
- Diferencia entre el valor calculado y el del banco cuando supera el redondeo (solo está dibujado "Cuadra").
- Extracto abierto o sin movimientos como página: el estado está en `estados.html` ("Podrás registrar pagos cuando corte").

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```


## Criterios de terminado

- Cada pantalla coincide con su mockup a 1440 px, salvo lo indicado en "Diferencias con los mockups" y "Sin dibujar" de este paso, funciona a 360 px sin scroll horizontal y usa datos reales.
- `git diff --stat` no muestra cambios en `app/(app)`, `app/(auth)`, `components/` (fuera de `components/v2`) ni `app/globals.css`.
- Verificaciones en verde.
- Commit: `feat: add v2 cards section and statement view`.

## Notas de progreso

- 2026-11-28 — Plan aprobado con las dos recomendaciones: "Cuotas en curso" incluye los avances a cuotas (la app ya los registra; es mostrar datos existentes), y "Ver los N" movimientos del extracto despliega la lista en la misma pantalla, porque Movimientos filtra por mes de compra y no por extracto.
- 2026-11-28 — Cargadores: `loadCardDetail` gana `includeAdvances` (solo v2: compras y avances a cuotas, con fecha, tasa, sin intereses y suscripción); la interfaz actual conserva su consulta. `card-list` también cuenta los avances. `loadCardOverview` usa las mismas cifras que la lista (`cardListEntries`: próximo pago, deuda total del último corte y extracto abierto), el cupo de `card_balances` y un tamaño de historial para "Ver anteriores". `statement-detail` lee la categoría de cada cargo (misma consulta, una columna más) y expone la conciliación por moneda. Nuevo `statement-view` (solo v2): pagos registrados al extracto con sus abonos a capital y la tasa de los dólares pagados con pesos, y los nombres de categoría.
- 2026-11-28 — Pantallas: `/v2/tarjetas` (`card-list-view`), `/v2/tarjetas/[id]` (`card-view`) y `/v2/tarjetas/[id]/extractos/[cutoff]` (`statement-view`) en `components/v2/cards/`, con su lógica de presentación en `card-model.ts`. "Desarchivar" y "Marcar pagado", "Deshacer pagado" y "Reabrir conciliación" usan las acciones de siempre; el diálogo de fecha de pago se comparte con el menú "···" de Mes. Nuevos en `components/v2`: `ResponsiveTabs` (pestañas en celular, paneles en escritorio) y el color de tarjeta en `InstallmentProgress`.
- 2026-11-28 — Decisiones de forma: en Tarjeta, las columnas de extractos son ocho alrededor del extracto por pagar (dos antes), y un mes solo en dólares muestra su monto en dólares en vez de "$0". En celular, extracto abierto, cuotas y suscripciones son pestañas; en escritorio, extracto abierto y suscripciones van lado a lado y las cuotas debajo, como en `tarjeta.html`. En Extracto, "Registrar pago" es la acción principal solo mientras hay algo por pagar; con todas las monedas conciliadas el encabezado ofrece "Reabrir conciliación". El "Pagado · fecha" del bloque por moneda usa la fecha de la marca y "Pagos registrados" el total de los pagos del extracto, por separado. El cierre mensual que la interfaz actual muestra dentro del extracto se mueve a su página en el paso 50 ("Conciliar").
- 2026-11-28 — Comprobado en el navegador con datos ficticios a 1440 px en oscuro y a 360 px sin scroll horizontal. Corregí en la base local la tasa de las tarjetas ficticias (estaba guardada como 28,5 en vez de 0,285); no afecta el código.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (941 pruebas), `pnpm test:coverage` (dominio al 100 %), integración local (83) y `pnpm build` en verde. HTML de las 37 rutas actuales idéntico al del commit anterior.

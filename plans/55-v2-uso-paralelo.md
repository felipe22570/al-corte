# Paso 55 — Uso en paralelo

- **Hito PRD:** H13 (parte 10 de 11)
- **Estado:** 🟡 En progreso
- **Inicio:** 2026-11-28
- **Fin:**
- **Commit:**
- **Depende de:** 54
- **Decisiones aplicables (decididas, ver README):** D64

## Objetivo

Usar solo la interfaz nueva durante un ciclo real para encontrar lo que falta antes de retirar la anterior.

## Contenido

Durante el periodo, el dueño entra por `/v2` para todo. La interfaz actual queda como respaldo y solo se abre para comparar.

Tareas reales que deben hacerse en v2 al menos una vez:

- [x] Registrar gastos desde el celular (una cuota, a cuotas y en dólares).
- [x] Confirmar borradores capturados por correo, corrigiendo nombre y cuotas.
- [x] Registrar el pago de un extracto y un abono a capital.
- [x] Conciliar un extracto con los valores del banco.
- [x] Importar un extracto mensual.
- [x] Crear, pausar y cancelar una suscripción.
- [x] Editar una tarjeta y una categoría.

Cada vez que haga falta volver a la interfaz anterior, se anota qué faltó. Las brechas se corrigen en este paso; no se agregan funcionalidades.

Las casillas de arriba se marcaron con el recorrido local del agente (datos ficticios). El ciclo real del dueño en producción sigue pendiente.

### Brechas encontradas

| # | Pantalla | Qué faltaba en v2 frente a v1 | Estado |
| --- | --- | --- | --- |
| 1 | Nuevo gasto (celular) | "Así queda" está oculto en celular: no se veían corte y primer pago, la alerta de intereses sobre el 20 % (F21), las notas de compra en curso (F10), la tasa de avances ni la ayuda de tasa al editar. | Corregida |
| 2 | Por confirmar (celular) | "Se factura en dólares" solo aparecía en escritorio. | Corregida |
| 3 | Por confirmar | El tipo de un borrador que no es compra ("Avance", "Devolución"…) no se mostraba, y "Confirmar" lo guarda con un toque. | Corregida |
| 4 | Por confirmar | El contador de cuotas compacto cortaba los números de dos cifras ("36"). | Corregida |
| 5 | Suscripciones | No se distinguía una suscripción anual de una mensual. | Corregida |
| 6 | Inicio, Tarjetas, Tarjeta | Sin estado de sobrecupo: el cupo negativo se leía como "-$X disponibles". | Corregida |
| 7 | Mes | Ninguna fila mostraba su fecha límite; con días de pago distintos solo se veía una (F9). | Corregida |
| 8 | Movimiento | Sin aviso "Movimiento actualizado" ni "Movimiento eliminado". | Corregida |
| 9 | Meses | La alerta de vencidos enlazaba solo el primer mes afectado (D23). | Corregida |
| 10 | Movimientos (celular) y Ajustes | La tarjeta de cada fila solo se identificaba por color para lectores de pantalla; "1 movimientos" en el nombre accesible de una categoría. | Corregida |

Diferencias revisadas que se conservan: son decisiones de los pasos 48 a 54 o reglas de `docs/design-v2.md`.

- La barra de utilización usa el color de la tarjeta, sin verde, ámbar ni rojo por umbral. `docs/design-v2.md` no asigna estados a la utilización y manda sobre la sección "Diseño" de `AGENTS.md` en v2. El sobrecupo sí es un estado de problema (brecha 6).
- Un extracto abierto no se puede marcar pagado ("Podrás registrar pagos cuando corte", `estados.html`, pasos 49 y 50). La interfaz actual sí lo permite.
- El extracto abierto en Tarjeta incluye los cobros previstos marcados "Previsto" (plan 49), como la lista de meses. La página de tarjeta de la interfaz actual solo suma lo registrado.
- Movimientos navega por mes con flechas. "Limpiar filtros" solo aparece en el vacío (pasos 51 y 54).
- Mes enlaza "Ver tarjeta" en los extractos abiertos y muestra el equivalente en pesos solo en los totales en dólares.

Observaciones iguales en ambas interfaces (no son brechas de v2): el formulario aplica las cuotas en dólares por defecto de la tarjeta (D34) al cambiar la moneda, no al cambiar la tarjeta con USD ya elegido. Editar un movimiento muestra el valor con centavos ("45000,00", D48).

## Verificación

- [ ] Lista de brechas vacía o con cada punto resuelto. Resueltas las del recorrido del agente; falta el ciclo real del dueño.
- [x] Los totales de v2 coinciden con los de la interfaz actual en Inicio, un mes, una tarjeta y un extracto.
- [x] `pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage` en verde.


## Criterios de terminado

- El dueño confirma que no necesitó la interfaz anterior durante el ciclo.
- Commit: `fix: close v2 gaps found in parallel use`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-11-28 — Recorrido completo en `/v2` con Chrome DevTools sobre la base local, con datos ficticios. Antes se respaldó la base local. Celular (390 px): gasto de una cuota ($45.000, Visa), a 6 cuotas ($1.200.000, Mastercard) y en dólares (US$ 35,50 a las 36 cuotas por defecto de la Visa). Por confirmar: 4 borradores ficticios más el existente. Se corrigieron nombre y cuotas ("Restaurante El Cielo", 2 cuotas), se unió un duplicado con "Es el mismo", se asignó una tarjeta no registrada y se completó uno "Revisar" como avance con "Editar todo". `changed_fields` quedó `{installments,merchant}`, `{merchant}` o `{}` según lo corregido. Escritorio: pago de $600.000 a la Visa con abono de $170.100 a la Nevera (reducir plazo; la Nevera pasa a terminar en enero de 2027), pago de US$ 26 con $105.000 (tasa 4.038,4615, diferencia cambiaria +$1.000) y conciliación de la Visa con "Cuadra" en mínimo, deuda e intereses. Importación de un archivo ficticio de la Mastercard (corte 25 nov): 2 nuevos, 1 conflicto enlazado con "Es el mismo", 3 ya registrados y el pago ofrecido. Al repetir el archivo: 6 ya registrados y 0 por importar. Suscripción "Música" creada, pausada y cancelada. Cupo de la Mastercard a $16.000.000 y categoría "Mercado" a "Mercado y aseo". También se probaron "Descartar" en Por confirmar, editar solo datos de una compra con abono y borrar un gasto.
- 2026-11-28 — Totales v1 frente a v2: Inicio (cupo disponible y utilización por tarjeta; "Cupo usado" $3.179.080 y US$ 76,12 = deuda registrada de v1, $3.484.321, con US$ 76,12 × 4.010), meses de diciembre a mayo por tarjeta y en total, detalle de diciembre (total, pendiente de confirmar, marcado como pagado, deuda total, conceptos, dólares y categorías), enero y noviembre ("Compras de noviembre" $2.879.215, D5), tarjeta Mastercard y extractos del 25 nov y 25 dic: coinciden al peso. Única diferencia: el extracto abierto de la tarjeta suma en v2 el cobro previsto de Software nube (US$ 9,99, etiquetado), igual que la lista de meses.
- 2026-11-28 — Auditoría de paridad de v1 contra v2, pantalla por pantalla: todas las acciones del servidor de v1 tienen uso en v2 (salvo el inicio de sesión, que llega en el paso 56). Brechas y diferencias conservadas en la tabla de arriba. Correcciones solo en `app/v2` y `components/v2` (nuevo `AvailableCredit`), con pruebas: notas de "Así queda" en celular, moneda de facturación y tipo del borrador, contador compacto de 52 px, etiqueta "Anual", sobrecupo, fecha límite por extracto en Mes, avisos "Movimiento actualizado" y "Movimiento eliminado", alerta de vencidos con todos los meses, tarjeta para lectores de pantalla y plural de categorías. Sin cambios en la interfaz actual.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (1011 pruebas) y `pnpm test:coverage` (dominio al 100 %) en verde. Consola sin errores. Ninguna ruta tiene scroll horizontal a 390 px.
- 2026-11-28 — Capturas en `private/screenshots/s55/` (fuera de git). Recorrido numerado del `01-` al `45-` y las 25 vistas de v2 en `vistas/<ruta>-<oscuro|claro>-<1440|390>.png` (75). Datos de prueba que quedan en la base local: los movimientos y la suscripción del recorrido. El respaldo previo está en el scratchpad de la sesión.
- Pendiente: el ciclo real del dueño en producción (D64), que requiere publicar estos cambios, y su confirmación de que no necesitó la interfaz anterior. Después, commit `fix: close v2 gaps found in parallel use`.

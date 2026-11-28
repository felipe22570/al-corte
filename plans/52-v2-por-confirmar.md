# Paso 52 — Por confirmar

- **Hito PRD:** H13 (parte 7 de 11)
- **Estado:** ✅ Terminado y verificado
- **Inicio:** 2026-11-28
- **Fin:** 2026-11-28
- **Commit:** ca60e7b
- **Depende de:** 51
- **Decisiones aplicables (decididas, ver README):** D44, D45, D46, D47, D66

## Objetivo

La bandeja de movimientos capturados por correo, con corrección rápida de nombre y cuotas.

## Pantallas

| Ruta | Mockup | Notas |
| --- | --- | --- |
| `/v2/por-confirmar` | `por-confirmar.html, por-confirmar-movil.html` | Una tarjeta por borrador con nombre, cuotas y categoría editables. |
| `/v2/movimientos/nuevo?borrador=[id]` | `confirmar-borrador.html` | "Editar todo": formulario precargado con la alerta, "Se factura en dólares" y TRM. |

## Contenido

- "Confirmar" a un toque guarda con los valores visibles; nombre y cuotas se corrigen en el mismo borrador. "Editar todo", "Es el mismo" y "Descartar" van en el menú.
- Casos dibujados: suscripción con cambio de precio, comercio con historial, posible duplicado con varios candidatos (acción principal "Es el mismo") y tarjeta no registrada con el estado "Revisar".
- La frase del correo y la razón de la sugerencia de IA se ven a demanda; cada borrador indica a qué extracto iría.
- Se conserva el registro de campos corregidos (`changed_fields`) y el borrado de la frase original al confirmar o descartar.
- El contador de la navegación y la línea de "Para atender" usan el mismo cargador.
- En celular la categoría va en el menú para que cada borrador quepa sin scroll.

### Diferencias con los mockups

Los HTML de `docs/mockups/v2/` no se corrigen. Esta lista manda sobre ellos: lo dibujado que la app no hace no se implementa, y lo que la app hace aunque no esté dibujado se conserva (D59, D66).

| Mockup | Qué cambia al implementar |
| --- | --- |
| `confirmar-borrador.html` | El valor queda en COP 81.000, como la alerta, con el aviso "Se factura en dólares": la moneda sugerida nunca convierte el valor ni cambia la moneda (`lib/draft-form.ts`, R10). La TRM aparece solo si el dueño cambia a USD. Lo mismo vale para "Confirmar" a un toque. |
| `por-confirmar.html` | "Es mi Visa ···· 4521" solo asigna la tarjeta al borrador; no crea un número alternativo (eso se hace en Ajustes). |

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```


## Criterios de terminado

- Cada pantalla coincide con su mockup a 1440 px, salvo lo indicado en "Diferencias con los mockups" y "Sin dibujar" de este paso, funciona a 360 px sin scroll horizontal y usa datos reales.
- `git diff --stat` no muestra cambios en `app/(app)`, `app/(auth)`, `components/` (fuera de `components/v2`) ni `app/globals.css`.
- Verificaciones en verde.
- Commit: `feat: add v2 drafts inbox`.

## Notas de progreso

- 2026-11-28 — Plan aprobado con las cinco recomendaciones: "Confirmar" a un toque guarda los mismos valores que prellenaría "Editar todo" (alerta, sugerencias de IA e historial del comercio en los campos libres) con el nombre, las cuotas y la categoría visibles, por la acción de siempre; sin valor, fecha o tarjeta la acción principal es "Editar todo". Con posibles duplicados la acción principal es "Es el mismo" (lista si hay varios) y "Es otro" solo cambia la tarjeta del borrador a "Confirmar". "Es mi Visa" elige la tarjeta solo para esa confirmación. El extracto al que iría se calcula por R1 con la tarjeta visible. El contador de la navegación sigue con el conteo liviano: ya usa el mismo criterio de borradores abiertos que "Para atender".
- 2026-11-28 — Datos: `capturedWithHistory` en `lib/draft-form.ts` aplica el historial del comercio sobre los valores de la alerta y la IA, solo en los campos libres (D53); lo usan la bandeja y "Editar todo", así "Confirmar" a un toque guarda lo mismo que mostraría el formulario. Nuevo `lib/queries/draft-review.ts` (solo v2): borradores con esos valores, tarjetas activas, nombres de todas las tarjetas, categorías activas y si la captura está encendida. Probado con funciones puras y contra la base local.
- 2026-11-28 — Pantallas: `/v2/por-confirmar` con una tarjeta por borrador en `components/v2/drafts/` (momento de la alerta, tarjeta, etiquetas "Subió $X", "Ya lo registraste", "Tarjeta no registrada", "Leído con IA", "Revisar" y "Como el 10 nov", razón de la IA a demanda, valor y "Se factura en dólares"; nombre, cuotas y categoría editables; "Confirmar", "Es el mismo" con lista si hay varios, "Es otro" y "Asignar tarjeta"; menú con "Editar todo", categoría y "Descartar" con diálogo; extracto por R1 y "Ver alerta"). Tras cada acción, un aviso y la lista se refresca. `/v2/movimientos/nuevo?borrador=` usa el mismo formulario de gasto con "Alerta del correo", los avisos de IA y tarjeta, "Se factura en dólares" sin convertir el valor, "Confirmar" y "Descartar"; al confirmar vuelve a la bandeja con "Movimiento confirmado". El aviso de Inicio pasó a `components/v2/saved-toast.tsx` para usarlo también aquí, y `Stepper` ganó una variante angosta (`compact`) con los botones de 44 px.
- 2026-11-28 — Decisiones de forma: en celular la categoría se cambia desde el menú, en un diálogo, y las cuotas comparten fila con "···" y la acción principal; "Editar todo" baja a la línea siguiente cuando no cabe. La opción "Categoría" del menú también aparece en escritorio. "Confirmar" queda desactivado (y "Editar todo" pasa a ser la acción principal) si el borrador no tiene valor, fecha o tarjeta. El vacío de la bandeja ofrece "Activar en Ajustes" solo si la captura está apagada.
- 2026-11-28 — Comprobado en el navegador con borradores ficticios a 1440 px en oscuro y a 360 px sin scroll horizontal: cambio de precio de una suscripción, comercio con historial, posible duplicado, tarjeta no registrada con "Es mi Mastercard", confirmar a un toque (guardó `changed_fields = {}` y borró la frase), "Es el mismo", "Editar todo" con "Se factura en dólares", "Descartar" desde el formulario y la categoría desde el menú en celular. Después borré los borradores ficticios y el movimiento confirmado; la base local quedó como estaba.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (981 pruebas), `pnpm test:coverage` (dominio al 100 %), integración local (262 en `lib/`), `pnpm build` y `pnpm start` en verde. Sin cambios en `app/(app)`, `app/(auth)`, `components/` fuera de v2, `app/globals.css` ni `DESIGN.md`.

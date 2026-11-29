# Paso 54 — Celular, modo claro y estados

- **Hito PRD:** H13 (parte 9 de 11)
- **Estado:** ✅ Terminado y verificado
- **Inicio:** 2026-11-28
- **Fin:** 2026-11-28
- **Commit:** 0af38d1
- **Depende de:** 48 a 53
- **Decisiones aplicables (decididas, ver README):** D60, D62, D66

## Objetivo

Una pasada completa de todo v2 en celular, en modo claro y en sus estados vacíos, de carga y de error.

## Contenido

- **Celular (360 a 430 px):** todas las rutas, no solo las dibujadas. Navegación inferior, áreas táctiles de 44 px, tablas con scroll propio, formularios en una columna con la acción fija abajo.
- **Modo claro:** antes de implementarlo, proponer al dueño la jerarquía del bloque principal (en la traducción directa queda igual a los demás paneles) y validar `inicio-claro.html` y `tarjeta-claro.html` ajustados. Luego aplicarlo a todas las rutas.
- **Estados:** vacío principal y de lista, carga con esqueleto acorde a cada pantalla, error con reintento y alertas, según `estados.html`.
- **Textos:** revisión de todas las pantallas contra las nueve reglas; listar cualquier texto visible de más de 10 palabras y justificarlo.
- **Accesibilidad:** foco visible, orden de tabulación, lectores de pantalla en tablas y gráficos, contraste en ambos temas.

### Diferencias con los mockups

Los HTML de `docs/mockups/v2/` no se corrigen. Esta lista manda sobre ellos: lo dibujado que la app no hace no se implementa, y lo que la app hace aunque no esté dibujado se conserva (D59, D66).

- `inicio-claro.html` y `tarjeta-claro.html` tienen las mismas diferencias que sus versiones oscuras (pasos 48 y 49).

### Sin dibujar

- En celular: las pantallas nuevas (`meses`, `mes-abierto`, `mes-futuro`, `extracto-pagado`, `movimiento-historial`, `editar-movimiento`, `confirmar-borrador`, `nueva-tarjeta`, `importar-estados`) y Suscripciones, Ajustes, Conciliar, Registrar pago, Importar y los formularios.
- El resto de pantallas en modo claro.
- El panel del chat con IA no es parte de H13: el contenedor solo debe admitirlo más adelante.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```

- [x] Capturas de cada ruta a 360 y 1440 px, en oscuro y claro, anotadas en las notas.
- [x] Revisión del dueño en su celular.


## Criterios de terminado

- Verificaciones en verde y revisión del dueño aprobada.
- Commit: `feat: complete v2 mobile, light theme and states`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-11-28 — Modo claro (opción B aprobada): el bloque principal (Inicio, Mes, Suscripciones, Movimiento, "Próximo pago" de Tarjeta y "Así queda") lleva siempre `data-ui-theme="dark"` (`heroTheme` y `heroSurface` en `components/v2/panel.tsx`), así que en claro queda invertido y en oscuro no cambia. `surface-raised` claro pasa a `#F3F5F8` para los bloques dentro de un panel; la navegación activa y "Para atender" de Tarjeta usan `surface` en claro; la alerta neutra lleva borde `line` en claro y el esqueleto usa `track`. La variante `dark:` también aplica dentro de un bloque invertido. `docs/design-v2.md` actualizado. Contraste ≥ 4,5:1 verificado por prueba en ambos temas, ahora también para ámbar y rojo sobre paneles.
- 2026-11-28 — Celular (360 y 430 px): ninguna ruta tiene scroll horizontal. Las áreas táctiles de 44 × 44 px se logran con un área invisible centrada (`::after`) solo con puntero táctil, en la capa base de `v2.css`, para enlaces de acción, ayudas "i", interruptores y opciones de selector sin cambiar el diseño denso; medido en 17 rutas: 0 controles por debajo de 44 px. Nuevo `FormActions`: la acción principal queda fija sobre la navegación inferior en Registrar pago, Conciliar (la segunda acción baja debajo de la barra), Tarjeta e Importar; Nuevo gasto, Editar y Confirmar borrador ya la tenían desde el paso 51.
- 2026-11-28 — Estados: `loading.tsx` con `ScreenSkeleton` en las 18 rutas (bloques acordes a cada pantalla, anunciado una vez como "Cargando"); `app/v2/error.tsx` con "No pudimos cargar esta pantalla" y "Reintentar" (`retry`), dentro de la navegación y sin mostrar el error. Inicio y su esqueleto pasan a `app/v2/(inicio)/` para que una ruta desconocida siga respondiendo 404: con un esqueleto que la envuelve, Next transmite la página antes del `notFound()` y responde 200. Por esa misma razón, un `notFound()` dentro de una ruta con esqueleto (mes inválido, tarjeta archivada en edición) muestra la pantalla 404 con HTTP 200 y `noindex`; se acepta porque la app es privada. Vacíos alineados con `estados.html`: "Sin movimientos con estos filtros" con "Limpiar filtros", y "Sin suscripciones" con "Agregar" solo en el vacío.
- 2026-11-28 — Textos: de los 30 textos visibles de más de 10 palabras, se acortaron a 10 o menos los 11 permanentes (errores de conexión, ayudas de campo, avisos de campos bloqueados, borrador de la pestaña, valores del banco conservados y el diálogo de cancelar suscripción). Quedan largos y se justifican: las ayudas a demanda (`InfoTip`, regla 5: Cupo usado, TRM vigente, Aún puede crecer, Pendiente de confirmar, Deuda total y ahorro, Compras del mes, tasa conservada al editar, intereses sobre saldo, sugerencia de la IA, orden de abonos supuesto, tasa de compras en Conciliar, modo de intereses bloqueado, abonos a capital y archivo de importación) y la advertencia de borrar un movimiento con abonos (regla 8: evita una pérdida). Las frases compuestas con montos ("Cubre el mínimo · abono de…") son datos, no notas.
- 2026-11-28 — Accesibilidad: foco visible con contorno `primary` en todos los controles (verde claro dentro del bloque invertido); orden de tabulación comprobado en Inicio (saltar al contenido, navegación y contenido); tablas con encabezados reales y barras con texto alternativo (`role="img"`), sin cambios.
- 2026-11-28 — Capturas (92) en el scratchpad de la sesión, carpeta `s54/`: `<ruta>-<oscuro|claro>-<1440|360>.png` para inicio, meses, mes-por-pagar, mes-abierto, mes-estimado, tarjetas, tarjeta, extracto-cortado, extracto-abierto, pago, conciliar, movimientos, movimiento, editar-movimiento, nuevo-gasto, confirmar-borrador, por-confirmar, suscripciones, ajustes, nueva-tarjeta, editar-tarjeta, importar y no-encontrada.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (1009 pruebas), `pnpm test:coverage` (dominio al 100 %), integración local (279 en `lib/`), `pnpm build` y `pnpm start` en verde, sin errores en consola. Sin cambios en `app/(app)`, `app/(auth)`, `components/` fuera de v2, `app/globals.css` ni `DESIGN.md`. Pendiente: revisión del dueño en su celular, que requiere publicar.
- 2026-11-28 — Revisión del dueño en su celular aprobada sobre el despliegue de `0af38d1`.

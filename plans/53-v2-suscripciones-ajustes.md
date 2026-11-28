# Paso 53 — Suscripciones, Ajustes, Importar e inicio de sesión

- **Hito PRD:** H13 (parte 8 de 11)
- **Estado:** ✅ Terminado y verificado
- **Inicio:** 2026-11-28
- **Fin:** 2026-11-28
- **Commit:** 212b583
- **Depende de:** 51
- **Decisiones aplicables (decididas, ver README):** D35, D55, D61, D66

## Objetivo

Completar las pantallas restantes.

## Pantallas

| Ruta | Mockup | Notas |
| --- | --- | --- |
| `/v2/suscripciones` | `suscripciones.html, dialogos.html` | Agrupadas por tarjeta; alta y edición en diálogo. |
| `/v2/ajustes` | `ajustes.html` | Tarjetas, categorías, captura de alertas, datos, apariencia y cuenta. |
| `/v2/ajustes/tarjetas/nueva` | `nueva-tarjeta.html` | Crear tarjeta, con los mismos bloques que editar; sin "Efecto del abono" (se elige en cada pago). |
| `/v2/ajustes/tarjetas/[id]` | `form-tarjeta.html` | Formulario de tarjeta en página, con ayudas que aparecen solo al cambiar el campo. |
| `/v2/ajustes/importar` | `importar-estados.html, importar.html` | Subir archivo, error, revisión, pagos del archivo sin importar y resultado con enlace a Conciliar. |
| `/login` | `login.html` | Se rediseña en el cambio definitivo; aquí solo se construye como `/v2/login` de prueba si hace falta. |

## Contenido

- Suscripciones: costo al mes y al año, próximo cobro, etiquetas de prueba y cuotas; pausar, reactivar, cancelar y editar en el menú; canceladas plegadas. Sin etiqueta de cambio de precio.
- Suscripción en diálogo (D61, D66): seis campos visibles y "Más opciones" con categoría, inicio, fin de prueba y cuotas; nace activa. En celular ocupa la pantalla completa.
- Ajustes: desarchivar tarjetas, quitar un número de tarjeta alternativo y respaldo en JSON o CSV por tabla.
- Categoría en diálogo. Las ayudas condicionales del formulario de tarjeta aparecen solo cuando se cambia el campo que las motiva.
- Captura de alertas: interruptor, última alerta, otros números de tarjeta y uso de IA del mes. Junto con la TRM vigente y el número de movimientos por categoría, son lecturas nuevas de datos que ya existen.
- Importar: tabla de verificación (banco, antes, después) y grupos de nuevos, ya registrados y en conflicto; pagos del archivo sin importar, ofrecidos para "Registrar pago"; resultado con enlace a Conciliar.

### Diferencias con los mockups

Los HTML de `docs/mockups/v2/` no se corrigen. Esta lista manda sobre ellos: lo dibujado que la app no hace no se implementa, y lo que la app hace aunque no esté dibujado se conserva (D59, D66).

| Mockup | Qué cambia al implementar |
| --- | --- |
| `form-tarjeta.html`, `nueva-tarjeta.html` | Sin "Efecto del abono": la tarjeta no lo guarda; se elige en cada pago. |
| `ajustes.html` | Sin "2 archivadas" en categorías: archivar una categoría no tiene vuelta atrás en la app y las archivadas no se listan. El CSV ofrece las 13 tablas de `lib/export-schema.ts`, no 5. El correo de la cuenta no se muestra hoy: no se agrega sin preguntar al dueño. |
| `dialogos.html` | Sin campo "Estado" en el diálogo de suscripción: nace activa y su estado cambia en el menú "···". |
| `dialogos.html` (Categoría) | El icono de la categoría se conserva en "Más opciones" (aprobado el 28 nov): v2 no muestra iconos, pero la interfaz actual sí. |
| `suscripciones.html` | Las diferidas muestran además el valor de la cuota como apoyo ("US$ 0,36 por cuota") y el menú "···" ofrece "Últimos cobros" (aprobado el 28 nov). |
| `ajustes.html` | El correo de la cuenta sí se muestra (aprobado por el dueño el 28 nov). Otros números de tarjeta: junto a "Últimos 4" aparece el selector de tarjeta cuando hay más de una activa. |
| `login.html` | No se construye `/v2/login`: el paso 56 rediseña `/login` (aprobado el 28 nov). |

### Sin dibujar

Existe hoy y se conserva con los mismos componentes:

- Filas de suscripciones pausadas y la lista de canceladas desplegada.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```


## Criterios de terminado

- Cada pantalla coincide con su mockup a 1440 px, salvo lo indicado en "Diferencias con los mockups" y "Sin dibujar" de este paso, funciona a 360 px sin scroll horizontal y usa datos reales.
- `git diff --stat` no muestra cambios en `app/(app)`, `app/(auth)`, `components/` (fuera de `components/v2`) ni `app/globals.css`.
- Verificaciones en verde.
- Commit: `feat: add v2 subscriptions, settings and import`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-11-28 — Datos: `lib/queries/settings-page.ts` (solo v2) usa `loadSettings` y agrega movimientos por categoría, la hora de la última alerta (`loadLastAlertAt` en `lib/queries/drafts.ts`, el único archivo que lee borradores, D46), el gasto de IA del mes de Bogotá frente al tope del servidor y la TRM vigente; `loadCardForm` trae una tarjeta activa con su bloqueo de modo de intereses (D32) y los colores en uso. La importación gana la columna "Antes": la primera revisión pide `baseline` y `runMonthlyImport` corre la misma vista previa con todas las líneas en "No importar", sin cambios; la interfaz actual no lo pide y queda igual. Probado contra la base local.
- 2026-11-28 — Pantallas: `/v2/suscripciones` con costo al mes y al año en pesos y dólares por separado (sin TRM), próximo cobro, un panel por tarjeta, etiquetas de prueba (ámbar a 7 días o menos), cuotas y pausa, canceladas plegadas, diálogo de alta y edición con "Más opciones" y menú "···" (Editar, Pausar o Reactivar, Últimos cobros, Cancelar con confirmación). `/v2/ajustes` con tarjetas (desarchivar), categorías con su número de movimientos y diálogo (Archivar pide confirmación), captura de alertas, datos (importar, respaldo JSON y CSV de las 13 tablas, TRM) y apariencia y cuenta (tema, correo, cerrar sesión). `/v2/ajustes/tarjetas/nueva` y `/[id]` con los cuatro bloques, ayudas que aparecen solo al cambiar corte, pago o tasas, intereses "Bloqueado" y "Archivar tarjeta" con confirmación; una tarjeta archivada devuelve 404. `/v2/ajustes/importar` con inicio, archivo inválido, revisión (verificación banco/antes/después, conflictos, nuevos con casilla, revisar al conciliar, no importables, pagos del archivo con "Registrar pago" y ya registrados plegados) y resultado con "Conciliar extracto".
- 2026-11-28 — Decisiones de forma: en el formulario de tarjeta, comisión, cuota de manejo y cuotas en dólares vacías se leen como sin costo y 1 cuota antes de validar (un campo vacío no es un cero, D66). Los nombres de color de v2 siguen la paleta nueva (Azul, Naranja, Lila, Turquesa, Rosa, Gris). "Revisar en el cierre" pasa a "Revisar al conciliar". Nuevo `useToast` en `components/v2` para avisos tras una acción en la misma pantalla.
- 2026-11-28 — Comprobado en el navegador a 1440 px en oscuro y a 360 px sin scroll horizontal: crear, editar (cambio de tarjeta con 36 cuotas en USD), pausar, reactivar, cancelar y "Últimos cobros" de una suscripción; crear y archivar una categoría; agregar y quitar un número alternativo; editar la Visa, crear una tarjeta con campos opcionales vacíos, archivarla y desarchivarla; importar un archivo inválido y uno válido, excluir un nuevo e importar. Después borré la suscripción, la tarjeta, la categoría y los movimientos importados, y devolví a vacío los valores del banco del extracto; la base local quedó como estaba.
- 2026-11-28 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (1003 pruebas), `pnpm test:coverage` (dominio al 100 %), integración local (278 en `lib/`, con la importación), `pnpm build` y `pnpm start` en verde. Sin cambios en `app/(app)`, `app/(auth)`, `components/` fuera de v2, `app/globals.css` ni `DESIGN.md`.

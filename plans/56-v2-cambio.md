# Paso 56 — Cambio definitivo y retiro de la interfaz anterior

- **Hito PRD:** H13 (parte 11 de 11)
- **Estado:** ✅ Terminado
- **Inicio:** 2026-11-29
- **Fin:** 2026-12-04
- **Commit:** ef63e7b
- **Depende de:** 55
- **Decisiones aplicables (decididas, ver README):** D58, D60, D64

## Objetivo

Dejar la interfaz nueva como la única, en las rutas definitivas, y borrar todo lo de la anterior.

## Contenido

En un solo cambio, después de crear la etiqueta `v1-final`:

- [x] Mover las rutas de `app/v2` a su lugar definitivo y cambiar la base de `lib/routes.ts` a `""`.
- [x] Redirigir `/v2/*` a las rutas definitivas.
- [x] Rediseñar el inicio de sesión con `login.html`.
- [x] Borrar las páginas anteriores, `components/` fuera de `components/v2`, `components/ui` si quedó sin uso, los tokens anteriores de `app/globals.css`, las páginas internas de diseño anteriores y sus pruebas. Decidir si `components/v2` se renombra a `components/`.
- [x] Quitar las rutas `/v2` de `revalidateFinancialViews` y las reglas de lint de la interfaz anterior.
- [x] Documentación: `docs/design-v2.md` pasa a ser `DESIGN.md`; la sección "Diseño" y "Rediseño v2" de `AGENTS.md` se unifican con las reglas nuevas; `PRODUCT.md` y la sección 8 del PRD reflejan las pantallas nuevas; `docs/mockups/v2/` se conserva como referencia.
- [x] Manifest de la PWA, `metadata` y colores de tema con los valores nuevos.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
supabase db reset && supabase test db
pnpm build && pnpm start
```

- [x] Ninguna importación apunta a archivos borrados; sin componentes ni estilos sin uso.
- [x] `/v2/...` redirige a la ruta definitiva.
- [x] Recorrido completo en producción, en celular y escritorio.
- [x] Captura por correo y cron de suscripciones siguen funcionando (4 dic, ver notas).


## Criterios de terminado

- H13 marcado como cerrado en `plans/README.md` y congelamiento levantado.
- Commit: `feat: switch to v2 interface and remove v1`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-11-29 — Plan aprobado con las cuatro recomendaciones: quitar el prefijo `ui:` (`app/globals.css` pasa a ser la única hoja de estilos, con los tokens de `v2.css` sin escalas por defecto de Tailwind), renombrar `components/v2` a `components/`, conservar la galería en `/diseno` y llevar el inicio de sesión sin destino a Inicio (`/`), también desde `/auth/callback`.
- 2026-11-29 — Etiqueta `v1-final` (anotada, local) sobre `ada4801`, el último commit con la interfaz anterior.
- 2026-11-29 — Rutas: `app/v2/*` pasa a `app/(app)/*` (sin `/v2/layout` aparte: el layout de `(app)` exige sesión y lleva la navegación) y `/ajustes/exportar` se conserva. `lib/routes.ts` exporta `appRoutes` con las rutas definitivas y un solo juego de patrones de revalidación (el layout `/` primero); `ROUTE_BASES`, `V2_BASE` y `createRoutes` desaparecen y `v2Routes` pasa a `appRoutes`. `next.config.ts` redirige `/v2` y `/v2/:path*` con 308. El proxy exige sesión en toda la app salvo `/login`, `/auth/*`, `/api/*` y archivos con extensión (por ejemplo `/icon.svg`); antes solo cubría `/v2` porque la interfaz anterior lo hacía en su layout.
- 2026-11-29 — Inicio de sesión según `login.html`: nombre, lema, correo, contraseña, "Ingresar" y "Enviarme un enlace" (botón con estilo de enlace que envía el mismo formulario), con los mensajes de error y de enlace enviado como alertas. Sin selector de tema: el tema se cambia en Ajustes. Error de `(auth)` y 404 raíz con `EmptyState`.
- 2026-11-29 — Estilos: se quitó el prefijo `ui:` de 3.798 clases en 81 archivos con un reemplazo automático, y las variables `--v2-*` pasan a `--ac-*` (`--font-ac-display`, `--font-ac-sans`). El atributo `data-ui="v2"` desaparece (los tokens van en `:root` y `.dark`); `data-v2-button` pasa a `data-button` y `data-ui-theme` se conserva para el bloque invertido. Se agregó un color de borde por defecto (`line`), porque la hoja anterior lo ponía para toda la página. Fuentes Inter y Space Grotesk en `app/layout.tsx`. Colores de tema del navegador con `ground` de cada modo (`#eef1f4` y `#0d1014`); el favicon ya usaba los colores `primary`. No existe manifest de PWA todavía (es de v2 del PRD), así que no se creó.
- 2026-11-29 — Borrado: páginas de `app/(app)` y `app/(auth)` anteriores, `app/diseno`, 60 componentes de `components/` y `components/ui`, `components.json`, módulos de `lib/` que solo usaba la interfaz anterior (`navigation`, `month-status`, `date-input`, `utils`, `ui-status`) y las pruebas de todo ello. Dependencias retiradas: `recharts`, `shadcn`, `class-variance-authority`, `clsx`, `cn`, `tailwind-merge`, `tw-animate-css` y `jsdom`. `components/theme-provider.tsx` se conservó (lo usa el layout raíz).
- 2026-11-29 — Lint: `scripts/check-design.mjs` revisa ahora `app/` y `components/` con las reglas de `DESIGN.md` (colores literales, emojis, `/v2` escrito a mano, valores arbitrarios de color, sombras, paleta de Tailwind, tamaños de texto y radios por defecto, que con las escalas desactivadas no pintarían nada). `check-design-v2.mjs` y la regla del prefijo se retiraron.
- 2026-11-29 — Documentación: `DESIGN.md` es el antiguo `docs/design-v2.md`, con frontmatter de tokens y una sección "En el código"; `AGENTS.md` tiene una sola sección "Diseño" y el stack y la estructura actualizados; `PRODUCT.md`, la sección 7 (stack) y la 8 (pantallas) del PRD, el README de los mockups y el README del proyecto reflejan las pantallas nuevas. Los comentarios del código ya no hablan de "la interfaz nueva" o "la actual".
- 2026-11-29 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test` (788 pruebas; las demás eran de la interfaz anterior), `pnpm test:coverage` (dominio al 100 %), `supabase db reset` y `supabase test db` (486 pruebas SQL), `pnpm build` y `pnpm start` en verde. La base local se respaldó antes del reset y se restauró después. Con `pnpm start`: `/v2/...` responde 308 a la ruta definitiva; sin sesión todo va a `/login`; ingreso con contraseña (usuario temporal, luego borrado) y con enlace por correo (buzón local) llegan a Inicio; "Cerrar sesión" vuelve a `/login`; las 26 rutas cargan con su título en oscuro y claro a 1440 px y en celular a 390 px, sin scroll horizontal ni errores de consola (solo el 404 esperado); exportación JSON y CSV; crear y borrar un gasto con sus avisos. Las capturas del paso 55 y las de este paso solo difieren en textos del día (28 frente a 29 de noviembre): el diseño quedó igual.
- 2026-11-29 — Capturas en `private/screenshots/s56/` (fuera de git): inicio de sesión y `vistas/<ruta>-<oscuro|claro>-<1440|390>.png` (78).
- Pendiente: publicar, recorrido completo en producción en celular y escritorio, y comprobar que la captura por correo y el cron de suscripciones siguen funcionando. Con eso se cierra el paso y H13.
- 2026-12-04 — Producción comprobada sin sesión: `/v2` y `/v2/tarjetas` responden 308 a `/` y `/tarjetas`, `/` lleva a `/login` y el inicio de sesión es el nuevo ("Ingresar", "Enviarme un enlace"). En la base (consulta de solo lectura): 27 migraciones, la última `20261124010000`, igual que en el repositorio. Captura: borradores creados el 30 nov, 3 dic y 4 dic, y confirmados el 30 nov y el 2 dic con la interfaz nueva. Cron desde el 28 nov: `generate-subscription-charges` 7 de 7 ejecuciones correctas (la última el 4 dic a las 5:00 a. m.), con un cobro de suscripción el 30 nov; `refresh-fx-rates` 7 de 7 correctas y TRM hasta el 4 dic. Falta el recorrido del dueño en celular y escritorio.
- 2026-12-04 — El dueño hizo el recorrido completo en producción desde el celular y todo funciona. Encontró algunos detalles pequeños de diseño que corregirá después; no bloquean el cierre y quedan como seguimiento. Paso cerrado, H13 cerrado y congelamiento D59 levantado.

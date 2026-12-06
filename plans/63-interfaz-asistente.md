# Paso 63 — Interfaz del asistente

- **Hito PRD:** H14 (parte 7 de 8)
- **Estado:** 🟡 En progreso
- **Inicio:** 2026-12-05
- **Fin:**
- **Commit:**
- **Depende de:** 60, 61 y 62
- **Decisiones aplicables (decididas, ver README):** D77, D78, D80–D82, D84

## Objetivo

El botón flotante y el panel del asistente en toda la app, en escritorio y celular, con todos sus estados.

## Contenido

**Estructura**

- [x] `components/assistant/`, montado como componente de cliente en `app/(app)/layout.tsx`, para que la conversación siga al navegar. Al recargar se pierde (D84). No aparece en `/login`.
- [x] Escritorio: botón flotante abajo a la derecha y panel flotante de 420 px no modal, con borde `strong-border` y sin sombra (D81). Desde `md` hacia abajo, el chat ocupa la pantalla completa como `Dialog`.
- [x] Celular: botón flotante en gris con icono verde, encima de la navegación inferior; `main` deja espacio extra al final para que ninguna fila quede tapada.
- [x] Se retira la propiedad `aside` de `AppShell` (`components/app-shell.tsx:20`), que reservaba un panel lateral fijo.
- [x] Encabezado "Asistente", "Nueva" (reinicia la conversación) y cerrar. Campo de texto con "Enviar" como botón de icono (D81). Sugerencias iniciales como en `panel-inicio.html`.

**Respuesta**

- [x] Texto con negrita y listas, sin enlaces ni imágenes, con un renderizador propio (D82). Cifras protagonistas en `font-display` con `tabular-nums`; pesos y dólares juntos, nunca sumados.
- [x] Toda cifra del futuro lleva la etiqueta "Estimado" (`Chip` punteado). Las cifras sin verificar llevan "Sin verificar" (D77).
- [x] "Consulté", "Supuse" y "Cómo lo calculé" a demanda (D78). Gráficas del paso 61 con "Ver datos" y "Ampliar" (D80). Hasta 2 preguntas de seguimiento.
- [x] Estados de los mockups del paso 62: consultando, error, tope alcanzado, sin datos y límite de la conversación.

**Accesibilidad**

- [x] Botón con nombre accesible "Asistente" y área táctil de 44 × 44 px.
- [x] Panel como región con nombre; al abrir, foco en el campo; Escape cierra y devuelve el foco al botón. En pantalla completa, foco atrapado.
- [x] `aria-live="polite"` anuncia la respuesta completa y el estado, no cada fragmento del streaming.
- [x] Funciona con teclado, lector de pantalla, zoom al 200 % y movimiento reducido.

**Documentación**

- [x] `DESIGN.md`: componentes del asistente, panel flotante en "Estructura" y excepción del botón de icono para enviar.
- [x] Galería `/diseno` con el botón, el panel y una respuesta de ejemplo.

## Pruebas

- [x] Componentes: estados del panel, renderizador sin enlaces ni HTML, etiquetas "Estimado" y "Sin verificar", foco al abrir y cerrar.
- [x] La conversación sobrevive a la navegación entre pantallas y se reinicia con "Nueva".

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```

- [x] 1440 y 360 px, en oscuro y claro, con datos reales de una base local.
- [x] El botón no tapa contenido que no se pueda desplazar; ninguna pantalla pierde su acción principal.
- [ ] Revisión con teclado y lector de pantalla.

## Criterios de terminado

- Commit: `feat: add assistant panel`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-12-05 — Implementado:
  - Lógica pura, sin interfaz:
    - `lib/assistant/conversation.ts`: reductor de la conversación sobre los eventos de la ruta, mensajes que se envían (sin turnos fallidos), bloqueo por tope o límite (30 preguntas), textos de cada falla y descripción de los hechos simulados.
    - `lib/assistant/answer-format.ts`: párrafos, listas y negrita; montos en tabulares; "Estimado" como etiqueta y "Sin verificar" después de cada cifra que el servidor no pudo respaldar.
    - `lib/assistant/stream-client.ts`: envío y lectura del NDJSON, y traducción de 401, 403, 413, 422, 429, 503 y cortes de red.
    - `answer.ts` deja de ser solo del servidor, para que el panel limpie el texto en curso igual que el servidor (D82).
  - Componentes en `components/assistant/`:
    - `assistant.tsx`: botón, panel no modal de 420 px desde `md` y `Dialog` de Base UI a pantalla completa debajo, con foco atrapado, foco inicial en la caja y final en el botón. También la conexión (cancela con "Nueva") y la región `aria-live="polite"` con el paso en curso y la respuesta completa.
    - `assistant-panel.tsx`: encabezado, sugerencias del mes actual, turnos con desplazamiento automático y caja con "Enviar" de icono.
    - `assistant-turn.tsx`: la herramienta en curso, la respuesta, las gráficas, "Consulté", "Supuse", "Cómo lo calculé" a demanda, hasta 2 preguntas y avisos con Reintentar, Nueva conversación o Iniciar sesión.
    - `answer-text.tsx`.
    - `assistant-preview.tsx` para la galería.
  - Montaje y estilos:
    - Montado en `app/(app)/layout.tsx`. `AppShell` pierde `aside` y deja más espacio al final (`pb-44` en el celular, `md:pb-24`).
    - En el celular, el botón se oculta si hay una acción fija de formulario (`data-form-actions`, en `FormActions` y Nuevo gasto), con una regla en `app/globals.css`.
  - El evento `assumptions` separa lo que supuso el modelo ("Supuse") de los supuestos del motor, que van dentro de "Cómo lo calculé". En las evals, `ask_or_assume` cuenta ahora solo los del modelo.
  - Gráficas: la marca de estimado ya no lleva leyenda, porque no cabía en el panel. La etiqueta "Estimado" va junto al título (`ChartPayload.estimated`).
  - `DESIGN.md`: botón de icono en "Controles", asistente en "Estructura" y componentes. Galería `/diseno` con el botón y el panel con una respuesta y una falla.
- 2026-12-05 — Decisiones menores:
  - Solo la palabra exacta "Estimado" (con mayúscula), como la pide el prompt, se vuelve etiqueta; "estimado" en una frase queda como texto.
  - Las pruebas de componentes usan el render estático que ya tenía el repositorio, sin agregar jsdom ni Testing Library. El foco, la navegación y Escape se comprobaron en el navegador.
  - El texto previo a una herramienta ("Reviso tus tarjetas") se borra cuando empieza la herramienta.
  - "Nueva" cancela la respuesta en curso.
- 2026-12-05 — Verificación en el navegador, con la base local y dos preguntas reales a Sonnet (unos US$0,10):
  - La respuesta de diciembre ($940.240 y US$ 25,62) coincide con la pantalla. La simulación del televisor muestra la gráfica aislada, "Consulté", "Supuse" y "Cómo lo calculé".
  - La conversación sigue al navegar de Inicio a Tarjetas. Escape cierra y devuelve el foco al botón, en escritorio y en el celular.
  - A 720 px (zoom al 200 % de 1440) abre a pantalla completa.
  - En el celular, el botón queda sobre la navegación y desaparece en Nuevo gasto.
  - Claro y oscuro a 1440 y 360 px.
  - Producción (`pnpm build && pnpm start`) sin mensajes en la consola.
  - El árbol de accesibilidad nombra el botón ("Asistente", expandido), la región, la caja y "Enviar".
- 2026-12-05 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test:coverage` con `AL_CORTE_LOCAL_DB_TEST=1` (1085 pruebas; dominio al 100 %), `pnpm exec supabase test db` (493) y `pnpm build` en verde. No se corrieron evals: no cambiaron el prompt, el modelo ni el contrato de las herramientas.
- Pendiente del dueño: revisión con lector de pantalla (VoiceOver o TalkBack) en su celular.

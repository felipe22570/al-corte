# Paso 63 — Interfaz del asistente

- **Hito PRD:** H14 (parte 7 de 8)
- **Estado:** ⬜ Pendiente
- **Inicio:**
- **Fin:**
- **Commit:**
- **Depende de:** 60, 61 y 62
- **Decisiones aplicables (decididas, ver README):** D77, D78, D80–D82, D84

## Objetivo

El botón flotante y el panel del asistente en toda la app, en escritorio y celular, con todos sus estados.

## Contenido

**Estructura**

- [ ] `components/assistant/`, montado como componente de cliente en `app/(app)/layout.tsx`, para que la conversación siga al navegar. Al recargar se pierde (D84). No aparece en `/login`.
- [ ] Escritorio: botón flotante abajo a la derecha y panel flotante de 420 px no modal, con borde `strong-border` y sin sombra (D81). Desde `md` hacia abajo, el chat ocupa la pantalla completa como `Dialog`.
- [ ] Celular: botón flotante en gris con icono verde, encima de la navegación inferior; `main` deja espacio extra al final para que ninguna fila quede tapada.
- [ ] Se retira la propiedad `aside` de `AppShell` (`components/app-shell.tsx:20`), que reservaba un panel lateral fijo.
- [ ] Encabezado "Asistente", "Nueva" (reinicia la conversación) y cerrar. Campo de texto con "Enviar" como botón de icono (D81). Sugerencias iniciales como en `panel-inicio.html`.

**Respuesta**

- [ ] Texto con negrita y listas, sin enlaces ni imágenes, con un renderizador propio (D82). Cifras protagonistas en `font-display` con `tabular-nums`; pesos y dólares juntos, nunca sumados.
- [ ] Toda cifra del futuro lleva la etiqueta "Estimado" (`Chip` punteado). Las cifras sin verificar llevan "Sin verificar" (D77).
- [ ] "Consulté", "Supuse" y "Cómo lo calculé" a demanda (D78). Gráficas del paso 61 con "Ver datos" y "Ampliar" (D80). Hasta 2 preguntas de seguimiento.
- [ ] Estados de los mockups del paso 62: consultando, error, tope alcanzado, sin datos y límite de la conversación.

**Accesibilidad**

- [ ] Botón con nombre accesible "Asistente" y área táctil de 44 × 44 px.
- [ ] Panel como región con nombre; al abrir, foco en el campo; Escape cierra y devuelve el foco al botón. En pantalla completa, foco atrapado.
- [ ] `aria-live="polite"` anuncia la respuesta completa y el estado, no cada fragmento del streaming.
- [ ] Funciona con teclado, lector de pantalla, zoom al 200 % y movimiento reducido.

**Documentación**

- [ ] `DESIGN.md`: componentes del asistente, panel flotante en "Estructura" y excepción del botón de icono para enviar.
- [ ] Galería `/diseno` con el botón, el panel y una respuesta de ejemplo.

## Pruebas

- [ ] Componentes: estados del panel, renderizador sin enlaces ni HTML, etiquetas "Estimado" y "Sin verificar", foco al abrir y cerrar.
- [ ] La conversación sobrevive a la navegación entre pantallas y se reinicia con "Nueva".

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```

- [ ] 1440 y 360 px, en oscuro y claro, con datos reales de una base local.
- [ ] El botón no tapa contenido que no se pueda desplazar; ninguna pantalla pierde su acción principal.
- [ ] Revisión con teclado y lector de pantalla.

## Criterios de terminado

- Commit: `feat: add assistant panel`.

## Notas de progreso

<!-- Fecha — nota -->

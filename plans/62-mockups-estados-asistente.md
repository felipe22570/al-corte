# Paso 62 — Mockups de los estados que faltan

- **Hito PRD:** H14 (parte 6 de 8)
- **Estado:** ⬜ Pendiente
- **Inicio:**
- **Fin:**
- **Commit:**
- **Depende de:** ninguno (sin código de producto; puede hacerse en paralelo, antes del 63)
- **Decisiones aplicables (decididas, ver README):** D77, D78, D80–D82, D84

## Objetivo

Completar la referencia visual del asistente antes de construir la interfaz, como el paso 22 hizo con los meses.

## Contenido

En `docs/mockups/chat/`, con datos ficticios y el sistema de `DESIGN.md`:

- [ ] Estados nuevos: el agente consultando o calculando (con el nombre de la herramienta en curso), error, tope de gasto alcanzado, respuesta sin datos, cifra "Sin verificar" y límite de la conversación.
- [ ] "Cómo lo calculé" desplegado: una simulación (hechos y supuestos) y un cálculo (código y salida).
- [ ] Gráfica ampliada con su tabla (D80) y "Ver datos" en la respuesta.
- [ ] Panel en modo claro y botón cerrado en escritorio.
- [ ] Ajustes a los mockups existentes según las decisiones: panel y botón sin sombra, con borde `strong-border` (D81); "Supuse" en lugar de "Asumí" (D78); "Enviar" como botón de icono, no como acción principal (D81); la simulación con los números de una tarjeta con intereses sobre saldo, como las del dueño; sin la sugerencia "Compáralo con 2025" (no hay datos de antes de noviembre de 2026).
- [ ] `README.md` de los mockups actualizado. `confirmar-cambio.html` queda como referencia de la segunda etapa.

## Verificación

- [ ] Revisión y aprobación del dueño.
- [ ] Ningún color, radio ni estilo de texto fuera de `app/globals.css`; sin sombras.

## Criterios de terminado

- Commit: `docs: add missing assistant states to mockups`.

## Notas de progreso

<!-- Fecha — nota -->

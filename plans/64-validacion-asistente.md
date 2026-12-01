# Paso 64 — Validación del asistente con uso real

- **Hito PRD:** H14 (parte 8 de 8)
- **Estado:** ⬜ Pendiente
- **Inicio:**
- **Fin:**
- **Commit:**
- **Depende de:** 57 a 63, desplegados
- **Decisiones aplicables (decididas, ver README):** D67–D87

## Objetivo

Comprobar en producción, con las preguntas reales del dueño, que el asistente responde lo mismo que las pantallas, a un costo y una latencia aceptables y sin salirse de sus límites.

## Contenido

- [ ] Despliegue: migración del paso 59 en producción y variables en Vercel (`AI_MODEL_ASSISTANT` si cambia el valor por defecto y `AI_ASSISTANT_MONTHLY_BUDGET_USD` si no es US$10). Lo hace el dueño.
- [ ] Una a dos semanas de uso real, en el computador y en el celular.

## Verificación

- [ ] Número de preguntas y porcentaje que el dueño confirma correctas al compararlas con las pantallas (meses, extracto, tarjeta y movimientos).
- [ ] Cifras "Sin verificar" en uso real y su causa.
- [ ] Costo por pregunta y total del periodo dentro del tope del asistente; el tope de la captura sin afectar.
- [ ] Latencia por turno, p50 y p90, desde `ai_usage`.
- [ ] Revisión en el celular: botón, pantalla completa, gráficas y "Ampliar".
- [ ] En producción: la página de gráficas no hace peticiones de red; la ruta rechaza solicitudes sin sesión y de otro origen; los logs de Vercel no tienen contenido de conversaciones.
- [ ] Decidir con la evidencia si "Simulador de abono a capital" y "Costo del pago mínimo" de v2 quedan cubiertos por el asistente (D86).
- [ ] `pnpm test:ai` con resultados anotados si cambió el prompt o el modelo durante la validación.

## Criterios de terminado

- H14 marcado como cerrado en `plans/README.md`.
- Commit: `chore: close H14 assistant`.

## Notas de progreso

<!-- Fecha — nota -->

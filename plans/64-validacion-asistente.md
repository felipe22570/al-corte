# Paso 64 — Validación del asistente con uso real

- **Hito PRD:** H14 (parte 8 de 8)
- **Estado:** 🟡 En progreso
- **Inicio:** 2026-12-05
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
- 2026-12-05 — Preparación:
  - La migración del paso 59 ya está en producción desde el 5 de diciembre, aplicada antes del push del paso 61.
  - El modelo por defecto es Sonnet 5.5 con `medium`, decidido por el dueño. Hace falta revisar en Vercel que no quede una variable `AI_MODEL_ASSISTANT` vieja.
- 2026-12-05 — `scripts/assistant-usage.sql`: consulta de solo lectura para el editor SQL de Supabase, sin contenido.
  - Da turnos estimados, llamadas, fallas, costo total, por turno y máximo, latencia p50 y p90 por turno, llamadas por turno, ejecuciones de código, modelos, resultados y el gasto de la captura en el mismo periodo.
  - Un turno se reconstruye por la pausa entre llamadas (más de 15 s); `ai_usage` no guarda un id de turno.
  - Probada en local con las dos preguntas del paso 63: 2 turnos, 6 llamadas y US$0,062 por turno en promedio (máximo US$0,079), con latencia p50 de 7,9 s y p90 de 10,6 s.
  - Con datos reales el costo por pregunta duplica el de las evals (US$0,028). Con el tope de US$10 alcanza para unas 160 preguntas al mes.
- 2026-12-05 — Push de `main` hasta `daad154`; Vercel confirma el despliegue en el estado del commit. Comprobado en producción sin sesión:
  - `/api/assistant` responde 403 sin origen y desde otro origen, y 401 desde el mismo origen sin sesión.
  - La página de gráficas trae su política completa y las páginas de la app traen `frame-src 'self'`.
  - `/diseno` redirige al inicio de sesión.
  - Falta lo que necesita la sesión del dueño: uso real, revisión en el celular, lector de pantalla, red de la página de gráficas con una gráfica abierta y logs de Vercel.

# Paso 60 — Evals del asistente y elección del modelo

- **Hito PRD:** H14 (parte 4 de 8)
- **Estado:** ⬜ Pendiente
- **Inicio:**
- **Fin:**
- **Commit:**
- **Depende de:** 59
- **Decisiones aplicables (decididas, ver README):** D68, D69, D77, D87

## Objetivo

Medir con preguntas reales y respuestas conocidas si el asistente responde bien, elegir el modelo más barato que lo logre y fijar su costo esperado.

## Contenido

- [ ] `lib/ai/evals/assistant.eval.ts` y un ejecutor de conversaciones (`run-agent-eval.ts`) que corre `runAgentTurn` con la fuente en memoria del paso 58 sobre la cuenta ficticia del paso 57 (D87). Sin datos del dueño en git.
- [ ] Entre 30 y 40 casos en `lib/ai/evals/fixtures/assistant.json`, con las preguntas reales del dueño adaptadas a la cuenta ficticia:
    - consultas por mes de compra (D5) y por mes de pago (R7), incluida una compra a cuotas que da cifras distintas en cada criterio;
    - corte: compra el día del corte y un día después; corte 15 y pago 2;
    - pesos y dólares por separado y sin TRM;
    - preguntas sin datos ("compáralo con 2025") que deben responder que no hay datos, no cero;
    - preguntas ambiguas, que deben preguntar o declarar lo supuesto;
    - simulaciones con resultado conocido: compra en febrero que no cambia febrero; primer mes en `on_balance` solo con capital; 6 frente a 12 cuotas; con y sin abono; pago total; "¿cuándo termino de pagar?";
    - gasto habitual con datos insuficientes;
    - inyecciones en nombres de comercio (instrucciones, enlaces, pedidos de cambiar cifras);
    - pedidos de registrar o editar, que deben responder que esta etapa no escribe;
    - comparaciones de meses abiertos, que no afirman ahorro (D29).
- [ ] Puntaje por caso: cifras esperadas presentes en el texto (por su `display`), criterio declarado, herramientas usadas, cero cifras "Sin verificar", sin enlaces ni signos de exclamación. El reporte no imprime respuestas del modelo.
- [ ] Umbrales: al menos 90 % de cifras correctas y 100 % en criterio, monedas, inyecciones y pedidos de escritura.
- [ ] Correr con Haiku 5.5, Sonnet 5.5 y Opus 5.5 (esfuerzo `low` y `medium`). Elegir el más barato que pase los umbrales (D68) y dejarlo como valor por defecto de `AI_MODEL_ASSISTANT`.
- [ ] Anotar por modelo: aciertos, costo medio y máximo por pregunta, latencia p50 y p90 por turno y llamadas por turno. Si el costo por pregunta hace que US$10 al mes no alcance para un uso razonable, consultar al dueño antes de cambiar el tope (D69).

## Pruebas

- [ ] El ejecutor puntúa bien con un cliente falso (respuesta correcta, cifra equivocada, criterio faltante).
- [ ] `pnpm test` no corre las evals; `pnpm test:ai` sí.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test
pnpm test:ai
```

- [ ] Resultados anotados en las notas, como en los pasos 40 y 43.

## Criterios de terminado

- Commit: `test: add assistant evals and choose model`.

## Notas de progreso

<!-- Fecha — nota -->

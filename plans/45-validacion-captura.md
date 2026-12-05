# Paso 45 — Validación de H12

- **Hito PRD:** H12 (parte 6 de 6)
- **Estado:** ✅ Terminado
- **Inicio:** 2026-11-24
- **Fin:** 2026-12-04
- **Commit:**
- **Depende de:** 40 a 44, desplegados
- **Decisiones aplicables (decididas, ver README):** D42–D47

## Objetivo

Comprobar en producción que la captura funciona, que es segura y que no altera ningún cálculo hasta confirmar.

## Verificación

En producción, solo lo que las pruebas automáticas no pueden cubrir (simplificado el 27 de noviembre de 2026, ver registro de decisiones):

- [x] Una semana de uso real (25 nov – 1 dic): porcentaje de alertas de tarjeta de crédito que llegan como borrador y porcentaje confirmado sin cambios (`changed_fields`). Anotar en las notas.
- [x] Apagar la captura desde Ajustes rechaza nuevas solicitudes (`pnpm probe:ingest <url> --capture-off` da 403) y encenderla la recupera. Comprobado por el dueño el 27 nov.
- [x] Gasto de IA del periodo dentro del tope. Noviembre: US$0,258 (5,2 % de US$5), ver notas del 4 dic.
- [x] `pnpm test:ai` con resultados anotados (24 nov, ver notas).
- [x] Revisión del dueño en el celular, de la alerta a la confirmación.

Cubierto por pruebas automáticas y por el uso real, sin repetirlo en producción:

- Firma ausente, inválida o vieja, cuerpo grande y solicitud repetida: pruebas de `lib/ingest` y pgTAP `230-alert-ingest`, probe local del 24 nov (7/7). En producción, una solicitud sin firma ya dio 401 y las firmadas por el script crean borradores, lo que confirma el secreto de Vercel.
- Correo reenviado o con encabezados falsos: el script solo busca los remitentes exactos del banco y exige DKIM del dominio del remitente en el encabezado de Google (pruebas del paso 44). Un borrador nunca se confirma solo.
- Logs sin frases ni respuestas del modelo: el código no los escribe (revisado en local en los pasos 42 y 43 y en el probe del 24 nov); `ai_usage` no tiene columnas de contenido.
- Borradores fuera de totales, meses y cupo: pgTAP `220-transaction-drafts` y la prueba de lectores de `transaction_drafts`; ninguna vista los lee.
- Rotación del secreto y revocación del acceso de Google: procedimientos documentados en `integrations/apps-script/README.md`, con `pnpm probe:ingest --rotation` para comprobar la rotación cuando haga falta. La revocación la garantiza Google.

## Criterios de terminado

- H12 marcado como cerrado en `plans/README.md`.
- Commit: `chore: close H12 email capture`.

## Notas de progreso

<!-- Fecha — nota -->

2026-11-24 — Plan aprobado (ver registro de decisiones). Preparación:
- `changed_fields` en `transaction_drafts` (migración `20261124010000_draft_changed_fields.sql`): `capturedChanges` en `lib/draft-form.ts` compara lo que propuso la captura (tarjeta, tipo, fecha, valor, moneda, comercio y las sugerencias de categoría, cuotas e internacional) con lo confirmado. `confirmDraft` carga la propuesta con `loadDraftProposal` y la RPC guarda los nombres, sin repetir, en la misma transacción. La llamada anterior sin la lista sigue funcionando. pgTAP `240-draft-changed-fields.test.sql` y pruebas de Vitest para la función, la consulta y la acción.
- `scripts/ingest-probe.mjs` (`pnpm probe:ingest <url> [--capture-off | --rotation]`): pide el secreto sin mostrarlo, imprime solo códigos y resultados. Probado contra `pnpm start` local con Supabase local, un usuario y un secreto temporales (borrados al terminar): 7/7 en modo normal (sin firma, otro secreto y firma de 6 minutos dan 401; 5 KB da 413; alerta sin tarjeta da `ignored`; alerta de prueba `created` y repetida `duplicate`), 7/7 con la captura apagada (403) y rotación 2/2. Un solo borrador creado y ninguna frase en el log del servidor.
- Evals: nuevo caso de `extractUnknownAlert` con el formato real del avance virtual (coma de miles, hora antes de la fecha, "T.Credito" y otra cuenta `*0000`). `pnpm test:ai` (claude-opus-5-5, 24 nov): `smokeCheck` 4 casos al 100 % (US$0,012); `interpretTransactionAlert` 5 casos: subscriptionId 4/4, categoryId 3/3, installmentsCount 5/5, billingCurrency 4/4, isInternational 2/2; `extractUnknownAlert` 5 casos: type, amountText, currency y dateText 5/5, timeText y last4 4/4; verificación literal 5/5. Costo acumulado US$0,125. Sin cambios de prompt ni de modelo.

2026-11-27 — Verificación simplificada por decisión del dueño: en producción quedan la semana de uso, el interruptor de captura, el gasto de IA y la revisión en el celular. Lo demás queda como cubierto por pruebas automáticas y procedimientos documentados (ver la sección de verificación).

2026-11-27 — Interruptor de captura comprobado por el dueño. Gasto de IA de noviembre a la fecha: US$0,221 (21 llamadas el 24 nov, todas `ok`, ninguna `budget_exceeded`; 14 `interpretTransactionAlert` US$0,171 y 7 `extractUnknownAlert` US$0,050), 4,4 % del tope predeterminado de US$5. Sin borradores nuevos desde el 24 nov: el dueño confirma que no hizo compras con tarjeta en esos días. La captura quedó apagada tras la prueba del interruptor (27 nov, 7:06 p. m.) y hay que volver a encenderla. Borradores confirmados: 9, de ellos 1 con `changed_fields` (sin cambios); los demás se confirmaron antes del despliegue de `changed_fields` o se enlazaron.

2026-12-04 — Datos de producción (consulta de solo lectura con `supabase db query --remote --read-only`, solo conteos y fechas):
- La captura se volvió a encender el 27 nov a las 7:14 p. m., ocho minutos después de la prueba del interruptor, y sigue encendida: la semana de uso tuvo captura.
- Semana del 25 nov al 1 dic: 3 borradores, los tres del 30 nov, todos confirmados con su movimiento. Uno sin cambios, uno con cambio de cuotas (`installments`) y uno con `changed_fields` nulo (confirmado el 2 dic; nulo significa enlazado o desconocido). Confirmados sin cambios: 1 de 2 medibles. Muestra muy pequeña para sacar conclusiones.
- En esa semana no hay compras ni avances registrados a mano: ninguna compra con tarjeta entró por fuera de la captura. El porcentaje de alertas que llegan como borrador necesita el número de alertas de tarjeta de crédito en Gmail esa semana, que la base no conoce.
- Después de la semana: borradores nuevos el 3 y el 4 dic, pendientes de confirmar.
- Gasto de IA de noviembre: US$0,258068 en 24 llamadas, todas `ok` (17 `interpretTransactionAlert` US$0,208 y 7 `extractUnknownAlert` US$0,050), 5,2 % del tope de US$5. Diciembre a la fecha: US$0,024 en 2 llamadas.

2026-12-04 — El dueño confirma que la captura recogió todas las alertas de tarjeta de crédito que esperaba en la semana (100 % llegaron como borrador) y que revisó en el celular el camino de la alerta a la confirmación sin problemas. Confirmados sin cambios: 1 de los 2 medibles, con una muestra de 3 borradores. Paso cerrado y H12 cerrado.

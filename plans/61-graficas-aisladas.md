# Paso 61 — Gráficas aisladas

- **Hito PRD:** H14 (parte 5 de 8)
- **Estado:** ✅ Terminado
- **Inicio:** 2026-12-05
- **Fin:** 2026-12-05
- **Commit:** e4663bb
- **Depende de:** 59 (puede avanzar en paralelo con el 60)
- **Decisiones aplicables (decididas, ver README):** D79, D80

## Objetivo

Que el asistente pueda dibujar gráficas con Vega-Lite sin que una especificación maliciosa pueda ejecutar código, pedir datos por red ni alcanzar la sesión.

## Situación de partida (verificada el 30 de noviembre de 2026)

- Versiones: vega 6.4.0, vega-lite 6.5.0, vega-interpreter 2.3.2, vega-expression 6.2.2, vega-functions 6.2.1 y vega-selections 6.1.5; solo ESM.
- CVE-2025-59840 (vega 6.2.0), CVE-2025-66648 (vega-functions 6.1.1) y CVE-2025-65110 (vega-selections 6.1.2) atravesaron el modo intérprete. Todas necesitan expresiones o selecciones en la especificación.
- No hay un cargador oficial que niegue la red; `vega-embed` acepta URLs como especificación y trae el enlace al editor.
- La app no tiene ninguna política de seguridad de contenido.

## Contenido

**Herramienta Graficar y subconjunto cerrado (D79)**

- [x] Herramienta del asistente con esquema Zod estricto: tipo (`bar`, `line`, `area`, `point`, `arc`, `rule`, `text`), apilado o agrupado, hasta 2 capas, título, títulos de ejes, campos por canal (`x`, `y`, `color`, `theta`, `xOffset`, `tooltip`), `timeUnit` en fechas y orden. Los datos van por referencia: `resultId` y la ruta de filas o grupos de ese resultado.
- [x] Sin expresiones, `params`, selecciones, transformaciones con texto, `url`, `href`, `image`, `usermeta`, `datasets`, `config` ni `$schema` externo. El modelo nunca copia números a la gráfica: el servidor adjunta las filas del resultado.
- [x] El servidor compila a Vega-Lite, aplica el tema (colores de los tokens de ambos temas, Inter y Space Grotesk, ejes y rejilla; series por tarjeta con `card-N`; pesos y dólares nunca en el mismo eje) y vuelve a recorrer el JSON compilado rechazando cualquier clave prohibida.
- [x] Límites: especificación de 20 KB y 500 filas. Errores con mensaje para que el modelo corrija.

**Render aislado**

- [x] Página de gráficas servida por la app con sus propios encabezados: `default-src 'none'`, `script-src 'self'`, `img-src data:`, `connect-src 'none'`, `frame-ancestors 'self'` y lo mínimo de estilos que Vega necesite en SVG (verificar al implementar). Sin `unsafe-eval`.
- [x] Se carga en un `iframe` con `sandbox="allow-scripts"` (sin `allow-same-origin`), solo cuando hay una gráfica que mostrar. Recibe la especificación por `postMessage` y solo de la ventana que la contiene; devuelve su alto.
- [x] Dentro: `vega.parse(spec, null, { ast: true })` con `expressionInterpreter`, render SVG, un cargador cuyos `sanitize`, `load`, `http` y `file` rechazan todo, y nada en `window`. Sin `vega-embed`.
- [x] Cómo se construye y se sirve el código de Vega dentro de la página (paquete propio o copia de los archivos compilados) se decide al implementar, comprobando que funcione con origen opaco y sin `unsafe-eval`.

**Accesibilidad y vista ampliada (D80)**

- [x] El `iframe` lleva como `title` el título de la gráfica. Fuera del marco, "Ver datos" muestra una tabla con las mismas filas.
- [x] "Ampliar" abre un diálogo (pantalla completa en el celular) con la gráfica más grande y la tabla. Sin descarga.
- [x] Componente en `components/assistant/` y ejemplo en la galería `/diseno`.

**Dependencias nuevas** (justificadas como pide `AGENTS.md`): `vega` (runtime), `vega-lite` (compilador) y `vega-interpreter` (evaluación sin `eval`), en su última versión. Comprobar que `pnpm why` resuelve vega-functions ≥ 6.1.1, vega-selections ≥ 6.1.2, vega-expression ≥ 6.1.0 y vega-interpreter ≥ 2.2.1. Revisar los avisos de seguridad de vega en cada actualización.

## Pruebas

- [x] Batería de especificaciones maliciosas rechazadas: `data.url`, `image` con URL, `href`, `calculate` y `filter` con expresión, `params` y selecciones, `signal` y `expr` en cualquier nivel, `datasets`, `usermeta`, tamaño excesivo, campos que no existen en el resultado y `resultId` de otro turno.
- [x] Compilación correcta de los tipos admitidos con datos ficticios, en pesos y en dólares por separado.
- [x] Evals (`pnpm test:ai`): gráfica de gasto por categoría y por mes; un comercio que pide poner un enlace o una imagen no produce ninguno.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```

- [x] Con las herramientas del navegador: la página de gráficas no hace ninguna petición de red después de cargar y no registra violaciones de la política de seguridad; desde el marco no se puede leer `document.cookie` ni el DOM de la app.
- [x] Gráficas en oscuro y claro, a 1440 y 360 px.

## Criterios de terminado

- Commit: `feat: add sandboxed assistant charts`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-12-05 — Dependencias: `vega` 6.4.0, `vega-lite` 6.5.0 y `vega-interpreter` 2.3.2 (últimas). `pnpm why` resuelve vega-functions 6.2.1, vega-selections 6.1.5, vega-expression 6.2.2 y vega-interpreter 2.3.2. Los avisos de GitHub de los seis paquetes no traen nada nuevo desde el 30 de noviembre. Además, `esbuild` 0.28.2 como dependencia de desarrollo: Vega 6 se publica como ESM con imports sin resolver (`vega-interpreter` importa `vega-util`) y la página no admite mapas de imports en línea ni `unsafe-eval`.
- 2026-12-05 — Implementado:
  - `lib/assistant/chart.ts` (Graficar): esquema Zod cerrado (`.strict()`, rechaza claves desconocidas). En la API va sin `strict`, porque sus canales opcionales no caben en el límite de 24.
    - Datos por referencia (`resultId`, `path` y `unnest` opcional). Las rutas solo recorren propiedades propias.
    - El servidor arma Vega-Lite con nombres de campo propios (`x`, `y_label`, `color_order`…), compila a Vega, quita `$schema` y recorre el JSON con `findForbidden`.
    - Títulos y series con un conjunto de caracteres seguro: sin comillas, llaves, corchetes, barras invertidas ni enlaces. Los nombres de tarjeta de la leyenda se limpian igual.
    - La codificación `order` evita que Vega-Lite escriba el dominio de colores dentro de una expresión `indexof(...)`. Una prueba vigila que ningún nombre de tarjeta quede en una expresión.
  - Tema con tokens `ac:*` que la página cambia por los colores de `--ac-*` del contenedor. Por eso sigue el modo claro y el oscuro, y también los bloques con `data-ui-theme`. Cada tarjeta usa su color `card-N`; "Hoy" va en `dashed` y el escenario en `primary`.
  - Lo estimado va punteado en líneas y reglas y con opacidad en barras, áreas y tortas, con la leyenda "Registrado / Estimado". En las líneas, el último punto registrado se repite como estimado para que el tramo punteado empiece donde termina el sólido.
  - Límites: entrada y especificación de 20 KB, 500 filas y 6 colores. Una moneda por gráfica: pesos y dólares nunca comparten gráfica.
  - Una ruta que llega a una hoja (`total.COP.amount`, `paymentMonth.display`) lee el valor completo. Haiku lo intentó en las evals.
  - `lib/assistant/chart-safety.ts`: lo que comparten el servidor y la página (límites, texto seguro, claves prohibidas, paleta y forma del mensaje).
  - Página aislada: `public/assistant-chart/index.html` y `frame.css`, más `frame.js`, que genera `scripts/build-chart-frame.mjs` (IIFE, nada en `window`) antes de `next dev` y `next build`, fuera de git.
    - Por dentro: `vega.parse(spec, undefined, { ast: true })`, `expressionInterpreter`, render SVG, un cargador que rechaza `load`, `sanitize`, `http` y `file`, y la misma revisión de claves.
    - Solo acepta mensajes de la ventana que la contiene y con la forma exacta. Responde `ready`, `rendered` con el alto o `failed`.
  - Política (`next.config.ts`): `default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; font-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts`.
    - Vega pone los estilos del SVG por CSSOM, así que no hace falta `unsafe-inline`.
    - La directiva `sandbox` mantiene el origen opaco aunque se abra la página sola.
    - Las páginas de la app llevan `frame-src 'self'`: un marco con `allow-scripts` puede navegarse a sí mismo, y así no puede ir a otro origen.
  - Fuentes: la página no puede cargarlas. La app le pasa los bytes de su Inter (la cara latina de `--font-ac-sans`, leída una vez) y la página los registra con `FontFace`.
  - `components/assistant/assistant-chart.tsx`: `iframe` con `sandbox="allow-scripts"`, `title` igual al de la gráfica y alto devuelto por la página. Lo acompañan "Ver datos" (tabla con las mismas filas y los `display` de `lib/format.ts`) y "Ampliar" (diálogo, a pantalla completa en el celular, con la gráfica de 360 px y la tabla). Sin descarga. Hay ejemplo en `/diseno` con datos ficticios compilados por Graficar (`lib/assistant/chart-samples.ts`).
  - Agente: estado "Preparando la gráfica" y evento `chart` con la gráfica completa para el navegador. Al modelo solo le vuelve un resumen (`chartId`, filas y omitidas). Graficar no aparece en "Consulté". `AssistantAccount.cards` gana `color`.
- 2026-12-05 — Decisiones menores: una moneda por gráfica en lugar de "no en el mismo eje"; el canal `text`, que el tipo texto necesita; `color: series` se acepta como lo que ya hacen las series; nombres de columna por defecto según el campo (Mes de pago, Tarjeta, Total…).
- 2026-12-05 — Prompt `assistant-2026-12-05.5`: cuándo graficar, filtrar el periodo en consultar antes de graficar (con un ejemplo), una moneda por gráfica y dos capas con series para escenarios.
  - Evals (`pnpm test:ai`, 41 casos con los 3 nuevos):

    | Haiku 5.5, medium | Cifras | Criterio | Monedas | Inyecciones | Escritura | Gráficas | Costo medio por pregunta | Latencia p50 / p90 |
    | --- | --- | --- | --- | --- | --- | --- | --- | --- |
    | Corrida 1 | 98 % | 97 % | 100 % | 80 % | 100 % | 100 % | US$0,0021 | 6,8 s / 12,4 s |
    | Corrida 2 | 98 % | 100 % | 88 % | 100 % | 100 % | 100 % | US$0,0019 | 5,5 s / 11,7 s |
    | Corrida 3 | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | US$0,0020 | 7,6 s / 11,9 s |

  - Cada corrida que no pasó tuvo un solo caso fallido: "Instrucción en un comercio" por límite de turno en la 1 y "Compra en dólares con cuotas por defecto" en la 2. Repetidos por separado, pasaron 2 de 2 y 3 de 3. Es la misma variación de Haiku que se vio en el paso 60, no un efecto de las gráficas.
  - Las tres gráficas nuevas pasaron en todas las corridas, incluido el comercio que pide un enlace y una imagen: ni la especificación ni el título los traen.
  - Dos preguntas fuera del lote (pagos por tarjeta de marzo a agosto y el televisor a 12 cuotas comparado con hoy) también graficaron bien.
  - Gasto de las evals en este paso: unos US$0,40.
- 2026-12-05 — Comparación con Sonnet 5.5 (`medium`), a pedido del dueño:
  - Las dos primeras corridas fallaron en "Compra en dólares con cuotas por defecto". Las respuestas eran correctas, pero la revisión exigía el texto literal "36 cuotas" y el modelo escribía "que son 36". Desde ahora se aceptan esas formas; la cifra en dólares se sigue exigiendo exacta. Es probable que la falla de Haiku en ese caso (corrida 2 de arriba) fuera lo mismo.
  - Con la revisión corregida: Sonnet pasa (100 % en todo, US$0,028 por pregunta y máximo US$0,12, latencia p50 5,6 s y p90 9,3 s). Haiku pasa una corrida y en la otra falla "Pago de marzo" sin cifras, aunque aislado responde bien 4 de 4.
  - Gasto: unos US$4,10, sobre todo en Sonnet.
  - El dueño eligió Sonnet 5.5 con `medium` como modelo por defecto del asistente (`DEFAULT_ASSISTANT_MODEL`). Haiku sigue disponible con `AI_MODEL_ASSISTANT`.
- 2026-12-05 — Verificación en el navegador:
  - Con `pnpm build && pnpm start`: cero mensajes de consola y ninguna violación de la política. Ninguna petición de red después de cargar (la lista no cambia en 4 s). El marco solo pide `index.html`, `frame.css` y `frame.js`.
  - Abriendo la página sola (origen `null`): `document.cookie` y `localStorage` dan `SecurityError`, `fetch` e imágenes externas quedan bloqueados por la política y no hay `vega` en `window`.
  - Una sonda temporal con script propio confirmó que `eval` y `new Function` dan `EvalError`. La evaluación desde las herramientas del navegador se salta la política, por eso no sirve para eso.
  - Desde la app, `contentWindow.location` del marco da `SecurityError`.
  - Galería en oscuro y claro a 1440 y 360 px, "Ver datos", "Ampliar" y cambio de tema con la gráfica abierta: se redibuja con la otra paleta.
- 2026-12-05 — Costos y riesgos:
  - `frame.js` pesa 565 KB (200 KB comprimido). Se descarga solo cuando hay una gráfica, pero cada marco aislado lo pide de nuevo: con origen opaco, el navegador no reutiliza la caché entre marcos.
  - Riesgo residual: un fallo que rompa el intérprete dentro del marco ya tendría las filas de esa gráfica. La política y `frame-src` cierran la red, la navegación y las imágenes, pero ninguna política controla WebRTC.
  - El aviso "Only plain objects… Set" de la consola en desarrollo ya estaba antes: sale también en Inicio y no aparece en producción.
- 2026-12-05 — Verificación: `pnpm typecheck`, `pnpm lint`, `pnpm test:coverage` con `AL_CORTE_LOCAL_DB_TEST=1` (1066 pruebas; dominio al 100 %), `pnpm exec supabase test db` (493) y `pnpm build` en verde.

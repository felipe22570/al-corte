# Paso 61 — Gráficas aisladas

- **Hito PRD:** H14 (parte 5 de 8)
- **Estado:** ⬜ Pendiente
- **Inicio:**
- **Fin:**
- **Commit:**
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

- [ ] Herramienta del asistente con esquema Zod estricto: tipo (`bar`, `line`, `area`, `point`, `arc`, `rule`, `text`), apilado o agrupado, hasta 2 capas, título, títulos de ejes, campos por canal (`x`, `y`, `color`, `theta`, `xOffset`, `tooltip`), `timeUnit` en fechas y orden. Los datos van por referencia: `resultId` y la ruta de filas o grupos de ese resultado.
- [ ] Sin expresiones, `params`, selecciones, transformaciones con texto, `url`, `href`, `image`, `usermeta`, `datasets`, `config` ni `$schema` externo. El modelo nunca copia números a la gráfica: el servidor adjunta las filas del resultado.
- [ ] El servidor compila a Vega-Lite, aplica el tema (colores de los tokens de ambos temas, Inter y Space Grotesk, ejes y rejilla; series por tarjeta con `card-N`; pesos y dólares nunca en el mismo eje) y vuelve a recorrer el JSON compilado rechazando cualquier clave prohibida.
- [ ] Límites: especificación de 20 KB y 500 filas. Errores con mensaje para que el modelo corrija.

**Render aislado**

- [ ] Página de gráficas servida por la app con sus propios encabezados: `default-src 'none'`, `script-src 'self'`, `img-src data:`, `connect-src 'none'`, `frame-ancestors 'self'` y lo mínimo de estilos que Vega necesite en SVG (verificar al implementar). Sin `unsafe-eval`.
- [ ] Se carga en un `iframe` con `sandbox="allow-scripts"` (sin `allow-same-origin`), solo cuando hay una gráfica que mostrar. Recibe la especificación por `postMessage` y solo de la ventana que la contiene; devuelve su alto.
- [ ] Dentro: `vega.parse(spec, null, { ast: true })` con `expressionInterpreter`, render SVG, un cargador cuyos `sanitize`, `load`, `http` y `file` rechazan todo, y nada en `window`. Sin `vega-embed`.
- [ ] Cómo se construye y se sirve el código de Vega dentro de la página (paquete propio o copia de los archivos compilados) se decide al implementar, comprobando que funcione con origen opaco y sin `unsafe-eval`.

**Accesibilidad y vista ampliada (D80)**

- [ ] El `iframe` lleva como `title` el título de la gráfica. Fuera del marco, "Ver datos" muestra una tabla con las mismas filas.
- [ ] "Ampliar" abre un diálogo (pantalla completa en el celular) con la gráfica más grande y la tabla. Sin descarga.
- [ ] Componente en `components/assistant/` y ejemplo en la galería `/diseno`.

**Dependencias nuevas** (justificadas como pide `AGENTS.md`): `vega` (runtime), `vega-lite` (compilador) y `vega-interpreter` (evaluación sin `eval`), en su última versión. Comprobar que `pnpm why` resuelve vega-functions ≥ 6.1.1, vega-selections ≥ 6.1.2, vega-expression ≥ 6.1.0 y vega-interpreter ≥ 2.2.1. Revisar los avisos de seguridad de vega en cada actualización.

## Pruebas

- [ ] Batería de especificaciones maliciosas rechazadas: `data.url`, `image` con URL, `href`, `calculate` y `filter` con expresión, `params` y selecciones, `signal` y `expr` en cualquier nivel, `datasets`, `usermeta`, tamaño excesivo, campos que no existen en el resultado y `resultId` de otro turno.
- [ ] Compilación correcta de los tipos admitidos con datos ficticios, en pesos y en dólares por separado.
- [ ] Evals (`pnpm test:ai`): gráfica de gasto por categoría y por mes; un comercio que pide poner un enlace o una imagen no produce ninguno.

## Verificación

```
pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
pnpm build && pnpm start
```

- [ ] Con las herramientas del navegador: la página de gráficas no hace ninguna petición de red después de cargar y no registra violaciones de la política de seguridad; desde el marco no se puede leer `document.cookie` ni el DOM de la app.
- [ ] Gráficas en oscuro y claro, a 1440 y 360 px.

## Criterios de terminado

- Commit: `feat: add sandboxed assistant charts`.

## Notas de progreso

<!-- Fecha — nota -->

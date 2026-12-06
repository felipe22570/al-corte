# Paso 62 — Mockups de los estados que faltan

- **Hito PRD:** H14 (parte 6 de 8)
- **Estado:** ✅ Terminado
- **Inicio:** 2026-12-05
- **Fin:** 2026-12-05
- **Commit:** b21c90b
- **Depende de:** ninguno (sin código de producto; puede hacerse en paralelo, antes del 63)
- **Decisiones aplicables (decididas, ver README):** D77, D78, D80–D82, D84

## Objetivo

Completar la referencia visual del asistente antes de construir la interfaz, como el paso 22 hizo con los meses.

## Contenido

En `docs/mockups/chat/`, con datos ficticios y el sistema de `DESIGN.md`:

- [x] Estados nuevos: el agente consultando o calculando (con el nombre de la herramienta en curso), error, tope de gasto alcanzado, respuesta sin datos, cifra "Sin verificar" y límite de la conversación.
- [x] "Cómo lo calculé" desplegado: una simulación (hechos y supuestos) y un cálculo (código y salida).
- [x] Gráfica ampliada con su tabla (D80) y "Ver datos" en la respuesta.
- [x] Panel en modo claro y botón cerrado en escritorio.
- [x] Ajustes a los mockups existentes según las decisiones: panel y botón sin sombra, con borde `strong-border` (D81); "Supuse" en lugar de "Asumí" (D78); "Enviar" como botón de icono, no como acción principal (D81); la simulación con los números de una tarjeta con intereses sobre saldo, como las del dueño; sin la sugerencia "Compáralo con 2025" (no hay datos de antes de noviembre de 2026).
- [x] `README.md` de los mockups actualizado. `confirmar-cambio.html` queda como referencia de la segunda etapa.

## Verificación

- [x] Revisión y aprobación del dueño.
- [x] Ningún color, radio ni estilo de texto fuera de `app/globals.css`; sin sombras.

## Criterios de terminado

- Commit: `docs: add missing assistant states to mockups`.

## Notas de progreso

<!-- Fecha — nota -->
- 2026-12-05 — Hecho en `docs/mockups/chat/` (datos ficticios):
  - Archivos nuevos:
    - `estados.html`: consultando, calculando, error, tope del mes, sin datos, cifra "Sin verificar" con su explicación, límite de la conversación y "Ver datos" abierto.
    - `como-lo-calcule.html`: simulación con hechos y supuestos, y cálculo con código y salida.
    - `grafica-ampliada.html`: diálogo en escritorio y pantalla completa en el celular.
    - `panel-claro.html` y `boton-escritorio.html`.
  - Ajustes a los existentes:
    - Panel y botones sin sombra y con borde `strong-border`. El botón flotante de escritorio queda en gris con el icono verde, como el del celular.
    - "Enviar" es un botón de icono con borde, no la acción principal.
    - "Supuse" en lugar de "Asumí".
    - Sin "Compáralo con 2025".
    - Gráficas como las dibuja el tema del paso 61, con "Ver datos" y "Ampliar".
  - Simulación con los números del motor sobre la Visa ficticia de las evals, que cobra intereses sobre saldo: marzo +$200.000 (solo la cuota), abril +$244.000, mayo +$240.000 y $264.000 de intereses en total.
  - Todos los archivos quedaron solo con tokens. Antes había radios de 20, 14, 9 y 3 px, texto de 11, 18 y 60 px y el color `#2A333E` en la trama de lo estimado. Revisado con un script que compara contra `app/globals.css`.
- 2026-12-05 — Por coherencia, el tema de las gráficas (paso 61) pasa de 11 a 12 px en etiquetas, títulos, leyenda y texto (commit `7f16168`). 11 px no es un tamaño de los tokens.
- 2026-12-05 — Decisiones menores para revisar:
  - El código de "Cómo lo calculé" va en Inter, porque la app no tiene fuente monoespaciada.
  - El tope del mes no ofrece subirlo: el tope vive en una variable de entorno (D69), no en Ajustes.
  - "Sin verificar" es una etiqueta neutra (`track`) con un icono de información, distinta de la etiqueta punteada de "Estimado".
- 2026-12-05 — El dueño aprueba los mockups ("me parecen bien por el momento"), incluidas las tres decisiones menores.

# Mockups del asistente (chat con IA)

Referencia visual del chat, con el sistema visual actual (`DESIGN.md`) y **datos ficticios**. La especificación está en `docs/especificacion-chat.md`. Sirven para ver estructura, jerarquía y textos, no para copiar su código.

- Abre `index.html` para recorrerlos. Los enlaces a otras pantallas apuntan a `../v2/`.
- Las gráficas imitan cómo las dibuja Vega-Lite con el tema de la app (paso 61): barras en `text-3`, ejes con etiquetas de 12 px y "Hoy" en `dashed` frente al escenario en `primary`. En la app van dentro de un marco aislado.
- Solo usan colores, radios y tamaños de texto de `app/globals.css`, y ninguna sombra (paso 62).

| Archivo | Pantalla | Dispositivo |
| --- | --- | --- |
| [`panel-inicio.html`](panel-inicio.html) | Panel abierto con sugerencias | Escritorio |
| [`respuesta-grafica.html`](respuesta-grafica.html) | Respuesta con gráfica | Escritorio |
| [`simulacion.html`](simulacion.html) | Simulación comparada | Escritorio |
| [`estados.html`](estados.html) | Estados: consultando, error, tope, sin datos, sin verificar, límite y "Ver datos" | Escritorio |
| [`como-lo-calcule.html`](como-lo-calcule.html) | "Cómo lo calculé" desplegado | Escritorio |
| [`grafica-ampliada.html`](grafica-ampliada.html) | Gráfica ampliada con su tabla | Escritorio y celular |
| [`panel-claro.html`](panel-claro.html) | Panel en modo claro | Escritorio |
| [`boton-escritorio.html`](boton-escritorio.html) | Botón cerrado | Escritorio |
| [`boton-movil.html`](boton-movil.html) | Botón flotante sobre Inicio | Celular |
| [`chat-movil.html`](chat-movil.html) | Chat a pantalla completa | Celular |
| [`confirmar-cambio.html`](confirmar-cambio.html) | Confirmar un cambio (segunda etapa) | Escritorio |

## Decisiones que muestran

- **Escritorio:** un botón flotante abajo a la derecha abre un panel flotante de 420 px sobre la app, disponible en todas las pantallas. No es modal: la app sigue visible y usable detrás.
- **Panel y botón (D81):** sin sombra, con borde `strong-border`. El botón va en gris con el icono verde, también en escritorio, para no competir con "Nuevo gasto"; abierto o cerrado se ve igual.
- **Celular:** botón flotante abajo a la derecha, encima de la navegación; abre el chat a pantalla completa. El dueño lo prefirió a ponerlo en el encabezado, aceptando que puede tapar el final de una fila; las listas dejan espacio extra al final.
- **"Enviar" (D81):** botón de icono con borde `strong-border` y la flecha en `primary`; no es la acción principal de la pantalla.
- **Cada respuesta** muestra la cifra principal en el texto, la gráfica si aplica, "Consulté" con lo que revisó, "Supuse" con lo que dio por hecho (D78), "Cómo lo calculé" a pedido y hasta dos preguntas de seguimiento.
- **Gráficas (D80):** "Ver datos" abre la tabla con las mismas filas debajo de la gráfica; "Ampliar" abre un diálogo con la gráfica más grande y la tabla, a pantalla completa en el celular. Sin descarga.
- **Simulaciones:** comparan "Hoy" frente al escenario y marcan todo lo futuro como "Estimado". Los números salen del motor sobre la Visa ficticia de las evals (intereses sobre saldo, corte el 15, pago el 2, 26,82 % E.A.), como las tarjetas del dueño: la compra no cambia febrero y en marzo solo suma la primera cuota, porque el interés sobre saldo empieza en el extracto siguiente.
- **Estados:** lo que corre nombra su herramienta ("Consultando cargos por mes de pago", "Calculando"); el error dice que los datos no cambiaron y ofrece "Reintentar"; el tope del mes y el límite de la conversación desactivan la caja de texto y dicen qué sigue; sin datos se dice desde cuándo hay; una cifra que no sale de un resultado lleva la etiqueta "Sin verificar" con su explicación a pedido (D77).
- **"Cómo lo calculé":** los hechos simulados, los supuestos y el código con su salida, tal como los recibió el servidor. El código va en Inter porque la app no tiene fuente monoespaciada.
- **Escritura (segunda etapa):** `confirmar-cambio.html` queda como referencia: una tarjeta con el cambio propuesto y Confirmar, Editar y Descartar. Nada se guarda sin confirmar.

## Lo que no está dibujado

- La edición de un movimiento propuesta por el chat, con su antes y después (segunda etapa).

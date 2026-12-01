# Mockups del asistente (chat con IA)

Referencia visual del chat, con el sistema visual actual (`DESIGN.md`) y **datos ficticios**. La especificación está en `docs/especificacion-chat.md`. Sirven para ver estructura, jerarquía y textos, no para copiar su código.

- Abre `index.html` para recorrerlos. Los enlaces a otras pantallas apuntan a `../v2/`.
- Las gráficas están dibujadas a mano para mostrar el resultado con el tema de la app; en la app las renderiza Vega-Lite dentro de un marco aislado.

| Archivo | Pantalla | Dispositivo |
| --- | --- | --- |
| [`panel-inicio.html`](panel-inicio.html) | Panel abierto con sugerencias | Escritorio |
| [`respuesta-grafica.html`](respuesta-grafica.html) | Respuesta con gráfica | Escritorio |
| [`simulacion.html`](simulacion.html) | Simulación comparada | Escritorio |
| [`confirmar-cambio.html`](confirmar-cambio.html) | Confirmar un cambio (segunda etapa) | Escritorio |
| [`boton-movil.html`](boton-movil.html) | Botón flotante sobre Inicio | Celular |
| [`chat-movil.html`](chat-movil.html) | Chat a pantalla completa | Celular |

## Decisiones que muestran

- **Escritorio:** un botón flotante abajo a la derecha abre un panel flotante de 420 px sobre la app, disponible en todas las pantallas. No es modal: la app sigue visible y usable detrás.
- **Celular:** botón flotante abajo a la derecha, encima de la navegación; abre el chat a pantalla completa. Va en gris con el icono verde para no competir con "Nuevo gasto". El dueño lo prefirió a ponerlo en el encabezado, aceptando que puede tapar el final de una fila; las listas dejan espacio extra al final para poder desplazar ese contenido por encima del botón.
- **Cada respuesta** muestra la cifra principal en el texto, la gráfica si aplica, "Consulté" con lo que revisó, los supuestos que hizo y preguntas de seguimiento.
- **Simulaciones:** comparan "Hoy" frente al escenario y marcan todo lo futuro como "Estimado".
- **Escritura (segunda etapa):** una tarjeta con el cambio propuesto y las acciones Confirmar, Editar y Descartar. Nada se guarda sin confirmar.

## Lo que no está dibujado

- "Cómo lo calculé" desplegado y la gráfica ampliada.
- Estados de carga (el agente consultando o calculando), error, tope de gasto alcanzado y respuesta sin datos.
- El panel en modo claro.
- El botón cerrado en escritorio (es el mismo botón del panel, sin el panel).
- La edición de un movimiento propuesta por el chat, con su antes y después.

# Chat con agente de IA — especificación preliminar

Notas de lo conversado entre el 26 y el 29 de noviembre de 2026. El rediseño (H13) ya está en producción, así que esto es la base para planificar el chat como el siguiente hito. Las decisiones del dueño están en "Decisiones tomadas"; todavía no está planificado en `plans/`.

## Idea

Un chat dentro de Al Corte, atendido por un agente de IA que accede a los datos de la cuenta mediante herramientas. Sirve para:

- **Preguntar** cualquier cosa sobre movimientos, tarjetas, extractos, cuotas y suscripciones.
- **Simular** escenarios con compras, pagos o cambios que todavía no existen.
- **Estimar** lo que probablemente se va a gastar, a partir de los hábitos.
- **Registrar y editar** movimientos en lenguaje natural ("agrega esta compra", "edita este movimiento").
- **Ver gráficas** a pedido sobre datos específicos.

## Por qué vale la pena

- Responde consultas que hoy no tienen pantalla: "¿cuánto he gastado en restaurantes este año?", "¿qué compras termino de pagar antes de marzo?".
- Permite registrar rápido lo que no llega como alerta por correo.
- Evita diseñar una pantalla para cada pregunta o gráfica.

## Riesgo principal

El valor central de la app es que los números cuadran al peso con el banco, y un agente es menos predecible. Si pudiera editar y borrar libremente, una mala interpretación ("edita el movimiento de Netflix": ¿cuál de los doce?) dañaría justo eso. Los principios de abajo existen para evitarlo.

## Principios de diseño

### 1. El agente no hace cuentas de cabeza: las ejecuta

- Decide qué consultar y qué calcular, cruza resultados, compara y razona sin restricción.
- Ningún número de una respuesta sale de la aritmética del modelo. Sale de una de tres fuentes: una consulta a los datos, el motor de simulación o un cálculo ejecutado en un entorno aislado.
- **Las reglas de tarjetas no se reprograman.** Corte, mes de pago, cuotas, intereses, abonos y cupo salen siempre de `lib/domain` a través de Consultar o Simular. La herramienta de cálculo opera sobre esos resultados; no los reemplaza.
- Motivo: los modelos se equivocan con sumas largas y con reglas como las del corte, y lo hacen con seguridad. Así, una respuesta del chat y una pantalla nunca se contradicen.
- La amplitud del chat depende de que las herramientas sean generales. Con herramientas estrechas solo respondería lo previsto; por eso son tres y abiertas (ver "Herramientas").

### 2. Leer es libre; escribir siempre pasa por el dueño

- Al pedir agregar o editar, el agente arma una propuesta y la muestra como una tarjeta con "Confirmar" o "Descartar": qué va a crear, o el antes y el después de lo que va a cambiar.
- Es el mismo principio de la bandeja "Por confirmar" y reutiliza las mismas acciones y validaciones del servidor.
- El agente nunca guarda nada por sí mismo.

### 3. Las operaciones delicadas quedan fuera al inicio

Eliminar movimientos, registrar pagos, abonar a capital y conciliar tienen efectos en cadena. Quedan para una etapa posterior o solo desde la interfaz.

### 4. Gráficas con Vega-Lite, tratadas como código no confiable

El dueño quiere que el chat pueda dibujar casi cualquier gráfica, así que el agente devuelve una especificación de **Vega-Lite** y la app la renderiza.

Una especificación de Vega no es solo datos: incluye un lenguaje de expresiones y puede pedir datos por URL. Ha tenido vulnerabilidades de ejecución de código incluso con su intérprete seguro activado (CVE-2025-59840, corregida en Vega 6.2.0; CVE-2025-66648). Como la especificación la escribe el modelo y los nombres de comercio pueden venir de correos, se trata como contenido no confiable:

- **Aislada:** la gráfica se renderiza en un `iframe` con `sandbox` y sin `allow-same-origin`, para que un fallo de Vega no alcance la sesión ni los datos de la app.
- **Sin red:** cargador de Vega sin acceso a URLs; los datos van siempre en línea, tomados de los resultados de las herramientas.
- **Modo seguro:** análisis con `ast: true` y `vega.expressionInterpreter`, con una política de seguridad de contenido sin `unsafe-eval`. Vega nunca se expone en `window`.
- **Validación previa:** solo Vega-Lite (no Vega completo), tamaño máximo de la especificación y de los datos, y rechazo de campos `url`.
- **Versiones al día:** Vega 6.2.0 o superior y sus paquetes de expresiones e intérprete actualizados; revisar avisos de seguridad al actualizar.
- **Carga diferida:** Vega pesa bastante; se descarga solo cuando hay una gráfica que mostrar.
- **Tema propio:** colores, tipografía y ejes del sistema visual, aplicados por la app y no por el modelo. Los colores de tarjeta salen de `card-N`.
- **Los números vienen de las herramientas.** El modelo arma la gráfica, pero no inventa ni recalcula valores.

### 5. Los textos de los datos son datos, no instrucciones

- Nombres de comercio y notas pueden venir de correos; un texto malicioso ahí no debe poder dar órdenes al agente.
- Defensas: confirmación obligatoria para escribir y ninguna herramienta que saque información hacia afuera (sin navegación web, correo ni llamadas externas).

## Herramientas

Tres herramientas generales en la primera etapa. Juntas cubren consultas del pasado, escenarios con hechos hipotéticos en cualquier mes y cualquier cálculo sobre los resultados.

### 1. Consultar

Consulta flexible sobre los datos de la cuenta: movimientos, cuotas, extractos, meses de pago, tarjetas, suscripciones y pagos.

- Filtros por rango de fechas, tarjeta, categoría, comercio, tipo, moneda y estado.
- Agrupaciones (por mes de compra, mes de pago, tarjeta, categoría, comercio) y agregados (suma, conteo, promedio, mínimo, máximo).
- Devuelve resúmenes cuando la pregunta no necesita el detalle, y filas con límite cuando sí.
- Indica siempre el criterio usado (mes de compra o mes de pago) para que la respuesta no los mezcle.
- Se construye sobre los cargadores de `lib/queries`; lo que falte se agrega ahí.

### 2. Simular

Recibe una lista de hechos hipotéticos, cada uno con su fecha, y devuelve la proyección resultante comparada con la situación actual. No guarda nada.

- **Hechos admitidos:** compra (valor, tarjeta, fecha, cuotas, moneda, sin intereses), avance, pago de un extracto (mínimo, total u otro valor), abono a capital, suscripción nueva, pausa o cancelación de una suscripción y cambio de cuotas de una compra.
- **Cualquier combinación y cualquier mes,** pasado reciente o futuro, en un mismo escenario. Se pueden pedir varios escenarios para compararlos ("a 6 o a 12 cuotas", "con y sin el abono").
- **Devuelve por mes y por tarjeta:** pago mínimo, deuda total, cupo, intereses estimados y la diferencia frente a hoy, con las monedas por separado.
- **Horizonte configurable,** más largo que los 12 meses de las pantallas, hasta que se termine de pagar todo lo simulado. Sin esto no puede responder "¿cuándo termino de pagar?".
- **Parámetros opcionales del escenario:** tasa distinta a la actual, TRM distinta e incluir o no el gasto habitual.
- **Gasto habitual:** estimación de lo que probablemente se gastará, a partir de la mediana de los últimos 6 meses cerrados por categoría, con su rango. Siempre separado de lo comprometido y etiquetado como estimado. Solo existe en el chat: las pantallas siguen mostrando lo real y lo comprometido (D20).
- Usa el mismo motor que los meses reales (`projectStatements` y el resto de `lib/domain`), alimentado con los datos reales más los hechos hipotéticos.
- Si falta un dato (cuotas, tarjeta, fecha), el agente pregunta o asume uno y dice cuál asumió.

Ejemplo que justifica el enfoque: "¿cuánto pagaría en febrero si hago una compra de 2 millones ese mes?". Febrero probablemente no cambia, porque esa compra entra a un extracto que se paga en marzo o en abril. Un modelo calculando por su cuenta la sumaría a febrero; la simulación no.

### 3. Calcular

Un entorno aislado donde el modelo escribe un pequeño programa sobre los datos que ya obtuvo y lo ejecuta. La API de Claude ofrece una herramienta de ejecución de código que corre Python en un contenedor aislado del lado del servidor.

- Para todo lo que no está en la lógica de la app: promedios, medianas, tendencias, porcentajes, diferencias entre escenarios, "cuántos meses para llegar a X", clasificaciones y cualquier combinación.
- El resultado es exacto para lo que el programa calcula. El riesgo que queda es que el programa no calcule lo que se preguntó; por eso el cálculo es visible ("Cómo lo calculé").
- No reimplementa reglas de tarjetas (principio 1). Si una pregunta necesita una regla que el motor no modela, el agente puede aproximarla aquí, pero la respuesta lo dice de forma explícita: "aproximado, fuera del motor".
- Recibe solo los datos necesarios para el cálculo, no la base completa.

### Escritura (segunda etapa)

Proponer la creación o edición de un movimiento. La propuesta se confirma en una tarjeta; al confirmar se usan las acciones existentes.

## Transparencia de cada respuesta

- **"Consulté":** qué datos revisó.
- **"Supuse":** los datos que asumió porque faltaban (fecha, cuotas, tarjeta, tasa).
- **"Cómo lo calculé":** a demanda, el programa o la simulación que produjo las cifras.
- Toda cifra del futuro lleva la etiqueta "Estimado".

## Limitaciones conocidas

Sin contar la escritura, que es de la segunda etapa:

- **El futuro es una estimación.** Intereses aproximados hasta que llega el extracto, dólares futuros con la TRM de hoy y gasto habitual como mediana del historial.
- **Solo simula lo que el motor modela.** Hoy no modela intereses de mora y, para los abonos, usa un supuesto cuando el banco no publica el orden. Lo que quede fuera se aproxima con Calcular y se avisa, o se agrega al motor.
- **Solo conoce lo registrado.** No ve compras anteriores al uso de la app (salvo las cuotas en curso importadas), ni borradores sin confirmar salvo que se pidan, ni información externa como promociones del banco o pronósticos del dólar.
- **Sin memoria entre conversaciones** mientras no se guarde el historial.
- **Interpretación.** Una pregunta ambigua puede entenderse distinto; la transparencia y las evals lo reducen, no lo eliminan.
- **Costo y tiempo.** Un escenario complejo son varias llamadas y varios segundos, y todo cuenta contra el tope mensual.
- **Consultas muy grandes** se responden con agregados, no con miles de filas.

## Privacidad

- La captura por correo solo envía al proveedor de IA una frase por alerta. El chat enviaría movimientos y totales reales: es un cambio de nivel que hay que aceptar de forma explícita.
- Se reduce haciendo que las herramientas devuelvan resúmenes en lugar de listados completos cuando el detalle no hace falta.
- Mismo criterio de H12 para registros: tarea, modelo, tokens, latencia y resultado, sin guardar el contenido de las conversaciones en logs.
- La herramienta de cálculo corre en la infraestructura del proveedor de IA: recibe los datos que el modelo le pase, con el mismo trato que la conversación.

## Cambios frente a las reglas actuales

- H12 establece que la IA no usa herramientas y nunca confirma nada (D42, D45). El chat necesita herramientas: hace falta una **decisión nueva** que lo permita solo para el chat y con los principios de este documento.
- Reutiliza la capa de IA de H12 (`lib/ai`): tareas con esquemas, tope de gasto mensual, registro sin contenido y evals.

## Cuándo implementarlo

**Después del rediseño de la interfaz (v2).** Motivos:

- El primer paso del rediseño extrae las consultas de las páginas a funciones compartidas, que son las herramientas del agente.
- El chat es una superficie nueva (panel, tarjetas de confirmación, gráficas); hacerlo antes implicaría construirlo dos veces.
- Rompería el congelamiento de funcionalidades que mantiene manejable el trabajo en `/v2/`.

**Lo que sí se hace durante el rediseño:** reservarle su lugar. Si el chat va a ser un panel lateral disponible en toda la app, la estructura de v2 debe contemplarlo desde el principio.

## Etapas propuestas

1. **Consultar, Simular, Calcular y gráficas.** No modifican ningún dato; es la parte más segura y probablemente la más usada.
2. **Crear y editar movimientos,** con confirmación.
3. **Operaciones delicadas** (pagos, abonos, eliminar), solo si después de usarlo se echan de menos.

## Decisiones tomadas (29 de noviembre de 2026)

| Tema | Decisión |
| --- | --- |
| Dónde vive | Un botón flotante abre un panel flotante en escritorio, disponible en toda la app; en celular ocupa toda la pantalla. No es una sección de la navegación. |
| Botón en celular | Flotante abajo a la derecha, encima de la navegación (30 de noviembre). El dueño priorizó tenerlo siempre a la mano sobre el riesgo de tapar el final de una fila. En gris con icono verde, para no competir con "Nuevo gasto"; las listas dejan espacio extra al final. |
| Gráficas | Vega-Lite, con las medidas de aislamiento del principio 4. |
| Historial | No se guarda al inicio: la conversación dura mientras la app está abierta. |
| Primera etapa | Consultas, simulaciones, gasto habitual y gráficas. Nada que escriba datos. |
| Gasto habitual | Mediana de los últimos 6 meses cerrados por categoría, mostrada con su rango. |
| Presupuesto | Tope propio del chat, separado del de la captura por correo. El modelo se elige con las evals. |
| Transparencia | Cada respuesta muestra qué consultó el agente y qué supuestos hizo. |
| Herramientas | Tres generales: Consultar, Simular y Calcular (ejecución de código aislada). El modelo no hace aritmética por su cuenta, pero puede programar cualquier cálculo. |
| Horizonte de simulación | Más largo que los 12 meses de las pantallas. |

## Estado del repo al retomar

- `lib/queries` ya tiene cargadores para inicio, meses, tarjetas, extractos, movimientos, suscripciones y borradores: son la base de las herramientas de consulta.
- `projectStatements` en `lib/domain/months.ts` es pura: simular es llamarla con movimientos hipotéticos.
- `lib/ai/run-task.ts` hace una sola llamada sin herramientas. El chat necesita un ciclo propio de herramientas que reutilice presupuesto (`budget.ts`) y registro de uso (`usage.ts`).
- No hay librería de gráficas instalada.
- Los pasos 45 y 56 siguen abiertos en `plans/`; conviene cerrarlos antes de abrir el hito del chat.

## Mockups

En `docs/mockups/chat/` (abrir `index.html`): panel flotante con sugerencias, respuesta con gráfica, simulación comparada, tarjeta de confirmación (segunda etapa), botón flotante en celular y chat a pantalla completa. Su `README.md` lista lo que falta por dibujar. Las gráficas son ilustrativas del resultado con el tema de la app.

## Pendiente

Planificado el 30 de noviembre de 2026 como H14 (pasos 57 a 64 de `plans/`, decisiones D67–D87). Donde este documento y los planes difieran, mandan los planes y el PRD.

- [x] Validar los mockups y exportarlos a `docs/mockups/chat/`.
- [x] Dibujar los estados que faltan: cargando, error, tope de gasto alcanzado, "Cómo lo calculé" y gráfica ampliada (paso 62).
- [x] Definir el contrato exacto de Consultar, Simular y Calcular (paso 58, D76).
- [x] Decidir el horizonte máximo de una simulación y los parámetros opcionales (D70, D72, D74, D75).
- [x] Verificar en la documentación de la API de Claude la ejecución de código: `code_execution_20260521`, sin encabezado beta, sin acceso a red, 1.550 horas gratis al mes y luego US$0,05 por hora; datos del contenedor hasta 30 días, sin retención cero.
- [x] Método del gasto habitual (D75).
- [x] Registrar la decisión que permite herramientas a la IA solo en el chat (D67).
- [ ] Elegir el modelo con las evals (paso 60, D68). Tope fijado en US$10 al mes (D69).
- [ ] Preparar evals (pasos 57, 60 y 61).
- [x] Decidir cómo se ve una gráfica ampliada y si se puede descargar (D80).
- [x] Planificarlo como hito propio en `plans/`.

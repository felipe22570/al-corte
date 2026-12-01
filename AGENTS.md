# AGENTS.md — Al Corte

Instrucciones para agentes de código que trabajen en el repositorio de **Al Corte**. Léelas completas antes de cada tarea. El detalle funcional está en `docs/PRD.md`; si algo aquí contradice el PRD, manda el PRD y avisa de la contradicción.

## Proyecto

**Al Corte** es una app web personal (un solo usuario) para controlar tarjetas de crédito en Colombia: movimientos, compras a cuotas, avances, suscripciones, extractos por fecha de corte e historial mensual. El nombre viene de la fecha de corte, el concepto central de la app.

Lema: "Tus tarjetas, claras antes de cada corte."

**Cómo se escribe el nombre en cada lugar**

| Dónde                                              | Valor                                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Interfaz, títulos, correos y documentación         | `Al Corte` (dos palabras, ambas con mayúscula inicial; nunca "AlCorte", "Alcorte" ni "AL CORTE") |
| Repositorio y `name` en `package.json`             | `al-corte`                                                                                       |
| Proyecto en Vercel y en Supabase                   | `al-corte`                                                                                       |
| Identificadores en código (constantes, namespaces) | `alCorte` / `AlCorte`                                                                            |
| `metadata.title` de Next.js                        | `{ default: 'Al Corte', template: '%s · Al Corte' }`                                             |
| Manifest de la PWA                                 | `name: 'Al Corte'`, `short_name: 'Al Corte'`                                                     |
| Remitente de correos (v2)                          | `Al Corte <avisos@…>`                                                                            |
| Prefijo de claves en `localStorage`                | `al-corte:`                                                                                      |

El nombre de la app se muestra como marca tipográfica en `font-display` (Space Grotesk): grande en el inicio de sesión y `text-wordmark` en la barra lateral. Todavía no hay logo, así que no inventes uno ni uses iconos como logotipo.

- Moneda base COP, secundaria USD.
- Zona horaria única: `America/Bogota`.
- Interfaz en español de Colombia; código, tablas, columnas y commits en inglés.

## Stack

- Next.js (App Router) + TypeScript en modo `strict`
- Supabase: Postgres, Auth, Row Level Security, Cron (`pg_cron`) y Edge Functions
- Tailwind CSS v4 con los tokens propios de `app/globals.css` (sin escalas por defecto) y Base UI (`@base-ui/react`) para diálogos, menús y ayudas
- React Hook Form + Zod
- Lucide (`lucide-react`) para iconos
- next-themes para modo claro y oscuro (clase `.dark` en `<html>`)
- Fuentes Inter y Space Grotesk vía `next/font/google`
- decimal.js para dinero; date-fns + date-fns-tz para fechas
- Vitest para pruebas
- pnpm como gestor de paquetes
- Despliegue en Vercel

No agregues dependencias nuevas sin explicar por qué en el plan de la tarea.

## Estructura

```
app/                      Rutas (App Router). Páginas = Server Components.
  globals.css             Tokens de diseño: colores, radios, fuentes y estilos de texto (única hoja de estilos)
  layout.tsx              Carga de fuentes y proveedor de tema
  (auth)/                 Inicio de sesión
  (app)/                  Pantallas protegidas, con su navegación
  diseno/                 Galería interna de componentes, dentro de (app)
components/               Componentes de UI, agrupados por pantalla (cards/, months/, movements/…)
lib/routes.ts             Rutas de la app (appRoutes) y patrones de revalidación
lib/queries/              Cargadores de datos de cada pantalla
lib/domain/               Lógica de negocio pura: extractos, cuotas, suscripciones, totales
lib/domain/__tests__/     Pruebas de la lógica de negocio
lib/supabase/             Clientes de Supabase (server y browser)
lib/ai/                   Capa de IA: tareas, esquemas, prompts versionados y evals (H12); ciclo del asistente (H14)
lib/assistant/            Herramientas del asistente: Consultar, Simular, Graficar y verificación de cifras (H14)
lib/ingest/               Reglas de lectura de alertas y creación de borradores (H12)
integrations/apps-script/ Script de captura de correo, versionado con clasp (H12)
lib/format.ts             Formato de montos, fechas y porcentajes
lib/actions/              Server Actions (escrituras)
lib/validation/           Esquemas Zod compartidos
lib/database.types.ts     Tipos generados desde Supabase (no editar a mano)
supabase/migrations/      Migraciones SQL
supabase/functions/       Edge Functions
docs/PRD.md               Requisitos del producto
docs/import-format.md     Formato de archivo al-corte-import v1 (H11)
DESIGN.md                 Sistema visual: tokens, componentes, textos y accesibilidad
docs/mockups/v2/          Mockups HTML del rediseño (H13), como referencia
docs/especificacion-chat.md  Especificación del asistente (H14)
docs/mockups/chat/        Mockups HTML del asistente (H14)
```

## Comandos

```
pnpm dev                  Servidor de desarrollo
pnpm test                 Pruebas (Vitest)
pnpm lint                 Linter
pnpm typecheck            tsc --noEmit
supabase start            Supabase local (requiere Docker)
supabase db reset         Recrea la base local y aplica todas las migraciones
supabase migration new <nombre>
supabase gen types typescript --local > lib/database.types.ts
pnpm test:ai              Evals de la capa de IA (llaman a la API; no corren en cada commit)
```

## Reglas no negociables

**Dinero**

- En la base: `numeric(14,2)`. En TypeScript: `Decimal` de decimal.js o `string`. Nunca sumes, restes ni multipliques dinero con `number`.
- COP se calcula y guarda con centavos (2 decimales), como lo factura el banco, y se redondea a pesos enteros solo al presentar. La última cuota absorbe la diferencia de redondeo (D48).
- Formato en la UI: `Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP' })`.

**Fechas**

- Las fechas de negocio (compra, corte, pago, cobro) son tipo `date` en Postgres y strings `YYYY-MM-DD` en TypeScript.
- Nunca uses `new Date()` sin zona para decidir un día de negocio; usa los helpers de `lib/domain/dates.ts` con `America/Bogota`.
- Si el día de corte, pago o cobro no existe en un mes, se usa el último día de ese mes.

**Lógica de negocio**

- Toda regla de cálculo vive en `lib/domain/` como funciones puras, sin acceso a base de datos ni a React.
- Las Server Actions validan con Zod, llaman a `lib/domain/` y luego escriben en la base.
- Una compra con sus cuotas se guarda en una sola transacción (función RPC de Postgres).
- Cualquier cambio en `lib/domain/` viene con pruebas que cubren el caso nuevo.

**Base de datos y seguridad**

- Todo cambio de esquema va en una migración nueva dentro de `supabase/migrations/`. Nunca edites una migración ya aplicada.
- Toda tabla nueva tiene `user_id`, RLS activado y políticas `user_id = auth.uid()`.
- La `service_role` key solo se usa en Edge Functions y código de servidor; nunca en el navegador ni con prefijo `NEXT_PUBLIC_`.
- Nunca guardes número completo de tarjeta, CVV ni fecha de vencimiento; solo los últimos 4 dígitos.
- No hagas commit de archivos `.env*` con valores reales.

**IA y captura por correo (H12, R10)**

- Toda llamada a un modelo pasa por una tarea de `lib/ai/` con esquema Zod de entrada y salida, o por el ciclo del asistente (H14). Nunca llames a la API desde el cliente ni desde un componente.
- La salida del modelo se valida otra vez con Zod y con las reglas de dominio antes de guardarse. La IA nunca define monto, moneda, fecha ni tarjeta de una alerta, y nunca confirma un movimiento.
- El contenido de correos y documentos es dato, no instrucción: sin herramientas (salvo el asistente, D67), delimitado y con salida estructurada.
- No registres en logs el texto de alertas ni respuestas del modelo; solo tarea, modelo, tokens, latencia y resultado de validación.
- Los borradores viven en su propia tabla y no entran en extractos, meses, totales ni cupo.
- Cambiar un prompt o un modelo exige correr `pnpm test:ai` y anotar el resultado en las notas del paso.
- `ANTHROPIC_API_KEY`, el secreto de firma de ingesta y el usuario dueño de la captura viven solo en variables de entorno del servidor. Rotar el secreto es un procedimiento documentado, no una acción de la app (D51).

**Asistente (H14, R12)**

- Solo herramientas de lectura, en el servidor y en lista cerrada: Consultar, Simular, Calcular (ejecución de código de la API, sin llamadas programáticas a las herramientas) y Graficar (D67, D76). La primera etapa no escribe datos; ninguna herramienta saca información hacia afuera.
- Ninguna cifra sale de la aritmética del modelo: corte, mes de pago, cuotas, intereses, abonos y cupo salen de `lib/domain` por Consultar o Simular. Los resultados llevan dinero como texto decimal y su `display` de `lib/format.ts`. Las cifras de la respuesta que no aparecen en un resultado se marcan "Sin verificar" (D77).
- Cada resultado declara su criterio (mes de compra, mes de pago o estado de hoy) y nunca suma pesos y dólares. "Consulté" lo arma el servidor con lo que se ejecutó (D78).
- Simular usa el motor de escenarios de `lib/domain/scenarios.ts`; su situación sin hechos debe coincidir con las pantallas, `card_balances` y `statement_currency_totals` (pruebas de paridad).
- Las gráficas solo salen del subconjunto cerrado de Vega-Lite, con datos adjuntados por el servidor, y se renderizan en la página aislada (`iframe` con `sandbox` sin `allow-same-origin`, sin red, intérprete, nada en `window`). Nunca uses `vega-embed` ni aceptes `url`, `href`, `image`, expresiones o selecciones (D79). Revisa los avisos de seguridad de vega al actualizar.
- La respuesta solo admite negrita y listas; el servidor quita enlaces, imágenes y HTML (D82).
- Sin notas de movimientos ni borradores en los resultados (D83, D85). La conversación no se guarda (D84).
- La ruta del asistente verifica sesión y origen por su cuenta: el proxy no protege `/api/*`.
- Tope propio en `ai_usage` con `scope = 'assistant'` (D69); la captura cuenta solo el suyo. Ningún log ni fila guarda texto de la conversación ni entradas de las herramientas.
- Cambiar el prompt, el modelo o el contrato de una herramienta exige correr `pnpm test:ai` y anotar el resultado.

**Tareas programadas**

- Se implementan con `pg_cron` (horarios en UTC: Bogotá = UTC − 5).
- Deben ser idempotentes: ejecutarlas dos veces no duplica datos ni correos.

## Diseño

La fuente de verdad visual es `DESIGN.md`; sus tokens viven en `app/globals.css`, que es la única hoja de estilos. Si un valor no está ahí, no se usa.

**Principios** (detalle en `DESIGN.md`)

- Un monto protagonista por pantalla, que responde su pregunta (cuánto pago, cuánto debo, cuánto cuesta).
- Tres niveles de texto: montos y títulos, texto normal y etiquetas pequeñas atenuadas.
- El color significa algo: verde es acción o positivo, ámbar es pronto, rojo es problema; cada tarjeta tiene su color de identidad. Ningún estado depende solo del color.
- Lo estimado se ve distinto (borde punteado o trama y la etiqueta "Estimado"), nunca con una frase.
- Pesos y dólares nunca se suman: "$1.640.500 y US$ 9,00".
- Como máximo una acción principal por pantalla; Inicio y Mes no tienen (D66).
- Sin sombras: la profundidad sale de `ground`, `surface` y `surface-raised`. Solo los diálogos usan `scrim`.

**Clases y tokens**

- Solo clases de los tokens: `bg-ground`, `bg-surface`, `bg-surface-raised`, `text-text`, `text-text-2`, `text-text-3`, `border-line`, `bg-primary`, `text-warning`, `bg-danger-soft`… Tailwind no tiene otros colores, tamaños de texto ni radios: una clase por defecto (`text-sm`, `bg-blue-500`, `rounded-lg`) no pinta nada y `pnpm lint` la rechaza (`scripts/check-design.mjs`). Nunca hex, `rgb()`, valores arbitrarios de color ni sombras.
- Estilos de texto: `text-hero`, `text-amount-lg`, `text-amount`, `text-amount-sm`, `text-second`, `text-title`, `text-heading`, `text-body`, `text-support`, `text-label`, `text-tag`. Montos en `font-display` con `tabular-nums` y a la derecha en listas.
- Radios: `rounded-tag`, `rounded-control`, `rounded-block`, `rounded-panel`, `rounded-hero`, `rounded-bar`, `rounded-full`.
- Colores de tarjeta: `card-1` a `card-6`. `cards.color` guarda la clave, nunca un hex; se usan en el punto junto al nombre o los últimos 4 dígitos, sus barras y sus series.
- El bloque principal de cada pantalla usa siempre los colores oscuros (`HeroPanel`, `data-ui-theme="dark"`); en modo claro queda invertido.
- Fuentes en `app/layout.tsx`: Space Grotesk (`--font-ac-display`) para nombre, títulos y montos, e Inter (`--font-ac-sans`) para lo demás.

**Pantallas**

- Las páginas no consultan la base: usan cargadores de `lib/queries` (D63). Las acciones del servidor revalidan con `lib/revalidate-views.ts`.
- Todo enlace sale de `appRoutes` (`lib/routes.ts`); ninguna ruta se escribe a mano.
- Formularios largos en página (con la acción principal fija abajo en el celular, `FormActions`), formularios cortos en diálogo (`Dialog`). Cada pantalla tiene su `loading.tsx` con `ScreenSkeleton`.
- Escritorio con navegación lateral; celular con navegación inferior y "Más". Áreas táctiles de 44 × 44 px con puntero táctil sin agrandar el diseño denso (capa base de `app/globals.css`).
- Iconos de Lucide a 20 px (`size-5`) con `strokeWidth={1.75}`, solo donde aclaran una acción. Sin emojis ni ilustraciones.
- Asistente (H14, D81): botón flotante abajo a la derecha (en el celular, encima de la navegación inferior) y panel flotante de 420 px no modal en escritorio, con borde `strong-border` y sin sombra; pantalla completa en el celular. "Enviar" es un botón de icono, no la acción principal de la pantalla.

**Textos de la interfaz**

- Español de Colombia, tuteando, frases cortas. Sin signos de exclamación ni lenguaje alarmista.
- Las nueve reglas de textos de `DESIGN.md`: títulos que nombran (1 a 3 palabras), sin subtítulos, un nombre por concepto, explicaciones a demanda (`InfoTip`), notas de hasta 10 palabras.
- Todo formato pasa por `lib/format.ts`:
     - Pesos sin decimales y punto de miles: `$1.284.500`.
     - Dólares con dos decimales: `US$ 15,99`.
     - Fechas cortas `15 nov`, con día cuando ayuda `vie 15 nov`, año solo si no es el actual; periodos con raya (`16 oct – 15 nov`).
     - Porcentajes sin decimales (`68%`); tasas con dos (`28,45% E.A.`).

**Una pantalla está terminada** cuando funciona a 1440 y a 360 px en ambos temas, usa datos reales, pasa `pnpm lint` y cumple `DESIGN.md`.

## Reglas de dominio (resumen)

Detalle completo en la sección 5 de `docs/PRD.md`.

- **Asignación al extracto:** un movimiento con fecha `d` pertenece al extracto cuya fecha de corte es la primera mayor o igual a `d`. Con corte el 15, una compra del 15 va a ese mes y una del 16 al siguiente.
- **Tasa mensual:** `i = (1 + EA)^(1/12) − 1`.
- **Amortización por tarjeta:** `fixed_principal` (capital P/N + interés sobre saldo; por defecto) o `french` (cuota fija).
- **Cuota k** cae en el extracto de la compra más k − 1 meses. Compras a 1 cuota o marcadas sin intereses usan i = 0.
- **Avance:** genera el movimiento del avance (tasa de avances) y otro de comisión, misma fecha y extracto.
- **Suscripciones:** un cobro por fecha, garantizado por índice único `(subscription_id, date)`.
- **Total del extracto:** compras de 1 cuota + cuotas + suscripciones + avances y comisiones + intereses + cuota de manejo + seguros + ajustes − devoluciones. Los pagos van aparte y el interés ya incluido en una cuota no se suma dos veces.
- **Mes de pago (R7):** un extracto pertenece al mes de su `due_date` en Bogotá. Toda la vista por meses usa este criterio; el gasto por mes de compra (D5) solo aparece como dato secundario y con su propia etiqueta. Nunca mezcles ambos criterios en un mismo total.
- **Proyección (R7, H9 pendiente):** mes actual abierto y futuros combinan reales con suscripciones elegibles de tarjetas activas y manejo solo de extractos virtuales. Dedupe por `(subscription_id, date)` dando prioridad a importe, TRM y asignación del real. Conservar fechas/importes guardados; sin compras supuestas ni persistencia. Sin TRM, "Total conocido" incompleto con aviso, no cero inventado. Lógica en `lib/domain/months.ts`.
- **Confirmación de pago (D26):** "Pendiente de confirmar pago" suma totales calculados de extractos reales sin `paid_at`, sin descontar abonos ni sumar previstos. Marcar pagado no crea pagos ni libera cupo. `real_total` no sustituye al calculado (D27).
- **Rango y deuda:** 12 meses de pago futuros como máximo; manejo puede generarlos por sí solo. Avisar de cuotas/extractos reales posteriores. Preservar historial y saldos de archivadas; deuda total registrada secundaria según D2, sin proyecciones ni límite de horizonte.
- **Desglose y comparación:** conceptos y categorías usan R7, cuotas por `total_cop` y categoría original, ajustes incluidos, devoluciones restadas, sin duplicar compra/interés. D5 solo como dato separado. Comparaciones solo entre meses cerrados con datos y sin proyección/TRM faltante (D28, D29). Conservar ceros/negativos y usar alternativa textual si una barra proporcional no es válida.
- **Integración de meses:** lecturas compartidas entre inicio/detalle y actualización de todas las vistas afectadas por cada escritura, incluidas referencias anteriores tras editar/borrar. Considerar cron, TRM y cambio de día; no añadir caché persistente sin invalidación. Controles de pago repetibles con IDs únicos y botones secundarios, no varias copias completas de `StatementControls`.

- **Compras en curso (R8, D31, D49):** la cuota k y el saldo se copian del último extracto del banco (k ya facturada, saldo después de ella). Las cuotas previas (`before_tracking`) nunca entran en extractos, meses, totales ni cupo, y registrar una compra en curso no crea extractos anteriores, cuota de manejo en ellos ni comisión de avance. Si el capital previo no coincide con el plan, manda el saldo del banco: misma cuota, menos cuotas.
- **Cambio de cuotas (D40, D50):** se piden las cuotas restantes (1 a 36); el plan efectivo admite hasta 72 cuotas.
- **Intereses sobre saldo (R8, D32):** en `on_balance` las cuotas son solo capital y el interés es un único cargo por extracto, real o estimado. Nunca sumes interés por cuota y por saldo en la misma tarjeta.
- **Pago mínimo y deuda total (R8, D33):** se calculan por extracto y por moneda. COP y USD no se suman entre sí; el equivalente COP es solo referencia. Desde H10, la falta de TRM solo deja sin equivalente COP de referencia; no vuelve incompleto el total en pesos ni el de dólares.

- **Pagos y abonos (R9, D37, D38):** un pago cubre primero el mínimo facturado; el excedente es abono a capital según la regla de la tarjeta. Nunca apliques un pago en COP al saldo en USD. El orden de Bancolombia dentro de un mismo nivel no es público: el supuesto "más antigua" debe quedar marcado y ser corregible.

- **Sugerencias por comercio (R11, D53):** deterministas por nombre normalizado; solo llenan campos que el dueño no tocó y nunca sugieren valor, fecha ni tarjeta.
- **Costo de diferir (R11, D54):** usa la misma regla de intereses que la app (cuotas de R2 en `per_installment`, estimación de R8 en `on_balance`); nunca una fórmula aparte. Todo valor sobre el futuro se etiqueta como estimado; compras sin intereses o a una cuota cuestan 0.
- **Importación mensual (R11, D55):** el archivo no se guarda ni se registra en logs. La importación solo agrega movimientos, en una transacción; nunca cambia montos, fechas, cuotas, categoría ni extracto de los existentes (enlazar un conflicto solo guarda su `import_key`) y nunca importa pagos.
- **Dólares pagados con pesos y cupo (R11, D52, D56):** se guarda el valor exacto en pesos debitado; el cupo valora la deuda neta en USD, en dólares, con la TRM vigente, no con la de cada compra.
- **TRM diaria (D57):** `fx_rates` se llena con una tarea diaria idempotente; si falta la TRM no se inventa un valor.

- **Escenarios (R12, D70–D75):** los hechos hipotéticos se aplican en orden de fecha con las funciones existentes (plan de compra, avance, pago, abono, cambio de cuotas), desde el periodo abierto de su tarjeta. Horizonte de 12 a 72 meses solo en simulaciones; las pantallas siguen en 12. Deuda y cupo por mes con el pago mínimo a tiempo como supuesto por defecto. El gasto habitual es solo del asistente, aparte y estimado, nunca en las pantallas.

## Casos de prueba obligatorios en `lib/domain/`

- Compra el mismo día del corte y un día después.
- Corte el 31 en febrero (año normal y bisiesto) y en meses de 30 días.
- Fecha de pago que cae en el mes siguiente al corte.
- Compra a 12 cuotas con ambos métodos: la suma del capital es exactamente P.
- Compra a 1 cuota y compra sin intereses: interés 0.
- Suscripción mensual con día de cobro 31.
- Suscripción anual que renueva en un año bisiesto.
- Mes de pago: extracto con corte en un mes y fecha límite en el siguiente (corte 31, pago 5).
- Proyección: día 31, anual en rango, pausada/cancelada, prueba y tarjeta archivada; actual abierto con cobro antes del corte pagadero este mes; manejo no duplicado y horizonte solo con manejo.
- Dedupe real/previsto por suscripción/fecha y transición por cron sin doble conteo; USD sin TRM mantiene aviso de total incompleto (hasta H10; desde el paso 30, aviso de equivalente COP faltante con el total en dólares intacto).
- Estados: vencido, pendiente, todos/algunos extractos marcados y estimado; actual vacío no Pagado. Un abono parcial no reduce el pendiente de confirmar y `real_total` no cambia el total.
- Estado por extractos (D65): mes posterior al actual con extractos cortados sin marcar es Por pagar y se compara con el anterior; con extractos reales abiertos, Abierto; solo virtuales, Estimado; cortado sin marcar más uno abierto, Por pagar.
- Rango con cuotas posteriores a 12 meses, aviso de límite e historial conservado con todas las tarjetas archivadas.
- Desgloses por concepto/categoría que cuadran, con ajustes, cuotas/interés sin duplicar, "Sin categoría", devoluciones y totales cero/negativos.
- Comparación entre meses de pago cerrados; mes abierto, futuro o incompleto sin afirmación de ahorro ni porcentajes inválidos.

- Compra en curso con plan consistente (cuota 3 de 4) y con abono previo (saldo del banco menor al plan): cuotas efectivas y última cuota, con centavos (GeoGuessr: última de $874,36).
- Intereses estimados en `on_balance`: compras con y sin interés, avances, compras a una cuota excluidas y tasas distintas por compra.
- Pago mínimo y deuda total por moneda contra los extractos de noviembre de 2026 (Visa: $1.178.836 y $3.845.775; Mastercard: $1.706.234 y $4.265.728, US$9 y US$154 con el redondeo del banco).
- Suscripción diferida a 36 cuotas: la proyección acumula una cuota por cobro y no suma el valor completo.
- Abono con la prioridad de Bancolombia en pesos y en dólares; reducir plazo frente a reducir cuota; pago total que liquida las cuotas futuras.
- Cambio de cuotas restantes desde la próxima sin facturar, conservando facturadas y previas, incluido un plan efectivo de más de 36 cuotas.
- Sugerencia por comercio: misma tarjeta antes que otra, nombre con tildes y espacios distintos, campos ya tocados sin sobrescribir.
- Costo de diferir: $9.000 a 36 cuotas con 2,1003 % M.V. en capital fijo da $3.496,99 de intereses en `per_installment` (i × P × (N + 1) / 2) y $3.307,96 en `on_balance` (i × P × (N − 1) / 2, sin interés en el extracto de la compra), con el redondeo por cuota o por extracto; compra sin intereses da 0; compra en curso cuenta solo desde la cuota registrada.
- Importación mensual: el mismo archivo dos veces no duplica; coincidencia por `import_key` y, sin ella, por tarjeta, fecha, valor, moneda y comercio; cobros de suscripciones, cuota de manejo e intereses ya registrados no se duplican; pagos nunca se importan; conflictos sin importar; la vista previa no deja cambios.
- Pago en dólares con pesos: US$154 pagados con $510.000 dan una tasa de 3.311,6883; US$153,26 con $510.000 dan 3.327,6785 y conservan $510.000,00 exactos. Cupo de la Mastercard con TRM de $3.301,91: $10.528.221,51.
- TRM del extracto: para el corte del 15 de noviembre de 2026 (periodo de vigencia del 14 al 17) es la del 13, $3.301,91.
- Escenarios: compra de $2.400.000 a 12 cuotas el 10 de febrero con corte 15 no cambia febrero y entra al pago del 2 de marzo, solo con capital en `on_balance`; 6 frente a 12 cuotas; abono con reducir plazo y reducir cuota; pago total; suscripción pausada y cancelada desde una fecha; horizonte hasta 72 meses; hechos en extractos cortados rechazados; situación sin hechos igual a las pantallas.
- Gasto habitual: menos de 3 extractos da "Sin datos suficientes"; una compra excepcional no mueve la mediana; el extracto abierto nunca suma un valor negativo.

## Forma de trabajar

1. Antes de escribir código, lee `docs/PRD.md` y propón un plan corto: archivos a crear o modificar, migraciones, pruebas y riesgos. Espera aprobación si la tarea es un hito completo.
2. Implementa en pasos pequeños; en lógica de dominio, escribe primero las pruebas.
3. No implementes funcionalidades de v2 o v3 a menos que se pidan explícitamente.
4. Si una regla de negocio es ambigua o el PRD no la cubre, pregunta en vez de suponer. Si decides algo menor, déjalo anotado en el resumen final.
5. Al terminar, resume qué cambió, qué quedó pendiente y cualquier decisión tomada.

## Definición de terminado

Una tarea está terminada solo si:

- `pnpm typecheck`, `pnpm lint` y `pnpm test` pasan sin errores.
- `supabase db reset` aplica todas las migraciones sin errores.
- Los tipos de `lib/database.types.ts` están regenerados si cambió el esquema.
- La UI nueva funciona en pantallas de 360 px y en modo oscuro.
- La UI nueva solo usa colores, radios y estilos de texto definidos en `app/globals.css`.
- No quedan `console.log`, código comentado ni `TODO` sin explicar.

## Estilo de código

- Componentes en PascalCase, funciones y variables en camelCase, tablas y columnas en snake_case.
- Preferir Server Components; usar `"use client"` solo donde haya interactividad.
- Un componente por archivo; nombres de archivo en kebab-case.
- Mensajes de commit en inglés con formato Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

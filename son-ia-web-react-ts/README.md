# SON-IA · Frontend (React + TypeScript + Vite)

Dashboard del ecosistema de agentes SON-IA para Integratel Perú (Movistar).
Ingiere 6 extractos CSV reales (pipe-delimited), los rutea a 4 agentes
(Facturación, Cobranzas, BI, **Predicción**) coordinados por un orquestador
que **toma decisiones según los datos** (no solo ejecuta una secuencia
fija), y renderiza los resultados en un dashboard responsive. Incluye un
clasificador de correos y un asistente conversacional con **IA real**
(Claude, vía la API de Anthropic).

## Requisitos

- Node.js 18+
- npm

## Cómo correrlo

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Ve a la pestaña **Datos**, carga los 6 CSV
(están de muestra en `sample-data/`, con datos reales anonimizados) y
presiona **Procesar dataset**.

### Activar la IA real (clasificador de correos + asistente)

```bash
cp .env.example .env
# completa VITE_ANTHROPIC_API_KEY con tu key de https://console.anthropic.com
```

Sin la key, el clasificador de correos cae automáticamente al modo por
reglas (keyword-matching) y el asistente muestra un aviso — el resto del
dashboard funciona igual. **Advertencia de seguridad:** la key se usa acá
directo desde el navegador (aceptable para demo/hackathon, nunca para
producción — ver el comentario en `.env.example` y en `src/lib/aiClient.ts`
sobre cómo moverlo a un backend).

## Otros comandos

```bash
npm run build       # build de producción en dist/
npm run typecheck   # valida TypeScript en modo estricto, sin emitir archivos
npm run preview     # sirve el build de producción localmente
```

## Arquitectura

```
src/
  lib/
    types.ts        Modelo de dominio: Cliente, Factura, Pago, NotaCredito,
                     PlantaFija, PlantaMovil, y los tipos de salida de cada agente.
    csv.ts           Parser pipe-delimited + coerción de fechas (3 formatos
                      distintos conviven en los extractos) y números.
    ingestion.ts      Detecta el tipo de cada archivo por firma de columnas
                       (no por nombre de archivo) y lo mapea a su tipo.
    stats.ts           Regresión lineal (mínimos cuadrados) y bucketing por
                        semana ISO — usado por el agente de Predicción.
    aiClient.ts         Cliente real a la API de Anthropic (Messages API):
                         clasificación de correos y asistente conversacional.

  agents/
    facturacion.ts    Valida estado SUNAT del cliente, documentos duplicados,
                        montos inválidos y moneda faltante.
    cobranzas.ts         Concilia pagos y notas de crédito contra facturas
                           (soporta pagos parciales / múltiples pagos por
                           factura), calcula período de cobro, detecta mora,
                           clasifica NC por motivo estimado (heurística) y
                           mide antigüedad de pagos huérfanos sin identificar.
    bi.ts                 Consolida KPIs: ratio cobrado/facturado (global y a
                            30 días), período medio de cobro, provisión de
                            cobranza dudosa, ranking de clientes en riesgo.
    prediccion.ts          NUEVO. Proyecta cobros, DSO y cartera vencida con
                             regresión lineal sobre series históricas reales,
                             y calcula un score heurístico de propensión al
                             impago por cliente. Ver metodología documentada
                             en el propio archivo.
    orquestador.ts          Corre ingesta → facturación → cobranzas → BI →
                             predicción, y en cada etapa evalúa umbrales sobre
                             los datos para decidir qué recomendar (priorizar
                             revisión, escalar a mesa de recupero, alertar
                             tendencia a la baja) — log de decisiones, no solo
                             de progreso.

  components/          UI en React + TSX, consume los tipos de lib/agents.
  App.tsx               Estado global del pipeline (archivos, progreso,
                          resultado) y ruteo entre pestañas.
```

## LLAVE DE UNIÓN ENTRE TABLAS: usar `razonSocial`, no el RUC

Hallazgo importante al auditar los datos reales: el campo
`NUMERO_IDENTIFICACION_FISCAL` / `NRO_IDENTIFICACION_FISCAL` viene
**anonimizado de forma independiente en cada extracto** — la misma empresa
tiene un RUC distinto en la tabla de clientes que en la de facturas. Se
verificó empíricamente: el RUC matchea clientes↔facturas solo ~44%, mientras
que `RAZON_SOCIAL` (el código `CLIENT_XXXXX`) matchea al 100% en las 6
tablas. Todo el pipeline usa `razonSocial` como llave de cliente. El RUC se
conserva solo como dato de referencia (para el chequeo de estado SUNAT).

## Estado frente a la ficha del desafío (actualizado)

### ✅ Cumple con evidencia real
- Datos disponibles, ratio cobrado/facturado a 30 días, período medio de
  cobro, PCD: igual que antes, calculado sobre datos reales.
- Conciliación de pagos / detección de pagos huérfanos: igual que antes.
- **Clasificación de correos con IA real**: si hay `VITE_ANTHROPIC_API_KEY`
  configurada, cada correo se manda a la API de Anthropic (Claude) y el
  modelo devuelve categoría + razón + urgencia — ya no es keyword-matching.
  Sin key, cae a reglas (transparente en la UI: "IA real" vs "modo reglas").
- **Asistente conversacional funcional**: reemplaza el placeholder de Dify.
  Responde en lenguaje natural sobre el ciclo procesado, con el resumen del
  pipeline como contexto (no inventa cifras fuera de eso).
- **Predicción y proyecciones**: nuevo agente con regresión lineal sobre
  series históricas reales — proyecta cobros semanales, DSO y cartera
  vencida (esta última combinando vencimientos ya conocidos con la tasa
  histórica de no-cobro a 30 días). Metodología documentada en
  `agents/prediccion.ts` — deliberadamente estadística clásica y auditable,
  no una red neuronal, para no sobreajustar ni prometer de más.
- **Orquestador dinámico**: además de coordinar la secuencia, ahora evalúa
  umbrales sobre los datos de cada ciclo y decide qué recomendar (priorizar
  revisión de facturación, escalar a mesa de recupero, alertar tendencia de
  cobros a la baja). El log de decisiones queda visible en el Panel general.

### ⚠️ Sigue a medias, con la aproximación documentada
- **Notas de crédito por motivo**: el extracto sigue sin traer un campo
  "motivo", así que se clasifica por una heurística de proximidad de fechas
  (NC emitida ≤10 días de la factura = "posible error operativo"). Es un
  proxy declarado como tal, no un dato certero — se muestra así en la UI.
- **Tiempos de identificación de depósitos**: se agregó un proxy real
  (antigüedad en días de cada pago huérfano que sigue sin identificar a la
  fecha de corte), pero no es tiempo de resolución real porque no hay
  timestamp de cuándo se identificó un depósito.
- **Reducción de tiempos de conciliación bancaria**: se agregó una
  estimación de horas manuales ahorradas, con el supuesto (minutos por
  transacción) declarado explícitamente y separado de la única cifra que sí
  es una medición real (el tiempo del pipeline, medido con
  `performance.now()`).

### ❌ Sigue sin implementar (honesto, para no sorprender en el pitch)
- **3 momentos del ciclo de facturación**: solo se cubre el momento 3
  (rebaja/conciliación post-pago) sobre facturas ya existentes. Los momentos
  1 (asesoría previa / validación de PxQ) y 2 (emisión, autogestión del
  cliente) no están — requieren datos e integraciones que no vienen en los
  6 extractos.
- **Sin conexión a sistemas reales**: sigue corriendo 100% en el navegador
  sobre CSV subidos a mano. SQL Server, Teradata, ETLs, RPAs en Python: no
  integrados. La lógica de `lib/ingestion.ts` y `agents/*.ts` está aislada
  de React a propósito para que mover esto a un backend sea directo.
- **"Adelanto operativo de caja", "mesas de aceleración de recupero" (como
  proceso operado, no solo recomendado), "parametrizaciones automáticas del
  sistema de cálculo", "armado de ficheros de rebajas"**: ninguno
  implementado. El orquestador ahora *recomienda* escalar a mesa de
  recupero cuando el ratio a 30 días cae bajo el umbral, pero no ejecuta la
  gestión en sí.
- **Skills de dominio**: siguen siendo 4 (facturación, cobranzas, BI,
  predicción) de la lista completa que pide la ficha (contabilidad,
  finanzas, comercial, legal, marketing, estadística, data science, gestión
  de proyectos). Predicción cubre parte de "estadística/data science"; el
  resto sigue siendo un hueco real.

## Próximos pasos sugeridos

- **Backend real**: mover `lib/ingestion.ts`, `agents/*.ts` y
  `lib/aiClient.ts` a un backend (Node/Python) que reciba los CSV, procese,
  guarde la `VITE_ANTHROPIC_API_KEY` como secreto de servidor (no en el
  navegador), y exponga los resultados vía API.
- **Persistencia**: el resultado del pipeline vive solo en memoria (se
  pierde al recargar). Si se requiere historial — y para que las
  proyecciones de `prediccion.ts` mejoren con más semanas reales — agregar
  una capa de storage.
- **Motivo real de NC**: si se puede conseguir el campo "motivo" en el
  extracto de origen, reemplazar la heurística de `cobranzas.ts` por el
  dato real.


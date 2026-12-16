# Plan Técnico: Spec 042 — Recintos Deportivos y Captación de Leads

- **Estado:** `APPROVED` (Auditoría EGM Goldfish `T042-01.1` y cierre `T042-01.2` el `2026-12-15` con hallazgos `C1–C8`, `M1–M5`, `N1–N4` incorporados; apunta a [`spec.md`](./spec.md) sin duplicar requisitos)
- **Feature ID:** `042_recintos_deportivos_y_captacion`
- **Última actualización:** `2026-12-15`

---

## 1. Arquitectura de Datos y Backend (`0` Funciones Serverless Nuevas)

Con `Spec 041`, la cuota de Vercel Hobby está en **11/12** funciones en `api/`. Para conservar el margen libre y no fragmentar el sistema:

1. **Módulo compartido `lib/quote-shared.js` (cero dependencia circular `C1`):**
   - Extrae desde `api/quote.js` las utilidades `getFactorComuna`, `getComunaLabel`, `getPermisosData` y `sanitizeNotesForPdf`, y las re-exporta desde `api/quote.js` para conservar compatibilidad 100% con `api/mcp.js` y las suites existentes.
2. **Motor deportivo en `lib/sports-quote-engine.js` (`C2, C3, C7, C8`):**
   - Exporta catálogo cerrado con sub-tramos por `estandarDeportivo` y límites `[minArea, maxArea]` (`Multicancha` `300–1200`, `Futbol7_Futsal` `600–2500`, `Tenis` `500–900`, `Camarines` `30–300`, `Recinto_Gimnasio` `100–1500`).
   - Whitelist estricta (`validarSolicitudDeportiva`): rechaza con **HTTP 400** combinaciones inválidas, `area` fuera de rango, `iluminacionLed`/`cierreAlto` fuera de canchas, `terrenoComplejo: true` en `RenovacionExistente`, o enums desconocidos (`alcanceObra` obligatorio `'ObraNueva' | 'RenovacionExistente'`; `permisos` `'Idea' | 'Planos' | 'PermisoAprobado' | 'ArquitectoPropio'`; `mandante` `'Colegio' | 'Condominio' | 'Club_Inversionista' | 'Empresa' | 'Particular'`).
   - Fórmula algebraica determinista (`calcularPresupuestoDeportivo`): `baseMin/Max = area * minUfM2/maxUfM2` → multiplicadores sobre base (`factorEscala`, `factorTerreno` interno **`+12% a +20%`** en `ObraNueva` evitando colisión con `TERRITORIAL_LEAK_REGEX`, `getSportsPermisosData` con **`1.00`** en `RenovacionExistente`) → suma adicionales compatibles (`iluminacionLed`, `cierreAlto`) → `getFactorComuna(comuna)` sobre el total final y redondeo `Math.round()`, retornando `{ ufMin, ufMax, minUF, maxUF, ufM2Min, ufM2Max, alcanceResumen, exclusiones, notaPermisos }`.
   - Expone 4 builders independientes aislados del copy habitacional: `generateSportsPdfBuffer` (1 página Letter), `buildSportsEmailData`, `buildSportsAdminEmailData` y `buildSportsAdminWhatsAppMessage` (usando siempre `"Renovación / Habilitación"`, cero `"remodelación"`).
3. **Despacho polimórfico, Fail-Safe y Seguridad en `api/quote.js` y `lib/leads-state.js` (`C5, C6, M2, M4`):**
   - Pipeline deportivo en `api/quote.js`: `isBotSubmission` → `checkAndIncrementRateLimit` IP general (para todo `POST /api/quote`) → bifurcación temprana `isSportsQuotePayload(req.body)` → validación whitelist/límites `HTTP 400` → sanitización anti-*formula injection* (`=+-@`) en `utm_*`/`gclid`/`fbclid` → **Persistencia Fail-Safe previa** (`setLeadState` + `await flushLeadState` en `lib/leads-state.js` preservando explícitamente los campos deportivos/atribución ante reescrituras como Cal.com + `persistLeadToGoogleSheets` con columnas deportivas y UTMs como respaldo durable sin TTL de 14 días) → generación PDF + SMTP Nodemailer (`connectionTimeout: 3000`, `greetingTimeout: 3000`, `socketTimeout: 4500`) + alerta WhatsApp. En `lib/leads-state.js`, `kvCommand` incorpora `AbortController(1500 ms)`.
   - Las 4 categorías residenciales existentes (`Casa Nueva`, `Ampliacion`, `Quincho`, `Remodelacion`) conservan 100% intactas sus reglas y salidas.
4. **Aislamiento en Nurturing y Agentes Conversacionales (`C7`):**
   - `api/_emailNurturing.js`: agregar guard `if (quoteRec.vertical === 'deportivo') return null;` en `classifyQuotedProfile` para evitar correos habitacionales cruzados.
   - `lib/intent-router.js`, `lib/knowledge-retriever.js` y `lib/agent-consultor.js`: reconocer intención deportiva (evitando calcular `Casa Nueva` por defecto o responder con copy habitacional) y derivar a `/servicios/espacios-deportivos#contacto`.
5. **Contratos JSON Cerrados (`API` y `MCP`) (`C6`):**
   - **`POST /api/quote` (entrada deportiva):** `{ vertical: 'deportivo', tipoDeportivo (o alias tipo), alcanceObra, estandarDeportivo, area, comuna, permisos?, mandante?, institucion?, iluminacionLed?, cierreAlto?, terrenoComplejo?, nombre, email, telefono, notas?, solicitaVisita?, attachmentsMeta?, utm_source?, utm_medium?, utm_campaign?, utm_term?, utm_content?, gclid?, fbclid?, website_url?, _hp_check?, _ts?, _token? }`.
   - **`POST /api/quote` (`200 OK` deportivo):** `{ success: true, vertical: 'deportivo', message, calendarUrl, ufMin, ufMax, minUF, maxUF, ufM2Min, ufM2Max, alcanceObra, tipoComercial, estandarComercial, alcanceResumen, exclusiones, notaPermisos, solicitaVisita, driveUpload }`.
   - **`api/mcp.js` tool `cotizar_recinto_deportivo`:** mantener `cotizar_construccion` intacta en `tools[0]` (`tests/spec-031`) y agregar `cotizar_recinto_deportivo` **al final de `tools`** con `inputSchema` en `snake_case` (`tipo_deportivo`, `estandar_deportivo`, `alcance_obra`, `metros_cuadrados`, `comuna`, `permisos`, `iluminacion_led`, `cierre_alto`, `terreno_complejo`; `required: ['tipo_deportivo', 'estandar_deportivo', 'alcance_obra', 'metros_cuadrados']`), delegando en `lib/sports-quote-engine.js`, sincronizando `public/.well-known/mcp/server-card.json` y actualizando `tests/spec-037-conversational-concierge-evals.spec.js:101`.

---

## 2. Arquitectura de Landing (`/servicios/espacios-deportivos`) y Cotizador UI

### 2.1. Estructura de Secciones (Wireframe y Conversión)
1. **Hero B2B/Institucional (`#05080B` / `#0E1A24` / CTA `#00B4F0` texto `#05080B`):**
   - `<h1>`: *"Construcción de Multicanchas, Canchas y Recintos Deportivos en la Región Metropolitana"*
   - Resumen citable (GEO pirámide invertida) con las 5 líneas de obra + alcance integral DOM/SEC + CTA directo a `#contacto` (cotizador deportivo) y WhatsApp oficial.
   - Render Hero Nano Banana (16:9) reutilizando `public/deportivo_multicancha.webp` etiquetado discretamente como *"Propuesta arquitectónica referencial"* (total: 5 `.webp` 16:9 + `public/deportivo_og.jpg`).
2. **Bloque "Dos Caminos según tu Proyecto":**
   - **Obra Nueva Llave en Mano** (movimiento de tierras, radier/subbase, estructura, cierres, iluminación y carpeta DOM/SEC).
   - **Renovación y Habilitación Rápida** (sobre losa/recinto existente: repavimentación, demarcación, cambio de carpeta, cierres e iluminación LED — pensado para aprobación ágil en colegios y condominios).
3. **Catálogo Técnico de 5 Capacidades (Tarjetas 16:9 + Especificación Real, sin alta gama):**
   - Multicanchas (`Renovación 1,2–2,2` · `Obra Nueva 2,8–4,5 UF/m² + IVA`)
   - Fútbol 7 / Futsal (`Renovación carpeta 1,5–2,3` · `Obra Nueva 2,5–4,0 UF/m² + IVA`)
   - Tenis (`Renovación 1,3–2,2` · `Obra Nueva 3,2–4,8 UF/m² + IVA`)
   - Camarines con Baños y Duchas (`Habilitación 15–24` · `Obra Nueva 22–35 UF/m² + IVA`, detallando obra húmeda)
   - Recinto de Gimnasio (`Habilitación galpón 8–15` · `Obra Nueva 16–26 UF/m² + IVA`, aclarando *"Obra civil y estructura completa; equipamiento/máquinas por cuenta del mandante"*).
4. **Tabla HTML (`<table>`) Comparativa Oficial de Valores Referenciales UF/m² + IVA:**
   - Diseñada para lectura rápida del mandante y extracción limpia por LLMs (ChatGPT, Perplexity, Gemini, AI Overviews).
5. **Cotizador Deportivo Dedicado (`public/sports-quote-wizard.js`, `Cache-Control: no-cache` en `vercel.json`) sobre `<div id="cotizador">` / `<section id="contacto">`:**
   - Paso 1: Tipo de proyecto (5 opciones) y Modalidad (*Obra Nueva* vs. *Renovación / Habilitación*).
   - Paso 2: Estándar/superficie válida filtrada dinámicamente (nunca opciones inválidas).
   - Paso 3: Superficie estimada (`m²` validada dentro de `[minArea, maxArea]` por tipología) + Adicionales compatibles (ocultando `iluminacionLed`/`cierreAlto` en `Camarines` y `Recinto_Gimnasio`, y `terrenoComplejo` en `RenovacionExistente`).
   - Paso 4: Comuna RM + Etapa de permisos (`Idea`, `Planos`, `ArquitectoPropio`, `PermisoAprobado`) + Tipo de mandante (`Colegio`, `Condominio`, `Club_Inversionista`, `Empresa`, `Particular`).
   - Paso 5: Datos de contacto separando `"Nombre y Apellido"` (persona) de `"Institución / Condominio / Empresa"` (opcional, anti-falsos positivos en `_botGuard.js`) + captura oculta y sanitizada de `utm_*`, `gclid`, `fbclid` + micro-copy ARCO no bloqueante con enlace `/privacidad` (`Spec 009`).
   - Resultado: rango estimado `ufMin – ufMax UF netos (+IVA)` + envío de ficha técnica y enlace directo a visita técnica en Cal.com.
   - *(En `public/quote-wizard.js` residencial se aplica exclusivamente un ajuste quirúrgico para capturar y enviar `utm_*`/`gclid`/`fbclid`, sin tocar `CONFIG_POR_TIPO`).*
6. **Proceso Constructivo y Respaldo Normativo en 4 Pasos + FAQPage:**
   - Visita de factibilidad en RM → Anteproyecto y cálculo / permisos DOM-SEC → Ejecución a suma alzada → Entrega con carpeta técnica y garantías LGUC Art. 18.
   - Bloque FAQ optimizado con respuestas directas de 2–3 líneas alineadas 1:1 con JSON-LD `FAQPage`.

---

## 3. Estrategia de Medición y Atribución (Google Ads / Meta Ads)

- **Captura de sesión y sanitización:** Guardar en `sessionStorage` al primer ingreso los query params `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `gclid`, `fbclid` (sanitizados contra *formula injection* `=+-@` al inicio), actualizando `public/privacidad.html` (`Spec 009`) antes de encender píxeles.
- **Eventos de conversión recomendados (con guard defensivo `if (Array.isArray(window.dataLayer))` cuando GTM/Pixel no estén cargados):**
  - `quote_started` (`vertical: 'deportivo' | 'residencial'`)
  - `quote_submitted` (`vertical`, `tipo`, `uf_min`, `uf_max`, `mandante`)
  - `whatsapp_click` (`vertical`, `origen_pagina`)
  - `calcom_click` (`vertical`)

---

## 4. Plan de Sincronización Atómica y Validación

1. Mantener intactos `AggregateOffer` de `/` y `/precios` (`11`–`27` `CLF`, sin porcentajes territoriales internos prohibidos ni alterar las 4 tarjetas `#servicios` de `index.html`), y declarar en `/servicios/espacios-deportivos` `Service` con `offers: AggregateOffer` (`1.2`–`35` `CLF`) + `hasOfferCatalog`, sin referencia `isPartOf` huérfana y con Breadcrumb nivel 2 hacia `/#servicios`.
2. Actualizar `public/llms.txt` con presupuesto **≤ 350 caracteres nuevos** (sobre `4.017 / 4.500`), asegurando `eol=lf` en `.gitattributes` y añadiendo chequeo `length <= 4500` + clean URLs en `scripts/seo-geo-guardian.js`.
3. Actualizar `public/llms-full.txt`, `public/sitemap.xml`, crear skill independiente `public/.well-known/agent-skills/cotizar-recinto-deportivo/SKILL.md` (con `sha256` LF en `index.json`), sincronizar `public/.well-known/mcp/server-card.json`, agregar rama deportiva en `api/markdown.js`, actualizar `api/mcp.js`, `api/chat.js`, `lib/whatsapp-ai.js`, `lib/intent-router.js`, `lib/knowledge-retriever.js`, `lib/agent-consultor.js`, HTMLs de navegación/footer y `AGENTS.md`.
4. **Orden de despliegue sin deadlock (`T030.1`):** Validar `validatePageSchemas` sobre `public/servicios/espacios-deportivos.html` localmente en `tests/spec-042-recintos-deportivos.spec.js`, ejecutar `npx playwright test` en verde antes de desplegar, desplegar a producción, y solo después activar `/servicios/espacios-deportivos` en `SSOT_SCHEMA_PRICE_RULES` / `GEO_BUYER_QUERIES` de `scripts/seo-geo-guardian.js`, verificar `--dry-run` y notificar vía `scripts/indexnow-notify.js`.
5. Auditoría EGM Goldfish (`T042-01.1`) y consolidación (`T042-01.2`) completadas antes de iniciar la Fase 2 de `tasks.md`.

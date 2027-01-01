# Spec 037: Ecosistema Conversacional SDR, Asesor Consultivo, FSM de Leads y Blindaje en 8 Capas

- **Feature ID:** `037_blindaje_agente_concierge_8_capas`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2027-01-01` (vendedor consultivo informativo + enrutamiento exacto a página informativa y formulario específico por categoría + Pedidos Especiales en Regiones)
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Specs absorbidas:** `015_conversational_sdr_funnel`, `023_conversational_advisor_agent`, `037_blindaje_agente_concierge_8_capas`, `REQ-040-01` (de `040_migracion_modelos_gemini_3_5`), `EARS-029-08` (de `029_traduccion_humana_coherencia_comercial`)
- **Suites de pruebas:** `tests/conversational-sdr.spec.js`, `tests/conversational-advisor.spec.js`, `tests/spec-037-conversational-concierge-evals.spec.js`
- **Archivos gobernados:** `lib/leads-state.js`, `lib/knowledge-retriever.js`, `lib/agent-guardrails.js`, `lib/agent-observability.js`, `lib/intent-router.js`, `lib/agent-consultor.js`, `lib/meta-client.js`, `lib/whatsapp-ai.js`, `api/webhooks/whatsapp.js`, `api/chat.js`, `api/mcp.js`, `api/webhooks/calcom.js`, `api/quote.js` (siembra de estado), `vercel.json` (rewrites retrocompatibles `/api/whatsapp` → `/api/webhooks/whatsapp` y `/api/cal-webhook` → `/api/webhooks/calcom`)

---

## Trazabilidad de Fusión

| Spec Fuente | Alcance Absorbido | Reglas Derogadas / Ajustes a Producción Vigente |
| :--- | :--- | :--- |
| **Spec 015** (`015_conversational_sdr_funnel`) | Regla SDR obligatoria de 3 pasos (Respuesta Concreta → Puente → CTA `#cotizador`), mapa oficial de URLs canónicas (+ 8ª URL `/#guias-dom` incorporada en `037`), tenor literal exacto del *Graceful Pivot*, adaptación de formato por canal (WhatsApp `*` simple vs Web Chat `<a>`), ancla `id="cotizador"` en `public/index.html` y blindaje comercial (Specs 011, 013, 014). | Mapa canónico ampliado a 8 URLs oficiales (sumando `https://www.cuatropuntas.com/#guias-dom`). |
| **Spec 023** (`023_conversational_advisor_agent`) | Máquina de Estados `lib/leads-state.js` (normalización E.164, memoria + Upstash KV), Agente Asesor Consultivo `lib/agent-consultor.js`, Cliente Meta resiliente con modo Mock `lib/meta-client.js`, webhook Meta `api/webhooks/whatsapp.js` y webhook Cal.com `api/webhooks/calcom.js` (entrega de `+56 9 7909 2027` tras `BOOKING_CREATED`, alerta interna y silencio IA). | **DEROGADO `EARS-023-03` original** (`canBotReply(phone) === false` para leads nuevos/no registrados): desde el commit `a4e7056` y `Spec 037`, `canBotReply(phone)` retorna **`true`** en leads nuevos o expirados (>14 días) y **`false` únicamente** en `VISITA_AGENDADA`.<br>**AMPLIADA** la FSM de 3 a **4 estados activos** (`COTIZADO`, `EN_CONVERSACION`, `VISITA_AGENDADA`, `LEAD_GUIA_DOM`), con TTL estricto de 14 días y comando QA `reset` / `#reset`. |
| **Spec 037** (`037_blindaje_agente_concierge_8_capas`) | Blindaje integral en 8 capas: prompts sincronizados sin fugas territoriales ni sobrepromesas, Mini-RAG local determinista (`lib/knowledge-retriever.js`), tool paramétrica `executeParametricQuoteTool()` + `consultar_subsidio_minvu` en `api/mcp.js`, persistencia KV bilateral (`hydrateLeadState`/`flushLeadState`/`hasQuoted`/`conversationHistory` máx. 6 turnos), guardrails de entrada/salida (`lib/agent-guardrails.js`), memoización de modelo + caché LRU 30 min, router unificado (`lib/intent-router.js`) y observabilidad estructurada (`lib/agent-observability.js`). | Vigente al 100%; constituye la columna vertebral consolidada del dominio conversacional. |
| **Spec 040** (`REQ-040-01`) | Modelo LLM por defecto `'gemini-3.5-flash-lite'` en `resolveGeminiModelName()` (`lib/agent-guardrails.js`). | **PURGADAS** todas las referencias a modelos Gemini heredados deprecados. |
| **Spec 029** (`EARS-029-08`) | Persistencia y consumo prioritario de `sistemaComercial` sobre la clave cruda `sistema` en `lib/leads-state.js` y `lib/agent-consultor.js` (prompt Gemini y fallback determinista). | Integrado de forma nativa en la capa de contexto consultivo. |

---

## 1. Visión y Nota Arquitectónica Vigente

### 1.1. Rol Dual del Ecosistema Conversacional (Setter/SDR vs. Asesor Consultivo)
El ecosistema conversacional de **Constructora Cuatropuntas SpA** atiende tanto a prospectos fríos (WhatsApp `+56 9 2738 4075` y Web/Agent Chat `/api/chat`) como a leads que ya generaron una estimación referencial en el cotizador web (`api/quote.js`) o descargaron una Guía Técnica DOM (`api/_leadMagnet.js`):
- **Lead sin cotización (`hasQuoted === false`, nuevo, expirado o `LEAD_GUIA_DOM`):** El router lo atiende en modo **SDR / Setter**, resolviendo con concisión técnica (Regla de 3 pasos) y derivándolo al cotizador (`https://www.cuatropuntas.com/#cotizador`) o a las Guías Técnicas DOM (`https://www.cuatropuntas.com/#guias-dom`), **sin** entregar el enlace directo de Cal.com.
- **Lead cotizado (`hasQuoted === true`, estado `COTIZADO` o `EN_CONVERSACION`):** El router activa el **Agente Asesor Consultivo** (`lib/agent-consultor.js`), que utiliza el contexto real del proyecto (incluyendo `sistemaComercial`, m², comuna y rango UF) para resolver dudas constructivas/normativas y proponer el Diagnóstico Técnico en Terreno vía `https://cal.com/cuatropuntas.com/visita-tecnica`.
- **Lead agendado (`estado === 'VISITA_AGENDADA'`):** Al recibirse `BOOKING_CREATED` desde Cal.com, se entrega el teléfono directo del Director Técnico (`+56 9 7909 2027`), se envía alerta interna y la IA entra en **silencio absoluto** (`canBotReply(phone) === false`).

### 1.2. Máquina de Estados Vigente (4 Estados Activos · TTL 14 Días)
```text
[Descarga Guía DOM] ──► [LEAD_GUIA_DOM] (hasQuoted: false, clave lead:email:<email>)
                               │
[Lead Frío WhatsApp] ──► [EN_CONVERSACION] (hasQuoted: false) ──► Modo SDR (#cotizador / #guias-dom)
                               │
[Cotizador Web]      ──► [COTIZADO] (hasQuoted: true) ──► [EN_CONVERSACION] (hasQuoted: true) ──► Modo Consultor (Cal.com)
                                                                 │
                                                                 ▼ (Webhook Cal.com BOOKING_CREATED)
                                                          [VISITA_AGENDADA] ──► Silencio IA (100% Humano · +56 9 7909 2027)
```
- **TTL de Expiración:** `14 días` (`TTL_14_DAYS_MS = 14 * 24 * 60 * 60 * 1000`, `TTL_14_DAYS_SEC = 1209600`). Todo lead expirado es purgado automáticamente y vuelve a ser atendido como lead nuevo.
- **Comando Backdoor / QA:** El texto exacto `reset` o `#reset` (`intent === 'RESET_QA'`) elimina el estado del lead (`deleteLeadState(from)`) y confirma el reinicio por WhatsApp.

### 1.3. Nota Arquitectónica de Endpoints e Hidratación Dual (Coexistencia + Spec 038)
- **Consolidación de Webhooks y Cuota Vercel Hobby (`10/12`):** `api/webhooks/whatsapp.js` es el único endpoint serverless de WhatsApp (consume el prompt SDR y `generateAIWhatsAppResponse()` compartidos en `lib/whatsapp-ai.js` junto con `lib/meta-client.js`, saludo SDR inicial en primer turno frío, comando `reset`/`#reset` y enrutamiento por `lib/intent-router.js`) y `api/webhooks/calcom.js` es el único webhook de Cal.com. Los antiguos endpoints duplicados `api/whatsapp.js` y `api/cal-webhook.js` fueron retirados conservando retrocompatibilidad cero-caída mediante `rewrites` en `vercel.json` (`/api/whatsapp` → `/api/webhooks/whatsapp` y `/api/cal-webhook` → `/api/webhooks/calcom`).
- **Webhook de Cal.com (`api/webhooks/calcom.js`):** Valida firma HMAC SHA-256 (`x-cal-signature-256`) si `CAL_WEBHOOK_SECRET` está definido.
- **Hidratación Dual Teléfono/Email (`Spec 038`):** Para garantizar coherencia entre registros `lead:<telefono_e164>` (cotizaciones/WhatsApp) y `lead:email:<email_normalizado>` (Guías DOM o cotizaciones sin teléfono), `api/webhooks/calcom.js` hidrata ambos identificadores (`hydrateLeadState(targetPhone, { bypassCache: true })` y `hydrateLeadState(clientEmail, { bypassCache: true })`), sincroniza `VISITA_AGENDADA` en ambos registros mediante `flushLeadState`, `syncEmailLeadByEmail` y `persistEmailLead`, y detiene simultáneamente la IA en WhatsApp y el nurturing por correo.
- **Restricción Serverless Hobby:** Todos los módulos compartidos viven en `lib/`; no se crean funciones nuevas sobre el tope de 12/12 en `api/`.

---

## 2. Requerimientos Funcionales en Notación EARS

### 2.1. Embudo SDR, Rutas Canónicas y Formato por Canal (ex-015)

- **[EARS-015-01] Estructura de Respuesta en 3 Pasos (Regla SDR Obligatoria):** En toda respuesta comercial o técnica sobre proyectos de construcción para leads no cotizados, el sistema **DEBE** estructurar la interacción en 3 pasos:
  1. **Respuesta Concreta:** Resolver la duda en máximo 2 a 3 líneas apoyándose en la matriz oficial de precios (`AGENTS.md`).
  2. **Puente de Calificación (*Bridge*):** Justificar la necesidad de dimensionar superficie, comuna y sistema constructivo en valores reales antes de especular.
  3. **CTA Canónico:** Proveer el enlace directo al cotizador oficial (`https://www.cuatropuntas.com/#cotizador`) para emitir la estimación referencial con Ficha Técnica en PDF.
- **[EARS-015-02] Mapa Oficial de 8 URLs Canónicas en Prompts de Sistema:** El sistema **DEBE** incorporar en los prompts de contexto (`lib/whatsapp-ai.js`, `api/chat.js`, `lib/agent-consultor.js`) las 8 rutas canónicas oficiales:
  1. Cotizador oficial: `https://www.cuatropuntas.com/#cotizador`
  2. Casas Nuevas (desde 19 UF/m²): `https://www.cuatropuntas.com/servicios/casas-nuevas` (o ruta equivalente servida sin redirecciones)
  3. Segundos Pisos (desde 22 UF/m²): `https://www.cuatropuntas.com/servicios/segundos-pisos`
  4. Remodelaciones (11–13 UF/m² >25 m²; baños 65–95 UF, cocinas 90–160 UF): `https://www.cuatropuntas.com/servicios/remodelaciones`
  5. Quinchos (12 y 15 UF/m² base; estructura, parrilla elevable, campana): `https://www.cuatropuntas.com/servicios/quinchos`
  6. Precios y Estándar Térmico: `https://www.cuatropuntas.com/precios`
  7. Agendamiento Directo (reservado a leads calificados/cotizados): `https://cal.com/cuatropuntas.com/visita-tecnica`
  8. Portal de Guías Técnicas DOM (PDFs descargables): `https://www.cuatropuntas.com/#guias-dom`
- **[EARS-015-03] Blindaje de Políticas Comerciales (Specs 011, 013, 014 y 035):** El sistema **DEBE** preservar en todo momento:
  * Cero promesas de habitabilidad ininterrumpida en segundos pisos ni aprobaciones DOM garantizadas.
  * Respaldo legal bajo el Art. 18 de la LGUC (10/5/3 años) y contrato cerrado a suma alzada con itemizado.
  * Discriminación de recintos húmedos (baños 65–95 UF +IVA, cocinas 90–160 UF +IVA) sin tarificar por m² lineal.
  * Exclusión taxativa de empalmes sanitarios, canalización eléctrica, muebles cerrados y cubiertas de piedra natural en la tarifa base de quinchos.
  * Alcance DOM hasta Recepción Final Definitiva exclusivamente sobre obras ejecutadas por Cuatropuntas y cláusula de exclusión por obras anexas o preexistencias sin regularizar (`Spec 035`).
- **[EARS-015-04] Protocolo de Salida Elegante (*Graceful Pivot*):** **Cuando** el usuario mencione un correo electrónico promocional, consulte por campañas pasadas o plantee dudas fuera de catálogo, el sistema **DEBE** abstenerse de responder "no sé" o inventar condiciones, respondiendo con el tenor mandatario exacto:
  > *"Para revisar en detalle lo que conversaste o recibiste por correo y aplicar las condiciones exactas a tu proyecto, te invito a generar tu presupuesto preliminar en nuestro cotizador: https://www.cuatropuntas.com/#cotizador. Con esos datos, nuestro equipo técnico y de ventas toma tu requerimiento de inmediato para coordinar la visita a terreno."*
- **[EARS-015-05] Adaptación de Canal para Enlaces y Formato:**
  * **WhatsApp (`lib/whatsapp-ai.js`, `api/webhooks/whatsapp.js`, `lib/agent-consultor.js`):** Emitir URLs en texto plano completo y usar negritas estrictas con un solo asterisco (`*texto*`), sin dobles asteriscos ni etiquetas HTML.
  * **Web Chat (`api/chat.js`):** Emitir enlaces clicables (`<a>`) apuntando a `https://www.cuatropuntas.com/#cotizador` o rutas canónicas equivalentes.
- **[EARS-015-06] Ancla Verificable en Cotizador Web:** `public/index.html` **DEBE** contar con el ancla identificadora `id="cotizador"` sobre la sección del cotizador para garantizar el scroll directo desde `https://www.cuatropuntas.com/#cotizador`.

### 2.2. Máquina de Estados, Webhooks y Agente Asesor Consultivo (ex-023 + `EARS-029-08`)

- **[EARS-023-01] Gestión de Ciclo de Vida de Leads (`lib/leads-state.js`):** El sistema **DEBE** gestionar los estados dentro del conjunto finito de 4 estados activos `['COTIZADO', 'EN_CONVERSACION', 'VISITA_AGENDADA', 'LEAD_GUIA_DOM']`, normalizar teléfonos chilenos a E.164 (`569XXXXXXXX`), aplicar expiración TTL de 14 días y exponer `setLeadState`, `getLeadState`, `updateLeadState`, `deleteLeadState`, `findLeadByPhoneOrEmail`, `setEmailLeadState`, `persistEmailLead`, `syncEmailLeadByEmail`, `canBotReply`, `appendConversationTurn`, `hydrateLeadState` y `flushLeadState`.
- **[EARS-023-02] Siembra Automática en Cotización Web (`api/quote.js`):** **Cuando** `api/quote.js` complete con éxito el cálculo y el despacho del correo transaccional, **DEBE** sembrar el estado en `COTIZADO` con `hasQuoted: true`, `phone` (normalizado), `name`, `email`, `tipo`, `areaNum`, `comunaHuman`, `sistema`, `sistemaComercial`, `proyectoResumen`, `minUF`, `maxUF`, `permisos`, `permisosKey`, `quotedAt` y `createdAt`.
- **[EARS-023-03] Regla Vigente de Permiso de Respuesta y Silencio Post-Agendamiento (`canBotReply` — Evolución post-commit `a4e7056`):** **Cuando** el sistema consulte `canBotReply(phone)`:
  * **DEBE** retornar **`true`** si el lead no existe en el registro o expiró (>14 días), habilitando atención inmediata como SDR/Setter.
  * **DEBE** retornar **`true`** si el estado es `COTIZADO`, `EN_CONVERSACION` o `LEAD_GUIA_DOM`.
  * **DEBE** retornar **`false` única y exclusivamente** si el estado vigente es `VISITA_AGENDADA`.
- **[EARS-023-04] Adaptador de Almacenamiento Desacoplado:** El sistema **DEBE** usar almacenamiento en memoria (`Map`) por defecto para entornos locales/pruebas y sincronizar vía REST (`fetch`) con Vercel KV / Upstash Redis cuando existan `KV_REST_API_URL`/`KV_REST_API_TOKEN` o `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`.
- **[EARS-023-05] Handshake de Verificación Meta (GET):** En `api/webhooks/whatsapp.js`, **cuando** Meta envíe `GET` con `hub.mode === 'subscribe'` y `hub.verify_token` coincidente con `WHATSAPP_VERIFY_TOKEN` (o default institucional), **DEBE** responder HTTP 200 con `hub.challenge`; si no coincide, HTTP 403.
- **[EARS-023-06] Recepción, Comando QA y Bifurcación en Webhook WhatsApp (POST):** **Cuando** Meta notifique un mensaje entrante, `api/webhooks/whatsapp.js` **DEBE**:
  1. Hidratar el lead desde KV (`await hydrateLeadState(from)`).
  2. Si `classifyIntent(userText) === 'RESET_QA'` (`reset` / `#reset`), ejecutar `deleteLeadState(from)` y confirmar el reinicio.
  3. Invocar `canBotReply(from)`: si retorna `false` (`VISITA_AGENDADA`), responder HTTP 200 `EVENT_RECEIVED` sin emitir respuesta automática (silencio IA total).
  4. Si retorna `true`, registrar/mantener el lead en `EN_CONVERSACION` preservando `hasQuoted`, enrutar vía saludo SDR (primer turno frío con `SALUDO_INICIAL`) o `routeAndGenerateReply()`, anexar el turno al historial (`appendConversationTurn`), hacer `await flushLeadState(from)` y despachar la respuesta por `lib/meta-client.js`.
- **[EARS-023-07] Procesamiento de Agendamiento en Cal.com (`api/webhooks/calcom.js`):** **Cuando** Cal.com despache `BOOKING_CREATED` o `booking.created`:
  * **DEBE** validar la firma HMAC `x-cal-signature-256` si `CAL_WEBHOOK_SECRET` está configurado (HTTP 401 si falla).
  * **DEBE** hidratar ambos identificadores (`targetPhone` y `clientEmail` con `bypassCache: true`), transicionar el estado a `VISITA_AGENDADA` y persistir tanto en `lead:<phone>` (`flushLeadState`) como en `lead:email:<email>` (`syncEmailLeadByEmail` / `persistEmailLead`).
  * **DEBE** despachar confirmación por WhatsApp al cliente con fecha/hora y el contacto directo del Director Técnico **`+56 9 7909 2027`** para coordinar accesos y llegada.
  * **DEBE** enviar alerta interna al **`+56 9 7909 2027`** con el resumen del agendamiento y antecedentes del proyecto.
  * **DEBE** responder HTTP 200 `{ success: true, message: 'Visita agendada, contacto entregado y bot silenciado' }`.
- **[EARS-023-08] Personalidad y Criterio Técnico Consultivo (`lib/agent-consultor.js`):** **Cuando** un lead cotizado (`hasQuoted === true`) interactúe por WhatsApp, el Agente Asesor **DEBE** adoptar el rol de Ingeniero Civil / Arquitecto Asesor, usar tono técnico y sereno (OGUC Zona 3 RM, permisos DOM, Art. 18 LGUC, suma alzada), contextualizar la respuesta con el proyecto sembrado, proponer el Diagnóstico Técnico en Terreno (`https://cal.com/cuatropuntas.com/visita-tecnica`) cuando se requiera verificación in situ y respetar formato WhatsApp (`*` simple).
- **[EARS-029-08] Consumo Prioritario de `sistemaComercial`:** Al sembrar estado desde `api/quote.js` se **DEBE** persistir `sistemaComercial`, y `lib/agent-consultor.js` (tanto en su prompt para Gemini como en su fallback determinista) **DEBE** priorizar `sistemaComercial` sobre la clave técnica cruda `sistema` (ej. hablar de *"Madera"* o *"Acero Galvanizado"* según lo elegido, en lugar de claves técnicas crudas ante un lead de quincho).
- **[EARS-023-09] Cliente Meta Resiliente y Modo Mock (`lib/meta-client.js`):** Si `WHATSAPP_TOKEN` no está configurado, el cliente **DEBE** operar en modo Mock registrando mensajes en memoria (`getSentMessages()`) y retornando `{ success: true, mocked: true }`. Con credenciales presentes, **DEBE** invocar `https://graph.facebook.com/v20.0/{phoneId}/messages`.

### 2.3. Blindaje Arquitectónico en 8 Capas y Migración Gemini 3.5 (`037` + `REQ-040-01`)

- **[EARS-037-01] Capa 1 — Prompt Sincronizado y Libre de Fugas:** Los prompts de sistema en `lib/whatsapp-ai.js`, `api/chat.js` y `lib/agent-consultor.js` **DEBEN** mantener sincronizada la matriz oficial SSOT (+IVA), el alcance DOM hasta Recepción Final Definitiva (`+8%` Idea / `-3%` Planos / `-6%` solo ejecución) con su cláusula de exclusión (`Spec 035`), la prohibición explícita de revelar anillos logísticos o porcentajes territoriales (`Spec 031 (incl. ex-036)`), la Regla SDR de 3 pasos, el tenor exacto de Graceful Pivot y el enlace a las Guías Técnicas DOM (`https://www.cuatropuntas.com/#guias-dom`).
- **[EARS-037-02] Capa 2 — Mini-RAG Local Determinista:** **Cuando** un usuario formule una consulta en `whatsapp` o `web`, `lib/knowledge-retriever.js` **DEBE** recuperar dinámicamente en memoria (0 ms de red) hasta 2 artículos relevantes desde `public/blog/posts.json`, el catálogo de guías DOM desde `api/_leadMagnet.js` (`#guias-dom`) y notas de alcance oficiales desde `api/quote.js`.
- **[EARS-037-03] Capa 3 — Herramientas Internas y Endpoint MCP:** **Cuando** un usuario entregue superficie (m²) y tipología en el chat o WhatsApp, el sistema **DEBE** invocar determinísticamente `calculateQuote()` de `api/quote.js` vía `executeParametricQuoteTool()` exponiendo únicamente el rango referencial (`minUF`–`maxUF`), tipología, sistema, alcance DOM y nota territorial neutra, **sin** exponer `factorComuna`, multiplicadores ni nombres de anillos. Adicionalmente, `api/mcp.js` **DEBE** exponer e implementar la herramienta `consultar_subsidio_minvu` tanto en `GET` como en `POST` (`tools/list` y `tools/call`).
- **[EARS-037-04] Capa 4 — Persistencia KV Bilateral:** `lib/leads-state.js` **DEBE** preservar síncronas sus funciones base (`setLeadState`, `getLeadState`, `updateLeadState`, `deleteLeadState`, `findLeadByPhoneOrEmail`, `canBotReply`) e incorporar hidratación remota asíncrona (`hydrateLeadState`, `fetchRemoteKv`), escritura con `await` (`flushLeadState`) con TTL de 14 días, flag booleano explícito `hasQuoted` e historial acotado `conversationHistory` (máx. 6 turnos). Los endpoints serverless (`api/quote.js`, `api/webhooks/whatsapp.js`, `api/webhooks/calcom.js`) **DEBEN** hidratar y/o hacer flush con `await` cuando existan credenciales KV.
- **[EARS-037-05] Capa 5 — Guardrails de Entrada y Salida (`lib/agent-guardrails.js`):**
  * **Entrada:** Validar tipo y longitud (máx. 800 caracteres), aplicar rate-limiting por cliente/IP y bloquear intentos de prompt injection o extracción de reglas internas retornando el tenor mandatario de Graceful Pivot sin consumir tokens LLM.
  * **Salida (`enforceOutputGuardrails()`):** Sanitizar cualquier fuga de anillos o porcentajes territoriales, promesas prohibidas (`aprobación garantizada`, `sin interrumpir la habitabilidad`), el número purgado `63482439`, el teléfono del Director Técnico (`79092027`) cuando no esté autorizado por visita agendada, y normalizar formato `*` simple en canal WhatsApp.
- **[EARS-037-06] Capa 6 — Caché LRU y Memoización de Modelo:** `lib/whatsapp-ai.js` y `api/chat.js` **NO DEBEN** ejecutar peticiones `fetch` a `/v1beta/models` en cada turno; `resolveGeminiModelName()` **DEBE** memoizar el modelo seleccionado a nivel de módulo con TTL de 1 hora. `lib/agent-guardrails.js` **DEBE** proveer una caché LRU en memoria (máx. 100 entradas, TTL 30 minutos) para respuestas canónicas frecuentes por canal e intención.
- **[REQ-040-01] Modelo Gemini por Defecto Vigente:** El resolver centralizado `resolveGeminiModelName()` en `lib/agent-guardrails.js` **DEBE** usar `'gemini-3.5-flash-lite'` como modelo por defecto cuando `process.env.GEMINI_MODEL` no esté definido (cero referencias a modelos Gemini heredados deprecados).
- **[EARS-037-07] Capa 7 — Router Unificado y Multi-Turno sin Falsos Positivos (`lib/intent-router.js`):** El router **DEBE** enrutar determinísticamente según el estado real del lead (`VISITA_AGENDADA` → silencio IA; `hasQuoted === true` → Consultor con Cal.com; `hasQuoted === false` → Setter/SDR hacia `#cotizador` o `#guias-dom`, prohibiendo saltar a Cal.com en leads fríos aunque su estado sea `EN_CONVERSACION`). `classifyIntent()` **DEBE** clasificar correctamente:
  * *"no tengo subsidio, quiero construir particular"* → `ROUTE_2`
  * *"quiero saber cómo trabajan"* → `ROUTE_2`
  * Consultas de requisitos/checklist DOM → `GUIA_DOM_LEAD_MAGNET`
  * Regiones fuera de RM o ausencia de terreno → `FUERA_DE_RM_O_SIN_TERRENO`
  * Postulaciones sin adjudicación de subsidio → `ROUTE_3`
  * Menciones a correos/campañas pasadas → `GRACEFUL_PIVOT`
  * Comandos `reset` / `#reset` → `RESET_QA`
- **[EARS-037-08] Capa 8 — Observabilidad Estructurada y Evals Automatizadas (`lib/agent-observability.js`):** Emitir registros JSON estructurados por turno (`channel`, `intent`, `leadState`, `hasQuoted`, `latencyMs`, `cacheHit`, `ragArticlesUsed`, `parametricQuoteUsed`, `guardrailTriggered`, `fallbackUsed`) y mantener un buffer consultable para pruebas.
- **[EARS-037-09] Asesor Consultivo Informativo y Enrutamiento a Página/Formulario Específico (`2027-01-01`):**
  * **Rol Informativo + Vendedor:** Tanto el saludo inicial en `api/webhooks/whatsapp.js` como las respuestas en `lib/whatsapp-ai.js`, `api/chat.js` y `lib/intent-router.js` **DEBEN** responder con utilidad real (3 a 6 líneas o bullets con datos SSOT: precios `+IVA`, inclusiones/exclusiones, plazos, formas de pago, construcción *in situ* vs prefabricadas, Casa Habitable, Comparativa Suma Alzada vs. Solo Mano de Obra y logística regional), sin reducir la respuesta a un enlace seco.
  * **Enrutamiento Exacto (`resolveDestinationAndKnowledge`):** `lib/knowledge-retriever.js` **DEBE** mapear cada consulta a su página/sección informativa (`infoUrl`) y formulario específico de categoría (`quoteUrl`), inyectándolos en `promptContext` y en el fallback determinista: Casa Habitable (`#casa-habitable` → `?terminaciones=Habitable#cotizador`), Pedidos Especiales Regiones (`#pedidos-regiones` → evaluación directa en chat, sin cotizador RM), Casa Nueva, Segundos Pisos, Quinchos, Remodelaciones, Espacios Deportivos, Comparativa Suma Alzada (`/comparativa-contrato`), Precios (`/precios`), Guías DOM (`/#guias-dom`), Subsidio MINVU (`/subsidio-minvu-sitio-propio#contacto`) y Políticas (`/politicas`).
  * **Diferenciación Regiones vs. Sin Terreno:** Dentro del intent `FUERA_DE_RM_O_SIN_TERRENO`, **DEBE** distinguirse `hasNoLand` (filtro cortés + `/precios`) de `isOutsideRM` (información de Pedidos Especiales fuera de la RM: visita pagada desde `$150.000` / `6 a 8 UF`, partidas logísticas sin `"camión arrendado"`, enlace `/servicios/casas-nuevas#pedidos-regiones` y calificación directa en el chat).
  * **Cierre sin Cal.com en Leads Fríos:** Para `!hasQuoted`, `cal.com` sigue estrictamente reservado a `lib/agent-consultor.js` (`hasQuoted === true`).

---

## 3. Criterios de Aceptación Verificables

1. `tests/conversational-sdr.spec.js` verifica la regla SDR de 3 pasos, el mapa canónico de URLs (incluyendo `#cotizador` y `#guias-dom`), el tenor exacto de Graceful Pivot y el blindaje comercial en `lib/whatsapp-ai.js` y `api/chat.js`.
2. `tests/conversational-advisor.spec.js` verifica los 4 estados de la FSM, `canBotReply` (`true` en nuevos/expirados/activos, `false` solo en `VISITA_AGENDADA`), comando `reset`/`#reset`, TTL 14 días, webhook Cal.com con entrega de `+56 9 7909 2027` e hidratación dual teléfono/email, y priorización de `sistemaComercial` en `lib/agent-consultor.js`.
3. `tests/spec-037-conversational-concierge-evals.spec.js` valida las 8 capas de extremo a extremo, la resolución por defecto de `'gemini-3.5-flash-lite'`, la herramienta `consultar_subsidio_minvu` en `api/mcp.js`, los guardrails anti-injection/anti-fugas y la ausencia total de modelos Gemini heredados deprecados y del número purgado `63482439`.
4. La cuota de funciones en `api/` se mantiene estrictamente en `<= 12` (Vercel Hobby).

---

## Enmienda 2026-12-08 (URLs Limpias SDR y Endurecimiento REST en Upstash KV)

- Se retiraron las extensiones `.html` en el mapa de 8 rutas canónicas de `api/chat.js`, `lib/whatsapp-ai.js` y sus aserciones en `tests/conversational-sdr.spec.js` (alineación estricta con `[EARS-015-02]` y `Spec 026`).
- Se migraron `syncRemoteKv`, `fetchRemoteKv` y `deleteRemoteKv` en `lib/leads-state.js` al transporte JSON `POST /` (`kvCommand` con arreglos `SET`/`GET`/`DEL`), evitando interpolar identificadores (`lead:${key}`) dentro de rutas URL de Upstash REST.

## Enmienda 2027-01-01 (Asesor Consultivo Informativo y Enrutamiento Exacto)

- Se evoluciona el asistente WhatsApp y `/api/chat.js` desde un SDR breve que derivaba casi exclusivamente al hub `#cotizador` hacia un vendedor consultivo informativo que responde dudas concretas (3–6 líneas/bullets SSOT), enlaza la sección web exacta donde está la información (`infoUrl`) y cierra hacia el formulario específico de la categoría (`quoteUrl`), incluyendo soporte para **Casa Habitable** y **Pedidos Especiales en Regiones** (`/servicios/casas-nuevas#pedidos-regiones`).

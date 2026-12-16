# Tasks: Spec 042 — Recintos Deportivos y Captación de Leads

- **Estado:** `IMPLEMENTED` (Fases 1–6 completadas y verificadas en producción el `2026-12-16`; Fase 7 corresponde a operación continua de tráfico/contenido)
- **Spec:** [`spec.md`](./spec.md) · **Plan:** [`plan.md`](./plan.md)

---

## Fase 0: Pre-Flight Comercial y Validación del Mandante (Sin Código)
- [x] **T042-00.1** Validar con el mandante las decisiones `DEC-01` a `DEC-05` de `spec.md` §3 (tarifas `UF/m² + IVA` calibradas por modalidad para colegios/condominios/privados sin alta gama, 5 tipologías + Renovación, ruta `/servicios/espacios-deportivos`, prerequisitos Arquitecto/SEC + subcontratistas de carpetas/iluminación y presupuesto Conservador).
- [x] **T042-00.2** Confirmar prioridades residenciales estacionales para Google Ads y clúster SEO (**Quinchos** agosto–febrero; **Ampliaciones y Segundos Pisos** marzo–julio).

## Fase 1: Auditoría EGM Goldfish (Pre-Código)
- [x] **T042-01.1** Invocar subagentes Goldfish limpios (`egm-design`, `egm-codebase-details`, `egm-implementation-readiness`) sobre `spec.md` y `plan.md`.
- [x] **T042-01.2** Incorporar hallazgos aprobados (`C1–C8`, `M1–M5`, `N1–N4`) en `spec.md`, `plan.md`, `tasks.md`, `specs/README.md` y referencias `.agents/`, y cambiar `Estado` a `APPROVED`.

## Fase 2: Activos Visuales Referenciales (Nano Banana)
- [x] **T042-02.1** Generar las 5 imágenes base 16:9 siguiendo `.agents/skills/nanobanana-deportivo-visuals/SKILL.md` y `prompts-recintos-deportivos.md` (`deportivo_multicancha` reutilizada en Hero, `deportivo_futbol7`, `deportivo_tenis`, `deportivo_camarines`, `deportivo_gimnasio`).
- [x] **T042-02.2** Auditar visualmente las 5 imágenes (geometría, ausencia de textos/logos falsos, gimnasio vacío sin máquinas) y optimizar a `public/deportivo_multicancha.webp`, `public/deportivo_futbol7.webp`, `public/deportivo_tenis.webp`, `public/deportivo_camarines.webp`, `public/deportivo_gimnasio.webp` más `public/deportivo_og.jpg` (`1200×630` o `16:9` para `og:image`/`twitter:image`).

## Fase 3: Backend, Motor de Precios y Entregables 1:1
- [x] **T042-03.1** Extraer `getFactorComuna`, `getComunaLabel`, `getPermisosData` y `sanitizeNotesForPdf` a `lib/quote-shared.js` (re-exportándolos desde `api/quote.js`) y crear `lib/sports-quote-engine.js` con sub-tramos por `estandarDeportivo`, fórmula determinista (`+12% a +20%` interno en `terrenoComplejo`), `getSportsPermisosData` (`1.00` en `RenovacionExistente`), límites `[minArea, maxArea]`, whitelist `HTTP 400` de adicionales/modalidad/área y los 4 builders independientes (`generateSportsPdfBuffer` de 1 página Letter, `buildSportsEmailData`, `buildSportsAdminEmailData`, `buildSportsAdminWhatsAppMessage`) sin la palabra `"remodelación"`.
- [x] **T042-03.2** Integrar en `api/quote.js` el despacho temprano `isSportsQuotePayload` tras `isBotSubmission` (`0` nuevas Serverless Functions; cuota `11/12`), rate limit por IP en todo `POST /api/quote`, sanitización anti-*formula injection* (`=+-@`) en UTMs/gclid/fbclid, persistencia Fail-Safe previa a PDF/SMTP (`setLeadState` + `await flushLeadState` preservando campos deportivos/atribución en `lib/leads-state.js` con `AbortController(1500 ms)` en `kvCommand` + `persistLeadToGoogleSheets` con columnas deportivas/UTMs como respaldo durable sin TTL 14 días), timeouts Nodemailer (`3000/3000/4500 ms`) y guard `if (quoteRec.vertical === 'deportivo') return null;` en `api/_emailNurturing.js`.
- [x] **T042-03.3** Validar sintaxis (`node -c`), cuota `11/12` (`tests/spec-041-visit-reminders.spec.js:517`) y confirmar cero impacto en las 12 combinaciones residenciales de `tests/coherencia-total-1a1.spec.js`.

## Fase 4: Landing `/servicios/espacios-deportivos`, UI del Cotizador y Atribución
- [x] **T042-04.1** Crear `public/servicios/espacios-deportivos.html` con ambos anclas (`#cotizador` y `#contacto`), copy en pirámide invertida, tabla HTML `<table>` de precios UF/m² + IVA, los 5 renders `.webp` 16:9 etiquetados (`deportivo_multicancha.webp` en Hero) + `deportivo_og.jpg`, 4 colores SSOT, metadatos Local GEO RM y bloque JSON-LD `@graph` completo (`Service` con `offers: AggregateOffer` `1.2–35 CLF` + `hasOfferCatalog`, sin referencia `isPartOf` huérfana, `BreadcrumbList` nivel 2 hacia `/#servicios`, exclusión de losas fracturadas/drenaje en FAQ #4 y cero correos).
- [x] **T042-04.2** Crear módulo dedicado `public/sports-quote-wizard.js` (con `Cache-Control: no-cache` en `vercel.json`), separando `"Nombre y Apellido"` de `"Institución / Condominio / Empresa"`, micro-copy ARCO no bloqueante (`Spec 009`), actualización de `public/privacidad.html`, guard `Array.isArray(window.dataLayer)` y ajuste quirúrgico en `public/quote-wizard.js` solo para capturar/enviar `utm_*`/`gclid`/`fbclid`.
- [x] **T042-04.3** Enlazar `/servicios/espacios-deportivos` en navegación de servicios y footers de la lista cerrada de HTML estáticos (`public/index.html`, `public/precios.html`, `public/subsidio-minvu-sitio-propio.html`, `public/politicas.html`, `public/privacidad.html`, `public/servicios/casas-nuevas.html`, `public/servicios/segundos-pisos.html`, `public/servicios/quinchos.html`, `public/servicios/remodelaciones.html`, `public/blog/index.html` y `scripts/publish-blog.js`) —conservando exactamente 4 tarjetas en `#servicios` de `index.html` y sin alterar `AggregateOffer 11–27` ni introducir porcentajes territoriales internos prohibidos en `precios.html`— y compilar Tailwind (`npm run build:css` si aplica).

## Fase 5: Sincronización Atómica SEO / GEO / Agentes
- [x] **T042-05.1** Actualizar `public/sitemap.xml` (URL limpia sin `.html`), `public/llms.txt` (`≤ 350` chars nuevos; **≤ 4500 chars** total), `public/llms-full.txt` y `.gitattributes` (`eol=lf` para `public/llms.txt`).
- [x] **T042-05.2** Actualizar `api/markdown.js` (rama `/servicios/espacios-deportivos`), `api/mcp.js` (nueva tool `cotizar_recinto_deportivo` al final de `tools` sin alterar `tools[0]`), `public/.well-known/mcp/server-card.json`, `api/chat.js`, `lib/whatsapp-ai.js`, `lib/intent-router.js`, `lib/knowledge-retriever.js`, `lib/agent-consultor.js` y `tests/spec-037-conversational-concierge-evals.spec.js:101`.
- [x] **T042-05.3** Crear skill independiente `public/.well-known/agent-skills/cotizar-recinto-deportivo/SKILL.md` y registrarla con digest `sha256` sobre bytes **LF** en `public/.well-known/agent-skills/index.json`.
- [x] **T042-05.4** Extender `scripts/seo-geo-guardian.js` con soporte `hasOfferCatalog` + `AggregateOffer`, chequeo crítico `length <= 4500` y clean URLs en `/llms.txt` (sin activar todavía la consulta HTTP remota de `/servicios/espacios-deportivos` en `SSOT_SCHEMA_PRICE_RULES` hasta post-deploy para evitar deadlock en `T030.1`).
- [x] **T042-05.5** Actualizar `AGENTS.md` §3 y §6.2 y sumar `public/servicios/espacios-deportivos.html` a `tests/seo-geo-optimization.spec.js` y `tests/spec-034-canalizacion-buscadores-ia.spec.js`.

## Fase 6: Verificación Real y Despliegue
- [x] **T042-06.1** Crear `tests/spec-042-recintos-deportivos.spec.js` (fórmula/sub-tramos, `HTTP 400`, persistencia previa a SMTP/PDF, `pdfPageCount === 1`, fidelidad 1:1 sin texto residencial cruzado, validación local de `validatePageSchemas` sobre `public/servicios/espacios-deportivos.html`, `llms.txt`, UTMs y cuota `11/12`).
- [x] **T042-06.2** Ejecutar `npx playwright test` (suite completa en verde pre-deploy, sin deadlock en `T030.1`).
- [x] **T042-06.3** Desplegar a producción en Vercel (`11/12` funciones).
- [x] **T042-06.4** Activar `/servicios/espacios-deportivos` en `SSOT_SCHEMA_PRICE_RULES` y `GEO_BUYER_QUERIES` de `scripts/seo-geo-guardian.js`, verificar `node scripts/seo-geo-guardian.js --dry-run` (`0` críticos) + `npx playwright test tests/spec-030-guardian-seo-geo.spec.js`, y notificar con `node scripts/indexnow-notify.js --url=https://www.cuatropuntas.com/servicios/espacios-deportivos`.

## Fase 7: Activación de Tráfico (Ads + LinkedIn Directo + Clúster Blog SEO/GEO)
- [ ] **T042-07.1** Configurar campañas de Google Ads + Meta Ads según [`ads-and-leadgen-playbook.md`](./ads-and-leadgen-playbook.md) con conversiones verificadas (prerequisito `DEC-04` antes de pauta deportiva de obra nueva: aliado Arquitecto/SEC + tarifas m² acordadas con subcontratistas de carpetas acrílicas/pasto sintético e iluminación LED).
- [ ] **T042-07.2** Iniciar cadencia semanal de prospección directa B2B en LinkedIn a administradores de condominios y colegios RM.
- [ ] **T042-07.3** Publicar vía `blog-publisher` la primera tanda de artículos SEO/GEO del clúster deportivo y residencial definidos en `.agents/skills/seo-geo-leadgen-auditor/references/geo-checklist-2026.md`.

# Tasks 039 (Post-EGM): Cotizador Quote-First, Drive Apps Script y Claridad In Situ

**Estado:** COMPLETED  

## Fase 1: Spec y Auditoría EGM
- [x] Redactar `spec.md`, `plan.md`, `tasks.md` iniciales
- [x] Ejecutar auditoría EGM paralela (`egm-design`, `egm-implementation-readiness`, `egm-zoom-out`)
- [x] Integrar todos los bloqueos P0/P1 (flujo *Quote-First* 1 llamada, budget <8,5s, 10 MB/archivo x 50 MB total, rate-limit Redis, LockService + CacheService scoped ticket, `escapeHtml` compartido, compatibilidad T01.7 & `FAQPage` en `@graph`, DS1/DS49 adjudicado + terreno propio, build Tailwind)

## Fase 2: Apps Script y Backend Compartido (12/12 Funciones Vercel)
- [x] Crear `scripts/apps-script-drive-cotizaciones.gs` (`doGet`, `doPost` con `try/catch` global, `setupProperties`, `init_folder_and_pdf`, `upload_file` con `LockService`, `EXT_TO_MIME`, tope 10 MB/archivo y 50 MB lote)
- [x] Crear `lib/drive-storage.js` (`escapeHtml`, `buildQuoteFolderName`, `validateAttachmentMetadata`, `initDriveFolderAndPdf` fail-safe con timeout 4s + retry presupuestado) y documentar `.env.example`
- [x] Reusar `escapeHtml` de `lib/drive-storage.js` en `api/_emailNurturing.js` y `api/quote.js`
- [x] Actualizar `lib/leads-state.js` (`checkAndIncrementRateLimit`, preservación de `solicitaVisita`, `notas`, `driveFolderId`, `driveFolderUrl`, `declaredAttachments`)
- [x] Actualizar `api/quote.js`: flujo concurrente *Quote-First*, `generateAdminEmailData` exportable y escapado, PDF intacto 1 pág, alerta WhatsApp segura con timeout `2000 ms`, `driveUpload` sin exponer `driveFolderUrl` al cliente

## Fase 3: Frontend Cotizador, FAQs y Tailwind CSS
- [x] Actualizar `public/navigation.js` con `toggleFaq(button)` único compartido (asegurando carga en `index.html`, `casas-nuevas.html`, `precios.html`)
- [x] Actualizar `public/quote-wizard.js`: `#qNotas`, `#qVisitaNo` / `#qVisitaSi`, `#visitAttachmentsContainer` (<=10 files, <=10 MB/u, <=50 MB total), envío *Quote-First*, subida directa `text/plain` secuencial, botones reintentar/continuar sin adjuntos, reset completo y `?name=&email=` solo cuando `solicitaVisita === true`
- [x] Actualizar `public/index.html`, `public/servicios/casas-nuevas.html` y `public/precios.html` (construcción *in situ* vs prefabricadas/piloto, alcance rural, plazos desglosados, pagos/financiamiento 2026 sin crédito directo + subsidio adjudicado/terreno propio, `@graph` `FAQPage` válido, bump `?v=` cache-busting)
- [x] Actualizar `tailwind.config.js` (`"./public/*.js"`) y blindar clases/CSS inline necesarias dado ausencia binaria local de `tailwindcss`

## Fase 4: Pruebas y Verificación
- [x] Crear `tests/spec-039-cotizador-drive-visita.spec.js` (unitarias Drive/nomenclatura/metadata/escaping/`mailToAdmin`, servidor HTTP local simulando Apps Script + `POST /api/quote`, Playwright E2E `No` vs `Sí` + error/reintento/continuar + regresión HTML/JSON-LD/SSOT)
- [x] Verificar sintaxis (`node -c`) en todos los `.js` modificados/creados
- [x] Ejecutar suite de Playwright (`quote-wizard`, `full-funnel`, `polymorphic-wizard`, `spec-029`, `spec-031`, `spec-035`, `spec-036`, `spec-038`, `spec-039`, etc.) verificando 0 regresiones antes de desplegar a producción
- [x] Publicación `scripts/apps-script-drive-cotizaciones.gs` en Apps Script (`creacion.activa@gmail.com`), carga de `DRIVE_APPS_SCRIPT_URL` / `DRIVE_APPS_SCRIPT_SECRET` / `DRIVE_PARENT_FOLDER_ID` en Vercel + `.env.local` y prueba E2E real sobre `Cotizaciones` (`1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn`)
- [x] Actualizar `spec.md` a `IMPLEMENTED` y desplegar a producción

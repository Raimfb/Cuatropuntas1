# Tasks 039 (v2): Google Drive API v3, Resumable Uploads y Cero Pérdida Silenciosa

**Estado:** IN_PROGRESS (v2)  
**Referencia:** [`spec.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Proyectos%20Vyxa%20Core/Cuatropuntas-Secure/specs/039_cotizador_adjuntos_drive_visita/spec.md) · [`plan.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Proyectos%20Vyxa%20Core/Cuatropuntas-Secure/specs/039_cotizador_adjuntos_drive_visita/plan.md)

## v1 (Histórico completado 2026-12-04)
- [x] Implementación inicial Quote-First vía Google Apps Script Web App (`scripts/apps-script-drive-cotizaciones.gs`), `lib/drive-storage.js`, `api/quote.js`, `public/quote-wizard.js`, FAQs *in situ* y `tests/spec-039-cotizador-drive-visita.spec.js`.

## v2 (Opción B definitiva — 2026-12-18)
- [x] Actualizar `spec.md`, `plan.md`, `tasks.md` y `specs/README.md` antes de intervenir código
- [x] Actualizar `lib/drive-storage.js` (Drive REST API v3 + OAuth2 refresh cache + carpeta idempotente `appProperties.quoteId` + PDF `multipart/related` + sesiones resumibles con `Origin` + HMAC `confirmToken` + fallback Apps Script con timeout `15 s` y sin retry ciego en `AbortError`)
- [x] Actualizar `lib/leads-state.js` (preservar `uploadedAttachments`, `driveUploadStatus`, `driveUploadConfirmedAt`)
- [x] Actualizar `api/quote.js` y `lib/sports-quote-engine.js` (branch `confirm_drive_uploads`, `timeoutMs: 15000`, `budgetDeadlineMs: +25000`, `origin` y `declaredAttachments`, respuesta segura sin `folderId`/`driveFolderUrl` en `drive_resumable`, etiqueta de adjuntos pendientes en correo admin)
- [x] Actualizar `public/quote-wizard.js` (subida binaria resumible + chunking `256 KiB` + resume `308` + aviso/fallback `mailto:` sin pérdida silenciosa cuando `driveUpload.enabled === false` + confirmación `confirm_drive_uploads` + compatibilidad legacy) y bump `?v=20261218_v5` en HTMLs
- [x] Crear `scripts/setup-drive-oauth.js` y documentar variables en `.env.example`
- [x] Ampliar `tests/spec-039-cotizador-drive-visita.spec.js` (Drive API v3 mock, CORS `Origin`, idempotencia `quoteId`, `AbortError` sin duplicado, confirmación HMAC + verificación de archivos, UI resumable + `driveUpload.enabled: false` sin pérdida silenciosa)
- [x] Verificar sintaxis (`node -c`), correr suite Playwright (`spec-039`, `quote-wizard`, `polymorphic-wizard`, `full-funnel`, `coherencia-total-1a1`, `spec-042` — 38/38 OK) y validar estado de despliegue
- [ ] Activar credenciales OAuth2 (`DRIVE_OAUTH_CLIENT_ID`, `DRIVE_OAUTH_CLIENT_SECRET`, `DRIVE_OAUTH_REFRESH_TOKEN`) en Vercel Production + `.env.local`, prueba E2E real sobre Drive y cerrar `spec.md` a `IMPLEMENTED`

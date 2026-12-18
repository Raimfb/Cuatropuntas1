# Plan Técnico 039 (v2): Google Drive API v3, Resumable Uploads y Cero Pérdida Silenciosa

**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Fecha:** 2026-12-18  
**Estado:** IN_PROGRESS (v2)  
**Referencia Spec:** [`spec.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Proyectos%20Vyxa%20Core/Cuatropuntas-Secure/specs/039_cotizador_adjuntos_drive_visita/spec.md)

---

## 1. Arquitectura v2 (11/12 Funciones Vercel · Fluid Compute 300 s)

Los requisitos normativos viven únicamente en `spec.md`. Este plan documenta el diseño de ejecución.

```text
Browser (#qVisitaSi + archivos)
  │
  │ 1) POST /api/quote  (JSON metadata, < 5 KB, Quote-First)
  ▼
api/quote.js + lib/drive-storage.js
  ├─ Si existen DRIVE_OAUTH_CLIENT_ID + DRIVE_OAUTH_CLIENT_SECRET + DRIVE_OAUTH_REFRESH_TOKEN:
  │    • Ruta Primaria: Google Drive REST API v3 (fetch nativo, 0 deps nuevas)
  │    • Token OAuth2 access_token cacheado en memoria (margen 60 s)
  │    • Carpeta idempotente (buscar appProperties.quoteId antes de files.create)
  │    • PDF 1 pág vía multipart/related (timeout 15 s)
  │    • Por cada archivo declarado: POST ?uploadType=resumable con Origin permitido
  │      + X-Upload-Content-Type desde EXT_TO_MIME + X-Upload-Content-Length
  │    • Firma HMAC-SHA256 confirmToken ({ quoteId, folderId, phone, nombre, expectedFiles, exp })
  │    • Respuesta al cliente: driveUpload = { enabled: true, mode: 'drive_resumable', uploads[], confirmToken }
  │      (sin driveFolderUrl, sin folderId, sin access_token)
  │
  └─ Else si existen DRIVE_APPS_SCRIPT_URL + DRIVE_APPS_SCRIPT_SECRET:
       • Fallback Legacy Apps Script endurecido:
         timeoutMs = 15000, budgetDeadlineMs = startTimeMs + 25000,
         NO retry tras AbortError (evita duplicación de carpetas)
  │
  │ 2) Subida directa Browser -> Google Drive (binario puro, sin Base64, sin pasar por Vercel)
  ▼
PUT sessionUri (chunks múltiplos de 256 KiB si > 4 MB; single PUT si <= 4 MB;
                retry con Content-Range: bytes */total -> 308 Range resume)
  │
  │ 3) Confirmación verificada (solo en modo drive_resumable)
  ▼
POST /api/quote { action: 'confirm_drive_uploads', confirmToken, uploadedFiles }
  └─ Verifica HMAC + expiración + rate-limit
  └─ Lista archivos reales en Drive API v3 (parents = folderId, trashed = false)
  └─ Actualiza leads-state (driveUploadStatus, uploadedAttachments, driveUploadConfirmedAt)
  └─ Envía correo breve a contacto@cuatropuntas.com confirmando recibidos vs faltantes
```

---

## 2. Módulos y Contratos

### 2.1. `lib/drive-storage.js`
- **`EXT_TO_MIME`** canónico (`.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`, `.dwg`, `.dxf`, `.doc`, `.docx`, `.zip`), rechazando SVG/HTML/EXE.
- **`resolveAllowedOrigin(rawOrigin)`**: permite `https://www.cuatropuntas.com`, `https://cuatropuntas.com`, `http://127.0.0.1[:port]`, `http://localhost[:port]` (fallback `https://www.cuatropuntas.com`).
- **`getDriveOAuthConfig()`** y **`getDriveAccessToken()`** (cache en módulo + `resetDriveTokenCache()` para tests).
- **`getDriveEngineMode()`**: `'drive_resumable'` | `'apps_script'` | `'disabled'`.
- **`initDriveFolderAndPdf({ ..., attachmentsMeta, origin, quoteId, timeoutMs = 15000, budgetDeadlineMs = Date.now() + 25000 })`**:
  - Si `'drive_resumable'`: crea/reusa carpeta por `appProperties.quoteId`, sube PDF `multipart/related`, crea sesiones resumibles secuenciales/en paralelo (máx. 10) con `Origin` + `X-Upload-Content-Type` + `X-Upload-Content-Length`, firma `confirmToken` y retorna `{ enabled: true, mode: 'drive_resumable', quoteId, folderId, folderUrl, folderName, fileId, uploads, confirmToken }`.
  - Si `'apps_script'`: mantiene el protocolo legacy v1 con `timeoutMs = 15000`, `budgetDeadlineMs = Date.now() + 25000` y **`transient: false` cuando `err.name === 'AbortError'`** (reintenta en HTTP `5xx` / error de red no-abort).
  - Si `'disabled'`: `{ enabled: false, status: 'disabled', folderId: null, folderUrl: null }`.
- **`verifyDriveConfirmToken(token)`** / **`listDriveFolderFiles(folderId)`** / **`signDriveConfirmToken(payload)`** (HMAC-SHA256 con `crypto.timingSafeEqual`, TTL `3600 s`).

### 2.2. `lib/leads-state.js`
- Preservar en `setLeadState`: `uploadedAttachments`, `driveUploadStatus`, `driveUploadConfirmedAt` (junto con los campos existentes de Spec 039).

### 2.3. `api/quote.js`
- Nuevo branch `POST /api/quote` con `req.body.action === 'confirm_drive_uploads'` (0 funciones serverless extra; se mantiene en `11/12`).
- Pasa `declaredAttachments`, `origin: req.headers?.origin`, `quoteId`, `timeoutMs: 15000`, `budgetDeadlineMs: startTimeMs + 25000` a `initDriveFolderAndPdf` (tanto residencial como deportivo).
- En `generateAdminEmailData` y `buildSportsAdminEmailData`: cuando `driveResult.enabled && attachments.length > 0`, rotular claramente la lista como *"archivos declarados (pendientes de confirmación tras la carga desde el navegador)"*.
- En respuesta JSON al navegador: nunca incluir `driveFolderUrl` ni `access_token`; en `drive_resumable` tampoco incluir `folderId`.

### 2.4. `public/quote-wizard.js`
- `uploadSingleFileResumable(uploadSpec, file)`:
  - Para archivos `<= 4 MB`: `PUT` directo a `sessionUri` con `Content-Type: uploadSpec.mimeType`.
  - Para archivos `> 4 MB`: chunks de `4 MB` (`16 * 262144`) con `Content-Range: bytes start-end/total`, aceptando `200`/`201` y `308 Resume Incomplete`.
  - Reintento interno ante `5xx`/error de red consultando `Content-Range: bytes */total` para reanudar desde el byte real guardado.
- **Cero pérdida silenciosa**: si `solicitaVisita && _selectedFiles.length > 0` y no hay sesión `driveUpload.enabled` válida, mostrar aviso claro en `#quoteStatus` + `#quoteUploadRetryBox` con enlace `mailto:contacto@cuatropuntas.com` (nombres de archivo incluidos) y botón para continuar a Cal.com, sin borrar `_selectedFiles` hasta que el usuario decida continuar.
- Al completar cargas en modo `drive_resumable`, enviar `POST /api/quote` (`action: 'confirm_drive_uploads'`) de forma *best-effort* antes de pasar a `#stepSuccess`.
- Actualizar `?v=20261218_v5` en las páginas HTML que cargan `quote-wizard.js`.

### 2.5. `scripts/setup-drive-oauth.js`
- Script local interactivo (1 sola vez) que guía y ejecuta el flujo OAuth 2.0 loopback (`http://127.0.0.1:<port>`) con `access_type=offline&prompt=consent` y scope `https://www.googleapis.com/auth/drive.file`, entregando `DRIVE_OAUTH_REFRESH_TOKEN` para cargar en Vercel y `.env.local` (sin imprimir secretos en logs persistentes ni comitearlos).

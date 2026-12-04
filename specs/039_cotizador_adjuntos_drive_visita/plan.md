# Plan Técnico 039 (Post-EGM): Flujo Quote-First, Carga Directa Apps Script y Claridad In Situ

**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Fecha:** 2026-11-29  
**Estado:** IMPLEMENTED  
**Referencia Spec:** [`spec.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/specs/039_cotizador_adjuntos_drive_visita/spec.md)

---

## 1. Arquitectura Convergente (`Quote-First` 1 Llamada + Presupuesto < 8,5s)

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ CASO A: #qVisitaNo seleccionado (Default retrocompatible con tests existentes)            │
│  Browser -> POST /api/quote { ...campos, notas, solicitaVisita: false }                  │
│          -> PDF 1 pág + Emails (sin link Drive) + Redis leads-state + WhatsApp alerta    │
│          -> Cero llamadas a Drive / Apps Script; #calendarBtnLink sin query params extra │
└──────────────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ CASO B: #qVisitaSi seleccionado                                                          │
│  1) Browser -> POST /api/quote (UNA única llamada, payload JSON < 5 KB)                  │
│       { ...campos, notas, solicitaVisita: true, attachmentsMeta: [{ name, size, type }] }│
│                                                                                          │
│  2) Servidor (api/quote.js + lib/drive-storage.js):                                      │
│     • checkBotGuard (exige telefono, _ts, _token, honeypots) + rate-limit Drive en Redis  │
│     • validateAttachmentMetadata(attachmentsMeta): ext permitidas, <=10 files, <=10MB/u, │
│       <=50 MB total                                                                      │
│     • generatePdfBuffer() (1 pág Letter estricta, SIN notas extensas)                    │
│     • Si solicitaVisita: genera uploadTicket (16B hex) cuando attachmentsMeta.length > 0 │
│     • Promise.allSettled CONCURRENTE (< 4,5s):                                           │
│         [1] persistLeadToGoogleSheets (timeout 2500 ms)                                  │
│         [2] initDriveFolderAndPdf (timeout 4000 ms, 1 retry 300ms si budget < 4500ms)    │
│             -> POST Apps Script { action:'init_folder_and_pdf', secret, parentFolderId,  │
│                folderName:'Cotizacion <Nombre> - <Comuna>', fileName:'Cotizacion_..pdf', │
│                base64Data, uploadTicket, maxFiles:10, maxBytes:52428800, expectsUploads }│
│             <- { ok: true, folderId, folderUrl } (cachea ticket_<t> en CacheService 600s)│
│         [3] transporter.sendMail(mailToClient) (sin link Drive, con notas escapadas)     │
│     • Luego CONCURRENTE (< 2,5s):                                                        │
│         [1] transporter.sendMail(mailToAdmin) (con botón Drive, notas, lista declarada)  │
│         [2] leads-state: setLeadState + flushLeadState + syncEmailLeadByEmail            │
│         [3] WhatsApp alerta a 56979092027 (AbortController 2000 ms)                      │
│     • Respuesta al navegador (NUNCA devuelve driveFolderUrl):                            │
│       { success: true, calendarUrl, solicitaVisita: true,                                │
│         driveUpload: { enabled, scriptUrl, folderId, uploadTicket } }                    │
│                                                                                          │
│  3) Si driveUpload.enabled && files.length > 0 (Directo Browser -> Apps Script):         │
│     • FileReader.readAsDataURL -> POST secuencial c/u (Content-Type: text/plain;utf-8,   │
│       redirect: 'follow', credentials: 'omit'):                                          │
│       { action: 'upload_file', uploadTicket, folderId, fileName, mimeType, base64Data }  │
│     • Cachea sesión/pendientes en Wizard; ante falla: "Reintentar pendientes" (solo los  │
│       fallidos) o "Continuar sin adjuntos pendientes" -> #stepSuccess con Cal.com        │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Contratos Exactos por Módulo

### 2.1. `scripts/apps-script-drive-cotizaciones.gs`
- **`PropertiesService.getScriptProperties()`:**
  - `COTIZACIONES_PARENT_ID`: default `'1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn'`
  - `DRIVE_WEBHOOK_SECRET`: obligatorio, fail-closed si falta o no coincide (helper `setupProperties()` incluido para inicialización segura).
- **`doGet()`:** healthcheck simple `{ ok: true, service: 'cuatropuntas-drive-cotizaciones' }`.
- **`doPost(e)`:** envuelto integralmente en `try { ... } catch (err)` retornando JSON vía `ContentService`.
  - **`init_folder_and_pdf`:**
    - Valida `secret === DRIVE_WEBHOOK_SECRET` (comparación constante de tiempo simple en Apps Script / longitud + charCode XOR).
    - Crea subcarpeta aislada `parentFolder.createFolder(safeFolderName)`.
    - Si `base64Data` presente, guarda PDF de cotización en la subcarpeta con `MimeType.PDF`.
    - Si `uploadTicket` presente (`expectsUploads === true`), guarda en `CacheService.getScriptCache()` bajo `'ticket_' + uploadTicket` (`expirationInSeconds: 600`) el JSON: `{ folderId, maxFiles: 10, maxBytes: 52428800, usedFiles: 0, usedBytes: 0 }`.
    - Retorna `{ ok: true, folderId, folderUrl, fileId, fileUrl }`.
  - **`upload_file`:**
    - Valida `base64Data.length <= Math.ceil(10 * 1024 * 1024 * 4 / 3) + 128` **antes** de decodificar.
    - Adquiere `LockService.getScriptLock().waitLock(5000)`.
    - Verifica `CacheService` `'ticket_' + uploadTicket`, valida `session.folderId === folderId`, `usedFiles + 1 <= maxFiles`, decodifica bytes reales, valida `bytes.length <= 10 * 1024 * 1024` y `usedBytes + bytes.length <= maxBytes`.
    - Valida extensión contra mapa estricto `EXT_TO_MIME` (ignora el MIME enviado por el cliente si es potencialmente riesgoso como HTML/SVG), deduplica nombre dentro de la carpeta conservando extensión (`plano (1).dwg`), crea archivo y actualiza contador en `CacheService`.
    - Retorna `{ ok: true, fileId, fileName: savedName, mimeType: resolvedMime, size: bytes.length }`.

### 2.2. `lib/drive-storage.js` (Compartido + Exporta `escapeHtml`)
- `escapeHtml(str)`: implementación canónica compartida (usada en `api/quote.js` y `api/_emailNurturing.js`).
- `sanitizeFolderSegment(value)` / `buildQuoteFolderName(nombre, comuna)`:
  - Limpia caracteres de control y `/ \ : * ? " < > |`, conserva tildes/`ñ`, remueve solo `,?\s*RM$` al final (mantiene intacto `"Otra comuna de la RM"`), retorna `Cotizacion <Nombre> - <Comuna>`.
- `validateAttachmentMetadata(attachmentsMeta)`:
  - Entrada: `Array<{ name, size, type? }>`.
  - Salida: `{ valid: boolean, error?: string, files: Array<{ name, size, ext }> }`.
  - Rechaza `length > 10`, cualquier `size <= 0` o `> 10 * 1024 * 1024`, suma total `> 50 * 1024 * 1024`, o extensión fuera de `['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.dwg', '.dxf', '.doc', '.docx', '.zip']`.
- `initDriveFolderAndPdf({ nombre, comuna, pdfBuffer, pdfFileName, uploadTicket, expectsUploads })`:
  - Lee `DRIVE_APPS_SCRIPT_URL`, `DRIVE_APPS_SCRIPT_SECRET`, `DRIVE_PARENT_FOLDER_ID || '1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn'`.
  - Retorna `{ enabled: false, status: 'disabled' }` si faltan env vars.
  - Ejecuta `POST` (`timeout 4000 ms`, `redirect: 'follow'`), valida JSON (`typeof data === 'object' && data.ok === true`), realiza 1 reintento rápido tras `300 ms` solo ante fallo transitorio de red/5xx si el caller no ha agotado su ventana temporal.

### 2.3. `lib/leads-state.js` y `api/quote.js`
- **`lib/leads-state.js`**:
  - Agregar `checkAndIncrementRateLimit(key, maxCount, ttlSec)` usando `kvCommand(['INCR', key])` + `kvCommand(['EXPIRE', key, String(ttlSec)])` con espejo en memoria limpiado en `resetStateStore()`.
  - Preservar en `setLeadState` los campos `solicitaVisita`, `notas`, `driveFolderId`, `driveFolderUrl`, `declaredAttachments` heredados de `existing` salvo cuando el nuevo `data` los defina explícitamente.
- **`api/quote.js`**:
  - Extraer y exportar `generateAdminEmailData(data)` y `sanitizeLeadNotes(raw)`.
  - Escapar HTML en `generateEmailData` (`mailToClient`) y `generateAdminEmailData` (`mailToAdmin`), neutralizando también CRLF en asunto y caracteres `* _ ~` en alerta WhatsApp a `56979092027` (`AbortController` `2000 ms`).
  - Ejecutar `persistLeadToGoogleSheets` (`2500 ms`), `initDriveFolderAndPdf` (`4000 ms`) y `transporter.sendMail(mailToClient)` concurrentemente con `Promise.allSettled`, luego `mailToAdmin` + `leads-state` + WhatsApp concurrentemente para garantizar término `< 8,5 s`.
  - Retornar en JSON únicamente `driveUpload: { enabled, scriptUrl, folderId, uploadTicket }` cuando `solicitaVisita && attachmentsMeta.length > 0` y Drive haya inicializado carpeta (nunca `driveFolderUrl`).

### 2.4. `public/quote-wizard.js`, `public/navigation.js`, HTML & Tailwind CSS
- **`public/quote-wizard.js`**: Preservar los 25 IDs de `tests/quote-wizard.spec.js`. Agregar `#qNotas`, radios `#qVisitaNo` (checked) / `#qVisitaSi`, zona `#visitAttachmentsContainer` (máx. 10 archivos, 10 MB c/u, 50 MB total), subida directa `text/plain;charset=utf-8` post-`/api/quote` con progreso limpio + botones `"Reintentar pendientes"` / `"Continuar sin adjuntos pendientes"`, reset explícito de estado en éxito, y `?name=...&email=...` en `#calendarBtnLink` únicamente cuando `solicitaVisita === true`.
- **`public/navigation.js`**: Exportar/definir `toggleFaq(button)` único reutilizado en `index.html`, `casas-nuevas.html` y `precios.html`.
- **`public/index.html`, `public/servicios/casas-nuevas.html`, `public/precios.html`**:
  - Mensajes y FAQ explícitos de **construcción 100% *in situ* (no prefabricadas/grúa/piloto)**, **alcance rural en parcela**, **plazos desglosados (diseño/DOM vs obra con Spec 035)** y **formas de pago/financiamiento 2026** (Suma Alzada + EE.PP., recursos propios, crédito bancario autoconstrucción/consumo, subsidio DS1/DS49 **ya adjudicado con terreno propio**, **sin crédito directo**).
  - En `casas-nuevas.html` y `precios.html`, añadir el nodo `FAQPage` **dentro del `@graph` existente** (sin agregar `<script>` separado antes), respetar longitud meta description (`120–165` chars) y mantener `Spec 031`/`Spec 036`.
- **`tailwind.config.js` & `public/tailwind.min.css`**: Añadir `"./public/*.js"` en `content` y ejecutar `npm run build:css`.

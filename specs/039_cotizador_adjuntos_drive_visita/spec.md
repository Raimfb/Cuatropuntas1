# Spec 039: Cotizador con Visita Técnica, Carga Directa de Antecedentes a Google Drive y Claridad Comercial In Situ

**Feature ID:** `039`  
**Estado:** IMPLEMENTED (v2 — Google Drive API v3 + Resumable Uploads activo en producción, 2026-12-18)  
**Fecha:** 2026-11-29  
**Última consolidación:** 2026-12-18  
**Metodología:** Spec-Driven Development (SDD) / EARS  
**Specs absorbidas:** — (independiente)  
**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Archivos gobernados:** `lib/drive-storage.js`, `lib/leads-state.js`, `api/quote.js`, `api/_emailNurturing.js`, `public/quote-wizard.js`, `public/navigation.js`, `public/index.html`, `public/servicios/casas-nuevas.html`, `public/precios.html`, `scripts/setup-drive-oauth.js`, `scripts/apps-script-drive-cotizaciones.gs` (legacy fallback), `tailwind.config.js`, `public/tailwind.min.css`, `.env.example`.  
**Suites de pruebas:** `tests/spec-039-cotizador-drive-visita.spec.js`.

---

## 1. Contexto, Diagnóstico y Restricciones Arquitectónicas Validadas (EGM)

1. **Causa raíz comercial detectada (Caso Pintué / Paine):**
   - Leads con proyectos rurales o consultas abiertas evitan el cotizador porque el sitio no deja explícito desde el inicio que Cuatropuntas construye **100% *in situ* a medida** (no módulos prefabricados con grúa ni casa piloto/showroom), no diferencia el alcance base $\text{UF/m}^2$ de partidas rurales por visitar (fosa séptica, empalmes exteriores, movimiento de tierras/fundaciones por pendiente, mobiliario especial, climatización), no desglosa plazos de diseño/DOM frente a ejecución en obra, no publica formas de pago/financiamiento 2026, ni permite en el cotizador ingresar observaciones o adjuntar fotos, documentos y planos.
2. **Restricciones de Infraestructura y Decisiones Convergentes (Post-Auditoría EGM):**
   - **Cuota Serverless (11/12):** `api/` ocupa 11 de las 12 Serverless Functions del plan Vercel Hobby. Toda lógica auxiliar reside en `lib/` (`lib/drive-storage.js`, `lib/leads-state.js`) y la confirmación de subidas se enruta dentro de `api/quote.js` (`action: 'confirm_drive_uploads'`), manteniendo **11/12 funciones**.
   - **Incidente Producción 2026-12-18 (Caso Hector Molina — Maipú) y Revisión v2:**
     - En v1, `DRIVE_TIMEOUT_MS = 4000` y `budgetDeadlineMs = startTimeMs + 5500` abortaron el `POST` a Google Apps Script (`This operation was aborted`) mientras Apps Script sí terminó creando la carpeta `Cotizacion Hector Molina - Maipú` y guardando el PDF (`1,59 s` entre carpeta y PDF). Al recibir `driveUpload.enabled: false`, `public/quote-wizard.js` descartó silenciosamente `_selectedFiles` y mostró éxito total, perdiéndose los planos (`plantas_arq.pdf` y `maipu4.png`).
     - Con **Vercel Fluid Compute**, el plan Hobby ofrece **`300 s`** por defecto y máximo (el límite legado de `10 s` quedó obsoleto).
     - En v2 (**Opción B definitiva**), la ruta primaria reemplaza Apps Script por **Google Drive REST API v3 directa** con **OAuth 2.0 Refresh Token** (`creacion.activa@gmail.com`, scope mínimo `https://www.googleapis.com/auth/drive.file`, consent screen publicado en *In Production* para evitar expiración a 7 días; **no** Service Account porque en cuentas personales `@gmail.com` no tienen cuota propia ni Unidades Compartidas) + **Resumable Upload Session URIs** enviadas al navegador.
   - **Flujo `Quote-First` sin binarios por Vercel:** Los archivos nunca pasan por `/api/quote` (evitando el tope de `4,5 MB` y el *cliff* de Base64 en Apps Script). En modo `drive_resumable`, el navegador sube cada archivo en **binario puro** directo a su `sessionUri` de Google Drive (en bloques múltiplos de `256 KiB` cuando supera el tamaño de chunk, reanudable ante cortes de red móvil con consulta `308 Resume Incomplete` y sin exponer jamás el token OAuth). Máximo **10 archivos**, **10 MB por archivo** y **50 MB totales por solicitud**.
   - **CORS en Resumable Uploads y Fallback Legacy Seguro:** Al iniciar cada sesión resumible desde el servidor (`POST https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable`), `lib/drive-storage.js` DEBE reenviar el header `Origin` autorizado (`https://www.cuatropuntas.com` o `http://127.0.0.1` / `localhost` en pruebas) porque Google ata los permisos CORS de los `PUT` posteriores al `Origin` del `POST` inicial. Mientras no estén configuradas las 3 variables OAuth2 en producción, `lib/drive-storage.js` conserva el fallback legacy Apps Script **sin aborto a 4 s (`15 s` / presupuesto `25 s`) y sin reintento ciego tras `AbortError`**.
   - **Cuota Drive Personal:** La carpeta destino `Cotizaciones` (ID `1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn`) pertenece a `creacion.activa@gmail.com` (`5 TB`).

### Trazabilidad de Revisión

| Versión | Fecha | Cambio |
| :--- | :--- | :--- |
| v1 | 2026-11-29 / 2026-12-04 | Implementación inicial *Quote-First* vía Google Apps Script Web App (`scripts/apps-script-drive-cotizaciones.gs`). |
| v2 | 2026-12-18 | Migración a Google Drive REST API v3 + OAuth 2.0 Refresh Token (`drive.file`) + Resumable Uploads directos del navegador, idempotencia por `appProperties.quoteId`, timeouts Fluid Compute (`15 s` / `25 s`), cero reintento ciego tras `AbortError`, cero pérdida silenciosa de adjuntos en frontend y confirmación verificada `confirm_drive_uploads` dentro de `api/quote.js`. |

---

## 2. Requisitos Funcionales (Notación EARS)

### 2.1. Visita Técnica Explícita, Notas y Subida Directa (`public/quote-wizard.js`)

- **EARS-039-01 (Selector Explícito de Visita Técnica con Retrocompatibilidad Total):**  
  `THE` Paso 3 de `public/quote-wizard.js` `SHALL` mostrar el selector *"¿Deseas solicitar una Visita Técnica en Terreno?"* con dos opciones:
  - `#qVisitaNo` (`value="no"`, seleccionado por defecto): *"No, por ahora solo quiero la cotización"*.
  - `#qVisitaSi` (`value="si"`): *"Sí, deseo solicitar una Visita Técnica en Terreno"*.
  - `WHEN` `#qVisitaNo` esté activo, `#visitAttachmentsContainer` `SHALL` permanecer oculto, `POST /api/quote` enviará `solicitaVisita: false` sin crear carpeta en Drive ni adjuntar parámetros extra en `#calendarBtnLink` (preservando íntegramente los 25 IDs contractuales y el contrato exacto `href` de `tests/quote-wizard.spec.js` `T01.7`).
  - `WHEN` `#qVisitaSi` esté activo, se desplegará `#visitAttachmentsContainer` para carga múltiple opcional de **fotos, documentos y planos**. Al finalizar exitosamente y entrar en `#stepSuccess`, `#calendarBtnLink` conservará su URL base añadiendo `?name=...&email=...` únicamente cuando `solicitaVisita === true`.

- **EARS-039-02 (Campo de Observaciones / Notas Sanitizado):**  
  `THE` Paso 3 de `public/quote-wizard.js` `SHALL` incluir `<textarea id="qNotas" maxlength="1000">` opcional (*"Observaciones o detalles de tu proyecto (opcional)"*).  
  - Para garantizar estrictamente **1 sola página Letter** en `generatePdfBuffer` (`Spec 020` / `Spec 031 (ex-036)`), las notas **NO se inyectarán** con extensión libre en el PDF; su contenido completo (sanitizado y escapado vía `escapeHtml`) se entregará en `mailToAdmin`, `mailToClient` (resumen del requerimiento enviado por el propio cliente), `leads-state.js` y truncado/neutralizado contra markdown en la alerta WhatsApp al `56979092027`.

- **EARS-039-03 (Validación de Adjuntos, Carga Secuencial `Quote-First` y Reintento Sin Duplicados):**  
  `WHEN` el usuario agregue archivos en `#visitAttachmentsInput`:
  1. Se validarán extensiones permitidas: `.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`, `.dwg`, `.dxf`, `.doc`, `.docx`, `.zip` (aceptando `file.type === ""` para formatos CAD cuando la extensión sea válida).
  2. Límites estrictos: máximo **10 archivos**, **10 MB máximo por archivo** (para operación estable sin cliff de memoria en GAS Base64) y **50 MB máximo acumulado**.
  3. Al enviar con `#qVisitaSi` activo:
     - Se ejecuta **un único `POST /api/quote`** (`Quote-First`) con `solicitaVisita: true`, `notas` y `attachmentsMeta`.
     - Si la respuesta incluye `driveUpload.enabled === true` con `mode === 'drive_resumable'` y arreglo `uploads`, el navegador sube cada `File` en **binario puro** mediante `PUT` directo a su `sessionUri` (en bloques múltiplos de `256 KiB` para archivos mayores al chunk, consultando `Content-Range: bytes */<total>` y reanudando desde el offset reportado por `308` ante fallos transitorios). Si recibe el modo legacy `apps_script` (`scriptUrl` + `uploadTicket`), conserva la subida secuencial `text/plain;charset=utf-8` sin romper compatibilidad.
     - **Cero pérdida silenciosa de adjuntos (`v2`):** Si `solicitaVisita === true` y `_selectedFiles.length > 0`, **pero** `data.driveUpload.enabled !== true` (o faltan sesiones `uploads`/`scriptUrl`), el wizard **NO DEBE** limpiar `_selectedFiles` ni saltar directo a `#stepSuccess` como si todo hubiera llegado: **DEBE** mostrar un aviso claro y tranquilo orientado al visitante final (sin jerga interna per `autonomia-rule` Regla 9) indicando que su cotización ya fue enviada, que no fue posible cargar los archivos desde el formulario y ofreciéndole enviarlos directamente a `contacto@cuatropuntas.com` (enlace `mailto:` prellenado con los nombres de archivo) o continuar hacia el agendamiento en Cal.com.
     - Si algún archivo falla a mitad de subida, el estado conserva los pendientes y la sesión `driveUpload`, ofreciendo **"Reintentar adjuntos pendientes"** (solo los fallidos/reanudables, sin volver a llamar a `/api/quote` ni duplicar carpetas/correos) o **"Continuar y enviarlos por correo"**.
     - Al finalizar en modo `drive_resumable`, el navegador envía una confirmación liviana `POST /api/quote { action: 'confirm_drive_uploads', confirmToken, uploadedFiles }` para que el servidor verifique realmente qué archivos quedaron en Drive y actualice el estado del lead.
     - En modo `file://` (tests offline), el fallback conservará intacto `window.__lastQuotePayload` y no intentará llamadas externas.
     - Al pasar a `#stepSuccess`, se limpiarán explícitamente la lista en memoria, la sesión en caché y se restablecerá la UI del selector de visita.

### 2.2. Seguridad, Google Drive API v3, Idempotencia, Timeouts Fluid Compute y CRM (`api/quote.js`, `lib/drive-storage.js`, `lib/leads-state.js`, `scripts/setup-drive-oauth.js`, `scripts/apps-script-drive-cotizaciones.gs`)

- **EARS-039-04 (Seguridad Zero-Secret, BotGuard, Rate-Limit y Capability URLs / Ticket Acotado):**  
  1. **Ruta primaria Drive API v3 (`v2`):** `DRIVE_OAUTH_CLIENT_ID`, `DRIVE_OAUTH_CLIENT_SECRET` y `DRIVE_OAUTH_REFRESH_TOKEN` vivirán **únicamente** en variables de entorno de Vercel (jamás en cliente ni repositorio). El refresh token se emite sobre `creacion.activa@gmail.com` con scope mínimo `https://www.googleapis.com/auth/drive.file` y pantalla OAuth en *In Production*. El navegador solo recibe `sessionUri` de un solo archivo (`Location` devuelto por Google) y un `confirmToken` firmado con HMAC-SHA256 (sin jamás recibir `access_token`, `client_secret` ni `driveFolderUrl`).
  2. **Fallback legacy Apps Script (`v1`):** `DRIVE_APPS_SCRIPT_SECRET` solo en backend Vercel y `ScriptProperties` de GAS (sin fallbacks inseguros a `ZOHO_PASS` ni `CRON_SECRET`). Si no están configuradas ni las credenciales OAuth2 ni las de Apps Script, Drive degrada de forma segura (`enabled: false`) sin impedir cotizaciones.
  3. Toda creación de carpeta en `api/quote.js` exige aprobar `isBotSubmission(req.body)` completo (`telefono`, `_ts`, `_token`, honeypots) y un rate-limit respaldado por `lib/leads-state.js` (máx. 4 creaciones de carpeta Drive por IP cada 15 min y 3 por teléfono/email cada hora en Redis KV / espejo local).

- **EARS-039-05 (Nomenclatura Exacta, Idempotencia por `quoteId`, Resumable URIs y Timeouts Reales):**  
  `WHEN` `solicitaVisita === true` en `POST /api/quote`, `THE` sistema `SHALL`:
  1. Generar un `quoteId` único y crear/recuperar de forma idempotente dentro de `1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn` una carpeta dedicada **`Cotizacion <Nombre del Lead> - <Comuna>`** (sanitizando `/ \ : * ? " < > |` y `\r\n`, conservando tildes/`ñ` y removiendo únicamente `, RM$` final). En modo `drive_resumable`, la idempotencia se verifica buscando `appProperties has { key='quoteId' and value='<quoteId>' }` antes de `files.create` y guardando `appProperties.quoteId`.
  2. Subir inmediatamente dentro de dicha carpeta el PDF oficial generado por `generatePdfBuffer` (`Cotizacion_<Nombre>_<Comuna>.pdf`, `1 página Letter`) mediante `multipart/related`.
  3. En modo `drive_resumable`, generar **una `sessionUri` por archivo declarado** en `attachmentsMeta`, usando el `mimeType` resuelto exclusivamente desde el mapa estricto `EXT_TO_MIME` (bloqueando HTML/SVG), `X-Upload-Content-Length` igual al tamaño validado y header `Origin` de la lista permitida.
  4. **Política de timeouts y reintentos (`v2` — Fluid Compute):** usar `timeoutMs = 15000` y `budgetDeadlineMs = startTimeMs + 25000` (en lugar de `4000 ms` / `5500 ms`). Ante respuestas transitorias (`HTTP 5xx` o `429` explícito), permitir 1 reintento idempotente con `300 ms` de espera. Ante **`AbortError` (timeout)** en la ruta legacy Apps Script, **NO** ejecutar reintento ciego (el script remoto pudo haber seguido corriendo y creado la carpeta, riesgo de duplicados).

- **EARS-039-06 (Trazabilidad Segura Admin / CRM / Confirmación Verificada y Aislamiento Público):**  
  `WHEN` complete `POST /api/quote`, `THE` sistema `SHALL`:
  1. Extraer `generateAdminEmailData(data)` como función exportada y verificable en `api/quote.js`, aplicando `escapeHtml()` compartido (junto con `api/_emailNurturing.js`) sobre todos los datos dinámicos (`nombre`, `email`, `telefono`, `espacios_remodelar`, `notas`, `attachmentsMeta[].name`).
  2. Incluir en `mailToAdmin` y en la alerta WhatsApp al `56979092027` el estado `[SOLICITA VISITA TÉCNICA]`, las `notas` escapadas (truncadas <= 350 chars en WhatsApp con `*`/`_`/`~` neutralizados), la lista de archivos declarados (indicando claramente `"pendientes de carga desde el navegador"` cuando `driveUpload.enabled === true` y `attachmentsMeta.length > 0`) y el enlace directo a `driveFolderUrl` (o advertencia interna discreta si `driveResult.enabled !== true`).
  3. **Verificación real post-subida (`v2`):** `POST /api/quote` con `action: 'confirm_drive_uploads'` DEBE validar `confirmToken` (HMAC-SHA256 + expiración 1 h + rate-limit), consultar en Drive API v3 los archivos reales dentro de `folderId`, actualizar `leads-state` (`driveUploadStatus`: `'completed'` | `'partial'` | `'empty'`, `uploadedAttachments`, `driveUploadConfirmedAt`) y despachar un breve correo interno de confirmación/alerta a `contacto@cuatropuntas.com` con el detalle de los archivos efectivamente recibidos (y faltantes, si los hay).
  4. **Nunca** enviar `driveFolderUrl`, `folderId` (salvo en modo legacy `apps_script`), `access_token` ni rutas internas en la respuesta JSON al navegador, ni en `mailToClient`, ni en el PDF.
  5. Preservar en `lib/leads-state.js` (`setLeadState`) los campos `solicitaVisita`, `notas`, `driveFolderId`, `driveFolderUrl`, `declaredAttachments`, `uploadedAttachments`, `driveUploadStatus` y `driveUploadConfirmedAt` ante actualizaciones posteriores que no los reescriban.

### 2.3. Claridad Comercial y Guardrails Web (`index.html`, `servicios/casas-nuevas.html`, `precios.html`)

- **EARS-039-07 (Construcción 100% *In Situ*, Alcance Rural y Plazos Desglosados):**  
  `THE` páginas `public/index.html`, `public/servicios/casas-nuevas.html` y `public/precios.html` (incluyendo bloques visibles y `FAQPage` insertado dentro del `@graph` existente para preservar `Spec 031`) `SHALL` explicitar:
  1. Construcción **100% *in situ* y a medida**: Cuatropuntas no fabrica ni traslada casas prefabricadas modulares con grúa pluma ni cuenta con casa piloto o showroom de catálogo cerrado.
  2. **Alcance rural vs. base $\text{UF/m}^2$**: Obras exteriores de parcela (fosa séptica y solución sanitaria, empalmes exteriores de luz/agua, movimiento de tierras o fundaciones especiales por pendiente, mobiliario especial a medida y climatización) se cubican aparte en la visita técnica en terreno.
  3. **Plazos desglosados**: Anteproyecto/diseño + ingeniería (~2 a 4 semanas), revisión municipal DOM sujeta a plazos de cada municipalidad (sin prometer aprobaciones ni plazos DOM garantizados) y ejecución de obra (~3 a 5 meses en casa nueva según sistema y superficie), manteniendo la cláusula Spec 035 de exclusión de Recepción Final sobre obras anexas o preexistencias sin regularizar.

- **EARS-039-08 (Política Comercial de Formas de Pago y Financiamiento 2026):**  
  `THE` páginas `public/index.html`, `public/servicios/casas-nuevas.html` y `public/precios.html` (FAQs visibles + `@graph` `FAQPage` usando un único helper `toggleFaq` en `public/navigation.js`) `SHALL` publicar:
  - Modalidad **Contrato a Suma Alzada con Estados de Pago por avance de obra verificable** (anticipo inicial para instalación de faenas y compra de materiales estructurales + pagos contra hitos ejecutados).
  - Vías aceptadas: **recursos propios**, **crédito bancario de autoconstrucción o fines generales/consumo** y proyectos elegibles con **subsidio habitacional MINVU/SERVIU (DS1 / DS49) con subsidio ya adjudicado y terreno propio**.
  - Aclaración explícita de que **Cuatropuntas no otorga crédito directo** en cuotas propias.

- **EARS-039-09 (Guardrails SSOT, SEO y Tailwind Build):**  
  Cero mención a anillos logísticos (`Spec 031 (ex-036)`), cero `Art. 4.1.10` / `W/m²K` en páginas de venta (`Spec 007 (ex-011)` / `Spec 031`), precios netos `+IVA` vigentes (`19`/`21`/`25`, `22`/`24`/`27`, `12`/`15`, `11`/`13`, `65–95 UF`, `90–160 UF`), descripción SEO de `casas-nuevas.html` en `120–165` caracteres, inclusión de `./public/*.js` en `tailwind.config.js` con recompilación verificada de `public/tailwind.min.css`, y actualización de `?v=` de cache-busting para `quote-wizard.js`.

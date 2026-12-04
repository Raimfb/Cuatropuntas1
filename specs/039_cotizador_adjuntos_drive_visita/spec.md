# Spec 039: Cotizador con Visita Técnica, Carga Directa de Antecedentes a Google Drive y Claridad Comercial In Situ

**Estado:** IMPLEMENTED  
**Fecha:** 2026-11-29  
**Última consolidación:** 2026-12-04  
**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Alcance:** `scripts/apps-script-drive-cotizaciones.gs`, `lib/drive-storage.js`, `lib/leads-state.js`, `api/quote.js`, `api/_emailNurturing.js`, `public/quote-wizard.js`, `public/navigation.js`, `public/index.html`, `public/servicios/casas-nuevas.html`, `public/precios.html`, `tailwind.config.js`, `public/tailwind.min.css`, `.env.example`, y `tests/spec-039-cotizador-drive-visita.spec.js`.

---

## 1. Contexto, Diagnóstico y Restricciones Arquitectónicas Validadas (EGM)

1. **Causa raíz comercial detectada (Caso Pintué / Paine):**
   - Leads con proyectos rurales o consultas abiertas evitan el cotizador porque el sitio no deja explícito desde el inicio que Cuatropuntas construye **100% *in situ* a medida** (no módulos prefabricados con grúa ni casa piloto/showroom), no diferencia el alcance base $\text{UF/m}^2$ de partidas rurales por visitar (fosa séptica, empalmes exteriores, movimiento de tierras/fundaciones por pendiente, mobiliario especial, climatización), no desglosa plazos de diseño/DOM frente a ejecución en obra, no publica formas de pago/financiamiento 2026, ni permite en el cotizador ingresar observaciones o adjuntar fotos, documentos y planos.
2. **Restricciones de Infraestructura y Decisiones Convergentes (Post-Auditoría EGM):**
   - **Cuota Serverless (12/12):** `api/` ya ocupa las 12 Serverless Functions del plan Vercel Hobby. Toda lógica auxiliar en servidor reside en `lib/` (`lib/drive-storage.js`, `lib/leads-state.js`) y se invoca desde `api/quote.js`, manteniendo exactamente **12 funciones**.
   - **Flujo `Quote-First` en 1 sola llamada a `/api/quote`:** Para evitar pérdida de leads ante cortes de red móvil, evitar carpetas huérfanas y respetar el presupuesto máximo de **10 s** de Vercel Hobby (`8,5 s` budget interno), el navegador envía **un único `POST /api/quote`** con los datos del proyecto + `solicitaVisita` + `notas` + metadata declarativa de archivos (`attachmentsMeta`). `api/quote.js` ejecuta el cálculo, genera el PDF de 1 página, crea la carpeta y guarda el PDF en Drive servidor-a-servidor (en paralelo con Sheets y correo al cliente cuando corresponde), persiste el lead y notifica por correo/WhatsApp. Recién luego, si el cliente seleccionó visita técnica y adjuntó archivos, el navegador sube cada archivo **directamente al Web App de Google Apps Script** usando un `uploadTicket` acotado a esa carpeta.
   - **Tope de Payload Vercel (4,5 MB) & Memoria GAS V8:** Los binarios jamás pasan por `/api/quote`. Para soportar lotes acumulados de hasta **50 MB** (p. ej. múltiples fotos, planos PDF/DWG) sin golpear los límites de heap de `Utilities.base64Decode` en Google Apps Script (`doPost`), cada archivo individual se valida en **máximo 10 MB** (`~13,3 MB` Base64 en JSON), subido secuencialmente de a uno por vez, con un máximo de **10 archivos** y **50 MB totales por solicitud**.
   - **CORS y Errores en Google Apps Script:** Apps Script Web App (`doPost`) no atiende preflight `OPTIONS` y responde HTTP `200` con redirección `302` incluso si el script lanza error HTML o JSON `{ ok: false }`. El cliente **DEBE** enviar `POST` simple con `Content-Type: text/plain;charset=utf-8`, `redirect: 'follow'`, `credentials: 'omit'`, y validar tanto parseo JSON defensivo como `data && data.ok === true`. Todo `doPost(e)` en `Code.gs` va envuelto en `try/catch` devolviendo JSON.
   - **Cuota Drive Personal:** La carpeta destino `CUATRO PUNTAS\Proyectos\Cotizaciones` (ID `1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn`) pertenece a la cuenta personal `creacion.activa@gmail.com`. `Code.gs` se despliega ejecutándose como `creacion.activa@gmail.com` (`Who has access: Anyone`).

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
     - Si la respuesta incluye `driveUpload.enabled === true` y existen archivos pendientes, el navegador lee cada archivo vía `FileReader.readAsDataURL` y los sube secuencialmente (`POST` con `Content-Type: text/plain;charset=utf-8`, `redirect: 'follow'`, `credentials: 'omit'`) hacia `driveUpload.scriptUrl` mostrando mensajes limpios para el visitante (`"Enviando tu solicitud..."`, `"Enviando adjunto 1 de N..."` — sin jerga interna ni menciones a Drive/Apps Script según `autonomia-rule` Regla 9).
     - En modo `file://` (tests offline), el fallback conservará intacto `window.__lastQuotePayload` y no intentará llamadas externas.
     - Si algún archivo falla al subir, el estado del formulario cachea los pendientes y la sesión `driveUpload` ya creada, ofreciendo **dos botones claros al usuario**: **"Reintentar pendientes"** (reintenta solo los archivos fallidos sin volver a llamar a `/api/quote` ni duplicar carpetas/correos) o **"Continuar sin adjuntos pendientes"** (transiciona limpiamente a `#stepSuccess` dado que su cotización y carpeta ya fueron registradas).
     - Al pasar a `#stepSuccess`, se limpiarán explícitamente la lista en memoria, la sesión en caché y se restablecerá la UI del selector de visita.

### 2.2. Seguridad, Apps Script, Presupuesto de Tiempo Vercel y CRM (`api/quote.js`, `lib/drive-storage.js`, `lib/leads-state.js`, `scripts/apps-script-drive-cotizaciones.gs`)

- **EARS-039-04 (Seguridad Zero-Secret, BotGuard, Rate-Limit y Ticket Acotado por Carpeta):**  
  1. `DRIVE_APPS_SCRIPT_SECRET` vivirá **únicamente** en el backend de Vercel y en `ScriptProperties` de Google Apps Script (sin fallbacks inseguros a `ZOHO_PASS` ni `CRON_SECRET`). Si falta `DRIVE_APPS_SCRIPT_URL` o `DRIVE_APPS_SCRIPT_SECRET`, Drive degrada de forma segura (`enabled: false`) sin impedir cotizaciones.
  2. Toda creación de carpeta en `api/quote.js` exige aprobar `isBotSubmission(req.body)` completo (`telefono`, `_ts`, `_token`, honeypots) y un rate-limit respaldado por `lib/leads-state.js` (máx. 4 creaciones de carpeta Drive por IP cada 15 min y 3 por teléfono/email cada hora en Redis KV / espejo local, devolviendo `driveUpload.enabled: false` o HTTP `429` según corresponda sin exponer detalles internos).
  3. El `uploadTicket` emitido en `POST /api/quote` (16 bytes hex criptográficos, TTL **600 s** en `CacheService`) autoriza exclusivamente `action: 'upload_file'` en esa carpeta específica (`folderId`), resguardado con `LockService.getScriptLock().waitLock(5000)` en `Code.gs` y límites acumulados (`usedFiles < 10`, `usedBytes + bytes.length <= 52428800`), validando tamaño Base64 *antes* de decodificar y asignando el `mimeType` estrictamente desde un mapa de extensiones permitidas dentro de `Code.gs`.

- **EARS-039-05 (Nomenclatura Exacta de Carpeta y Guardado Atómico de Cotización PDF + Adjuntos):**  
  `WHEN` `solicitaVisita === true` en `POST /api/quote`, `THE` sistema `SHALL`:
  1. Invocar servidor-a-servidor `init_folder_and_pdf` en Apps Script (timeout `4000 ms`, con 1 reintento rápido `300 ms` solo ante fallo transitorio de red/5xx si el presupuesto temporal restante lo permite), creando dentro de `1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn` una carpeta dedicada con nombre **`Cotizacion <Nombre del Lead> - <Comuna>`** (sanitizando caracteres prohibidos `/` `\` `:` `\r\n`, conservando tildes/`ñ`, y removiendo únicamente `, RM$` final para mantener íntegro `"Otra comuna de la RM"`).
  2. Guardar inmediatamente dentro de dicha carpeta el PDF oficial generado por `generatePdfBuffer` (`Cotizacion_<Nombre>_<Comuna>.pdf`).
  3. Respetar un presupuesto estricto total bajo los **10 s** de Vercel Hobby (`persistLeadToGoogleSheets` máx. `2500 ms` + `initDriveFolderAndPdf` máx. `4000 ms` + `mailToClient` ejecutándose concurrentemente vía `Promise.allSettled` tras generar el PDF, antes de `mailToAdmin` + flush Redis + WhatsApp con timeout `2000 ms`).

- **EARS-039-06 (Trazabilidad Segura Admin / CRM / WhatsApp y Aislamiento Público):**  
  `WHEN` complete `POST /api/quote`, `THE` sistema `SHALL`:
  1. Extraer `generateAdminEmailData(data)` como función exportada y verificable en `api/quote.js`, aplicando `escapeHtml()` compartido (junto con `api/_emailNurturing.js`) sobre todos los datos dinámicos (`nombre`, `email`, `telefono`, `espacios_remodelar`, `notas`, `attachmentsMeta[].name`).
  2. Incluir en `mailToAdmin` y en la alerta WhatsApp al `56979092027` el estado `[SOLICITA VISITA TÉCNICA]`, las `notas` escapadas (truncadas <= 350 chars en WhatsApp con caracteres `*`/`_`/`~` neutralizados), la lista de archivos declarados para subir y el enlace directo a `driveFolderUrl` (o advertencia interna discreta si `driveArchiveStatus !== 'ok'`).
  3. **Nunca** enviar `driveFolderUrl`, `folderId` ni rutas internas en la respuesta JSON al navegador (`driveUpload` entrega solo `enabled`, `scriptUrl`, `folderId`, `uploadTicket` cuando `attachmentsMeta.length > 0`), ni en `mailToClient`, ni en el PDF.
  4. Preservar en `lib/leads-state.js` (`setLeadState`) los campos `solicitaVisita`, `notas`, `driveFolderId`, `driveFolderUrl` y `declaredAttachments` ante actualizaciones posteriores que no los reescriban.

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

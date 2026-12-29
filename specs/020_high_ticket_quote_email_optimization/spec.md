# Feature Specification: 020 - Optimización High-Ticket de Entregables (PDF, Correo Cliente, Correo Admin y Alerta WhatsApp)

- **Feature ID:** `020_high_ticket_quote_email_optimization`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-29` (reflejo de `Habitable` y `Basico` + notas DOM en PDF 1 pág. Letter, correo cliente, correo admin y alerta WhatsApp admin)
- **Metodología:** Spec-Driven Development (SDD) — Notación EARS
- **Specs absorbidas:** `022_anti_loop_funnel_and_pdf_typography_fix`, y requisitos de salida en PDF / `mailToClient` / `mailToAdmin` / alerta WhatsApp admin de `013`, `014`, `029` (incl. `029.1`), `035`, `031 (ex-036)` y `039`
- **Specs relacionadas (referencia cruzada):** `Spec 001` (motor matemático y orquestación), `Spec 002` (frontend wizard), `Spec 031 (incl. ex-036)` (ocultamiento público de anillos RM), `Spec 035` (alcance DOM y exclusiones), `Spec 037` (agente WhatsApp que reconoce `hasQuoted === true`), `Spec 038` (nurturing Día 3 y Día 7), `Spec 039` (visita técnica, Drive y sanitización de notas/adjuntos)
- **Archivos gobernados:** `api/quote.js` (`generatePdfBuffer`, `generateEmailData`, `generateAdminEmailData`, construcción de `adminReplyWaUrl` y alerta WhatsApp admin), `api/_qrMatrix.js`
- **Suites de pruebas:** `tests/quote-high-ticket-presentation.spec.js`, `tests/spec-029-traduccion-humana-coherencia-comercial.spec.js`, `tests/spec-039-cotizador-drive-visita.spec.js` (más cobertura transversal en `tests/remodeling-scope.spec.js`, `tests/quincho-scope.spec.js`, `tests/spec-035-alcance-dom-recepcion-final.spec.js`, `tests/spec-036-ocultar-anillos-publicos.spec.js`)

---

## Trazabilidad de Fusión

| Spec Fuente | Alcance Absorbido en Spec 020 | Reglas Obsoletas / Derogadas Purgadas |
| :--- | :--- | :--- |
| **`020` (Base)** | Narrativa High-Ticket B2C (Contrato a Suma Alzada, Garantía Art. 18 LGUC 10/5/3 años, Diagnóstico de Factibilidad en Terreno, cupos mensuales limitados 3–4 faenas/mes, FAQ embebida), PDF 1 sola página Letter, Metodología en 4 Pasos, botón clickable Cal.com y QR vectorial `api/_qrMatrix.js`. | • **Derogado `EARS-020-03`** (botón secundario de WhatsApp `+56 9 2738 4075` en el correo Día 0 al cliente), reemplazado por la política Anti-Loop estricta de `022`.<br>• Ajustado el título `"4. Metodología de Ejecución en 4 Pasos"` al formato real vigente sin prefijo numérico (`"Metodología de Ejecución en 4 Pasos"`). |
| **`022`** | Política Anti-Loop Día 0 en PDF y `mailToClient` (cero `wa.me`, "WhatsApp" ni teléfonos móviles), espaciado vertical dinámico `heightOfString + 3` en Sección 3 del PDF, cierre institucional con `contacto@cuatropuntas.com` y preservación de `adminReplyWaUrl` en `mailToAdmin`. | • Ajustada la numeración de cierre de `EARS-022-03` (`"5. Siguiente Paso..."`) al texto real vigente en producción: `"4. Siguiente Paso — Visita Técnica en Terreno"` (sin duplicación al ir tras `"Metodología de Ejecución en 4 Pasos"` sin número).<br>• La leyenda `#qTelefono` en frontend se absorbió en `Spec 002`. |
| **`013` / `014` (Salidas)** | Bloques condicionales `Alcance Específico de Partidas (Quincho / Terraza \| Remodelación)` en PDF, `Alcance Técnico de Partidas` en `mailToClient` y fila `Notas Alcance` en `mailToAdmin`. | • Lógica de cálculo y reglas semánticas consolidadas en `Spec 001`. |
| **`029` / `029.1` (Salidas)** | Uso de `commercial.sistemaComercial`, supresión de `"1 piso"` en Quincho/Remodelación, `"Ubicación: 2º Piso (Sobreelevación)"` / `"1º Piso (Extensión)"` en Ampliación, `proyectoResumen` y `adminBadge` en `mailToAdmin`, `adminReplyWaUrl` y alerta WhatsApp admin. | • Función pura `resolveCommercialLabels` consolidada en `Spec 001`. |
| **`035` (Salidas)** | Inyección de `permisosData.badgePdf`, `gestionPdf`, `step4Pdf` y `notePdf` (ciclo completo hasta Recepción Final Definitiva + cláusula de exclusión, o solo ejecución `-6%`) en PDF y `mailToClient`. | • Reglas globales web/blog/agentes permanecen en `Spec 035`. |
| **`031 (ex-036)` (Salidas)** | Nota estimativa prudente condicional en PDF y `mailToClient` cuando `factorComuna > 1`, sin porcentajes, nombres de anillos ni comparaciones territoriales. | • Purga pública global del sitio permanece en `Spec 031`. |
| **`039` (Salidas)** | Función exportada `generateAdminEmailData`, sanitización `escapeHtml`/`sanitizeHeaderValue`/`neutralizeWhatsAppText`, banner `solicitaVisita` y observaciones escapadas en `mailToClient`, **exclusión de `notas` libres en el PDF** (`pageCount === 1`), bloque `[VISITA TÉCNICA]` + adjuntos + `driveFolderUrl` exclusivo para `mailToAdmin` y alerta WhatsApp al `56979092027`. | • Infraestructura Drive/Apps Script y UI de carga permanecen en `Spec 039`. |
| **`2026-12-29` (Casa Habitable & Nivel Básico)** | En `Casa Nueva` con `Habitable`: modalidad `'Casa Habitable (Sin Terminaciones Finas) a Suma Alzada'`, `terminacionesComercial`, encabezado de notas condicionales `'Alcance Específico de Partidas (Casa Nueva):'` (sin cruce con Quincho/Remodelación), nota en alerta WhatsApp admin (`*Terminaciones*: Casa Habitable (sin terminaciones finas)`) y nota de pintura blanca para `Basico`. PDF estrictamente en 1 página Letter. | — |

---

## 1. Resumen Ejecutivo y Política Anti-Loop por Fase del Embudo

Esta especificación gobierna los cuatro entregables transaccionales generados por `api/quote.js` en el momento de la cotización (**Día 0**):
1. **Ficha Técnica PDF** (`generatePdfBuffer` + `api/_qrMatrix.js`), adjunta a ambos correos.
2. **Correo Transaccional High-Ticket al Cliente** (`generateEmailData` / `mailToClient`).
3. **Correo Interno de Alerta Comercial** (`generateAdminEmailData` / `mailToAdmin` hacia `contacto@cuatropuntas.com`).
4. **Alerta Instantánea WhatsApp al Administrador** (Meta Graph API hacia `56979092027`).

### Convivencia Explícita: Anti-Loop Día 0 (`Spec 020`) vs. Nurturing Día 3 / Día 7 (`Spec 038`)

- **Entregables Día 0 al Cliente (esta Spec — PDF y `mailToClient`):** Rige el **Anti-Loop estricto**. Queda terminantemente PROHIBIDO incluir enlaces `wa.me`, la palabra `"WhatsApp"` o teléfonos móviles (`+56 9...`). El único llamado a la acción comercial inmediato es agendar en Cal.com (`https://cal.com/cuatropuntas.com/visita-tecnica`), complementado con consultas asíncronas a `contacto@cuatropuntas.com`.
- **Seguimiento Nurturing Día 3 y Día 7 (`Spec 038`):** Los correos posteriores de nurturing sí pueden ofrecer soporte consultivo vía WhatsApp oficial (`+56 9 2738 4075`) porque el agente conversacional blindado (`Spec 037`, `lib/agent-consultor.js`) hidrata el estado desde Redis/KV, reconoce `hasQuoted === true` y responde dudas técnicas avanzadas sin devolver al cliente al cotizador web.
- **Canal Interno Comercial (esta Spec — `mailToAdmin` y alerta WhatsApp):** Conserva intactos el botón **1-Touch WhatsApp** (`adminReplyWaUrl`) y la alerta automática al número de cierre humano `+56 9 7909 2027` (`56979092027`).

---

## 2. Requisitos Funcionales en Notación EARS

### 2.1. Ficha Técnica PDF en 1 Página Letter (`generatePdfBuffer` + `api/_qrMatrix.js`)

- **[EARS-020-01] Restricción Estricta de 1 Sola Página Letter y Exclusión de Notas Libres:**
  - `generatePdfBuffer` **DEBE** maquetar todo el documento dentro de **una única página tamaño Letter** (`612 × 792 pt`, márgenes de `45 pt`, ancho útil `522 pt`, `pageCount === 1`) para las 4 tipologías, incluso cuando existan notas condicionales de Quinchos o Remodelaciones y `factorComuna > 1`.
  - Para garantizar `pageCount === 1` (`Spec 039`), las observaciones libres del lead (`notas` / `#qNotas`) **NO DEBEN** renderizarse en el PDF.
- **[EARS-020-02] Encabezado, Datos del Cliente y Saneamiento Anti-Loop (`ex-Spec 022`):**
  - El PDF **NO DEBE** contener ningún número telefónico móvil (`+56 9...`), enlace `wa.me` ni mención a WhatsApp en ninguna sección.
  - La cabecera **DEBE** incluir barra cian `#00B4F0`, marca `CONSTRUCTORA CUATROPUNTAS` (`#0E1A24`), fecha de emisión `es-CL`, `Validez referencia: 30 días`, título `DIAGNÓSTICO Y ESTIMACIÓN REFERENCIAL DE PROYECTO` y línea de cliente sin teléfono: `Cliente: ${nombre}   |   Email: ${email}   |   Santiago de Chile`.
  - El pie de página (`y = 718 / 726`) **DEBE** consignar únicamente: `Constructora Cuatropuntas SpA · Santiago de Chile · www.cuatropuntas.com · contacto@cuatropuntas.com · Documento técnico referencial conforme a Ley 21.305 y LGUC.`
- **[EARS-020-03] Sección 1 — Parámetros Técnicos Coherentes (`ex-Spec 029 / 029.1 / 035`):**
  - Bajo `"1. Parámetros Técnicos del Proyecto"`, la tarjeta (`cardHeight = 64` con `espacios_remodelar`, `52` sin ellos) **DEBE** mostrar:
    - `Tipo de Obra`, `Recintos` (solo si `espacios_remodelar` existe) y `Sistema Constructivo: ${commercial.sistemaComercial}`.
    - `Superficie`: `${areaNum} m²` sin pisos en Quincho/Remodelación (`commercial.noPisos`); `${areaNum} m² (Ubicación: ${commercial.pisosComercial})` en Ampliación; `${areaNum} m² (${pisosNum} piso(s))` en Casa Nueva.
    - `Sector / Ubicación: ${comunaHuman}`, `Estado Planos / DOM: ${permisosData.badgePdf}`, `Modalidad: Llave en Mano Integral a Suma Alzada` y `Alcance DOM: ${permisosData.gestionPdf}`.
- **[EARS-020-04] Sección 2 — Rango UF y Nota Prudente Condicional (`ex-Spec 031/036`):**
  - Bajo `"2. Estimación Económica Referencial (Sin IVA)"`, renderizar `${minUF} UF  —  ${maxUF} UF (sin IVA)`.
  - **CUANDO** `factorComuna > 1`, el subtítulo de la caja de precio **DEBE** desplegar la nota prudente: `"Los valores del presupuesto son estimativos y calculados en base al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago."` sin mencionar porcentajes, anillos ni comparaciones con otras comunas.
  - **CUANDO** `factorComuna <= 1`, desplegar `"Presupuesto definitivo cerrado a suma alzada sujeto a evaluación técnica en terreno."`.
- **[EARS-020-05] Sección 3 — Garantía y Seguridad Contractual con Espaciado Dinámico (`ex-Spec 022`):**
  - Bajo `"3. Garantía y Seguridad Contractual (Art. 18 LGUC)"`, renderizar 3 viñetas sintetizadas (Contrato a Suma Alzada, Garantía Legal Art. 18 LGUC 10/5/3 años y Protocolo ante Preexistencias diferenciado para Remodelación vs. obra nueva/exterior).
  - El cursor vertical **DEBE** avanzar dinámicamente mediante `curY += doc.heightOfString(bullet, { width: 522, lineGap: 1.5 }) + 3`, previniendo cualquier solapamiento tipográfico en visores PDF.
- **[EARS-020-06] Metodología en 4 Pasos y Notas de Alcance Condicionales (`ex-Spec 013 / 014 / 035`):**
  - Renderizar el bloque titulado `"Metodología de Ejecución en 4 Pasos"` (sin prefijo numérico) con 4 tarjetas horizontales (`1. Visita Inicial`, `2. Alcance y Presupuesto`, `3. Contrato`, `4. Recepción` usando `permisosData.step4Pdf`). La primera visita es estrictamente exploratoria (conocer el espacio, medidas generales, ideas y dudas; estudios de especialidad solo en etapas posteriores si decide avanzar).
  - **CUANDO** `notasAlcance.length > 0`, renderizar `"Alcance Específico de Partidas (${isQuincho ? 'Quincho / Terraza' : 'Remodelación'}):"` avanzando cada viñeta con `doc.heightOfString(..., { width: 505, lineGap: 1 }) + 2`.
- **[EARS-020-07] Sección 4 — CTA Interactivo Cal.com y Código QR Vectorial (`api/_qrMatrix.js`):**
  - Renderizar `"4. Siguiente Paso — Visita Técnica en Terreno"` con botón cian `#00B4F0` y texto `#05080B` (`AGENDAR VISITA TÉCNICA A TERRENO`) y anotación nativa `doc.link(45, ctaY, 325, 32, calendarUrl)`, texto `"Consultas y coordinación directa a contacto@cuatropuntas.com"` y un **Código QR Vectorial** (`58 × 58 pt`, `#0E1A24`) trazado con rectángulos exactos desde `generateQrMatrix(calendarUrl)` en `api/_qrMatrix.js` (implementación pura JS sin dependencias externas, corrección de errores nivel `M`).

### 2.2. Correo Transaccional High-Ticket al Cliente (`generateEmailData` / `mailToClient`)

- **[EARS-020-08] Asunto Dinámico Sanitizado:** `mailToClient.subject` **DEBE** generarse con `sanitizeHeaderValue(\`📐 Diagnóstico y Presupuesto Preliminar: ${tipo} en ${cleanComuna} — Cuatropuntas\`, 180)`, adjuntando el PDF como `Cotizacion_Cuatropuntas_${firstName}_${tipo.replace(/\s+/g, '_')}.pdf`.
- **[EARS-020-09] Ficha Técnica HTML, Coherencia Comercial y Sanitización (`ex-Spec 029 / 035 / 031(ex-036) / 039`):**
  - Todo dato dinámico del usuario (`firstName`, `tipo`, `comunaHuman`, `espacios_remodelar`, `terminaciones`, `sistemaComercial`, `notas`) **DEBE** escaparse con `escapeHtml`.
  - La tabla `Ficha de Estimación Referencial` **DEBE** incluir:
    - Fila `Proyecto:`: `${safeTipo} (${areaNum} m²)` si `commercial.noPisos`; `Ampliación (${areaNum} m² - Ubicación: ${commercial.pisosComercial})` si `commercial.isAmpliacion`; `${safeTipo} (${areaNum} m² - ${commercial.pisosComercial})` en Casa Nueva.
    - Fila opcional `Recintos a remodelar:` cuando `espacios_remodelar` no esté vacío.
    - Fila `Sistema Constructivo:`: `${safeSistemaComercial} (${safeTerminaciones})`.
    - Filas `Sector de la obra:`, `Planos / Permiso DOM:` (`permisosData.label`) e `Inversión Estimada:` (`${minUF} a ${maxUF} UF (sin IVA)`).
    - Pie de tabla con `Alcance Municipal DOM: ${permisosData.notePdf}` y, solo si `factorComuna > 1`, la nota estimativa prudente sin anillos ni porcentajes.
  - **CUANDO** `solicitaVisita === true`, mostrar banner acento cian confirmando registro de la solicitud de visita técnica. **CUANDO** existan `notas`, mostrar caja `"Observaciones registradas en tu solicitud:"` escapada. **CUANDO** `notasAlcance.length > 0`, mostrar bloque `"Alcance Técnico de Partidas (${isQuincho ? 'Quincho / Terraza' : 'Remodelación'})"`.
  - **NUNCA** exponer `driveFolderUrl`, `folderId` ni rutas internas de Google Drive al cliente.
- **[EARS-020-10] Narrativa High-Ticket, FAQ y CTA Único Anti-Loop Día 0 (`ex-Spec 022`):**
  - El cuerpo HTML **DEBE** incluir:
    1. Validación inicial declarando ejecución **100% *in situ***.
    2. Bloque `Compromiso Cero Sobrecostos y Garantía Legal Art. 18 LGUC` (Contrato a Suma Alzada, 10 años estructura / 5 años instalaciones / 3 años terminaciones, Protocolo Transparente ante Imprevistos diferenciado).
    3. Cláusula honesta de capacidad operativa (`máximo de 3 a 4 faenas por mes`).
    4. Explicación realista de la **primera visita exploratoria en terreno** (conocer el espacio, revisar ideas o referentes, tomar medidas generales aproximadas y responder dudas iniciales; los estudios de especialidad e itemizado detallado se desarrollan posteriormente solo si decide avanzar). Si `solicitaVisita === false`, el tono abre relajado invitando a guardar la ficha o recalcular antes de agendar.
    5. **Único CTA comercial:** botón `Agendar Visita Técnica a Terreno` hacia `https://cal.com/cuatropuntas.com/visita-tecnica` con horario `Lunes a Viernes de 09:00 a 18:30 hrs`. Prohibido incluir `wa.me`, `"WhatsApp"` o teléfonos móviles.
    6. Bloque `Preguntas Frecuentes de Nuestros Clientes` (diagnóstico *in situ* sin prefabricados modulares, imprevistos, plazos orientativos diferenciados y subsidio MINVU DS1/DS49).

### 2.3. Notificaciones Internas Comerciales (`generateAdminEmailData` y Alerta WhatsApp Admin)

- **[EARS-020-11] Correo Interno al Administrador (`generateAdminEmailData` / `mailToAdmin` — ex-Spec 022 / 029 / 039):**
  - Destinado a `contacto@cuatropuntas.com` con copia adjunta `Copia_Cotizacion_${nombre}.pdf`.
  - `subject` sanitizado (máx. 220 chars): `${solicitaVisita ? '[VISITA TÉCNICA] ' : ''}NUEVA COTIZACIÓN WEB: ${cleanNombre} (${commercial.proyectoResumen} - ${minUF}-${maxUF} UF) [${permisosData.badgeShort}] - ${cleanComunaShort}`.
  - Tabla con todos los campos escapados (`escapeHtml`): `Nombre`, `Email`, `Teléfono`, `Proyecto: ${commercial.proyectoResumen}`, `Recintos Remodelar` (si aplica), `Terminaciones`, `Ubicación`, `Estado DOM / Planos: ${permisosData.adminBadge}`, `Rango UF`, `Observaciones Lead` (si aplica) y `Notas Alcance` (si aplica).
  - **CUANDO** `solicitaVisita === true`, incluir bloque `[SOLICITA VISITA TÉCNICA EN TERRENO]` con listado escapado de hasta 10 adjuntos declarados y botón `"Abrir Carpeta en Google Drive"` apuntando a `driveResult.folderUrl` (solo si aprueba `isSafeDriveUrl`), o aviso interno discreto ante degradación/ausencia de Drive.
  - Conservar íntegro el botón **1-Touch WhatsApp** (`ESCRIBIR A ${safeFirstName} POR WHATSAPP`) apuntando a `adminReplyWaUrl` (`https://wa.me/${formattedClientPhone}?text=...`), con saludo pre-redactado que cita `commercial.proyectoResumen` (sin `"1 piso"` en Quincho/Remodelación).
- **[EARS-020-12] Alerta WhatsApp Instantánea al Administrador (`56979092027`):**
  - **CUANDO** `process.env.WHATSAPP_TOKEN` esté presente, despachar mensaje vía Meta Graph API `v20.0` (`WHATSAPP_PHONE_NUMBER_ID || "1243578125508024"`) exclusivamente hacia `56979092027` con `AbortController` timeout de **`2000 ms`** (fail-safe).
  - Incluir encabezado `*NUEVA COTIZACIÓN WEB CUATROPUNTAS*` (+ ` [VISITA TÉCNICA]` si aplica), nombre neutralizado (`neutralizeWhatsAppText(nombre, 80)`), teléfono, email, `commercial.proyectoResumen`, sector, `permisosData.adminBadge`, rango UF, estado de visita técnica + conteo de adjuntos + `driveFolderUrl` seguro (si existe), notas neutralizadas/truncadas (`<= 350` caracteres) y enlace directo `https://wa.me/${formattedClientPhone}`.

---

## 3. Criterios de Aceptación Verificables

1. **Sintaxis Limpia:** `node -c api/quote.js && node -c api/_qrMatrix.js` finalizan con código `0`.
2. **Presentación High-Ticket y Anti-Loop Día 0 (`tests/quote-high-ticket-presentation.spec.js`):**
   - `mailToClient.subject` cumple el patrón `📐 Diagnóstico y Presupuesto Preliminar: {tipo} en {comuna} — Cuatropuntas`.
   - `mailToClient.html` contiene Suma Alzada, Art. 18 LGUC (10/5/3 años), cupos de 3 a 4 faenas/mes, primera visita exploratoria en terreno (sin sobreprometer especialistas ni estudios invasivos), CTA único a `https://cal.com/cuatropuntas.com/visita-tecnica` y **cero** menciones a `wa.me`, `whatsapp` o teléfonos móviles `+56 9...`.
   - El PDF generado tiene estrictamente **`pageCount === 1`** en las 4 tipologías, contiene `"Metodología de Ejecución en 4 Pasos"`, `"4. Siguiente Paso — Visita Técnica en Terreno"`, QR vectorial y **cero** teléfonos móviles o menciones a WhatsApp.
   - Las viñetas de la Sección 3 del PDF avanzan con espaciado dinámico (`heightOfString + 3`) sin solapamientos.
3. **Coherencia Comercial (`tests/spec-029-traduccion-humana-coherencia-comercial.spec.js`):** PDF, `mailToClient`, `mailToAdmin` y `adminReplyWaUrl` muestran `sistemaComercial`, suprimen `"1 piso"` en Quincho/Remodelación y despliegan `"Ubicación: 2º Piso (Sobreelevación)"` / `"1º Piso (Extensión)"` en Ampliación.
4. **Confidencialidad Territorial (`tests/spec-036-ocultar-anillos-publicos.spec.js`):** PDF y `mailToClient` incluyen la nota estimativa prudente únicamente cuando `factorComuna > 1`, sin porcentajes ni nombres de anillos, manteniendo `pageCount === 1`.
5. **Visita Técnica, Escaping y Aislamiento Drive (`tests/spec-039-cotizador-drive-visita.spec.js`):** `generateAdminEmailData` escapa payloads XSS, incluye `[VISITA TÉCNICA]` y `driveFolderUrl` solo para admin; `mailToClient` y el PDF jamás exponen `driveFolderUrl`, y el PDF excluye `notas` libres preservando `pageCount === 1`.
6. **Higiene SSOT:** Destino de alerta admin fijado únicamente en `56979092027`; cero apariciones del número purgado `63482439`.

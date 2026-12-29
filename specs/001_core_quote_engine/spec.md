# Feature Specification: 001 - Core Quote Engine (Motor Central de Cotizaciones)

- **Feature ID:** `001_core_quote_engine`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-29` (Casa Nueva Habitable `-4 UF/m²` en `AceroGalvanizado`/`SIP`, whitelist estricta HTTP 400 y alcance Nivel `Basico` Llave en Mano)
- **Metodología:** Spec-Driven Development (SDD) — Notación EARS
- **Specs absorbidas:** `013_remodeling_conditional_scope` (backend), `014_quincho_technical_scope` (backend), `029_traduccion_humana_coherencia_comercial` (incl. `029.1`, `029.2`), `029_3_anillos_logisticos_rm` (solo lógica interna privada)
- **Specs relacionadas (referencia cruzada):** `Spec 002` (frontend wizard), `Spec 020` (PDF, correos y alerta WhatsApp admin), `Spec 031 (incl. ex-036)` (confidencialidad pública de anillos logísticos RM), `Spec 035` (textos legales de alcance DOM y cláusula de exclusión), `Spec 038` (nurturing email y sincronización de estado por correo), `Spec 039` (visita técnica, Google Drive / Apps Script y rate-limit)
- **Archivos gobernados:** `api/quote.js`, `api/_botGuard.js`, `lib/leads-state.js` (contrato de persistencia de leads cotizados)
- **Suites de pruebas:** `tests/quote-engine.spec.js`, `tests/remodeling-scope.spec.js`, `tests/quincho-scope.spec.js`, `tests/spec-029-traduccion-humana-coherencia-comercial.spec.js` (más cobertura transversal en `tests/spec-035-alcance-dom-recepcion-final.spec.js`, `tests/spec-036-ocultar-anillos-publicos.spec.js`, `tests/spec-039-cotizador-drive-visita.spec.js`)

---

## Trazabilidad de Fusión

| Spec Fuente | Alcance Absorbido en Spec 001 | Reglas Obsoletas / Derogadas Purgadas |
| :--- | :--- | :--- |
| **`001` (Base)** | Motor paramétrico `calculateQuote`, compilación limpia Node 18+, validaciones HTTP, persistencia fail-safe en Google Sheets y respuesta JSON de `/api/quote`. | • Derogado el factor periférico `0.98` (reemplazado por `ANILLOS_RM`).<br>• Derogado el error HTTP 400 por teléfono inválido (en producción lo absorbe `_botGuard` con rechazo silencioso HTTP 200 anti-bot).<br>• Derogado el fallback a WhatsApp ante error 500 por falta de `ZOHO_PASS` (remite a `contacto@cuatropuntas.com`).<br>• Purgados el import dinámico de `_botGuard` y 7 variables sin uso en `quoteHandler` (`Spec 017`). |
| **`013`** | Análisis semántico `analyzeRemodelingSpaces`, partidas fijas para recintos húmedos puros (`75 / 110 / 185 UF`) y constantes `NOTA_ALCANCE_BANO` / `NOTA_ALCANCE_COCINA`. | • La capa UI (`#espacios-remodelar`, `#step3RemodelacionResumen`) vive en `Spec 002`; la presentación en PDF/Email vive en `Spec 020`.<br>• Precisado contra producción: los paquetes húmedos puros (`75 / 110 / 185 UF`) son valores fijos sin multiplicar por comuna ni terminaciones, aplicando únicamente el rango `-4% / +5%`. |
| **`014`** | Matriz de alcance base incluido vs. exclusiones taxativas para Quinchos y generación de las 2 cláusulas en `notasAlcance`. | • La tarjeta de Paso 3 (`#step3QuinchoResumen`) vive en `Spec 002`; el renderizado en PDF/Email vive en `Spec 020`. |
| **`029` (incl. `029.1`, `029.2`)** | Función pura `resolveCommercialLabels`, traducción de `sistemaComercial` por tipología, supresión de pisos en Quinchos/Remodelaciones, ubicación `1º Piso (Extensión)` / `2º Piso (Sobreelevación)` en Ampliación, factor Oriente `1.22`, factor `Idea` DOM `1.08` (Casa Nueva / Ampliación) y persistencia de `sistemaComercial` y `proyectoResumen` en `lib/leads-state.js`. | • Derogado el antiguo factor Oriente `1.05`.<br>• Derogada la mención en `029.2` al factor periférico `0.98`.<br>• Los cambios de labels en UI viven en `Spec 002`; la presentación en PDF/Email/Admin/WhatsApp vive en `Spec 020`. |
| **`029.3`** | Modelo interno confidencial `ANILLOS_RM` (5 Anillos Logísticos RM: `1.22 / 1.18 / 1.08 / 1.02 / 1.00`) y `getFactorComuna(comunaVal)`. | • **Derogado definitivamente `EARS-029.3-10`** (exposición pública de los 5 anillos en `llms.txt` y `llms-full.txt`), prohibido taxativamente por `Spec 031 (incl. ex-036)`. |
| **`2026-12-29` (Casa Habitable & Nivel Básico)** | `normalizarTerminaciones`, `validarTerminacionesPorCategoriaYSistema` (whitelist HTTP 400: `Habitable` solo en `Casa Nueva` × `AceroGalvanizado`/`SIP`), descuento `-4 UF/m²` (`15/17` 1 piso; `18/20` 2+ pisos), `notasAlcance` aisladas para `Casa Nueva` (`Habitable` + DOM y `Basico` pintura blanca). | — |

---

## 1. Resumen Ejecutivo y Alcance

Esta especificación gobierna el motor central de cotizaciones serverless (`api/quote.js`), el filtro anti-bot (`api/_botGuard.js`) y el contrato de persistencia de leads cotizados (`lib/leads-state.js`) de Constructora Cuatropuntas SpA.

Su alcance abarca:
1. Validación anti-bot, control de entrada HTTP y saneamiento de payloads en `POST /api/quote`.
2. Cálculo paramétrico oficial en UF netas (+IVA) para las 4 tipologías comerciales (**Casa Nueva**, **Ampliación / Segundo Piso**, **Quincho** y **Remodelación**), incluyendo análisis semántico de recintos húmedos/secos, pisos técnicos de respaldo, matriz privada de 5 Anillos RM y factores de tramitación DOM.
3. Capa centralizada de traducción comercial (`resolveCommercialLabels`) que mapea claves técnicas internas a nomenclatura humana coherente para todos los canales.
4. Orquestación serverless concurrente en dos etapas bajo el presupuesto de `< 10 s` de Vercel Hobby (Google Sheets fail-safe, Drive/Apps Script vía `Spec 039`, SMTP cliente/admin vía `Spec 020`, Redis/KV `leads-state.js` y alerta WhatsApp admin a `56979092027`).

---

## 2. Arquitectura y Contrato del Módulo (`api/quote.js`)

### 2.1. Exportaciones Oficiales

El módulo `api/quote.js` expone `quoteHandler` como exportación por defecto (`module.exports = quoteHandler`) y las siguientes funciones nombradas para reutilización interna y pruebas TDD sin efectos secundarios externos:

- `calculateQuote(params)`
- `resolveCommercialLabels(params)`
- `normalizarTerminaciones(raw)`
- `validarTerminacionesPorCategoriaYSistema(tipo, sistemaCanonico, terminacionesRaw)`
- `analyzeRemodelingSpaces(espaciosInput)`
- `getComunaLabel(comunaVal)`
- `getPermisosData(permisosKey, tipo)`
- `getFactorComuna(comunaVal)`
- `persistLeadToGoogleSheets(leadData)`
- `generatePdfBuffer(data)` *(especificado en `Spec 020`)*
- `generateEmailData(data)` *(especificado en `Spec 020`)*
- `generateAdminEmailData(data)` *(especificado en `Spec 020`)*

### 2.2. Matriz Interna Confidencial de 5 Anillos Logísticos RM (`ANILLOS_RM`)

> **CONFIDENCIALIDAD OBLIGATORIA:** Esta tabla es estrictamente **lógica interna privada de cálculo** en `api/quote.js`. Queda terminantemente prohibido exponer nombres de anillos, escalas comparativas o porcentajes territoriales en páginas web, correos, PDFs, respuestas MCP, catálogos LLM o prompts conversacionales (véase **`Spec 031 (incl. ex-036)`** para las reglas de ocultamiento público y **`Spec 020`** para la nota estimativa prudente cuando `factorComuna > 1`).

| Anillo Interno | Clasificación Privada | Factor | Comunas / Claves Normalizadas (minúsculas sin diacríticos) |
| :--- | :--- | :---: | :--- |
| **Anillo 5** | Sector Oriente | `1.22` | `las condes`, `vitacura`, `lo barnechea`, `la reina`, `providencia` (y clave heredada exacta `tier1`) |
| **Anillo 4** | Chicureo / Colina | `1.18` | `colina`, `chicureo`, `piedra roja`, `chamisero` |
| **Anillo 3** | Cordón Lejano RM | `1.08` | `buin`, `paine`, `calera de tango`, `talagante`, `penaflor`, `isla de maipo`, `el monte`, `padre hurtado`, `melipilla`, `curacavi`, `lampa`, `tiltil` |
| **Anillo 2** | Colindante Base | `1.02` | `pirque` |
| **Anillo 1** | Base Local y Santiago Urbano (fallback) | `1.00` | `puente alto`, `la florida` y cualquier otra comuna RM o entrada vacía |

---

## 3. Requisitos Funcionales y No Funcionales (Notación EARS)

### 3.1. Higiene, Seguridad y Canales SSOT (Ubiquitous)

- **[EARS-001-01] Compilación e Imports Estáticos:** `api/quote.js` y `api/_botGuard.js` **DEBEN** compilar sin errores en Node.js 18+ (`node -c` sale con código `0`). Todas las dependencias (`crypto`, `nodemailer`, `pdfkit`, `_botGuard`, `_qrMatrix`, `leads-state`, `drive-storage`) **DEBEN** importarse en el ámbito superior del módulo (`top-level scope`), sin variables desestructuradas sin uso en `quoteHandler`.
- **[EARS-001-02] Seguridad de Credenciales:** Queda estrictamente PROHIBIDO almacenar contraseñas, tokens o secretos en texto plano; todo servicio externo **DEBE** leerse exclusivamente desde `process.env.*` (`ZOHO_USER`, `ZOHO_PASS`, `GOOGLE_SHEETS_WEBHOOK_URL`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, variables Drive de `Spec 039` y KV/Redis).
- **[EARS-001-03] Canales Oficiales SSOT:** El motor **DEBE** utilizar como URL canónica de agendamiento `https://cal.com/cuatropuntas.com/visita-tecnica`, como correo institucional `contacto@cuatropuntas.com` y como destino único de alertas WhatsApp al administrador `56979092027` (`+56 9 7909 2027`). El teléfono oficial de captura/prospección es `+56 9 2738 4075` (`56927384075`), estando terminantemente prohibido cualquier uso del número purgado `63482439`.

### 3.2. Compuerta HTTP, Anti-Bot y Validación de Entrada

- **[EARS-001-04] Control CORS y Métodos HTTP:** `api/quote.js` **DEBE** emitir cabeceras CORS en toda solicitud, responder HTTP `200` vacío ante preflight `OPTIONS` y rechazar cualquier método distinto de `POST` con HTTP `405` `{ error: 'Method Not Allowed' }`.
- **[EARS-001-05] Filtrado Anti-Bot Silencioso (`api/_botGuard.js`):** **CUANDO** se reciba un `POST /api/quote`, el sistema **DEBE** evaluar primero `isBotSubmission(req.body)` validando:
  1. Honeypots (`website_url`, `_hp_check`).
  2. Velocidad mínima de envío (`_ts` numérico con transcurso `< 1500 ms`).
  3. Token de interacción cliente (`_token` en Base64 debe decodificar incluyendo `_cuatropuntas_human`).
  4. Heurística de nombre (`validateName`: 2 a 80 caracteres, sin dígitos ni símbolos prohibidos, sin camelCase interno salvo prefijos `Mc`/`Mac`/`O'`, sin palabras `> 14` caracteres, sin `>= 5` consonantes consecutivas y proporción de vocales `>= 0.18` en palabras de 6+ letras).
  5. Validación de email (`validateEmail`: formato RFC `<= 100` caracteres, anti Gmail dot-trick `> 3` puntos, sin puntos consecutivos `..`).
  6. Validación de teléfono (`validatePhone`: 8 a 12 dígitos limpios, rechazo de patrones repetitivos/`123456789`/`987654321`, validación de dígito inicial chileno `2–9` en números locales de 9 dígitos).
  - **SI** `isBotSubmission` retorna `{ isBot: true }` (incluyendo teléfono inválido/falso, honeypot activado o patrones fraudulentos), **ENTONCES** el sistema **DEBE** registrar el bloqueo en logs y responder silenciosamente **HTTP 200** `{ success: true, message: 'Cotización generada y enviada correctamente' }` sin persistir leads ni despachar correos.
- **[EARS-001-06] Validación Estricta de Campos y Rangos (HTTP 400):** **CUANDO** una solicitud supere `_botGuard`:
  - **SI** falta algún campo obligatorio (`tipo`, `sistema`, `area`, `pisos`, `terminaciones`, `comuna`, `nombre`, `email`, `telefono`), **ENTONCES** retornar **HTTP 400** `{ error: 'Faltan campos obligatorios en el formulario.' }`.
  - **SI** `solicitaVisita === true` y `attachmentsMeta` contiene archivos inválidos según `validateAttachmentMetadata` (`Spec 039`), **ENTONCES** retornar **HTTP 400** con el detalle del error de validación.
  - **SI** `areaNum` es `NaN`, menor a `minAllowedArea` (`3` para Remodelación; `10` para Casa Nueva, Ampliación y Quincho) o mayor a `5000`, **ENTONCES** retornar **HTTP 400** indicando el rango permitido (`minAllowedArea` a `5000 m²`).
  - **SI** `pisosNum` es `NaN`, `< 1` o `> 4`, **ENTONCES** retornar **HTTP 400** `{ error: 'El número de pisos debe estar entre 1 y 4.' }`.
  - **SI** `email` no cumple el patrón RFC básico o supera `100` caracteres, **ENTONCES** retornar **HTTP 400** `{ error: 'El formato de correo electrónico no es válido.' }`.
- **[EARS-001-07] Error de Configuración SMTP (`ZOHO_PASS`):** **SI** `process.env.ZOHO_PASS` no está configurada, **ENTONCES** el sistema **DEBE** registrar un error crítico en servidor y devolver **HTTP 500** `{ error: 'Error en el servidor de correo. Por favor escríbenos a contacto@cuatropuntas.com o intenta nuevamente más tarde.' }` sin exponer secretos ni derivar a WhatsApp.

### 3.3. Motor de Cálculo Paramétrico (`calculateQuote`)

- **[EARS-001-08] Matriz Base Oficial (UF/m² Netas +IVA):** `calculateQuote` **DEBE** asignar `baseUFm2` según tipología y sistema (clave canónica `AceroGalvanizado`, aceptando aliases legacy silenciosos en entrada):
  - **Casas Nuevas (1 Piso):** `AceroGalvanizado = 19` | `SIP = 21` | `Mixto = 23` | `Albanileria` (otros) = `25`.
  - **Ampliaciones / Segundos Pisos (o `pisosNum >= 2`):** `AceroGalvanizado = 22` | `SIP = 24` | `Mixto = 25` | `Albanileria` (otros) = `27`.
  - **Quinchos (2 tarifas, 3 materialidades — `EARS-031-09`):** `Madera = 12` | `AceroGalvanizado = 12` | `Albanileria` (y cualquier otra materialidad legacy) = `15`. **NO EXISTE** tarifa en Panel SIP para quinchos. `Madera` solo es válida en esta tipología: `/api/quote` responde `400` y MCP la rechaza en cualquier otra categoría.
  - **Remodelaciones:** `AceroGalvanizado = 11` | `Albanileria` / otros sólidos = `13`.
  - **Catálogo cerrado de sistemas:** el motor **NO DEBE** reconocer materiales fuera de `Madera` (solo Quinchos), `AceroGalvanizado`, `SIP`, `Albanileria` y `Mixto`; el antiguo alias de panel alternativo queda retirado del catálogo comercial.
- **[EARS-001-09] Multiplicadores de Escala, Casa Habitable y Terminaciones:**
  - El motor **DEBE** validar `tipo × sistema × terminaciones` mediante `validarTerminacionesPorCategoriaYSistema` antes de generar PDF o despachar correos.
  - **Casa Habitable (`terminacionesNorm === 'Habitable'`):** **EXCLUSIVO** de `Casa Nueva` en `AceroGalvanizado` o `SIP` (`isCasaHabitable = true`). Cualquier otra combinación (`Albanileria`, `Ampliacion`, `Quincho`, `Remodelacion`) **DEBE** rechazarse con **HTTP 400**. Cuando `isCasaHabitable === true`, `baseUFm2` **DEBE** descontar `4 UF/m²` (1 piso: `15` / `17`; 2+ pisos: `18` / `20`) e inyectar 2 `notasAlcance` (alcance solo piso cerámica nacional + requisitos DOM y recursos propios vs. banco/subsidio).
  - **Nivel `Basico` Llave en Mano:** Mantiene tarifa base Llave en Mano (`19 / 21 / 25` en 1 piso; `22 / 24 / 27` en 2+ pisos/ampliación; multiplicador `1.0`). En `Casa Nueva` y `Ampliacion` inyecta nota aclarando terminaciones en pintura blanca general (color a elección solo en habitación principal y comedor/sala).
  - El motor **DEBE** calcular `multiplicador` partiendo en `1.0`, sumando `+0.08` cuando `areaNum < 40` y sumando `+0.10` cuando `terminacionesNorm === 'Premium'` (aditivo).
- **[EARS-001-10] Factor Territorial Interno (`getFactorComuna` — ex-Spec 029.2 / 029.3):**
  - **CUANDO** `comunaVal` sea vacía, `null` o `undefined`, `getFactorComuna` **DEBE** retornar `1.00`.
  - **CUANDO** reciba texto, **DEBE** normalizarlo a minúsculas sin diacríticos (`NFD`) y evaluar en orden la tabla privada `ANILLOS_RM` (§2.2): Anillo 5 (`1.22`, incl. `'tier1'`), Anillo 4 (`1.18`), Anillo 3 (`1.08`), Anillo 2 (`1.02`) y Anillo 1 fallback (`1.00`). El antiguo factor periférico `0.98` y el antiguo factor Oriente `1.05` quedan permanentemente eliminados.
- **[EARS-001-11] Factor y Metadatos de Permisos DOM (`getPermisosData` — ex-Spec 029.2 y ref. Spec 035):**
  - `PermisoAprobado`: factor `0.94` (`-6%`), `adminBadge: 'PERMISO DOM APROBADO (Listo para inicio inmediato)'`.
  - `ArquitectoPropio`: factor `0.94` (`-6%`), `adminBadge: 'ARQUITECTO PROPIO (Solo requiere Construcción)'`.
  - `Planos`: factor `0.97` (`-3%`), `adminBadge: 'PLANOS LISTOS (Falta cálculo y trámite DOM)'`.
  - `Idea` (o valor por defecto):
    - En `Casa Nueva` o `Ampliación`: factor `1.08` (`+8%`) y `adminBadge: 'PROYECTO COMPLETO (Diseño + DOM + Construcción)'`.
    - En `Quincho` o `Remodelacion`: factor `1.00`, `badgeShort: 'Eval. en Terreno'` y `adminBadge: 'Evaluación de Factibilidad y Diseño en Terreno (Permiso municipal opcional según evaluación)'`.
  - Los textos legales de `label`, `badgePdf`, `gestionPdf`, `step4Pdf` y `notePdf` (ciclo completo hasta **Certificado de Recepción Final Definitiva**, modalidad solo ejecución en `-6%` y **cláusula taxativa de exclusión** por obras anexas o preexistencias sin regularizar) se rigen por **`Spec 035`**.
- **[EARS-001-12] Fórmula General y Rango Comercial:** El motor **DEBE** calcular `costoM2Final = baseUFm2 * multiplicador * factorComuna * factorPermisos` y `totalEstimado = costoM2Final * areaNum` (salvo anulación por remodelación húmeda pura o piso técnico de recinto pequeño). El rango comercial **DEBE** calcularse como `minUF_raw = Math.round(totalEstimado * 0.96)` (`-4%`) y `maxUF_raw = Math.round(totalEstimado * 1.05)` (`+5%`), formateados con `Intl.NumberFormat('es-CL')` (`minUF`, `maxUF`).

### 3.4. Reglas Específicas de Remodelación (`ex-Spec 013`) y Quinchos (`ex-Spec 014`)

- **[EARS-001-13] Análisis Semántico de Recintos (`analyzeRemodelingSpaces` — ex-Spec 013):** **CUANDO** `tipo` corresponda a Remodelación, el motor **DEBE** normalizar `espacios_remodelar` (o `espacios`) a minúsculas sin tildes y clasificar:
  - `hasBano`: coincidencia con `\b(bano|banos|toilet|wc|ducha|duchas|sanitario)\b` o `/(baño|baños)/i`.
  - `hasCocina`: coincidencia con `\b(cocina|cocinas|kitchen|kitchenette)\b`.
  - `hasSeco`: coincidencia con `\b(living|comedor|dormitorio|dormitorios|pieza|piezas|habitacion|habitaciones|estar|sala|pasillo|terraza|quincho|escritorio|oficina|bodega|mansarda|acceso|hall|recibidor|casa|departamento|depto)\b`.
  - `isHumedoPuro = (hasBano || hasCocina) && !hasSeco`, determinando `tipoHumedo` en `'Baño'`, `'Cocina'` o `'Baño y Cocina'`.
  - Inyectar en `notasAlcance` la constante `NOTA_ALCANCE_BANO` cuando `hasBano === true` (artefactos estándar, exclusión de showerdoor de cristal templado, vanitorios en cuarzo y artefactos suspendidos) y `NOTA_ALCANCE_COCINA` cuando `hasCocina === true` (melamina 15 mm, cubierta postformada, exclusión taxativa de electrodomésticos/línea blanca, cubiertas de cuarzo/granito y herrajes especiales).
- **[EARS-001-14] Tarifado Híbrido de Remodelaciones (Húmedos Puros vs. Mixtos/Secos — ex-Spec 013 + 001):**
  - **CUANDO** `isRemodelacion && spacesAnalysis.isHumedoPuro`: el sistema **DEBE** asignar el paquete fijo oficial **sin multiplicar por comuna ni terminaciones**:
    - Solo Baño → `totalEstimado = 75` UF (rango `-4% / +5%`: `72` a `79` UF).
    - Solo Cocina → `totalEstimado = 110` UF (rango `-4% / +5%`: `106` a `116` UF).
    - Baño y Cocina → `totalEstimado = 185` UF (rango `-4% / +5%`: `178` a `194` UF).
  - **CUANDO** `isRemodelacion && !spacesAnalysis.isHumedoPuro` (remodelaciones mixtas, recintos secos o `espacios_remodelar` vacío en modo retrocompatible sin error 400): el sistema **DEBE** calcular por m² (`11` o `13 UF/m²`) y aplicar como fallback los pisos técnicos mínimos:
    - Si `areaNum <= 8`: `baseRecinto = (AceroGalvanizado ? 60 : 70) * (Premium ? 1.18 : Basico ? 0.90 : 1.0)` y `totalEstimado = Math.max(totalEstimado, baseRecinto * factorComuna * factorPermisos)`.
    - Si `8 < areaNum < 20`: `baseRecinto = (AceroGalvanizado ? 85 : 98) * (Premium ? 1.18 : Basico ? 0.90 : 1.0)` y `totalEstimado = Math.max(totalEstimado, baseRecinto * factorComuna * factorPermisos)`.
- **[EARS-001-15] Alcance Técnico y Exclusiones de Quinchos (`ex-Spec 014`):** **CUANDO** `isQuincho === true`, `calculateQuote` **DEBE** inyectar en `notasAlcance` exactamente 2 cláusulas técnicas oficiales:
  1. *Quincho Base Incluye:* cobertizo o techumbre (madera o acero según diseño), radier de hormigón afinado, parrilla tradicional en obra revestida en ladrillos refractarios con mecanismo elevable y manivela frontal, campana de hojalatería con ducto de tiraje y mesón de apoyo lateral básico.
  2. *Partidas Adicionales (Exclusiones taxativas a presupuestar en terreno tras visita técnica):* no contempla conexiones sanitarias (empalme de agua potable, grifería, lavacopas ni canalización de desagües a alcantarillado), canalización eléctrica desde tablero general o iluminación decorativa, muebles cerrados bajo mesón (puertas de madera o cajoneras) ni cubiertas en piedra natural (granito, mármol o cuarzo).

### 3.5. Traducción Semántica y Coherencia Comercial (`resolveCommercialLabels` — ex-Spec 029 y 029.1)

- **[EARS-001-16] Mapeo Comercial de `tipo` y `sistema`:** `resolveCommercialLabels` **DEBE** traducir `tipo` a `tipoComercial` (`'Quincho'`, `'Remodelación'`, `'Ampliación'`, `'Casa Nueva'`) y `sistema` a `sistemaComercial` según la tipología:
  - **Quincho (fidelidad literal 1:1, `AGENTS.md` §7):** `Madera` → `"Madera"` | `AceroGalvanizado` → `"Acero Galvanizado"` | `Albanileria` y cualquier materialidad legacy → `"Albañilería / Acero Estructural"`.
  - **Remodelación:** `AceroGalvanizado` → `"Intervención en Tabiquería Liviana"` | `Albanileria` → `"Intervención en Muros Sólidos / Albañilería"` | `SIP` → `"Intervención Mixta"`.
  - **Casa Nueva / Ampliación:** `AceroGalvanizado` → `"Acero Galvanizado Estructural"` | `SIP` → `"Panel SIP Termoacústico"` | `Albanileria` → `"Albañilería Tradicional / Hormigón"` | `Mixto` → `"Construcción Mixta"`.
  - Si el valor recibido no coincide con ninguna clave interna, **DEBE** preservarse de forma segura sin perder información.
- **[EARS-001-17] Pisos, Ubicación en Ampliación y `proyectoResumen`:**
  - En **Quincho** y **Remodelación**: `noPisos = true`, `pisosComercial = null` y queda PROHIBIDO concatenar `"1 piso"` o `"X pisos"`.
    - Quincho: `"Quincho (${areaNum} m² · ${sistemaComercial})"`.
    - Remodelación con recintos: `"Remodelación: ${recintos} (${areaNum} m² · ${sistemaComercial})"`; sin recintos: `"Remodelación (${areaNum} m² · ${sistemaComercial})"`.
  - En **Ampliación** (`ex-Spec 029.1`):
    - Si `pisosNum === 2`: `pisosComercial = "2º Piso (Sobreelevación)"` y `proyectoResumen = "Ampliación en 2º Piso / Sobreelevación (${areaNum} m² · ${sistemaComercial})"`.
    - Si `pisosNum !== 2`: `pisosComercial = "1º Piso (Extensión)"` y `proyectoResumen = "Ampliación en 1º Piso (${areaNum} m² · ${sistemaComercial})"`.
  - En **Casa Nueva**: `pisosComercial = "${pisosNum} ${pisosNum > 1 ? 'pisos' : 'piso'}"` y `proyectoResumen = "Casa Nueva (${areaNum} m², ${pisosComercial}, ${sistemaComercial})"`.

### 3.6. Orquestación Serverless Concurrente, Persistencia y Respuesta JSON

- **[EARS-001-18] Presupuesto de Latencia `< 10 s` (Vercel Hobby) — Etapa 1 Concurrente:** Tras generar en memoria el `pdfBuffer` y `emailData` (`Spec 020`) y evaluar el rate-limit de Drive cuando `solicitaVisita === true` (`Spec 039`), el manejador **DEBE** ejecutar concurrentemente vía `Promise.allSettled`:
  1. `persistLeadToGoogleSheets(...)` con timeout `AbortController` de **`2500 ms`**, enviando `tipoComercial`, `sistemaComercial`, `espacios_remodelar`, `estado_dom`, `rango_uf_estimado`, `total_estimado_uf` y metadatos de origen. **SI** falta `GOOGLE_SHEETS_WEBHOOK_URL`, hay error HTTP o timeout, **ENTONCES** registrar advertencia en logs y continuar sin abortar la cotización (fail-safe).
  2. `initDriveFolderAndPdf(...)` si `solicitaVisita === true` y no aplica rate-limit (`timeoutMs: 4000`, `budgetDeadlineMs: startTimeMs + 5500`; regido por **`Spec 039`**).
  3. Despacho SMTP de `mailToClient` vía Nodemailer (`smtp.zoho.com:465`, `secure: true`). Si este envío falla, el manejador **DEBE** abortar con HTTP `500`.
- **[EARS-001-19] Etapa 2 Concurrente, Máquina de Estados (`lib/leads-state.js`) y Alerta WhatsApp:** Tras completarse la Etapa 1, el manejador **DEBE** ejecutar concurrentemente vía `Promise.allSettled`:
  1. Despacho SMTP de `mailToAdmin` hacia `contacto@cuatropuntas.com` (`Spec 020`). Si falla, abortar con HTTP `500`.
  2. Persistencia en `lib/leads-state.js`: hidratar `existingPhoneLead` con `bypassCache: true`, preservar `estado: 'VISITA_AGENDADA'` si el lead ya había agendado (o fijar `'COTIZADO'`), guardar mediante `setLeadState` + `flushLeadState` los campos `name`, `email`, `estado`, `hasQuoted: true`, `quotedAt`, `initialEmailSent: true`, `tipo`, `areaNum`, `comunaHuman`, `sistema`, `sistemaComercial`, `proyectoResumen`, `minUF`, `maxUF`, `permisos: permisosData.adminBadge`, `permisosKey`, `solicitaVisita`, `notas`, `driveFolderId`, `driveFolderUrl` y `declaredAttachments`, y sincronizar `syncEmailLeadByEmail` si existe email válido (`Spec 038`). Ante error KV/Redis, registrar advertencia sin abortar el HTTP `200`.
  3. Alerta WhatsApp Meta Graph API (`v20.0`) hacia `56979092027` con `AbortController` timeout de **`2000 ms`** (`Spec 020`), omitida silenciosamente si falta `WHATSAPP_TOKEN` y fail-safe ante fallo de red.
- **[EARS-001-20] Contrato de Respuesta HTTP `200`:** Al finalizar, `POST /api/quote` **DEBE** responder HTTP `200` con JSON:
  ```json
  {
    "success": true,
    "message": "Cotización generada y enviada correctamente",
    "calendarUrl": "https://cal.com/cuatropuntas.com/visita-tecnica",
    "totalEstimado": 2503.44,
    "minUF": "2.403",
    "maxUF": "2.629",
    "isHumedoPuro": false,
    "tipoHumedo": null,
    "notasAlcance": [],
    "solicitaVisita": false,
    "driveUpload": { "enabled": false }
  }
  ```
  El campo `driveUpload` solo incluirá `scriptUrl`, `folderId` y `uploadTicket` cuando `solicitaVisita === true` y existan adjuntos declarados válidos (`Spec 039`), sin exponer jamás `driveFolderUrl` ni secretos internos.

---

## 4. Criterios de Aceptación Verificables

1. **Sintaxis Limpia:** `node -c api/quote.js && node -c api/_botGuard.js && node -c lib/leads-state.js` finalizan con código `0`.
2. **Matriz y 5 Anillos RM (`tests/quote-engine.spec.js`):**
   - `getFactorComuna` retorna exactamente `1.22` (Anillo 5), `1.18` (Anillo 4), `1.08` (Anillo 3), `1.02` (Anillo 2) y `1.00` (Anillo 1/fallback), sin rastro de `0.98` ni `1.05`.
   - `Casa Nueva` 100 m², `AceroGalvanizado`, `Estandar`, `Idea` (`1.08`) produce `totalEstimado`: `2503.44 UF` en `Las Condes`, `2421.36 UF` en `Colina (Chicureo)`, `2216.16 UF` en `Buin`, `2093.04 UF` en `Pirque` y `2052.00 UF` en `Puente Alto`.
   - `POST /api/quote` responde HTTP `400` para área fuera de `[minAllowedArea, 5000]`, pisos fuera de `[1, 4]` o email inválido, y HTTP `200` silencioso ante envíos bloqueados por `_botGuard` (honeypots, velocidad `<1.5s`, teléfono inválido).
3. **Remodelaciones Condicionales (`tests/remodeling-scope.spec.js`):**
   - Húmedos puros (`Baño`, `Cocina`, `Baño y Cocina`) producen `75 UF`, `110 UF` y `185 UF` fijos (rango `-4% / +5%`) con sus `notasAlcance` correspondientes.
   - Mixtos/secos (ej. 40 m² `"Comedor y baño"`) calculan por m² (`440 UF` en Acero Galvanizado base) inyectando `NOTA_ALCANCE_BANO`; `espacios_remodelar` vacío mantiene pisos `<8 m²` (`60/70 UF`) y `<20 m²` (`85/98 UF`) sin error `400`.
4. **Quinchos (`tests/quincho-scope.spec.js`):** `calculateQuote({ tipo: 'Quincho', area: 25, sistema: 'AceroGalvanizado' })` retorna exactamente 2 cláusulas en `notasAlcance` (base incluido y exclusiones taxativas).
5. **Traducción Comercial y Persistencia (`tests/spec-029-traduccion-humana-coherencia-comercial.spec.js`):** `resolveCommercialLabels` suprime `"1 piso"` en Quincho/Remodelación, despliega `"2º Piso (Sobreelevación)"` / `"1º Piso (Extensión)"` en Ampliación, desescala `Idea` DOM en Quincho/Remodelación y persiste `sistemaComercial` en `lib/leads-state.js`.
6. **Higiene SSOT:** Cero apariciones del número purgado `63482439` en `api/quote.js`, `api/_botGuard.js` y `lib/leads-state.js`; confidencialidad de anillos validada en `tests/spec-036-ocultar-anillos-publicos.spec.js`.

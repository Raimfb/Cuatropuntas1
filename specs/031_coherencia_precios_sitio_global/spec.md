# Especificación de Requerimientos: Spec 031 - Coherencia Global de Precios (+IVA), Gestión DOM y Reserva Interna Territorial

**Feature ID:** `031_coherencia_precios_sitio_global`  
**Estado:** IMPLEMENTED  
**Última consolidación:** 2026-12-29 (sincronización SSOT de Casa Nueva Habitable `15/17 UF/m²` y Nivel Básico en MCP, Markdown, `llms*.txt`, `agent-skills`, prompts IA y `seo-geo-guardian.js`)  
**Specs absorbidas:** `031_coherencia_precios_sitio_global` + `036_ocultar_anillos_logisticos_publicos` (100% absorbida)  
**Suites de pruebas:** `tests/spec-031-coherencia-precios-global.spec.js`, `tests/spec-036-ocultar-anillos-publicos.spec.js`  
**Archivos gobernados:** `api/mcp.js`, `api/markdown.js`, `api/quote.js` (reserva `getFactorComuna` y nota condicional PDF/email), `lib/whatsapp-ai.js`, `api/chat.js`, `lib/agent-consultor.js`, `public/index.html`, `public/precios.html`, `public/politicas.html`, `public/servicios/casas-nuevas.html`, `public/servicios/segundos-pisos.html`, `public/servicios/quinchos.html`, `public/servicios/remodelaciones.html`, `public/subsidio-minvu-sitio-propio.html`, `public/llms.txt`, `public/llms-full.txt`, `public/.well-known/agent-skills/cotizar-proyecto/SKILL.md`, `public/.well-known/agent-skills/index.json`, `scripts/build-lead-magnets.js` (`public/guias/*.pdf`), `scripts/auto-curate-and-publish.js`  
**Metodología:** Spec-Driven Development (SDD) / EARS  
**Relación:** Consolidación comercial global de [`AGENTS.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/AGENTS.md) (§3), `Spec 007 (ex-011)`, `Spec 035` y `Spec 037 (ex-015)` fuera de `public/blog/`

---

## Trazabilidad de Fusión y Reconciliación Crítica (`031` + `036`)

| Spec Fuente | Estado de Absorción | Requisitos Vigentes Preservados | Reglas Obsoletas Purgadas / Derogadas |
| :--- | :--- | :--- | :--- |
| **`031_coherencia_precios_sitio_global`** | Base consolidada (reconciliada con `036`) | Matriz base SSOT neta `+IVA` en todo el sitio y agentes, sincronización de `api/mcp.js` (eliminación definitiva de `13.5`/`15.5`), WebMCP en `precios.html` (`quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }`, `remodelacion.sip: 13`), factor baja escala `<40 m²: +8%`, factores DOM (`+8%` / `-3%` / `-6%`), hash SHA-256 sincronizado en `public/.well-known/agent-skills/index.json` y guardrails `EARS-031-08` (actualizado 2026-12-11: Acero Galvanizado en reemplazo de marca registrada). | • **DEROGADO Y PURGADO por `036`:** toda exigencia original de `031` de exponer públicamente los *"5 Anillos Logísticos RM"*, *"Base Anillo 1"*, *"Base Local"*, *"Cordón Lejano"* o porcentajes territoriales (`+2%`, `+8%` territorial, `+18%`, `+22%`, `x1.22`, `x1.18`, `x1.02`) en HTML, JSON-LD, WebMCP, `api/mcp.js` (`describeAnilloRM`), `api/markdown.js`, `llms*.txt`, prompts IA, `SKILL.md`, curador de blog y guías PDF.<br>• **DEROGADA por `036`:** la tarjeta *"Accesibilidad de la faena"* en `#factores` de `public/precios.html` (eliminada íntegramente; `#factores` conserva exactamente **4 tarjetas**: Permisos DOM, Zonas húmedas, Terminaciones, Superficie). |
| **`036_ocultar_anillos_logisticos_publicos`** | Absorbida (100%) — **prevalece en capa territorial** | Conservación estrictamente privada de `getFactorComuna()` en `api/quote.js` y `api/mcp.js` (`REQ-036.1`), nota estimativa prudente condicional en PDF (1 pág. Letter) y email cuando `factorComuna > 1` (`REQ-036.2`), eliminación de tarjeta *"Accesibilidad de la faena"* (`REQ-036.3`), purga total en web/JSON-LD/WebMCP/PDFs (`REQ-036.4`) y en canales IA/agénticos/MCP/curador (`REQ-036.5`). | Ninguna (prevalece integralmente sobre la capa de exposición territorial original de `031`). |

---

## 1. Resumen Ejecutivo y Objetivo Comercial

Esta especificación consolida dos reglas inseparables en toda la capa pública y agéntica fuera de `public/blog/`:

1. **Coherencia Total de Precios Base `+IVA`, Escala y DOM (`031`):** Todas las páginas comerciales, APIs (`api/mcp.js`, `api/markdown.js`), herramientas WebMCP, prompts conversacionales (`lib/whatsapp-ai.js`, `api/chat.js`, `lib/agent-consultor.js`), archivos agénticos (`llms.txt`, `llms-full.txt`, `cotizar-proyecto/SKILL.md` + digest SHA-256 en `index.json`), guías PDF descargables y el curador automático deben operar con una única matriz de tarifas netas `+IVA`, eliminando referencias obsoletas (`13.5`/`15.5` en MCP, descalibración de tarifas en WebMCP, y el residuo *"hay zonas donde el costo es más accesible"* en `/precios`).
2. **Reserva Interna Territorial y Nota Estimativa Prudente (`036`):** Por decisión del mandante, la calibración territorial por comuna (`getFactorComuna` en `api/quote.js` y `api/mcp.js`) **se conserva estrictamente como lógica interna de cálculo** y queda **totalmente prohibido** exponer nombres de anillos (`Anillo 1`–`5`, `5 Anillos`, `Base Anillo 1`, `Base Local`, `Cordón Lejano`) o porcentajes territoriales (`+2%`, `+8%` territorial, `+18%`, `+22%`) en cualquier superficie externa. En cotizaciones con `factorComuna > 1`, el PDF, el correo y `api/mcp.js` entregan únicamente una **nota estimativa prudente** referida al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago, sin porcentajes ni comparaciones entre comunas.

---

## 2. Única Fuente de Verdad (SSOT) Aplicable

| Dimensión | Parámetros Oficiales SSOT | Visibilidad Pública |
| :--- | :--- | :--- |
| **Tarifas Base (UF/m² Netas `+IVA`)** | • **Casas Nuevas (1 Piso):** Acero Galvanizado `19` \| Panel SIP `21` \| Albañilería `25` *(Nivel `Basico` mantiene tarifa Llave en Mano con pintura blanca; color solo hab. principal y comedor/sala)*<br>• **Casa Nueva Habitable (Sin terminaciones finas · solo piso cerámica · `-4 UF/m²`):** 1 piso `15` Acero Galvanizado / `17` Panel SIP; 2+ pisos `18` / `20` *(exclusivo Casa Nueva sin Albañilería)*<br>• **Segundos Pisos y Ampliaciones:** Acero Galvanizado `22` \| Panel SIP `24` \| Albañilería `27`<br>• **Quinchos:** Madera o Acero Galvanizado `12` \| Albañilería / Acero Estructural `15` — **sin Panel SIP** (decisión comercial 2026-12-04)<br>• **Remodelaciones (`>25 m²`):** Ligera Acero Galvanizado `11` \| Sólida Albañilería `13`<br>• **Recintos Húmedos Puros:** Baño Completo `65–95 UF` (motor `75 UF`) \| Cocina Integral `90–160 UF` (motor `110 UF`) \| Ambos `185 UF` | **Pública** (siempre expresada como valores netos `+IVA`). |
| **Planos y Permisos DOM** *(ver ciclo completo y exclusiones en `Spec 035`)* | • **Etapa `Idea` (desde cero: diseño, cálculo y DOM):** `1.08` (`+8%`) en `Casa Nueva` y `Ampliación`; `1.00` (`0%`, evaluación técnica en terreno) en `Quincho` y `Remodelación`<br>• **Planos listos (`Planos`):** `0.97` (`-3%`)<br>• **Permiso aprobado / Arquitecto propio:** `0.94` (`-6%`) | **Pública**. |
| **Escala y Terminaciones** | • Superficie `<40 m²`: `+8%` \| Terminaciones `Premium`: `+10%` | **Pública**. |
| **Calibración Territorial RM (`getFactorComuna`)** | Factores internos conservados en `api/quote.js` y `api/mcp.js`: `1.22` (Las Condes, Vitacura, Lo Barnechea, La Reina, Providencia), `1.18` (Colina, Chicureo, Piedra Roja, Chamisero), `1.08` (Buin, Paine, Calera de Tango, Talagante, Peñaflor, Isla de Maipo, El Monte, Padre Hurtado, Melipilla, Curacaví, Lampa, Tiltil), `1.02` (Pirque), `1.00` (Puente Alto, La Florida y resto urbano RM). | **ESTRICTAMENTE INTERNA / PRIVADA** (prohibido exponer etiquetas de anillos o `%` territoriales en cualquier canal público o conversacional). |

---

## 3. Requerimientos Funcionales en Notación EARS

### 3.1. Coherencia Global de Precios, DOM y Agentes (`031` reconciliada con `036`)

- **[EARS-031-01] Sincronización SSOT del Servidor MCP (`api/mcp.js`):**  
  **Cuando** se consulte `GET /api/mcp` o `POST /api/mcp` (`tools/list` y `tools/call` de `cotizar_construccion`), el endpoint **DEBE**:
  - Utilizar exclusivamente las tarifas base SSOT de `api/quote.js` (`19/21/25` Casa Nueva; `22/24/27` Segundo Piso; `12` Madera/Acero Galvanizado y `15` Albañilería en Quincho; `11/13` Remodelación), eliminando cualquier tarifa obsoleta (`13.5`, `15.5`).
  - Exponer y aceptar `tipo_proyecto` (`['casa_nueva', 'segundo_piso', 'quincho', 'remodelacion']`), `comuna` (`string`) y `permisos` (incluyendo `'Idea'`), manteniendo `required: ['metros_cuadrados', 'materialidad']`.
  - Aplicar internamente `getFactorComuna(args.comuna)` y `getPermisosData(permisos, tipo)` para calcular `totalUF` (ej. Casa Nueva Acero Galvanizado 100 m² `Idea`: Puente Alto `2052 UF`, Pirque `2093 UF`, Buin `2216 UF`, Chicureo `2421 UF`, Las Condes `2503 UF`; Segundo Piso SIP 60 m² `Planos`: `1397 UF`; Quincho Albañilería 25 m² `Idea`: `405 UF`; Remodelación Albañilería 50 m² `Idea`: `650 UF`).
  - Explicitar `netos (+IVA)` y, cuando exista alza territorial interna (`factorComuna > 1`), incluir la nota prudente (`valor de suelo y lejanía de la urbe de Santiago`) **SIN** mencionar anillos, `Territorio:`, multiplicadores (`x1.22`, `x1.18`, `x1.02`) ni porcentajes territoriales (`+22%`, `+18%`).

- **[EARS-031-02] Sincronización del Endpoint Markdown (`api/markdown.js`):**  
  **Cuando** se solicite `?page=precios` o la vista por defecto (`/`), `api/markdown.js` **DEBE** incluir:
  - Tarifas netas `+IVA` actualizadas (incluyendo `Ligera Acero Galvanizado desde 11 UF/m² | Sólida Albañilería desde 13 UF/m²` en portada).
  - La sección prudente `Criterios de Evaluación Técnica y Gestión DOM` (`?page=precios`) y `Condiciones de Obra y Emplazamiento RM` (`/`), explicitando el ajuste DOM `+8%` (`1.08`) en etapa `Idea`, `-3%` (`0.97`), `-6%` (`0.94`) y `1.00` en evaluación de obras menores, conservando los tokens de `tests/agent-readiness.spec.js` y `Spec 035`.
  - Ausencia total de etiquetas de anillos (`Anillo 1`–`5`, `5 Anillos Logísticos RM`) o multiplicadores territoriales (`x1.22`, `x1.18`, `x1.02`).

- **[EARS-031-03] Coherencia en `/precios`, Eliminación de Tarjeta Territorial y WebMCP (`public/precios.html`):**  
  **Cuando** un usuario o agente consulte `public/precios.html`:
  - Todas las tablas de tarifas **DEBEN** exhibir valores netos con unidad explícita `/m² +IVA` o `/recinto +IVA` (`19`, `22`, `12`, `11 UF/m² +IVA`; `65 a 95 UF/recinto +IVA`; `90 a 160 UF/recinto +IVA`) y sus pies legales **DEBEN** señalar de forma neutra que son valores netos referenciales de partida sujetos a condiciones del terreno, valor del suelo, lejanía de la urbe de Santiago, baja escala (`<40 m²: +8%`) y alcance DOM (`+8%` desde cero, `-3%` con planos, `-6%` con permiso/arquitecto propio).
  - La frase obsoleta *"hay zonas donde el costo es más accesible"* y la tarjeta *"Accesibilidad de la faena"* **NO DEBEN** existir en `#factores`, el cual **DEBE** mantener exactamente **4 tarjetas**: (1) Permisos municipales DOM/Recepción Final, (2) Remodelaciones en zonas húmedas, (3) Calidad de terminaciones y (4) Superficie y número de pisos.
  - El script WebMCP `cotizar_construccion` **DEBE** mantener sincronizados `quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }`, `remodelacion: { acero_galvanizado: 11, sip: 13, albanileria: 13 }` y `nota_condiciones` neutra sin mención a anillos. Si recibe `tipo_proyecto: 'quincho'` con `materialidad: 'sip'`, **DEBE** cotizar la tarifa de Albañilería (`15 UF/m²`) y no la de Panel SIP.

- **[EARS-031-04] Transparencia Neutra en Portada (`public/index.html`):**  
  **Cuando** se visualice la matriz `#precios`, sus pies legales, el bloque FAQ visible/JSON-LD (manteniendo JSON válido) y la herramienta WebMCP en `public/index.html`, el sistema **DEBE** explicitar `/m² +IVA`, `total_estimado_neto_uf` y `nota_condiciones` señalando variación estimativa por tipo de obra, terreno, valor de suelo, baja escala (`<40 m²: +8%`) y etapa DOM (`+8%` / `-3%` / `-6%`), **SIN** exponer etiquetas de anillos ni porcentajes territoriales.

- **[EARS-031-05] Transparencia en Páginas de Servicios, Subsidio y Políticas:**  
  - `public/servicios/casas-nuevas.html`, `segundos-pisos.html`, `remodelaciones.html`, `quinchos.html` y `public/subsidio-minvu-sitio-propio.html` **DEBEN** incluir notas comerciales visibles indicando `Valores netos (+IVA)` (y `/m² +IVA` en subsidio), variación según tipo de terreno y `valor del suelo` / `valor de suelo`, y alcance DOM (`+8% desde cero` en Casas Nuevas y Segundos Pisos; evaluación en terreno en Quinchos y Remodelaciones), **SIN** mencionar anillos ni porcentajes territoriales.
  - `public/politicas.html` (Sección `2.1`) **DEBE** precisar `valores netos (+IVA) referenciales de partida` y el ajuste `+8% en proyectos desde cero` sin mencionar los *"5 Anillos Logísticos de la Región Metropolitana"*.

- **[EARS-031-06] Prompts Conversacionales SDR y Consultor (`lib/whatsapp-ai.js`, `api/chat.js`, `lib/agent-consultor.js`):**  
  Los prompts del sistema **DEBEN** incluir tarifas netas `+IVA`, el recargo DOM (`suma +8% (x1.08)` / `+8% desde cero / etapa Idea`) y la instrucción explícita de **`PROHIBIDO mencionar anillos logísticos, porcentajes territoriales internos`** (nunca revelar porcentajes por comuna). En `lib/whatsapp-ai.js`, el bloque `### MATRIZ OFICIAL` **DEBE** usar exclusivamente negrita con asterisco simple `*` (cero `**`).

- **[EARS-031-07] Agent Skill, Hash SHA-256, `llms*.txt`, Curador de Blog y Lead Magnets PDF:**  
  - `public/.well-known/agent-skills/cotizar-proyecto/SKILL.md` **DEBE** reflejar las tarifas base SSOT (`desde 19 UF/m²`, `desde 21 UF/m²`, `desde 25 UF/m²`), la sección `Criterios de Obra, Terreno y Emplazamiento RM` y el factor `+8%` (`1.08`) DOM sin mención a anillos, manteniendo su digest exacto `sha256:...` sincronizado en `public/.well-known/agent-skills/index.json`.
  - `scripts/auto-curate-and-publish.js` **DEBE** conservar en su prompt SSOT el `+8% desde cero` y la regla explícita de que está **`prohibido exponer anillos logísticos o porcentajes territoriales por comuna`**.
  - `public/llms.txt` (`<= 4500` caracteres), `public/llms-full.txt` y `scripts/build-lead-magnets.js` (`public/guias/*.pdf`, exactamente 2 páginas por PDF) **DEBEN** estar libres de menciones a anillos o porcentajes territoriales.

- **[EARS-031-08] Invariabilidad de Guardrails y Exclusiones de Alcance:**  
  - **NO SE DEBEN** modificar los precios `lowPrice` / `highPrice` de ningún `AggregateOffer` en `JSON-LD` (`19–25`, `22–27`, `11–13`, `12–15`) auditados por `scripts/seo-geo-guardian.js` y `tests/seo-geo-optimization.spec.js`.
  - **NO SE DEBE** alterar la longitud de `<meta name="description">` fuera del rango `120–165` caracteres en páginas de servicio ni `/precios`.
  - **NO SE DEBE** introducir jerga matemática térmica (`Art. 4.1.10`, `Art. 5.1.6`, `W/m²K`, `U <= 0.38`) en páginas comerciales (`index.html`, `precios.html`, `servicios/*`), preservando `Spec 007 (ex-011)` (`tests/normative-compliance.spec.js`).
  - **NO SE DEBE** alterar el bloque `MAPA OFICIAL DE URLS CANÓNICAS` ni el texto literal del `Graceful Pivot` validados por `tests/conversational-sdr.spec.js` (`Spec 037 (ex-015)`).
  - **Exclusión explícita:** Ningún archivo dentro de `public/blog/` forma parte del alcance de esta Spec. *(Nota de falso positivo conocido: `public/blog/posts/guia-precios-construccion-chile.html:324` menciona `10% y un 18%` referido al costo técnico de muros de contención en terrenos con pendiente `>15%`; no guarda relación con anillos territoriales y se preserva intacto).*

- **[EARS-031-09] Catálogo Cerrado de Sistemas y Coherencia Total 1:1 en Quinchos (decisión comercial 2026-12-04, `AGENTS.md` §7):**  
  - El catálogo comercial **NO DEBE** ofrecer paneles alternativos de ninguna marca: `AGENTS.md` §3, `Spec 001`, `api/quote.js`, `api/markdown.js`, `api/mcp.js`, `lib/whatsapp-ai.js`, `api/chat.js`, `lib/agent-consultor.js`, `llms*.txt` y las guías PDF **DEBEN** nombrar exclusivamente `Madera` (solo Quinchos), `Acero Galvanizado`, `Panel SIP` y `Albañilería Armada`.
  - **Quinchos y Terrazas** tienen 2 tarifas y 3 materialidades: `Madera` (`12 UF/m²`), `Acero Galvanizado` (`12 UF/m²`) y `Albañilería / Acero Estructural` (`15 UF/m²`). La etiqueta comercial del entregable **DEBE** ser literal a la materialidad elegida (`Madera`, `Acero Galvanizado` o `Albañilería / Acero Estructural`).
  - La tarifa de panel SIP para quinchos queda **derogada**: `api/mcp.js` rechaza `sip` en quinchos informando las 3 materialidades válidas, `public/quote-wizard.js` ofrece **3 opciones** (Madera, Acero Galvanizado, Albañilería), y `public/precios.html` (tabla visible y WebMCP) publica los tramos `12` ("Madera o Acero Galvanizado") y `15` ("Albañilería / Acero Estructural").
  - **Aislamiento de `Madera`:** solo aplica a Quinchos. `/api/quote` responde `400` y `api/mcp.js` rechaza la combinación en Casa Nueva, Ampliación/Segundo Piso y Remodelación; el wizard no expone la opción en esas categorías.
  - **Whitelist estricta en `/api/quote` (sin fallbacks silenciosos):** `quoteHandler` **DEBE** validar `tipo × sistema` contra una lista blanca explícita antes de cualquier efecto secundario:
    * `Quincho`: `Madera`, `AceroGalvanizado` (alias legacy `Metalcom`/`Metalcon` normalizados silenciosamente), `Albañilería`.
    * `Casa Nueva`, `Ampliación / Segundo Piso` y `Remodelación`: `AceroGalvanizado` (alias legacy `Metalcom`/`Metalcon`), `Panel SIP`, `Albañilería`.
    * Cualquier otra combinación —`Madera` fuera de Quincho, `Panel SIP` en Quincho, `Mixto`, `Covintec` u otro valor— **DEBE** responder **`HTTP 400`** con mensaje que incluya la categoría, el valor recibido y las opciones válidas, **abortando antes de generar el PDF o despachar correos**.
    * Los alias (`AceroGalvanizado`/`Acero Galvanizado`/legacy `Metalcom`/`Metalcon`, `SIP`/`Panel SIP`, `Albañilería`/`Albanileria`) **DEBEN** normalizarse a la clave interna canónica antes de calcular y de persistir el lead.
  - **Pruebas negativas obligatorias (`tests/coherencia-total-1a1.spec.js` `T5`):** `Casa Nueva + Madera`, `Ampliación + Madera`, `Segundo Piso + Madera`, `Remodelación + Madera`, `Quincho + SIP`, cualquier categoría con `Covintec`/`Mixto` **DEBEN** devolver `400` y **no invocar `sendMail`**. `T6` **DEBE** verificar en el DOM del wizard que `Madera` solo se renderiza para Quincho.
  - **NO SE DEBEN** alterar las tablas visibles de `public/precios.html` ni `public/servicios/quinchos.html` en cuanto a sus 2 tramos (`12` y `15 UF/m² +IVA`) ni el alcance base/exclusiones de `AGENTS.md` §3.3.
  - `lib/whatsapp-ai.js` **DEBE** contener una regla explícita de catálogo cerrado que impida al SDR ofrecer paneles alternativos, mezclar materialidades entre tipologías u ofrecer Madera fuera de Quinchos.

### 3.2. Ocultamiento Público Territorial y Nota Prudente Condicional (`036` — 100% preservada)

- **[REQ-036.1] Conservación Privada de la Lógica Interna de Cálculo:**  
  El motor `calculateQuote` y `getFactorComuna` en `api/quote.js` **DEBEN** mantener intactos sus factores territoriales internos (`1.22`, `1.18`, `1.08`, `1.02`, `1.00`), sin alterar sus totales matemáticos (`2052 UF` Puente Alto vs. `2503 UF` Las Condes en 100 m² Acero Galvanizado `Idea`) ni sus pruebas unitarias en `tests/quote-engine.spec.js`.

- **[REQ-036.2] Nota Prudente Condicional en PDF y Correo (`api/quote.js`):**  
  **CUANDO** `generatePdfBuffer` o `generateEmailData` en `api/quote.js` genere una cotización cuyo factor territorial aplicado sea mayor a `1.00` (`factorComuna > 1`, incluyendo resolución por fallback cuando solo se pasa `comuna`), el sistema **DEBE** incluir la nota escrita prudente:
  > *"Los valores del presupuesto son estimativos y calculados en base al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago"*
  - **SIN** mencionar porcentajes (`+22%`, `+18%`, `+2%`, `x1.22`), nombres de anillos (`Anillo`) ni comparaciones con comunas vecinas (`Puente Alto`, `más caro`).
  - **CUANDO** `factorComuna === 1.00` (ej. Puente Alto), el sistema **NO DEBE** mostrar la frase de *"lejanía de la urbe de Santiago"*.
  - `quoteHandler` **DEBE** pasar explícitamente `comuna` y `factorComuna` a `generatePdfBuffer` y `generateEmailData`, manteniendo el PDF generado estrictamente en **1 página tamaño Letter**.

- **[REQ-036.3] Eliminación de Tarjeta Territorial en `#factores` de `/precios`:**  
  `public/precios.html` **DEBE** mantener eliminada íntegramente la tarjeta *"Accesibilidad de la faena"* en `#factores` (conservando exclusivamente las 4 tarjetas restantes).

- **[REQ-036.4] Purga Total en Superficies Públicas Web, JSON-LD, WebMCP y Guías PDF:**  
  Las páginas HTML (`index.html`, `precios.html`, `politicas.html`, `servicios/casas-nuevas.html`, `servicios/segundos-pisos.html`, `servicios/quinchos.html`, `servicios/remodelaciones.html`, `subsidio-minvu-sitio-propio.html`), el JSON-LD FAQ (`index.html`), las herramientas WebMCP (`index.html`, `precios.html`) y los PDFs descargables generados por `scripts/build-lead-magnets.js` (`public/guias/guia-permiso-edificacion-rm.pdf` y `checklist-recepcion-final-dom.pdf`, estrictamente 2 páginas cada uno) **NO DEBEN** contener ninguna mención a `Anillo 1`–`5`, `5 Anillos`, `Base Anillo`, `Base Local`, `Cordón Lejano`, `+22%` ni `+18%` territorial.

- **[REQ-036.5] Purga Total en Canales IA, Catálogos Agénticos, MCP y Curador de Blog:**  
  `public/llms.txt` (`<= 4500` caracteres), `public/llms-full.txt`, `api/markdown.js` (todas sus rutas: default, `precios`, `subsidio`, `blog`), `api/mcp.js` (`GET` y `POST`), `public/.well-known/agent-skills/cotizar-proyecto/SKILL.md` (con hash `sha256` sincronizado en `index.json`), `api/chat.js`, `lib/whatsapp-ai.js` (con `*` simple en `### MATRIZ OFICIAL`), `lib/agent-consultor.js` y `scripts/auto-curate-and-publish.js` **NO DEBEN** exponer etiquetas de anillos ni porcentajes territoriales, mientras `api/mcp.js` conserva el cálculo interno mediante `getFactorComuna(args.comuna)`.

---

## 4. Auditoría de Superficies y Guardrails Preservados

| Superficie | Regla Aplicada | Guardrail Preservado |
| :--- | :--- | :--- |
| `api/quote.js` | Pasar `comuna` y `factorComuna` desde `quoteHandler`; emitir nota prudente solo si `factorComuna > 1` en PDF y email | `getFactorComuna` intacto; PDF estricto 1 página Letter; cero comparaciones ni `%` territoriales |
| `api/mcp.js` | Tarifas SSOT sin `13.5`/`15.5`; sin `describeAnilloRM` ni anillos/porcentajes en esquema ni respuesta | Cálculo interno `getFactorComuna` intacto (`2052/2093/2216/2421/2503 UF`), `netos (+IVA)` y nota prudente |
| `api/markdown.js` | Sección prudente en `/precios` y `/` + remodelaciones `11 a 13 UF/m²` + `+8%` DOM | Tokens `agent-readiness` y alcance DOM `Spec 035` intactos |
| `lib/whatsapp-ai.js`, `api/chat.js`, `lib/agent-consultor.js` | Tarifas netas `+IVA` + `+8%` DOM + prohibición explícita de revelar anillos o `%` territoriales | `### MATRIZ OFICIAL` con `*` simple en WhatsApp, Regla 3 pasos y Graceful Pivot (`Spec 037 (ex-015)`) |
| `scripts/auto-curate-and-publish.js` | Matriz SSOT neta `+IVA`, `+8% desde cero` y prohibición de anillos/porcentajes territoriales | Coherencia editorial automática |
| `public/llms.txt`, `public/llms-full.txt`, `SKILL.md`, `index.json` | Sin anillos territoriales; `sha256` sincronizado en `index.json` | `llms.txt <= 4500` chars; `index.json` consistente |
| HTML (`index`, `precios`, `politicas`, `servicios/*`, `subsidio`) | Sin tarjeta *"Accesibilidad de la faena"* en `/precios` (4 tarjetas en `#factores`); notas neutras `+IVA` y WebMCP sincronizado (`quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }`, `remodelacion.sip: 13`) | `AggregateOffer` JSON-LD intacto, `<meta description>` 120–165 chars, cero `Art. 4.1.10`/`W/m²K` en ventas (`Spec 007 (ex-011)`), teléfonos SSOT |
| `scripts/build-lead-magnets.js` (`public/guias/*.pdf`) | Nota estimativa neutra sin anillos ni porcentajes territoriales | Exactamente 2 páginas por PDF |

---

## 5. Criterios de Aceptación y Pruebas Verificables

1. **Suite `tests/spec-031-coherencia-precios-global.spec.js` (`T031.1–T031.5`):**
   - `T031.1`: `api/mcp.js` sin `13.5`/`15.5`, esquema `GET`/`POST` con `tipo_proyecto`, `comuna`, `permisos`, totales exactos (`2052`, `2093`, `2216`, `2421`, `2503`, `1397`, `405`, `650 UF`), texto `netos (+IVA)`, nota prudente cuando hay alza y cero fugas de anillos o `%` territoriales.
   - `T031.2`: `precios.html` e `index.html` con `/m² +IVA` y `/recinto +IVA`, sin *"hay zonas donde el costo es más accesible"* ni anillos/`+22%`/`+18%`/`+2%`, con `+8%` DOM/escala, `valor del suelo`, WebMCP sincronizado (`quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }`, `remodelacion.sip: 13`) y sin `Art. 4.1.10` ni `W/m²K`.
   - `T031.3`: `/servicios/*`, `subsidio-minvu-sitio-propio.html` y `politicas.html` con `Valores netos (+IVA)`, nota neutra de valor de suelo, alcance DOM, cero anillos, `<meta description>` de `120–165` chars y `AggregateOffer` JSON-LD intacto (`19–25`, `22–27`, `11–13`, `12–15`).
   - `T031.4`: `api/markdown.js`, `lib/whatsapp-ai.js` (con `*` simple en `### MATRIZ OFICIAL`), `api/chat.js` y `lib/agent-consultor.js` con prohibición territorial explícita y `+8%` DOM.
   - `T031.5`: `cotizar-proyecto/SKILL.md` + hash `sha256` exacto en `index.json` + `scripts/auto-curate-and-publish.js` sincronizados y sin anillos.
2. **Suite `tests/spec-036-ocultar-anillos-publicos.spec.js` (`T036.1–T036.4`):**
   - `T036.1`: Cero coincidencias de `FORBIDDEN_PUBLIC_REGEX` en todas las páginas HTML, JSON-LD válido, `llms.txt` (`<= 4500`), `llms-full.txt`, `SKILL.md` + digest `index.json`, `api/markdown.js` (todas las rutas), `api/mcp.js` (`GET`/`POST`) y ambos PDFs en `public/guias/` (2 páginas exactas); ausencia de *"Accesibilidad de la faena"* en `precios.html`.
   - `T036.2`: Prompts IA y curador libres de anillos numerados o `+22%`/`+18%`, con regla explícita `prohibido` y asterisco simple en `lib/whatsapp-ai.js`.
   - `T036.3`: `getFactorComuna` y `calculateQuote` intactos en `api/quote.js` (`1.00`, `1.02`, `1.08`, `1.18`, `1.22`; `2052` vs `2503 UF`).
   - `T036.4`: Nota escrita prudente condicional presente en PDF (1 página exacta) y email para `factorComuna > 1` (Las Condes, Pirque y fallback por `comuna`), ausente en `factorComuna === 1.00` (Puente Alto), sin `%` ni nombres de anillos ni comparaciones.
3. **Verificación Global:** `npx playwright test` pasa al 100% y `node scripts/seo-geo-guardian.js --dry-run` reporta `0` errores críticos.

# Especificación de Requerimientos: 004 - Piloto Automático Semanal de Blog, Alternancia 50/50, Estacionalidad DEC-05, Portadas IA y Auto-Reparación

- **Feature ID:** `004_weekly_blog_cron_automation`
- **Estado:** `IMPLEMENTED` (base + alternancia 50/50, estacionalidad DEC-05 y vertical deportivo `2026-12-16`)
- **Última consolidación:** `2026-12-16`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Única Fuente de Verdad:** [`AGENTS.md`](../../AGENTS.md) y [`docs/constitution.md`](../../docs/constitution.md)
- **Specs absorbidas:** `004_weekly_blog_cron_automation` (base), `019_blog_multi_source_curator` (completa), `012_automated_blog_cover_generation` (completa), `040_migracion_modelos_gemini_3_5` (`REQ-040-03` y `REQ-040-04`), más formalización operativa de [`scripts/preflight-check.js`](../../scripts/preflight-check.js) y [`scripts/self-heal-blog.js`](../../scripts/self-heal-blog.js)
- **Integraciones transversales:** `Spec 003` (`compileAndPublishPost`, `isSportsPost`, `resolvePostVertical`, `UN-05`), `Spec 026` (`scripts/indexnow-notify.js`), `Spec 027` (`scripts/publish-facebook.js --mode=friday-new` y `scripts/generate-facebook-card.py`), `Spec 031 (incl. ex-036)` (prompt SSOT sin anillos logísticos, `%` territoriales ni marcas registradas), `Spec 042` (`DEC-01`, `DEC-05`, `EARS-042-03`, `EARS-042-12`), [`geo-checklist-2026.md`](../../.agents/skills/seo-geo-leadgen-auditor/references/geo-checklist-2026.md), [`lib/sports-quote-engine.js`](../../lib/sports-quote-engine.js) (solo lectura) y [`lib/knowledge-retriever.js`](../../lib/knowledge-retriever.js) (`SPORTS_QUERY_REGEX`)
- **Documentos asociados:** [`plan.md`](./plan.md) · [`tasks.md`](./tasks.md)
- **Suites de pruebas:** [`tests/blog-cron-automation.spec.js`](../../tests/blog-cron-automation.spec.js), [`tests/multi-source-curation.spec.js`](../../tests/multi-source-curation.spec.js), [`tests/blog-image-generation.spec.js`](../../tests/blog-image-generation.spec.js), [`tests/blog-automation.spec.js`](../../tests/blog-automation.spec.js) (`T01.8` Agente Centinela), [`tests/spec-031-coherencia-precios-global.spec.js`](../../tests/spec-031-coherencia-precios-global.spec.js), [`tests/spec-036-ocultar-anillos-publicos.spec.js`](../../tests/spec-036-ocultar-anillos-publicos.spec.js), [`tests/facebook-publisher.spec.js`](../../tests/facebook-publisher.spec.js)
- **Archivos gobernados:** [`scripts/auto-curate-and-publish.js`](../../scripts/auto-curate-and-publish.js), [`scripts/generate-blog-cover.js`](../../scripts/generate-blog-cover.js), [`scripts/preflight-check.js`](../../scripts/preflight-check.js), [`scripts/self-heal-blog.js`](../../scripts/self-heal-blog.js), [`scripts/publish-facebook.js`](../../scripts/publish-facebook.js), [`scripts/generate-facebook-card.py`](../../scripts/generate-facebook-card.py), [`content/evergreen-topics.json`](../../content/evergreen-topics.json), `public/blog/images/templates/*.webp` (incluyendo las 5 plantillas WebP deportivas `< 100 KB`), [`.github/workflows/weekly-blog.yml`](../../.github/workflows/weekly-blog.yml)

---

## Trazabilidad de Fusión y Reglas Derogadas

| Spec / Origen | Disposición | Detalle de Consolidación o Derogación |
| :--- | :--- | :--- |
| **Spec 004 (Base)** | Consolidada y actualizada a producción | **Derogado:** la curaduría monofuente exclusiva de YouTube y los modelos Gemini `1.5`/`2.0`/`2.5-flash`. Consolida `.github/workflows/weekly-blog.yml` (Node 22, Pillow, `preflight-check.js`, curaduría + portada, Playwright, commit/push, IndexNow, Facebook `--mode=friday-new` y `self-heal-blog.js --ci`). |
| **Spec 019 (`019_blog_multi_source_curator`)** | Absorbida íntegramente (`EARS-019-01` a `EARS-019-08`) | Formaliza la cascada de 5 niveles y `content/evergreen-topics.json`. **Derogado:** `Madera21` como fuente RSS activa (solo se consulta `https://www.plataformaarquitectura.cl/cl/feed`). |
| **Spec 012 (`012_automated_blog_cover_generation`)** | Absorbida íntegramente (`EARS-012-01` a `EARS-012-09`) | Formaliza `scripts/generate-blog-cover.js`, compresión Pillow → FFmpeg → Tier 3 WebP (`1200x675`, `< 100 KB`) y rotación determinista anti-duplicados. |
| **Spec 040 (`REQ-040-03`, `REQ-040-04`)** | Absorbidos | Reemplaza `gemini-2.5-flash` y `gemini-2.5-flash-image` por cadenas Gemini 3.5/3.6/3.8 (texto) y Nano Banana 2.1 / Gemini 3.1/3-pro-image (imagen). |
| **`scripts/preflight-check.js`** | Formalizado (`REQ-PRE-01` a `REQ-PRE-05`) | Diagnóstico previo a cada corrida en `weekly-blog.yml`. |
| **`scripts/self-heal-blog.js`** | Formalizado (`REQ-HEAL-01` a `REQ-HEAL-06`) | Agente Centinela con capa Gemini y heurística Zero-API. |
| **Ampliación 2026-12-16 (Alternancia 50/50 + Estacionalidad DEC-05 + Vertical Deportivo)** | Fusionada y aprobada en `Spec 004` (Regla de Spec Única `AGENTS.md` §6.1, sin crear `Spec 043`) | Resuelve los 28 hallazgos Goldfish (`C-01`–`C-09`, `M-01`–`M-12`, `N-01`–`N-07`): acota reglas base al vertical residencial, agrega 5 pilares deportivos y `SPORTS_CONTINGENCY_POOL`, evaluación *lazy* de feeds, reinicio anual `DEC-05` en zona `America/Santiago`, deduplicación por vertical, reutilización de `SPORTS_CATALOG` y `SPORTS_QUERY_REGEX`, 5 plantillas WebP deportivas `< 100 KB` aisladas (`T01.7`), `self-heal-blog.js` compatible con `UN-05` + `checkAndRepairPostsJson()` ordenado, `inputs.vertical` seguro en `cron` y hashtags/keywords deportivos en Facebook. |

---

## 1. Resumen Ejecutivo y Propósito

Automatizar de extremo a extremo el ciclo editorial semanal del blog de Constructora Cuatropuntas SpA mediante un pipeline desatendido ejecutado los viernes por GitHub Actions, alternando **50/50** entre el clúster de **Recintos Deportivos** (`Spec 042`, `geo-checklist-2026.md`) y el clúster **Residencial** con prioridad estacional (`DEC-05`):

1. **Diagnóstico Pre-Flight (`scripts/preflight-check.js`):** Valida entorno, permisos, integridad de `posts.json`, Pillow y plantillas WebP Tier 3 (`< 100 KB`).
2. **Motor de Curaduría Dual y Estacional (`scripts/auto-curate-and-publish.js` + `content/evergreen-topics.json`):** Determina `targetVertical` (`deportivo` vs `residencial`), aplica evaluación *lazy* de feeds externos, prioridad estacional `DEC-05` y deduplicación aislada por vertical.
3. **Redacción Editorial SSOT con Gemini 3.5+ (`auto-curate-and-publish.js`):** Genera artículos técnicos B2C (residencial) o B2B/Institucional sin alta gama (deportivo, consumiendo `SPORTS_CATALOG` y `EXCLUSION_RENOVACION_TAXATIVA` desde `lib/sports-quote-engine.js`).
4. **Generación y Optimización de Portadas IA (`scripts/generate-blog-cover.js`):** Produce portadas únicas WebP `1200x675 px` (`< 100 KB`) mediante Pillow → FFmpeg → Tier 3 WebP, con 5 plantillas deportivas aisladas de las residenciales.
5. **Agente Centinela de Auto-Reparación (`scripts/self-heal-blog.js`):** Repara `posts.json` preservando `category`/`vertical` y orden por fecha, rescata borradores respetando guardrails `UN-05` y recompila con portada Tier 3 aislada.

### Glosario Rápido de Términos y Siglas
- **DEC-01 (`Spec 042` / `AGENTS.md` §3.11):** Matriz oficial UF/m² + IVA para las 5 tipologías deportivas en sus 2 modalidades (**Obra Nueva Llave en Mano** vs. **Renovación / Habilitación**).
- **DEC-05 (`Spec 042`):** Prioridad residencial estacional (**Quinchos** agosto–febrero; **Ampliaciones y Segundos Pisos** marzo–julio).
- **Tier 3 WebP:** Fallback local de portada sin dependencias externas (`Pillow` / `FFmpeg`), usando plantillas WebP nativas pre-optimizadas `< 100 KB` en `public/blog/images/templates/`.
- **ST-01 / ST-02:** Requisitos EARS de estado (*State-Driven*): comportamiento continuo mientras se cumple una condición (`extractViableTopics` y `--dry-run`).
- **Sin alta gama (`Spec 042`):** Posicionamiento dirigido a colegios, condominios, clubes y privados en Santiago/RM con soluciones constructivas estándar/intermedias, sin infraestructura profesional de estadios.
- **Normativa Chile citada en artículos:** `OGUC` (Ordenanza General de Urbanismo y Construcciones), `DOM` (Dirección de Obras Municipales), `Serviu` (Servicio de Vivienda y Urbanización), `SEC TE1` (declaración de instalación eléctrica ante Superintendencia de Electricidad y Combustibles), `NCh853 Zona 3 RM` (acondicionamiento térmico para Santiago), `Ley 21.442` (Copropiedad Inmobiliaria), `Ley 20.422` (Accesibilidad Universal), `D.S. 146` (Emisión de ruidos), `Art. 18 LGUC` (Ley General de Urbanismo y Construcciones — garantías de 3, 5 y 10 años).

---

## 2. Requisitos Funcionales (Notación EARS)

### 2.1. Curaduría Multi-Fuente y Deduplicación (`UB-01`, `UB-02`, `ST-01`, `EARS-019-01` a `EARS-019-06`)

- **UB-01 / EARS-019-01 (Fuente 1 — RSS YouTube `@ConstruirSimple`):** **Cuando** el flujo residencial necesite consultar fuentes externas (sin `--force-topic` y tras evaluar prioridad estacional según `EARS-004-D03`), el sistema **deberá** consultar `https://www.youtube.com/feeds/videos.xml?channel_id=UCigCwSjY7u0zslMU1iMAGPA` con timeout de `6000 ms` y `User-Agent: Mozilla/5.0 (compatible; CuatropuntasBlogBot/1.0)`. Ante HTTP no-200 o timeout, registra `[CURATOR WARNING]` y continúa sin abortar.
- **ST-01 (Filtro de Contenido No Apto en YouTube):** **Mientras** `extractViableTopics()` procese entradas `<entry>` del XML de YouTube, **deberá** descartar títulos que comiencen con `#`, contengan `>= 2` hashtags o tengan menos de `4` palabras sustantivas (`length > 2`), limpiando hashtags residuales.
- **EARS-019-02 (Fuente 2 — RSS Arquitectura Chilena):** **Cuando** el flujo residencial requiera fuentes externas, el sistema **deberá** consultar `https://www.plataformaarquitectura.cl/cl/feed` con timeout de `6000 ms`, parsear RSS 2.0 y Atom extrayendo `title`, `url` y `date`, limpiar sufijos editoriales y descartar títulos `< 5` caracteres. Ante fallo o timeout, registra `[CURATOR WARNING]` y delega a Evergreen sin abortar.
- **EARS-019-03 (Fuente 3 — Catálogo Evergreen Local Dual):** El repositorio **deberá** mantener `content/evergreen-topics.json` con al menos `25` temas residenciales más los `5` pilares deportivos (`31` temas tras la ampliación `2026-12-16`: `26` residenciales en `Casas Nuevas`, `Ampliacion`, `Remodelacion`, `Quincho` y `Normativa & DOM` + `5` deportivos en `Recintos Deportivos`). Cada entrada declara `id`, `title`, `category`, `service`, `vertical` (`"residencial" | "deportivo"`), `season` (`"ago-feb" | "mar-jul" | null`), `keywords`, `intent`, `used` y `lastUsedDate`.
- **EARS-019-04 (Cascada Jerárquica Retrocompatible):** **Cuando** se invoque `selectNextTopicMultiSource()` sin `targetVertical` (`targetVertical == null`), el sistema **deberá** conservar el orden histórico (`YouTube → RSS Arquitectura → Evergreen → CONTINGENCY_TOPIC_POOL → Emergencia residencial`). **Cuando** se invoque con `targetVertical` (`'deportivo'` o `'residencial'`), rige `EARS-004-D03`.
- **UB-02 / EARS-019-05 (Deduplicación Semántica Bidireccional Aislada por Vertical):** **Antes** de aceptar cualquier tema candidato, `filterDuplicateTopics(candidateTopics, existingPosts, { vertical } = {})` **deberá** normalizar a minúsculas sin tildes ni puntuación excluyendo `STOP_WORDS` y contrastar el candidato contra los registros de `existingPosts` pertenecientes al mismo vertical (si `vertical` se especifica; contra todos si se omite). Todo candidato contenido mutuamente con un título existente o que comparta `>= 2` palabras significativas (`length >= 3`) con un título o `slug` existente del mismo ámbito **deberá** descartarse como duplicado.
- **EARS-019-06 (Marcado de Consumo Evergreen):** **Cuando** un tema proveniente de `content/evergreen-topics.json` (con `id`) se compile y publique exitosamente —incluyendo recuperaciones exitosas vía `selfHealBlog()` en `auto-curate-and-publish.js`—, `markEvergreenTopicAsUsed()` **deberá** persistir `used: true` y `lastUsedDate: YYYY-MM-DD` (fecha `America/Santiago`) en el catálogo.

### 2.2. Redacción Editorial SSOT y Modelos Gemini Texto (`UB-03`, `UB-04`, `EARS-019-07`, `REQ-040-03`, `ST-02`, `UN-03`)

- **UB-03 / EARS-019-07 (Protocolo Editorial SSOT Residencial y Spec 031):** **Mientras** `topicData.vertical !== 'deportivo'` (defecto), el prompt inyectado por `buildGeminiPrompt()` **deberá** mantener intacto el enfoque 100 % B2C residencial en Santiago/RM, la matriz oficial residencial (`AGENTS.md` §3), la restricción de confidencialidad comercial sin anillos logísticos ni porcentajes territoriales (`Spec 031` / `T036.2`), telefonía oficial `+56 9 2738 4075` (prohibido `63482439`), `https://www.cuatropuntas.com/#cotizador`, `https://cal.com/cuatropuntas.com/visita-tecnica`, frontmatter YAML válido, tabla comparativa GFM, cita `>` y FAQs. Para `topicData.vertical === 'deportivo'`, rige `EARS-004-D04`.
- **REQ-040-03 (Cadena de Modelos Gemini Texto 3.5+):** `generatePostWithGemini()` **deberá** usar `process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'` como modelo inicial (con auto-descubrimiento opcional vía `GET /v1beta/models` en familia `flash-lite` / `3.5-flash` / `3.6-flash`) y reintentar ante `429`/`503` sobre la cadena deduplicada (`[modelName, 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash']`). Quedan estrictamente prohibidos modelos heredados `gemini-1.5-*`, `gemini-2.0-*` y `gemini-2.5-*`. El texto retornado se limpia de cercas ` ```markdown ` y se pasa por `sanitizeContent()`.
- **UB-04 (Persistencia de Borrador y Compilación Canónica):** Antes de escribir `content/drafts/${slug}.md`, el orquestador **deberá** sincronizar `image`, `date` (si viene `--post-date`/`--date`), `vertical` y `category` en el frontmatter y ejecutar `sanitizeContent()` sobre título, extracto, contenido, tags, FAQs y `slug` (tanto en modo real como `--dry-run`, evitando contaminar `content/drafts/*.md` para `T031.6`), invocando luego `compileAndPublishPost({ ...metadata, vertical, image: coverPath, content })`.
- **ST-02 (Modo Simulación `--dry-run`):** **Mientras** `auto-curate-and-publish.js` se ejecute con `--dry-run`, simulará curaduría, redacción (con borrador sintético acorde al `vertical` si no hay API Key) y portada sin escribir en `public/`, `posts.json`, `public/blog/index.html`, `public/sitemap.xml` ni `content/evergreen-topics.json`.
- **UN-03 (Ausencia de Credenciales Gemini en Modo Real):** En `preflight-check.js` (`REQ-PRE-01`), la falta de API Key se reporta como `warn` para permitir simulaciones `--dry-run` y tests offline; en ejecución real no-`dry-run`, `generatePostWithGemini()` **deberá** lanzar error explícito si no existe `GOOGLE_GENERATIVE_AI_API_KEY` ni `GEMINI_API_KEY`.

### 2.3. Generación y Optimización de Portadas IA (`EARS-012-01` a `EARS-012-09`, `EARS-019-08`, `REQ-040-04`)

- **EARS-012-01 (Unicidad Física de Portada):** Cada artículo generado **deberá** vincularse a un archivo único `public/blog/images/${slug}.webp` (ruta `/blog/images/${slug}.webp`).
- **EARS-012-02 (Prompt Arquitectónico Residencial y Negative Prompt Estricto):** **Mientras** el artículo sea residencial (`!isSportsTopic(topicData)`), `buildVisualPrompt()` **deberá** construir un prompt fotográfico arquitectónico residencial en Santiago/RM adaptado a la materialidad del artículo (`Acero Galvanizado`, `Panel SIP`, `Albañilería`, `Quincho`, `Remodelación` o envolvente térmica Zona 3 RM) con un `negativePrompt` que prohíba mansiones de lujo, piscinas, personas, rostros, siluetas, textos, logotipos, marcas de agua y renders 3D sintéticos. Para artículos deportivos rige `EARS-004-D05` (evaluado **antes** que cualquier regla residencial).
- **REQ-040-04 (Cadena de Modelos Gemini Imagen):** Con API Key válida (no ficticia), `generateBlogCover()` intenta secuencialmente `['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image', 'nano-banana-pro-preview']`. Queda purgado `gemini-2.5-flash-image`.
- **EARS-012-03 / EARS-019-08 / EARS-012-09 (Presupuesto LCP y Compresión Multi-Tier):** `processImageToWebp()` **deberá** producir un WebP (`RIFF...WEBP`) de `1200x675 px` `< 100 KB` (`102,400` bytes) en cascada: Tier 1 Python Pillow (`LANCZOS`, calidades `[80, 72, 65, 55, 45, 38, 30]`) → Tier 2 FFmpeg (`libwebp`) → Tier 3 copia de plantilla WebP pre-optimizada (`options.templatePath`), respetando la separación residencial/deportivo en el último recurso de emergencia (`N-07`).
- **EARS-012-04 a EARS-012-07:** Propagación de `/blog/images/${slug}.webp` a frontmatter, HTML, `og:image`, `posts.json` y tarjeta SSR; simulación completa en `--dry-run` sin escribir archivos ni consumir API.
- **EARS-012-08 (Graceful Fallback con Rotación Determinista Aislada):** Si falla la API de imagen, `generateBlogCover()` resuelve una plantilla vía `resolveFallbackAsset(topicData.category, slug, null, { vertical: topicData.vertical, title: topicData.title })` usando hashes SHA-256 de los últimos 6 posts (`getRecentPostCoverHashes(6)`) y manteniendo aislamiento estricto de `template-quinchos.webp` y de las 5 plantillas deportivas (`EARS-004-D05`).

### 2.4. Diagnóstico Pre-Flight (`scripts/preflight-check.js`)

- **REQ-PRE-01 a REQ-PRE-05:** Audita `GEMINI_API_KEY` (`ok`/`warn`), permisos de escritura en `public/blog/posts`, `public/blog/images`, `public/blog/images/templates` y `content/drafts`, validez JSON de `public/blog/posts.json`, existencia de `public/sitemap.xml`, disponibilidad de Python Pillow, y existencia de `>= 5` plantillas `.webp` en `public/blog/images/templates/` todas estrictamente `0 < size < 100 KB` (código de salida `1` ante cualquier `error`).

### 2.5. Agente Centinela de Auto-Reparación (`scripts/self-heal-blog.js`)

- **REQ-HEAL-01 (Disparo En Línea y en CI):** Soporta invocación desde `auto-curate-and-publish.js` (pasando `{ targetDraft, error }`) y vía CLI (`node scripts/self-heal-blog.js [--ci] [--dry-run] [--draft=<ruta>]`) bajo `if: failure()` en `weekly-blog.yml`.
- **REQ-HEAL-02 (Reparación de `posts.json` Corrupto con Preservación de Vertical y Orden):** Si `public/blog/posts.json` falta o es inválido, `checkAndRepairPostsJson()` **deberá** reconstruirlo escaneando `public/blog/posts/*.html`, extrayendo `<title>`, `<meta name="description">`, `datePublished`, `og:image` **y** `category` (desde el badge de `<article><header>`), derivando `vertical = resolvePostVertical({ category })` y ordenando el arreglo por `date` descendente.
- **REQ-HEAL-03 (Selección y Diagnóstico Forense de Borrador):** `findTargetDraft()` prioriza `--draft`; en ausencia de `--draft`, solo selecciona un borrador si su `mtime` corresponde a la ejecución actual (o último borrador si se invoca manualmente), y `diagnoseDraft()` valida delimitadores YAML, `title`, `slug`, `category`, `date`, longitud `>= 50`, existencia física de imagen **y** guardrails `UN-05` (marcas retiradas, fugas territoriales y `remodela*` en vertical deportivo).
- **REQ-HEAL-04 (Bucle Dual Acotado a 2 Intentos):** Intento 1 con `repairDraftWithGemini()` (`process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'`, prohibiendo `1.5`/`2.0`/`2.5`, pasando `errorMsg` y conservando `vertical`/`category`); intento 2 o fallback sin API con `repairDraftHeuristically()` (`EARS-004-D06`), aplicando siempre `sanitizeContent()` antes de reescribir el `.md`.
- **REQ-HEAL-05 (Garantía de Portada Tier 3 y Recompilación):** `ensureValidCoverImage(metadata)` verifica `public/blog/images/${slug}.webp` y, si falta, llama a `resolveFallbackAsset(metadata.category, metadata.slug, null, { vertical: metadata.vertical, title: metadata.title })`, recompilando vía `compileAndPublishPost()`.
- **REQ-HEAL-06 (Auto-Commit Resolutivo e IndexNow con `--ci`):** Con `options.ci === true`, hace `git add public/blog/ content/drafts/ content/evergreen-topics.json public/sitemap.xml`, commit `fix(blog): auto-healed blog post publication [skip ci]`, `git pull --rebase --autostash origin main`, `git push origin main` y ejecuta `notifyIndexNow()` de forma no bloqueante.

### 2.6. Orquestación Semanal en GitHub Actions (`.github/workflows/weekly-blog.yml`)

- **EV-01 (Cron):** `0 12 * * 5` (viernes `12:00 UTC`: `09:00 AM` verano `UTC-3` / `08:00 AM` invierno `UTC-4` en Chile Continental).
- **EV-02 (Manual `workflow_dispatch`):** Soporta `force_topic` y `vertical` (`EARS-004-D07`).
- **EV-03 (Secuencia):** Checkout (`fetch-depth: 0`) → Node 22 + `npm ci` → Pillow → `preflight-check.js` → `auto-curate-and-publish.js` → Playwright (`tests/blog-automation.spec.js tests/blog-image-generation.spec.js`) → commit/push (`if: success()`) → `indexnow-notify.js` (`continue-on-error: true`) → `publish-facebook.js --mode=friday-new` (`continue-on-error: true`).
- **UN-04 (Fail-safe CI):** Ante fallo en pasos previos, dispara `node scripts/self-heal-blog.js --ci` bajo `if: failure()`.

### 2.7. Alternancia 50/50, Prioridad Estacional DEC-05 y Vertical Deportivo (Ampliación 2026-12-16)

- **EARS-004-D01 (Catálogo Evergreen Dual y Estacional):** `content/evergreen-topics.json` conserva los 26 temas residenciales (marcados con `vertical: "residencial"` y `season: "ago-feb"` en `service: "Quincho"`, `season: "mar-jul"` en `service: "Ampliacion"`, `season: null` en el resto) e incorpora los **5 pilares deportivos** de [`geo-checklist-2026.md`](../../.agents/skills/seo-geo-leadgen-auditor/references/geo-checklist-2026.md) (`vertical: "deportivo"`, `category: "Recintos Deportivos"`, `service: "Recintos Deportivos"`, `season: null`, `used: false`, `lastUsedDate: null`):
  1. `eg-dep-01`: *"Cuánto cuesta construir una multicancha o cancha de fútbol 7 en Santiago (UF/m² 2026–2027)"* (`intent: "comercial_precios"`, keywords `["multicancha santiago", "cancha futbol 7", "uf m2 deportiva", "obra civil"]`)
  2. `eg-dep-02`: *"Permisos DOM, Ley de Copropiedad 21.442 y Certificación SEC para multicanchas en condominios y colegios de Chile"* (`intent: "normativo_institucional"`, keywords `["ley copropiedad 21442", "permiso dom multicancha", "sec te1 deportiva", "colegios condominios"]`)
  3. `eg-dep-03`: *"Construcción de camarines con baños y duchas para clubes y gimnasios: habilitación (15–24 UF/m²) vs. obra nueva (22–35 UF/m²)"* (`intent: "comparativo_modalidad"`, keywords `["camarines clubes", "vestuarios duchas", "habilitacion camarines", "seremi salud"]`)
  4. `eg-dep-04`: *"Obra civil para gimnasios y centros deportivos en RM: altura libre, radier, aislación acústica y térmica"* (`intent: "tecnico_obra_civil"`, keywords `["obra civil gimnasio", "galpon deportivo", "aislacion acustica ds146", "radier industrial"]`)
  5. `eg-dep-05`: *"Renovación vs. construcción nueva de multicanchas en colegios: plazos de verano y presupuesto referencial"* (`intent: "estacional_colegios"`, keywords `["renovacion multicancha", "cancha colegio verano", "carpeta acrilica", "losa deportiva"]`)

- **EARS-004-D02 (Helper Unificado de Detección, Alternancia 50/50 y `--force-topic`):**
  - Reutilizar `SPORTS_QUERY_REGEX` desde [`lib/knowledge-retriever.js`](../../lib/knowledge-retriever.js) en un helper único `isSportsTopicTitle(title = '')` (normalizado NFD sin tildes, cubriendo también `camar[ií]n|camarines`, `espacios? deportivos?`, `recintos? deportivos?` evaluado únicamente sobre título/categoría/tags, jamás sobre cuerpo libre).
  - `resolveTargetVertical(existingPosts = [], forcedVertical = null, forceTopic = null)`:
    1. Si `forcedVertical` viene especificado y es distinto de `''` / `'auto'`: normalizar a minúsculas; aceptar solo `'deportivo'` o `'residencial'` (lanzar `Error` explícito si es inválido).
    2. Si existe `forceTopic` sin `forcedVertical` explícito: retornar `isSportsTopicTitle(forceTopic) ? 'deportivo' : 'residencial'`.
    3. Si `existingPosts` está vacío o no es arreglo: retornar `'residencial'`.
    4. Leer `existingPosts[0]` (ordenado por `date` descendente vía `Spec 003 UB-05`): si `isSportsPost(existingPosts[0])` → `'residencial'`; en caso contrario → `'deportivo'`.
  - Cuando `--force-topic` resuelva `'deportivo'`, `autoCurateAndPublish()` **deberá** fijar `selectedTopic.category = 'Recintos Deportivos'` y `selectedTopic.vertical = 'deportivo'` (nunca `'Materiales & Sistemas'`) y propagar `vertical` a `generateBlogCover()`, al frontmatter en `content/drafts/${slug}.md` y a `compileAndPublishPost()`.

- **EARS-004-D03 (Prioridad Estacional `DEC-05`, Evaluación *Lazy* y Contingencia Deportiva):**
  - **Firma exacta:** `selectNextTopicMultiSource({ youtubeTopics = [], rssTopics = [], evergreenTopics = [], existingPosts = [], targetVertical = null, referenceDate = new Date() } = {})`.
  - **Retrocompatibilidad (`T01.3`):** Si `targetVertical === null || targetVertical === undefined`, ejecuta sin alteración la cascada histórica (`YouTube → RSS → Evergreen → CONTINGENCY_TOPIC_POOL → Emergencia residencial`).
  - **Cálculo de mes en `America/Santiago`:** Extraer `month` (`1..12`) y `todayIso` (`YYYY-MM-DD`) usando `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' })`.
  - **Turno `targetVertical === 'deportivo'`:**
    - `autoCurateAndPublish()` aplica evaluación *lazy* y **omite** `fetchYouTubeRssFeed()` y `fetchArchitectureRssFeed()` (0 ms de red RSS).
    - Filtra `evergreenTopics` con `t.vertical === 'deportivo'`, contrastando duplicados vía `filterDuplicateTopics(..., existingPosts, { vertical: 'deportivo' })` únicamente contra posts deportivos de `existingPosts`.
    - Si no quedan temas deportivos disponibles en Evergreen, consulta `SPORTS_CONTINGENCY_POOL` (5 enfoques deportivos complementarios por tipología/comuna RM libres de duplicados contra los 5 pilares y sin `remodela*`).
    - Si todos los temas deportivos de Evergreen y `SPORTS_CONTINGENCY_POOL` ya fueron publicados en `posts.json`, ordena por `lastUsedDate` más antiguo y deriva una variante con ángulo/año vigente en título (`(Guía Actualizada ${year} RM)`) para generar `slug` único sin colisión `UB-05`, prohibiendo caer a `CONTINGENCY_TOPIC_POOL` residencial.
  - **Turno `targetVertical === 'residencial'`:**
    - Determinar temporada vigente: `'ago-feb'` si `month >= 8 || month <= 2`; `'mar-jul'` si `month >= 3 && month <= 7`.
    - Un tema estacional de `evergreenTopics` (`(t.vertical || 'residencial') === 'residencial'` y `t.season === activeSeason`) es elegible si `!t.used` **o** si su `lastUsedDate` tiene `>= 180` días respecto a `todayIso` (reinicio anual automático por temporada), y pasa `filterDuplicateTopics(..., existingPosts, { vertical: 'residencial' })` contra posts residenciales.
    - **Evaluación lazy en `autoCurateAndPublish()`:** consultar primero si existe candidato estacional elegible. Si existe, retornarlo inmediatamente **sin** ejecutar `fetchYouTubeRssFeed` ni `fetchArchitectureRssFeed`. Si no quedan temas estacionales elegibles, entonces consultar YouTube y RSS y continuar con `YouTube → RSS → Evergreen residencial restante ((t.vertical || 'residencial') !== 'deportivo') → CONTINGENCY_TOPIC_POOL → Emergencia residencial`.

- **EARS-004-D04 (Prompt Dual, Reutilización de `SPORTS_CATALOG` y Simulación `--dry-run`):**
  - **Cuando** `topicData.vertical === 'deportivo'`: `buildGeminiPrompt(topicData)` importa `SPORTS_CATALOG` y `EXCLUSION_RENOVACION_TAXATIVA` desde [`lib/sports-quote-engine.js`](../../lib/sports-quote-engine.js) (sin duplicar literales de tarifas en el código) para inyectar dinámicamente los 5 rangos oficiales `DEC-01` (`AGENTS.md` §3.11) distinguiendo **Obra Nueva Llave en Mano** vs. **Renovación / Habilitación**, la exclusión de máquinas en `Recinto_Gimnasio` (`EARS-042-03`) y `EXCLUSION_RENOVACION_TAXATIVA` (`EARS-042-12`).
  - Exige audiencia colegios, condominios (`Ley 21.442`), clubes y privados RM (sin alta gama), prohibición de `remodela*`, uso de `"Acero Galvanizado"` sin marcas registradas (`T031.6`), reserva territorial sin literales `T036.2` (`prohibido` en minúsculas presente), `+56 9 2738 4075` (prohibido `63482439`), frontmatter `vertical: "deportivo"` y `category: "Recintos Deportivos"`, y doble CTA de cierre hacia `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` y `https://cal.com/cuatropuntas.com/visita-tecnica`.
  - En `--dry-run` sin API Key, `generatePostWithGemini()` devuelve un borrador deportivo válido que cumple `UN-05` (`vertical: "deportivo"`, `category: "Recintos Deportivos"`, sin `remodela*`, con `#cotizador`).

- **EARS-004-D05 (Portadas Deportivas, 5 Plantillas Tier 3 `< 100 KB` y Aislamiento Bidireccional):**
  - En `buildVisualPrompt(topicData)`, evaluar `isSportsPost(topicData) || isSportsTopicTitle(topicData.title)` **primero** (antes de `baño`, `remodel`, `acero`, `albañilería`), mapeando a 5 escenas deportivas en Santiago/RM (sin usar `"residential single-family house"`):
    1. `Camarines`: vestidores deportivos institucionales modernos con obra húmeda y ventilación natural (excluye `"baño"` residencial).
    2. `Gimnasio`: galpón deportivo estructural en acero galvanizado y panel aislante, radier afinado vacío sin máquinas ni equipamiento (agrega `gym machines, treadmills, dumbbells, weight racks` al `negativePrompt`).
    3. `Fútbol 7 / Futsal`: cancha de pasto sintético 50 mm con cierre perimetral y focos LED en RM.
    4. `Tenis`: cancha de tenis reglamentaria en carpeta acrílica o arcilla en RM.
    5. `Multicancha` (default deportivo): losa acrílica multipropósito demarcada con arcos y tableros en RM.
  - Incorporar **5 plantillas deportivas WebP** (`1200x675 px`, `< 100 KB`) en `public/blog/images/templates/` generadas mediante `processImageToWebp()` a partir de los renders `public/deportivo_*.webp`: `template-recintos-deportivos.webp` (Multicancha), `template-deportivo-futbol7.webp`, `template-deportivo-tenis.webp`, `template-deportivo-camarines.webp`, `template-deportivo-gimnasio.webp`.
  - `resolveFallbackAsset(category, slug, recentHashesOverride, options = {})` excluye las 5 plantillas deportivas de todo artículo residencial (junto al aislamiento vigente de `template-quinchos.webp`), y para artículos deportivos restringe `eligible` exclusivamente a las 5 plantillas deportivas (seleccionando por tipología en `options.title`/`slug` y rotando por `recentHashes`). Si las 5 estuvieran en `recentHashes`, `generateBlogCover()` pasa una calidad Pillow levemente diferenciada (`q = 71..79`) para garantizar unicidad SHA-256 en `T01.7`.

- **EARS-004-D06 (Self-Healing Deportivo y Compatibilidad `UN-05`):**
  - `auto-curate-and-publish.js` pasa `{ targetDraft: draftPath, error: publishErr.message, dryRun: options.dryRun }` a `selfHealBlog()`, y si `healRes.success` y `selectedTopic.id` existen, llama `markEvergreenTopicAsUsed()`.
  - En `repairDraftHeuristically()`: evaluar `isSportsPost(metadata) || isSportsTopicTitle(metadata.title)` **antes** que `baño`/`remodel`; incluir `'Recintos Deportivos'` y `'Precios & Remodelaciones'` en `validCategories`; ejecutar `sanitizeContent()` antes de escribir el `.md`; en vertical deportivo, reemplazar `/\bremodela(?:r|rse|cion|ciones|do|dos|da|das|ndo)?\b/gi` → `'renovación'` / `'renovar'` y eliminar coincidencias territoriales `UN-05.2` para romper bucles de error; usar cuerpo mínimo, `tags` y `faq` deportivos con CTA `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador`.

- **EARS-004-D07 (Workflow `.github/workflows/weekly-blog.yml`):**
  - En `workflow_dispatch.inputs`, agregar `vertical` (`type: choice`, `options: [auto, deportivo, residencial]`, `default: auto`).
  - Construir argumentos independientes en el paso de ejecución para soportar `--force-topic` y `--vertical` simultáneos y evitar flags vacíos bajo `cron`: solo agregar `--vertical="$INPUT_VERTICAL"` cuando `[ -n "$INPUT_VERTICAL" ] && [ "$INPUT_VERTICAL" != "auto" ]`.

- **EARS-004-D08 (Facebook Deportivo e IndexNow tras Auto-Reparación):**
  - En `scripts/publish-facebook.js` (`buildSocialCopy()`): cuando `isSportsPost(post)` sea `true`, emitir hashtags deportivos (`#RecintosDeportivos #MulticanchasChile #Cuatropuntas #InfraestructuraDeportiva`).
  - En `scripts/generate-facebook-card.py`: agregar a `HIGHLIGHT_KEYWORDS` los términos `"multicancha"`, `"multicanchas"`, `"cancha"`, `"canchas"`, `"fútbol"`, `"futsal"`, `"tenis"`, `"camarines"`, `"gimnasio"`, `"deportivo"`, `"deportivos"`.
  - Tras commit/push exitoso de `self-heal-blog.js --ci`, invocar `notifyIndexNow()` de forma no bloqueante (`REQ-HEAL-06`).

---

## 3. Alcance (Goals & Non-Goals), Alternativas Evaluadas y Riesgos/Límites

### 3.1. Goals & Non-Goals
- **Goals:** Publicación semanal automática 50/50 entre clúster deportivo (`geo-checklist-2026.md`) y residencial estacional (`DEC-05`) sin romper `T01.3`/`T01.4`/`T01.7`/`T036.2`; portadas deportivas aisladas `< 100 KB` sin colisiones SHA-256; recuperación sin bucles en `self-heal-blog.js`; alineación social en Facebook.
- **Non-Goals:** Eliminar o alterar los 23 posts históricos; crear nuevos endpoints en `api/`; automatizar campañas de pago (regidas por `Spec 042`).

### 3.2. Alternativas Evaluadas (The Alternatives Rule)
| Decisión | Alternativa rechazada | Razón técnica del rechazo |
| :--- | :--- | :--- |
| **Alternancia por `posts[0]` ordenado por `date`** | Balance por conteo acumulado total (23 residenciales vs 0 deportivos) | El conteo acumulado forzaría 23 semanas seguidas solo deportivas antes de volver a publicar residencial; leer `posts[0]` garantiza alternancia 1:1 semanal desde el día 1. |
| **Prioridad estacional `DEC-05` pre-YouTube/RSS con evaluación *lazy*** | Evaluar estacionalidad solo dentro de Evergreen pos-RSS | Con fuentes externas activas (YouTube/RSS), los temas de temporada (`Quincho` Ago–Feb / `Ampliacion` Mar–Jul) casi nunca salían elegidos (0 quinchos publicados hasta hoy). Hacer *lazy fetch* evita desperdiciar hasta 12 s de red cuando toca tema estacional o deportivo. |
| **5 plantillas WebP deportivas derivadas de `public/deportivo_*.webp`** | 1 única `template-recintos-deportivos.webp` | Con 1 plantilla, 2 fallbacks consecutivos sin API de imagen duplican el SHA-256 y rompen `T01.7` (`tests/blog-image-generation.spec.js`), además de exponer fuga al pool residencial si se filtra por `recentHashes`. |

### 3.3. Riesgos y Límites Conocidos
- **Agotamiento estacional dentro del semestre:** Hay 5 `Quincho` y 4 `Ampliacion` sin usar en `evergreen-topics.json`. Una vez consumidos en una temporada, el sistema transiciona automáticamente a YouTube/RSS/Evergreen residencial restante sin bloquearse, y reinicia elegibilidad por `lastUsedDate` (>= 180 días) para la temporada del año siguiente.
- **Saturación de `posts.json` en `checkAndRepairPostsJson()`:** Si ocurre una reconstrucción de emergencia de `posts.json`, leer `category` desde el HTML y ordenar por `date` preserva el estado de alternancia 50/50.

---

## 4. Criterios de Aceptación y Plan de Pruebas

1. **Verificación Sintáctica y Pre-Flight:** `node -c` sale con `0` sobre `scripts/auto-curate-and-publish.js`, `scripts/generate-blog-cover.js`, `scripts/preflight-check.js`, `scripts/self-heal-blog.js` y `scripts/publish-facebook.js`; `node scripts/preflight-check.js` retorna `0` validando las 5 nuevas plantillas deportivas `< 100 KB`.
2. **Suite Multi-Fuente y Alternancia (`tests/multi-source-curation.spec.js`):**
   - `T01.1`–`T01.6` vigentes en verde (`T01.2` con 31 temas y cobertura completa; `T01.3` retrocompatible sin `targetVertical`).
   - **Nuevos casos:** `resolveTargetVertical()` alternando según `posts[0]` y respetando `--vertical`/`--force-topic`; `selectNextTopicMultiSource()` en turno `'deportivo'` (aislamiento de duplicados, fallback a `SPORTS_CONTINGENCY_POOL` y ciclo 2 sin caer a residencial); turno `'residencial'` en Agosto–Febrero (`Quincho`) y Marzo–Julio (`Ampliacion`), reinicio anual (`>= 180 días`) y *lazy* skip de YouTube/RSS en modo deportivo/estacional.
3. **Suite Cron & Prompt Dual (`tests/blog-cron-automation.spec.js`):**
   - `T01.4` (residencial) y `T01.5` (`weekly-blog.yml`) vigentes en verde.
   - **Nuevos casos:** `buildGeminiPrompt()` deportivo validando tarifas `DEC-01` desde `SPORTS_CATALOG`, `EXCLUSION_RENOVACION_TAXATIVA`, exclusión de máquinas en gimnasios, prohibición de `remodela*`, `Acero Galvanizado`, `#cotizador`, ausencia de literales `T036.2`/`T031.6`, borrador `--dry-run` deportivo y validación en `weekly-blog.yml` de `inputs.vertical` + combinación segura en `cron`.
4. **Suite Portadas IA (`tests/blog-image-generation.spec.js`):**
   - `T01.1`–`T01.7` vigentes en verde (`0` SHA-256 duplicados).
   - **Nuevos casos:** `buildVisualPrompt()` para camarines con baños (no cae a casa/remodelación) y gimnasio (sin máquinas); aislamiento bidireccional de `resolveFallbackAsset()` (5 plantillas deportivas `< 100 KB` nunca asignadas a residencial ni viceversa) y unicidad SHA-256 ante 2 fallbacks deportivos seguidos.
5. **Self-Healing y Facebook (`tests/blog-automation.spec.js` `T01.8`, `tests/facebook-publisher.spec.js`):**
   - Nuevo caso `T01.8` deportivo (borrador con `"remodelación"` + sin imagen → rescatado por `selfHealBlog()`, limpia `remodela*`, asigna `Recintos Deportivos` + `vertical: 'deportivo'` + `#cotizador`) y prueba de `checkAndRepairPostsJson()` ordenado por `date` descendente preservando `category`/`vertical`.
   - Nuevo caso en `tests/facebook-publisher.spec.js` verificando `buildSocialCopy()` con hashtags deportivos para `vertical: 'deportivo'`.
6. **Cero Regresiones (`npx playwright test`):** Suite completa (incluyendo `spec-031`, `spec-034`, `spec-036`, `spec-042`, `seo-geo-optimization` y `verify`) en verde y `0` referencias a `gemini-1.5`, `gemini-2.0` o `gemini-2.5`.

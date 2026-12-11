# Especificación de Requerimientos: 004 - Piloto Automático Semanal de Blog, Curaduría Multi-Fuente, Portadas IA y Auto-Reparación

- **Feature ID:** `004_weekly_blog_cron_automation`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-03`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Única Fuente de Verdad:** [`AGENTS.md`](../../AGENTS.md) y [`docs/constitution.md`](../../docs/constitution.md)
- **Specs absorbidas:** `004_weekly_blog_cron_automation` (base), `019_blog_multi_source_curator` (completa), `012_automated_blog_cover_generation` (completa), `040_migracion_modelos_gemini_3_5` (`REQ-040-03` y `REQ-040-04`), más formalización operativa de [`scripts/preflight-check.js`](../../scripts/preflight-check.js) y [`scripts/self-heal-blog.js`](../../scripts/self-heal-blog.js)
- **Integraciones transversales:** `Spec 003` (`compileAndPublishPost`), `Spec 026` (`scripts/indexnow-notify.js`), `Spec 027` (`scripts/publish-facebook.js --mode=friday-new`), `Spec 031 (incl. ex-036)` (prompt SSOT sin exponer anillos logísticos ni `%` territoriales por comuna)
- **Suites de pruebas:** [`tests/blog-cron-automation.spec.js`](../../tests/blog-cron-automation.spec.js), [`tests/multi-source-curation.spec.js`](../../tests/multi-source-curation.spec.js), [`tests/blog-image-generation.spec.js`](../../tests/blog-image-generation.spec.js), [`tests/blog-automation.spec.js`](../../tests/blog-automation.spec.js) (`T01.8` Agente Centinela)
- **Archivos gobernados:** [`scripts/auto-curate-and-publish.js`](../../scripts/auto-curate-and-publish.js), [`scripts/generate-blog-cover.js`](../../scripts/generate-blog-cover.js), [`scripts/preflight-check.js`](../../scripts/preflight-check.js), [`scripts/self-heal-blog.js`](../../scripts/self-heal-blog.js), [`content/evergreen-topics.json`](../../content/evergreen-topics.json), `public/blog/images/templates/*.webp`, [`.github/workflows/weekly-blog.yml`](../../.github/workflows/weekly-blog.yml)

---

## Trazabilidad de Fusión y Reglas Derogadas

| Spec / Origen | Disposición | Detalle de Consolidación o Derogación |
| :--- | :--- | :--- |
| **Spec 004 (Base)** | Consolidada y actualizada a producción | **Derogado:** la curaduría monofuente exclusiva de YouTube y los modelos Gemini `1.5`/`2.0`/`2.5-flash`. Se consolida el flujo real completo de `.github/workflows/weekly-blog.yml` (Node 22, Pillow, `preflight-check.js`, curaduría + portada, Playwright, commit/push del blog, IndexNow, Facebook `--mode=friday-new` no bloqueante y `self-heal-blog.js --ci`). |
| **Spec 019 (`019_blog_multi_source_curator`)** | Absorbida íntegramente (`EARS-019-01` a `EARS-019-08`) | Formaliza la cascada real de 5 niveles y `content/evergreen-topics.json` (26 temas vigentes). **Derogado:** se purga la referencia a `Madera21` como fuente RSS activa (en código productivo solo se consulta `https://www.plataformaarquitectura.cl/cl/feed`). |
| **Spec 012 (`012_automated_blog_cover_generation`)** | Absorbida íntegramente (`EARS-012-01` a `EARS-012-09`) | Formaliza `scripts/generate-blog-cover.js`, la compresión en cascada Pillow → FFmpeg → Tier 3 WebP (`1200x675`, `< 100 KB`) y la rotación determinista de plantillas, con propagación a `og:image`, `twitter:image`, `TechArticle.image`, `<img>`, `posts.json` y tarjeta SSR. |
| **Spec 040 (`REQ-040-03`, `REQ-040-04`)** | Absorbidos | Reemplaza definitivamente `gemini-2.5-flash` y `gemini-2.5-flash-image` por las cadenas vigentes de Gemini 3.5/3.6/3.8 (texto) y Nano Banana 2.1 / Gemini 3.1/3-pro-image (imagen). |
| **`scripts/preflight-check.js`** | Formalizado (`REQ-PRE-01` a `REQ-PRE-05`) | Documentación formal basada 100% en el código operativo ejecutado previo a cada corrida en `weekly-blog.yml`. |
| **`scripts/self-heal-blog.js`** | Formalizado (`REQ-HEAL-01` a `REQ-HEAL-06`) | Documentación formal del Agente Centinela de auto-reparación (modelo alineado a `GEMINI_MODEL \|\| 'gemini-3.5-flash-lite'`, capa heurística determinista Zero-API, reconstrucción de `posts.json`, portada Tier 3 y `--ci`). |

---

## 1. Resumen Ejecutivo y Propósito

Automatizar de extremo a extremo el ciclo editorial semanal del blog de Constructora Cuatropuntas SpA mediante un pipeline desatendido y resiliente ejecutado todos los viernes por GitHub Actions. El sistema combina cinco subsistemas integrados:

1. **Diagnóstico Pre-Flight (`scripts/preflight-check.js`):** Valida entorno, permisos, integridad de `posts.json`, disponibilidad de Pillow y plantillas WebP Tier 3 antes de generar contenido.
2. **Motor de Curaduría Multi-Fuente (`scripts/auto-curate-and-publish.js` + `content/evergreen-topics.json`):** Cascada jerárquica de 5 niveles con deduplicación semántica bidireccional contra `public/blog/posts.json`.
3. **Redacción Editorial SSOT con Gemini 3.5+ (`auto-curate-and-publish.js`):** Genera artículos técnicos B2C alineados a `AGENTS.md` y a `Spec 031 (incl. ex-036)`.
4. **Generación y Optimización de Portadas IA (`scripts/generate-blog-cover.js`):** Produce portadas únicas WebP `1200x675 px` (`< 100 KB`) con degradación controlada Pillow → FFmpeg → Tier 3 WebP.
5. **Agente Centinela de Auto-Reparación (`scripts/self-heal-blog.js`):** Rescata borradores rotos, metadatos faltantes, portadas ausentes o `posts.json` corrupto en un máximo de 2 intentos tanto en línea como bajo `if: failure()` en CI.

---

## 2. Requisitos Funcionales (Notación EARS)

### 2.1. Curaduría Multi-Fuente y Deduplicación (`UB-01`, `UB-02`, `ST-01`, `EARS-019-01` a `EARS-019-06`)

- **UB-01 / EARS-019-01 (Fuente 1 — RSS YouTube `@ConstruirSimple`):** **Cuando** el piloto automático inicie la búsqueda de temas (sin `--force-topic`), el sistema **deberá** consultar el feed RSS público `https://www.youtube.com/feeds/videos.xml?channel_id=UCigCwSjY7u0zslMU1iMAGPA` con timeout de `6000 ms` y `User-Agent: Mozilla/5.0 (compatible; CuatropuntasBlogBot/1.0)`. **Si** la consulta falla (HTTP no-200 o timeout), **deberá** registrar `[CURATOR WARNING]` y continuar a la Fuente 2 sin abortar.
- **ST-01 (Filtro de Contenido No Apto en YouTube):** **Mientras** `extractViableTopics()` procese entradas `<entry>` del XML de YouTube, **deberá** descartar títulos que comiencen con `#`, contengan `>= 2` hashtags o tengan menos de `4` palabras sustantivas (`length > 2`), limpiando hashtags residuales de los títulos aceptados.
- **EARS-019-02 (Fuente 2 — RSS Arquitectura Chilena):** El sistema **deberá** consultar el feed RSS de Plataforma Arquitectura Chile (`https://www.plataformaarquitectura.cl/cl/feed`) con timeout de `6000 ms`, parsear ítems RSS 2.0 y Atom (`<item>` / `<entry>`) extrayendo `title`, `url` y `date`, limpiar sufijos editoriales del medio y descartar títulos menores a 5 caracteres. Ante fallo o timeout, registra `[CURATOR WARNING]` y delega a la Fuente 3 sin abortar.
- **EARS-019-03 (Fuente 3 — Catálogo Evergreen Local):** El repositorio **deberá** mantener `content/evergreen-topics.json` con al menos `25` temas técnicos y comerciales (actualmente `26`) distribuidos equilibradamente entre las categorías clave (*Casas Nuevas*, *Segundos Pisos & Ampliaciones*, *Remodelaciones*, *Quinchos* y *Materiales/Normativa*), cada uno con `id`, `title`, `category`, `service`, `keywords`, `intent`, `used` y `lastUsedDate`.
- **EARS-019-04 (Cascada Jerárquica de 5 Niveles):** **Cuando** se invoque `selectNextTopicMultiSource()`, el sistema **deberá** evaluar en orden estricto:
  1. Candidatos viables no duplicados de YouTube (`source: 'youtube'`).
  2. Candidatos viables no duplicados de RSS Arquitectura (`source: 'architecture_rss'`).
  3. Temas no usados (`used: false`) del Catálogo Evergreen (`source: 'evergreen_catalog'`); si todos están marcados como usados, aplica **reset cíclico** ordenando por `lastUsedDate` más antiguo.
  4. Banco de contingencia en memoria `CONTINGENCY_TOPIC_POOL` (5 temas técnicos de construcción en Chile; `source: 'contingency_pool'`).
  5. Fallback de emergencia último recurso (`"Guía de Presupuestos y Sistemas Constructivos en Santiago de Chile 2026"`, `category: "Precios & Cotización"`, `source: 'contingency_pool'`).
- **UB-02 / EARS-019-05 (Deduplicación Semántica Bidireccional):** **Antes** de aceptar cualquier tema candidato, `filterDuplicateTopics()` **deberá** contrastarlo contra todos los registros de `public/blog/posts.json` normalizando a minúsculas sin tildes ni puntuación y excluyendo `STOP_WORDS`. Todo candidato cuyo título se contenga mutuamente con un título existente o comparta `>= 2` palabras significativas (`length >= 3`) con un título o `slug` existente **deberá** descartarse como duplicado.
- **EARS-019-06 (Marcado de Consumo Evergreen):** **Cuando** un tema proveniente de `content/evergreen-topics.json` (con propiedad `id`) se compile y publique exitosamente (fuera de `--dry-run`), `markEvergreenTopicAsUsed()` **deberá** persistir `used: true` y `lastUsedDate: YYYY-MM-DD` en el catálogo.

### 2.2. Redacción Editorial SSOT y Modelos Gemini Texto (`UB-03`, `UB-04`, `EARS-019-07`, `REQ-040-03`, `ST-02`, `UN-03`)

- **UB-03 / EARS-019-07 (Protocolo Editorial SSOT y Spec 031 / ex-036):** El prompt inyectado por `buildGeminiPrompt()` **deberá** exigir:
  - Enfoque 100% B2C para propietarios de viviendas en la Región Metropolitana de Santiago (vocabulario chileno: OGUC, DOM, Serviu, SEC TE1, NCh853 Zona 3 RM, Acero Galvanizado, Panel SIP, Albañilería, hormigón H-20/H-25).
  - Matriz oficial de precios netos `+IVA` (`AGENTS.md`): Casas Nuevas 19/21/25 UF/m², Segundos Pisos 22/24/27 UF/m², Quinchos 12/15 UF/m², Remodelaciones 11–13 UF/m², Baños 65–95 UF, Cocinas 90–160 UF.
  - **Restricción de confidencialidad comercial (`Spec 031`, incl. `ex-036`):** Explicar que los presupuestos preliminares consideran tipo de obra, condiciones del terreno, valor de suelo, lejanía de la urbe de Santiago, baja escala (`< 40 m²: +8%`) y etapa de arquitectura/DOM (`+8%` / `-3%` / `-6%`), **prohibiendo explícitamente exponer anillos logísticos o porcentajes territoriales por comuna**.
  - Ecosistema oficial de canales: WhatsApp `+56 9 2738 4075` (`https://wa.me/56927384075`), Cotizador (`https://www.cuatropuntas.com/#cotizador`), Agenda (`https://cal.com/cuatropuntas.com/visita-tecnica`) y prohibición expresa del número purgado `63482439`.
  - Frontmatter YAML válido con tabla comparativa GFM, bloque cita `>`, FAQs (`question`/`answer`) y doble CTA de cierre.
- **REQ-040-03 (Cadena de Modelos Gemini Texto 3.5+):** `generatePostWithGemini()` **deberá** usar `'gemini-3.5-flash-lite'` como modelo por defecto (con auto-descubrimiento opcional vía `GET /v1beta/models` filtrando modelos compatibles con `generateContent` en la familia `flash-lite` / `3.5-flash` / `3.6-flash`) y reintentar automáticamente ante errores de cuota o disponibilidad (`429`/`503`) en la lista deduplicada:
  1. `modelName` (descubierto o `'gemini-3.5-flash-lite'`)
  2. `'gemini-3.5-flash-lite'`
  3. `'gemini-3.6-flash'`
  4. `'gemini-3.8-flash'`
  Quedan estrictamente prohibidos modelos heredados `gemini-1.5-*`, `gemini-2.0-*` y `gemini-2.5-*`. El texto retornado se limpia de cercas ` ```markdown ` y se pasa por `sanitizeContent()`.
- **UB-04 (Persistencia de Borrador y Compilación Canónica):** El orquestador **deberá** guardar el borrador resultante en `content/drafts/${slug}.md` (respetando la ruta `image` resuelta y el flag opcional `--post-date=YYYY-MM-DD` / `--date=YYYY-MM-DD`) e invocar a `compileAndPublishPost()` de `scripts/publish-blog.js`.
- **ST-02 (Modo Simulación `--dry-run`):** **Mientras** `auto-curate-and-publish.js` se ejecute con `--dry-run`, **deberá** simular la curaduría, redacción (con borrador local sintético si no hay API Key) y portada sin escribir en `public/` ni modificar `posts.json`, `public/blog/index.html`, `public/sitemap.xml` ni `content/evergreen-topics.json`.
- **UN-03 (Ausencia de Credenciales Gemini en Modo Real):** **Si** no existen `GOOGLE_GENERATIVE_AI_API_KEY` ni `GEMINI_API_KEY` en modo no-`dry-run`, `generatePostWithGemini()` **deberá** lanzar un error semántico explícito sin corromper archivos del repositorio.

### 2.3. Generación y Optimización de Portadas IA (`EARS-012-01` a `EARS-012-09`, `EARS-019-08`, `REQ-040-04`)

- **EARS-012-01 (Unicidad Física de Portada):** Cada artículo generado **deberá** vincularse a un archivo único `public/blog/images/${slug}.webp` (ruta web `/blog/images/${slug}.webp`).
- **EARS-012-02 (Prompt Arquitectónico y Negative Prompt Estricto):** `buildVisualPrompt()` **deberá** construir un prompt fotográfico arquitectónico residencial en Santiago de Chile adaptado a la materialidad del artículo (Acero Galvanizado, Panel SIP, Albañilería, Quincho, Remodelación o envolvente térmica Zona 3 RM) con iluminación natural, acompañado de un `negativePrompt` que prohíba mansiones de lujo, piscinas, personas, rostros, siluetas, textos, logotipos, marcas de agua y estética de render 3D sintético.
- **REQ-040-04 (Cadena de Modelos Gemini Imagen):** Cuando exista una API Key válida (no ficticia), `generateBlogCover()` **deberá** intentar secuencialmente la generación multimodal de imagen sobre la lista de modelos vigentes:
  1. `'gemini-nano-banana-2.1'`
  2. `'gemini-3.1-flash-lite-image'`
  3. `'gemini-3.1-flash-image'`
  4. `'gemini-3-pro-image'`
  5. `'nano-banana-pro-preview'`
  Queda purgado `'gemini-2.5-flash-image'`.
- **EARS-012-03 / EARS-019-08 / EARS-012-09 (Presupuesto LCP y Compresión Multi-Tier):** `processImageToWebp()` **deberá** producir un archivo WebP (`RIFF...WEBP`) de `1200x675 px` (16:9 exacto) con peso estrictamente `< 100 KB` (`102,400` bytes), operando en cascada de 3 tiers:
  - **Tier 1 — Python Pillow:** Conversión a RGB, recorte centrado 16:9, redimensionamiento `LANCZOS` y bucle de calidad descendente `[80, 72, 65, 55, 45, 38, 30]` (`method=6`) deteniéndose apenas el tamaño sea `< 100 KB`.
  - **Tier 2 — FFmpeg (`libwebp`):** Filtro `scale=1200:675:force_original_aspect_ratio=increase,crop=1200:675` con calidades `[80, 70, 60, 50]`.
  - **Tier 3 — Zero-Dependency Resilient Fallback:** Si no hay herramientas externas disponibles (`forceNoExternalTools` o fallo de ejecución), copia directa si la entrada ya es `.webp` o copia de una plantilla WebP pre-optimizada (`< 100 KB`) desde `public/blog/images/templates/`.
- **EARS-012-04 (Sincronización en Frontmatter y HTML):** `auto-curate-and-publish.js` **deberá** inyectar `image: "/blog/images/${slug}.webp"` en el frontmatter del borrador y pasarlo a `compileAndPublishPost()`, garantizando su propagación a `og:image`, la imagen destacada `<img>`, `posts.json` y la tarjeta SSR en `public/blog/index.html`.
- **EARS-012-05 / EARS-012-06 (Integración en el Ciclo Semanal):** **Cuando** se genere el borrador Markdown con Gemini, el pipeline **deberá** invocar inmediatamente `generateBlogCover(selectedTopic, slug, options)` y comprimir el buffer recibido antes de compilar con `publish-blog.js`.
- **EARS-012-07 (Simulación `--dry-run`):** **Mientras** `options.dryRun` sea `true`, `generateBlogCover()` **deberá** generar y registrar el prompt en consola sin consumir cuota de API ni escribir archivos en `public/blog/images/`.
- **EARS-012-08 (Graceful Fallback con Rotación Determinista):** **Si** la API de imagen falla por cuota (`429`), red, permisos o clave inválida, `generateBlogCover()` **no deberá** abortar el pipeline; **deberá** resolver una plantilla WebP limpia vía `resolveFallbackAsset(category, slug)` —que selecciona determinísticamente entre las plantillas en `public/blog/images/templates/` mediante hash de `${slug}-${category}` para evitar repeticiones consecutivas— y materializar `public/blog/images/${slug}.webp` (`< 100 KB`).

### 2.4. Diagnóstico Pre-Flight (`scripts/preflight-check.js`)

- **REQ-PRE-01 (Auditoría de Credenciales):** El script **deberá** verificar la presencia y formato mínimo (`length >= 15` y sin subcadena `'FAKE'`) de `GEMINI_API_KEY` o `GOOGLE_GENERATIVE_AI_API_KEY`, registrando `ok` o `warn` (sin bloquear ejecución offline/contingencia).
- **REQ-PRE-02 (Auditoría de Directorios y Permisos de Escritura):** El script **deberá** verificar los directorios `public/blog/posts`, `public/blog/images`, `public/blog/images/templates` y `content/drafts`, creándolos recursivamente si no existen y validando escritura real mediante un archivo temporal `.preflight_test_*.tmp` que se elimina inmediatamente; cualquier fallo marca `error` fatal.
- **REQ-PRE-03 (Integridad de Catálogos):** El script **deberá** validar que `public/blog/posts.json` sea JSON parseable (`error` fatal si está corrupto; `warn` si aún no existe) y comprobar la existencia de `public/sitemap.xml` (`warn` si no existe).
- **REQ-PRE-04 (Motor de Compresión Pillow):** El script **deberá** probar `python` y `python3` ejecutando `from PIL import Image; print("OK")`, reportando `ok` si está disponible o `warn` indicando uso de fallbacks.
- **REQ-PRE-05 (Auditoría de Plantillas WebP Tier 3 y Código de Salida):** El script **deberá** verificar la existencia de `public/blog/images/templates/` (`error` si no existe), al menos `5` archivos `.webp` (`warn` si hay menos) y que cada plantilla tenga tamaño `0 < size < 100 KB` (`error` si alguna plantilla es vacía o `>= 100 KB`). Al finalizar, retorna código de salida `1` si hubo cualquier `error`, o `0` si todos los chequeos críticos pasaron.

### 2.5. Agente Centinela de Auto-Reparación (`scripts/self-heal-blog.js`)

- **REQ-HEAL-01 (Disparo En Línea y en CI):** El Agente Centinela (`selfHealBlog()`) **deberá** soportar:
  1. Invocación programática en línea desde `scripts/auto-curate-and-publish.js` ante fallo de `compileAndPublishPost()` o excepción global no controlada del proceso CLI.
  2. Invocación directa por CLI (`node scripts/self-heal-blog.js [--ci] [--dry-run] [--draft=<ruta>]`), ejecutada automáticamente en `.github/workflows/weekly-blog.yml` con `--ci` bajo condición `if: failure()`.
- **REQ-HEAL-02 (Reparación de `posts.json` Corrupto):** Al iniciarse, `checkAndRepairPostsJson()` **deberá** verificar la integridad de `public/blog/posts.json`. **Si** el archivo falta, no es JSON válido o no es un arreglo, **deberá** reconstruirlo escaneando todos los `.html` en `public/blog/posts/` y extrayendo `<title>`, `<meta name="description">`, `datePublished` y `og:image`.
- **REQ-HEAL-03 (Selección y Diagnóstico Forense de Borrador):** `findTargetDraft()` **deberá** localizar el borrador explícito (`--draft`) o el archivo `.md` más reciente (por `mtime`) en `content/drafts/`. `diagnoseDraft()` **deberá** auditar delimitadores YAML `---`, presencia de `title`, `slug`, `category`, `date` (`YYYY-MM-DD`), longitud del cuerpo (`>= 50` caracteres) y existencia física en disco de la imagen declarada.
- **REQ-HEAL-04 (Bucle de Reparación Dual Acotado a 2 Intentos):** `selfHealBlog()` **deberá** ejecutar un bucle acotado a `maxAttempts = 2` (por defecto):
  - **Capa Cognitiva (Intento 1, si existe API Key válida):** `repairDraftWithGemini()` invoca el modelo **`process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'`** instruyendo reconstruir exclusivamente el Markdown con Frontmatter YAML canónico y respetando la prohibición del número purgado `63482439`.
  - **Capa Heurística Determinista (Zero-API, fallback automático o intento 2):** `repairDraftHeuristically()` deduce título (desde H1 o nombre de archivo), `slug` en kebab-case, fecha `YYYY-MM-DD`, categoría canónica por palabras clave, `excerpt` (hasta 155 chars), `tags`, `faq` de respaldo y cuerpo técnico mínimo si `< 50` chars, reescribiendo un bloque YAML canónico estricto en disco.
- **REQ-HEAL-05 (Garantía de Portada Tier 3 y Recompilación):** Antes de recompilar, `ensureValidCoverImage()` **deberá** verificar la existencia física de `public/blog/images/${slug}.webp` y, si falta, copiar la plantilla Tier 3 devuelta por `resolveFallbackAsset(metadata.category)`. A continuación invoca `compileAndPublishPost({ ...metadata, content }, { dryRun })`.
- **REQ-HEAL-06 (Auto-Commit Resolutivo con `--ci`):** **Cuando** `selfHealBlog()` complete la recuperación con `options.ci === true`, **deberá** configurar `github-actions[bot]`, ejecutar `git add public/blog/ content/drafts/ public/sitemap.xml`, `git commit -m "fix(blog): auto-healed blog post publication [skip ci]"`, `git pull --rebase origin main` y `git push origin main`.

### 2.6. Orquestación Semanal en GitHub Actions (`.github/workflows/weekly-blog.yml`)

- **EV-01 (Disparo Programado Cron):** **Cuando** el cron alcance `0 12 * * 5` (viernes 12:00 UTC / 09:00 AM Chile Continental), `.github/workflows/weekly-blog.yml` **deberá** ejecutar el job `curate-and-publish` sobre `ubuntu-latest` con `permissions: contents: write`.
- **EV-02 (Disparo Manual `workflow_dispatch`):** El workflow **deberá** permitir ejecución manual con el parámetro opcional `force_topic` (pasado como `--force-topic="..."` a `auto-curate-and-publish.js`).
- **EV-03 (Secuencia Canónica de Pasos y Publicación Verificada):** El workflow **deberá** ejecutar en orden:
  1. `actions/checkout@v4` (`fetch-depth: 0`) y `actions/setup-node@v4` (`node-version: 22`, cache `npm`).
  2. Instalación de Python Pillow (`pip install pillow`) y `npm ci`.
  3. Diagnóstico pre-vuelo: `node scripts/preflight-check.js`.
  4. Curaduría, generación de borrador, portada WebP y compilación: `node scripts/auto-curate-and-publish.js`.
  5. Instalación de Playwright Chromium y ejecución de la compuerta de calidad: `npx playwright test tests/blog-automation.spec.js tests/blog-image-generation.spec.js`.
  6. Commit y push del artículo compilado a `main` como `github-actions[bot]` (`if: success()`, `git add public/blog/ content/ public/sitemap.xml`, mensaje `chore(blog): auto-publish weekly article [skip ci]`, `git pull --rebase --autostash origin main`, `git push origin main`).
  7. Notificación de indexación instantánea (`if: success()`, `continue-on-error: true`, `Spec 026`): `node scripts/indexnow-notify.js`.
  8. Publicación del nuevo artículo en Facebook (`if: success()`, `continue-on-error: true`, `Spec 027`): `node scripts/publish-facebook.js --mode=friday-new` (validando `FB_PAGE_ACCESS_TOKEN` con advertencia no bloqueante si falta, y sincronizando `content/social/` y `public/blog/social/` si hubo cambios). De este modo, ningún fallo de Meta Graph API puede bloquear ni revertir la publicación del artículo del blog.
- **UN-04 (Compuerta de Calidad y Activación de Self-Healing ante Fallos):** **Si** las pruebas de Playwright o cualquier paso previo fallan, el workflow **deberá** abortar el paso normal de commit/push y disparar el paso final con `if: failure()`: `node scripts/self-heal-blog.js --ci`.

---

## 3. Criterios de Aceptación Técnicos

1. **Verificación Sintáctica:** `node -c` retorna `0` sobre `scripts/auto-curate-and-publish.js`, `scripts/generate-blog-cover.js`, `scripts/preflight-check.js` y `scripts/self-heal-blog.js`.
2. **Pre-Flight Operativo:** `node scripts/preflight-check.js` retorna código `0` verificando directorios, `posts.json`, `sitemap.xml`, Pillow y plantillas WebP Tier 3 (`< 100 KB`).
3. **Suite Cron & Prompt SSOT (`tests/blog-cron-automation.spec.js`):** Valida extracción/filtrado de YouTube, deduplicación, inyección SSOT (incluyendo precios oficiales, `+56 9 2738 4075`, Cal.com, prohibición del número purgado `63482439` y ausencia de anillos logísticos) y sintaxis de `.github/workflows/weekly-blog.yml`.
4. **Suite Multi-Fuente y Evergreen (`tests/multi-source-curation.spec.js`):** Valida `content/evergreen-topics.json` (`>= 25` temas con cobertura de los 4 servicios), cascada jerárquica YouTube → RSS Arquitectura → Evergreen → Contingencia, resiliencia ante red caída y marcado de consumo.
5. **Suite Portadas IA y Compresión (`tests/blog-image-generation.spec.js`):** Valida `buildVisualPrompt()`, compresión WebP `1200x675` `< 100 KB`, cabecera `RIFF...WEBP`, graceful fallback ante API Key inválida, Tier 3 sin dependencias externas (`forceNoExternalTools: true`) y propagación en `publish-blog.js`.
6. **Suite Self-Healing (`tests/blog-automation.spec.js`, `T01.8`):** Valida que `selfHealBlog()` repara un borrador corrupto sin frontmatter/fecha/slug/imagen, genera portada WebP `< 100 KB`, compila el HTML y sincroniza `posts.json` sin dejar suciedad en `public/sitemap.xml`.
7. **Cero Remanentes de Modelos Deprecados:** Búsqueda sobre `scripts/auto-curate-and-publish.js` y `scripts/generate-blog-cover.js` confirma `0` referencias a `gemini-1.5`, `gemini-2.0` o `gemini-2.5`.

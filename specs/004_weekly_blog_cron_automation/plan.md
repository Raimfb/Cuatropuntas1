# Plan Técnico: Spec 004 — Alternancia 50/50, Estacionalidad DEC-05, Portadas y Self-Healing Deportivo

- **Estado:** `IMPLEMENTED` (Alternancia 50/50, estacionalidad DEC-05 y vertical deportivo implementados y verificados el `2026-12-16`)
- **Feature ID:** `004_weekly_blog_cron_automation`
- **Spec:** [`spec.md`](./spec.md) · **Tasks:** [`tasks.md`](./tasks.md)
- **Última actualización:** `2026-12-16`

---

## 1. Frontera Cerrada de Archivos (Write Allowlist)

Solo se intervendrán o crearán los siguientes archivos para completar `Spec 004`:

1. [`content/evergreen-topics.json`](../../content/evergreen-topics.json) (etiquetado `vertical`/`season` en 26 existentes + 5 pilares deportivos `eg-dep-01`..`05`)
2. 5 plantillas Tier 3 deportivas (`1200x675`, WebP `< 100 KB`, generadas vía `processImageToWebp()` desde `public/deportivo_*.webp`):
   - `public/blog/images/templates/template-recintos-deportivos.webp` (desde `public/deportivo_multicancha.webp`)
   - `public/blog/images/templates/template-deportivo-futbol7.webp` (desde `public/deportivo_futbol7.webp`)
   - `public/blog/images/templates/template-deportivo-tenis.webp` (desde `public/deportivo_tenis.webp`)
   - `public/blog/images/templates/template-deportivo-camarines.webp` (desde `public/deportivo_camarines.webp`)
   - `public/blog/images/templates/template-deportivo-gimnasio.webp` (desde `public/deportivo_gimnasio.webp`)
3. [`scripts/auto-curate-and-publish.js`](../../scripts/auto-curate-and-publish.js)
4. [`scripts/generate-blog-cover.js`](../../scripts/generate-blog-cover.js)
5. [`scripts/self-heal-blog.js`](../../scripts/self-heal-blog.js)
6. [`scripts/publish-facebook.js`](../../scripts/publish-facebook.js)
7. [`scripts/generate-facebook-card.py`](../../scripts/generate-facebook-card.py)
8. [`.github/workflows/weekly-blog.yml`](../../.github/workflows/weekly-blog.yml)
9. Suites de prueba:
   - [`tests/multi-source-curation.spec.js`](../../tests/multi-source-curation.spec.js)
   - [`tests/blog-cron-automation.spec.js`](../../tests/blog-cron-automation.spec.js)
   - [`tests/blog-image-generation.spec.js`](../../tests/blog-image-generation.spec.js)
   - [`tests/blog-automation.spec.js`](../../tests/blog-automation.spec.js) (caso `T01.8` deportivo + `checkAndRepairPostsJson`)
   - [`tests/facebook-publisher.spec.js`](../../tests/facebook-publisher.spec.js)

*(Dependencias leídas sin modificar: `lib/sports-quote-engine.js`, `lib/knowledge-retriever.js`, `scripts/indexnow-notify.js`, `scripts/publish-blog.js` gobernado por `Spec 003`.)*

---

## 2. Contratos y Lógica Exacta por Archivo

### 2.1. `content/evergreen-topics.json` (`EARS-004-D01`)
- Conservar íntegros los 26 objetos actuales (`eg-01`..`eg-26`), agregando:
  - `vertical: "residencial"` en todos (`eg-01`..`eg-26`).
  - `season: "ago-feb"` cuando `service === "Quincho"` (`eg-17`..`eg-21`).
  - `season: "mar-jul"` cuando `service === "Ampliacion"` (`eg-06`..`eg-11`, `eg-26`).
  - `season: null` en los demás residenciales (`Casas Nuevas`, `Remodelacion`, `Normativa & DOM`).
- Anexar `eg-dep-01`..`eg-dep-05` con los 5 títulos exactos de `.agents/skills/seo-geo-leadgen-auditor/references/geo-checklist-2026.md` (`L24-L28`), `category: "Recintos Deportivos"`, `service: "Recintos Deportivos"`, `vertical: "deportivo"`, `season: null`, `used: false`, `lastUsedDate: null`, `keywords` (`>= 3`) e `intent`, libres de marcas registradas (`T031.6`).

### 2.2. `scripts/auto-curate-and-publish.js` (`EARS-004-D02`..`D04`)
1. **Imports compartidos:**
   - `const { isSportsPost, resolvePostVertical, sanitizeContent, sanitizeSlug } = require('./publish-blog');`
   - `const { SPORTS_CATALOG, EXCLUSION_RENOVACION_TAXATIVA } = require('../lib/sports-quote-engine');`
   - `const { isSportsQuery, normalizeText } = require('../lib/knowledge-retriever');`
2. **Detección unificada y alternancia (`EARS-004-D02`):**
   - `isSportsTopicTitle(title)`: normaliza NFD sin tildes y evalúa `isSportsQuery(title)` **o** `/\b(camar[ií]n|espacios?\s+deportivos?|recintos?\s+deportivos?)\b/i`.
   - `resolveTargetVertical(existingPosts = [], forcedVertical = null, forceTopic = null)`:
     - Si `forcedVertical` es `'auto'` o `''` o `null`/`undefined`: ignorarlo como override.
     - Si `forcedVertical` es `'deportivo'` o `'residencial'` (case-insensitive): retornarlo. Si recibe otro valor no vacío, lanzar `Error`.
     - Si existe `forceTopic`: retornar `isSportsTopicTitle(forceTopic) ? 'deportivo' : 'residencial'`.
     - Si `!Array.isArray(existingPosts) || existingPosts.length === 0`: retornar `'residencial'`.
     - Tomar `existingPosts[0]`: retornar `isSportsPost(existingPosts[0]) ? 'residencial' : 'deportivo'`.
3. **Deduplicación aislada y `SPORTS_CONTINGENCY_POOL` (`EARS-019-05`, `EARS-004-D03`):**
   - `filterDuplicateTopics(candidateTopics, existingPosts = [], options = {})`: si `options.vertical === 'deportivo'`, filtrar `existingPosts` a `existingPosts.filter(p => isSportsPost(p))`; si `options.vertical === 'residencial'`, filtrar a `existingPosts.filter(p => !isSportsPost(p))`; si `options.vertical` se omite, usar todo `existingPosts`.
   - `SPORTS_CONTINGENCY_POOL`: 5 temas deportivos complementarios (`vertical: 'deportivo'`, `category: 'Recintos Deportivos'`, `service: 'Recintos Deportivos'`) que cubren iluminación LED + SEC TE1 en canchas, cierres perimetrales de alto impacto, carpetas acrílicas vs pasto sintético 50 mm, accesibilidad Ley 20.422 en colegios y mantención de superficies deportivas — redactados para no compartir `>= 2` palabras clave significativas con `eg-dep-01..05` ni contener `remodela*`.
   - `getSantiagoDateParts(referenceDate = new Date())`: usa `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' })` para obtener `{ year, month, isoDate }` sin desfase UTC.
   - `isSeasonalTopicEligible(topic, activeSeason, todayIso)`: `topic.season === activeSeason && (!topic.used || daysBetween(topic.lastUsedDate, todayIso) >= 180)`.
   - `selectNextTopicMultiSource({ youtubeTopics = [], rssTopics = [], evergreenTopics = [], existingPosts = [], targetVertical = null, referenceDate = new Date() } = {})`:
     - Si `targetVertical == null`: preserva cascada original `T01.3`.
     - Si `targetVertical === 'deportivo'`:
       1. `evergreenTopics` (`t.vertical === 'deportivo'`, `!t.used`) filtrados con `{ vertical: 'deportivo' }`.
       2. `SPORTS_CONTINGENCY_POOL` filtrados con `{ vertical: 'deportivo' }`.
       3. Reset cíclico sobre `evergreenTopics` deportivos + `SPORTS_CONTINGENCY_POOL` ordenados por `lastUsedDate` más antiguo, agregando sufijo diferencial al título (` (Actualización ${year} RM)`) si ya existe un slug igual en `existingPosts`.
     - Si `targetVertical === 'residencial'`:
       1. `activeSeason = (month >= 8 || month <= 2) ? 'ago-feb' : 'mar-jul'`. Buscar en `evergreenTopics` (`(t.vertical || 'residencial') === 'residencial'`) elegibles estacionales (`isSeasonalTopicEligible`) filtrados con `{ vertical: 'residencial' }`.
       2. YouTube filtrado con `{ vertical: 'residencial' }`.
       3. RSS filtrado con `{ vertical: 'residencial' }`.
       4. Evergreen residencial restante (`!t.used` o reset cíclico ordenado por `lastUsedDate`), filtrado con `{ vertical: 'residencial' }`.
       5. `CONTINGENCY_TOPIC_POOL` → fallback de emergencia residencial.
4. **Evaluación *lazy* en `autoCurateAndPublish(options = {})`:**
   - Parsear CLI `--vertical=...` en `require.main === module`.
   - Calcular `const targetVertical = resolveTargetVertical(existingPosts, options.vertical, options.forceTopic);`.
   - En `forceTopic`: asignar `vertical: targetVertical` y `category: targetVertical === 'deportivo' ? 'Recintos Deportivos' : 'Materiales & Sistemas'` (y si Gemini devuelve una categoría residencial distinta de `'Materiales & Sistemas'` en modo residencial, respetarla).
   - Sin `forceTopic`:
     - Cargar `evergreenTopics`.
     - Si `targetVertical === 'deportivo'` **o** si `targetVertical === 'residencial'` y existe al menos 1 tema estacional elegible (`selectNextTopicMultiSource({ youtubeTopics: [], rssTopics: [], evergreenTopics, existingPosts, targetVertical: 'residencial', referenceDate: options.referenceDate })` con `source === 'evergreen_catalog'` y `selectedTopic.season === activeSeason`): **NO** llamar `fetchYouTubeRssFeed` ni `fetchArchitectureRssFeed`.
     - Solo si hace falta ir a fuentes externas, ejecutar `fetchYouTubeRssFeed` y `fetchArchitectureRssFeed` y volver a llamar `selectNextTopicMultiSource(...)`.
5. **Prompt dual en `buildGeminiPrompt(topicData)` (`EARS-004-D04`):**
   - Si `topicData.vertical !== 'deportivo'` (o `!isSportsPost(topicData)`): mantener el prompt actual sin cambios (`T01.4`, `T01.6`, `T031.5`, `T036.2`).
   - Si es deportivo: construir tabla resumen dinámica leyendo `Object.values(SPORTS_CATALOG)` (etiqueta, área `[minArea–maxArea]`, min/max de `RenovacionExistente` y `ObraNueva`), inyectar `EXCLUSION_RENOVACION_TAXATIVA` y la exclusión de máquinas en `Recinto_Gimnasio`, exigir `"Acero Galvanizado"`, prohibir `remodela*`, exigir reserva territorial sin incluir literales `T036.2` (y manteniendo la palabra `"prohibido"`), frontmatter `vertical: "deportivo"` y `category: "Recintos Deportivos"`, y doble CTA a `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` y `https://cal.com/cuatropuntas.com/visita-tecnica`.
   - En `--dry-run` sin API Key: retornar borrador deportivo conforme a `UN-05`.
6. **Persistencia de borrador, compilación y rescate (`UB-04`, `EARS-004-D06`):**
   - Sincronizar `vertical`, `category`, `image` y `date` en frontmatter, sanear `slug` con `sanitizeSlug()` y contenido con `sanitizeContent()` **antes** de escribir `content/drafts/${slug}.md` (también en `--dry-run`).
   - Al llamar `compileAndPublishPost({ ...metadata, vertical: selectedTopic.vertical, image: coverPath, content })`, si lanza error pasar `{ targetDraft: draftPath, error: publishErr.message, dryRun: options.dryRun }` a `selfHealBlog()`, y si `healRes.success` marcar `markEvergreenTopicAsUsed(EVERGREEN_CATALOG_PATH, selectedTopic.id)` si aplica.
   - Exportar `resolveTargetVertical`, `isSportsTopicTitle`, `SPORTS_CONTINGENCY_POOL` en `module.exports`.

### 2.3. `scripts/generate-blog-cover.js` (`EARS-004-D05`, `C-01`, `C-04`, `N-07`)
1. **`SPORTS_TEMPLATE_FILES` y `FALLBACK_CATEGORY_ASSETS`:**
   - Definir las 5 rutas en `TEMPLATES_DIR`: `template-recintos-deportivos.webp`, `template-deportivo-futbol7.webp`, `template-deportivo-tenis.webp`, `template-deportivo-camarines.webp`, `template-deportivo-gimnasio.webp`.
   - Mapear `'recintos deportivos'` y `'espacios deportivos'` en `FALLBACK_CATEGORY_ASSETS` hacia `template-recintos-deportivos.webp`.
2. **`buildVisualPrompt(topicData = {})`:**
   - **Primero** evaluar `const isSports = String(topicData.vertical || '').toLowerCase() === 'deportivo' || /recintos?\s+deportivos?|espacios?\s+deportivos?/i.test(category) || isSportsTopicTitle(title);`.
   - Si `isSports`: construir prompt deportivo por tipología (Camarines → *contemporary sports locker room building exterior and institutional wet area design*; Gimnasio → *empty structural steel and insulated architectural sports hall interior/exterior, polished concrete slab, zero exercise machines*; Fútbol 7 → *synthetic turf football 7 sports pitch with perimeter netting and LED floodlights*; Tenis → *regulation acrylic or clay tennis court*; default → *multi-sport acrylic court with basketball hoops and futsal markings*) en Santiago/RM, **sin** `"residential single-family house"` y añadiendo `gym machines, treadmills, dumbbells, weight racks` a `negativePrompt` cuando sea gimnasio.
   - Solo si `!isSports`, ejecutar las ramas residenciales actuales (`sip`, `albañilería`, `quincho`, `remodel/baño/cocina`, `térmic`, `acero`).
3. **`resolveFallbackAsset(category = '', slug = '', recentHashesOverride = null, options = {})`:**
   - Calcular `isSports = isSportsTopic(...)` usando `options.vertical`, `category`, `options.title` y `slug`.
   - Separar estrictamente:
     - `sportsTemplates`: los 5 archivos deportivos existentes en `TEMPLATES_DIR`.
     - `residentialTemplates`: los demás `.webp` excluyendo `sportsTemplates` (y excluyendo `template-quinchos.webp` si `!isQuincho`).
   - Si `isSports`: `eligible = sportsTemplates` (jamás mezcla plantillas residenciales); prioriza la tipología coincidente (`futbol`→`futbol7`, `tenis`→`tenis`, `camarin`→`camarines`, `gimnasio`→`gimnasio`, otro→`recintos-deportivos`); si ya está en `recentHashes`, rota dentro de `sportsTemplates`.
   - Si `!isSports`: `eligible = residentialTemplates` (jamás asigna una plantilla deportiva).
4. **Unicidad SHA-256 en `generateBlogCover()` y último recurso `processImageToWebp()` (`C-01`, `N-07`):**
   - En `generateBlogCover()`, pasar `{ vertical: topicData.vertical, title: topicData.title }` a `resolveFallbackAsset()`.
   - Cuando todas las plantillas deportivas elegibles ya existan en `getRecentPostCoverHashes(6)` (p. ej. > 5 fallbacks deportivos seguidos sin IA), invocar `processImageToWebp()` pasando una calidad Pillow determinista (`qualityOverride = 79 - (hash % 15)`) si Pillow/FFmpeg están disponibles, generando un archivo `< 100 KB` con SHA-256 único para `T01.7`.
   - En `processImageToWebp()` (`L279-287`), filtrar `files` según `options.vertical === 'deportivo'` (solo `sportsTemplates`) vs residencial (solo no-deportivos) antes de tomar `files[0]`.

### 2.4. `scripts/self-heal-blog.js` (`EARS-004-D06`, `REQ-HEAL-02`..`06`)
1. **`checkAndRepairPostsJson()`:** al reconstruir desde `public/blog/posts/*.html`, extraer también la categoría desde `<article><header>` (`<span class="bg-secondary/15 ...">([^<]+)</span>`), calcular `vertical = resolvePostVertical({ category })` y ordenar `posts` por `date` descendente.
2. **`findTargetDraft()`:** mantener prioridad de `--draft`; si falta `--draft`, seguir eligiendo el `.md` más reciente (y si `options.maxAgeMs` se pasa desde `auto-curate-and-publish.js`, limitar a borradores recientes).
3. **`diagnoseDraft()`:** agregar auditoría `UN-05` invocando `validateBlogGuardrails()` (marcas retiradas, fugas territoriales y `remodela*` en vertical deportivo) para que `diag.valid` sea `false` y active reparación real.
4. **`repairDraftHeuristically()`:**
   - Detectar `isSports = isSportsPost(metadata) || isSportsTopicTitle(metadata.title)` **antes** de `baño`/`remodel`.
   - Incluir `'Recintos Deportivos'` y `'Precios & Remodelaciones'` en `validCategories`.
   - Fijar `metadata.vertical = isSports ? 'deportivo' : 'residencial'` y si `isSports` fijar `metadata.category = 'Recintos Deportivos'`.
   - Aplicar `sanitizeContent()` sobre `title`, `excerpt`, `cleanContent`, `tags`, `faq` y `sanitizeSlug()` sobre `slug`.
   - Si `isSports`, reemplazar `/\bremodela(?:r|rse|cion|ciones|do|dos|da|das|ndo)?\b/gi` por `'renovación'` / `'renovar'`, y limpiar coincidencias territoriales `UN-05.2` si vinieran.
   - Cuerpo mínimo de salvataje deportivo (`cleanContent.length < 50`): tabla UF/m² deportiva resumida (sin `"remodelación"`), exclusiones de losas fracturadas y máquinas en gimnasio, y CTA a `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` + `CAL_URL`.
   - Reescribir YAML incluyendo `vertical: "${metadata.vertical}"` y llamar `ensureValidCoverImage(metadata)` pasando `metadata.slug` y `{ vertical: metadata.vertical, title: metadata.title }`.
5. **`repairDraftWithGemini()`:** aceptar `errorMsg` y preservar `vertical` + `Recintos Deportivos`, pasando la salida por `sanitizeContent()` antes de escribir en `content/drafts/`.
6. **Bloque `--ci` (`REQ-HEAL-06`, `EARS-004-D08`):** ejecutar `git add public/blog/ content/drafts/ content/evergreen-topics.json public/sitemap.xml` y tras el push invocar `notifyIndexNow()` con `try/catch` no bloqueante.

### 2.5. Facebook y GitHub Actions (`EARS-004-D07`, `EARS-004-D08`)
- **`scripts/publish-facebook.js` (`buildSocialCopy`):** si `isSportsPost(post)`, cerrar con `#RecintosDeportivos #MulticanchasChile #Cuatropuntas #InfraestructuraDeportiva` manteniendo `#Cuatropuntas`, Clean URL y `+56 9 2738 4075`.
- **`scripts/generate-facebook-card.py` (`HIGHLIGHT_KEYWORDS`):** añadir `"multicancha"`, `"multicanchas"`, `"cancha"`, `"canchas"`, `"fútbol"`, `"futsal"`, `"tenis"`, `"camarines"`, `"gimnasio"`, `"deportivo"`, `"deportivos"`.
- **`.github/workflows/weekly-blog.yml`:**
  - `workflow_dispatch.inputs.vertical`: `type: choice`, `options: [auto, deportivo, residencial]`, `default: auto`.
  - Paso `Ejecutar Piloto Automático`: construir `ARGS=""`, añadir `--force-topic="..."` si `force_topic` es no vacío y `--vertical="..."` solo si `[ -n "${{ github.event.inputs.vertical }}" ] && [ "${{ github.event.inputs.vertical }}" != "auto" ]`.

---

## 3. Fases de Ejecución y Checkpoints

1. **Fase 1:** Actualizar `content/evergreen-topics.json` y generar las 5 plantillas WebP deportivas `< 100 KB` → verificar `node scripts/preflight-check.js`.
2. **Fase 2:** Implementar `scripts/generate-blog-cover.js` y `scripts/auto-curate-and-publish.js` → verificar `node -c` y `--dry-run` en ambos verticales (`--vertical=deportivo` y `--vertical=residencial`).
3. **Fase 3:** Implementar `scripts/self-heal-blog.js` → verificar `node -c` y caso `T01.8`.
4. **Fase 4:** Actualizar `scripts/publish-facebook.js`, `scripts/generate-facebook-card.py` y `.github/workflows/weekly-blog.yml` → verificar `node -c` y `--dry-run` de Facebook.
5. **Fase 5:** Ampliar pruebas Playwright (`multi-source-curation`, `blog-cron-automation`, `blog-image-generation`, `blog-automation`, `facebook-publisher`) y ejecutar regresión completa (`npx playwright test`).

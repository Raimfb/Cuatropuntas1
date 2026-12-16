# Tasks: Spec 004 — Alternancia 50/50, Estacionalidad DEC-05, Portadas y Self-Healing Deportivo

- **Estado:** `IMPLEMENTED` (`2026-12-16`)
- **Spec:** [`spec.md`](./spec.md) · **Plan:** [`plan.md`](./plan.md)

---

## Fase 1: Catálogo Evergreen Dual y 5 Plantillas WebP Deportivas (`< 100 KB`)
- [x] **T004-01.1** Actualizar `content/evergreen-topics.json`: etiquetar los 26 temas residenciales con `vertical: "residencial"` y `season` (`"ago-feb"` en `Quincho`, `"mar-jul"` en `Ampliacion`, `null` en el resto) e incorporar los 5 pilares deportivos (`eg-dep-01`..`eg-dep-05`) de `geo-checklist-2026.md` (`EARS-004-D01`).
- [x] **T004-01.2** Generar mediante `processImageToWebp()` a partir de `public/deportivo_*.webp` las 5 plantillas WebP (`1200x675`, todas estrictamente `< 100 KB`) en `public/blog/images/templates/`: `template-recintos-deportivos.webp`, `template-deportivo-futbol7.webp`, `template-deportivo-tenis.webp`, `template-deportivo-camarines.webp` y `template-deportivo-gimnasio.webp` (`EARS-004-D05`).
- [x] **T004-01.3** Ejecutar `node scripts/preflight-check.js` y confirmar salida `0` con todas las plantillas `< 100 KB`.

## Fase 2: Portadas Deportivas Aisladas (`scripts/generate-blog-cover.js`)
- [x] **T004-02.1** Actualizar `buildVisualPrompt()` evaluando detección deportiva **antes** que reglas residenciales (`baño`, `remodel`, `acero`, `albañilería`), cubriendo los 5 sub-prompts deportivos y el `negativePrompt` anti-máquinas en gimnasio (`EARS-004-D05`, `C-04`).
- [x] **T004-02.2** Actualizar `FALLBACK_CATEGORY_ASSETS`, `resolveFallbackAsset(category, slug, recentHashesOverride, options)` (aislamiento bidireccional estricto entre las 5 plantillas deportivas y las residenciales), `generateBlogCover()` (paso de `{ vertical, title }` + variación de calidad Pillow ante saturación de `recentHashes` para preservar `T01.7`) y último recurso de `processImageToWebp()` (`N-07`).
- [x] **T004-02.3** Verificar sintaxis (`node -c scripts/generate-blog-cover.js`).

## Fase 3: Curaduría 50/50, Estacionalidad `DEC-05` y Prompt Dual (`scripts/auto-curate-and-publish.js`)
- [x] **T004-03.1** Implementar `isSportsTopicTitle()`, `resolveTargetVertical(existingPosts, forcedVertical, forceTopic)` y CLI `--vertical=...` reutilizando `isSportsQuery` de `lib/knowledge-retriever.js` e `isSportsPost` de `scripts/publish-blog.js` (`EARS-004-D02`).
- [x] **T004-03.2** Implementar `filterDuplicateTopics(..., { vertical })`, `SPORTS_CONTINGENCY_POOL`, cálculo de fecha en `America/Santiago`, reinicio anual estacional (`>= 180 días`) y `selectNextTopicMultiSource()` preservando `T01.3` cuando `targetVertical == null`, más evaluación *lazy* de YouTube/RSS en `autoCurateAndPublish()` (`EARS-004-D03`).
- [x] **T004-03.3** Implementar rama deportiva en `buildGeminiPrompt()` importando `SPORTS_CATALOG` y `EXCLUSION_RENOVACION_TAXATIVA` desde `lib/sports-quote-engine.js` (sin literales `T036.2`/`T031.6`, con `prohibido`, `Acero Galvanizado` y CTA `#cotizador`), borrador `--dry-run` deportivo, saneamiento previo a `content/drafts/`, propagación de `vertical`/`category` en `--force-topic` y marcado evergreen tras rescate `selfHealBlog()` (`EARS-004-D04`, `UB-04`, `C-05`).
- [x] **T004-03.4** Verificar `node -c scripts/auto-curate-and-publish.js` y ejecutar simulaciones `node scripts/auto-curate-and-publish.js --dry-run --vertical=deportivo` y `--vertical=residencial`.

## Fase 4: Self-Healing Deportivo (`scripts/self-heal-blog.js`)
- [x] **T004-04.1** Actualizar `checkAndRepairPostsJson()` para extraer `category` desde HTML, derivar `vertical` y ordenar por `date` descendente (`REQ-HEAL-02`).
- [x] **T004-04.2** Actualizar `diagnoseDraft()`, `repairDraftWithGemini()` y `repairDraftHeuristically()` (prioridad deportiva antes de `baño`/`remodel`, `validCategories`, `sanitizeContent()` antes de escribir `.md`, limpieza determinista de `remodela*` y fugas territoriales en deportivo, paso de `slug` + `{ vertical, title }` a `resolveFallbackAsset()`, cuerpo mínimo deportivo `#cotizador`) y bloque `--ci` (`git add content/evergreen-topics.json` + `notifyIndexNow()` no bloqueante) (`EARS-004-D06`, `EARS-004-D08`).
- [x] **T004-04.3** Verificar sintaxis (`node -c scripts/self-heal-blog.js`).

## Fase 5: Orquestación CI y Facebook (`weekly-blog.yml`, `publish-facebook.js`, `generate-facebook-card.py`)
- [x] **T004-05.1** Agregar `inputs.vertical` (`choice`: `auto`, `deportivo`, `residencial`) en `.github/workflows/weekly-blog.yml` componiendo `--force-topic` y `--vertical` con condición no-vacía segura bajo `cron` (`EARS-004-D07`).
- [x] **T004-05.2** Actualizar `scripts/publish-facebook.js` (`buildSocialCopy()` con hashtags deportivos cuando `isSportsPost(post)`) y `scripts/generate-facebook-card.py` (`HIGHLIGHT_KEYWORDS` deportivas) (`EARS-004-D08`).
- [x] **T004-05.3** Verificar `node -c scripts/publish-facebook.js` y `node scripts/publish-facebook.js --mode=friday-new --dry-run`.

## Fase 6: Pruebas Playwright y Regresión Total
- [x] **T004-06.1** Ampliar `tests/multi-source-curation.spec.js` (alternancia `resolveTargetVertical()`, estacionalidad Ago–Feb/Mar–Jul en `America/Santiago`, reinicio `>= 180 días`, aislamiento de duplicados, `SPORTS_CONTINGENCY_POOL` + ciclo 2 deportivo, *lazy* skip de YouTube/RSS y preservación de `T01.3`).
- [x] **T004-06.2** Ampliar `tests/blog-cron-automation.spec.js` (prompt deportivo `DEC-01` sin literales `T036.2`/`T031.6`, exclusiones de máquinas y losas, borrador `--dry-run` deportivo, y validación `weekly-blog.yml`).
- [x] **T004-06.3** Ampliar `tests/blog-image-generation.spec.js` (prompts camarines con baños sin caer a casa y gimnasio sin máquinas; aislamiento bidireccional de las 5 plantillas deportivas `< 100 KB`; unicidad SHA-256 en fallbacks deportivos seguidos).
- [x] **T004-06.4** Ampliar `tests/blog-automation.spec.js` (`T01.8` deportivo + `checkAndRepairPostsJson()` ordenado) y `tests/facebook-publisher.spec.js` (hashtags deportivos), respetando `EARS-017-R01`.
- [x] **T004-06.5** Ejecutar `npx playwright test` (suite completa en verde sin regresiones) y verificar `git status` limpio de archivos temporales.

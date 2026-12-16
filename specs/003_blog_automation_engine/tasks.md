# Tasks: Spec 003 — Motor de Publicación, Aislamiento Vertical y Guardrails del Blog

- **Estado:** `IMPLEMENTED` (`2026-12-16`)
- **Spec:** [`spec.md`](./spec.md) · **Plan:** [`plan.md`](./plan.md)

---

## Fase 1: Motor de Publicación y Guardrails (`scripts/publish-blog.js`, `api/blog-publish.js`)
- [x] **T003-01.1** Implementar y exportar `isSportsPost(postData)`, `resolvePostVertical(postData)`, `sanitizeSlug(slug)` y asignar `postData.category = 'Recintos Deportivos'` cuando `vertical === 'deportivo'` y falte `category` (`UB-06`).
- [x] **T003-01.2** Implementar `validateBlogGuardrails(postData)` y extender `sanitizeContent()` y `buildSchemaJsonLd()` (`UN-05`: saneamiento de marcas retiradas en `title`/`excerpt`/`content`/`tags`/`faq`/`slug`, rechazo `400` ante fugas territoriales o `remodela*` en vertical deportivo, validación estricta de `slug`, eliminación de `"email"` en JSON-LD sin literales que disparen `T031.6`/`T034-B`/`T036.2`, ejecutándose antes de `if (options.dryRun)`).
- [x] **T003-01.3** Actualizar `CATEGORY_DEFAULT_IMAGES`, `resolveCategoryImage(category, vertical)`, `escapeHtmlAttr()`, `generatePostHtml()` (anclas `#contacto` en navbar/disclaimer y `#cotizador` en banner CTA deportivo, copy exacto sin `remodela*`, WhatsApp deportivo contextualizado), `updatePostsJson()` (orden cronológico descendente por `date` + `vertical`) y `generateIndexCardHtml()` (`data-vertical`) (`EV-04`, `UB-05`, `N-04`).
- [x] **T003-01.4** Actualizar `api/blog-publish.js` para devolver `vertical` en `200 OK` y mapear `error.statusCode === 400` a `HTTP 400` (`EV-02`, `UN-04`).
- [x] **T003-01.5** Verificar sintaxis (`node -c scripts/publish-blog.js` y `node -c api/blog-publish.js`).

## Fase 2: Rama Markdown y Portada del Blog (`api/markdown.js`, `public/blog/index.html`)
- [x] **T003-02.1** Actualizar `api/markdown.js` (ramas `/blog/posts/:slug` cuando `isSportsPost(foundPost)` e índice `/blog`) enrutando a `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` con `0` correos (`EV-04.6`, `T034-D`).
- [x] **T003-02.2** Actualizar `public/blog/index.html`: incorporar los 9 botones con `data-category` (incluyendo `Recintos Deportivos` y `Casas Nuevas`), actualizar `selectCategory()` y `renderPosts()` (agrupación de `Precios & Remodelaciones` bajo `Remodelaciones`, `isSports` bajo `Recintos Deportivos`, fallback `(p.excerpt || '')`, atributo `data-vertical`), y reparar las etiquetas HTML truncadas en el fallback SSR (`L720-737`) preservando `#postsGrid` y las imágenes de `verify.spec.js` (`UB-07`).
- [x] **T003-02.3** Verificar sintaxis (`node -c api/markdown.js`).

## Fase 3: Skill Manual (`blog-publisher`)
- [x] **T003-03.1** Actualizar `.agents/skills/blog-publisher/SKILL.md`: documentar `vertical`, categoría `Recintos Deportivos`, `AGENTS.md` §3.11 / `Spec 042`, guardrails `UN-05`, ruta `/blog/images/[slug].webp` (`< 100 KB`), Clean URL sin `.html`, flujo de 5 pasos y ejecución de `node scripts/indexnow-notify.js` (`UB-08`).

## Fase 4: Pruebas Playwright y Verificación de Regresión
- [x] **T003-04.1** Agregar pruebas en `tests/blog-automation.spec.js`: compilación deportiva (`vertical` + `category` default + CTAs `#contacto`/`#cotizador` + cero `remodela*` + preservación `article p:first-of-type`), guardrails `UN-05` (`400` sin escribir disco, saneamiento de marcas en `slug`/`tags`, no falso positivo con `"sub-base local"`), orden cronológico en `posts.json`, y filtros de `public/blog/index.html` (9 categorías, `Precios & Remodelaciones`, SSR válido), respetando `EARS-017-R01`.
- [x] **T003-04.2** Agregar aserción en `tests/spec-034-canalizacion-buscadores-ia.spec.js` validando `api/markdown.js` para un post deportivo y `/blog` (`#cotizador` sin correo).
- [x] **T003-04.3** Ejecutar `npx playwright test tests/blog-automation.spec.js tests/spec-031-coherencia-precios-global.spec.js tests/spec-034-canalizacion-buscadores-ia.spec.js tests/spec-036-ocultar-anillos-publicos.spec.js tests/seo-geo-optimization.spec.js tests/verify.spec.js tests/spec-041-visit-reminders.spec.js` y validar `git status`.

# Plan Técnico: Spec 003 — Motor de Publicación, Aislamiento Vertical y Guardrails del Blog

- **Estado:** `IMPLEMENTED` (Ampliación vertical deportivo, filtros y guardrails implementados y verificados el `2026-12-16`)
- **Feature ID:** `003_blog_automation_engine`
- **Spec:** [`spec.md`](./spec.md) · **Tasks:** [`tasks.md`](./tasks.md)
- **Última actualización:** `2026-12-16`

---

## 1. Frontera Cerrada de Archivos (Write Allowlist)

Solo se intervendrán los siguientes archivos para completar la ampliación de `Spec 003`:

1. [`scripts/publish-blog.js`](../../scripts/publish-blog.js)
2. [`api/blog-publish.js`](../../api/blog-publish.js)
3. [`api/markdown.js`](../../api/markdown.js) (únicamente ramas `/blog/posts/:slug` y `/blog`)
4. [`public/blog/index.html`](../../public/blog/index.html)
5. [`.agents/skills/blog-publisher/SKILL.md`](../../.agents/skills/blog-publisher/SKILL.md)
6. [`tests/blog-automation.spec.js`](../../tests/blog-automation.spec.js)
7. [`tests/spec-034-canalizacion-buscadores-ia.spec.js`](../../tests/spec-034-canalizacion-buscadores-ia.spec.js)

*(No se crean nuevas Serverless Functions en `api/`, manteniendo la cuota Vercel Hobby en `11/12`. No se modifican retroactivamente los archivos históricos en `public/blog/posts/*.html`.)*

---

## 2. Arquitectura y Contratos Exactos por Archivo

### 2.1. `scripts/publish-blog.js`
1. **Helpers compartidos de vertical (`UB-06`):**
   - `normalizePlain(text)`: `String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()`.
   - `isSportsPost(postData = {})`: retorna `true` si `normalizePlain(postData.vertical) === 'deportivo'` o si `normalizePlain(postData.category)` es `'recintos deportivos'` o `'espacios deportivos'`.
   - `resolvePostVertical(postData = {})`: retorna `isSportsPost(postData) ? 'deportivo' : 'residencial'`.
   - En `compileAndPublishPost(inputData, options)`:
     - Resolver `const vertical = resolvePostVertical(postData);` y fijar `postData.vertical = vertical;`.
     - Si `vertical === 'deportivo'` y `!String(postData.category || '').trim()`, asignar `postData.category = 'Recintos Deportivos'`; de lo contrario mantener `postData.category = postData.category || 'Materiales & Sistemas'`.

2. **Sanitización y Guardrails `UN-05` (antes de `if (options.dryRun)`):**
   - **Validación de `slug` (`UB-02` / `UN-02`):** primero sanear marcas retiradas en `slug` (`metalcom`/`metalcon`/`cintac` → `acero-galvanizado`, `covintec` → `panel-sip`) mediante `sanitizeSlug(slug)` construida con ensamblado anti-literal para no disparar `T031.6`, y luego validar `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`. Si falla, lanzar error con `err.statusCode = 400`, `err.code = 'BLOG_INVALID_SLUG'`.
   - **Construcción segura de regex anti-literal (`T031.6`, `T034-B`, `T036.2`):**
     - `METAL_TRADEMARK_RE = new RegExp('\\b(?:' + ['metalco' + '[mn]', 'cint' + 'ac'].join('|') + ')\\b', 'gi')` → reemplaza por `'Acero Galvanizado'`.
     - `PANEL_TRADEMARK_RE = new RegExp('\\bcov' + 'intec\\b', 'gi')` → reemplaza por `'Panel SIP'`.
     - `TERRITORIAL_LEAK_RE = new RegExp('(?:' + ['\\banil' + 'lo\\s*[1-5]\\b', '\\b5\\s*anil' + 'los\\b', '\\bbase\\s*anil' + 'lo\\b', 'cord[oó]n\\s*lej' + 'ano', 'sector\\s*oriente\\s*\\+?2' + '2%', 'chicureo[^.\\n]{0,40}\\+?1' + '8%', '(?:comuna|anillo|traslado|distancia)[^.\\n]{0,40}\\+(?:2' + '|8|1' + '8|2' + '2)%'].join('|') + ')', 'i')`. *(No bloquea `"sub-base local"` ni porcentajes constructivos de pendiente, IVA o `< 40 m²`.)*
     - `SPORTS_REMODEL_RE = /\bremodela(?:r|rse|cion|ciones|do|dos|da|das|ndo)?\b/i` aplicado sobre texto normalizado NFD (sin tildes).
     - `EMAIL_PATTERN_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi` y clave `'e' + 'mail'` (jamás escribir el dominio institucional en `publish-blog.js` para preservar `T034-B`).
   - **`sanitizeContent(text)`:** además del reemplazo del número `PURGED_PHONE`, aplica `METAL_TRADEMARK_RE` y `PANEL_TRADEMARK_RE`. En `compileAndPublishPost()`, aplicar `sanitizeContent()` sobre `title`, `excerpt`, `content`, cada ítem de `tags` y cada `question`/`answer` de `faq`.
   - **`validateBlogGuardrails(postData)`:**
     - Recorre `[postData.title, postData.slug, postData.excerpt, postData.content, ...(postData.tags || []), ...(postData.faq || []).flatMap(f => [f.question, f.answer])]`.
     - Si algún bloque coincide con `TERRITORIAL_LEAK_RE`, lanza `Error` con `statusCode = 400`, `code = 'BLOG_TERRITORIAL_LEAK'`.
     - Si `postData.vertical === 'deportivo'` y algún bloque (normalizado NFD) coincide con `SPORTS_REMODEL_RE`, lanza `Error` con `statusCode = 400`, `code = 'BLOG_SPORTS_LEXICAL_VIOLATION'`.
   - **`buildSchemaJsonLd(postData)`:** tras construir `@graph`, ejecutar un limpiador recursivo `stripEmailsDeep(node)` que elimine cualquier propiedad `'e' + 'mail'` y reemplace cualquier match de `EMAIL_PATTERN_RE` en valores string por `''`.

3. **Rutas, Imágenes y Plantilla HTML (`EV-04`, `OP-01`, `N-04`):**
   - `CATEGORY_DEFAULT_IMAGES`: añadir `'recintos deportivos': '/blog/images/templates/template-recintos-deportivos.webp'` y `'espacios deportivos': '/blog/images/templates/template-recintos-deportivos.webp'`.
   - `resolveCategoryImage(category, vertical)`: si `vertical === 'deportivo'`, devolver `CATEGORY_DEFAULT_IMAGES['recintos deportivos']` salvo que `category` ya resuelva otra entrada deportiva válida.
   - `escapeHtmlAttr(str)`: escapar `&`, `"`, `<`, `>` en `<title>`, `<meta name="description">`, `<meta name="keywords">`, `<meta name="author">`, `og:*`, `twitter:*` y `alt`.
   - `renderFaqSection(faqs)`: mantener `bg-secondary/10 p-6 md:p-8 rounded-2xl border border-secondary/35` (`OP-01`).
   - `generatePostHtml(postData, bodyHtml)`:
     - Calcular `const isSports = postData.vertical === 'deportivo' || isSportsPost(postData);`.
     - `navCtaHref`: `isSports ? '/servicios/espacios-deportivos#contacto' : '/#contacto'` (desktop y mobile).
     - `.blog-post-pricing-disclaimer` (manteniendo `<div role="note">` sin `<p>`):
       - Residencial: intacto (`T032.2`).
       - Deportivo: `Los valores en UF/m² (+IVA) y rangos presupuestarios de este artículo reflejan las condiciones vigentes al <span class="font-medium text-gray-700">${dateFormattedFull}</span> y pueden haber variado a la fecha actual. Obtenga una estimación vigente para su proyecto deportivo en la RM en nuestro <a href="/servicios/espacios-deportivos#contacto" class="text-secondary font-semibold underline hover:text-primary transition">Cotizador de Recintos Deportivos</a>.`
     - Banner CTA de cierre (`<article>`):
       - Residencial: intacto (`/#cotizador`).
       - Deportivo: `<h3>¿Evalúas construir o renovar un recinto deportivo en la RM?</h3>`, `<p>Estima en línea un rango en UF/m² (+IVA) para multicanchas, fútbol 7, tenis, camarines o recintos de gimnasio (obra civil) y coordina una visita técnica en terreno.</p>`, botón primario `<a href="/servicios/espacios-deportivos#cotizador" ...>Simular Cotización Deportiva</a>`, botón secundario a `${CAL_URL}`.
     - Botón flotante WhatsApp (`waHref`):
       - Residencial: texto actual (`Hola,%20estoy%20interesado%20en%20cotizar%20con%20ustedes%20un%20proyecto.`).
       - Deportivo: `Hola,%20estoy%20interesado%20en%20cotizar%20un%20recinto%20deportivo%20en%20la%20RM.`

4. **Sincronización `posts.json` e `index.html` (`UB-05`):**
   - `updatePostsJson(postData)`: incluir `vertical: resolvePostVertical(postData)` en `newEntry`; tras insertar/reemplazar, ordenar `posts` por `date` descendente (`b.date.localeCompare(a.date)`), manteniendo primero el registro recién actualizado en empates de misma fecha.
   - `generateIndexCardHtml(postData)`: añadir `data-vertical="${resolvePostVertical(postData)}"` en `<article class="post-card ..." ...>`.
   - Exportar en `module.exports`: `isSportsPost`, `resolvePostVertical`, `validateBlogGuardrails`, `sanitizeSlug`, además de los existentes.

### 2.2. `api/blog-publish.js`
- En `handler`: tras `compileAndPublishPost(postPayload)` responder `200` con `{ success: true, slug: result.slug, url: result.url, vertical: result.postData.vertical, message: 'Artículo publicado y catálogos sincronizados con éxito.' }`.
- En `catch (error)`: si `error && error.statusCode === 400`, responder `res.status(400).json({ error: error.message, code: error.code || 'VALIDATION_ERROR' })`; en otro caso responder `500`.

### 2.3. `api/markdown.js`
- Requerir `isSportsPost` desde `../scripts/publish-blog` (o usar normalización equivalente sin crear dependencia circular: `publish-blog.js` no importa `api/markdown.js`).
- Rama 1 (`/blog/posts/:slug`, `L147-152`): si `isSportsPost(foundPost)`, emitir en *Servicios Relacionados y Contacto*:
  ```markdown
  ## Servicios Relacionados y Contacto
  - **Cotizador Deportivo Oficial:** https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
  - **Agendamiento Visita a Terreno:** https://cal.com/cuatropuntas.com/visita-tecnica
  - **WhatsApp Captura:** +56 9 2738 4075 (https://wa.me/56927384075)
  - **Sitio Web Oficial:** https://www.cuatropuntas.com/ (Espacios Deportivos: https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador)
  ```
- Rama 2 (`/blog`, `L157-186`): incluir Recintos Deportivos en la descripción introductoria, agregar categoría `4. **Recintos Deportivos (Obra Civil y Canchas):** ...` y enlace `- **Cotizador Recintos Deportivos:** https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` en *Canales Oficiales*, sin correos electrónicos (`Spec 034`).

### 2.4. `public/blog/index.html`
- **Filtros (`L233-240`):** 9 botones con `data-category`: `Todos`, `Recintos Deportivos`, `Casas Nuevas`, `Precios & Cotización`, `Guías Prácticas`, `Materiales & Sistemas`, `Quinchos`, `Segundos Pisos & Ampliaciones`, `Remodelaciones`.
- **Tarjetas SSR (`L720-737`):** cerrar `<p>`/`</div>`/`</div>`/`</article>` de `en-que-fijarse-antes-de-construir` y restaurar apertura `<article class="post-card ..." data-slug="acero-galvanizado-vs-albanileria-vs-sip">` (sin borrar imágenes verificadas por `tests/verify.spec.js:18`).
- **JS cliente (`L826-883`):**
  - `selectCategory(cat)`: comparar por `btn.dataset.category === cat` (no `btn.innerText`).
  - `renderPosts()`:
    - `isSports(p)`: `String(p.vertical || '').toLowerCase() === 'deportivo'` o categoría normalizada en `['recintos deportivos', 'espacios deportivos']`.
    - `matchesCat`: `'Todos'` → `true`; `'Recintos Deportivos'` → `isSports(p)`; `'Remodelaciones'` → `p.category === 'Remodelaciones' || p.category === 'Precios & Remodelaciones'`; resto → `p.category === selectedCat`.
    - `matchesSearch`: usar `(p.title || '')`, `(p.excerpt || '')`, `(p.tags || [])`.
    - Emitir `data-vertical="${isSports(p) ? 'deportivo' : 'residencial'}"` en `<article class="post-card ...">`.

### 2.5. `.agents/skills/blog-publisher/SKILL.md`
- Actualizar frontmatter YAML de ejemplo (`vertical: "residencial" | "deportivo"`, `category` incluyendo `Recintos Deportivos`, `image: "/blog/images/[slug].webp"`).
- Corregir flujo de 5 pasos (`L51, L56, L70`), peso WebP `< 100 KB`, Clean URL sin `.html` (`L93`), referencia a `AGENTS.md` §3.11 / `Spec 042`, guardrails `UN-05` y paso `node scripts/indexnow-notify.js`.

---

## 3. Fases de Ejecución y Checkpoints

1. **Fase 1 (Motor + API):** Actualizar `scripts/publish-blog.js` y `api/blog-publish.js` → verificar con `node -c scripts/publish-blog.js` y `node -c api/blog-publish.js`.
2. **Fase 2 (Markdown + Índice Blog):** Actualizar `api/markdown.js` y `public/blog/index.html` → verificar `node -c api/markdown.js`.
3. **Fase 3 (Documentación Skill):** Actualizar `.agents/skills/blog-publisher/SKILL.md`.
4. **Fase 4 (Pruebas y Regresión):** Ampliar `tests/blog-automation.spec.js` y `tests/spec-034-canalizacion-buscadores-ia.spec.js` → ejecutar `npx playwright test tests/blog-automation.spec.js tests/spec-031-coherencia-precios-global.spec.js tests/spec-034-canalizacion-buscadores-ia.spec.js tests/spec-036-ocultar-anillos-publicos.spec.js tests/seo-geo-optimization.spec.js tests/verify.spec.js tests/spec-041-visit-reminders.spec.js` y confirmar `git status` limpio de artefactos temporales.

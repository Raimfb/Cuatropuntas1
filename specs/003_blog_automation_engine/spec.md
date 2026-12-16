# Especificación Funcional: 003 - Pipeline y Motor Automatizado de Publicación del Blog

- **Feature ID:** `003_blog_automation_engine`
- **Estado:** `IMPLEMENTED` (base + ampliación vertical deportivo, filtros y guardrails `2026-12-16`)
- **Última consolidación:** `2026-12-16`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Única Fuente de Verdad:** [`AGENTS.md`](../../AGENTS.md) y [`docs/constitution.md`](../../docs/constitution.md)
- **Specs absorbidas:** `003_blog_automation_engine` (base), `032_disclaimer_vigencia_blog` (completa), `017_repo_cleanup_and_tech_debt` (`EARS-017-R01`: determinismo y snapshot de `public/sitemap.xml`)
- **Integraciones transversales incorporadas:** `Spec 005` (widget de comentarios `#blog-comments-container`), `Spec 009` (enlace `/privacidad` en footer), `Spec 026` (metadatos GEO, `SpeakableSpecification`, `BreadcrumbList`, URLs limpias sin `.html`), `Spec 031` (`T031.6`, ex-`036` reserva territorial y marcas registradas), `Spec 034` (JSON-LD `Organization` y superficies máquina sin `email` expuesto), `Spec 042` (`EARS-042-01`, `EARS-042-03`, `EARS-042-12`, `DEC-01` vertical deportivo)
- **Documentos asociados:** [`plan.md`](./plan.md) · [`tasks.md`](./tasks.md)
- **Suites de pruebas:** [`tests/blog-automation.spec.js`](../../tests/blog-automation.spec.js), [`tests/blog-image-generation.spec.js`](../../tests/blog-image-generation.spec.js) (`T01.5`), [`tests/spec-031-coherencia-precios-global.spec.js`](../../tests/spec-031-coherencia-precios-global.spec.js), [`tests/spec-034-canalizacion-buscadores-ia.spec.js`](../../tests/spec-034-canalizacion-buscadores-ia.spec.js), [`tests/spec-036-ocultar-anillos-publicos.spec.js`](../../tests/spec-036-ocultar-anillos-publicos.spec.js), [`tests/seo-geo-optimization.spec.js`](../../tests/seo-geo-optimization.spec.js), [`tests/verify.spec.js`](../../tests/verify.spec.js)
- **Archivos gobernados:** [`scripts/publish-blog.js`](../../scripts/publish-blog.js), [`api/blog-publish.js`](../../api/blog-publish.js), [`api/markdown.js`](../../api/markdown.js) (ramas `/blog` y `/blog/posts/:slug`), [`public/blog/index.html`](../../public/blog/index.html), [`public/blog/posts.json`](../../public/blog/posts.json), `public/blog/posts/*.html`, [`public/sitemap.xml`](../../public/sitemap.xml), [`.agents/skills/blog-publisher/SKILL.md`](../../.agents/skills/blog-publisher/SKILL.md)

---

## Trazabilidad de Fusión y Reglas Derogadas

| Spec / Origen | Disposición | Detalle de Consolidación o Derogación |
| :--- | :--- | :--- |
| **Spec 003 (Base)** | Consolidada y sincronizada con código real | Ajusta campos obligatorios (`title`, `slug`, `content`; `excerpt` opcional con fallback `''`), cálculo dinámico de `readTime` (200 palabras/minuto si se omite), rechazo `401` si falta `BLOG_PUBLISH_SECRET` (`crypto.timingSafeEqual`) y emisión completa de metadatos SEO, Open Graph, Twitter Cards (`twitter:*`) y JSON-LD (`TechArticle.image`). |
| **Spec 032 (`032_disclaimer_vigencia_blog`)** | Absorbida íntegramente (`REQ-032-01` a `REQ-032-05`) | Incorpora el cintillo `#blog-pricing-disclaimer` en `public/blog/index.html` y la nota `.blog-post-pricing-disclaimer` en `generatePostHtml()` sin `<p>` para preservar `SpeakableSpecification` (`article p:first-of-type`) sin alterar posts históricos. **Derogado:** mención errónea a `<!-- BLOG_SSR_POSTS_START -->`; la inyección SSR ocurre inmediatamente después de `<div id="postsGrid" ...>`. |
| **Spec 017 (`EARS-017-R01`)** | Invariante absorbida | Respaldo en memoria y restauración byte-a-byte de `public/sitemap.xml` (más limpieza de entradas temporales en `posts.json`, `public/blog/index.html` y `public/blog/posts/`) en hooks `afterAll`/`finally` de pruebas. |
| **Specs 005, 009, 026, 034** | Integraciones transversales documentadas | Bloques integrados en `publish-blog.js`: comentarios (`#blog-comments-container` + Google Identity Services `GIS` + `/blog-comments.js`), `/privacidad`, metadatos GEO + URLs limpias sin `.html`, y `Organization` sin `email`. |
| **Ampliación 2026-12-16 (Vertical Deportivo + Guardrails + Filtros)** | Fusionada y aprobada en `Spec 003` (Regla de Spec Única `AGENTS.md` §6.1, sin crear `Spec 043`) | Resuelve los 28 hallazgos Goldfish (`C-01`–`C-09`, `M-01`–`M-12`, `N-01`–`N-07`): acota `UB-04`/`REQ-032` por vertical, agrega `isSportsPost`/`resolvePostVertical`, ordenamiento descendente por fecha en `posts.json`, enrutamiento de CTAs deportivos (`#cotizador` en banner y `api/markdown.js`, `#contacto` en navbar y disclaimer), guardrails deterministas `400` en `UN-05`, 9 filtros en `public/blog/index.html` (reparando tarjeta SSR truncada) y actualización de `blog-publisher/SKILL.md`. |

---

## 1. Resumen Ejecutivo y Propósito

El motor de publicación del blog provee un pipeline determinista, idempotente y desacoplado que convierte artículos en formato Markdown (con frontmatter YAML) o payloads JSON a páginas HTML estáticas optimizadas para SEO (Search Engine Optimization) y GEO (Generative Engine Optimization + metadatos geográficos `CL-RM`), manteniendo sincronizados atómicamente:

1. El archivo HTML estático del artículo en `public/blog/posts/[slug].html` (servido con URL limpia canónica `https://www.cuatropuntas.com/blog/posts/[slug]`).
2. El catálogo JSON en `public/blog/posts.json` (ordenado cronológicamente de más reciente a más antiguo).
3. Las tarjetas SSR pre-renderizadas en el contenedor `#postsGrid` de `public/blog/index.html`.
4. El mapa del sitio en `public/sitemap.xml`.

El motor opera en dos modos complementarios: ejecución local/programática (`scripts/publish-blog.js`, consumida también por `scripts/auto-curate-and-publish.js` y `scripts/self-heal-blog.js`) e ingesta remota vía endpoint serverless protegido (`POST /api/blog-publish`, en entornos con sistema de archivos escribible; véase §3.3 sobre restricción `EROFS` en Vercel Serverless). Además, `api/markdown.js` expone la representación Markdown para agentes de las rutas `/blog` y `/blog/posts/:slug` (`Accept: text/markdown`).

### Glosario Rápido de Términos y Siglas
- **SSOT (*Single Source of Truth*):** Única Fuente de Verdad definida en [`AGENTS.md`](../../AGENTS.md).
- **EARS (*Easy Approach to Requirements Syntax*):** Notación estructurada de requisitos (`UB`, `EV`, `UN`, `OP`).
- **GEO:** Doble acepción vigente en el proyecto: metadatos geográficos locales (`geo.region="CL-RM"`, `ICBM`) y optimización para motores generativos de IA (`llms.txt`, JSON-LD, tablas extractables, `/api/markdown`).
- **OGUC / DOM:** Ordenanza General de Urbanismo y Construcciones / Dirección de Obras Municipales (Chile).
- **GIS:** Google Identity Services (`accounts.google.com/gsi/client`), usado por el widget de comentarios (`Spec 005`).
- **WebMCP:** Declaración e inscripción programática (`document.modelContext.registerTool`) de herramientas agénticas en navegador en `public/blog/index.html` (`buscar_articulos_blog`, `cotizar_construccion`).
- **Cuota Vercel Hobby (`11/12`):** Límite de 12 Serverless Functions en `api/`; actualmente 11 ocupadas (no se crean endpoints nuevos).

---

## 2. Requisitos del Sistema (Notación EARS)

### 2.1. Requisitos Ubicuos (Ubiquitous Requirements)

- **UB-01 (Ejecución Dual CLI / Módulo / API):** El motor de publicación **deberá** admitir ejecución local por CLI (`node scripts/publish-blog.js <archivo.md>`), invocación programática (`compileAndPublishPost(inputData, { dryRun })`) y ejecución remota vía Webhook HTTP (`POST /api/blog-publish`).
- **UB-02 (Esquema de Entrada, Validación de `slug` y Valores por Defecto):** El compilador **deberá** aceptar documentos Markdown con Frontmatter YAML (vía `parseMarkdownWithFrontmatter()`) o payloads JSON directos con:
  - **Campos obligatorios:** `title`, `slug`, `content`. El `slug` **deberá** cumplir `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` tras saneamiento (impidiendo path traversal `../` e inyección en `RegExp`).
  - **Campos opcionales con fallback canónico:** `excerpt` (`''`), `vertical` (`'residencial' | 'deportivo'`, resuelto por `resolvePostVertical()`), `category` (`'Recintos Deportivos'` cuando `vertical === 'deportivo'` y falte `category`; `'Materiales & Sistemas'` en caso contrario), `date` (fecha ISO `YYYY-MM-DD` actual), `author` (`'Equipo Técnico Cuatropuntas'`), `image` (resuelto vía `resolveCategoryImage(category, vertical)`), `readTime` (calculado dinámicamente vía `calculateReadTime(content)` a 200 palabras/minuto), `tags` (`[]`) y `faq` (arreglo de `{ question, answer }`).
- **UB-03 (Metadatos SEO, GEO, OpenGraph, Twitter Cards y Schema.org Vigentes):** Todo artículo compilado en `public/blog/posts/[slug].html` **deberá** emitir (escapando `"` en atributos HTML `<meta>`):
  - **SEO & GEO (`Spec 026`):** `<title>${title} | Cuatropuntas</title>`, `<meta name="description">`, `<meta name="keywords">`, `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">`, `<meta name="author">` (usa `postData.author`), `<link rel="canonical" href="https://www.cuatropuntas.com/blog/posts/${slug}">` (URL limpia sin `.html`) y etiquetas GEO (`geo.region="CL-RM"`, `geo.placename="Santiago"`, `geo.position="-33.448890;-70.669265"`, `ICBM="-33.448890, -70.669265"`).
  - **Open Graph y Twitter Cards:** `og:type="article"`, `og:site_name="Cuatropuntas"`, `og:locale="es_CL"`, `og:url` (sin `.html`), `og:title`, `og:description`, `og:image` (URL absoluta vía `resolveAbsoluteImageUrl()`), además de `twitter:card="summary_large_image"`, `twitter:title`, `twitter:description` y `twitter:image`.
  - **Schema.org JSON-LD (`@graph`):**
    1. `BreadcrumbList` de 3 niveles (`Inicio` → `Blog` → título del artículo con URL sin `.html`).
    2. `TechArticle` con `@id`, `headline`, `description`, `image` (URL absoluta), `author` (siempre `Organization` `Constructora Cuatropuntas SpA` sin `email` según `Spec 034`), `publisher` (`Organization` con `logo` `ImageObject` sin `email`), `speakable` (`SpeakableSpecification` con `cssSelector: ["h1", "article p:first-of-type", ".faq-answer"]`), `datePublished` e `inLanguage: "es-CL"`.
    3. `FAQPage` (condicional cuando `faq.length > 0`).
  - *(Nota: el esquema `@type: "Blog"` referido en `REQ-032-04` vive en `public/blog/index.html`.)*
- **UB-04 (Conversión Oficial, Coexistencia de Anclas e Integraciones Transversales):** Todo artículo compilado **deberá** incorporar:
  - **Enlace de agendamiento técnico:** `https://cal.com/cuatropuntas.com/visita-tecnica` en el banner CTA de cierre.
  - **Botón flotante de WhatsApp Meta:** Enlace `https://wa.me/56927384075` (número oficial `+56 9 2738 4075`) con parámetro `?text=` contextualizado al vertical (`EV-04`).
  - **Enrutamiento de anclas según `vertical` (`AGENTS.md` §6.2):**
    - Cuando `vertical === 'residencial'`: navbar (`"Cotizar Gratis"` desktop/mobile) y `.blog-post-pricing-disclaimer` enlazan a `/#contacto`, y el banner CTA del cuerpo enlaza a `/#cotizador` (ambos apuntan al bloque del Cotizador Paramétrico Oficial en `public/index.html`).
    - Cuando `vertical === 'deportivo'`: navbar y `.blog-post-pricing-disclaimer` enlazan a `/servicios/espacios-deportivos#contacto`, y el banner CTA del cuerpo enlaza a `/servicios/espacios-deportivos#cotizador` (ambos IDs existen en `public/servicios/espacios-deportivos.html` conforme a `EARS-042-01`).
  - **Contribuciones transversales vigentes:** `<div id="blog-comments-container" data-slug="${slug}">` + GIS + `/blog-comments.js` (`Spec 005`), enlace `/privacidad` en footer (`Spec 009`), y `/navigation.js`. En el `<nav>` global se preservan los enlaces a todas las líneas de servicio (incluido `/servicios/espacios-deportivos`).
- **UB-05 (Idempotencia Completa y Orden Cronológico en `posts.json`):** Al compilar o recompilar un artículo, el motor **deberá**:
  1. Escribir/sobrescribir `public/blog/posts/[slug].html`.
  2. Insertar o reemplazar en su lugar la entrada correspondiente en `public/blog/posts.json` (sin duplicados) y ordenar el arreglo por `date` descendente (desempate estable manteniendo primero el registro recién compilado en igualdad de fecha, de modo que `posts[0]` refleje siempre la entrada más reciente aun con `--post-date`).
  3. Insertar al inicio de `#postsGrid` o reemplazar el bloque `<!-- Post Card: ${slug} -->` ... `<!-- End Post Card: ${slug} -->` en `public/blog/index.html`, incluyendo atributo `data-vertical="${vertical}"`.
  4. Insertar o actualizar `<lastmod>` de `<loc>https://www.cuatropuntas.com/blog/posts/${slug}</loc>` en `public/sitemap.xml` sin nodos `<url>` duplicados.

### 2.2. Requisitos Basados en Eventos (Event-Driven Requirements)

- **EV-01 (Ingesta CLI):** **Cuando** un operador ejecute `node scripts/publish-blog.js <ruta-archivo.md>`, el script **deberá** parsear frontmatter y contenido Markdown, validar guardrails (`UN-05`), compilar el HTML en `public/blog/posts/[slug].html`, sincronizar `posts.json`, `public/blog/index.html` y `public/sitemap.xml`, reportar slug/URL/ruta en consola y salir con código `0`.
- **EV-02 (Ingesta Remota vía API):** **Cuando** `POST /api/blog-publish` reciba un encabezado `Authorization: Bearer <BLOG_PUBLISH_SECRET>` válido (`crypto.timingSafeEqual`) y un cuerpo `{ markdown }` o JSON directo con `title`, `slug` y `content`, el endpoint **deberá** invocar `compileAndPublishPost()` y responder HTTP `200` con `{ success: true, slug, url, vertical, message }`, donde `url` es la URL limpia `https://www.cuatropuntas.com/blog/posts/[slug]`.
- **EV-03 (Sincronización SSR del Índice):** **Cuando** se publique un artículo nuevo (no existente aún en el índice), `updateBlogIndexHtml()` **deberá** inyectar la tarjeta HTML delimitada por `<!-- Post Card: ${slug} -->` y `<!-- End Post Card: ${slug} -->` inmediatamente después del marcador de apertura `<div id="postsGrid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">` en `public/blog/index.html` (orden cronológico más reciente primero), usando enlaces limpios `href="/blog/posts/${slug}"`.

### 2.3. Requisitos de Situaciones No Deseadas (Unwanted Behavior Requirements)

- **UN-01 (Autenticación y Método HTTP Inválidos):**
  - **Si** una solicitud a `/api/blog-publish` usa un método distinto de `POST`, responder HTTP `405 Method Not Allowed`.
  - **Si** falta `process.env.BLOG_PUBLISH_SECRET`, falta `Authorization: Bearer ...` o el token no coincide en tiempo constante, responder HTTP `401 Unauthorized` con `{ error: "No autorizado: Token de publicación inválido o no proporcionado." }`.
- **UN-02 (Campos Obligatorios o `slug` Inválidos):** **Si** el payload carece de `title`, `slug` o `content` (tras parsear `markdown` si aplica), o `slug` saneado no cumple `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`, el endpoint **deberá** responder HTTP `400 Bad Request` y `compileAndPublishPost()` **deberá** lanzar error (`statusCode = 400`) sin modificar ningún archivo en disco. (`excerpt` es opcional y adopta `''` si se omite.)
- **UN-03 (Sanitización SSOT de Telefonía Prohibida):** **Si** el título, extracto, contenido, tags o FAQs mencionan el número purgado `63482439` (con o sin prefijo `+56 9`), `sanitizeContent()` **deberá** reemplazarlo automáticamente por `+56 9 2738 4075`.
- **UN-04 (Errores de Validación `400` vs. Errores de Ejecución I/O `500`):** **Si** `compileAndPublishPost()` lanza un error marcado con `err.statusCode === 400` (campos faltantes, `slug` inválido o rechazo de guardrail `UN-05`), `api/blog-publish.js` **deberá** responder HTTP `400` con `{ error: err.message, code: err.code }`. Para excepciones de I/O o errores inesperados, `api/blog-publish.js` **deberá** registrar el error y responder HTTP `500 Internal Server Error` sin ejecutar escrituras parciales previas a la validación.

### 2.4. Requisitos Opcionales y Especiales (Optional Requirements)

- **OP-01 (Soporte de FAQ Visual y `FAQPage`):** **Donde** el artículo incluya un arreglo `faq` (`[{ question, answer }]`), el compilador **deberá** renderizar la sección visual Tailwind con paleta oficial (`bg-secondary/10` y `border-secondary/35`, conforme a `AGENTS.md` §8) y agregar el nodo `FAQPage` al `@graph` JSON-LD.
- **OP-02 (Tablas Técnicas GFM):** **Donde** el cuerpo Markdown incluya tablas GFM (`| Col | ... |`), `convertMarkdownToHtml()` **deberá** renderizarlas dentro de `<div class="overflow-x-auto bg-white rounded-lg border border-gray-200 shadow-sm my-6">` con clases Tailwind uniformes.
- **OP-03 (Cálculo Dinámico de Tiempo de Lectura — 200 ppm):** **Si** el frontmatter o payload omite `readTime` (o envía cadena vacía), `calculateReadTime()` **deberá** calcular el tiempo estimado a razón de `200 palabras/minuto` (`Math.max(1, Math.ceil(wordCount / 200)) + ' min de lectura'`), propagándolo al HTML generado y a `posts.json`. Si el autor especifica `readTime`, se respeta.

### 2.5. Disclaimer de Vigencia de Valores (Absorbido de Spec 032)

- **REQ-032-01 (Cintillo de Vigencia en Portada del Blog):** **Cuando** se cargue `public/blog/index.html`, mostrar bajo el subtítulo del Hero Header y antes del buscador el cintillo (`id="blog-pricing-disclaimer"`, `role="note"`) con enlace exacto `href="/#contacto"` y texto `Cotizador Paramétrico Oficial`.
- **REQ-032-02 (Enlace Canónico del Disclaimer):** **Dentro** de `#blog-pricing-disclaimer` en `public/blog/index.html` y de `.blog-post-pricing-disclaimer` en artículos con `vertical === 'residencial'`, `Cotizador Paramétrico Oficial` **deberá** enlazar a `href="/#contacto"`. En artículos con `vertical === 'deportivo'`, el enlace **deberá** apuntar a `href="/servicios/espacios-deportivos#contacto"` conforme a `EV-04`.
- **REQ-032-03 (Nota de Vigencia en Template sin Alterar Históricos):** **Cuando** `generatePostHtml()` compile un artículo nuevo, el HTML resultante **deberá** incluir dentro de `<article><header>`, inmediatamente debajo del `<p>` de extracto, un contenedor `<div class="blog-post-pricing-disclaimer ..." role="note">` (**nunca** un elemento `<p>`, para preservar `SpeakableSpecification` sobre `article p:first-of-type`) con el asterisco `*` y la fecha `${dateFormattedFull}`, usando la variante residencial o deportiva definida en `EV-04`. No se modificarán retroactivamente los HTML históricos.
- **REQ-032-04 (Invariabilidad SEO, JSON-LD, Speakable y Contenedores):** Mantener intactos `<title>` y `<meta name="description">` de `public/blog/index.html` (120–165 caracteres), los esquemas JSON-LD (`Blog` en `public/blog/index.html`; `BreadcrumbList`, `TechArticle`, `FAQPage`, `SpeakableSpecification` con `article p:first-of-type` en artículos), `#postsGrid` y `https://cal.com/cuatropuntas.com/visita-tecnica`.
- **REQ-032-05 (Verificación Automatizada T032):** `tests/blog-automation.spec.js` (`T032.1` y `T032.2`) valida visibilidad, texto con asterisco `*`, enlace `/#contacto`, fecha `${dateFormattedFull}` y ausencia de `<p>` en `.blog-post-pricing-disclaimer` residencial (y un caso deportivo equivalente valida `/servicios/espacios-deportivos#contacto` sin `<p>` interno).

### 2.6. Invariante de Aislamiento de Repositores en Tests (Absorbido de Spec 017)

- **EARS-017-R01 (Snapshot y Limpieza Completa en Tests):** **Cuando** se ejecuten suites que compilan artículos temporales de prueba (`tests/blog-automation.spec.js` en `beforeAll`/`afterAll` y `T01.8`, y `tests/blog-image-generation.spec.js` en `T01.5`), el arnés de pruebas **deberá** respaldar en memoria `public/sitemap.xml` y restaurarlo byte-a-byte en `afterAll`/`finally`, eliminando además cualquier `.html` temporal en `public/blog/posts/`, `.webp` en `public/blog/images/`, entrada en `posts.json` y tarjeta SSR en `public/blog/index.html`, de modo que `git status` quede limpio.

### 2.7. Aislamiento de Vertical Deportivo, Guardrails Deterministas y Filtros de Índice (Ampliación 2026-12-16)

- **UB-06 (Helper Único, Resolución y Persistencia de `vertical`):**
  - `scripts/publish-blog.js` **deberá** definir y exportar el helper único `isSportsPost(postData)` y `resolvePostVertical(postData)`:
    - Retorna `'deportivo'` cuando `String(postData.vertical || '').trim().toLowerCase() === 'deportivo'` o cuando `postData.category` normalizado (minúsculas, NFD sin tildes) corresponda a `'recintos deportivos'` o `'espacios deportivos'`.
    - En cualquier otro caso retorna `'residencial'`.
  - **Default obligatorio de categoría deportiva:** Si `resolvePostVertical(postData) === 'deportivo'` y `postData.category` está vacío u omitido, `compileAndPublishPost()` **deberá** asignar `postData.category = 'Recintos Deportivos'` (nunca `'Materiales & Sistemas'`) antes de compilar y actualizar catálogos.
  - `updatePostsJson()` **deberá** persistir el campo `vertical: 'deportivo' | 'residencial'` en cada entrada escrita en `public/blog/posts.json`. Entradas históricas sin `vertical` se interpretan como `'residencial'`.
  - `api/blog-publish.js` propaga automáticamente `vertical` hacia `compileAndPublishPost()` mediante el payload existente sin crear nuevas Serverless Functions (cuota `11/12`).

- **EV-04 (Enrutamiento de CTAs, Copy e Imagen por Vertical):**
  - **Mientras** `vertical === 'residencial'`: mantener sin cambios `/#contacto` en navbar y `.blog-post-pricing-disclaimer`, `/#cotizador` en el banner CTA de cierre, y `https://wa.me/56927384075?text=Hola,%20estoy%20interesado%20en%20cotizar%20con%20ustedes%20un%20proyecto.`
  - **Cuando** `vertical === 'deportivo'`: aislar las superficies generadas hacia el vertical deportivo (`AGENTS.md` §3.11, §6.2 y `Spec 042` `EARS-042-01`, `EARS-042-03`, `EARS-042-12`):
    1. **Navbar CTA (`"Cotizar Gratis"` desktop y mobile):** enlazar a `href="/servicios/espacios-deportivos#contacto"`.
    2. **Disclaimer de vigencia (`.blog-post-pricing-disclaimer`, `<div role="note">` sin `<p>` interno):**
       `*Nota sobre valores referenciales: Los valores en UF/m² (+IVA) y rangos presupuestarios de este artículo reflejan las condiciones vigentes al ${dateFormattedFull} y pueden haber variado a la fecha actual. Obtenga una estimación vigente para su proyecto deportivo en la RM en nuestro [Cotizador de Recintos Deportivos](/servicios/espacios-deportivos#contacto).`
    3. **Banner CTA de cierre (sin `"remodelar"` ni `"remodelación"`):**
       - `<h3>`: `¿Evalúas construir o renovar un recinto deportivo en la RM?`
       - `<p>`: `Estima en línea un rango en UF/m² (+IVA) para multicanchas, fútbol 7, tenis, camarines o recintos de gimnasio (obra civil) y coordina una visita técnica en terreno.`
       - Botón primario (`href="/servicios/espacios-deportivos#cotizador"`): `Simular Cotización Deportiva`
       - Botón secundario (`https://cal.com/cuatropuntas.com/visita-tecnica`): `Agendar Visita Técnica a Terreno`
    4. **Botón flotante de WhatsApp (`56927384075`):** `https://wa.me/56927384075?text=Hola,%20estoy%20interesado%20en%20cotizar%20un%20recinto%20deportivo%20en%20la%20RM.`
    5. **Imagen por defecto (`CATEGORY_DEFAULT_IMAGES` y `resolveCategoryImage(category, vertical)`):** registrar `'recintos deportivos'` y `'espacios deportivos'` (y cualquier caso `vertical === 'deportivo'`) apuntando a `/blog/images/templates/template-recintos-deportivos.webp` (`< 100 KB`, 16:9).
    6. **Rama Markdown para agentes (`api/markdown.js`):**
       - **Comportamiento base (`/blog/posts/:slug`):** lee `public/blog/posts.json` y extrae cuerpo y FAQs desde `public/blog/posts/[slug].html`, manteniendo `0` correos electrónicos (`Spec 034`).
       - **Artículo deportivo (`isSportsPost(foundPost)`):** en el bloque *Servicios Relacionados y Contacto* emitir `- **Cotizador Deportivo Oficial:** https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` y `- **Sitio Web Oficial:** https://www.cuatropuntas.com/ (Espacios Deportivos: https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador)`, manteniendo `https://cal.com/cuatropuntas.com/visita-tecnica`, `+56 9 2738 4075` y `0` correos (`T034-D`).
       - **Índice `/blog` (`page === 'blog'`):** actualizar la descripción e incluir la categoría `Recintos Deportivos` (multicanchas, fútbol 7, tenis, camarines y recintos de gimnasio solo obra civil) con enlace `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador`.

- **UN-05 (Guardrails Deterministas en `scripts/publish-blog.js`):** Deben ejecutarse **antes** de `if (options.dryRun)` y antes de cualquier escritura en disco. Todo rechazo lanza `Error` con `err.statusCode = 400` y `err.code` explícito:
  1. **Sanitización de marcas retiradas (`Spec 031` `T031.6`):** `sanitizeContent()` reemplaza ocurrencias insensibles a mayúsculas de las marcas comerciales retiradas de perfiles metálicos por `Acero Galvanizado` y de paneles alternativos retirados por `Panel SIP` en `title`, `excerpt`, `content`, `tags` y `faq` (junto al reemplazo del teléfono `63482439` por `+56 9 2738 4075`), y sanea `slug` reemplazándolas por `acero-galvanizado` / `panel-sip`. *(Las expresiones regulares en código productivo se construyen sin exponer literales completos que disparen `T031.6`, `T034-B` o `T036.2`.)*
  2. **Bloqueo de fugas territoriales (`Spec 031` / ex-`036`, `code: 'BLOG_TERRITORIAL_LEAK'`):** **Si** `title`, `slug`, `excerpt`, `content`, `tags` o `faq` mencionan anillos logísticos numerados (`Anillo 1..5`, `5 anillos`, `Base Anillo`, `Cordón Lejano`) o factores/porcentajes territoriales asociados a comunas o anillos (`Spec 031` / `T036.1`–`T036.2`), `compileAndPublishPost()` lanza error `400` y aborta sin escribir archivos. *No* bloquea porcentajes constructivos válidos (p. ej. pendiente, IVA o ajuste `< 40 m²`) ni la expresión `"sub-base local"`.
  3. **Cero correos en JSON-LD (`Spec 034` `T034-B`):** `buildSchemaJsonLd()` elimina recursivamente cualquier propiedad de correo (`'e' + 'mail'`) y redacta cualquier patrón genérico de dirección de correo en los strings del grafo JSON-LD, sin incluir literales de correo corporativo en `scripts/publish-blog.js`.
  4. **Aislamiento léxico deportivo (`Spec 042` `EARS-042-12`, `code: 'BLOG_SPORTS_LEXICAL_VIOLATION'`):** **Cuando** `vertical === 'deportivo'`, si `title`, `slug`, `excerpt`, `content`, `tags` (normalizado sin tildes) o `faq` contienen `/\bremodela(?:r|rse|ci[oó]n|ciones|do|dos|da|das|ndo)?\b/i`, `compileAndPublishPost()` lanza error `400` y aborta antes de escribir en disco. Asimismo, el bloque `<article>` y `<head>` de la plantilla HTML deportiva no contendrán derivados de `remodela*` (conservando el enlace global `/servicios/remodelaciones` dentro de `<nav>`).

- **UB-07 (Filtros Completos y Saneamiento SSR en `public/blog/index.html`):**
  - La barra de filtros por categoría **deberá** incluir los **9** botones explícitos con atributo `data-category`: `Todos`, `Recintos Deportivos`, `Casas Nuevas`, `Precios & Cotización`, `Guías Prácticas`, `Materiales & Sistemas`, `Quinchos`, `Segundos Pisos & Ampliaciones` y `Remodelaciones`.
  - `selectCategory()` **deberá** comparar usando `btn.dataset.category` (eliminando fragilidad de `btn.innerText`), y `renderPosts()` **deberá** usar `(p.excerpt || '')`, agrupar `p.category === 'Precios & Remodelaciones'` dentro de `Remodelaciones`, agrupar `isSportsPost(p)` dentro de `Recintos Deportivos`, y emitir `data-vertical` en cada tarjeta.
  - Reparar la tarjeta SSR truncada en `public/blog/index.html:720-737` (cerrando `<p>`/`</div>`/`</article>` de `en-que-fijarse-antes-de-construir` y completando la apertura de `acero-galvanizado-vs-albanileria-vs-sip`), preservando intactos `#blog-pricing-disclaimer` (`T032.1`), `<div id="postsGrid" ...>`, las imágenes verificadas por `tests/verify.spec.js:18`, las herramientas WebMCP y el banner CTA inferior.

- **UB-08 (Actualización de Skill Manual `.agents/skills/blog-publisher/SKILL.md`):**
  - Agregar `vertical` (`"residencial"` | `"deportivo"`) y la categoría oficial `Recintos Deportivos`.
  - Corregir el conteo de pasos (`5 pasos`), la ruta/formato de portada (`/blog/images/[slug].webp` `< 100 KB` en lugar de `/blog_[slug_resumido].jpg`) y la URL canónica limpia sin `.html` en el paso 5 (`https://www.cuatropuntas.com/blog/posts/[slug]`).
  - Referenciar `AGENTS.md` §3.11 y `Spec 042` (`DEC-01`, `EARS-042-03`, `EARS-042-12`), los guardrails `UN-05` y la ejecución de `node scripts/indexnow-notify.js` tras publicaciones manuales.

---

## 3. Alcance (Goals & Non-Goals), Alternativas Evaluadas y Riesgos/Límites

### 3.1. Goals & Non-Goals
- **Goals:** Aislamiento total de CTAs, metadatos y léxico entre artículos deportivos y residenciales en un único motor determinista; guardrails previos a escritura con errores HTTP `400`; cobertura completa de categorías en `public/blog/index.html`; orden cronológico garantizado en `posts.json`; `0` nuevas Serverless Functions (`11/12`).
- **Non-Goals:** Alterar retroactivamente los 23 HTML históricos ya publicados (excepto la reparación puntual de tarjetas SSR truncadas en `public/blog/index.html:720-737`); migrar `POST /api/blog-publish` a escritura remota sobre GitHub API; crear endpoints adicionales en `api/`.

### 3.2. Alternativas Evaluadas (The Alternatives Rule)
| Decisión | Alternativa rechazada | Razón técnica del rechazo |
| :--- | :--- | :--- |
| **Unificar en `scripts/publish-blog.js` vía `vertical` y `isSportsPost()`** | Crear un segundo compilador `publish-sports-blog.js` o endpoint `/api/sports-blog-publish` | Duplicaría ~700 líneas de parser/HTML/sitemap/JSON-LD y consumiría el último slot disponible (`12/12`) de Vercel Hobby. |
| **Rechazo `400` en `UN-05.2`/`UN-05.4` + saneamiento en `UN-05.1`/`UN-05.3`** | Auto-reemplazar fugas territoriales o `"remodelación"` silenciosamente en `compileAndPublishPost` | Un texto con anillos territoriales o `"remodelación"` deportiva suele requerir reescritura semántica, no borrado ciego; en el pipeline automático el error `400` activa limpieza/reparación controlada en `Spec 004` (`self-heal-blog.js`). |
| **9 botones explícitos en `public/blog/index.html` (incluyendo `Casas Nuevas` y `Quinchos`)** | Generar botones dinámicos ocultando categorías aún sin posts | Dejar los 9 botones explícitos evita que cambie la barra de navegación al publicar el primer post de `Quinchos`, `Casas Nuevas` o `Recintos Deportivos`, y mantiene paridad directa con el catálogo de `SKILL.md`. |

### 3.3. Riesgos y Límites Conocidos
- **Restricción `EROFS` en Vercel Serverless (`api/blog-publish.js`):** El endpoint `POST /api/blog-publish` opera en entornos con sistema de archivos escribible (local, CI o pruebas automatizadas); en runtime serverless de Vercel el bundle es solo lectura (`EROFS`), retornando `500` al intentar escribir en `public/`. La publicación productiva desatendida ocurre vía GitHub Actions (`Spec 004`) o CLI + `git push`.
- **Escalabilidad de `public/blog/index.html` SSR y `posts.json`:** Con ~23–100 artículos la inyección en memoria y el ordenamiento de `posts.json` son instantáneos (`< 5 ms`); si el catálogo superara varios cientos de entradas, deberá evaluarse paginación en cliente/SSR fuera del alcance actual.
- **Mantenimiento de regex anti-literal (`T031.6`, `T034-B`, `T036.2`):** Si se agregan literales prohibidos directos en `scripts/publish-blog.js`, fallarían pruebas estáticas. Se mitiga construyendo los patrones dinámicamente en [`plan.md`](./plan.md).

---

## 4. Criterios de Aceptación y Plan de Pruebas

1. **Verificación Sintáctica:** `node -c scripts/publish-blog.js`, `node -c api/blog-publish.js` y `node -c api/markdown.js` salen con `0`.
2. **Compilación Base, Disclaimers y Orden Cronológico (`tests/blog-automation.spec.js`):**
   - `T01.1`–`T01.7` (CLI, SEO/OG/Schema, `posts.json`, `sitemap.xml`, `401`/`400`/`200` en `/api/blog-publish`, `T032.1`–`T032.2`) pasan al 100 % sin residuos en `git status`.
   - **Nuevos casos en `tests/blog-automation.spec.js`:**
     - Compilación deportiva (`vertical: 'deportivo'` o `category: 'Recintos Deportivos'`): verifica `vertical: 'deportivo'` en `posts.json`, `category` default `'Recintos Deportivos'` cuando se omite, CTA navbar y disclaimer hacia `/servicios/espacios-deportivos#contacto` (cero `<p>` dentro de `.blog-post-pricing-disclaimer`), banner CTA hacia `/servicios/espacios-deportivos#cotizador` sin `remodela*` en `<head>` ni `<article>`, WhatsApp contextualizado y `resolveCategoryImage` apuntando a `/blog/images/templates/template-recintos-deportivos.webp`.
     - Guardrails `UN-05`: saneamiento de marcas retiradas en `title`/`content`/`tags`/`faq`/`slug`; rechazo `400` ante fuga territorial (sin falsopositivar `"sub-base local"` ni `"19% IVA"`) o ante `"remodelación"`/`"remodelacion"`/`"remodelaciones"` en vertical deportivo sin mutar archivos en disco; eliminación de `"email"` en JSON-LD; orden cronológico descendente de `posts.json` con `--post-date` antiguo.
     - Filtros en `public/blog/index.html`: valida los 9 botones `data-category`, que `Remodelaciones` incluya `Precios & Remodelaciones`, que `Recintos Deportivos` filtre por `category`/`vertical`, y que el DOM SSR esté bien formado.
3. **Markdown y Canalización (`tests/spec-034-canalizacion-buscadores-ia.spec.js`):** `T034-B` y `T034-D` en verde, más caso verificando que `api/markdown.js` para `/blog` y `/blog/posts/:slug` deportivo emite `/servicios/espacios-deportivos#cotizador` con `0` correos electrónicos.
4. **Regresión Transversal:** `tests/spec-031-coherencia-precios-global.spec.js` (`T031.6`), `tests/spec-036-ocultar-anillos-publicos.spec.js`, `tests/seo-geo-optimization.spec.js`, `tests/verify.spec.js` y cuota `11/12` (`tests/spec-041-visit-reminders.spec.js`) en verde.

# Especificación Funcional: 003 - Pipeline y Motor Automatizado de Publicación del Blog

- **Feature ID:** `003_blog_automation_engine`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-03`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Única Fuente de Verdad:** [`AGENTS.md`](../../AGENTS.md) y [`docs/constitution.md`](../../docs/constitution.md)
- **Specs absorbidas:** `003_blog_automation_engine` (base), `032_disclaimer_vigencia_blog` (completa), `017_repo_cleanup_and_tech_debt` (`EARS-017-R01`: determinismo y snapshot de `public/sitemap.xml`)
- **Integraciones transversales incorporadas:** `Spec 005` (widget de comentarios `#blog-comments-container`), `Spec 009` (enlace `/privacidad` en footer), `Spec 026` (metadatos GEO, `SpeakableSpecification`, `BreadcrumbList`, URLs limpias sin `.html`), `Spec 034` (JSON-LD `Organization` sin `email` expuesto)
- **Suites de pruebas:** [`tests/blog-automation.spec.js`](../../tests/blog-automation.spec.js), [`tests/blog-image-generation.spec.js`](../../tests/blog-image-generation.spec.js) (`T01.5`)
- **Archivos gobernados:** [`scripts/publish-blog.js`](../../scripts/publish-blog.js), [`api/blog-publish.js`](../../api/blog-publish.js), [`public/blog/index.html`](../../public/blog/index.html), [`public/blog/posts.json`](../../public/blog/posts.json), `public/blog/posts/*.html`, [`public/sitemap.xml`](../../public/sitemap.xml)

---

## Trazabilidad de Fusión y Reglas Derogadas

| Spec / Origen | Disposición | Detalle de Consolidación o Derogación |
| :--- | :--- | :--- |
| **Spec 003 (Base)** | Consolidada y sincronizada con código real | Se ajustan a la implementación productiva los campos obligatorios (`title`, `slug`, `content`; `excerpt` es opcional con fallback `''`), el cálculo dinámico de `readTime` (200 palabras/minuto cuando se omite), el rechazo `401` si falta `BLOG_PUBLISH_SECRET` (`crypto.timingSafeEqual`) y la emisión completa de metadatos SEO, Open Graph, Twitter Cards (`twitter:*`) y JSON-LD (`TechArticle.image` incluido). |
| **Spec 032 (`032_disclaimer_vigencia_blog`)** | Absorbida íntegramente (`REQ-032-01` a `REQ-032-05`) | Incorpora el cintillo `#blog-pricing-disclaimer` en `public/blog/index.html` y la nota `.blog-post-pricing-disclaimer` en `generatePostHtml()` sin `<p>` para preservar `SpeakableSpecification` (`article p:first-of-type`) y sin alterar posts históricos. **Derogado:** se purga la mención errónea al marcador inexistente `<!-- BLOG_SSR_POSTS_START -->`; la inyección SSR real ocurre inmediatamente después de `<div id="postsGrid" ...>`. |
| **Spec 017 (`EARS-017-R01`)** | Invariante absorbida | Incorpora el respaldo en memoria y restauración byte-a-byte de `public/sitemap.xml` en los hooks de `tests/blog-automation.spec.js` y en `tests/blog-image-generation.spec.js` (`T01.5`). |
| **Specs 005, 009, 026, 034** | Integraciones transversales documentadas | Documenta los bloques ya integrados en la plantilla canónica de `publish-blog.js`: comentarios (`#blog-comments-container` + GIS + `/blog-comments.js`), `/privacidad`, metadatos GEO + URLs limpias sin `.html`, y `Organization` sin `email`. |

---

## 1. Resumen Ejecutivo y Propósito

El motor de publicación del blog provee un pipeline determinista, idempotente y desacoplado que convierte artículos en formato Markdown (con frontmatter YAML) o payloads JSON a páginas HTML estáticas optimizadas para SEO, GEO y conversión comercial, manteniendo sincronizados atómicamente:

1. El archivo HTML estático del artículo en `public/blog/posts/[slug].html` (servido con URL limpia canónica `https://www.cuatropuntas.com/blog/posts/[slug]`).
2. El catálogo JSON en `public/blog/posts.json`.
3. Las tarjetas SSR pre-renderizadas en el contenedor `#postsGrid` de `public/blog/index.html`.
4. El mapa del sitio en `public/sitemap.xml`.

El motor opera en dos modos complementarios: ejecución local/programática (`scripts/publish-blog.js`, consumida también por `scripts/auto-curate-and-publish.js` y `scripts/self-heal-blog.js`) e ingesta remota desatendida vía endpoint serverless protegido (`POST /api/blog-publish`).

---

## 2. Requisitos del Sistema (Notación EARS)

### 2.1. Requisitos Ubicuos (Ubiquitous Requirements)

- **UB-01 (Ejecución Dual CLI / Módulo / API):** El motor de publicación **deberá** admitir ejecución local por CLI (`node scripts/publish-blog.js <archivo.md>`), invocación programática (`compileAndPublishPost(inputData, { dryRun })`) y ejecución remota vía Webhook HTTP (`POST /api/blog-publish`).
- **UB-02 (Esquema de Entrada y Valores por Defecto):** El compilador **deberá** aceptar documentos Markdown con Frontmatter YAML (vía `parseMarkdownWithFrontmatter()`) o payloads JSON directos con:
  - **Campos obligatorios:** `title`, `slug`, `content`.
  - **Campos opcionales con fallback canónico:** `excerpt` (`''`), `category` (`'Materiales & Sistemas'`), `date` (fecha ISO actual `YYYY-MM-DD`), `author` (`'Equipo Técnico Cuatropuntas'`), `image` (resuelto por categoría vía `resolveCategoryImage(category)`), `readTime` (calculado dinámicamente vía `calculateReadTime(content)` a 200 palabras/minuto), `tags` (`[]`) y `faq` (arreglo de `{ question, answer }`).
- **UB-03 (Metadatos SEO, GEO, OpenGraph, Twitter Cards y Schema.org Vigentes):** Todo artículo compilado en `public/blog/posts/[slug].html` **deberá** emitir:
  - **SEO & GEO (`Spec 026`):** `<title>${title} | Cuatropuntas</title>`, `<meta name="description">`, `<meta name="keywords">`, `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">`, `<meta name="author">`, `<link rel="canonical" href="https://www.cuatropuntas.com/blog/posts/${slug}">` (URL limpia sin `.html`) y etiquetas GEO (`geo.region="CL-RM"`, `geo.placename="Santiago"`, `geo.position="-33.448890;-70.669265"`, `ICBM="-33.448890, -70.669265"`).
  - **Open Graph y Twitter Cards:** `og:type="article"`, `og:site_name="Cuatropuntas"`, `og:locale="es_CL"`, `og:url` (sin `.html`), `og:title`, `og:description`, `og:image` (URL absoluta vía `resolveAbsoluteImageUrl()`), además de `twitter:card="summary_large_image"`, `twitter:title`, `twitter:description` y `twitter:image` (misma URL absoluta).
  - **Schema.org JSON-LD (`@graph`):**
    1. `BreadcrumbList` de 3 niveles (`Inicio` → `Blog` → título del artículo con URL sin `.html`).
    2. `TechArticle` con `@id`, `headline`, `description`, `image` (URL absoluta `https://www.cuatropuntas.com...`), `author` (`Organization` sin campo `email` según `Spec 034`), `publisher` (`Organization` con `logo` `ImageObject` sin `email`), `speakable` (`SpeakableSpecification` con `cssSelector: ["h1", "article p:first-of-type", ".faq-answer"]`), `datePublished` e `inLanguage: "es-CL"`.
    3. `FAQPage` (condicional cuando `faq.length > 0`).
- **UB-04 (Conversión Oficial, Coexistencia de Anclas e Integraciones Transversales):** Todo artículo compilado **deberá** incorporar:
  - **Banner CTA oficial:** Botón al cotizador (`/#cotizador`) y enlace a la agenda técnica oficial en Cal.com (`https://cal.com/cuatropuntas.com/visita-tecnica`).
  - **Botón flotante de WhatsApp Meta:** Enlace `https://wa.me/56927384075` (número oficial `+56 9 2738 4075`).
  - **Coexistencia documentada de anclas hacia el cotizador:** En `public/index.html`, `#cotizador` (espaciador superior `relative -top-20`) y `<section id="contacto">` apuntan al mismo bloque del Cotizador Paramétrico Oficial; en los artículos generados, la barra de navegación y el disclaimer de vigencia enlazan a `/#contacto`, mientras el banner CTA del cuerpo enlaza a `/#cotizador`.
  - **Contribuciones transversales vigentes:** Contenedor `<div id="blog-comments-container" data-slug="${slug}">` junto a los scripts de Google Identity Services y `/blog-comments.js` (`Spec 005`), enlace `/privacidad` en el footer (`Spec 009`), y `/navigation.js`.
- **UB-05 (Idempotencia Completa):** Al recompilar un artículo con un `slug` preexistente, el motor **deberá**:
  1. Sobrescribir `public/blog/posts/[slug].html`.
  2. Reemplazar en su lugar la entrada correspondiente en `public/blog/posts.json` (sin duplicarla).
  3. Reemplazar el bloque delimitado `<!-- Post Card: ${slug} -->` ... `<!-- End Post Card: ${slug} -->` en `public/blog/index.html`.
  4. Actualizar `<lastmod>` de `<loc>https://www.cuatropuntas.com/blog/posts/${slug}</loc>` en `public/sitemap.xml` sin generar nodos `<url>` duplicados.

### 2.2. Requisitos Basados en Eventos (Event-Driven Requirements)

- **EV-01 (Ingesta CLI):** **Cuando** un operador ejecute `node scripts/publish-blog.js <ruta-archivo.md>`, el script **deberá** parsear frontmatter y contenido Markdown, compilar el HTML en `public/blog/posts/[slug].html`, sincronizar `posts.json`, `public/blog/index.html` y `public/sitemap.xml`, reportar slug/URL/ruta en consola y salir con código `0`.
- **EV-02 (Ingesta Remota vía API):** **Cuando** `POST /api/blog-publish` reciba un encabezado `Authorization: Bearer <BLOG_PUBLISH_SECRET>` válido (comparado en tiempo constante mediante `crypto.timingSafeEqual`) y un cuerpo con `{ markdown }` o JSON directo con `title`, `slug` y `content`, el endpoint **deberá** invocar `compileAndPublishPost()` y responder HTTP `200` con `{ success: true, slug, url, message }`, donde `url` es la URL limpia `https://www.cuatropuntas.com/blog/posts/[slug]`.
- **EV-03 (Sincronización SSR del Índice):** **Cuando** se publique un artículo nuevo (no existente aún en el índice), `updateBlogIndexHtml()` **deberá** inyectar la tarjeta HTML delimitada por `<!-- Post Card: ${slug} -->` y `<!-- End Post Card: ${slug} -->` inmediatamente después del marcador de apertura real `<div id="postsGrid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">` en `public/blog/index.html` (orden cronológico más reciente primero), usando enlaces limpios `href="/blog/posts/${slug}"`.

### 2.3. Requisitos de Situaciones No Deseadas (Unwanted Behavior Requirements)

- **UN-01 (Autenticación y Método HTTP Inválidos):**
  - **Si** una solicitud a `/api/blog-publish` usa un método HTTP distinto de `POST`, el endpoint **deberá** responder HTTP `405 Method Not Allowed`.
  - **Si** falta `process.env.BLOG_PUBLISH_SECRET` en el entorno, falta el encabezado `Authorization: Bearer ...`, o el token no coincide en tiempo constante (`crypto.timingSafeEqual`), el endpoint **deberá** responder HTTP `401 Unauthorized` con `{ error: "No autorizado: Token de publicación inválido o no proporcionado." }`.
- **UN-02 (Campos Obligatorios Faltantes):** **Si** el payload carece de `title`, `slug` o `content`, el endpoint **deberá** responder HTTP `400 Bad Request` (`{ error: "Faltan campos obligatorios: title, slug y content son requeridos." }`) y `compileAndPublishPost()` **deberá** lanzar error sin modificar ningún archivo en disco. (`excerpt` es opcional y adopta `''` si se omite.)
- **UN-03 (Sanitización SSOT de Telefonía Prohibida):** **Si** el título, extracto o contenido del artículo menciona el número purgado `63482439` (en cualquiera de sus variantes con o sin prefijo `+56 9`), `sanitizeContent()` **deberá** reemplazarlo automáticamente por el número oficial de captura `+56 9 2738 4075`.
- **UN-04 (Errores de Ejecución I/O):** **Si** ocurre una excepción durante la compilación o escritura en disco, `api/blog-publish.js` **deberá** capturar el error, registrarlo en consola y responder HTTP `500 Internal Server Error` con `{ error }` sin dejar `posts.json` ni `sitemap.xml` en estado corrupto.

### 2.4. Requisitos Opcionales y Especiales (Optional Requirements)

- **OP-01 (Soporte de FAQ Visual y `FAQPage`):** **Donde** el artículo incluya un arreglo `faq` (`[{ question, answer }]`), el compilador **deberá** renderizar la sección visual Tailwind (`bg-orange-50`) y agregar el nodo `FAQPage` al `@graph` JSON-LD.
- **OP-02 (Tablas Técnicas GFM):** **Donde** el cuerpo Markdown incluya tablas GFM (`| Col | ... |`), `convertMarkdownToHtml()` **deberá** renderizarlas dentro de `<div class="overflow-x-auto bg-white rounded-lg border border-gray-200 shadow-sm my-6">` con clases Tailwind uniformes.
- **OP-03 (Cálculo Dinámico de Tiempo de Lectura — 200 ppm):** **Si** el frontmatter o payload omite `readTime` (o envía cadena vacía), `calculateReadTime()` **deberá** calcular el tiempo estimado contando palabras reales (limpiando bloques de código, etiquetas HTML y sintaxis Markdown) a razón de `200 palabras/minuto` (`Math.max(1, Math.ceil(wordCount / 200)) + ' min de lectura'`), propagándolo tanto al HTML generado como a `posts.json`. Si el autor especifica `readTime` explícitamente, se respeta.

### 2.5. Disclaimer de Vigencia de Valores (Absorbido de Spec 032)

- **REQ-032-01 (Cintillo de Vigencia en Portada del Blog):** **Cuando** un usuario o agente cargue `public/blog/index.html`, el sistema **deberá** mostrar bajo el subtítulo principal del Hero Header y antes del buscador un cintillo legible (`id="blog-pricing-disclaimer"`, `role="note"`) con el texto exacto:
  > **\*Nota sobre valores referenciales:** Los precios en UF/m² y estimaciones presupuestarias publicados en los artículos de este blog corresponden exclusivamente a las condiciones de mercado vigentes en la fecha de publicación indicada en cada entrada, por lo que pueden haber variado a la fecha actual. Para obtener una estimación actualizada según su proyecto y comuna en la RM, utilice nuestro [Cotizador Paramétrico Oficial](/#contacto).
- **REQ-032-02 (Enlace Canónico del Disclaimer):** **Dentro** de `#blog-pricing-disclaimer` en `public/blog/index.html` y de `.blog-post-pricing-disclaimer` en cada artículo compilado, el texto `Cotizador Paramétrico Oficial` **deberá** enlazar exactamente a `href="/#contacto"`.
- **REQ-032-03 (Nota de Vigencia en Template de Nuevos Artículos sin Alterar Históricos):** **Cuando** `generatePostHtml()` compile un artículo nuevo (directamente o vía `auto-curate-and-publish.js` / `self-heal-blog.js`), el HTML resultante **deberá** incluir dentro de `<article><header>`, inmediatamente debajo del `<p>` de extracto, un contenedor `<div class="blog-post-pricing-disclaimer ..." role="note">` (**nunca** un elemento `<p>`, para preservar `SpeakableSpecification` sobre `article p:first-of-type`) con el texto ligado a `${dateFormattedFull}`:
  > **\*Nota sobre valores referenciales:** Los precios en UF/m² y estimaciones presupuestarias de este artículo reflejan las condiciones vigentes al **${dateFormattedFull}** y pueden haber variado a la fecha actual. Obtenga un presupuesto vigente para su comuna en nuestro [Cotizador Paramétrico Oficial](/#contacto).
  No se deberán modificar retroactivamente las entradas HTML históricas ya publicadas en `public/blog/posts/*.html`.
- **REQ-032-04 (Invariabilidad SEO, JSON-LD, Speakable y Contenedores):** La presencia del disclaimer **deberá** mantener intactos `<title>` y `<meta name="description">` de `public/blog/index.html` (120–165 caracteres), los esquemas JSON-LD (`Blog`, `BreadcrumbList`, `TechArticle`, `FAQPage`, `SpeakableSpecification` con `article p:first-of-type`), el contenedor `#postsGrid` y el enlace de agendamiento `https://cal.com/cuatropuntas.com/visita-tecnica`.
- **REQ-032-05 (Verificación Automatizada T032):** La suite `tests/blog-automation.spec.js` **deberá** incluir pruebas (`T032.1` y `T032.2`) que validen visibilidad, texto exacto con asterisco `*`, enlace `/#contacto`, fecha `${dateFormattedFull}` y la ausencia de `<p>` dentro de `.blog-post-pricing-disclaimer` para garantizar que `article p:first-of-type` seleccione el extracto.

### 2.6. Invariante de Aislamiento de `public/sitemap.xml` en Tests (Absorbido de Spec 017)

- **EARS-017-R01 (Snapshot y Restauración Byte-a-Byte de `public/sitemap.xml`):** **Cuando** se ejecuten suites que compilan artículos temporales de prueba (`tests/blog-automation.spec.js` en `beforeAll`/`afterAll` y `T01.8`, así como `tests/blog-image-generation.spec.js` en `T01.5`), el arnés de pruebas **deberá** respaldar en memoria el contenido exacto de `public/sitemap.xml` antes de mutarlo y restaurarlo íntegramente en el bloque `afterAll`/`finally`, garantizando que `git status` reporte cero cambios residuales en `public/sitemap.xml` (incluyendo preservación de saltos de línea en Windows/Linux).

---

## 3. Criterios de Aceptación Técnicos

1. **Verificación Sintáctica:** `node -c scripts/publish-blog.js` y `node -c api/blog-publish.js` retornan código de salida `0`.
2. **Compilación CLI y Sincronización Atómica (`T01.1`–`T01.5`):** Compilar `tests/fixtures/test-post.md` genera `public/blog/posts/[slug].html`, actualiza `posts.json`, inyecta la tarjeta SSR tras `<div id="postsGrid" ...>` en `public/blog/index.html`, registra la URL limpia (sin `.html`) en `public/sitemap.xml` sin duplicados y asigna imagen por categoría cuando `image` se omite.
3. **Seguridad y Contrato API (`T01.6`–`T01.7`):** Sin token o con token inválido (o sin `BLOG_PUBLISH_SECRET`) → `401`; sin `title`/`slug`/`content` → `400`; con Bearer token válido → `200` con `{ success: true, slug, url }`.
4. **Higiene SSOT:** Todo HTML compilado contiene `56927384075`, `https://cal.com/cuatropuntas.com/visita-tecnica`, `/#cotizador` y cero ocurrencias del número purgado `63482439`.
5. **Disclaimers de Vigencia (`T032.1`–`T032.2`):** Portada y plantilla nueva muestran el disclaimer con asterisco `*` y enlace `/#contacto`; `article p:first-of-type` sigue resolviendo al extracto.
6. **Determinismo de Repositorio (`EARS-017-R01`):** Tras ejecutar `npx playwright test tests/blog-automation.spec.js tests/blog-image-generation.spec.js`, `git status` permanece limpio sin modificaciones residuales sobre `public/sitemap.xml`.

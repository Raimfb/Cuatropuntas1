# Spec 026: Optimización SEO Técnico Canónico, Local GEO (Chile/RM), GEO IA 2026 e IndexNow

- **Feature ID:** `026_seo_geo_search_optimization`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-03`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Specs absorbidas:** `026_seo_geo_search_optimization`, `028_blindaje_seo_geo_indexnow`
- **Suites de pruebas:** `tests/seo-geo-optimization.spec.js`
- **Archivos gobernados:** `public/**/*.html`, `public/sitemap.xml`, `public/robots.txt`, `public/llms.txt`, `public/llms-full.txt`, `public/4a9c8e1d7f2b5a3c6e0d9b8f7a6c5e4d.txt`, `scripts/publish-blog.js`, `scripts/publish-facebook.js`, `scripts/indexnow-notify.js`, `.github/workflows/weekly-blog.yml`, `vercel.json`

---

## Trazabilidad de Fusión

| Spec Fuente | Alcance Absorbido | Reglas Derogadas / Ajustes a Producción Vigente |
| :--- | :--- | :--- |
| **Spec 026** (`026_seo_geo_search_optimization`) | URLs canónicas sin trailing slash, eliminación de redirecciones 308 internas, sincronización de `sitemap.xml` y `robots.txt`, optimización de snippets SERP, meta etiquetas Local GEO (`geo.region`, `geo.placename`, `geo.position`, `ICBM`), cobertura de comunas RM de alto valor en `LocalBusiness.areaServed`, `AggregateOffer.lowPrice = "11"`, enriquecimiento de `llms.txt`/`llms-full.txt`, y `TechArticle` con `publisher` + `speakable`. | Estado actualizado de `Aprobado / En Ejecución` a `IMPLEMENTED`.<br>**Actualizado** el conteo fijo de "17 posts" al catálogo dinámico de todos los artículos presentes en `public/blog/posts/*.html`.<br>En `llms.txt`/`llms-full.txt` y JSON-LD rige además la prohibición de correo electrónico (`Spec 034`) y la reserva de anillos logísticos (`Spec 031 (incl. ex-036)`). |
| **Spec 028** (`028_blindaje_seo_geo_indexnow`) | Eliminación total de extensiones `.html` en sitio, blog, `sitemap.xml`, `llms-full.txt`, `scripts/publish-blog.js` y `scripts/publish-facebook.js`; incorporación de `/privacidad` en `sitemap.xml`; sincronización `lowPrice: "11"` / `highPrice: "13"` en `remodelaciones.html`; nodos `BreadcrumbList`, `FAQPage` y `WebPage`; bots de búsqueda IA 2026 (`OAI-SearchBot`, `ChatGPT-User`, `CCBot`); directivas `max-snippet:-1` + `X-Robots-Tag`; clave IndexNow `public/4a9c8e1d7f2b5a3c6e0d9b8f7a6c5e4d.txt`, `scripts/indexnow-notify.js` e integración en `.github/workflows/weekly-blog.yml`. | Estado actualizado a `IMPLEMENTED` y unificado con `Spec 026` bajo una única suite (`tests/seo-geo-optimization.spec.js`). Conteo fijo de "17 posts" reemplazado por verificación dinámica sobre todo `public/blog/posts/*.html`. |

---

## 1. Contexto y Objetivos de Negocio

Maximizar la presencia orgánica y la citabilidad de **Constructora Cuatropuntas SpA** (`https://www.cuatropuntas.com`) en dos frentes complementarios:
1. **Motores de Búsqueda Tradicionales (Google, Bing):** Cero cadenas de redirección 308 (sin trailing slashes ni extensiones `.html`), metadatos locales de Chile/RM, snippets SERP limpios e indexación instantánea mediante **IndexNow**.
2. **Motores de Respuesta Generativa (GEO — ChatGPT Search, Perplexity, Gemini, Claude, Apple Intelligence):** Datos estructurados Schema.org completos (`AggregateOffer` sincronizado al SSOT, `TechArticle`, `speakable`, `BreadcrumbList`, `FAQPage`, `WebPage`), catálogos `llms.txt`/`llms-full.txt`, permisos explícitos para bots de búsqueda IA y snippets ilimitados (`max-snippet:-1`).

---

## 2. Requisitos Funcionales y Técnicos (Sintaxis EARS)

### 2.1. SEO Técnico Canónico y Eliminación Total de Trailing Slashes / `.html`

- **REQ-SEO-01 (Canónicos Limpios):** **Cuando** un rastreador web inspeccione cualquier página HTML del sitio (`public/**/*.html`), el sistema **DEBE** proveer un enlace `<link rel="canonical">` absoluto bajo `https://www.cuatropuntas.com` sin trailing slash (salvo la raíz `/`) y sin extensión `.html`.
- **REQ-SEO-02 (Eliminación de Redirecciones 308 Internas):** **Cuando** cualquier componente de navegación, pie de página o enlace interno haga referencia a `/blog` o `/servicios/[slug]`, el sistema **DEBE** enlazar a la URL limpia sin trailing slash ni `.html`.
- **REQ-SEO-03 (Sincronización del Sitemap):** **Cuando** los motores de búsqueda descarguen `public/sitemap.xml`, todas las URLs **DEBEN** coincidir exactamente con las rutas canónicas del sitio bajo `https://www.cuatropuntas.com`, eliminando el slash final en `https://www.cuatropuntas.com/blog` y toda extensión `.html`.
- **REQ-SEO-04 (`robots.txt` Canónico):** **Cuando** un bot lea `public/robots.txt`, las directivas `Sitemap` y `Agentmap` **DEBEN** apuntar al dominio canónico oficial con subdominio `www` (`https://www.cuatropuntas.com/sitemap.xml` y `https://www.cuatropuntas.com/.well-known/ai-catalog.json`).
- **REQ-SEO-05 (Optimización de Snippets SERP):** **Cuando** se desplieguen los metadatos en Google SERP, las `meta description` de las páginas de servicios **DEBEN** mantenerse en un rango óptimo (~140 a 160 caracteres) y los `<title>` no superar 70 caracteres para evitar truncamiento.
- **REQ-028-01 (Compilador Limpio):** **Cuando** `scripts/publish-blog.js` compile un artículo, el sistema **DEBE** generar URLs limpias sin `.html` en `<link rel="canonical">`, `<meta property="og:url">`, Schema `@id`, tarjetas de `public/blog/index.html` y entradas de `public/sitemap.xml`.
- **REQ-028-02 (Migración del Catálogo Completo de Posts):** **Cuando** un rastreador inspeccione cualquier artículo presente en el catálogo dinámico `public/blog/posts/*.html`, el canonical, OpenGraph (`og:url`) y Schema `@id` **DEBEN** apuntar a `https://www.cuatropuntas.com/blog/posts/[slug]` sin extensión `.html`.
- **REQ-028-03 (Enlaces Internos, Catálogos y Redes Sociales sin `.html`):** **Cuando** se consulten `public/blog/index.html`, `public/sitemap.xml`, `public/llms-full.txt` y `scripts/publish-facebook.js`, ningún enlace a artículos del blog o páginas del sitio **DEBE** terminar en `.html`.
- **REQ-028-04 (Cobertura Completa en Sitemap):** **Cuando** se lea `public/sitemap.xml`, el archivo **DEBE** incluir `https://www.cuatropuntas.com/privacidad`.

### 2.2. Local GEO (Chile y Región Metropolitana)

- **REQ-GEO-01 (Etiquetado Geográfico Universal):** **Cuando** se cargue cualquier artículo del catálogo dinámico `public/blog/posts/*.html` o páginas principales/servicios, el sistema **DEBE** incluir las etiquetas meta `geo.region` (`CL-RM`), `geo.placename` (`Santiago`), `geo.position` (`-33.448890;-70.669265`) e `ICBM`.
- **REQ-GEO-02 (Automatización de GEO en Pipeline del Blog):** **Cuando** se compile un nuevo post mediante `scripts/publish-blog.js`, el compilador **DEBE** inyectar automáticamente los metadatos GEO chilenos en el `<head>`.
- **REQ-GEO-03 (Cobertura Ampliada de Comunas en Schema):** **Cuando** los rastreadores lean `LocalBusiness.areaServed` en `public/index.html`, el sistema **DEBE** incluir formalmente las comunas objetivo de alto ticket: Chicureo, Lo Barnechea, Vitacura, Providencia, Ñuñoa, Pirque, Buin, Paine, Calera de Tango y Padre Hurtado.

### 2.3. Generative Engine Optimization (GEO), Schema.org SSOT y Directivas IA 2026

- **REQ-AI-01 (Sincronización de Precios en Schema Global):** **Cuando** se consulte el Schema `AggregateOffer` en `public/precios.html` y `public/index.html`, `lowPrice` **DEBE** reflejar el valor mínimo oficial de la matriz SSOT: `"11"` UF/m² (remodelaciones) y `highPrice: "27"` UF/m².
- **REQ-028-05 (SSOT en Remodelaciones):** **Cuando** se consulte el Schema `AggregateOffer` en `public/servicios/remodelaciones.html`, el sistema **DEBE** declarar `"lowPrice": "11"` y `"highPrice": "13"` (`priceCurrency: "CLF"`).
- **REQ-AI-02 (Optimización de `llms.txt` y `llms-full.txt`):** **Cuando** agentes de IA consulten `public/llms.txt` y `public/llms-full.txt`, el sistema **DEBE** proporcionar enlaces directos a guías técnicas clave del blog, al portal de Guías DOM (`https://www.cuatropuntas.com/#guias-dom`), al enlace oficial de agendamiento en terreno (`https://cal.com/cuatropuntas.com/visita-tecnica`), al estándar térmico OGUC Art. 4.1.10 y a las garantías del Art. 18 LGUC, cumpliendo además con `Spec 034` (sin `contacto@cuatropuntas.com`) y sin el número purgado `63482439`.
- **REQ-AI-03 (Schema `TechArticle`, `publisher` y `speakable` en Blog):** **Cuando** motores de IA analicen el Schema `TechArticle` de cualquier post del blog (`public/blog/posts/*.html`), el documento **DEBE** incluir `publisher` con logotipo oficial y `speakable` orientado a titulares, primer párrafo explicativo y respuestas de preguntas frecuentes.
- **REQ-028-06 (`BreadcrumbList` en Blog y Artículos):** **Cuando** un motor analice `public/blog/index.html` o cualquiera de los artículos en `public/blog/posts/*.html`, el bloque JSON-LD **DEBE** incluir un nodo `BreadcrumbList` válido.
- **REQ-028-07 (`FAQPage` y `WebPage`):** **Cuando** se analice `public/blog/posts/acero-galvanizado-vs-albanileria-vs-sip.html`, **DEBE** incluir un nodo `FAQPage`. **Cuando** se analicen `public/politicas.html` y `public/privacidad.html`, **DEBEN** incluir un bloque JSON-LD de tipo `WebPage`.
- **REQ-028-08 (Bots de Búsqueda IA 2026 en `robots.txt`):** **Cuando** un agente revise `public/robots.txt`, **DEBEN** figurar explícitamente con `Allow: /` los agentes `OAI-SearchBot`, `ChatGPT-User`, `CCBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended` y `Meta-ExternalAgent`.
- **REQ-028-09 (Directivas de Snippets Ilimitados):** **Cuando** un rastreador cargue cualquier página HTML (`public/**/*.html`) o consulte cabeceras globales en `vercel.json` (`X-Robots-Tag`), el sistema **DEBE** declarar `max-image-preview:large, max-snippet:-1, max-video-preview:-1`.

### 2.4. Protocolo de Indexación Instantánea IndexNow y Guardia Automatizada

- **REQ-028-10 (Protocolo IndexNow y Automatización en CI):** El repositorio **DEBE** contar con:
  1. La clave de verificación estática en `public/4a9c8e1d7f2b5a3c6e0d9b8f7a6c5e4d.txt` conteniendo `4a9c8e1d7f2b5a3c6e0d9b8f7a6c5e4d`.
  2. El script `scripts/indexnow-notify.js` (soportando `--dry-run`, `--url=<url>` y lectura completa de `public/sitemap.xml`, con manejo *fail-safe* sin romper CI ante caídas externas de `api.indexnow.org`).
  3. La invocación integrada de `scripts/indexnow-notify.js` como paso posterior a la publicación semanal en `.github/workflows/weekly-blog.yml`.
- **REQ-028-11 (Guardia Playwright Sin Regresiones):** La suite `tests/seo-geo-optimization.spec.js` y el resto de tests existentes en `tests/` **DEBEN** pasar al 100% sin regresiones.

---

## 3. Criterios de Aceptación Verificables

1. `tests/seo-geo-optimization.spec.js` verifica con 100% de éxito:
   - Cero enlaces internos, canónicos, `sitemap.xml`, `llms-full.txt` o scripts con trailing slashes indebidos ni extensiones `.html`.
   - Inclusión de `https://www.cuatropuntas.com/privacidad` y `https://www.cuatropuntas.com/blog` en `public/sitemap.xml`.
   - Presencia de meta etiquetas GEO (`geo.region`, `geo.placename`, `geo.position`, `ICBM`) y `max-snippet:-1` en el 100% de las páginas raíz, servicios y todos los artículos del catálogo dinámico `public/blog/posts/*.html`.
   - Presencia de `X-Robots-Tag` con `max-snippet:-1` en `vercel.json` y de los bots IA 2026 (`OAI-SearchBot`, `ChatGPT-User`, `CCBot`, etc.) con `Allow: /` en `public/robots.txt`.
   - Sincronización SSOT de `AggregateOffer` (`lowPrice: "11"` en `/` y `/precios`; `11`–`13` en `/servicios/remodelaciones`), `BreadcrumbList` en blog/posts, `FAQPage` en `acero-galvanizado-vs-albanileria-vs-sip.html` y `WebPage` en `politicas.html` / `privacidad.html`.
   - Presencia de la clave IndexNow `public/4a9c8e1d7f2b5a3c6e0d9b8f7a6c5e4d.txt`, ejecución válida de `scripts/indexnow-notify.js --dry-run` y paso registrado en `.github/workflows/weekly-blog.yml`.
2. `scripts/publish-blog.js` compila nuevos artículos con URLs limpias (sin `.html`), metadatos GEO chilenos, `TechArticle` + `speakable` + `BreadcrumbList`.
3. Monitoreo diario continuo en producción garantizado en coordinación con `Spec 030` (`scripts/seo-geo-guardian.js`).

---

## Enmienda 2026-12-08 (Completitud JSON-LD y Limpieza de URLs en Prompts)

- Se incorporó la propiedad `"image"` en el nodo `Article` / `TechArticle` del JSON-LD (alineada con `og:image`, `scripts/publish-blog.js` tras el commit `5741d5a` y verificada en disco) en los 20 artículos históricos del blog que carecían de ella (4 `Article` + 16 `TechArticle`).
- Se retiraron las extensiones `.html` del mapa oficial de URLs en los prompts del asistente (`api/chat.js` y `lib/whatsapp-ai.js`) para evitar redirecciones `308` desde enlaces generados en conversación.

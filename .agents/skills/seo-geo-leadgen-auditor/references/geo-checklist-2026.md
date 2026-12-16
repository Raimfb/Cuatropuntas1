# Checklist SEO + GEO 2026 y Clúster de Contenidos (Cuatropuntas)

## A. Checklist Técnico por Página Nueva o Auditada

- [ ] **Clean URL sin `.html` ni `/` final:** `<link rel="canonical">`, `og:url`, `@id` JSON-LD y enlaces internos usan `https://www.cuatropuntas.com/...`.
- [ ] **Meta Snippets:** `<title>` ≤ 70 caracteres; `<meta name="description">` entre 140 y 160 caracteres.
- [ ] **Robots & Snippets Ilimitados:** `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">` + `X-Robots-Tag` global en `vercel.json`.
- [ ] **Local GEO Chile:** `geo.region=CL-RM`, `geo.placename=Santiago`, `geo.position=-33.448890;-70.669265`, `ICBM=-33.448890, -70.669265`.
- [ ] **Estructura HTML Semántica:** Exactamente 1 `<h1>`, jerarquía `H1 → H2 → H3` sin saltos, al menos 1 `<table>` HTML con precios/especificaciones.
- [ ] **Extractabilidad IA (GEO):** Cada bloque clave y cada respuesta FAQ abre con 2–3 frases directas y autocontenidas con cifras `UF/m² + IVA`.
- [ ] **JSON-LD Completo:** `WebPage` (`speakable`), `BreadcrumbList`, `Service` / `OfferCatalog` (`priceCurrency: "CLF"`) y `FAQPage` alineado 1:1 al texto visible.
- [ ] **Higiene Normativa y Marca:** Cero marcas comerciales registradas (`Acero Galvanizado` siempre), cero números purgados (`AGENTS.md` §2), cero correos en JSON-LD/`llms*.txt` (`Spec 034`), cero anillos territoriales internos (`Spec 031`).
- [ ] **Imágenes y LCP:** Atributos `width`, `height`, `alt` técnico RM, compresión WebP/JPG, pie discreto *"Propuesta arquitectónica referencial"* en renders IA.
- [ ] **Superficies Máquina:** Actualizados `public/sitemap.xml`, `public/llms.txt` (**≤ 4500 chars**), `public/llms-full.txt`, `public/.well-known/agent-skills/*` (con SHA-256 sobre LF), `api/markdown.js`, `api/mcp.js`, `scripts/seo-geo-guardian.js`.
- [ ] **Atribución de Pauta:** Conservación de `utm_*`, `gclid`, `fbclid` hasta la persistencia del lead.

---

## B. Clúster de Contenidos SEO/GEO para Resolver Brechas Actuales de Tráfico

Hoy `cuatropuntas.com` no cuenta con artículos o landings específicas indexadas para búsquedas de alta intención por comuna/necesidad deportiva y residencial en RM. Se recomienda publicar vía `blog-publisher` (y/o landings enlazadas) los siguientes pilares:

### Vertical Deportivo (B2B / Privado RM)
1. *Cuánto cuesta construir una multicancha o cancha de fútbol 7 en Santiago (UF/m² 2026–2027)*
2. *Permisos DOM, Ley de Copropiedad 21.442 y Certificación SEC para multicanchas en condominios y colegios de Chile*
3. *Construcción de camarines con baños y duchas para clubes y gimnasios: habilitación (15–24 UF/m²) vs. obra nueva (22–35 UF/m²)*
4. *Obra civil para gimnasios y centros deportivos en RM: altura libre, radier, aislación acústica y térmica*
5. *Renovación vs. construcción nueva de multicanchas en colegios: plazos de verano y presupuesto referencial*

### Vertical Residencial (Refuerzo de las líneas de mayor cierre 1/15)
1. *Cuánto cuesta construir un segundo piso en Santiago por comuna y materialidad (Acero Galvanizado vs. SIP vs. Albañilería)*
2. *Guía práctica de Subsidio DS1 / DS49 Construcción en Sitio Propio en la Región Metropolitana*
3. *Quinchos de alto estándar en Santiago: qué incluye la tarifa base por m² y qué se evalúa en terreno*

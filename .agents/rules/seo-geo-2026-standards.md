---
summary: Estándares obligatorios de SEO Tradicional, Local GEO (RM Chile), GEO para Motores de IA 2026 y trazabilidad de captación para Constructora Cuatropuntas SpA.
---

# Estándares SEO Tradicional + GEO (IA) 2026 — Cuatropuntas

Esta regla rige toda nueva landing, página de servicio, artículo de blog, esquema JSON-LD y archivo máquina (`llms*.txt`, `sitemap.xml`, `robots.txt`, `.well-known/*`) en `cuatropuntas-secure`, ampliando `Spec 026`, `Spec 030` y `Spec 034` al crecimiento orgánico y pagado de todas las líneas de servicio (residencial y deportiva).

---

## 1. SEO Técnico Canónico (Motores Tradicionales)

- **Host y Clean URLs (`Spec 026`):** Todo enlace interno, `<link rel="canonical">`, `og:url`, `@id` JSON-LD, entrada de `public/sitemap.xml` y referencia en `llms*.txt` debe usar `https://www.cuatropuntas.com` **sin extensión `.html`** y **sin trailing slash** (excepto la raíz `/`).
- **Meta etiquetas obligatorias en `<head>`:**
  - `<title>`: máx. **70 caracteres**, con servicio + ubicación (`RM` / `Santiago`) + propuesta de valor o precio base.
  - `<meta name="description">`: **140 a 160 caracteres**, orientación clara a acción/cotización sin truncamiento.
  - `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">` (sincronizado con `X-Robots-Tag` en `vercel.json`).
- **Jerarquía HTML semántica:** Exactamente **1 `<h1>`** por página, seguido de `<h2>` y `<h3>` sin saltos de nivel. Prohibido usar encabezados decorativos vacíos.
- **Rendimiento y Medios (Core Web Vitals):** Toda imagen con `width`, `height`, `alt` técnico descriptivo en español de Chile y formato optimizado (`.webp` / `.jpg` comprimido; `loading="lazy"` fuera del fold superior, `fetchpriority="high"` solo en recurso LCP).

---

## 2. Local GEO (Chile / Región Metropolitana)

- **Etiquetas geográficas en `<head>`:**
  - `geo.region`: `CL-RM`
  - `geo.placename`: `Santiago`
  - `geo.position`: `-33.448890;-70.669265`
  - `ICBM`: `-33.448890, -70.669265`
- **Cobertura `areaServed` en Schema:** Declarar explícitamente la Región Metropolitana y comunas de alta demanda constructiva/deportiva (Santiago Centro, Providencia, Las Condes, Vitacura, Lo Barnechea, Ñuñoa, La Reina, Peñalolén, La Florida, Maipú, Colina/Chicureo, Lampa, Buin, Paine, Pirque, Calera de Tango, Padre Hurtado, Puente Alto), respetando siempre la Reserva Territorial Privada (`Spec 031`).
- **No canibalizar intención:** Cada página ataca un clúster claro (`casas-nuevas`, `segundos-pisos`, `quinchos`, `remodelaciones`, `subsidio-minvu-sitio-propio`, `espacios-deportivos`). Si se crean guías por necesidad o comuna en el blog/landings, diferenciar intención informacional/comparativa vs. transaccional.

---

## 3. GEO 2026: Extractabilidad para Buscadores de IA

Para maximizar citaciones en **ChatGPT Search, Perplexity, Gemini, Claude y Google AI Overviews**:

1. **Pirámide Invertida Citable:** Todo bloque clave (resumen de servicio, especificaciones técnicas, alcance de permisos y cada respuesta de FAQ) debe comenzar con **2 a 3 oraciones directas, factuales y autocontenidas** (qué es, qué incluye, rango en UF/m² + IVA y cobertura en RM) antes de desarrollar detalles.
2. **Tablas HTML reales (`<table>`) y listas estructuradas:** Publicar matrices de precios UF/m², superficies tipo, plazos y requisitos normativos en tablas `<thead>/<tbody>` limpias y listas semánticas; evitar enterrar cifras en párrafos largos.
3. **Datos duros y terminología técnica verificable:** Priorizar cifras concretas (`UF/m² + IVA`, espesor radier `H-30`, pendiente `0,8%–1%`, altura libre `6 m`, garantías `LGUC Art. 18`) sobre adjetivos vacíos.
4. **JSON-LD `@graph` completo por página:**
   - `BreadcrumbList` con URLs limpias.
   - `Service` (o `OfferCatalog`) enlazado a `"provider": { "@id": "https://www.cuatropuntas.com/#business" }` y `AggregateOffer` (`priceCurrency: "CLF"`, `unitText: "UF/m²"` o `"UF"`).
   - `FAQPage` alineado 1:1 con las preguntas visibles en la página.
   - `WebPage` con `speakable` apuntando a titulares y resúmenes directos.
   - **Prohibición `Spec 034`:** Jamás incluir direcciones de correo electrónico en JSON-LD, `llms*.txt` ni `.well-known/*`.

---

## 4. Superficies Máquina, Guardián e IndexNow

Cualquier cambio que agregue o modifique servicios, rutas o tarifas debe actualizar **en el mismo commit**:
1. `public/sitemap.xml` (URL limpia, sin `.html` ni `/`).
2. `public/llms.txt` (**≤ 4500 caracteres** estricto) y `public/llms-full.txt` (catálogo completo).
3. `public/robots.txt`: mantener `Allow: /` para `Googlebot`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `Meta-ExternalAgent`, `CCBot`.
4. `public/.well-known/agent-skills/*/SKILL.md` + `index.json` (recalcular digest `sha256` sobre bytes **LF**).
5. `scripts/seo-geo-guardian.js` (reglas SSOT de `lowPrice`/`highPrice` en `CLF` y queries de probing Capa 3).
6. Verificación con `node scripts/seo-geo-guardian.js --dry-run` y `node scripts/indexnow-notify.js --dry-run` tras implementar.

---

## 5. Preparación de Medición y Atribución para Campañas (Google Ads / Meta Ads)

- Todo formulario o cotizador debe capturar de forma silenciosa parámetros de atribución presentes en URL/sesión (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `gclid`, `fbclid`) y persistirlos junto al lead sin romper los contratos de `api/quote.js` ni la privacidad (`Spec 009`, Ley 19.628 / 21.719).
- Los eventos de conversión clave (`quote_started`, `quote_submitted`, `whatsapp_click`, `calcom_click`) deben distinguir vertical (`residencial` vs. `deportivo`) para optimizar pauta por costo por lead calificado.

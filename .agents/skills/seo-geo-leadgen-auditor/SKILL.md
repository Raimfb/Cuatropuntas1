---
name: seo-geo-leadgen-auditor
description: >-
  Audita y diseña el cumplimiento de SEO Tradicional, Local GEO (Chile/RM), GEO para Motores de IA 2026 (llms.txt, JSON-LD, tablas extractables, robots.txt, IndexNow) y trazabilidad de conversión para páginas residenciales y deportivas de Cuatropuntas. Usar al redactar specs SEO/GEO, revisar landings o auditar brechas orgánicas antes de desplegar.
---

# Auditoría SEO + GEO 2026 y Captación Orgánica

Esta skill guía la validación técnica y editorial de cualquier página comercial de **Constructora Cuatropuntas SpA** (`https://www.cuatropuntas.com`) para posicionar simultáneamente en buscadores tradicionales (Google, Bing) y motores generativos (ChatGPT Search, Perplexity, Gemini, Claude, Google AI Overviews).

---

## 1. Documentos de Referencia

- Plantillas JSON-LD completas para el vertical deportivo: [schema-templates-deportivos.md](./references/schema-templates-deportivos.md)
- Checklist técnico SEO + GEO 2026 y clústeres de contenido: [geo-checklist-2026.md](./references/geo-checklist-2026.md)

---

## 2. Procedimiento de Auditoría en 5 Pasos

### Paso 1: Higiene Canónica y URLs Limpias (`Spec 026`)
1. Confirmar `<link rel="canonical">`, `og:url`, `@id` JSON-LD, enlaces internos y entradas de `public/sitemap.xml` usando `https://www.cuatropuntas.com/...` **sin `.html`** y **sin trailing slash** (excepto `/`).
2. Validar `<title>` ≤ 70 caracteres y `<meta name="description">` entre 140 y 160 caracteres.
3. Verificar directiva `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">`.

### Paso 2: Local GEO RM y Extractabilidad para IA (GEO 2026)
1. Verificar meta tags geográficas `geo.region` (`CL-RM`), `geo.placename` (`Santiago`), `geo.position` (`-33.448890;-70.669265`) e `ICBM`.
2. Revisar que la página siga el patrón de **Pirámide Invertida Citable**:
   - Cada bloque clave (hero, cada servicio, alcance DOM/SEC, FAQs) inicia con 2–3 frases directas con cifras reales (`UF/m² + IVA`, superficies, normativa chilena).
   - Incluye al menos una tabla `<table>` semántica con tarifas, rangos y alcance.
3. Verificar que no existan marcas registradas prohibidas, números purgados (`AGENTS.md` §2) ni nombres internos de anillos territoriales (`Spec 031`).

### Paso 3: Validación de Schema JSON-LD (`@graph`)
1. Contrastar el bloque `<script type="application/ld+json">` contra las plantillas de [schema-templates-deportivos.md](./references/schema-templates-deportivos.md).
2. Confirmar que:
   - El nodo `Service` referencia a `"provider": { "@id": "https://www.cuatropuntas.com/#business" }`.
   - Toda oferta usa `priceCurrency: "CLF"` y rangos coherentes con la matriz SSOT.
   - `FAQPage` coincide 1:1 con el contenido visible de preguntas frecuentes.
   - `WebPage` incluye `speakable` válido.
   - No existe ningún correo electrónico dentro del JSON-LD (`Spec 034`).

### Paso 4: Sincronización de Superficies Máquina y Digest SHA-256
1. Verificar que `public/llms.txt` mantiene **≤ 4500 caracteres** tras agregar enlaces o tarifas nuevas.
2. Confirmar actualización en `public/llms-full.txt`, `public/robots.txt` (`OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `Meta-ExternalAgent`, `CCBot`) y `public/sitemap.xml`.
3. Si se edita algún `public/.well-known/agent-skills/*/SKILL.md`, recalcular el hash `sha256` sobre bytes con salto de línea **LF** y actualizar `public/.well-known/agent-skills/index.json`.

### Paso 5: Ejecución de Guardianes y Checklist Final
1. Aplicar ítem por ítem [geo-checklist-2026.md](./references/geo-checklist-2026.md).
2. En fase de implementación, ejecutar obligatoriamente:
   - `npx playwright test tests/seo-geo-optimization.spec.js`
   - `node scripts/seo-geo-guardian.js --dry-run`
   - `node scripts/indexnow-notify.js --dry-run`

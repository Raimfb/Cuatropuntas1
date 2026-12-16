---
name: blog-publisher
description: >-
  Redacta, compila, sincroniza y publica artículos técnicos optimizados para el blog de Constructora Cuatropuntas SpA.
  Se activa automáticamente cuando el usuario solicite redactar, crear, actualizar o publicar un post para el blog.
---

# Blog Publisher Skill: Constructora Cuatropuntas SpA

Esta skill proporciona el protocolo editorial estricto, la matriz de costos y el procedimiento técnico autónomo para generar, compilar y verificar artículos en el blog oficial de Constructora Cuatropuntas SpA sin depender de herramientas externas.

---

## 1. Protocolo Editorial y Comercial de Cuatropuntas

### Estándar de Lenguaje y Vocabulario Técnico Chileno
- **Términos obligatorios:** Utilizar terminología técnica y normativa oficial de Chile:
  * Normativa: OGUC (Ordenanza General de Urbanismo y Construcciones), DOM (Dirección de Obras Municipales), SII, permisos de edificación, recepción final/definitiva.
  * Constructivo: Radier de hormigón H-20 / H-25, perfiles de acero galvanizado estructural, paneles SIP, albañilería armada o confinada, aislación térmica Zona 3 RM, termopaneles, shower door, membranas hidrófugas e impermeabilizantes. Prohibido mencionar marcas comerciales registradas de perfiles metálicos; usar siempre Acero Galvanizado.
  * Métrica: Valores expresados en **UF** y **UF/m²** netos (+IVA), con equivalencias pedagógicas en pesos chilenos ($ CLP) cuando clarifique el presupuesto al cliente.
- **Tono:** Pedagógico, transparente, riguroso y consultivo. Prohibido el humo publicitario y los clichés genéricos de IA ("En este fascinante viaje", "En resumen", etc.).
  * **Ecosistema Oficial de Canales y Verticales (SSOT):**
    * Vertical **Residencial**: Botón Flotante y Captura `+56 9 2738 4075` (`https://wa.me/56927384075`), Cotizador Residencial (`https://www.cuatropuntas.com/#cotizador` / `/#contacto`) y Agenda Técnica `https://cal.com/cuatropuntas.com/visita-tecnica`.
    * Vertical **Deportivo (`Spec 042` y `AGENTS.md` §3.11)**: Multicanchas, Fútbol 7 / Futsal, Tenis, Camarines con Baños/Duchas y Recinto de Gimnasio (**solo obra civil**, excluyendo máquinas y equipamiento móvil). Modalidad **Obra Nueva** vs **Renovación / Habilitación** (excluyendo reparación estructural de losas fracturadas, hundimientos de sub-base y drenaje oculto en Renovación; **prohibido** usar `"remodelar"` o `"remodelación"`). Enrutamiento obligatorio hacia `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` (banner/markdown) y `/servicios/espacios-deportivos#contacto` (navbar/disclaimer).
    * **Guardrails deterministas (`Spec 003 UN-05`):** El compilador sanea marcas comerciales retiradas hacia `Acero Galvanizado` / `Panel SIP` y el número purgado `63482439`, elimina cualquier correo en JSON-LD (`Spec 034`), y rechaza (`400`) fugas territoriales (`Spec 031`) o términos `remodela*` en artículos deportivos.
    * **PROHIBIDO:** El número `+56 9 6348 2439` está purgado y no debe aparecer bajo ninguna circunstancia.

### Estructura Canónica Obligatoria del Post
1. **Frontmatter YAML:**
   - `title`: Título atractivo y optimizado para SEO/GEO.
   - `slug`: URL amigable en kebab-case sin tildes ni caracteres especiales (`/^[a-z0-9]+(?:-[a-z0-9]+)*$/`).
   - `excerpt`: Resumen de 1 a 2 oraciones para Google y tarjeta de previsualización.
   - `vertical`: `"residencial"` (defecto) o `"deportivo"`.
   - `category`: Una de las categorías oficiales (`Casas Nuevas`, `Segundos Pisos & Ampliaciones`, `Remodelaciones`, `Quinchos`, `Precios & Cotización`, `Guías Prácticas`, `Materiales & Sistemas`, `Recintos Deportivos`).
   - `date`: Fecha en formato `YYYY-MM-DD`.
   - `author`: `Equipo Técnico Cuatropuntas` o `Ingeniería Cuatropuntas`.
   - `image`: **Obligatoria y única**. Ruta a la portada fotorrealista 16:9 optimizada en WebP (`< 100 KB`, `1200x675 px`, ej: `/blog/images/[slug].webp`). Prohibido repetir portadas de otros artículos.
   - `readTime`: Tiempo estimado (ej: `7 min de lectura`).
   - `tags`: Array de 3 a 5 palabras clave estratégicas.
   - `faq`: Array de al menos 2 a 3 objetos `{ question: "...", answer: "..." }`.
2. **Cuerpo del Artículo:**
   - Introducción con contexto chileno.
   - Títulos de sección (`##`) con análisis profundo.
   - Subtítulos (`###`) con listas y viñetas explicativas.
   - **Tabla comparativa GFM:** Al menos una tabla con columnas claras de sistemas, costos en UF y plazos.
   - **Bloques destacados (`> ...`):** Consejos normativos de la DOM o buenas prácticas de obra.
   - **Preguntas Frecuentes:** El compilador inyecta automáticamente el bloque visual con Schema.org `FAQPage`.

---

## 2. Cadena de Ejecución Obligatoria (Workflow Autónomo)

Para redactar y publicar un artículo, el agente debe seguir estrictamente este flujo de 5 pasos sin saltarse ninguno:

```text
1. Redactar Borrador en content/drafts/[slug].md
   ↓
2. Generar Portada Fotorrealista Única 16:9 (WebP 1200x675, < 100 KB) en public/blog/images/[slug].webp
   ↓
3. Compilar y Sincronizar: node scripts/publish-blog.js content/drafts/[slug].md
   ↓
4. Verificar con Suite Playwright: npx playwright test tests/blog-automation.spec.js
   ↓
5. Notificar IndexNow (en publicación productiva): node scripts/indexnow-notify.js --url=https://www.cuatropuntas.com/blog/posts/[slug] y reportar URL limpia
```

### Paso 1: Redactar el Borrador Markdown
Escribir el contenido con frontmatter completo en la carpeta de borradores:
`content/drafts/[slug].md`

### Paso 2: Generar Portada Fotorrealista Exclusiva
Invocar la herramienta de generación de imagen (`generate_image`) con ratio `16:9` y un prompt arquitectónico detallado adaptado a Santiago de Chile y al vertical/temática del artículo (en `Recinto de Gimnasio`, exigir obra civil vacía sin máquinas deportivas). Comprimir a WebP (`1200x675`, `< 100 KB`) en `public/blog/images/[slug].webp` (p. ej. vía `scripts/generate-blog-cover.js` `processImageToWebp`) e incluir su ruta en el frontmatter (`image: "/blog/images/[slug].webp"`).

### Paso 3: Ejecutar el Compilador Nativo
Ejecutar por terminal:
```powershell
node scripts/publish-blog.js content/drafts/[slug].md
```
Esto generará atómicamente:
- El archivo HTML en `public/blog/posts/[slug].html`.
- La entrada estructurada (con `vertical` y orden cronológico descendente) en `public/blog/posts.json`.
- La tarjeta estática SSR en `public/blog/index.html`.
- La URL limpia canónica en `public/sitemap.xml`.

### Paso 4: Ejecutar la Verificación Automatizada
Ejecutar la suite de pruebas para confirmar integridad:
```powershell
npx playwright test tests/blog-automation.spec.js
```

### Paso 5: Notificación IndexNow y Certificación
Si las pruebas pasan al 100% en verde:
1. Tras el despliegue en producción, notificar indexación instantánea:
   ```powershell
   node scripts/indexnow-notify.js --url=https://www.cuatropuntas.com/blog/posts/[slug]
   ```
2. Confirmar el éxito al usuario reportando la ruta local (`public/blog/posts/[slug].html`), el `slug` y el enlace canónico limpio sin `.html` (`https://www.cuatropuntas.com/blog/posts/[slug]`).

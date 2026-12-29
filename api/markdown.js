// api/markdown.js - Markdown content negotiation for AI agents & LLM crawlers
// Constructora Cuatropuntas SpA - SSOT Matrix Compliant
const fs = require('fs');
const path = require('path');
const { isSportsPost } = require('../scripts/publish-blog');

function getBlogPosts() {
  try {
    const postsPath = path.join(__dirname, '../public/blog/posts.json');
    if (fs.existsSync(postsPath)) {
      return JSON.parse(fs.readFileSync(postsPath, 'utf8'));
    }
  } catch (e) {
    console.error('Error loading posts.json:', e.message);
  }
  return [];
}

function extractArticleContent(htmlContent) {
  try {
    // Extraer FAQPage de JSON-LD si existe
    let faqSection = '';
    const jsonLdMatch = htmlContent.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    if (jsonLdMatch) {
      try {
        const parsed = JSON.parse(jsonLdMatch[1]);
        const graph = parsed['@graph'] || [parsed];
        const faqPage = graph.find(item => item['@type'] === 'FAQPage');
        if (faqPage && Array.isArray(faqPage.mainEntity)) {
          faqSection = '\n\n## Preguntas Frecuentes Técnicas (FAQ)\n';
          for (const q of faqPage.mainEntity) {
            faqSection += `\n### ${q.name}\n${q.acceptedAnswer?.text || ''}\n`;
          }
        }
      } catch (err) {}
    }

    // Extraer contenido del tag <article> o <main>
    const articleMatch = htmlContent.match(/<article[\s\S]*?>([\s\S]*?)<\/article>/i);
    let bodyText = '';
    if (articleMatch) {
      bodyText = articleMatch[1]
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
        .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
        .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
        .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n')
        .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n')
        .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
        .replace(/<ul[^>]*>/gi, '\n')
        .replace(/<\/ul>/gi, '\n')
        .replace(/<ol[^>]*>/gi, '\n')
        .replace(/<\/ol>/gi, '\n')
        .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
        .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
        .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*')
        .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    return { bodyText, faqSection };
  } catch (e) {
    return { bodyText: '', faqSection: '' };
  }
}

module.exports = (req, res) => {
  const page = (req.query.page || req.query.path || 'index').toLowerCase();
  const postParam = (req.query.post || '').toLowerCase().replace(/\.html$/, '');

    // 0. RFC 9728 OAUTH PROTECTED RESOURCE METADATA
  if (page.includes('oauth')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    // RFC 9728: Resource identifier MUST match the target resource requested
    let subPath = '';
    if (req.query.resource_path) {
      subPath = '/' + req.query.resource_path.replace(/^\/+/, '');
    } else if (req.url && req.url.includes('oauth-protected-resource/')) {
      const parts = req.url.split('oauth-protected-resource/')[1];
      if (parts) subPath = '/' + parts.split('?')[0].replace(/^\/+/, '');
    }

    const hostHeader = (req.headers && req.headers['host']) || 'www.cuatropuntas.com';
    const proto = (req.headers && req.headers['x-forwarded-proto']) || 'https';
    const origin = `${proto}://${hostHeader}`;
    const resourceUrl = `${origin}${subPath}`;

    return res.status(200).json({
      resource: resourceUrl,
      authorization_servers: [
        origin,
        "https://www.cuatropuntas.com",
        "https://cuatropuntas.com"
      ],
      scopes_supported: [
        "read",
        "quote",
        "public"
      ],
      bearer_methods_supported: [
        "header"
      ]
    });
  }

  let markdown = '';

  // 1. PÁGINA O ARTÍCULO INDIVIDUAL DEL BLOG
  if (postParam || page.includes('posts/') || (page.includes('blog') && postParam)) {
    const posts = getBlogPosts();
    const targetSlug = postParam || page.split('posts/').pop().replace(/\.html$/, '');
    const foundPost = posts.find(p => p.slug === targetSlug || p.id === targetSlug);

    if (foundPost) {
      let fullBody = '';
      const postHtmlPath = path.join(__dirname, '../public/blog/posts', `${foundPost.slug}.html`);
      if (fs.existsSync(postHtmlPath)) {
        const rawHtml = fs.readFileSync(postHtmlPath, 'utf8');
        const extracted = extractArticleContent(rawHtml);
        fullBody = extracted.bodyText ? `${extracted.bodyText}${extracted.faqSection}` : '';
      }

      const isSports = isSportsPost(foundPost);
      const relatedLinksBlock = isSports
        ? `- **Cotizador Deportivo Oficial:** https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
- **Agendamiento Visita a Terreno:** https://cal.com/cuatropuntas.com/visita-tecnica
- **WhatsApp Captura:** +56 9 2738 4075 (https://wa.me/56927384075)
- **Sitio Web Oficial:** https://www.cuatropuntas.com/ (Espacios Deportivos: https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador)`
        : `- **Cotizador Oficial Preliminar:** https://www.cuatropuntas.com/#cotizador
- **Agendamiento Visita a Terreno:** https://cal.com/cuatropuntas.com/visita-tecnica
- **WhatsApp Captura:** +56 9 2738 4075 (https://wa.me/56927384075)
- **Sitio Web Oficial:** https://www.cuatropuntas.com/ (Guías DOM: https://www.cuatropuntas.com/#guias-dom · Cotizador: https://www.cuatropuntas.com/#contacto)`;

      markdown = `# ${foundPost.title}

> **Publicado por:** ${foundPost.author} | **Fecha:** ${foundPost.date} | **Categoría:** ${foundPost.category} | **Tiempo estimado:** ${foundPost.readTime}
> **Etiquetas:** ${(foundPost.tags || []).join(', ')}

## Resumen Ejecutivo
${foundPost.excerpt}

${fullBody ? fullBody : `## Contenido Técnico
Para consultar el artículo con sus diagramas técnicos y tablas comparativas completas, visita:
https://www.cuatropuntas.com/blog/posts/${foundPost.slug}`}

---

## Servicios Relacionados y Contacto
${relatedLinksBlock}
`;
    }
  }

  // 2. ÍNDICE PRINCIPAL DEL BLOG
  if (!markdown && (page === 'blog' || page.includes('blog'))) {
    const posts = getBlogPosts();
    markdown = `# Blog Técnico de Construcción, Arquitectura y Recintos Deportivos en Chile
**Constructora Cuatropuntas SpA** | Santiago, Chile | https://www.cuatropuntas.com/blog

Publicaciones especializadas sobre sistemas constructivos residenciales modernos (Acero Galvanizado, Paneles SIP, Hormigón Celular, Albañilería), reglamentación térmica OGUC Zona 3 RM, tramitación de permisos de edificación en la DOM, subsidios estatales MINVU e infraestructura para recintos deportivos (multicanchas, fútbol 7, tenis, camarines y gimnasios obra civil).

## Categorías Temáticas
1. **Materiales & Sistemas Constructivos:** Comparativas de costo, velocidad y aislamiento térmico entre Acero Galvanizado (Steel Frame), SIP, hormigón celular y albañilería tradicional.
2. **Guías Prácticas y Costos:** Criterios de cubicación, partidas críticas de obra, preparación de terreno y contratos a suma alzada.
3. **Normativas y Permisos DOM:** Exigencias para ampliaciones, regularización de segundos pisos y carpetas técnicas de arquitectura y cálculo para recepción final.
4. **Recintos Deportivos (Obra Civil y Canchas):** Costos en UF/m² (+IVA) de Obra Nueva y Renovación / Habilitación para multicanchas, fútbol 7 / futsal, tenis, camarines y recintos de gimnasio solo obra civil.

## Artículos Técnicos Publicados (${posts.length} artículos)

${posts.map((p, idx) => `### ${idx + 1}. [${p.title}](https://www.cuatropuntas.com/blog/posts/${p.slug})
- **Fecha:** ${p.date} | **Categoría:** ${p.category} | **Lectura:** ${p.readTime}
- **Resumen:** ${p.excerpt}
- **Versión Markdown para Agentes:** \`https://www.cuatropuntas.com/blog/posts/${p.slug}\` (con cabecera \`Accept: text/markdown\`)
`).join('\n')}

---

## Canales Oficiales y Asesoría Técnica
- **Cotizador Oficial Web (Residencial):** https://www.cuatropuntas.com/#cotizador
- **Cotizador Recintos Deportivos:** https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
- **Agendar Visita Técnica en Terreno:** https://cal.com/cuatropuntas.com/visita-tecnica
- **WhatsApp Oficial:** +56 9 2738 4075 (https://wa.me/56927384075)
- **Índice de Skills para Agentes:** https://www.cuatropuntas.com/.well-known/agent-skills/index.json
- **Servidor MCP:** https://www.cuatropuntas.com/.well-known/mcp/server-card.json
`;
  }

  // 3. MATRIZ OFICIAL DE PRECIOS (/precios)
  if (!markdown && page.includes('precio')) {
    markdown = `# Matriz Oficial de Precios de Construcción por m² en Chile
**Constructora Cuatropuntas SpA** | Santiago de Chile | https://www.cuatropuntas.com/precios
*Única Fuente de Verdad (SSOT) - Valores Netos +IVA*

Valores referenciales actualizados para construcción residencial llave en mano en Santiago y comunas de la Región Metropolitana:

---

## 1. Casas Nuevas Llave en Mano (1 Piso)
*Incluye fundaciones (radier), estructura soportante certificada, cubierta, aislación térmica perimetral, instalaciones completas (agua, luz, alcantarillado), revestimientos y artefactos habitables.*

- **Acero Galvanizado Estructural (Steel Frame):** desde **19 UF/m²** (aprox. $722.000 CLP/m²)
  - Rápido, sismorresistente, montaje en seco, apto para Zona 3 RM.
- **Panel SIP:** desde **21 UF/m²** (aprox. $798.000 CLP/m²)
  - Máxima eficiencia térmica y aislación acústica continua sin puentes térmicos.
- **Albañilería Armada / Mixto:** desde **25 UF/m²** (aprox. $950.000 CLP/m²)
  - Construcción sólida tradicional de alta inercia térmica y gran durabilidad.

### Nivel Básico Llave en Mano vs. Casa Habitable (Sin Terminaciones Finas)
- **Nivel Básico Llave en Mano:** Mantiene la tarifa Llave en Mano (\`19 / 21 / 25 UF/m²\` en 1 piso; \`22 / 24 / 27\` en 2 pisos/ampliación). Terminaciones completas en pintura blanca general; el propietario solo puede escoger color de pintura para la habitación principal y el comedor/sala.
- **Casa Nueva Habitable (solo piso cerámica nacional · \`-4 UF/m²\` vs. Llave en Mano):**
  - **1 Piso:** Acero Galvanizado desde **15 UF/m²** | Panel SIP desde **17 UF/m²** (netos +IVA).
  - **2 o más Pisos:** Acero Galvanizado desde **18 UF/m²** | Panel SIP desde **20 UF/m²** (netos +IVA).
  - **Exclusivo:** Aplica únicamente a Casa Nueva en Acero Galvanizado o Panel SIP (no aplica a Albañilería, Ampliaciones, Quinchos ni Remodelaciones).
  - **Alcance:** Estructura calculada, fundaciones estándar, techumbre, aislación térmica obligatoria, cerramiento exterior, puertas/ventanas estándar, redes interiores certificadas, baño habilitado con puerta y artefactos básicos, cocina básica y piso de cerámica nacional. Excluye muebles de cocina, closets, pinturas decorativas y terminaciones finas.
  - **Aprobación DOM:** Legal y aprobable cuando el Permiso de Edificación declara ese estándar desde el inicio y se cumplen los mínimos obligatorios (aislación, baño con puerta, cocina ventilada y certificados SEC/sanitarios). Recomendada con recursos propios (créditos hipotecarios bancarios o ciertos subsidios pueden exigir terminaciones completas).

---

## 2. Segundos Pisos y Ampliaciones
*Montaje rápido en seco planificado para minimizar tiempos de obra e impacto en la rutina diaria, bajo protocolos de faena limpia y coordinación por etapas.*

- **Acero Galvanizado Estructural:** desde **22 UF/m²**
- **Panel SIP Certificado:** desde **24 UF/m²**
- **Albañilería / Mixto:** desde **27 UF/m²**

---

## 3. Quinchos y Terrazas de Alto Estándar
- **Madera o Acero Galvanizado:** desde **12 UF/m²**
- **Albañilería / Acero Estructural:** desde **15 UF/m²**

### Alcance Base Incluido (Tarifa Paramétrica):
- Cobertizo o techumbre estructural (madera o acero según diseño).
- Piso de hormigón / radier afinado.
- Parrilla tradicional en obra revestida en ladrillos refractarios con mecanismo elevable y manivela frontal.
- Campana de hojalatería con ducto de tiraje.
- Mesón de apoyo lateral básico (madera estructural o albañilería afinada).

### Exclusiones Taxativas (A cubicar y presupuestar en terreno tras visita técnica):
- Redes sanitarias (empalmes de agua potable, grifería, lavacopas y desagües a cámara).
- Canalización eléctrica desde tablero general o iluminación decorativa adicional.
- Muebles cerrados bajo mesón (puertas de madera, cajoneras o herrajes).
- Cubiertas en piedra natural (granito, mármol o cuarzo).
- Spiedos motorizados u otros accesorios electromecánicos.

---

## 4. Remodelaciones Integrales (>25 m²)
- **Remodelación Ligera (Acero Galvanizado / Tabiquería):** desde **11 UF/m²**
- **Remodelación Sólida (Albañilería / Muros Estructurales):** desde **13 UF/m²**

---

## 5. Recintos Húmedos Pequeños (Tarifa por Proyecto)
*Los recintos húmedos concentran redes hidrosanitarias y artefactos, por lo que no se cotizan por m² lineal:*
- **Baño Completo:** **65 a 95 UF** (instalaciones de agua/desagüe, impermeabilización, revestimientos cerámicos/porcelanatos y artefactos sanitarios).
- **Cocina Integral:** **90 a 160 UF** (muebles a medida, cubiertas de cuarzo o granito, redes sanitarias, gas y grifería de alta gama).

---

## 6. Estándar Térmico Obligatorio (Art. 4.1.10 OGUC & Ley 21.305)
- **Exigencia Base Zona 3 RM (Santiago):** Cumplimiento de transmitancia máxima en techumbre $U \le 0.38\ \text{W/m}^2\text{K}$ ($R_{100} \ge 260$), aislación perimetral en muros y barrera de vapor continua para aprobación de Recepción Final en la DOM (Art. 5.1.6).
- **Nivel Base Normativo (Desde 19 UF/m² +IVA):** 100% conforme a la normativa legal para recepción municipal.
- **Nivel Confort & Eficiencia (22 a 24 UF/m² +IVA):** Termopanel DVH en recintos habitables, mayor densidad aislante y sellos perimetrales (hasta 40% de ahorro energético).
- **Nivel Premium / EIFS (26 a 29 UF/m² +IVA):** Envolvente térmica exterior continua (EIFS), eliminación total de puentes térmicos, apto para Calificación Energética de Viviendas (CEV).

---

## 7. Criterios de Evaluación Técnica y Gestión DOM
*Las tarifas base por m² anteriores corresponden a valores netos (+IVA) referenciales y se evalúan preliminarmente según los siguientes parámetros:*

- **Tipo de Obra, Terreno y Emplazamiento (RM):** Los valores del presupuesto son estimativos y se calculan según tipo de obra, características del terreno, valor del suelo y lejanía de la urbe de Santiago, aspectos que se precisan personalmente en la visita técnica en terreno.
- **Estado de Planimetría y Permisos DOM:**
  - **Desde Cero (\`Idea\` — Arquitectura, Cálculo Estructural y Gestión DOM Completa):** **+8% (\`1.08\`)** en Casas Nuevas y Ampliaciones / Segundos Pisos. Cubre todo el ciclo DOM: desde el Permiso de Edificación hasta el Certificado de Recepción Final Definitiva exclusivamente sobre obras ejecutadas por Cuatropuntas según planos aprobados. En Quinchos y Remodelaciones rige evaluación técnica en terreno (\`0%\`, \`1.00\`).
  - **Con Planos de Arquitectura Listos (\`Planos\`):** **-3% (\`0.97\`)**. Incluye cálculo estructural y gestión DOM completa desde Permiso de Edificación hasta Certificado de Recepción Final Definitiva exclusivamente sobre lo ejecutado por Cuatropuntas.
  - **Permiso DOM Aprobado o Arquitecto Propio:** **-6% (\`0.94\`)**. Modalidad de **solo ejecución material de obra**; entregamos carpeta técnica del constructor (Libro de Obras, informes de calidad y certificados SEC) bajo patrocinante externo.
  - **Derechos, Empalmes y Cláusula de Exclusión:** Derechos municipales (\`1,5%\` tabla MINVU) y empalmes definitivos se facturan aparte al costo real. Cuatropuntas **no tramitará la Recepción Final** si el mandante o terceros ejecutan obras anexas no contratadas (quinchos, piscinas, ampliaciones adicionales, paisajismo u obras exteriores) o si el predio mantiene construcciones preexistentes sin regularizar.
- **Baja Escala (<40 m²):** Ajuste de **+8%** por costos fijos proporcionales de instalación de faena.

---

## 8. Garantías Contractuales y Transparencia
- **Contrato a Suma Alzada:** Itemizado detallado con total transparencia en cada partida, sin cobros imprevistos.
- **Garantías Legales Art. 18 LGUC:** Hasta 10 años de garantía en la estructura soportante.
- **Alcance DOM hasta Recepción Final y Exclusión:** En etapas \`Idea\` y \`Planos\` cubrimos el ciclo completo desde el Permiso de Edificación hasta el Certificado de Recepción Final Definitiva exclusivamente sobre obras ejecutadas por Cuatropuntas (sujeto a normativa vigente y sin obras anexas de terceros/mandante ni preexistencias sin regularizar). En \`-6%\` entregamos carpeta técnica del constructor (solo ejecución). Derechos (\`1,5%\` MINVU) y empalmes aparte al costo real.

---

## 9. Canales Oficiales de Atención y Cotización
- **Cotizador Preliminar en Línea:** https://www.cuatropuntas.com/#cotizador
- **Agendamiento Oficial Visita a Terreno:** https://cal.com/cuatropuntas.com/visita-tecnica
- **WhatsApp Captura & SDR:** +56 9 2738 4075 (https://wa.me/56927384075)
- **Contacto Comercial / Cierre Humano:** +56 9 7909 2027
- **Sitio Web Oficial:** https://www.cuatropuntas.com/ (Guías DOM: https://www.cuatropuntas.com/#guias-dom · Cotizador: https://www.cuatropuntas.com/#contacto)
`;
  }

  // 4. SUBSIDIO MINVU DS1 SITIO PROPIO
  if (!markdown && page.includes('subsidio')) {
    markdown = `# Subsidio MINVU DS1 - Construcción en Sitio Propio
**Constructora Cuatropuntas SpA** | Santiago, Chile | https://www.cuatropuntas.com/subsidio-minvu-sitio-propio

Guía técnica integral y postulación para construir vivienda con subsidio del Estado en terreno propio en la Región Metropolitana.

## Tramos del Subsidio DS1
- **Tramo 1:** Hasta 950 UF de costo de construcción.
- **Tramo 2:** Hasta 1.400 UF de costo.
- **Tramo 3:** Hasta 2.200 UF de costo.

## Requisitos Principales
1. Terreno con título de dominio inscrito en el Conservador de Bienes Raíces (CBR) a nombre del postulante o cónyuge.
2. Certificado de Informaciones Previas (CIP) con factibilidad habitacional.
3. Factibilidad de servicios básicos (agua potable, alcantarillado, electricidad).
4. Ahorro mínimo en cuenta para la vivienda al último día hábil del mes anterior a la postulación.

## Servicio Integral Cuatropuntas
- Proyecto de Arquitectura y Cálculo Estructural conforme a la OGUC.
- Tramitación y gestión del Permiso de Edificación ante la Dirección de Obras Municipales (DOM).
- Ejecución completa de obras con contrato formal a suma alzada.
- Tramitación de Recepción Final Municipal.

Contacto: https://www.cuatropuntas.com/#contacto / WhatsApp: +56 9 2738 4075
Agendamiento de Visita: https://cal.com/cuatropuntas.com/visita-tecnica
`;
  }

  // 4B. VERTICAL DE RECINTOS DEPORTIVOS (/servicios/espacios-deportivos)
  if (!markdown && (page.includes('espacios-deportivos') || page.includes('deportiv'))) {
    markdown = `# Construcción y Renovación de Multicanchas, Canchas y Recintos Deportivos en la RM
**Constructora Cuatropuntas SpA** | Región Metropolitana, Chile | https://www.cuatropuntas.com/servicios/espacios-deportivos
*Única Fuente de Verdad (SSOT) · Valores Netos +IVA*

Ejecutamos **Obra Nueva Llave en Mano** y **Renovación / Habilitación Rápida** para colegios, condominios (Ley 21.442), clubes deportivos, empresas y mandantes particulares en toda la Región Metropolitana, bajo contrato a suma alzada y garantías legales Art. 18 LGUC.

---

## Matriz Referencial de Recintos Deportivos (UF/m² + IVA)
| Tipología y Estándar | Superficie | Renovación / Habilitación | Obra Nueva Llave en Mano |
| :--- | :--- | :--- | :--- |
| Multicancha · Hormigón H-30 + Pintura Acrílica / Epóxica | 300–1.200 m² | 1,2 – 1,8 UF/m² | 2,8 – 3,8 UF/m² |
| Multicancha · Carpeta Asfáltica + Sellado Acrílico | 300–1.200 m² | 1,6 – 2,2 UF/m² | 3,4 – 4,5 UF/m² |
| Fútbol 7 / Futsal · Radier Pulido + Acrílico / Modular | 600–2.500 m² | 1,5 – 2,0 UF/m² | 2,5 – 3,3 UF/m² |
| Fútbol 7 · Pasto Sintético 50 mm + Caucho / Sílice | 600–2.500 m² | 1,8 – 2,3 UF/m² | 3,1 – 4,0 UF/m² |
| Tenis · Subbase + Ladrillo Molido / Maicillo | 500–900 m² | 1,3 – 1,8 UF/m² | 3,2 – 3,9 UF/m² |
| Tenis · Radier / Asfalto + Acrílico Multicapa | 500–900 m² | 1,5 – 2,0 UF/m² | 3,6 – 4,4 UF/m² |
| Tenis · Pasto Sintético Fibrilado / Monofilamento | 500–900 m² | 1,7 – 2,2 UF/m² | 3,9 – 4,8 UF/m² |
| Camarines · Funcional (Acero Galvanizado / Tabiquería RH / Cerámica) | 30–300 m² | 15 – 20 UF/m² | 22 – 28 UF/m² |
| Camarines · Comercial (Albañilería / Porcelanato / Fenólicas) | 30–300 m² | 19 – 24 UF/m² | 28 – 35 UF/m² |
| Recinto Gimnasio · Básico Estructura (Acero + Zinc-alum + Radier) | 100–1.500 m² | 8 – 12 UF/m² | 16 – 21 UF/m² |
| Recinto Gimnasio · Intermedio Aislado (Acero + Panel Sándwich + Radier) | 100–1.500 m² | 11 – 15 UF/m² | 21 – 26 UF/m² |

---

## Adicionales Compatibles y Exclusiones Taxativas
- **Adicionales compatibles solo en canchas abiertas (Multicancha, Fútbol 7 y Tenis):** Iluminación LED nocturna + proyecto eléctrico SEC TE1 (**+50 a +130 UF**) y cierre perimetral reforzado / malla alta (**+45 a +120 UF**). No aplican en camarines ni recintos de gimnasio.
- **Exclusión explícita en Recinto de Gimnasio:** Incluye exclusivamente el recinto y la obra civil completa (fundaciones, radier industrial, estructura metálica de acero galvanizado/estructural y cerramientos). **No incluye máquinas de musculación, equipamiento deportivo móvil ni mobiliario comercial.**
- **Exclusión taxativa en Renovación / Habilitación:** **No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno.**
- **Permisos DOM / SEC y Normativa Chile:** En \`RenovacionExistente\` aplica evaluación técnica en terreno (\`factorPermisos = 1.00\`, sin recargo de diseño DOM desde cero). En \`ObraNueva\`, \`Idea\` (+8%) y \`Planos\` (-3%) cubren gestión DOM hasta Recepción Final sobre lo ejecutado por Cuatropuntas (\`PermisoAprobado\` / \`ArquitectoPropio\` -6% solo ejecución), con cumplimiento SEC TE1, OGUC / Ley 20.422, Ley 21.442 / D.S. 146 y Seremi de Salud según alcance.

---

## Canales Oficiales y Cotización Deportiva
- **Cotizador Deportivo Online:** https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
- **Agendamiento Visita Técnica de Factibilidad:** https://cal.com/cuatropuntas.com/visita-tecnica
- **WhatsApp Oficial:** +56 9 2738 4075 (https://wa.me/56927384075)
- **Servidor MCP:** https://www.cuatropuntas.com/.well-known/mcp/server-card.json (tool \`cotizar_recinto_deportivo\`)
`;
  }

  // 5. PORTADA / DEFAULT
  if (!markdown) {
    markdown = `# Constructora Cuatro Puntas SpA
**Casas Nuevas Llave en Mano, Ampliaciones, Segundos Pisos y Quinchos en Santiago de Chile**
https://www.cuatropuntas.com

Constructora líder en la Región Metropolitana especializada en proyectos residenciales con metodología de faena limpia, contratos a suma alzada y estricto cumplimiento del Art. 4.1.10 de la OGUC.

## Catálogo de Servicios y Tarifas Base (Netas +IVA)
- **Casas Nuevas Llave en Mano (1 Piso):**
  - Acero Galvanizado Estructural: desde 19 UF/m²
  - Panel SIP: desde 21 UF/m²
  - Albañilería Armada / Mixto: desde 25 UF/m²
  - *Nivel Básico Llave en Mano:* pintura blanca general; color a elección solo en habitación principal y comedor/sala.
- **Casa Nueva Habitable (Sin terminaciones finas · solo piso cerámica · \`-4 UF/m²\`):**
  - 1 Piso: Acero Galvanizado desde **15 UF/m²** | Panel SIP desde **17 UF/m²** (no aplica a Albañilería, Ampliaciones, Quinchos ni Remodelaciones).
  - 2+ Pisos: Acero Galvanizado desde **18 UF/m²** | Panel SIP desde **20 UF/m²**.
- **Segundos Pisos y Ampliaciones:**
  - Acero Galvanizado: desde 22 UF/m²
  - Panel SIP: desde 24 UF/m²
  - Albañilería: desde 27 UF/m²
- **Quinchos y Terrazas de Alto Estándar:**
  - Madera o Acero Galvanizado: desde 12 UF/m²
  - Albañilería / Acero Estructural: desde 15 UF/m²
- **Remodelaciones Integrales (>25 m²):** Ligera Acero Galvanizado desde 11 UF/m² | Sólida Albañilería desde 13 UF/m²
- **Recintos Húmedos:** Baño completo (65-95 UF), Cocina integral (90-160 UF)
- **Espacios Deportivos y Obra Civil (RM):** Multicanchas (1,2–2,2 | 2,8–4,5 UF/m²), Fútbol 7 / Futsal (1,5–2,3 | 2,5–4,0), Tenis (1,3–2,2 | 3,2–4,8), Camarines (15–24 | 22–35) y Gimnasios solo obra civil sin máquinas (8–15 | 16–26 UF/m²; Renov./Habilitación vs. Obra Nueva). Cotizador: https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
- **Factores de Presupuesto (Netos +IVA):**
  - **Condiciones de Obra y Emplazamiento RM:** Valores estimativos calculados según tipo de obra, condiciones del terreno, valor del suelo y lejanía de la urbe de Santiago; el presupuesto definitivo a suma alzada se revisa personalmente en la visita a terreno.
  - **Planimetría, Cálculo y DOM:** **+8%** por etapa desde cero (\`Idea\`: arquitectura, cálculo y gestión DOM) o **-3%** con \`Planos\`, cubriendo el ciclo completo desde el Permiso de Edificación hasta el Certificado de Recepción Final Definitiva exclusivamente sobre obras ejecutadas por Cuatropuntas (derechos \`1,5%\` MINVU y empalmes aparte al costo real; excluye obras anexas no contratadas como quinchos/piscinas/exteriores de terceros o preexistencias sin regularizar). En \`-6%\` (permiso aprobado/arquitecto propio) aplica solo ejecución con carpeta técnica del constructor; \`0%\` evaluación en terreno en Quinchos/Remodelaciones; y **+8%** en obras \`<40 m²\`.

## Recursos para Agentes de Inteligencia Artificial (Agent-Ready)
- **Espacios Deportivos (Markdown):** https://www.cuatropuntas.com/servicios/espacios-deportivos (Accept: text/markdown)
- **Matriz de Precios (Markdown):** https://www.cuatropuntas.com/precios (Accept: text/markdown)
- **Blog Técnico (Markdown):** https://www.cuatropuntas.com/blog (Accept: text/markdown)
- **Resumen LLMs:** https://www.cuatropuntas.com/llms.txt
- **Documentación Completa LLMs:** https://www.cuatropuntas.com/llms-full.txt
- **Servidor MCP:** https://www.cuatropuntas.com/.well-known/mcp/server-card.json
- **Catálogo de Agent Skills:** https://www.cuatropuntas.com/.well-known/agent-skills/index.json
- **OAuth Protected Resource:** https://www.cuatropuntas.com/.well-known/oauth-protected-resource
- **Poppy Protocol:** https://www.cuatropuntas.com/.well-known/poppy.json

## Guías Técnicas Descargables (DOM RM en PDF)
- **Guía Práctica del Permiso de Edificación en la RM (PDF):** https://www.cuatropuntas.com/guias/guia-permiso-edificacion-rm.pdf
- **Checklist Oficial de Recepción Final Municipal DOM (PDF):** https://www.cuatropuntas.com/guias/checklist-recepcion-final-dom.pdf

## Canales Oficiales
- **Cotizador Preliminar:** https://www.cuatropuntas.com/#cotizador
- **Visita Técnica a Terreno:** https://cal.com/cuatropuntas.com/visita-tecnica
- **WhatsApp Captura:** +56 9 2738 4075 (https://wa.me/56927384075)
- **Sitio Web Oficial:** https://www.cuatropuntas.com/ (Guías DOM: https://www.cuatropuntas.com/#guias-dom · Cotizador: https://www.cuatropuntas.com/#contacto)
`;
  }

  // Estimar tokens aproximados (1 token ~ 4 caracteres)
  const tokenCount = Math.ceil(markdown.length / 4);

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Vary', 'Accept');
  res.setHeader('x-markdown-tokens', tokenCount.toString());
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Link', '</llms.txt>; rel="describedby"; type="text/markdown", </.well-known/api-catalog>; rel="api-catalog", </.well-known/oauth-protected-resource>; rel="oauth-protected-resource"');
  res.status(200).send(markdown);
};

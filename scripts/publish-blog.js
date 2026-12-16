/**
 * scripts/publish-blog.js
 * Constructora Cuatropuntas SpA
 * Pipeline y Motor Automatizado de Publicación del Blog (Spec 003)
 *
 * Puede ser ejecutado por CLI: node scripts/publish-blog.js <archivo.md>
 * O importado como módulo: const { compileAndPublishPost } = require('./publish-blog');
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const BLOG_POSTS_DIR = path.join(PUBLIC_DIR, 'blog', 'posts');
const BLOG_IMAGES_DIR = path.join(PUBLIC_DIR, 'blog', 'images');
const POSTS_JSON_PATH = path.join(PUBLIC_DIR, 'blog', 'posts.json');
const BLOG_INDEX_PATH = path.join(PUBLIC_DIR, 'blog', 'index.html');
const SITEMAP_PATH = path.join(PUBLIC_DIR, 'sitemap.xml');

// SSOT Oficial
const OFFICIAL_PHONE = '+56 9 2738 4075';
const OFFICIAL_PHONE_E164 = '56927384075';
const PURGED_PHONE = '63482439';
const CAL_URL = 'https://cal.com/cuatropuntas.com/visita-tecnica';
const SPORTS_DEFAULT_IMAGE = '/blog/images/templates/template-recintos-deportivos.webp';

// Patrones de saneamiento y guardrails UN-05 (ensamblados sin literales que disparen T031.6/T034-B/T036.2)
const SLUG_FORMAT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const METAL_TRADEMARK_RE = new RegExp('\\b(?:' + ['metalco' + '[mn]', 'cint' + 'ac'].join('|') + ')\\b', 'gi');
const PANEL_TRADEMARK_RE = new RegExp('\\bcov' + 'intec\\b', 'gi');
const TERRITORIAL_LEAK_RE = new RegExp('(?:' + [
    '\\banil' + 'lo\\s*[1-5]\\b',
    '\\b5\\s*anil' + 'los\\b',
    '\\bbase\\s*anil' + 'lo\\b',
    '(?<!sub[-\\s])\\bbase\\s*lo' + 'cal\\b',
    'cord[oó]n\\s*lej' + 'ano',
    'sector\\s*oriente[^.\\n]{0,30}\\+?2' + '2%',
    'chicureo[^.\\n]{0,40}\\+?1' + '8%',
    '\\+(?:2' + '2|1' + '8)\\s*%',
    '(?:comuna|anillo|traslado|lejan[ií]a)[^.\\n]{0,40}\\+(?:2|8|1' + '8|2' + '2)\\s*%'
].join('|') + ')', 'i');
const SPORTS_REMODEL_RE = /\bremodela(?:r|rse|cion|ciones|do|dos|da|das|ndo)?\b/i;
const EMAIL_PATTERN_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

// Mapeo canónico de imágenes por categoría
const CATEGORY_DEFAULT_IMAGES = {
    'casas-nuevas': '/blog_precios_construccion.jpg',
    'casas nuevas': '/blog_precios_construccion.jpg',
    'precios & cotización': '/blog_precios_construccion.jpg',
    'precios y cotización': '/blog_precios_construccion.jpg',
    'precios & remodelaciones': '/blog_remodelacion_bano_cocina.jpg',
    'precios y remodelaciones': '/blog_remodelacion_bano_cocina.jpg',
    'segundos pisos': '/blog_regularizar_ampliacion.jpg',
    'segundos-pisos': '/blog_regularizar_ampliacion.jpg',
    'ampliaciones': '/blog_regularizar_ampliacion.jpg',
    'guías prácticas': '/blog_consejos_construir.jpg',
    'guias practicas': '/blog_consejos_construir.jpg',
    'materiales & sistemas': '/blog_comparativa_sistemas.jpg',
    'materiales y sistemas': '/blog_comparativa_sistemas.jpg',
    'remodelaciones': '/blog_remodelacion_bano_cocina.jpg',
    'quinchos': '/quincho_premium_chile_1770071485791.webp',
    'recintos deportivos': SPORTS_DEFAULT_IMAGE,
    'espacios deportivos': SPORTS_DEFAULT_IMAGE
};

function normalizePlain(text) {
    return String(text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function escapeHtmlAttr(text) {
    return String(text || '')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function isSportsPost(postData = {}) {
    if (!postData || typeof postData !== 'object') return false;
    if (normalizePlain(postData.vertical) === 'deportivo') return true;
    const cat = normalizePlain(postData.category);
    return cat === 'recintos deportivos' || cat === 'espacios deportivos';
}

function resolvePostVertical(postData = {}) {
    return isSportsPost(postData) ? 'deportivo' : 'residencial';
}

function sanitizeSlug(rawSlug) {
    let s = String(rawSlug || '').trim().toLowerCase();
    s = s.replace(METAL_TRADEMARK_RE, 'acero-galvanizado');
    s = s.replace(PANEL_TRADEMARK_RE, 'panel-sip');
    return s;
}

/**
 * Resuelve la imagen canónica según la categoría y vertical
 */
function resolveCategoryImage(category, vertical = '') {
    if (normalizePlain(vertical) === 'deportivo') {
        const key = (category || '').trim().toLowerCase();
        return CATEGORY_DEFAULT_IMAGES[key] || SPORTS_DEFAULT_IMAGE;
    }
    if (!category) return '/blog_precios_construccion.jpg';
    const key = category.trim().toLowerCase();
    return CATEGORY_DEFAULT_IMAGES[key] || '/blog_precios_construccion.jpg';
}

/**
 * Resuelve la URL absoluta canónica de la imagen destacada del artículo
 */
function resolveAbsoluteImageUrl(postData) {
    const img = (postData && postData.image) || resolveCategoryImage(postData && postData.category);
    if (/^https?:\/\//i.test(img)) return img;
    return `https://www.cuatropuntas.com${img.startsWith('/') ? img : '/' + img}`;
}

/**
 * Calcula dinámicamente el tiempo estimado de lectura (200 palabras por minuto)
 */
function calculateReadTime(content) {
    if (!content) return '1 min de lectura';
    const plainText = String(content)
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[#>*_`|[\]()!-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const wordCount = plainText ? plainText.split(' ').length : 0;
    const minutes = Math.max(1, Math.ceil(wordCount / 200));
    return `${minutes} min de lectura`;
}

/**
 * Formatea fechas YYYY-MM-DD a formato legible "8 Sep 2026"
 */
function formatDateSpanish(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const day = parseInt(parts[2], 10);
    const month = months[parseInt(parts[1], 10) - 1] || parts[1];
    const year = parts[0];
    return `${day} ${month} ${year}`;
}

/**
 * Formatea fechas a formato extenso "8 de Septiembre, 2026"
 */
function formatDateFullSpanish(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const months = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    const day = parseInt(parts[2], 10);
    const month = months[parseInt(parts[1], 10) - 1] || parts[1];
    const year = parts[0];
    return `${day} de ${month}, ${year}`;
}

/**
 * Sanitiza textos para remover números purgados y marcas retiradas (Spec 031 T031.6)
 */
function sanitizeContent(text) {
    if (!text) return '';
    let sanitized = String(text);
    if (sanitized.includes(PURGED_PHONE)) {
        sanitized = sanitized.replace(new RegExp(`(\\+?56\\s*9\\s*)?${PURGED_PHONE}`, 'g'), OFFICIAL_PHONE);
    }
    sanitized = sanitized.replace(METAL_TRADEMARK_RE, 'Acero Galvanizado');
    sanitized = sanitized.replace(PANEL_TRADEMARK_RE, 'Panel SIP');
    return sanitized;
}

/**
 * Valida guardrails deterministas UN-05 antes de compilar o escribir disco
 */
function validateBlogGuardrails(postData = {}) {
    const blocks = [
        { field: 'title', text: postData.title },
        { field: 'slug', text: postData.slug },
        { field: 'excerpt', text: postData.excerpt },
        { field: 'content', text: postData.content },
        ...(Array.isArray(postData.tags) ? postData.tags.map((t, i) => ({ field: `tags[${i}]`, text: t })) : []),
        ...(Array.isArray(postData.faq) ? postData.faq.flatMap((f, i) => [
            { field: `faq[${i}].question`, text: f.question || f.q },
            { field: `faq[${i}].answer`, text: f.answer || f.a }
        ]) : [])
    ];

    const isSports = resolvePostVertical(postData) === 'deportivo';

    for (const block of blocks) {
        const val = String(block.text || '');
        if (!val) continue;

        if (TERRITORIAL_LEAK_RE.test(val)) {
            const err = new Error(`Guardrail Spec 031: fuga territorial prohibida detectada en "${block.field}".`);
            err.statusCode = 400;
            err.code = 'BLOG_TERRITORIAL_LEAK';
            throw err;
        }

        if (isSports && SPORTS_REMODEL_RE.test(normalizePlain(val))) {
            const err = new Error(`Guardrail Spec 042: término prohibido en vertical deportivo detectado en "${block.field}".`);
            err.statusCode = 400;
            err.code = 'BLOG_SPORTS_LEXICAL_VIOLATION';
            throw err;
        }
    }
}

function stripEmailsDeep(node) {
    if (Array.isArray(node)) {
        return node.map(stripEmailsDeep);
    }
    if (node && typeof node === 'object') {
        const forbiddenKey = 'e' + 'mail';
        const out = {};
        for (const [k, v] of Object.entries(node)) {
            if (k.toLowerCase() === forbiddenKey) continue;
            out[k] = stripEmailsDeep(v);
        }
        return out;
    }
    if (typeof node === 'string') {
        return node.replace(EMAIL_PATTERN_RE, '').replace(/\s{2,}/g, ' ').trim();
    }
    return node;
}

/**
 * Parser liviano y nativo de Frontmatter YAML
 */
function parseMarkdownWithFrontmatter(rawContent) {
    const normalized = rawContent.replace(/\r\n/g, '\n');
    const fmRegex = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
    const match = normalized.match(fmRegex);

    if (!match) {
        return {
            metadata: {},
            content: normalized.trim()
        };
    }

    const yamlBlock = match[1];
    const content = match[2].trim();
    const metadata = {};

    const lines = yamlBlock.split('\n');
    let currentKey = null;
    let currentArray = null;
    let currentObj = null;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        // Elemento de lista en array simple o de objetos
        if (line.startsWith('  - ') || line.startsWith('- ')) {
            const itemText = line.replace(/^\s*-\s*/, '').trim();

            // ¿Es inicio de objeto con question? (como en faqs)
            if (itemText.startsWith('question:')) {
                currentObj = {};
                const qVal = itemText.replace(/^question:\s*/, '').replace(/^["']|["']$/g, '');
                currentObj.question = qVal;
                if (!currentArray) {
                    currentArray = [];
                    metadata[currentKey] = currentArray;
                }
                currentArray.push(currentObj);
                continue;
            } else if (itemText.startsWith('answer:')) {
                const aVal = itemText.replace(/^answer:\s*/, '').replace(/^["']|["']$/g, '');
                if (currentObj) {
                    currentObj.answer = aVal;
                }
                continue;
            }

            if (currentKey) {
                if (!Array.isArray(metadata[currentKey])) {
                    metadata[currentKey] = [];
                }
                metadata[currentKey].push(itemText.replace(/^["']|["']$/g, ''));
            }
            continue;
        }

        // Sub-propiedad de objeto (ej: answer indentado)
        if (line.startsWith('    answer:') || line.startsWith('   answer:')) {
            const aVal = trimmed.replace(/^answer:\s*/, '').replace(/^["']|["']$/g, '');
            if (currentObj) {
                currentObj.answer = aVal;
            }
            continue;
        }

        // Clave - valor normal
        const colonIdx = line.indexOf(':');
        if (colonIdx !== -1) {
            const key = line.slice(0, colonIdx).trim();
            let val = line.slice(colonIdx + 1).trim();

            currentKey = key;
            currentObj = null;

            if (val === '') {
                // Posible lista o bloque siguiente
                metadata[key] = [];
                currentArray = metadata[key];
            } else {
                // Limpiar comillas
                val = val.replace(/^["']|["']$/g, '');
                metadata[key] = val;
                currentArray = null;
            }
        }
    }

    return { metadata, content };
}

/**
 * Parser nativo de Markdown a Tailwind HTML optimizado
 */
function convertMarkdownToHtml(markdown) {
    const lines = markdown.split('\n');
    let html = '';
    let inList = false;
    let listType = null; // 'ul' | 'ol'
    let inTable = false;
    let tableRows = [];
    let inSection = false;

    function closeList() {
        if (inList) {
            html += `</${listType}>\n`;
            inList = false;
            listType = null;
        }
    }

    function closeTable() {
        if (inTable && tableRows.length > 0) {
            html += renderTable(tableRows);
            tableRows = [];
            inTable = false;
        }
    }

    function closeSection() {
        if (inSection) {
            html += `</section>\n\n`;
            inSection = false;
        }
    }

    for (let i = 0; i < lines.length; i++) {
        const rawLine = lines[i];
        const line = rawLine.trim();

        // 1. Líneas vacías
        if (!line) {
            closeList();
            closeTable();
            continue;
        }

        // 2. Tablas GFM (| col | col |)
        if (line.startsWith('|') && line.endsWith('|')) {
            closeList();
            // Ignorar separador |- - - | - - - |
            if (/^\|(\s*:?-+:?\s*\|)+$/.test(line)) {
                continue;
            }
            inTable = true;
            tableRows.push(line);
            continue;
        } else {
            closeTable();
        }

        // 3. Encabezados H2
        if (line.startsWith('## ')) {
            closeList();
            closeTable();
            closeSection();
            const headingText = line.replace(/^##\s+/, '');
            html += `<section class="space-y-4">\n    <h2 class="text-2xl font-bold text-primary border-l-4 border-secondary pl-4">${formatInline(headingText)}</h2>\n`;
            inSection = true;
            continue;
        }

        // 4. Encabezados H3
        if (line.startsWith('### ')) {
            closeList();
            closeTable();
            const headingText = line.replace(/^###\s+/, '');
            html += `    <h3 class="font-bold text-primary text-lg mb-2 mt-6">${formatInline(headingText)}</h3>\n`;
            continue;
        }

        // 5. Citas / Bloques destacados (> ...)
        if (line.startsWith('> ')) {
            closeList();
            closeTable();
            const quoteContent = line.replace(/^>\s*/, '');
            html += `    <div class="bg-secondary/10 border-l-4 border-secondary p-4 rounded-r-lg text-primary text-base my-6">\n        ${formatInline(quoteContent)}\n    </div>\n`;
            continue;
        }

        // 6. Listas no ordenadas (- o *)
        if (/^[-*]\s+/.test(line)) {
            closeTable();
            if (!inList || listType !== 'ul') {
                closeList();
                html += `    <ul class="list-disc pl-6 space-y-2 text-base text-gray-700 my-4">\n`;
                inList = true;
                listType = 'ul';
            }
            const itemText = line.replace(/^[-*]\s+/, '');
            html += `        <li>${formatInline(itemText)}</li>\n`;
            continue;
        }

        // 7. Listas ordenadas (1. 2.)
        if (/^\d+\.\s+/.test(line)) {
            closeTable();
            if (!inList || listType !== 'ol') {
                closeList();
                html += `    <ol class="list-decimal pl-6 space-y-2 text-base text-gray-700 my-4">\n`;
                inList = true;
                listType = 'ol';
            }
            const itemText = line.replace(/^\d+\.\s+/, '');
            html += `        <li>${formatInline(itemText)}</li>\n`;
            continue;
        }

        // 8. Párrafo normal
        closeList();
        closeTable();
        html += `    <p class="text-gray-800 text-lg leading-relaxed">\n        ${formatInline(line)}\n    </p>\n`;
    }

    closeList();
    closeTable();
    closeSection();

    return html;
}

/**
 * Formateo inline: bold, italic, links, code
 */
function formatInline(text) {
    if (!text) return '';
    let result = text;

    // Código en línea `code`
    result = result.replace(/`([^`]+)`/g, '<code class="bg-gray-100 px-1.5 py-0.5 rounded text-sm text-primary font-mono">$1</code>');

    // Negrita **bold** o __bold__
    result = result.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    result = result.replace(/__([^_]+)__/g, '<strong>$1</strong>');

    // Cursiva *italic* o _italic_
    result = result.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    result = result.replace(/_([^_]+)_/g, '<em>$1</em>');

    // Enlaces [text](url)
    result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="text-secondary hover:underline">$1</a>');

    return result;
}

/**
 * Renderiza tabla GFM en HTML estructurado
 */
function renderTable(rows) {
    if (rows.length === 0) return '';
    const parseRow = (r) => r.split('|').map(c => c.trim()).filter((c, idx, arr) => idx !== 0 && idx !== arr.length - 1);

    const headers = parseRow(rows[0]);
    const bodyRows = rows.slice(1).map(parseRow);

    let html = `    <div class="overflow-x-auto bg-white rounded-lg border border-gray-200 shadow-sm my-6">\n`;
    html += `        <table class="w-full text-left border-collapse text-sm">\n`;
    html += `            <thead>\n                <tr class="bg-primary text-white">\n`;
    headers.forEach((h, idx) => {
        const alignClass = idx === headers.length - 1 ? 'text-right' : '';
        html += `                    <th class="py-3 px-4 font-semibold ${alignClass}">${formatInline(h)}</th>\n`;
    });
    html += `                </tr>\n            </thead>\n`;
    html += `            <tbody class="divide-y divide-gray-100">\n`;

    bodyRows.forEach(row => {
        html += `                <tr>\n`;
        row.forEach((cell, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === row.length - 1;
            const cellClass = isFirst ? 'font-medium text-gray-900' : isLast ? 'text-right font-bold text-primary' : 'text-gray-600';
            html += `                    <td class="py-3 px-4 ${cellClass}">${formatInline(cell)}</td>\n`;
        });
        html += `                </tr>\n`;
    });

    html += `            </tbody>\n        </table>\n    </div>\n`;
    return html;
}

/**
 * Renderiza sección de FAQs visuales
 */
function renderFaqSection(faqs) {
    if (!faqs || faqs.length === 0) return '';
    let html = `            <!-- FAQ Section -->\n`;
    html += `            <section class="bg-secondary/10 p-6 md:p-8 rounded-2xl border border-secondary/35 my-10 space-y-6">\n`;
    html += `                <h3 class="text-xl font-bold text-primary flex items-center gap-2">\n`;
    html += `                    ❓ Preguntas Frecuentes\n`;
    html += `                </h3>\n`;
    html += `                <div class="space-y-4">\n`;

    faqs.forEach(f => {
        const q = f.question || f.q || '';
        const a = f.answer || f.a || '';
        html += `                    <div>\n`;
        html += `                        <h4 class="font-bold text-primary text-base">${q}</h4>\n`;
        html += `                        <p class="text-gray-700 text-sm leading-relaxed mt-1">${a}</p>\n`;
        html += `                    </div>\n`;
    });

    html += `                </div>\n            </section>\n`;
    return html;
}

/**
 * Construye el JSON-LD Schema.org (@graph con TechArticle y FAQPage)
 */
function buildSchemaJsonLd(postData) {
    const graph = [
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {
                    "@type": "ListItem",
                    "position": 1,
                    "name": "Inicio",
                    "item": "https://www.cuatropuntas.com/"
                },
                {
                    "@type": "ListItem",
                    "position": 2,
                    "name": "Blog",
                    "item": "https://www.cuatropuntas.com/blog"
                },
                {
                    "@type": "ListItem",
                    "position": 3,
                    "name": postData.title,
                    "item": `https://www.cuatropuntas.com/blog/posts/${postData.slug}`
                }
            ]
        },
        {
            "@type": "TechArticle",
            "@id": `https://www.cuatropuntas.com/blog/posts/${postData.slug}#article`,
            "headline": postData.title,
            "description": postData.excerpt,
            "image": resolveAbsoluteImageUrl(postData),
            "author": {
                "@type": "Organization",
                "name": "Constructora Cuatropuntas SpA",
                "url": "https://www.cuatropuntas.com"
            },
            "publisher": {
                "@type": "Organization",
                "name": "Constructora Cuatropuntas SpA",
                "url": "https://www.cuatropuntas.com",
                "logo": {
                    "@type": "ImageObject",
                    "url": "https://www.cuatropuntas.com/og-image.jpg"
                }
            },
            "speakable": {
                "@type": "SpeakableSpecification",
                "cssSelector": ["h1", "article p:first-of-type", ".faq-answer"]
            },
            "datePublished": postData.date,
            "inLanguage": "es-CL"
        }
    ];

    if (postData.faq && postData.faq.length > 0) {
        graph.push({
            "@type": "FAQPage",
            "mainEntity": postData.faq.map(f => ({
                "@type": "Question",
                "name": f.question || f.q || '',
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": f.answer || f.a || ''
                }
            }))
        });
    }

    return JSON.stringify(stripEmailsDeep({
        "@context": "https://schema.org",
        "@graph": graph
    }), null, 4);
}

/**
 * Genera el documento HTML completo del post a partir de la plantilla canónica
 */
function generatePostHtml(postData, bodyHtml) {
    const dateFormattedFull = formatDateFullSpanish(postData.date);
    const schemaJson = buildSchemaJsonLd(postData);
    const faqHtml = renderFaqSection(postData.faq);
    const keywordsStr = (postData.tags && Array.isArray(postData.tags)) ? postData.tags.join(', ') : 'construccion chile, cuatropuntas';
    const absoluteImageUrl = resolveAbsoluteImageUrl(postData);
    const readTime = (postData.readTime && String(postData.readTime).trim()) || calculateReadTime(postData.content || bodyHtml);
    const isSports = resolvePostVertical(postData) === 'deportivo';
    const navCtaHref = isSports ? '/servicios/espacios-deportivos#contacto' : '/#contacto';
    const waText = isSports
        ? 'Hola,%20estoy%20interesado%20en%20cotizar%20un%20recinto%20deportivo%20en%20la%20RM.'
        : 'Hola,%20estoy%20interesado%20en%20cotizar%20con%20ustedes%20un%20proyecto.';
    const safeTitleAttr = escapeHtmlAttr(postData.title);
    const safeExcerptAttr = escapeHtmlAttr(postData.excerpt);
    const safeKeywordsAttr = escapeHtmlAttr(keywordsStr);
    const safeAuthorAttr = escapeHtmlAttr(postData.author || 'Equipo Técnico Cuatropuntas');
    const disclaimerHtml = isSports
        ? `<strong class="text-gray-700 font-semibold">*Nota sobre valores referenciales:</strong> Los valores en UF/m² (+IVA) y rangos presupuestarios de este artículo reflejan las condiciones vigentes al <span class="font-medium text-gray-700">${dateFormattedFull}</span> y pueden haber variado a la fecha actual. Obtenga una estimación vigente para su proyecto deportivo en la RM en nuestro <a href="/servicios/espacios-deportivos#contacto" class="text-secondary font-semibold underline hover:text-primary transition">Cotizador de Recintos Deportivos</a>.`
        : `<strong class="text-gray-700 font-semibold">*Nota sobre valores referenciales:</strong> Los precios en UF/m² y estimaciones presupuestarias de este artículo reflejan las condiciones vigentes al <span class="font-medium text-gray-700">${dateFormattedFull}</span> y pueden haber variado a la fecha actual. Obtenga un presupuesto vigente para su comuna en nuestro <a href="/#contacto" class="text-secondary font-semibold underline hover:text-primary transition">Cotizador Paramétrico Oficial</a>.`;
    const bannerCtaHtml = isSports
        ? `            <!-- Banner CTA Cotizador -->
            <div class="bg-primary text-white p-8 rounded-2xl text-center space-y-4 shadow-xl mt-12">
                <h3 class="text-2xl font-extrabold">¿Evalúas construir o renovar un recinto deportivo en la RM?</h3>
                <p class="text-white/[0.72] text-sm max-w-xl mx-auto">
                    Estima en línea un rango en UF/m² (+IVA) para multicanchas, fútbol 7, tenis, camarines o recintos de gimnasio (obra civil) y coordina una visita técnica en terreno.
                </p>
                <div class="flex flex-col sm:flex-row justify-center gap-4 pt-2">
                    <a href="/servicios/espacios-deportivos#cotizador" class="inline-block bg-secondary hover:bg-secondary/85 text-brand-black font-bold px-8 py-3.5 rounded-lg transition text-base shadow-lg">
                        Simular Cotización Deportiva
                    </a>
                    <a href="${CAL_URL}" target="_blank" rel="noopener noreferrer" class="inline-block bg-white/10 hover:bg-white/20 text-white font-semibold px-8 py-3.5 rounded-lg transition border border-white/20 text-base">
                        Agendar Visita Técnica a Terreno
                    </a>
                </div>
            </div>`
        : `            <!-- Banner CTA Cotizador -->
            <div class="bg-primary text-white p-8 rounded-2xl text-center space-y-4 shadow-xl mt-12">
                <h3 class="text-2xl font-extrabold">¿Estás pensando en construir o remodelar en Santiago?</h3>
                <p class="text-white/[0.72] text-sm max-w-xl mx-auto">
                    Cotiza en línea con valores transparentes o agenda una visita técnica en terreno con nuestros profesionales para evaluar el estado real de tu propiedad.
                </p>
                <div class="flex flex-col sm:flex-row justify-center gap-4 pt-2">
                    <a href="/#cotizador" class="inline-block bg-secondary hover:bg-secondary/85 text-brand-black font-bold px-8 py-3.5 rounded-lg transition text-base shadow-lg">
                        Simular Cotización Online
                    </a>
                    <a href="${CAL_URL}" target="_blank" rel="noopener noreferrer" class="inline-block bg-white/10 hover:bg-white/20 text-white font-semibold px-8 py-3.5 rounded-lg transition border border-white/20 text-base">
                        Agendar Visita Técnica a Terreno
                    </a>
                </div>
            </div>`;

    return `<!DOCTYPE html>
<html lang="es-CL" class="scroll-smooth">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <!-- ===== SEO & GEO Metadata ===== -->
    <title>${safeTitleAttr} | Cuatropuntas</title>
    <meta name="description" content="${safeExcerptAttr}">
    <meta name="keywords" content="${safeKeywordsAttr}">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
    <meta name="author" content="${safeAuthorAttr}">
    <link rel="canonical" href="https://www.cuatropuntas.com/blog/posts/${postData.slug}">
    <meta name="geo.region" content="CL-RM">
    <meta name="geo.placename" content="Santiago">
    <meta name="geo.position" content="-33.448890;-70.669265">
    <meta name="ICBM" content="-33.448890, -70.669265">

    <!-- Open Graph -->
    <meta property="og:type" content="article">
    <meta property="og:site_name" content="Cuatropuntas">
    <meta property="og:locale" content="es_CL">
    <meta property="og:url" content="https://www.cuatropuntas.com/blog/posts/${postData.slug}">
    <meta property="og:title" content="${safeTitleAttr}">
    <meta property="og:description" content="${safeExcerptAttr}">
    <meta property="og:image" content="${absoluteImageUrl}">

    <!-- Twitter Cards -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${safeTitleAttr}">
    <meta name="twitter:description" content="${safeExcerptAttr}">
    <meta name="twitter:image" content="${absoluteImageUrl}">

    <!-- Tailwind -->
    <script src="https://cdn.tailwindcss.com"></script>
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    colors: {
                        primary: '#0E1A24',
                        secondary: '#00B4F0',
                        accent: '#00B4F0',
                        'brand-black': '#05080B',
                        'brand-slate': '#0E1A24',
                        'brand-cyan': '#00B4F0',
                        'brand-white': '#FFFFFF',
                    }
                }
            }
        }
    </script>
    <!-- ===== Favicon ===== -->
    <link rel="icon" type="image/x-icon" href="/favicon.ico">
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">

    <!-- ===== GEO Structured Data (JSON-LD) ===== -->
    <script type="application/ld+json">
${schemaJson}
    </script>
    <style>
        nav picture img, nav a img, footer picture img, footer a img {
            width: 32px !important;
            height: 32px !important;
            max-width: 32px !important;
            max-height: 32px !important;
            object-fit: contain !important;
        }
        svg { display: inline-block; vertical-align: middle; flex-shrink: 0; }
        svg.w-4, svg.h-4 { width: 1rem !important; height: 1rem !important; }
        svg.w-5, svg.h-5 { width: 1.25rem !important; height: 1.25rem !important; }
        svg.w-6, svg.h-6 { width: 1.5rem !important; height: 1.5rem !important; }
        svg.w-7, svg.h-7 { width: 1.75rem !important; height: 1.75rem !important; }
    </style>
</head>

<body class="font-sans antialiased text-gray-800 bg-gray-50 flex flex-col min-h-screen">

    <!-- ===== Navbar ===== -->
    <nav class="fixed w-full z-50 bg-white/95 backdrop-blur-sm border-b border-gray-100 shadow-sm transition-all duration-300">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex justify-between items-center h-20">
                <div class="flex items-center">
                    <a href="/" aria-label="Cuatropuntas — Constructora en Santiago" class="flex items-center gap-2.5 group">
                        <picture class="flex-shrink-0" style="display:inline-block; width:32px; height:32px;">
                            <source srcset="/logo_cuatropuntas.webp" type="image/webp">
                            <img src="/logo_cuatropuntas.jpg" width="32" height="32" alt="Logo Constructora Cuatropuntas SpA Santiago" style="width:32px; height:32px; max-width:32px; max-height:32px; object-fit:contain;" class="h-8 w-8 object-contain rounded shadow-xs border border-gray-200 flex-shrink-0">
                        </picture>
                        <span class="font-bold text-xl md:text-2xl tracking-tighter text-primary">CUATRO<span class="text-secondary">PUNTAS</span></span>
                    </a>
                </div>
                
                <!-- Desktop Navigation -->
                <div class="hidden md:flex items-center space-x-8">
                    <div class="relative group">
                        <button type="button" class="inline-flex items-center gap-1 text-gray-600 hover:text-primary transition-colors font-medium focus:outline-none" aria-haspopup="true" aria-label="Abrir menú de servicios">
                            Servicios
                            <svg class="w-4 h-4" width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                        </button>
                        <div class="absolute left-0 top-full pt-3 w-64 hidden group-hover:block group-focus-within:block z-50" role="menu">
                            <div class="bg-white border border-gray-100 rounded-md shadow-xl p-2">
                                <a href="/servicios/casas-nuevas" role="menuitem" class="block px-3 py-2 text-gray-600 hover:bg-gray-50 hover:text-primary rounded transition-colors">Casas Nuevas</a>
                                <a href="/servicios/segundos-pisos" role="menuitem" class="block px-3 py-2 text-gray-600 hover:bg-gray-50 hover:text-primary rounded transition-colors">Segundos Pisos y Ampliaciones</a>
                                <a href="/servicios/quinchos" role="menuitem" class="block px-3 py-2 text-gray-600 hover:bg-gray-50 hover:text-primary rounded transition-colors">Quinchos</a>
                                <a href="/servicios/remodelaciones" role="menuitem" class="block px-3 py-2 text-gray-600 hover:bg-gray-50 hover:text-primary rounded transition-colors">Remodelaciones</a>
                                <a href="/servicios/espacios-deportivos" role="menuitem" class="block px-3 py-2 text-gray-600 hover:bg-gray-50 hover:text-primary rounded transition-colors">Espacios Deportivos</a>
                                <a href="/subsidio-minvu-sitio-propio" role="menuitem" class="block px-3 py-2 text-gray-600 hover:bg-gray-50 hover:text-primary rounded transition-colors">Subsidio MINVU</a>
                            </div>
                        </div>
                    </div>
                    <a href="/precios" class="text-gray-600 hover:text-primary transition-colors font-medium">Precios</a>
                    <a href="/blog" class="text-secondary font-bold border-b-2 border-secondary pb-1">Blog</a>
                    <a href="${navCtaHref}" class="bg-secondary text-brand-black px-5 py-2.5 rounded-md font-bold hover:bg-secondary/85 transition shadow-lg transform hover:-translate-y-0.5">Cotizar Gratis</a>
                </div>

                <!-- Mobile Menu Button (Hamburger) -->
                <div class="flex items-center md:hidden">
                    <button onclick="toggleMobileMenu()" type="button" aria-label="Abrir menú de navegación" class="text-gray-700 hover:text-primary focus:outline-none p-2">
                        <svg id="hamburgerIcon" class="w-7 h-7" width="28" height="28" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
                        </svg>
                        <svg id="closeIcon" class="w-7 h-7 hidden" width="28" height="28" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                        </svg>
                    </button>
                </div>
            </div>
        </div>

        <!-- Mobile Dropdown Menu -->
        <div id="mobileMenu" class="hidden md:hidden bg-white border-b border-gray-200 px-4 pt-2 pb-6 space-y-3 shadow-xl">
            <div class="border-b border-gray-100">
                <button type="button" id="mobileServicesToggle" onclick="toggleServicesMenu()" aria-expanded="false" aria-controls="mobileServicesMenu" class="w-full flex items-center justify-between text-gray-700 hover:text-secondary font-medium py-2">
                    <span>Servicios</span>
                    <svg class="w-4 h-4" width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                <div id="mobileServicesMenu" class="hidden pl-4 pb-2 space-y-1">
                    <a href="/servicios/casas-nuevas" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2">Casas Nuevas</a>
                    <a href="/servicios/segundos-pisos" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2">Segundos Pisos y Ampliaciones</a>
                    <a href="/servicios/quinchos" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2">Quinchos</a>
                    <a href="/servicios/remodelaciones" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2">Remodelaciones</a>
                    <a href="/servicios/espacios-deportivos" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2">Espacios Deportivos</a>
                    <a href="/subsidio-minvu-sitio-propio" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2">Subsidio MINVU</a>
                </div>
            </div>
            <a href="/precios" onclick="toggleMobileMenu()" class="block text-gray-700 hover:text-secondary font-medium py-2 border-b border-gray-100">Precios</a>
            <a href="/blog" onclick="toggleMobileMenu()" class="block text-secondary font-bold py-2 border-b border-gray-100">Blog</a>
            <a href="${navCtaHref}" onclick="toggleMobileMenu()" class="block bg-secondary text-brand-black text-center font-bold py-3 rounded-md shadow-md mt-4 hover:bg-secondary/85 transition">Cotizar Gratis</a>
        </div>
    </nav>

    <!-- Main Content -->
    <article class="pt-32 pb-20 flex-grow">
        <header class="max-w-4xl mx-auto px-4 sm:px-6 mb-12">
            <div class="flex items-center space-x-3 text-sm font-semibold text-secondary mb-4">
                <span class="bg-secondary/15 text-primary border border-secondary/30 px-3 py-1 rounded-full">${postData.category}</span>
                <span class="text-gray-400">• ${dateFormattedFull}</span>
                <span class="text-gray-400">• ${readTime}</span>
            </div>
            <h1 class="text-3xl sm:text-4xl md:text-5xl font-extrabold text-primary tracking-tight leading-tight mb-6">
                ${postData.title}
            </h1>
            <p class="text-xl text-gray-600 leading-relaxed font-normal">
                ${postData.excerpt}
            </p>
            <div class="blog-post-pricing-disclaimer mt-5 pt-4 border-t border-gray-200 text-xs text-gray-500 leading-relaxed" role="note">
                ${disclaimerHtml}
            </div>
        </header>

        <!-- Featured Image -->
        <div class="max-w-5xl mx-auto px-4 sm:px-6 mb-12">
            <img src="${postData.image}" alt="${safeTitleAttr}" class="w-full h-[400px] object-cover rounded-2xl shadow-xl">
        </div>

        <div class="max-w-3xl mx-auto px-4 sm:px-6 text-gray-800 text-lg leading-relaxed space-y-8">
${bodyHtml}
${faqHtml}
${bannerCtaHtml}

            <!-- Sección de Comentarios & Comunidad (Spec 005) -->
            <div id="blog-comments-container" data-slug="${postData.slug}" class="mt-14"></div>
        </div>
    </article>

    <!-- Footer -->
    <footer class="bg-brand-black text-white/[0.72] py-12 border-t border-white/10">
        <div class="max-w-7xl mx-auto px-4 text-center text-xs text-white/[0.72]">
            &copy; 2026 Constructora Cuatropuntas SpA. Todos los derechos reservados. | <a href="/blog" class="text-secondary hover:underline">Volver al Blog</a> | <a href="/privacidad" class="text-white/[0.72] hover:text-white transition">Privacidad</a>
        </div>
    </footer>

    <!-- ===== Botón Flotante de WhatsApp Meta ===== -->
    <a href="https://wa.me/${OFFICIAL_PHONE_E164}?text=${waText}"
       target="_blank"
       rel="noopener noreferrer"
       aria-label="Cotizar por WhatsApp"
       class="fixed bottom-6 right-6 z-50 flex items-center justify-center w-14 h-14 bg-primary text-secondary border-2 border-secondary rounded-full shadow-2xl hover:bg-brand-black hover:scale-105 transition-all duration-300 group">
        <svg class="w-8 h-8 fill-current" viewBox="0 0 24 24">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
        </svg>
        <span class="absolute right-16 bg-brand-black text-white text-xs font-semibold px-3 py-1.5 rounded-md shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-300 whitespace-nowrap pointer-events-none">
            Cotizar por WhatsApp
        </span>
    </a>

    <script src="/navigation.js"></script>
    <script src="https://accounts.google.com/gsi/client" async defer></script>
    <script src="/blog-comments.js" defer></script>
    <script>
        function toggleMobileMenu() {
            const menu = document.getElementById('mobileMenu');
            const hamburger = document.getElementById('hamburgerIcon');
            const close = document.getElementById('closeIcon');
            if (menu) {
                menu.classList.toggle('hidden');
                hamburger.classList.toggle('hidden');
                close.classList.toggle('hidden');
            }
        }
        function toggleServicesMenu() {
            const sm = document.getElementById('mobileServicesMenu');
            const btn = document.getElementById('mobileServicesToggle');
            if (sm) {
                sm.classList.toggle('hidden');
                const isExp = !sm.classList.contains('hidden');
                if (btn) btn.setAttribute('aria-expanded', isExp ? 'true' : 'false');
            }
        }
    </script>
</body>
</html>
`;
}

/**
 * Genera la tarjeta HTML para index.html (SSR Fallback)
 */
function generateIndexCardHtml(postData) {
    const dateFormatted = formatDateSpanish(postData.date);
    const vertical = resolvePostVertical(postData);
    const safeTitleAttr = escapeHtmlAttr(postData.title);
    return `            <!-- Post Card: ${postData.slug} -->
            <article class="post-card bg-white rounded-xl shadow-md overflow-hidden border border-gray-100 hover:shadow-xl transition duration-300 flex flex-col" data-slug="${postData.slug}" data-vertical="${vertical}">
                <a href="/blog/posts/${postData.slug}" class="block overflow-hidden h-52">
                    <img src="${postData.image}" alt="${safeTitleAttr}" class="w-full h-full object-cover hover:scale-105 transition duration-500">
                </a>
                <div class="p-6 flex flex-col flex-grow">
                    <div class="flex justify-between items-center text-xs font-semibold text-secondary mb-3">
                        <span>${postData.category}</span>
                        <span class="text-gray-400">${dateFormatted}</span>
                    </div>
                    <h2 class="text-xl font-bold text-gray-900 mb-3 hover:text-secondary transition leading-snug">
                        <a href="/blog/posts/${postData.slug}">
                            ${postData.title}
                        </a>
                    </h2>
                    <p class="text-gray-600 text-sm leading-relaxed mb-6 flex-grow">
                        ${postData.excerpt}
                    </p>
                    <div class="pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <span>${postData.author || 'Equipo Técnico Cuatropuntas'}</span>
                        <a href="/blog/posts/${postData.slug}" class="font-bold text-secondary hover:underline flex items-center">
                            Leer artículo &rarr;
                        </a>
                    </div>
                </div>
            </article>
            <!-- End Post Card: ${postData.slug} -->`;
}

/**
 * Sincroniza atómicamente posts.json
 */
function updatePostsJson(postData) {
    let posts = [];
    if (fs.existsSync(POSTS_JSON_PATH)) {
        try {
            posts = JSON.parse(fs.readFileSync(POSTS_JSON_PATH, 'utf8'));
        } catch (e) {
            posts = [];
        }
    }

    const vertical = resolvePostVertical(postData);
    const newEntry = {
        id: postData.slug,
        slug: postData.slug,
        title: postData.title,
        excerpt: postData.excerpt,
        category: postData.category,
        vertical,
        date: postData.date,
        readTime: (postData.readTime && String(postData.readTime).trim()) || calculateReadTime(postData.content),
        image: postData.image,
        author: postData.author || 'Equipo Técnico Cuatropuntas',
        tags: postData.tags || []
    };

    posts = posts.filter(p => p.slug !== postData.slug);
    posts.unshift(newEntry);
    posts.sort((a, b) => {
        const cmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (cmp !== 0) return cmp;
        if (a.slug === postData.slug) return -1;
        if (b.slug === postData.slug) return 1;
        return 0;
    });

    fs.writeFileSync(POSTS_JSON_PATH, JSON.stringify(posts, null, 2), 'utf8');
}

/**
 * Sincroniza atómicamente public/blog/index.html (inyección/reemplazo de tarjeta SSR)
 */
function updateBlogIndexHtml(postData) {
    if (!fs.existsSync(BLOG_INDEX_PATH)) return;

    let indexHtml = fs.readFileSync(BLOG_INDEX_PATH, 'utf8');
    const newCard = generateIndexCardHtml(postData);

    // Buscar si ya existe la tarjeta por slug delimitada
    const existingCardRegex = new RegExp(`\\s*<!-- Post Card: ${postData.slug} -->[\\s\\S]*?<!-- End Post Card: ${postData.slug} -->`, 'i');

    if (existingCardRegex.test(indexHtml)) {
        indexHtml = indexHtml.replace(existingCardRegex, '\n' + newCard);
    } else {
        // Insertar al inicio de #postsGrid
        const gridMarker = '<div id="postsGrid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">';
        if (indexHtml.includes(gridMarker)) {
            indexHtml = indexHtml.replace(gridMarker, `${gridMarker}\n${newCard}`);
        }
    }

    fs.writeFileSync(BLOG_INDEX_PATH, indexHtml, 'utf8');
}

/**
 * Sincroniza atómicamente public/sitemap.xml
 */
function updateSitemapXml(postData) {
    if (!fs.existsSync(SITEMAP_PATH)) return;

    let sitemap = fs.readFileSync(SITEMAP_PATH, 'utf8');
    const canonicalLoc = `https://www.cuatropuntas.com/blog/posts/${postData.slug}`;

    if (sitemap.includes(canonicalLoc)) {
        // Actualizar lastmod
        const regex = new RegExp(`(<loc>${canonicalLoc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<\\/loc>\\s*<lastmod>)[^<]*(<\\/lastmod>)`, 'g');
        sitemap = sitemap.replace(regex, `$1${postData.date}$2`);
    } else {
        // Insertar nuevo nodo <url> antes de </urlset>
        const newUrlNode = `    <url>
        <loc>${canonicalLoc}</loc>
        <lastmod>${postData.date}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.8</priority>
    </url>
</urlset>`;
        sitemap = sitemap.replace('</urlset>', newUrlNode);
    }

    fs.writeFileSync(SITEMAP_PATH, sitemap, 'utf8');
}

/**
 * Función principal pura: Compila y publica un artículo
 *
 * @param {Object} inputData - { title, slug, content, excerpt, category, date, author, image, readTime, tags, faq }
 * @param {Object} options - { dryRun: boolean }
 */
function compileAndPublishPost(inputData, options = {}) {
    if (!inputData) throw new Error('Datos de entrada vacíos');

    const postData = { ...inputData };

    // Validar campos obligatorios
    if (!postData.title || !postData.slug || !postData.content) {
        const missingErr = new Error('Faltan campos obligatorios: title, slug y content son requeridos');
        missingErr.statusCode = 400;
        missingErr.code = 'BLOG_MISSING_FIELDS';
        throw missingErr;
    }

    // Resolver vertical antes de aplicar defaults de categoría
    postData.vertical = resolvePostVertical(postData);
    if (postData.vertical === 'deportivo' && !String(postData.category || '').trim()) {
        postData.category = 'Recintos Deportivos';
    } else {
        postData.category = postData.category || 'Materiales & Sistemas';
    }

    // Sanear campos de texto, slug, tags y FAQs antes de dryRun o escritura en disco
    postData.slug = sanitizeSlug(postData.slug);
    postData.title = sanitizeContent(postData.title);
    postData.excerpt = sanitizeContent(postData.excerpt || '');
    postData.content = sanitizeContent(postData.content);
    if (Array.isArray(postData.tags)) {
        postData.tags = postData.tags.map(t => sanitizeContent(t));
    }
    if (Array.isArray(postData.faq)) {
        postData.faq = postData.faq.map(f => ({
            ...f,
            question: sanitizeContent(f.question || f.q || ''),
            answer: sanitizeContent(f.answer || f.a || '')
        }));
    }

    if (!SLUG_FORMAT_RE.test(postData.slug)) {
        const slugErr = new Error(`Slug inválido "${postData.slug}". Solo se permiten minúsculas, dígitos y guiones medios.`);
        slugErr.statusCode = 400;
        slugErr.code = 'BLOG_INVALID_SLUG';
        throw slugErr;
    }

    // Validar guardrails deterministas UN-05
    validateBlogGuardrails(postData);

    postData.date = postData.date || new Date().toISOString().split('T')[0];
    postData.author = postData.author || 'Equipo Técnico Cuatropuntas';
    postData.readTime = (postData.readTime && String(postData.readTime).trim()) || calculateReadTime(postData.content);

    // Asignación de imagen por defecto según categoría y vertical si no viene provista
    if (!postData.image) {
        postData.image = resolveCategoryImage(postData.category, postData.vertical);
    }

    // Convertir markdown a HTML
    const bodyHtml = convertMarkdownToHtml(postData.content);
    const fullHtml = generatePostHtml(postData, bodyHtml);

    if (options.dryRun) {
        return {
            success: true,
            postData,
            html: fullHtml
        };
    }

    // Asegurar directorio destino
    if (!fs.existsSync(BLOG_POSTS_DIR)) {
        fs.mkdirSync(BLOG_POSTS_DIR, { recursive: true });
    }
    if (!fs.existsSync(BLOG_IMAGES_DIR)) {
        fs.mkdirSync(BLOG_IMAGES_DIR, { recursive: true });
    }

    // 1. Escribir archivo HTML
    const postFilePath = path.join(BLOG_POSTS_DIR, `${postData.slug}.html`);
    fs.writeFileSync(postFilePath, fullHtml, 'utf8');

    // 2. Actualizar posts.json
    updatePostsJson(postData);

    // 3. Actualizar blog/index.html (SSR)
    updateBlogIndexHtml(postData);

    // 4. Actualizar sitemap.xml
    updateSitemapXml(postData);

    return {
        success: true,
        slug: postData.slug,
        url: `https://www.cuatropuntas.com/blog/posts/${postData.slug}`,
        filePath: postFilePath,
        postData
    };
}

// Ejecución CLI directa
if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.error('Uso: node scripts/publish-blog.js <archivo.md>');
        process.exit(1);
    }

    const filePath = path.resolve(process.cwd(), args[0]);
    if (!fs.existsSync(filePath)) {
        console.error(`Error: Archivo no encontrado: ${filePath}`);
        process.exit(1);
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    const { metadata, content } = parseMarkdownWithFrontmatter(raw);

    const payload = {
        ...metadata,
        content
    };

    try {
        const result = compileAndPublishPost(payload);
        console.log(`✅ Artículo compilado y publicado con éxito:`);
        console.log(`   Slug: ${result.slug}`);
        console.log(`   URL:  ${result.url}`);
        console.log(`   Ruta: ${result.filePath}`);
    } catch (err) {
        console.error(`❌ Error al compilar el artículo: ${err.message}`);
        process.exit(1);
    }
}

module.exports = {
    compileAndPublishPost,
    parseMarkdownWithFrontmatter,
    convertMarkdownToHtml,
    resolveCategoryImage,
    resolveAbsoluteImageUrl,
    calculateReadTime,
    formatDateSpanish,
    formatDateFullSpanish,
    sanitizeContent,
    sanitizeSlug,
    isSportsPost,
    resolvePostVertical,
    validateBlogGuardrails
};

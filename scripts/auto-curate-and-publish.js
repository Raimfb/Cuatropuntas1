/**
 * scripts/auto-curate-and-publish.js
 * Constructora Cuatropuntas SpA
 * Piloto Automático de Blog: Curaduría de Fuentes, Generación con Gemini y Publicación (Spec 004)
 *
 * Puede ser ejecutado por CLI:
 *   node scripts/auto-curate-and-publish.js [--dry-run] [--vertical=auto|deportivo|residencial] [--force-topic="..."] [--mock-ai]
 */

const fs = require('fs');
const path = require('path');
try { require('dotenv').config(); } catch (e) {}
const { GoogleGenerativeAI } = require('@google/generative-ai');
const {
    compileAndPublishPost,
    parseMarkdownWithFrontmatter,
    sanitizeContent,
    sanitizeSlug,
    isSportsPost,
    resolvePostVertical
} = require('./publish-blog');
const {
    generateBlogCover,
    isSportsTopicTitle,
    isSportsTopic
} = require('./generate-blog-cover');
const {
    SPORTS_CATALOG,
    EXCLUSION_RENOVACION_TAXATIVA
} = require('../lib/sports-quote-engine');
const { selfHealBlog } = require('./self-heal-blog');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const POSTS_JSON_PATH = path.join(PUBLIC_DIR, 'blog', 'posts.json');
const DRAFTS_DIR = path.join(ROOT_DIR, 'content', 'drafts');

// Constantes de Curaduría
const YOUTUBE_CHANNEL_ID = 'UCigCwSjY7u0zslMU1iMAGPA'; // @ConstruirSimple
const YOUTUBE_FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`;
const ARCHITECTURE_RSS_URL = 'https://www.plataformaarquitectura.cl/cl/feed';
const EVERGREEN_CATALOG_PATH = path.join(ROOT_DIR, 'content', 'evergreen-topics.json');

// Banco de Temas Técnicos de Contingencia (Chile)
const CONTINGENCY_TOPIC_POOL = [
    {
        title: "Radier vs Sobrecimiento: Cuándo usar hormigón H-20 y cómo evitar fisuras por retracción plástica en Santiago",
        category: "Materiales & Sistemas",
        keywords: ["radier", "hormigon", "h-20", "sobrecimiento", "fisuras"]
    },
    {
        title: "Ventanas Termopanel y Doble Vidriado Hermético: Por qué el marco de PVC o aluminio RPT es decisivo en la Zona 3 RM",
        category: "Materiales & Sistemas",
        keywords: ["termopanel", "doble vidriado", "pvc", "zona 3", "oguc"]
    },
    {
        title: "Construcción en Terrenos con Pendiente y Muros de Contención: Requisitos de ingeniería y cálculo NCh en la RM",
        category: "Guías Prácticas",
        keywords: ["pendiente", "muros de contencion", "calculo estructural", "terreno", "nch"]
    },
    {
        title: "Techos de Teja Asfáltica vs Zinc vs Panel Teja: Comparativa de costos, durabilidad e impermeabilización en Chile",
        category: "Materiales & Sistemas",
        keywords: ["techumbres", "teja asfaltica", "zinc", "panel teja", "impermeabilizacion"]
    },
    {
        title: "Apertura de Muros y Concepto Abierto: Cálculo de vigas metálicas IPN y refuerzos en viviendas habitadas",
        category: "Precios & Remodelaciones",
        keywords: ["concepto abierto", "viga ipn", "apertura muros", "calculo estructural"]
    }
];

// Banco de Contingencia Deportivo (sin duplicar eg-dep-01..05 ni usar léxico residencial)
const SPORTS_CONTINGENCY_POOL = [
    {
        title: "Iluminación LED profesional y certificación eléctrica TE1 para recintos nocturnos",
        category: "Recintos Deportivos",
        service: "Recintos Deportivos",
        vertical: "deportivo",
        keywords: ["iluminacion led", "certificacion te1", "torres focos", "sec"]
    },
    {
        title: "Cierres perimetrales de malla galvanizada y redes parabalones de alto impacto",
        category: "Recintos Deportivos",
        service: "Recintos Deportivos",
        vertical: "deportivo",
        keywords: ["cierre perimetral", "malla galvanizada", "redes parabalones", "altura"]
    },
    {
        title: "Pasto sintético 50 mm con caucho y sílice versus carpeta acrílica antideslizante",
        category: "Recintos Deportivos",
        service: "Recintos Deportivos",
        vertical: "deportivo",
        keywords: ["pasto sintetico", "caucho", "carpeta acrilica", "superficie"]
    },
    {
        title: "Accesibilidad universal Ley 20.422 y rutas podotáctiles en equipamiento escolar",
        category: "Recintos Deportivos",
        service: "Recintos Deportivos",
        vertical: "deportivo",
        keywords: ["accesibilidad universal", "ley 20422", "rutas podotactiles", "escolar"]
    },
    {
        title: "Mantención preventiva de pavimentos acrílicos, drenajes superficiales y pintura vial",
        category: "Recintos Deportivos",
        service: "Recintos Deportivos",
        vertical: "deportivo",
        keywords: ["mantencion preventiva", "pavimentos acrilicos", "drenajes", "demarcacion"]
    }
];

function getSantiagoDateParts(referenceDate = new Date()) {
    const date = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
    const yearStr = map.year;
    const monthStr = map.month;
    const dayStr = map.day;
    return {
        year: Number(yearStr),
        month: Number(monthStr),
        day: Number(dayStr),
        isoDate: `${yearStr}-${monthStr}-${dayStr}`
    };
}

function daysBetweenIso(isoA, isoB) {
    if (!isoA || !isoB) return Infinity;
    const a = Date.parse(`${String(isoA).slice(0, 10)}T00:00:00Z`);
    const b = Date.parse(`${String(isoB).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
    return Math.floor((b - a) / (24 * 60 * 60 * 1000));
}

function isSeasonalTopicEligible(topic, activeSeason, todayIso) {
    if (!topic || topic.season !== activeSeason) return false;
    if (!topic.used) return true;
    if (!topic.lastUsedDate) return false;
    return daysBetweenIso(topic.lastUsedDate, todayIso) >= 180;
}

function resolveTargetVertical(existingPosts = [], forcedVertical = null, forceTopic = null) {
    if (forcedVertical !== null && forcedVertical !== undefined) {
        const normalizedForce = String(forcedVertical).trim().toLowerCase();
        if (normalizedForce && normalizedForce !== 'auto') {
            if (normalizedForce === 'deportivo' || normalizedForce === 'residencial') {
                return normalizedForce;
            }
            throw new Error(`Vertical inválido "${forcedVertical}". Use auto, deportivo o residencial.`);
        }
    }
    if (forceTopic && String(forceTopic).trim()) {
        return isSportsTopicTitle(forceTopic) ? 'deportivo' : 'residencial';
    }
    if (!Array.isArray(existingPosts) || existingPosts.length === 0) {
        return 'residencial';
    }
    return isSportsPost(existingPosts[0]) ? 'residencial' : 'deportivo';
}

/**
 * Consulta el feed RSS de YouTube con timeout
 */
async function fetchYouTubeRssFeed(channelId = YOUTUBE_CHANNEL_ID, timeoutMs = 6000) {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CuatropuntasBlogBot/1.0)' }
        });
        clearTimeout(timer);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} al consultar feed de YouTube`);
        }
        return await response.text();
    } catch (err) {
        clearTimeout(timer);
        console.warn(`⚠️ [CURATOR WARNING] No se pudo consultar feed de YouTube: ${err.message}`);
        return null;
    }
}

/**
 * Consulta el feed RSS de Arquitectura Chilena con timeout
 */
async function fetchArchitectureRssFeed(url = ARCHITECTURE_RSS_URL, timeoutMs = 6000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CuatropuntasBlogBot/1.0)' }
        });
        clearTimeout(timer);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} al consultar feed de arquitectura`);
        }
        return await response.text();
    } catch (err) {
        clearTimeout(timer);
        console.warn(`⚠️ [CURATOR WARNING] No se pudo consultar feed de arquitectura: ${err.message}`);
        return null;
    }
}

/**
 * Extrae temas viables desde feeds RSS de arquitectura (RSS 2.0 o Atom)
 */
function extractArchitectureTopics(xmlContent) {
    if (!xmlContent || typeof xmlContent !== 'string') return [];

    const topics = [];
    const itemRegex = /<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi;
    let match;

    while ((match = itemRegex.exec(xmlContent)) !== null) {
        const itemBlock = match[1];

        // Extraer título
        const titleMatch = itemBlock.match(/<title[^>]*>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+))<\/title>/i);
        if (!titleMatch) continue;
        let title = (titleMatch[1] || titleMatch[2] || '').trim();

        // Extraer link
        let url = '';
        const linkMatch = itemBlock.match(/<link[^>]*href="([^"]+)"/i) || itemBlock.match(/<link[^>]*>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+))<\/link>/i);
        if (linkMatch) {
            url = (linkMatch[1] || linkMatch[2] || '').trim();
        }

        // Extraer fecha
        let date = '';
        const dateMatch = itemBlock.match(/<(?:pubDate|published|updated|dc:date)[^>]*>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+))<\/(?:pubDate|published|updated|dc:date)>/i);
        if (dateMatch) {
            date = (dateMatch[1] || dateMatch[2] || '').trim();
        }

        // Limpiar sufijos típicos de medios de arquitectura
        title = title
            .replace(/\s*(\||\-)\s*(ArchDaily|Plataforma Arquitectura|Madera21|Chile).*$/i, '')
            .replace(/\s+/g, ' ')
            .trim();

        if (title.length < 5) continue;

        topics.push({
            title,
            url,
            date,
            source: 'architecture_rss'
        });
    }

    return topics;
}

/**
 * Carga el catálogo evergreen desde el archivo JSON
 */
function loadEvergreenCatalog(catalogPath = EVERGREEN_CATALOG_PATH) {
    if (!fs.existsSync(catalogPath)) {
        return [];
    }
    try {
        const content = fs.readFileSync(catalogPath, 'utf8');
        return JSON.parse(content);
    } catch (err) {
        console.warn(`⚠️ [CURATOR WARNING] Error al leer catálogo evergreen: ${err.message}`);
        return [];
    }
}

/**
 * Marca un tema del catálogo evergreen como utilizado y persiste la fecha
 */
function markEvergreenTopicAsUsed(catalogPath = EVERGREEN_CATALOG_PATH, topicId, referenceDate = new Date()) {
    if (!fs.existsSync(catalogPath)) {
        return false;
    }
    try {
        const topics = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        const topic = topics.find(t => t.id === topicId);
        if (!topic) {
            return false;
        }
        topic.used = true;
        topic.lastUsedDate = getSantiagoDateParts(referenceDate).isoDate;
        fs.writeFileSync(catalogPath, JSON.stringify(topics, null, 2) + '\n', 'utf8');
        return true;
    } catch (err) {
        console.error(`⚠️ [CURATOR ERROR] No se pudo actualizar estado del tema ${topicId}: ${err.message}`);
        return false;
    }
}

/**
 * Extrae y filtra temas viables del XML de YouTube
 * Descarta shorts y entradas basadas en hashtags
 */
function extractViableTopics(xmlContent) {
    if (!xmlContent) return [];

    const topics = [];
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    let match;

    while ((match = entryRegex.exec(xmlContent)) !== null) {
        const entryBlock = match[1];

        // Extraer título
        const titleMatch = entryBlock.match(/<title>([^<]+)<\/title>/);
        if (!titleMatch) continue;

        let title = titleMatch[1].trim();

        // Extraer link si existe
        const linkMatch = entryBlock.match(/<link[^>]*href="([^"]+)"/);
        const url = linkMatch ? linkMatch[1] : '';

        // Extraer fecha
        const dateMatch = entryBlock.match(/<published>([^<]+)<\/published>/);
        const date = dateMatch ? dateMatch[1] : '';

        // Filtro 1: Descartar títulos que comiencen con # o contengan más de 2 hashtags
        const hashtagCount = (title.match(/#[a-zA-Z0-9_-]+/g) || []).length;
        if (title.startsWith('#') || hashtagCount >= 2) {
            continue;
        }

        // Filtro 2: Descartar si tiene menos de 4 palabras sustantivas
        const words = title.split(/\s+/).filter(w => !w.startsWith('#') && w.length > 2);
        if (words.length < 4) {
            continue;
        }

        // Limpiar hashtags residuales del título
        title = title.replace(/#[a-zA-Z0-9_-]+/g, '').replace(/\s+/g, ' ').trim();

        topics.push({
            title,
            url,
            date,
            source: 'youtube'
        });
    }

    return topics;
}

/**
 * Filtra temas candidatos contra los artículos ya publicados en posts.json (con aislamiento opcional por vertical)
 */
function filterDuplicateTopics(candidateTopics, existingPosts = [], options = {}) {
    if (!candidateTopics || candidateTopics.length === 0) return [];

    const scopeVertical = options && options.vertical ? String(options.vertical).trim().toLowerCase() : null;
    const scopedPosts = scopeVertical === 'deportivo'
        ? (existingPosts || []).filter(p => isSportsPost(p))
        : (scopeVertical === 'residencial'
            ? (existingPosts || []).filter(p => !isSportsPost(p))
            : (existingPosts || []));

    const clean = (str) => (str || '')
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .trim();

    const existingTitles = scopedPosts.map(p => clean(p.title));
    const existingSlugs = scopedPosts.map(p => clean(p.slug || p.id));

    const STOP_WORDS = new Set(['para', 'como', 'este', 'esta', 'todo', 'toda', 'con', 'por', 'los', 'las', 'del', 'una', 'uno', 'que', 'mas', 'sobre', 'entre']);

    return candidateTopics.filter(candidate => {
        const candClean = clean(candidate.title);
        const candWords = candClean.split(/\s+/).filter(w => w.length >= 3 && !STOP_WORDS.has(w));

        // Comprobar coincidencia directa o alta similitud
        for (const existTitle of existingTitles) {
            if (existTitle.includes(candClean) || candClean.includes(existTitle)) {
                return false;
            }

            // Coincidencia de 2 o más palabras clave significativas (ej: permisos + edificacion + dom)
            const matchCount = candWords.filter(w => existTitle.includes(w)).length;
            if (matchCount >= 2) {
                return false;
            }
        }

        for (const existSlug of existingSlugs) {
            const matchCount = candWords.filter(w => existSlug.includes(w)).length;
            if (matchCount >= 2) {
                return false;
            }
        }

        return true;
    });
}

/**
 * Selecciona el próximo tema garantizando la cadencia semanal ininterrumpida (legacy)
 */
function selectNextTopic(candidateTopics = [], fallbackPool = CONTINGENCY_TOPIC_POOL, existingPosts = []) {
    // 1. Intentar temas filtrados de YouTube
    const viableCandidates = filterDuplicateTopics(candidateTopics, existingPosts);
    if (viableCandidates.length > 0) {
        return viableCandidates[0];
    }

    // 2. Si no hay candidatos viables de YouTube, recurrir al banco de contingencia
    const viableFallbacks = filterDuplicateTopics(fallbackPool, existingPosts);
    if (viableFallbacks.length > 0) {
        return {
            ...viableFallbacks[0],
            source: 'contingency_pool'
        };
    }

    // 3. Fallback de emergencia último recurso
    return {
        title: "Guía de Presupuestos y Sistemas Constructivos en Santiago de Chile 2026",
        category: "Precios & Cotización",
        source: 'contingency_pool'
    };
}

/**
 * Selección jerárquica multi-fuente (Spec 004 + Spec 019):
 * - Si targetVertical == null: conserva cascada retrocompatible YouTube -> RSS -> Evergreen -> Contingency Pool
 * - Si targetVertical === 'deportivo': Evergreen deportivo -> SPORTS_CONTINGENCY_POOL -> Ciclo 2 deportivo
 * - Si targetVertical === 'residencial': Estacionalidad DEC-05 -> YouTube -> RSS -> Evergreen residencial -> Contingency Pool
 */
function selectNextTopicMultiSource({
    youtubeTopics = [],
    rssTopics = [],
    evergreenTopics = [],
    existingPosts = [],
    targetVertical = null,
    referenceDate = new Date()
} = {}) {
    if (targetVertical === null || targetVertical === undefined) {
        // 1. Fuente 1: YouTube
        const viableYouTube = filterDuplicateTopics(youtubeTopics || [], existingPosts);
        if (viableYouTube.length > 0) {
            return {
                ...viableYouTube[0],
                source: viableYouTube[0].source || 'youtube'
            };
        }

        // 2. Fuente 2: RSS Arquitectura
        const viableRss = filterDuplicateTopics(rssTopics || [], existingPosts);
        if (viableRss.length > 0) {
            return {
                ...viableRss[0],
                source: viableRss[0].source || 'architecture_rss'
            };
        }

        // 3. Fuente 3: Catálogo Evergreen
        let unusedEvergreen = (evergreenTopics || []).filter(t => !t.used);
        if (unusedEvergreen.length === 0 && (evergreenTopics || []).length > 0) {
            unusedEvergreen = [...evergreenTopics].sort((a, b) => (a.lastUsedDate || '').localeCompare(b.lastUsedDate || ''));
        }
        const viableEvergreen = filterDuplicateTopics(unusedEvergreen, existingPosts);
        if (viableEvergreen.length > 0) {
            return {
                ...viableEvergreen[0],
                source: 'evergreen_catalog'
            };
        }

        // 4. Contingency Topic Pool (fallback)
        const viableFallbacks = filterDuplicateTopics(CONTINGENCY_TOPIC_POOL, existingPosts);
        if (viableFallbacks.length > 0) {
            return {
                ...viableFallbacks[0],
                source: 'contingency_pool'
            };
        }

        // 5. Fallback de emergencia último recurso
        return {
            title: "Guía de Presupuestos y Sistemas Constructivos en Santiago de Chile 2026",
            category: "Precios & Cotización",
            source: 'contingency_pool'
        };
    }

    const { year, month, isoDate } = getSantiagoDateParts(referenceDate);
    const normalizedVertical = String(targetVertical).trim().toLowerCase();

    if (normalizedVertical === 'deportivo') {
        const sportsEvergreen = (evergreenTopics || []).filter(
            t => String(t.vertical || '').toLowerCase() === 'deportivo'
        );
        const unusedSports = sportsEvergreen.filter(t => !t.used);
        const viableSportsEvergreen = filterDuplicateTopics(unusedSports, existingPosts, { vertical: 'deportivo' });
        if (viableSportsEvergreen.length > 0) {
            return {
                ...viableSportsEvergreen[0],
                vertical: 'deportivo',
                category: 'Recintos Deportivos',
                source: 'evergreen_catalog'
            };
        }

        const viableSportsContingency = filterDuplicateTopics(SPORTS_CONTINGENCY_POOL, existingPosts, { vertical: 'deportivo' });
        if (viableSportsContingency.length > 0) {
            return {
                ...viableSportsContingency[0],
                vertical: 'deportivo',
                category: 'Recintos Deportivos',
                source: 'sports_contingency_pool'
            };
        }

        // Ciclo 2 deportivo: jamás caer a contingencia residencial
        const combinedPool = [...sportsEvergreen, ...SPORTS_CONTINGENCY_POOL]
            .sort((a, b) => (a.lastUsedDate || '').localeCompare(b.lastUsedDate || ''));
        const existingSportsCount = (existingPosts || []).filter(p => isSportsPost(p)).length;
        const baseTopic = combinedPool[0] || SPORTS_CONTINGENCY_POOL[0];
        let cycleTitle = `${baseTopic.title} (Guía Actualizada ${year} RM)`;
        if ((existingPosts || []).some(p => String(p.title || '').toLowerCase() === cycleTitle.toLowerCase())) {
            cycleTitle = `${baseTopic.title} — Edición Técnica ${year}-${existingSportsCount + 1}`;
        }
        return {
            ...baseTopic,
            title: cycleTitle,
            vertical: 'deportivo',
            category: 'Recintos Deportivos',
            source: 'evergreen_catalog_cycle'
        };
    }

    // Turno residencial: Prioridad estacional DEC-05 antes de YouTube / RSS
    const activeSeason = (month >= 8 || month <= 2) ? 'ago-feb' : 'mar-jul';
    const resEvergreen = (evergreenTopics || []).filter(
        t => String(t.vertical || 'residencial').toLowerCase() !== 'deportivo'
    );

    const seasonalEligible = resEvergreen
        .filter(t => isSeasonalTopicEligible(t, activeSeason, isoDate))
        .sort((a, b) => {
            if (Boolean(a.used) !== Boolean(b.used)) return a.used ? 1 : -1;
            return (a.lastUsedDate || '').localeCompare(b.lastUsedDate || '');
        });

    const viableSeasonal = filterDuplicateTopics(seasonalEligible, existingPosts, { vertical: 'residencial' });
    if (viableSeasonal.length > 0) {
        return {
            ...viableSeasonal[0],
            vertical: 'residencial',
            source: 'evergreen_catalog',
            seasonalPriority: activeSeason
        };
    }

    // Renovación anual estacional si todos los de temporada superaron >= 180 días pero colisionaron en posts.json
    if (seasonalEligible.length > 0 && seasonalEligible.every(t => t.used && daysBetweenIso(t.lastUsedDate, isoDate) >= 180)) {
        const oldestSeasonal = seasonalEligible[0];
        return {
            ...oldestSeasonal,
            title: `${oldestSeasonal.title} (Guía Actualizada ${year} RM)`,
            vertical: 'residencial',
            source: 'evergreen_catalog',
            seasonalPriority: activeSeason,
            annualCycle: true
        };
    }

    const viableYouTube = filterDuplicateTopics(youtubeTopics || [], existingPosts, { vertical: 'residencial' });
    if (viableYouTube.length > 0) {
        return {
            ...viableYouTube[0],
            vertical: 'residencial',
            source: viableYouTube[0].source || 'youtube'
        };
    }

    const viableRss = filterDuplicateTopics(rssTopics || [], existingPosts, { vertical: 'residencial' });
    if (viableRss.length > 0) {
        return {
            ...viableRss[0],
            vertical: 'residencial',
            source: viableRss[0].source || 'architecture_rss'
        };
    }

    let unusedResEvergreen = resEvergreen.filter(t => !t.used);
    if (unusedResEvergreen.length === 0 && resEvergreen.length > 0) {
        unusedResEvergreen = [...resEvergreen].sort((a, b) => (a.lastUsedDate || '').localeCompare(b.lastUsedDate || ''));
    }
    const viableResEvergreen = filterDuplicateTopics(unusedResEvergreen, existingPosts, { vertical: 'residencial' });
    if (viableResEvergreen.length > 0) {
        return {
            ...viableResEvergreen[0],
            vertical: 'residencial',
            source: 'evergreen_catalog'
        };
    }

    const viableFallbacks = filterDuplicateTopics(CONTINGENCY_TOPIC_POOL, existingPosts, { vertical: 'residencial' });
    if (viableFallbacks.length > 0) {
        return {
            ...viableFallbacks[0],
            vertical: 'residencial',
            source: 'contingency_pool'
        };
    }

    return {
        title: `Guía de Presupuestos y Sistemas Constructivos en Santiago de Chile ${year}`,
        category: "Precios & Cotización",
        vertical: 'residencial',
        source: 'contingency_pool'
    };
}

function formatSportsPricingMatrix() {
    return Object.values(SPORTS_CATALOG || {}).map((item) => {
        const specs = Object.values(item.estandares || {});
        const renovMins = specs.map(s => s.RenovacionExistente.min);
        const renovMaxs = specs.map(s => s.RenovacionExistente.max);
        const obraMins = specs.map(s => s.ObraNueva.min);
        const obraMaxs = specs.map(s => s.ObraNueva.max);
        const renovRange = `${Math.min(...renovMins)}–${Math.max(...renovMaxs)}`;
        const obraRange = `${Math.min(...obraMins)}–${Math.max(...obraMaxs)}`;
        return `   - ${item.label} (${item.minArea}–${item.maxArea} m²): Renovación / Habilitación ${renovRange} UF/m² +IVA | Obra Nueva Llave en Mano ${obraRange} UF/m² +IVA.`;
    }).join('\n');
}

/**
 * Inyecta el SSOT estricto de Cuatropuntas en el prompt para Google Gemini (dual residencial / deportivo)
 */
function buildGeminiPrompt(topicData = {}) {
    const todaySantiago = getSantiagoDateParts().isoDate;
    const isSports = String(topicData.vertical || '').toLowerCase() === 'deportivo' || isSportsPost(topicData);

    if (isSports) {
        const sportsMatrixText = formatSportsPricingMatrix();
        const gymExclusion = (SPORTS_CATALOG && SPORTS_CATALOG.Recinto_Gimnasio && SPORTS_CATALOG.Recinto_Gimnasio.exclusionesTipologia && SPORTS_CATALOG.Recinto_Gimnasio.exclusionesTipologia[0])
            || 'Exclusión taxativa: incluye exclusivamente el recinto y obra civil; no incluye máquinas de musculación ni equipamiento deportivo móvil.';

        return `Actúa como el Ingeniero Civil y Arquitecto Jefe de Constructora Cuatropuntas SpA en Santiago de Chile.

Debes redactar un artículo técnico, consultivo y comercial exhaustivo para el blog oficial de la empresa sobre la vertical de Recintos Deportivos basado en el siguiente tema:
TEMA: "${topicData.title}"

=== AUDIENCIA Y POSICIONAMIENTO DEPORTIVO (SIN ALTA GAMA) ===
- Audiencia objetivo: sostenedores y directores de colegios, administraciones y comités de condominios (Ley de Copropiedad 21.442), clubes deportivos, centros de entrenamiento e inversionistas privados en la Región Metropolitana de Santiago.
- Posicionamiento práctico y constructivo: soluciones estándar e intermedias de alta durabilidad (sin estadios profesionales de alta gama ni infraestructura monumental). Explicar plazos, normativa y retorno operativo con claridad y cero clichés de IA.
- Regla léxica obligatoria: usa siempre "Renovación", "Habilitación" u "Obra Nueva Llave en Mano". Está prohibido referirse a obras deportivas usando términos de transformación residencial doméstica (nunca escribas el prefijo prohibido de obras interiores domésticas en el artículo).

=== DIRECTRICES INVIOLABLES DE NEGOCIO Y SSOT (AGENTS.md §3.11 / Spec 042) ===
1. Normativa y especificación técnica chilena:
   - Normativa: OGUC, DOM, Ley de Copropiedad 21.442, Ley 20.422 (Accesibilidad Universal), D.S. 146 (Emisión de ruidos), certificación eléctrica SEC TE1 para iluminación LED.
   - Materialidad: hormigón H-30, carpeta asfáltica deportiva, pintura acrílica multicapa, pasto sintético 50 mm con caucho/sílice, estructura en Acero Galvanizado o Steel Framing (prohibido mencionar marcas comerciales registradas de perfiles metálicos; escribe siempre Acero Galvanizado).
2. Matriz Oficial Deportiva DEC-01 (Valores netos +IVA calculados desde SPORTS_CATALOG):
${sportsMatrixText}
   - Adicionales exclusivos de canchas abiertas: iluminación LED (+50 a +130 UF con certificación SEC TE1) y cierres altos perimetrales (+45 a +120 UF).
   - Exclusiones taxativas obligatorias a transparentar en el texto:
     * ${EXCLUSION_RENOVACION_TAXATIVA}
     * ${gymExclusion}
   - Reserva territorial estricta: prohibido exponer anillos logísticos o porcentajes territoriales por comuna; los presupuestos preliminares (+IVA) se estiman en base al tipo de obra, condiciones del terreno, accesos y ubicación en la RM tras visita técnica.
3. Ecosistema Oficial de Telefonía y Canales:
   - WhatsApp Oficial: +56 9 2738 4075 (enlace: https://wa.me/56927384075).
   - Agendamiento Oficial: https://cal.com/cuatropuntas.com/visita-tecnica.
   - NÚMERO ESTRICTAMENTE PROHIBIDO: Queda terminantemente prohibido mencionar el número obsoleto 63482439.
4. Doble Llamado a la Acción (CTA de Cierre Obligatorio):
   Todo artículo deportivo debe cerrar con:
   - **Paso 1 (Cotizador Deportivo):** Estima tu presupuesto preliminar de recinto deportivo en https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
   - **Paso 2 (Visita Técnica en Terreno):** Coordina evaluación de losa, sub-base y factibilidad eléctrica SEC en https://cal.com/cuatropuntas.com/visita-tecnica

=== FORMATO DE SALIDA OBLIGATORIO ===
Entrega ÚNICAMENTE un documento Markdown válido que comience directamente con Frontmatter YAML entre delimitadores '---', sin rodearlo de comillas invertidas (\`\`\`markdown):

---
title: "[Título atractivo y optimizado para SEO deportivo en RM]"
slug: "[slug-en-kebab-case-sin-tildes]"
excerpt: "[Resumen técnico de 1 a 2 oraciones orientado a colegios, condominios o clubes]"
category: "Recintos Deportivos"
vertical: "deportivo"
date: "${todaySantiago}"
author: "Equipo Técnico Cuatropuntas"
image: "/blog/images/[slug].webp"
readTime: "7 min de lectura"
tags:
  - Recintos Deportivos
  - [Tag técnico 2]
  - [Tag normativo 3]
  - Acero Galvanizado
faq:
  - question: "¿[Pregunta frecuente técnica sobre modalidad Renovación vs Obra Nueva]?"
    answer: "[Respuesta directa con rangos UF/m² +IVA y verificación en terreno]"
  - question: "¿[Pregunta frecuente sobre permisos DOM, Ley 21.442 o certificación SEC TE1]?"
    answer: "[Respuesta normativa clara de 2-3 oraciones]"
---

## [Sección 1 con análisis técnico de obra civil deportiva en RM]
[Contenido en párrafos y listas]

## [Sección 2 con tabla comparativa DEC-01: Renovación / Habilitación vs Obra Nueva]
| Tipología Deportiva | Renovación / Habilitación (UF/m² +IVA) | Obra Nueva Llave en Mano (UF/m² +IVA) | Alcance y Exclusiones Clave |
| :--- | :--- | :--- | :--- |
| Multicancha (300–1200 m²) | 1.2 – 2.2 | 2.8 – 4.5 | Sub-base, losa/asfalto, sellado acrílico, arcos |
| Fútbol 7 / Futsal (600–2500 m²) | 1.5 – 2.3 | 2.5 – 4.0 | Carpeta futsal o pasto sintético 50 mm |
| Tenis (500–900 m²) | 1.3 – 2.2 | 3.2 – 4.8 | Arcilla, acrílica o sintético con red oficial |
| Camarines Baños/Duchas (30–300 m²) | 15 – 24 | 22 – 35 | Obra húmeda intensiva, artefactos y tablero SEC |
| Gimnasio Solo Obra Civil (100–1500 m²) | 8 – 15 | 16 – 26 | Acero Galvanizado y radier industrial (sin máquinas) |

> **Regla técnica en terreno:** ${EXCLUSION_RENOVACION_TAXATIVA}

## [Sección 3 con criterios normativos, plazos de ejecución y recomendaciones para mandantes]
[Contenido consultivo para colegios, condominios y clubes deportivos]

## ¿Listo para evaluar tu recinto deportivo en la RM?
1. **Cotiza tu recinto deportivo en línea:** Calcula el rango preliminar UF +IVA en nuestro [cotizador de espacios deportivos](https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador).
2. **Agenda inspección en terreno:** Coordina una [visita técnica presencial](https://cal.com/cuatropuntas.com/visita-tecnica) para evaluar pendiente, sub-base y factibilidad eléctrica SEC.
`;
    }

    return `Actúa como el Ingeniero Civil y Arquitecto Jefe de Constructora Cuatropuntas SpA en Santiago de Chile.

Debes redactar un artículo técnico, pedagógico y comercial exhaustivo para el blog oficial de la empresa basado en el siguiente tema:
TEMA: "${topicData.title}"

=== AUDIENCIA Y ENFOQUE EDITORIAL B2C (DUEÑOS DE CASA) ===
- Audiencia 100% B2C: El contenido está dirigido a dueños de casa, familias y propietarios de viviendas en la Región Metropolitana de Santiago, no a contratistas ni empresas constructoras.
- Redacción ágil, entretenida y de alto valor: Debes elevar el nivel de conciencia del lector desde el problema cotidiano que vive en su hogar hacia una solución constructiva inteligente y duradera.
- Desmitificación y claridad: Derribar mitos populares de construcción y evitar jerga técnica pesada o academicismos innecesarios. Explicar siempre el "por qué" y el beneficio tangible para la habitabilidad y el patrimonio familiar. Cero relleno y cero clichés de IA ("En resumen", "un tapiz de", etc.).

=== DIRECTRICES INVIOLABLES DE NEGOCIO Y SSOT (AGENTS.md) ===
1. Vocabulario y contexto técnico chileno:
   - Normativa: OGUC (Ordenanza General de Urbanismo y Construcciones), DOM (Dirección de Obras Municipales), Serviu, SEC TE1, recepción final/definitiva.
   - Términos constructivos: Radier de hormigón H-20/H-25 con polietileno 0.2mm, perfiles de acero galvanizado estructural, paneles SIP con núcleo EPS de alta densidad, albañilería confinada/armada, aislación térmica Zona 3 RM (NCh853), ventanas termopanel herméticas. Prohibido mencionar marcas comerciales registradas de perfiles metálicos; refiérete siempre al sistema como Acero Galvanizado o Steel Framing.
2. Matriz Oficial de Precios (Valores netos +IVA en UF y UF/m²):
   - Casas Nuevas (1 Piso): Acero Galvanizado desde 19 UF/m², SIP desde 21 UF/m², Albañilería desde 25 UF/m².
   - Segundos Pisos y Ampliaciones: Acero Galvanizado desde 22 UF/m², SIP desde 24 UF/m², Albañilería desde 27 UF/m².
   - Quinchos de Alto Estándar: Madera o Acero Galvanizado desde 12 UF/m², Albañilería desde 15 UF/m².
   - Remodelaciones Integrales (>25 m²): desde 11 a 13 UF/m². Baños completos cerrados: 65 a 95 UF. Cocinas integrales: 90 a 160 UF.
   - Criterios Estimativos de Obra, Terreno y DOM: Los presupuestos preliminares (+IVA) se estiman en base al tipo de obra, condiciones del terreno, valor de suelo y lejanía de la urbe de Santiago (prohibido exponer anillos logísticos o porcentajes territoriales por comuna), baja escala (<40 m²: +8%) y etapa de arquitectura/DOM (+8% desde cero en Casas Nuevas y Ampliaciones; -3% con planos; -6% con permiso aprobado o arquitecto propio).
3. Ecosistema Oficial de Telefonía y Canales:
   - WhatsApp Oficial: +56 9 2738 4075 (enlace: https://wa.me/56927384075).
   - Agendamiento Oficial: https://cal.com/cuatropuntas.com/visita-tecnica.
   - NÚMERO ESTRICTAMENTE PROHIBIDO: Queda terminantemente prohibido mencionar el número obsoleto 63482439.
4. Doble Llamado a la Acción (CTA de Cierre Obligatorio):
   Todo artículo debe rematar al final con la siguiente sección obligatoria de conversión en dos pasos:
   ### ¿Listo para dar el siguiente paso en tu proyecto?
   - **Paso 1 (Cotización):** Genera tu presupuesto preliminar en nuestro cotizador web: https://www.cuatropuntas.com/#cotizador
   - **Paso 2 (Agendamiento):** Agenda tu evaluación técnica presencial en terreno con nuestros profesionales: https://cal.com/cuatropuntas.com/visita-tecnica

=== FORMATO DE SALIDA OBLIGATORIO ===
Entrega ÚNICAMENTE un documento Markdown válido que comience directamente con el bloque de Frontmatter YAML entre delimitadores '---', sin rodearlo de comillas invertidas (\`\`\`markdown):

---
title: "[Título atractivo y optimizado para SEO]"
slug: "[slug-en-kebab-case-sin-tildes]"
excerpt: "[Resumen pedagógico de 1 a 2 oraciones para Google]"
category: "[Una de: Casas Nuevas | Segundos Pisos & Ampliaciones | Remodelaciones | Quinchos | Precios & Cotización | Guías Prácticas | Materiales & Sistemas]"
vertical: "residencial"
date: "${todaySantiago}"
author: "Equipo Técnico Cuatropuntas"
image: "/blog/images/[slug].webp"
readTime: "7 min de lectura"
tags:
  - [Tag 1]
  - [Tag 2]
  - [Tag 3]
  - [Tag 4]
faq:
  - question: "¿[Pregunta técnica frecuente 1]?"
    answer: "[Respuesta técnica clara de 2-3 oraciones]"
  - question: "¿[Pregunta técnica frecuente 2]?"
    answer: "[Respuesta técnica clara de 2-3 oraciones]"
---

## [Sección 1 con análisis técnico profundo y pedagógico]
[Contenido en párrafos y listas]

## [Sección 2 con comparativa técnica y costos]
A continuación presentamos una tabla comparativa de valores referenciales en Santiago:

| Sistema Constructivo | Costo Base (UF/m²) | Plazo Estimado | Desempeño Térmico y Sísmico |
| :--- | :--- | :--- | :--- |
| Acero Galvanizado Estructural | Desde 19 UF/m² | 3 a 4 meses | [Detalle] |
| Panel SIP | Desde 21 UF/m² | 3 a 5 meses | [Detalle] |
| Albañilería Armada | Desde 25 UF/m² | 5 a 7 meses | [Detalle] |

> **Regla técnica de obra:** [Consejo clave sobre normativa DOM o ejecución de fundaciones/techumbres]

## [Sección 3 con recomendaciones para propietarios en Santiago]
[Contenido consultivo y pedagógico]

## ¿Listo para dar el siguiente paso en tu proyecto?
Planificar con certeza técnica y financiera es la clave de una obra sin sobresaltos:
1. **Cotiza en línea:** Estima los costos preliminares de tu obra en nuestro [cotizador en línea](https://www.cuatropuntas.com/#cotizador).
2. **Agenda en terreno:** Coordina una [visita técnica presencial](https://cal.com/cuatropuntas.com/visita-tecnica) con nuestro equipo de ingeniería y arquitectura.
`;
}

/**
 * Genera el artículo completo utilizando el SDK de Google Gemini
 */
async function generatePostWithGemini(topicData = {}, options = {}) {
    const hasExplicitKey = Object.prototype.hasOwnProperty.call(options, 'apiKey');
    const apiKey = hasExplicitKey ? options.apiKey : (process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY);
    const isSports = String(topicData.vertical || '').toLowerCase() === 'deportivo' || isSportsPost(topicData);
    const todaySantiago = getSantiagoDateParts(options.referenceDate || new Date()).isoDate;

    if (!apiKey || options.mockAi || String(apiKey).includes('FAKE')) {
        if (options.dryRun) {
            console.log('ℹ️ [DRY RUN] Sin llamada externa a Gemini. Generando borrador simulado...');
            const slug = sanitizeSlug((topicData.title || 'post-simulado')
                .toLowerCase()
                .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, ""));

            if (isSports) {
                return sanitizeContent(`---
title: "${topicData.title}"
slug: "${slug}"
excerpt: "Guía técnica de ingeniería deportiva sobre ${topicData.title} con valores UF/m² +IVA, normativa DOM y SEC TE1 en Santiago."
category: "Recintos Deportivos"
vertical: "deportivo"
date: "${todaySantiago}"
author: "Equipo Técnico Cuatropuntas"
image: "/blog/images/${slug}.webp"
readTime: "7 min de lectura"
tags:
  - Recintos Deportivos
  - Infraestructura Deportiva RM
  - Acero Galvanizado
  - Normativa DOM y SEC
faq:
  - question: "¿Qué diferencia existe entre Renovación / Habilitación y Obra Nueva en recintos deportivos?"
    answer: "En multicanchas la renovación sobre losa existente parte en 1.2 a 2.2 UF/m² +IVA y la obra nueva en 2.8 a 4.5 UF/m² +IVA. ${EXCLUSION_RENOVACION_TAXATIVA}"
  - question: "¿La obra civil de gimnasio incluye máquinas o equipamiento?"
    answer: "No. El recinto de gimnasio cubre exclusivamente obra civil y estructura en Acero Galvanizado desde 8 a 26 UF/m² +IVA según alcance, sin incluir máquinas de musculación ni equipamiento móvil."
---

## Criterios de ingeniería para ${topicData.title}

En colegios, condominios (Ley 21.442), clubes e inversionistas privados de la Región Metropolitana, dimensionar correctamente la obra civil deportiva evita sobre-costos en drenajes, iluminación LED SEC TE1 y cierres perimetrales.

| Tipología Deportiva | Renovación / Habilitación (UF/m² +IVA) | Obra Nueva Llave en Mano (UF/m² +IVA) | Notas de Alcance |
| :--- | :--- | :--- | :--- |
| Multicancha (300–1200 m²) | 1.2 – 2.2 UF/m² | 2.8 – 4.5 UF/m² | Hormigón H-30 o asfalto + sellado acrílico |
| Fútbol 7 / Futsal (600–2500 m²) | 1.5 – 2.3 UF/m² | 2.5 – 4.0 UF/m² | Pasto sintético 50 mm o carpeta acrílica |
| Camarines Baños/Duchas (30–300 m²) | 15 – 24 UF/m² | 22 – 35 UF/m² | Red sanitaria intensiva y tablero SEC |
| Gimnasio Solo Obra Civil (100–1500 m²) | 8 – 15 UF/m² | 16 – 26 UF/m² | Estructura Acero Galvanizado y radier sin máquinas |

> **Exclusión técnica en terreno:** ${EXCLUSION_RENOVACION_TAXATIVA}

## ¿Listo para evaluar tu recinto deportivo en la RM?

1. **Cotiza tu recinto deportivo en línea:** Estima tu presupuesto preliminar en nuestro [cotizador de espacios deportivos](https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador).
2. **Agenda visita técnica:** Coordina una [evaluación presencial en terreno](https://cal.com/cuatropuntas.com/visita-tecnica) con nuestro equipo de ingeniería y arquitectura.
`);
            }

            return sanitizeContent(`---
title: "${topicData.title}"
slug: "${slug}"
excerpt: "Guía técnica sobre ${topicData.title} para propietarios y constructoras en Santiago de Chile."
category: "${topicData.category || 'Materiales & Sistemas'}"
vertical: "residencial"
date: "${todaySantiago}"
author: "Equipo Técnico Cuatropuntas"
image: "/blog/images/${slug}.webp"
readTime: "7 min de lectura"
tags:
  - Construcción Santiago
  - Precios UF m2
  - Acero Galvanizado
  - Normativa OGUC
faq:
  - question: "¿Por qué es clave considerar este factor en Santiago?"
    answer: "Porque la amplitud térmica de la Zona 3 y las normas de la DOM exigen aislamiento y resistencia estructural certificada."
  - question: "¿Cómo se cotiza este tipo de obras en Cuatropuntas?"
    answer: "Las obras se cotizan con valores netos desde 19 UF/m² en Acero Galvanizado y 25 UF/m² en albañilería."
---

## Análisis técnico de ${topicData.title}

Explicación detallada del proyecto según la normativa chilena vigente.

| Sistema Constructivo | Costo Base (UF/m²) | Plazo Estimado |
| :--- | :--- | :--- |
| Acero Galvanizado Estructural | Desde 19 UF/m² | 3 a 4 meses |
| Panel SIP | Desde 21 UF/m² | 3 a 5 meses |
| Albañilería Armada | Desde 25 UF/m² | 5 a 7 meses |

> **Regla técnica de obra:** Siempre verificar el Permiso de Edificación en la DOM correspondiente.

## ¿Listo para dar el siguiente paso en tu proyecto?

1. **Cotiza en línea:** Estima los costos preliminares de tu obra en nuestro [cotizador en línea](https://www.cuatropuntas.com/#cotizador).
2. **Agenda en terreno:** Coordina una [visita técnica presencial](https://cal.com/cuatropuntas.com/visita-tecnica) con nuestro equipo de ingeniería y arquitectura.
`);
        }
        throw new Error('No se encontró GOOGLE_GENERATIVE_AI_API_KEY ni GEMINI_API_KEY en variables de entorno');
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = buildGeminiPrompt(topicData);

    // Auto-descubrimiento o fallback de modelo Gemini 3.5+
    const envModel = String(process.env.GEMINI_MODEL || '').trim().replace(/^models\//, '');
    let modelName = (envModel && !/^gemini-(?:1|2)\./i.test(envModel)) ? envModel : 'gemini-3.5-flash-lite';
    try {
        const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
        const listResp = await fetch(listUrl);
        const listData = await listResp.json();
        if (listData && listData.models) {
            const viable = listData.models.find(m =>
                m.supportedGenerationMethods &&
                m.supportedGenerationMethods.includes('generateContent') &&
                (m.name.includes('flash-lite') || m.name.includes('3.5-flash') || m.name.includes('3.6-flash'))
            );
            if (viable) {
                modelName = viable.name.replace('models/', '');
            }
        }
    } catch (e) {
        // Usar default
    }

    // Reintento con modelos alternativos ante 503/429
    const candidateModels = [modelName, 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'].filter((v, i, a) => a.indexOf(v) === i);
    let result = null;
    let lastError = null;

    for (const currentModel of candidateModels) {
        try {
            console.log(`🤖 Generando artículo con Gemini (${currentModel})...`);
            const model = genAI.getGenerativeModel({ model: currentModel });
            result = await model.generateContent(prompt);
            if (result && result.response) break;
        } catch (err) {
            console.warn(`⚠️ [GEMINI RETRY] Modelo ${currentModel} ocupado (${err.message}). Probando alternativa...`);
            lastError = err;
        }
    }

    if (!result || !result.response) {
        throw lastError || new Error('Fallo al generar artículo con modelos Gemini');
    }

    let text = result.response.text();

    // Limpiar bloques de código markdown si los incluyó
    text = text.replace(/^```markdown\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();

    return sanitizeContent(text);
}

/**
 * Pipeline principal de Curaduría, Generación y Publicación Autónoma
 */
async function autoCurateAndPublish(options = {}) {
    console.log('🚀 [PILOTO AUTOMÁTICO] Iniciando ciclo editorial de Cuatropuntas...');

    // 1. Cargar posts existentes
    let existingPosts = [];
    if (fs.existsSync(POSTS_JSON_PATH)) {
        try {
            existingPosts = JSON.parse(fs.readFileSync(POSTS_JSON_PATH, 'utf8'));
        } catch (e) {
            existingPosts = [];
        }
    }

    const referenceDate = options.referenceDate ? new Date(options.referenceDate) : new Date();
    const targetVertical = resolveTargetVertical(existingPosts, options.vertical, options.forceTopic);
    const fetchYt = options.fetchYouTube || fetchYouTubeRssFeed;
    const fetchArch = options.fetchArchitecture || fetchArchitectureRssFeed;

    // 2. Selección de Tema (alternancia 50/50 + evaluación lazy + estacionalidad DEC-05)
    let selectedTopic = null;

    if (options.forceTopic) {
        console.log(`🎯 Tema forzado por parámetro (${targetVertical}): "${options.forceTopic}"`);
        selectedTopic = {
            title: options.forceTopic,
            vertical: targetVertical,
            category: targetVertical === 'deportivo' ? 'Recintos Deportivos' : 'Materiales & Sistemas',
            source: 'manual_override'
        };
    } else {
        const catalogPath = options.catalogPath || EVERGREEN_CATALOG_PATH;
        const evergreenTopics = loadEvergreenCatalog(catalogPath);
        const { month } = getSantiagoDateParts(referenceDate);
        const activeSeason = (month >= 8 || month <= 2) ? 'ago-feb' : 'mar-jul';

        if (targetVertical === 'deportivo') {
            console.log(`🏟️ Turno vertical deportivo: curaduría local aislada (0 ms RSS)...`);
            selectedTopic = selectNextTopicMultiSource({
                youtubeTopics: [],
                rssTopics: [],
                evergreenTopics,
                existingPosts,
                targetVertical: 'deportivo',
                referenceDate
            });
        } else {
            const seasonalCandidate = selectNextTopicMultiSource({
                youtubeTopics: [],
                rssTopics: [],
                evergreenTopics,
                existingPosts,
                targetVertical: 'residencial',
                referenceDate
            });

            if (seasonalCandidate && seasonalCandidate.seasonalPriority === activeSeason) {
                console.log(`🗓️ Turno residencial estacional DEC-05 (${activeSeason}): omitiendo feeds externos.`);
                selectedTopic = seasonalCandidate;
            } else {
                console.log(`📡 Turno residencial sin estacional pendiente: consultando feeds YouTube/RSS...`);
                const ytXml = await fetchYt(YOUTUBE_CHANNEL_ID);
                const youtubeTopics = extractViableTopics(ytXml);
                console.log(`      Se extrajeron ${youtubeTopics.length} temas candidatos viables de YouTube.`);

                const rssXml = await fetchArch(ARCHITECTURE_RSS_URL);
                const rssTopics = extractArchitectureTopics(rssXml);
                console.log(`      Se extrajeron ${rssTopics.length} temas candidatos viables de Arquitectura.`);

                selectedTopic = selectNextTopicMultiSource({
                    youtubeTopics,
                    rssTopics,
                    evergreenTopics,
                    existingPosts,
                    targetVertical: 'residencial',
                    referenceDate
                });
            }
        }
        console.log(`✅ Tema seleccionado (${selectedTopic.source} | ${targetVertical}): "${selectedTopic.title}"`);
    }

    // 3. Generación con Gemini + saneamiento previo a borrador/portada
    let markdownContent = sanitizeContent(await generatePostWithGemini(selectedTopic, { ...options, referenceDate }));

    const slugMatch = markdownContent.match(/^slug:\s*["']?([^"'\n\r]+)["']?/m);
    const rawSlug = slugMatch ? slugMatch[1].trim() : `post-${Date.now()}`;
    const slug = sanitizeSlug(rawSlug) || `post-${Date.now()}`;

    const catMatch = markdownContent.match(/^category:\s*["']?([^"'\n\r]+)["']?/m);
    const geminiCategory = catMatch ? catMatch[1].trim() : '';
    let effectiveCategory = '';
    if (targetVertical === 'deportivo') {
        effectiveCategory = 'Recintos Deportivos';
    } else if (options.forceTopic && geminiCategory && geminiCategory !== 'Materiales & Sistemas') {
        effectiveCategory = geminiCategory;
    } else {
        effectiveCategory = (selectedTopic && selectedTopic.category) || geminiCategory || 'Materiales & Sistemas';
    }

    // 3.5. Generar o procesar portada visual WebP única (Spec 012)
    const coverResult = await generateBlogCover(
        { ...selectedTopic, vertical: targetVertical, category: effectiveCategory, slug },
        slug,
        options
    );
    const coverPath = coverResult.imagePath || `/blog/images/${slug}.webp`;

    // Sincronizar slug, vertical, category, image y fecha en el Frontmatter
    if (/^slug:\s*.+$/m.test(markdownContent)) {
        markdownContent = markdownContent.replace(/^slug:\s*.+$/m, `slug: "${slug}"`);
    }
    if (/^vertical:\s*.+$/m.test(markdownContent)) {
        markdownContent = markdownContent.replace(/^vertical:\s*.+$/m, `vertical: "${targetVertical}"`);
    } else {
        markdownContent = markdownContent.replace(/^category:\s*.+$/m, `$&\nvertical: "${targetVertical}"`);
    }
    if (/^category:\s*.+$/m.test(markdownContent)) {
        markdownContent = markdownContent.replace(/^category:\s*.+$/m, `category: "${effectiveCategory}"`);
    } else {
        markdownContent = markdownContent.replace(/^slug:\s*.+$/m, `$&\ncategory: "${effectiveCategory}"`);
    }
    if (/^image:\s*.+$/m.test(markdownContent)) {
        markdownContent = markdownContent.replace(/^image:\s*.+$/m, `image: "${coverPath}"`);
    } else {
        markdownContent = markdownContent.replace(/^slug:\s*.+$/m, `$&\nimage: "${coverPath}"`);
    }

    if (options.postDate || options.date) {
        const targetDate = options.postDate || options.date;
        if (/^date:\s*.+$/m.test(markdownContent)) {
            markdownContent = markdownContent.replace(/^date:\s*.+$/m, `date: "${targetDate}"`);
        } else {
            markdownContent = markdownContent.replace(/^slug:\s*.+$/m, `$&\ndate: "${targetDate}"`);
        }
    }

    const draftPath = path.join(DRAFTS_DIR, `${slug}.md`);
    const { metadata, content } = parseMarkdownWithFrontmatter(markdownContent);

    // 4. En dry-run: validar UN-05 mediante compileAndPublishPost(..., { dryRun: true }) sin escribir en disco
    if (options.dryRun) {
        const dryCompile = compileAndPublishPost({
            ...metadata,
            slug,
            vertical: targetVertical,
            category: effectiveCategory,
            image: coverPath,
            content
        }, { dryRun: true });
        console.log('🔍 [DRY RUN] Simulación y guardrails UN-05 validados. No se escribieron archivos en disco.');
        return {
            success: true,
            dryRun: true,
            vertical: targetVertical,
            category: effectiveCategory,
            slug,
            image: coverPath,
            draftPath,
            topic: selectedTopic,
            postData: dryCompile.postData,
            html: dryCompile.html
        };
    }

    // 5. Persistir borrador saneado en content/drafts y compilar/publicar
    if (!fs.existsSync(DRAFTS_DIR)) {
        fs.mkdirSync(DRAFTS_DIR, { recursive: true });
    }
    fs.writeFileSync(draftPath, markdownContent, 'utf8');
    console.log(`📝 Borrador guardado en: ${draftPath}`);

    let publishResult;
    const catalogPath = options.catalogPath || EVERGREEN_CATALOG_PATH;

    try {
        publishResult = compileAndPublishPost({
            ...metadata,
            slug,
            vertical: targetVertical,
            category: effectiveCategory,
            image: coverPath,
            content
        });
    } catch (publishErr) {
        console.warn(`⚠️ [AUTO-CURATE WARNING] Fallo al compilar post (${publishErr.message}). Invocando Agente Centinela...`);
        const healRes = await selfHealBlog({
            targetDraft: draftPath,
            error: publishErr.message,
            dryRun: false
        });
        if (healRes && healRes.success) {
            if (selectedTopic && selectedTopic.id) {
                markEvergreenTopicAsUsed(catalogPath, selectedTopic.id, referenceDate);
                console.log(`📌 Tema evergreen "${selectedTopic.id}" marcado como utilizado tras rescate.`);
            }
            console.log(`✅ [AUTO-CURATE RECOVERED] Publicación rescatada exitosamente por el Agente Centinela.`);
            return {
                success: true,
                recovered: true,
                vertical: targetVertical,
                slug: healRes.slug,
                url: healRes.url,
                filePath: healRes.filePath,
                topic: selectedTopic
            };
        }
        throw publishErr;
    }

    // Marcar tema evergreen como utilizado si proviene del catálogo
    if (selectedTopic && selectedTopic.id) {
        markEvergreenTopicAsUsed(catalogPath, selectedTopic.id, referenceDate);
        console.log(`📌 Tema evergreen "${selectedTopic.id}" marcado como utilizado.`);
    }

    console.log(`🎉 [PUBLICACIÓN EXITOSA]`);
    console.log(`   Vertical: ${resolvePostVertical(publishResult.postData)}`);
    console.log(`   Slug: ${publishResult.slug}`);
    console.log(`   URL:  ${publishResult.url}`);
    console.log(`   Ruta: ${publishResult.filePath}`);

    return {
        success: true,
        dryRun: false,
        vertical: resolvePostVertical(publishResult.postData),
        slug: publishResult.slug,
        url: publishResult.url,
        filePath: publishResult.filePath,
        topic: selectedTopic
    };
}

// Ejecución CLI directa
if (require.main === module) {
    const args = process.argv.slice(2);
    const isDryRun = args.includes('--dry-run');
    const isMockAi = args.includes('--mock-ai');
    const forceTopicArg = args.find(a => a.startsWith('--force-topic='));
    const forceTopic = forceTopicArg ? forceTopicArg.replace('--force-topic=', '').replace(/^["']|["']$/g, '') : null;
    const verticalArg = args.find(a => a.startsWith('--vertical='));
    const forcedVertical = verticalArg ? verticalArg.replace('--vertical=', '').replace(/^["']|["']$/g, '') : null;
    const postDateArg = args.find(a => a.startsWith('--post-date=') || a.startsWith('--date='));
    const postDate = postDateArg ? postDateArg.split('=')[1].replace(/^["']|["']$/g, '') : null;

    autoCurateAndPublish({ dryRun: isDryRun, mockAi: isMockAi, forceTopic, vertical: forcedVertical, postDate })
        .then(res => {
            process.exit(0);
        })
        .catch(async err => {
            console.error(`❌ [ERROR CRON]: ${err.message}`);
            if (isDryRun) {
                process.exit(1);
            }
            console.log(`🛡️ Invocando Agente Centinela de Auto-Reparación ante fallo general...`);
            try {
                const healResult = await selfHealBlog({ dryRun: false });
                if (healResult && healResult.success) {
                    console.log(`✅ [AUTO-HEAL RESOLVED] Publicación salvada por el Centinela.`);
                    process.exit(0);
                }
            } catch (healErr) {
                console.error(`🚨 [FATAL]: Falló la auto-reparación: ${healErr.message}`);
            }
            process.exit(1);
        });
}

module.exports = {
    fetchYouTubeRssFeed,
    fetchArchitectureRssFeed,
    extractViableTopics,
    extractArchitectureTopics,
    loadEvergreenCatalog,
    markEvergreenTopicAsUsed,
    filterDuplicateTopics,
    selectNextTopic,
    selectNextTopicMultiSource,
    resolveTargetVertical,
    isSportsTopicTitle,
    getSantiagoDateParts,
    isSeasonalTopicEligible,
    buildGeminiPrompt,
    generatePostWithGemini,
    autoCurateAndPublish,
    CONTINGENCY_TOPIC_POOL,
    SPORTS_CONTINGENCY_POOL,
    EVERGREEN_CATALOG_PATH,
    ARCHITECTURE_RSS_URL,
    YOUTUBE_CHANNEL_ID
};

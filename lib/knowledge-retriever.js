/**
 * lib/knowledge-retriever.js
 *
 * Capa 2 (Mini-RAG Local Determinista) y Capa 3 (Tool Interna de Cálculo Paramétrico).
 * Carga y memoiza en memoria a 0 ms de red:
 * - Artículos reales de public/blog/posts.json
 * - Catálogo oficial de Guías PDF DOM desde api/_leadMagnet.js
 * - Motor paramétrico SSOT y notas de alcance desde api/quote.js
 */

const fs = require('fs');
const path = require('path');
const {
    calculateQuote,
    getPermisosData,
    resolveCommercialLabels
} = require('../api/quote');
const {
    SPORTS_CATALOG,
    calcularPresupuestoDeportivo
} = require('./sports-quote-engine');
const { GUIDES } = require('../api/_leadMagnet');

const POSTS_PATH = path.join(__dirname, '..', 'public', 'blog', 'posts.json');
const GUIAS_PORTAL_URL = 'https://www.cuatropuntas.com/#guias-dom';
const COTIZADOR_URL = 'https://www.cuatropuntas.com/#cotizador';
const PRECIOS_URL = 'https://www.cuatropuntas.com/precios';
const COMPARATIVA_CONTRATO_URL = 'https://www.cuatropuntas.com/comparativa-contrato';
const POLITICAS_URL = 'https://www.cuatropuntas.com/politicas';
const SUBSIDIO_URL = 'https://www.cuatropuntas.com/subsidio-minvu-sitio-propio';
const SUBSIDIO_CONTACTO_URL = 'https://www.cuatropuntas.com/subsidio-minvu-sitio-propio#contacto';
const CASAS_NUEVAS_URL = 'https://www.cuatropuntas.com/servicios/casas-nuevas';
const CASAS_NUEVAS_COTIZADOR_URL = 'https://www.cuatropuntas.com/servicios/casas-nuevas#cotizador';
const CASA_HABITABLE_INFO_URL = 'https://www.cuatropuntas.com/servicios/casas-nuevas#casa-habitable';
const CASA_HABITABLE_COTIZADOR_URL = 'https://www.cuatropuntas.com/servicios/casas-nuevas?terminaciones=Habitable#cotizador';
const PEDIDOS_REGIONES_URL = 'https://www.cuatropuntas.com/servicios/casas-nuevas#pedidos-regiones';
const SEGUNDOS_PISOS_URL = 'https://www.cuatropuntas.com/servicios/segundos-pisos';
const SEGUNDOS_PISOS_COTIZADOR_URL = 'https://www.cuatropuntas.com/servicios/segundos-pisos#cotizador';
const QUINCHOS_URL = 'https://www.cuatropuntas.com/servicios/quinchos';
const QUINCHOS_COTIZADOR_URL = 'https://www.cuatropuntas.com/servicios/quinchos#cotizador';
const REMODELACIONES_URL = 'https://www.cuatropuntas.com/servicios/remodelaciones';
const REMODELACIONES_COTIZADOR_URL = 'https://www.cuatropuntas.com/servicios/remodelaciones#cotizador';
const DEPORTIVOS_INFO_URL = 'https://www.cuatropuntas.com/servicios/espacios-deportivos';
const COTIZADOR_DEPORTIVO_URL = 'https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador';
const SPORTS_QUERY_REGEX = /\b(multicancha|multicanchas|cancha|canchas|futbol\s*7|futsal|baby\s*futbol|tenis|camarin|camarines|vestuario|vestuarios|gimnasio|gimnasios|recinto\s+deportivo|espacio\s+deportivo|espacios\s+deportivos|pasto\s+sintetico)\b/i;
const OUTSIDE_RM_REGEX = /\b(valparaiso|vina\s+del\s+mar|concon|algarrobo|el\s+quisco|zapallar|pichilemu|matanzas|puertecillo|casablanca|quillota|olmue|limache|los\s+andes|san\s+felipe|san\s+antonio|santo\s+domingo|navidad|rapel|concepcion|temuco|pucon|villarrica|antofagasta|la\s+serena|coquimbo|rancagua|machali|mostazal|angostura|san\s+fernando|santa\s+cruz|talca|curico|linares|puerto\s+montt|puerto\s+varas|osorno|chillan|iquique|arica|valdivia|chiloe|castro|quinta\s+region|octava\s+region|sexta\s+region|septima\s+region|v\s+region|vi\s+region|vii\s+region|viii\s+region|ix\s+region|x\s+region|xiv\s+region|fuera\s+de\s+santiago|fuera\s+de\s+la\s+rm|otra\s+region|regiones|tiny\s*house|cabanas?\s+boutique)\b/i;
const NO_LAND_REGEX = /\bno\s+tengo\s+terreno\b|\bsin\s+terreno\b|\baun\s+no\s+(?:compro|tengo)\s+(?:el\s+)?terreno\b|\bbusco\s+terreno\b|\btodavia\s+no\s+tengo\s+sitio\b/i;

let cachedPosts = null;

const RM_COMUNAS_LOOKUP = [
    'las condes', 'vitacura', 'lo barnechea', 'la reina', 'providencia',
    'colina', 'chicureo', 'piedra roja', 'chamisero',
    'buin', 'paine', 'calera de tango', 'talagante', 'penaflor', 'peñaflor',
    'isla de maipo', 'el monte', 'padre hurtado', 'melipilla', 'curacavi', 'curacaví',
    'lampa', 'tiltil', 'pirque',
    'puente alto', 'la florida', 'nunoa', 'ñuñoa', 'macul', 'penalolen', 'peñalolén',
    'santiago', 'santiago centro', 'maipu', 'maipú', 'san bernardo', 'san miguel',
    'la cisterna', 'huechuraba', 'quilicura', 'pudahuel', 'estacion central', 'independencia',
    'recoleta', 'la pintana', 'el bosque', 'san joaquin', 'san ramon', 'la granja', 'cerrillos',
    'lo prado', 'quinta normal', 'renca', 'conchali', 'cerro navia', 'pedro aguirre cerda',
    'lo espejo', 'san jose de maipo', 'alhue', 'maria pinto', 'san pedro'
];

const STOPWORDS = new Set([
    'para', 'como', 'cómo', 'cual', 'cuál', 'cuanto', 'cuánto', 'cuesta', 'vale', 'sale',
    'quiero', 'tengo', 'necesito', 'sobre', 'entre', 'desde', 'hasta', 'esta', 'este',
    'una', 'unos', 'unas', 'los', 'las', 'del', 'con', 'por', 'que', 'qué', 'casa',
    'construir', 'hacer', 'proyecto', 'obra', 'santiago', 'chile', 'hola', 'buenas'
]);

/**
 * Normaliza texto para matching determinista sin tildes
 * @param {string} text
 * @returns {string}
 */
function normalizeText(text) {
    return String(text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function isSportsQuery(text) {
    return SPORTS_QUERY_REGEX.test(normalizeText(text));
}

/**
 * Carga y memoiza los artículos publicados del blog desde public/blog/posts.json
 * @returns {Array<Object>}
 */
function loadBlogPosts() {
    if (cachedPosts) return cachedPosts;
    try {
        if (fs.existsSync(POSTS_PATH)) {
            const parsed = JSON.parse(fs.readFileSync(POSTS_PATH, 'utf8'));
            cachedPosts = Array.isArray(parsed) ? parsed : [];
            return cachedPosts;
        }
    } catch (err) {
        console.warn('⚠️ [KNOWLEDGE RETRIEVER] No se pudo cargar posts.json:', err.message);
    }
    cachedPosts = [];
    return cachedPosts;
}

/**
 * Permite invalidar el caché de posts (útil en tests o tras compilación de blog)
 */
function clearKnowledgeCache() {
    cachedPosts = null;
}

/**
 * Retorna el catálogo oficial de Guías Técnicas DOM desde api/_leadMagnet.js
 * @returns {Array<Object>}
 */
function getLeadMagnetGuides() {
    return Object.values(GUIDES || {})
        .filter((g) => g.nurturingProvider !== 'brevo')
        .map((g) => ({
        id: g.id,
        title: g.title,
        filename: g.filename,
        downloadUrl: `https://www.cuatropuntas.com${g.downloadUrl}`,
        portalUrl: GUIAS_PORTAL_URL
    }));
}

/**
 * Resuelve la página/sección informativa exacta, el formulario de cotización específico
 * y el resumen de datos verificados SSOT según la consulta del cliente.
 * @param {string} userQuery
 * @returns {{ topicId: string, infoLabel: string, infoUrl: string, quoteLabel: string|null, quoteUrl: string|null, factsSummary: string }}
 */
function resolveDestinationAndKnowledge(userQuery) {
    const norm = normalizeText(userQuery);

    // 1. Vertical Espacios Deportivos
    if (isSportsQuery(norm)) {
        return {
            topicId: 'deportivo',
            infoLabel: 'Espacios Deportivos y Obra Civil',
            infoUrl: DEPORTIVOS_INFO_URL,
            quoteLabel: 'Cotizador de Espacios Deportivos',
            quoteUrl: COTIZADOR_DEPORTIVO_URL,
            factsSummary: 'En *Recintos Deportivos (RM, netos +IVA)* ejecutamos *Obra Nueva* y *Renovación / Habilitación*: Multicanchas (1,2–2,2 | 2,8–4,5 UF/m²), Fútbol 7/Futsal (1,5–2,3 | 2,5–4,0 UF/m²), Tenis (1,3–2,2 | 3,2–4,8 UF/m²), Camarines con baños y duchas (15–24 | 22–35 UF/m²) y Recinto de Gimnasio solo obra civil sin máquinas (8–15 | 16–26 UF/m²). Renovación excluye reparación estructural de losas fracturadas, hundimientos de sub-base y drenaje oculto.'
        };
    }

    // 2. Pedidos Especiales en Regiones y Parcelas Fuera de la RM
    if (OUTSIDE_RM_REGEX.test(norm)) {
        return {
            topicId: 'pedidos_regiones',
            infoLabel: 'Pedidos Especiales en Regiones y Parcelas Fuera de la RM',
            infoUrl: PEDIDOS_REGIONES_URL,
            quoteLabel: null,
            quoteUrl: null,
            factsSummary: 'Nuestra base operativa está en Santiago (RM), pero evaluamos *pedidos especiales en regiones y parcelas fuera de la RM* (residencias a medida, casas en costa o pendiente y conjuntos de cabañas tipo tiny house), sujeto a factibilidad y programación de obra. La primera visita técnica fuera de la RM es pagada: desde *$150.000* diagnóstico inicial en regiones cercanas (ej. V y VI Región) o *6 a 8 UF* con Ingeniero Civil Calculista (sin IVA con boleta de honorarios; +19% IVA con factura). El presupuesto a suma alzada integra traslados, peajes, camión, combustible, viáticos o estadía cuando no es viable ida y vuelta diaria, instalación de faenas y obras externas de parcela (fosa séptica SEREMI, empalmes APR/pozo y pendiente).'
        };
    }

    // 3. Casa Habitable / Nivel Básico Llave en Mano
    if (/\b(habitable|sin\s+terminaciones|obra\s+gruesa|ceramica\s+nacional|nivel\s+basico|terminaciones\s+basicas)\b/.test(norm)) {
        return {
            topicId: 'casa_habitable',
            infoLabel: 'Comparativa Casa Llave en Mano vs. Casa Habitable',
            infoUrl: CASA_HABITABLE_INFO_URL,
            quoteLabel: 'Cotizador Casa Habitable',
            quoteUrl: CASA_HABITABLE_COTIZADOR_URL,
            factsSummary: 'La modalidad *Casa Habitable (sin terminaciones finas, solo piso cerámica nacional, -4 UF/m²)* aplica exclusivamente a *Casa Nueva* en *Acero Galvanizado* (15 UF/m² 1 piso | 18 UF/m² 2+) o *Panel SIP* (17 UF/m² 1 piso | 20 UF/m² 2+ +IVA; no aplica a Albañilería). Incluye estructura calculada, aislación térmica obligatoria, redes certificadas, baño con puerta y cocina básicos operativos y cerámica nacional; excluye muebles, closets y pinturas decorativas. Es aprobable ante la DOM si se declara desde el Permiso de Edificación inicial (ideal con recursos propios). El *Nivel Básico Llave en Mano* mantiene la tarifa estándar (19/21/25 UF/m²) con pintura blanca general y color a elección solo en dormitorio principal y comedor/sala.'
        };
    }

    // 4. Comparativa Suma Alzada vs. Solo Mano de Obra
    if (/\b(solo\s+mano\s+de\s+obra|mano\s+de\s+obra|suma\s+alzada|comparativa|maestro\s+vs\s+constructora|tipos?\s+de\s+contrato|contrato)\b/.test(norm)) {
        return {
            topicId: 'comparativa_contrato',
            infoLabel: 'Comparativa Suma Alzada vs. Solo Mano de Obra',
            infoUrl: COMPARATIVA_CONTRATO_URL,
            quoteLabel: 'Cotizador Oficial',
            quoteUrl: COTIZADOR_URL,
            factsSummary: 'Con *contrato a suma alzada* tienes precio cerrado por itemizado, compras/logística, prevención de riesgos, gestión DOM/SEC y garantía legal *Art. 18 LGUC* (hasta 10 años en estructura, 5 instalaciones, 3 terminaciones). En *solo mano de obra*, aunque parece más barato al inicio, el propietario asume errores de cubicación y mermas, fletes extra, riesgo de abandono con anticipos y garantía dividida entre materiales y ejecución.'
        };
    }

    // 5. Guías DOM / Permisos / Recepción Final
    if (/\b(guia|checklist|requisitos|papeles|documentos|descargar|pdf|tramite|regulariz|dom|permiso|edificacion|recepcion|municipal|carpeta)\b/.test(norm)) {
        return {
            topicId: 'guias_dom',
            infoLabel: 'Guías Técnicas DOM Gratuitas en PDF',
            infoUrl: GUIAS_PORTAL_URL,
            quoteLabel: 'Cotizador Oficial',
            quoteUrl: COTIZADOR_URL,
            factsSummary: 'Tenemos 2 *Guías Técnicas DOM gratuitas en PDF*: la Guía Práctica del Permiso de Edificación en la RM y el Checklist de Recepción Final Definitiva (documentos, plazos y errores habituales). En Casas Nuevas y Ampliaciones, etapa *Idea* (+8%) y *Planos* (-3%) cubren el ciclo completo hasta el *Certificado de Recepción Final Definitiva* sobre lo ejecutado por Cuatropuntas; con permiso aprobado o arquitecto propio (-6%) aplica solo ejecución con carpeta técnica del constructor.'
        };
    }

    // 6. Subsidio MINVU (solo si no niega tener subsidio)
    const deniesSubsidio = /\b(no\s+tengo\s+subsidio|sin\s+subsidio|no\s+cuento\s+con\s+subsidio|no\s+postulo)\b/.test(norm);
    if (!deniesSubsidio && /\b(subsidio|ds1|ds49|minvu|serviu)\b/.test(norm)) {
        return {
            topicId: 'subsidio_minvu',
            infoLabel: 'Subsidio MINVU en Sitio Propio (DS1 / DS49)',
            infoUrl: SUBSIDIO_URL,
            quoteLabel: 'Formulario Subsidio MINVU',
            quoteUrl: SUBSIDIO_CONTACTO_URL,
            factsSummary: 'Ejecutamos obras de *Construcción en Sitio Propio (DS1 y DS49)* únicamente cuando ya tienes *subsidio adjudicado vigente y terreno propio inscrito en la RM*. No gestionamos postulaciones iniciales ni búsqueda de terreno.'
        };
    }

    // 7. Quinchos y Terrazas
    if (/\b(quincho|quinchos|terraza|terrazas|parrilla|asador)\b/.test(norm)) {
        return {
            topicId: 'quincho',
            infoLabel: 'Quinchos y Terrazas de Alto Estándar',
            infoUrl: QUINCHOS_URL,
            quoteLabel: 'Cotizador de Quinchos y Terrazas',
            quoteUrl: QUINCHOS_COTIZADOR_URL,
            factsSummary: 'Los *quinchos y terrazas* parten desde *12 UF/m² +IVA* (Madera o Acero Galvanizado) y *15 UF/m² +IVA* (Albañilería / Acero Estructural; no se ofrece Panel SIP en quinchos). El alcance base incluye techumbre/cobertizo, radier afinado, parrilla refractaria en obra con mecanismo elevable y manivela frontal, campana con tiraje y mesón básico; empalmes sanitarios (agua/desagüe), canalización eléctrica, muebles cerrados y cubiertas de piedra se cubican en visita técnica. Plazo referencial: 1 a 2 meses.'
        };
    }

    // 8. Remodelaciones, Baños y Cocinas
    if (/\b(remodela|bano|banos|cocina|cocinas|ampliar\s+cocina|renovar)\b/.test(norm)) {
        return {
            topicId: 'remodelacion',
            infoLabel: 'Remodelaciones Integrales, Baños y Cocinas',
            infoUrl: REMODELACIONES_URL,
            quoteLabel: 'Cotizador de Remodelaciones',
            quoteUrl: REMODELACIONES_COTIZADOR_URL,
            factsSummary: 'En *remodelaciones integrales (>25 m²)* partimos desde *11 UF/m² +IVA* (ligera en Acero Galvanizado) y *13 UF/m² +IVA* (sólida en Albañilería). Los recintos húmedos pequeños no se cotizan por m² lineal por densidad de instalaciones e impermeabilización: *Baño Completo 65 a 95 UF +IVA* y *Cocina Integral 90 a 160 UF +IVA*.'
        };
    }

    // 9. Segundos Pisos y Ampliaciones
    if (/\b(segundo\s*piso|2do\s*piso|2°\s*piso|ampliacion|ampliar|sobreelevacion|extension)\b/.test(norm)) {
        return {
            topicId: 'segundo_piso',
            infoLabel: 'Segundos Pisos y Ampliaciones',
            infoUrl: SEGUNDOS_PISOS_URL,
            quoteLabel: 'Cotizador de Segundos Pisos y Ampliaciones',
            quoteUrl: SEGUNDOS_PISOS_COTIZADOR_URL,
            factsSummary: 'Los *segundos pisos y ampliaciones* parten desde *22 UF/m²* (Acero Galvanizado), *24 UF/m²* (Panel SIP) y *27 UF/m²* (Albañilería), valores netos +IVA. Usamos cálculo estructural validado para no sobrecargar el primer piso y montaje rápido en seco con faena limpia planificada para minimizar impacto en tu rutina diaria. Plazo referencial de obra: 2 a 4 meses.'
        };
    }

    // 10. Casa Nueva / Prefabricadas vs In Situ / Plazos / Formas de Pago / Parcelas RM
    if (/\b(casa\s+nueva|construir\s+(?:una\s+)?casa|prefabricad|casa\s+piloto|in\s+situ|formas?\s+de\s+pago|credito|financiamiento|cuanto\s+demora|plazo|plazos|parcela|fosa\s+septica)\b/.test(norm)) {
        return {
            topicId: 'casa_nueva',
            infoLabel: 'Casas Nuevas Llave en Mano (100% In Situ)',
            infoUrl: CASAS_NUEVAS_URL,
            quoteLabel: 'Cotizador de Casas Nuevas',
            quoteUrl: CASAS_NUEVAS_COTIZADOR_URL,
            factsSummary: 'Construimos *100% in situ y a medida* (no vendemos casas prefabricadas modulares con grúa ni operamos con casa piloto). *Casas Nuevas 1 piso (+IVA):* Acero Galvanizado *19 UF/m²*, Panel SIP *21 UF/m²*, Albañilería *25 UF/m²* (y *Casa Habitable* desde 15/17 UF/m²). Diseño e ingeniería: ~2 a 4 semanas; obra: ~3 a 5 meses (DOM sujeta a cada municipio). Formas de pago: Contrato a Suma Alzada con Estados de Pago por avance verificable usando recursos propios, crédito bancario o subsidio adjudicado (*no otorgamos crédito directo*). En parcelas rurales, fosa séptica, empalmes y pendiente se cubican aparte.'
        };
    }

    // 11. Precios / Materiales / Estándar Térmico
    if (/\b(precio|precios|valor|valores|cuanto\s+cuesta|cuanto\s+sale|tarifa|tarifas|m2|uf|acero|galvanizado|steel|sip|albanileria|termopanel|aislacion|termic|eifs|material)\b/.test(norm)) {
        return {
            topicId: 'precios',
            infoLabel: 'Precios, Materiales y Estándares Térmicos',
            infoUrl: PRECIOS_URL,
            quoteLabel: 'Cotizador Oficial',
            quoteUrl: COTIZADOR_URL,
            factsSummary: 'Tarifas base referenciales *netas +IVA (RM)*: Casas Nuevas desde *19/21/25 UF/m²* (Casa Habitable *15/17 UF/m²* en 1 piso), Segundos Pisos/Ampliaciones *22/24/27 UF/m²*, Quinchos *12/15 UF/m²*, Remodelaciones >25 m² *11/13 UF/m²* (baño *65–95 UF*, cocina *90–160 UF*) y Espacios Deportivos desde *1,2 UF/m²*. En viviendas ofrecemos 3 niveles de confort térmico: Base Normativo (desde 19 UF/m²), Confort & Eficiencia con DVH (22–24 UF/m²) y Premium/EIFS (26–29 UF/m²).'
        };
    }

    // 12. Políticas y Garantías
    if (/\b(garantia|garantias|politica|politicas|termino|terminos|condicion|condiciones|lguc|posventa)\b/.test(norm)) {
        return {
            topicId: 'politicas',
            infoLabel: 'Políticas, Términos y Garantías',
            infoUrl: POLITICAS_URL,
            quoteLabel: 'Cotizador Oficial',
            quoteUrl: COTIZADOR_URL,
            factsSummary: 'Trabajamos con *contrato a suma alzada* e itemizado detallado, respaldado por garantías legales *Art. 18 de la LGUC*: *10 años* en estructura soportante, *5 años* en instalaciones y *3 años* en terminaciones.'
        };
    }

    // 13. Fallback general
    return {
        topicId: 'general',
        infoLabel: 'Precios y Servicios Oficiales',
        infoUrl: PRECIOS_URL,
        quoteLabel: 'Cotizador Oficial',
        quoteUrl: COTIZADOR_URL,
        factsSummary: 'En Constructora Cuatropuntas ejecutamos proyectos llave en mano a *suma alzada* en la RM (netos +IVA): Casas Nuevas desde *19 UF/m²* (Casa Habitable *15 UF/m²*), Segundos Pisos/Ampliaciones desde *22 UF/m²*, Quinchos desde *12 UF/m²*, Remodelaciones desde *11 UF/m²* (baños 65–95 UF, cocinas 90–160 UF) y Espacios Deportivos desde *1,2 UF/m²*, además de *pedidos especiales en regiones* fuera de la RM.'
    };
}

/**
 * Recupera contexto dinámico relevante (artículos del blog, guías DOM y notas de alcance)
 * a partir de la consulta del usuario. Operación local en memoria (0 ms de red).
 * @param {string} userQuery
 * @param {number} maxArticles
 * @returns {{ articles: Array<Object>, guides: Array<Object>, scopeNotes: Array<string>, destination: Object, promptContext: string }}
 */
function retrieveRelevantContext(userQuery, maxArticles = 2) {
    const queryNorm = normalizeText(userQuery);
    const destination = resolveDestinationAndKnowledge(userQuery);
    const tokens = queryNorm
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !STOPWORDS.has(t));

    const posts = loadBlogPosts();
    const scoredPosts = posts.map((post) => {
        const titleNorm = normalizeText(post.title);
        const excerptNorm = normalizeText(post.excerpt);
        const catNorm = normalizeText(post.category);
        const tagsNorm = normalizeText((post.tags || []).join(' '));
        let score = 0;

        for (const tok of tokens) {
            if (titleNorm.includes(tok)) score += 4;
            if (tagsNorm.includes(tok)) score += 3;
            if (catNorm.includes(tok)) score += 2;
            if (excerptNorm.includes(tok)) score += 1;
        }

        return { post, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxArticles);

    const articles = scoredPosts.map(({ post }) => ({
        id: post.id,
        slug: post.slug,
        title: post.title,
        category: post.category,
        excerpt: post.excerpt,
        url: `https://www.cuatropuntas.com/blog/posts/${post.slug}`
    }));

    const isDomQuery = /\b(dom|permiso|edificacion|recepcion|municipal|regulariz|carpeta|cip|sec|planos|checklist|guia|pdf)\b/.test(queryNorm);
    const allGuides = getLeadMagnetGuides();
    const guides = isDomQuery ? allGuides : [];

    const scopeNotes = [];
    if (/\b(quincho|terraza|parrilla|asador)\b/.test(queryNorm)) {
        scopeNotes.push('Quincho base incluye cobertizo/techumbre, radier afinado, parrilla refractaria en obra con manivela elevable, campana con tiraje y mesón lateral básico; excluye redes sanitarias, canalización eléctrica y muebles cerrados bajo mesón.');
    }
    if (/\b(bano|baño|cocina|remodel)\b/.test(queryNorm)) {
        scopeNotes.push('Baño Completo (65-95 UF +IVA) y Cocina Integral (90-160 UF +IVA) no se cotizan por m² lineal por densidad de redes sanitarias y eléctricas.');
    }
    if (isSportsQuery(queryNorm)) {
        scopeNotes.push(`Recintos Deportivos (RM, +IVA): Multicanchas (Renovación 1,2–2,2 | Obra Nueva 2,8–4,5 UF/m²), Fútbol 7/Futsal (1,5–2,3 | 2,5–4,0), Tenis (1,3–2,2 | 3,2–4,8), Camarines (15–24 | 22–35), Gimnasio solo obra civil sin máquinas (8–15 | 16–26 UF/m²). Renovación excluye reparación de losas fracturadas, hundimientos de sub-base y drenaje oculto. Cotizador deportivo: ${COTIZADOR_DEPORTIVO_URL}`);
    }
    if (isDomQuery) {
        scopeNotes.push(`Guías técnicas DOM gratuitas disponibles para descarga con email en ${GUIAS_PORTAL_URL}`);
    }

    const lines = [
        'Destino web recomendado para esta consulta:',
        `- Página / sección informativa: ${destination.infoLabel} (${destination.infoUrl})`,
        `- Formulario de cotización exacto: ${destination.quoteUrl || 'Evaluación directa en este chat (sin derivar a cotizador RM)'}`,
        `- Datos clave verificados (SSOT): ${destination.factsSummary}`
    ];
    if (articles.length > 0) {
        lines.push('Artículos técnicos del blog relacionados:');
        for (const a of articles) {
            lines.push(`- "${a.title}" (${a.url}): ${a.excerpt}`);
        }
    }
    if (guides.length > 0) {
        lines.push(`Guías PDF DOM gratuitas (descarga vía Email-Gate en ${GUIAS_PORTAL_URL}):`);
        for (const g of guides) {
            lines.push(`- ${g.title} (${g.downloadUrl})`);
        }
    }
    if (scopeNotes.length > 0) {
        lines.push('Notas técnicas aplicables:');
        for (const n of scopeNotes) {
            lines.push(`- ${n}`);
        }
    }

    return {
        articles,
        guides,
        scopeNotes,
        destination,
        promptContext: lines.join('\n')
    };
}

/**
 * Extrae parámetros de proyecto desde texto libre del usuario.
 * @param {string} rawText
 * @returns {Object}
 */
function parseProjectParamsFromText(rawText) {
    const text = String(rawText || '');
    const norm = normalizeText(text);

    const areaMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros?\s*cuadrados?|mts2?)/i);
    const area = areaMatch ? parseFloat(areaMatch[1].replace(',', '.')) : 0;

    let tipo = 'Casa Nueva';
    if (/\b(quincho|terraza|asador|parrilla)\b/.test(norm)) {
        tipo = 'Quincho';
    } else if (/\b(remodela|bano|cocina)\b/.test(norm)) {
        tipo = 'Remodelacion';
    } else if (/\b(segundo\s*piso|2do\s*piso|2°\s*piso|ampliacion|ampliar|sobreelevacion)\b/.test(norm)) {
        tipo = 'Ampliacion';
    }

    const pisos = /\b(segundo\s*piso|2do\s*piso|2°\s*piso|2\s*pisos|dos\s*pisos)\b/.test(norm) ? 2 : 1;

    let sistema = 'AceroGalvanizado';
    if (/\b(sip|panel)\b/.test(norm)) {
        sistema = 'SIP';
    } else if (/\b(albanileria|ladrillo|hormigon|solida|solido)\b/.test(norm)) {
        sistema = 'Albanileria';
    } else if (/\bmixt[oa]\b/.test(norm)) {
        sistema = 'Mixto';
    }

    let permisos = 'Idea';
    if (/\b(permiso\s*(?:dom\s*)?aprobado|ya\s*tengo\s*permiso|con\s*permiso\s*municipal)\b/.test(norm)) {
        permisos = 'PermisoAprobado';
    } else if (/\b(arquitecto\s*propio|tengo\s*arquitecto)\b/.test(norm)) {
        permisos = 'ArquitectoPropio';
    } else if (/\b(tengo\s*(?:los\s*)?planos|con\s*planos|planos\s*listos)\b/.test(norm)) {
        permisos = 'Planos';
    }

    let comuna = '';
    for (const candidate of RM_COMUNAS_LOOKUP) {
        const candNorm = normalizeText(candidate);
        if (norm.includes(candNorm)) {
            comuna = candidate;
            break;
        }
    }

    let espacios_remodelar = '';
    if (tipo === 'Remodelacion') {
        const parts = [];
        if (/\bbano\b/.test(norm)) parts.push('Baño');
        if (/\bcocina\b/.test(norm)) parts.push('Cocina');
        if (/\b(living|comedor|dormitorio|pieza|casa|departamento|depto)\b/.test(norm)) parts.push('Recintos secos');
        espacios_remodelar = parts.join(' y ');
    }

    let terminaciones = 'Estandar';
    if (
        tipo === 'Casa Nueva' &&
        (sistema === 'AceroGalvanizado' || sistema === 'SIP') &&
        /\b(habitable|sin\s+terminaciones|obra\s+gruesa(?:\s+habitable)?)\b/.test(norm)
    ) {
        terminaciones = 'Habitable';
    } else if (/\bpremium\b/.test(norm)) {
        terminaciones = 'Premium';
    } else if (/\bbasic[oa]\b/.test(norm)) {
        terminaciones = 'Basico';
    }

    return { tipo, sistema, area, pisos, terminaciones, comuna, permisos, espacios_remodelar };
}

function parseSportsParamsFromText(rawText) {
    const norm = normalizeText(rawText);
    const areaMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros?\s*cuadrados?|mts2?)/i);
    const area = areaMatch ? parseFloat(areaMatch[1].replace(',', '.')) : 0;

    let tipoDeportivo = 'Multicancha';
    if (/\btenis\b/.test(norm)) {
        tipoDeportivo = 'Tenis';
    } else if (/\b(futbol\s*7|futsal|baby\s*futbol|pasto\s+sintetico)\b/.test(norm)) {
        tipoDeportivo = 'Futbol7_Futsal';
    } else if (/\b(camarin|camarines|vestuario|vestuarios)\b/.test(norm)) {
        tipoDeportivo = 'Camarines';
    } else if (/\b(gimnasio|gimnasios|galpon\s+deportivo)\b/.test(norm)) {
        tipoDeportivo = 'Recinto_Gimnasio';
    }

    const alcanceObra = /\b(renov|repint|demarca|mantenc|cambio\s+de\s+carpeta|sobre\s+losa|losa\s+existente|galpon\s+existente|habilit)\b/.test(norm)
        ? 'RenovacionExistente'
        : 'ObraNueva';

    let estandarDeportivo = Object.keys(SPORTS_CATALOG[tipoDeportivo].estandares)[0];
    if (tipoDeportivo === 'Multicancha') {
        estandarDeportivo = /\basfalto\b/.test(norm) ? 'Asfalto_Deportivo' : 'Hormigon_Acrilico';
    } else if (tipoDeportivo === 'Futbol7_Futsal') {
        estandarDeportivo = /\b(carpeta|futsal|radier|acrilic|modular)\b/.test(norm) ? 'Carpeta_Futsal' : 'PastoSintetico_50mm';
    } else if (tipoDeportivo === 'Tenis') {
        if (/\b(arcilla|maicillo|ladrillo)\b/.test(norm)) estandarDeportivo = 'Arcilla_Tenis';
        else if (/\b(pasto|sintetic)\b/.test(norm)) estandarDeportivo = 'Pasto_Sintetico_Tenis';
        else estandarDeportivo = 'Dura_Acrilica';
    } else if (tipoDeportivo === 'Camarines') {
        estandarDeportivo = /\b(comercial|porcelanato|fenolic|albanileria|hormigon)\b/.test(norm) ? 'Comercial' : 'Funcional';
    } else if (tipoDeportivo === 'Recinto_Gimnasio') {
        estandarDeportivo = /\b(aislad|sandwich|termic|acustic|intermedi)\b/.test(norm) ? 'Intermedio_Aislado' : 'Basico_Estructura';
    }

    let permisos = 'Idea';
    if (/\b(permiso\s*(?:dom\s*)?aprobado|ya\s*tengo\s*permiso|con\s*permiso\s*municipal)\b/.test(norm)) {
        permisos = 'PermisoAprobado';
    } else if (/\b(arquitecto\s*propio|tengo\s*arquitecto)\b/.test(norm)) {
        permisos = 'ArquitectoPropio';
    } else if (/\b(tengo\s*(?:los\s*)?planos|con\s*planos|planos\s*listos)\b/.test(norm)) {
        permisos = 'Planos';
    }

    let comuna = '';
    for (const candidate of RM_COMUNAS_LOOKUP) {
        if (norm.includes(normalizeText(candidate))) {
            comuna = candidate;
            break;
        }
    }

    const isCancha = tipoDeportivo === 'Multicancha' || tipoDeportivo === 'Futbol7_Futsal' || tipoDeportivo === 'Tenis';
    const iluminacionLed = isCancha && /\b(led|iluminacion|luminaria|focos|torres)\b/.test(norm);
    const cierreAlto = isCancha && /\b(malla\s*alta|cierre\s*alto|cerco\s*alto|cierre\s*reforzado)\b/.test(norm);

    return { tipoDeportivo, estandarDeportivo, alcanceObra, area, comuna, permisos, iluminacionLed, cierreAlto };
}

/**
 * Tool Interna Segura: ejecuta calculateQuote() de api/quote.js (residencial) o
 * calcularPresupuestoDeportivo() (deportivo) y retorna el rango referencial neto (+IVA)
 * SIN exponer multiplicadores internos ni anillos.
 * @param {string|Object} input
 * @returns {Object}
 */
function executeParametricQuoteTool(input) {
    const rawText = typeof input === 'string'
        ? input
        : (input && typeof input === 'object' ? (input.text || '') : '');
    const isSports = (input && typeof input === 'object' && input.vertical === 'deportivo') || isSportsQuery(rawText);

    if (isSports) {
        const spParsed = parseSportsParamsFromText(rawText);
        const sp = (input && typeof input === 'object') ? { ...spParsed, ...input } : spParsed;
        const cfg = SPORTS_CATALOG[sp.tipoDeportivo] || SPORTS_CATALOG.Multicancha;
        const areaNum = parseFloat(sp.area) || 0;

        if (!Number.isFinite(areaNum) || areaNum < cfg.minArea || areaNum > cfg.maxArea) {
            return {
                calculated: false,
                vertical: 'deportivo',
                reason: 'SPORTS_NEEDS_PARAMETERS',
                cotizadorUrl: COTIZADOR_DEPORTIVO_URL
            };
        }

        const q = calcularPresupuestoDeportivo({
            tipoDeportivo: sp.tipoDeportivo,
            estandarDeportivo: sp.estandarDeportivo,
            alcanceObra: sp.alcanceObra,
            area: areaNum,
            comuna: sp.comuna || '',
            permisos: sp.permisos || 'Idea',
            iluminacionLed: Boolean(sp.iluminacionLed),
            cierreAlto: Boolean(sp.cierreAlto),
            terrenoComplejo: false
        });

        return {
            calculated: true,
            vertical: 'deportivo',
            tipoComercial: q.tipoComercial,
            sistemaComercial: q.estandarComercial,
            proyectoResumen: q.proyectoResumen,
            areaNum: q.areaNum,
            comunaHuman: sp.comuna ? q.comunaHuman : 'Región Metropolitana (referencia base)',
            minUF: q.minUF,
            maxUF: q.maxUF,
            minUF_raw: q.ufMin,
            maxUF_raw: q.ufMax,
            permisosLabel: q.permisosData.label,
            gestionPdf: q.permisosData.gestionPdf,
            notasAlcance: q.exclusiones || [],
            notaTerritorial: q.factorComuna > 1
                ? 'Los valores del presupuesto son estimativos y calculados en base al tipo de obra, características del suelo y ubicación en la Región Metropolitana.'
                : 'Valores estimativos netos (+IVA) sujetos a verificación en visita técnica en terreno.',
            cotizadorUrl: COTIZADOR_DEPORTIVO_URL
        };
    }

    const params = typeof input === 'string'
        ? parseProjectParamsFromText(input)
        : (input && typeof input === 'object' ? {
            ...parseProjectParamsFromText(input.text || ''),
            ...input
        } : {});

    const areaNum = parseFloat(params.area) || 0;
    const isRemod = String(params.tipo || '').toLowerCase().includes('remodela');
    const minArea = isRemod ? 3 : 10;

    if (areaNum < minArea || areaNum > 5000) {
        return {
            calculated: false,
            reason: 'INSUFFICIENT_AREA_PARAMETERS',
            cotizadorUrl: COTIZADOR_URL
        };
    }

    const quote = calculateQuote({
        tipo: params.tipo || 'Casa Nueva',
        sistema: params.sistema || 'AceroGalvanizado',
        area: areaNum,
        pisos: params.pisos || 1,
        terminaciones: params.terminaciones || 'Estandar',
        comuna: params.comuna || '',
        permisos: params.permisos || 'Idea',
        espacios_remodelar: params.espacios_remodelar || ''
    });

    const permisosData = quote.permisosData || getPermisosData(params.permisos || 'Idea', params.tipo || 'Casa Nueva');
    const commercial = quote.commercial || resolveCommercialLabels(params);

    const isHabitableQuote = params.tipo === 'Casa Nueva'
        && (params.terminaciones === 'Habitable')
        && (params.sistema === 'AceroGalvanizado' || params.sistema === 'SIP');
    const tipoLower = String(params.tipo || 'Casa Nueva').toLowerCase();
    let infoUrl = CASAS_NUEVAS_URL;
    let cotizadorUrl = CASAS_NUEVAS_COTIZADOR_URL;
    if (tipoLower.includes('quincho')) {
        infoUrl = QUINCHOS_URL;
        cotizadorUrl = QUINCHOS_COTIZADOR_URL;
    } else if (tipoLower.includes('remodela')) {
        infoUrl = REMODELACIONES_URL;
        cotizadorUrl = REMODELACIONES_COTIZADOR_URL;
    } else if (tipoLower.includes('amplia') || tipoLower.includes('segundo')) {
        infoUrl = SEGUNDOS_PISOS_URL;
        cotizadorUrl = SEGUNDOS_PISOS_COTIZADOR_URL;
    } else if (isHabitableQuote) {
        infoUrl = CASA_HABITABLE_INFO_URL;
        cotizadorUrl = CASA_HABITABLE_COTIZADOR_URL;
    }

    return {
        calculated: true,
        tipoComercial: commercial.tipoComercial,
        sistemaComercial: commercial.sistemaComercial,
        proyectoResumen: commercial.proyectoResumen,
        areaNum: quote.areaNum,
        comunaHuman: params.comuna ? quote.comunaHuman : 'Región Metropolitana (referencia base)',
        minUF: quote.minUF,
        maxUF: quote.maxUF,
        minUF_raw: quote.minUF_raw,
        maxUF_raw: quote.maxUF_raw,
        permisosLabel: permisosData.label,
        gestionPdf: permisosData.gestionPdf,
        notasAlcance: quote.notasAlcance || [],
        notaTerritorial: quote.factorComuna > 1
            ? 'Los valores del presupuesto son estimativos y calculados en base al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago.'
            : 'Valores estimativos netos (+IVA) sujetos a evaluación técnica en terreno.',
        infoUrl,
        cotizadorUrl
    };
}

module.exports = {
    loadBlogPosts,
    clearKnowledgeCache,
    getLeadMagnetGuides,
    retrieveRelevantContext,
    parseProjectParamsFromText,
    parseSportsParamsFromText,
    isSportsQuery,
    executeParametricQuoteTool,
    resolveDestinationAndKnowledge,
    OUTSIDE_RM_REGEX,
    NO_LAND_REGEX,
    GUIAS_PORTAL_URL,
    COTIZADOR_URL,
    PRECIOS_URL,
    COMPARATIVA_CONTRATO_URL,
    POLITICAS_URL,
    SUBSIDIO_URL,
    SUBSIDIO_CONTACTO_URL,
    CASAS_NUEVAS_URL,
    CASAS_NUEVAS_COTIZADOR_URL,
    CASA_HABITABLE_INFO_URL,
    CASA_HABITABLE_COTIZADOR_URL,
    PEDIDOS_REGIONES_URL,
    SEGUNDOS_PISOS_URL,
    SEGUNDOS_PISOS_COTIZADOR_URL,
    QUINCHOS_URL,
    QUINCHOS_COTIZADOR_URL,
    REMODELACIONES_URL,
    REMODELACIONES_COTIZADOR_URL,
    DEPORTIVOS_INFO_URL,
    COTIZADOR_DEPORTIVO_URL
};

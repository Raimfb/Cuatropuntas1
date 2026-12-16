/**
 * lib/quote-shared.js
 *
 * Utilidades compartidas entre el motor residencial (api/quote.js) y el motor
 * deportivo (lib/sports-quote-engine.js) para evitar dependencias circulares CommonJS.
 */

const { sanitizeLeadNotes } = require('./drive-storage');

// Redacta datos de contacto en observaciones destinadas al PDF (Spec 020/022: sin WhatsApp ni teléfonos)
function sanitizeNotesForPdf(raw) {
    return sanitizeLeadNotes(raw, 160)
        .replace(/(?:\+?56\s*9|\b569)\s*\d{4}\s*\d{4}\b/g, '[teléfono omitido]')
        .replace(/(?:https?:\/\/|wa\.me\/)\S+/gi, '[enlace omitido]')
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo omitido]')
        .replace(/\s+/g, ' ')
        .trim();
}

// Sanitiza cadenas enviadas a Google Sheets / persistencia (anti-formula injection)
function sanitizeSheetText(raw, maxLen = 120) {
    if (raw === undefined || raw === null) return '';
    return String(raw)
        .replace(/[\x00-\x1F\x7F]/g, ' ')
        .replace(/^[\s=+\-@]+/, '')
        .trim()
        .slice(0, maxLen);
}

const ATTRIBUTION_KEYS = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'gclid',
    'fbclid'
];

// Extrae y sanitiza parámetros de atribución de pauta desde payload plano o body.attribution
function extractSanitizedAttribution(body = {}) {
    const src = (body && typeof body === 'object') ? body : {};
    const nested = (src.attribution && typeof src.attribution === 'object') ? src.attribution : {};
    const out = {};
    for (const key of ATTRIBUTION_KEYS) {
        const rawVal = src[key] !== undefined ? src[key] : nested[key];
        out[key] = sanitizeSheetText(rawVal, 120);
    }
    return out;
}

// Mapeo legible de comunas para presentación ejecutiva
function getComunaLabel(comunaVal) {
    if (!comunaVal) return 'Región Metropolitana';
    if (comunaVal === 'Tier1') return 'Sector Oriente, RM';
    if (comunaVal.startsWith('Tier')) return 'Región Metropolitana';
    if (comunaVal.includes('RM') || comunaVal.includes('Metropolitana')) return comunaVal;
    return `${comunaVal}, RM`;
}

// Mapeo y factores para Estado de Planos y Permisos DOM (Contextualizado según tipología residencial)
function getPermisosData(permisosKey, tipo = '') {
    const normTipo = String(tipo || '').toLowerCase();
    const isQuincho = normTipo.includes('quincho');
    const isRemodelacion = normTipo.includes('remodela');

    switch (permisosKey) {
        case 'PermisoAprobado':
            return {
                label: 'Permiso de Edificación DOM Aprobado (Solo ejecución de obra)',
                factor: 0.94, // ~6% de descuento técnico por expediente aprobado
                adminBadge: 'PERMISO DOM APROBADO (Listo para inicio inmediato)',
                badgeShort: 'Permiso DOM Listo',
                badgePdf: 'Permiso DOM Aprobado',
                gestionPdf: 'Solo Obra (Patrocinio Externo)',
                step4Pdf: 'Entrega de carpeta técnica del constructor (Libro de Obras, calidad y SEC).',
                notePdf: 'Modalidad solo ejecución de obra con Permiso DOM aprobado. Cuatropuntas entrega carpeta técnica del constructor; la Recepción Final queda bajo el patrocinante externo.'
            };
        case 'ArquitectoPropio':
            return {
                label: 'Arquitecto propio a cargo de la DOM (Solo ejecución de obra)',
                factor: 0.94, // ~6% de descuento técnico por gestión externa
                adminBadge: 'ARQUITECTO PROPIO (Solo requiere Construcción)',
                badgeShort: 'Arq. Propio',
                badgePdf: 'Arq. Propio (Solo Obra)',
                gestionPdf: 'Solo Obra (Arq. Externo)',
                step4Pdf: 'Entrega de carpeta técnica del constructor bajo dirección del arquitecto propio.',
                notePdf: 'Modalidad solo ejecución material de obra bajo tu arquitecto patrocinante externo, con entrega de carpeta técnica del constructor para Recepción Final.'
            };
        case 'Planos':
            return {
                label: 'Planos de arquitectura listos (Cálculo y gestión DOM hasta Recepción Final Definitiva)',
                factor: 0.97, // ~3% de descuento técnico por diseño inicial
                adminBadge: 'PLANOS LISTOS (Falta cálculo y trámite DOM)',
                badgeShort: 'Con Planos',
                badgePdf: 'Planos Listos (DOM Comp.)',
                gestionPdf: 'DOM a Recepción Final*',
                step4Pdf: 'Gestión hasta Recepción Final Definitiva en obra contratada.',
                notePdf: 'Incluye ingeniería de cálculo y gestión DOM completa desde Permiso de Edificación hasta Certificado de Recepción Final Definitiva exclusivamente sobre la obra ejecutada por Cuatropuntas (derechos 1,5% MINVU y empalmes aparte; excluye obras anexas de terceros o preexistencias sin regularizar).'
            };
        case 'Idea':
        default:
            if (isQuincho || isRemodelacion) {
                return {
                    label: 'Evaluación de Factibilidad y Diseño en Terreno (Permiso municipal opcional según evaluación)',
                    factor: 1.00,
                    adminBadge: 'Evaluación de Factibilidad y Diseño en Terreno (Permiso municipal opcional según evaluación)',
                    badgeShort: 'Eval. en Terreno',
                    badgePdf: 'Eval. Terreno (DOM según caso)',
                    gestionPdf: 'Eval. DOM en Terreno',
                    step4Pdf: 'Entrega llave en mano de carpeta técnica y obra conforme.',
                    notePdf: 'Evaluación técnica en terreno para determinar factibilidad y pertinencia municipal según características del proyecto.'
                };
            }
            return {
                label: 'Proyecto desde cero (Diseño, cálculo y gestión DOM hasta Recepción Final Definitiva)',
                factor: 1.08, // +8% por diseño de arquitectura, cálculo estructural y tramitación DOM incluidos
                adminBadge: 'PROYECTO COMPLETO (Diseño + DOM + Construcción)',
                badgeShort: 'Desde Cero',
                badgePdf: 'Diseño + DOM + Obra',
                gestionPdf: 'DOM a Recepción Final*',
                step4Pdf: 'Gestión hasta Recepción Final Definitiva en obra contratada.',
                notePdf: 'Modalidad Llave en Mano Integral: incluye diseño, cálculo, obra y gestión DOM completa desde Permiso de Edificación hasta Certificado de Recepción Final Definitiva exclusivamente sobre lo ejecutado por Cuatropuntas (derechos 1,5% MINVU y empalmes aparte; excluye obras anexas no contratadas o preexistencias sin regularizar).'
            };
    }
}

// Factor logístico y de mercado por Anillos Territoriales RM (Spec 029.3)
const ANILLOS_RM = [
    { factor: 1.22, comunas: ['las condes', 'vitacura', 'lo barnechea', 'la reina', 'providencia'] }, // Anillo 5 — Sector Oriente (+22%)
    { factor: 1.18, comunas: ['colina', 'chicureo', 'piedra roja', 'chamisero'] },                   // Anillo 4 — Chicureo / Colina (+18%)
    { factor: 1.08, comunas: ['buin', 'paine', 'calera de tango', 'talagante', 'penaflor', 'isla de maipo', 'el monte', 'padre hurtado', 'melipilla', 'curacavi', 'lampa', 'tiltil'] }, // Anillo 3 — Cordón Lejano RM (+8%)
    { factor: 1.02, comunas: ['pirque'] }                                                             // Anillo 2 — Colindante Base Puente Alto (+2%)
];

function getFactorComuna(comunaVal) {
    if (!comunaVal) return 1.00;
    const name = String(comunaVal).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (name === 'tier1') return 1.22;
    const anillo = ANILLOS_RM.find(({ comunas }) => comunas.some(c => name.includes(c)));
    return anillo ? anillo.factor : 1.00; // Anillo 1 — Base Local (Puente Alto, La Florida) y Santiago Urbano (0%)
}

module.exports = {
    ANILLOS_RM,
    ATTRIBUTION_KEYS,
    getFactorComuna,
    getComunaLabel,
    getPermisosData,
    sanitizeNotesForPdf,
    sanitizeSheetText,
    extractSanitizedAttribution
};

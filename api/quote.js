const crypto = require('crypto');
const nodemailer = require('nodemailer');
const PDFDocument = require('pdfkit');
const { isBotSubmission } = require('./_botGuard');
const { generateQrMatrix } = require('./_qrMatrix');
const { setLeadState, flushLeadState, hydrateLeadState, normalizeEmail, syncEmailLeadByEmail, checkAndIncrementRateLimit, isActiveVisitState } = require('../lib/leads-state');
const { markBrevoLeadState } = require('../lib/brevo-client');
const {
    getFactorComuna,
    getComunaLabel,
    getPermisosData,
    sanitizeNotesForPdf,
    sanitizeSheetText,
    extractSanitizedAttribution
} = require('../lib/quote-shared');
const {
    isSportsQuotePayload,
    validarSolicitudDeportiva,
    calcularPresupuestoDeportivo,
    generateSportsPdfBuffer,
    buildSportsEmailData,
    buildSportsAdminEmailData,
    buildSportsAdminWhatsAppMessage
} = require('../lib/sports-quote-engine');
const {
    DRIVE_TIMEOUT_MS,
    DRIVE_BUDGET_MS,
    escapeHtml,
    buildQuoteFolderName,
    buildQuotePdfFileName,
    validateAttachmentMetadata,
    sanitizeLeadNotes,
    sanitizeHeaderValue,
    neutralizeWhatsAppText,
    formatReadableSize,
    isSafeDriveUrl,
    getDriveEngineMode,
    verifyDriveConfirmToken,
    listDriveFolderFiles,
    initDriveFolderAndPdf
} = require('../lib/drive-storage');

// Coherencia Total 1:1 (AGENTS.md §7): whitelist estricta de materialidades por categoría.
// Sin fallbacks silenciosos: una combinación fuera de matriz se rechaza con HTTP 400.
const MATERIALIDADES_POR_CATEGORIA = {
    'Casa Nueva': ['AceroGalvanizado', 'SIP', 'Albanileria'],
    'Ampliacion': ['AceroGalvanizado', 'SIP', 'Albanileria'],
    'Remodelacion': ['AceroGalvanizado', 'SIP', 'Albanileria'],
    'Quincho': ['Madera', 'AceroGalvanizado', 'Albanileria']
};

const ETIQUETA_MATERIALIDAD = {
    'AceroGalvanizado': 'Acero Galvanizado',
    'SIP': 'Panel SIP',
    'Albanileria': 'Albañilería',
    'Madera': 'Madera'
};

function normalizarMaterialidad(raw) {
    const key = String(raw || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\s_-]+/g, '');
    const alias = {
        acerogalvanizado: 'AceroGalvanizado',
        acerogalvanizadoestructural: 'AceroGalvanizado',
        steelframe: 'AceroGalvanizado',
        steelframing: 'AceroGalvanizado',
        metalcom: 'AceroGalvanizado',
        metalcon: 'AceroGalvanizado',
        sip: 'SIP',
        panelsip: 'SIP',
        albanileria: 'Albanileria',
        madera: 'Madera'
    };
    return alias[key] || '';
}

function validarMaterialidadPorCategoria(tipo, sistemaRaw) {
    const t = String(tipo || '').toLowerCase();
    const categoria = t.includes('quincho')
        ? 'Quincho'
        : t.includes('remodela')
            ? 'Remodelacion'
            : (t.includes('segundo') || t.includes('amplia'))
                ? 'Ampliacion'
                : 'Casa Nueva';

    const canonica = normalizarMaterialidad(sistemaRaw);
    const permitidas = MATERIALIDADES_POR_CATEGORIA[categoria];

    if (!canonica || !permitidas.includes(canonica)) {
        const etiquetaCategoria = categoria === 'Ampliacion' ? 'Ampliación / Segundo Piso' : categoria;
        const opciones = permitidas.map((m) => ETIQUETA_MATERIALIDAD[m]).join(', ');
        return {
            valida: false,
            categoria,
            error: `Materialidad no permitida para ${etiquetaCategoria}: "${String(sistemaRaw || '').slice(0, 40)}". Opciones válidas: ${opciones}.`
        };
    }

    return { valida: true, categoria, materialidad: canonica };
}

const ETIQUETA_TERMINACIONES = {
    'Habitable': 'Casa Habitable — Sin terminaciones finas (solo piso cerámica nacional)',
    'Basico': 'Básico Llave en Mano (pintura blanca; color solo en habitación principal y comedor/sala)',
    'Estandar': 'Estándar Llave en Mano',
    'Premium': 'Premium'
};

function normalizarTerminaciones(raw) {
    const key = String(raw || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\s_-]+/g, '');
    const alias = {
        habitable: 'Habitable',
        casahabitable: 'Habitable',
        obragruesahabitable: 'Habitable',
        sinterminaciones: 'Habitable',
        basico: 'Basico',
        estandar: 'Estandar',
        standard: 'Estandar',
        premium: 'Premium',
        altagama: 'Premium'
    };
    return alias[key] || '';
}

function validarTerminacionesPorCategoriaYSistema(tipo, sistemaCanonico, terminacionesRaw) {
    const t = String(tipo || '').toLowerCase();
    const categoria = t.includes('quincho')
        ? 'Quincho'
        : t.includes('remodela')
            ? 'Remodelacion'
            : (t.includes('segundo') || t.includes('amplia'))
                ? 'Ampliacion'
                : 'Casa Nueva';

    const termCanon = normalizarTerminaciones(terminacionesRaw);
    if (!termCanon) {
        return {
            valida: false,
            error: `Nivel de terminaciones no válido: "${String(terminacionesRaw || '').slice(0, 40)}". Opciones válidas: Habitable (solo Casa Nueva en Acero Galvanizado o Panel SIP), Basico, Estandar, Premium.`
        };
    }

    if (termCanon === 'Habitable') {
        const esSistemaPermitido = sistemaCanonico === 'AceroGalvanizado' || sistemaCanonico === 'SIP';
        if (categoria !== 'Casa Nueva' || !esSistemaPermitido) {
            return {
                valida: false,
                error: `La modalidad Casa Habitable (sin terminaciones finas) aplica exclusivamente a Casa Nueva en Acero Galvanizado o Panel SIP. No está disponible para ${categoria === 'Ampliacion' ? 'Ampliación / Segundo Piso' : categoria} ni para ${ETIQUETA_MATERIALIDAD[sistemaCanonico] || sistemaCanonico}.`
            };
        }
    }

    return { valida: true, terminaciones: termCanon };
}

/**
 * Traduce parámetros técnicos internos a nombres comerciales y formatos humanos de alta coherencia.
 * Spec 029 / EARS-029-01
 */
function resolveCommercialLabels({
    tipo = '',
    sistema = '',
    area = 0,
    pisos = 1,
    terminaciones = 'Estandar',
    permisos = 'Idea',
    espacios_remodelar = '',
    espacios = ''
} = {}) {
    const normTipo = String(tipo || '').toLowerCase();
    const isQuincho = normTipo.includes('quincho');
    const isRemodelacion = normTipo.includes('remodela');
    const isAmpliacion = normTipo.includes('segundo') || normTipo.includes('amplia');
    const isCasaNueva = !isQuincho && !isRemodelacion && !isAmpliacion;

    const areaNum = parseFloat(area) || 0;
    const pisosNum = parseInt(pisos) || 1;
    const recintos = (espacios_remodelar || espacios || '').trim();
    const sistemaNorm = normalizarMaterialidad(sistema) || sistema;
    const termNorm = normalizarTerminaciones(terminaciones) || terminaciones;
    const isCasaHabitable = isCasaNueva && termNorm === 'Habitable' && (sistemaNorm === 'AceroGalvanizado' || sistemaNorm === 'SIP');
    const terminacionesComercial = (isCasaNueva || isAmpliacion)
        ? (ETIQUETA_TERMINACIONES[termNorm] || terminaciones)
        : (termNorm === 'Basico' ? 'Básico' : termNorm === 'Estandar' ? 'Estándar' : termNorm === 'Premium' ? 'Premium' : terminaciones);
    const terminacionesPdfCorta = isCasaHabitable
        ? 'Habitable (Solo piso cerámica)'
        : (termNorm === 'Basico' && (isCasaNueva || isAmpliacion))
            ? 'Básico (Pintura blanca*)'
            : termNorm === 'Estandar'
                ? 'Estándar'
                : termNorm === 'Premium'
                    ? 'Premium'
                    : terminaciones;

    // 1. Nombre comercial de la tipología
    let tipoComercial = tipo || 'Casa Nueva';
    if (isQuincho) {
        tipoComercial = 'Quincho';
    } else if (isRemodelacion) {
        tipoComercial = 'Remodelación';
    } else if (isAmpliacion) {
        tipoComercial = 'Ampliación';
    } else if (isCasaNueva) {
        tipoComercial = 'Casa Nueva';
    }

    // 2. Traducción de sistema según tipología
    let sistemaComercial = sistema || 'Acero Galvanizado Estructural';
    if (isQuincho) {
        // Quinchos: Madera y Acero Galvanizado tarifan 12 UF/m²; Albañilería / Acero Estructural 15 UF/m².
        // La etiqueta debe ser literal a lo elegido por el lead (Coherencia Total 1:1, AGENTS.md §7).
        if (sistemaNorm === 'Madera') sistemaComercial = 'Madera';
        else if (sistemaNorm === 'AceroGalvanizado') sistemaComercial = 'Acero Galvanizado';
        else sistemaComercial = 'Albañilería / Acero Estructural';
    } else if (isRemodelacion) {
        if (sistemaNorm === 'AceroGalvanizado') sistemaComercial = 'Intervención en Tabiquería Liviana';
        else if (sistemaNorm === 'Albanileria') sistemaComercial = 'Intervención en Muros Sólidos / Albañilería';
        else if (sistemaNorm === 'SIP') sistemaComercial = 'Intervención Mixta';
    } else {
        // Casa Nueva o Ampliación
        if (sistemaNorm === 'AceroGalvanizado') sistemaComercial = 'Acero Galvanizado Estructural';
        else if (sistemaNorm === 'SIP') sistemaComercial = 'Panel SIP Termoacústico';
        else if (sistemaNorm === 'Albanileria') sistemaComercial = 'Albañilería Tradicional / Hormigón';
        else if (sistemaNorm === 'Mixto') sistemaComercial = 'Construcción Mixta';
    }

    // 3. Supresión de Pisos y Proyecto Resumen
    const noPisos = isQuincho || isRemodelacion;
    let pisosComercial = null;
    if (isAmpliacion) {
        pisosComercial = (pisosNum === 2) ? '2º Piso (Sobreelevación)' : '1º Piso (Extensión)';
    } else if (!noPisos) {
        pisosComercial = `${pisosNum} ${pisosNum > 1 ? 'pisos' : 'piso'}`;
    }

    let proyectoResumen = '';
    if (isQuincho) {
        proyectoResumen = `Quincho (${areaNum} m² · ${sistemaComercial})`;
    } else if (isRemodelacion) {
        if (recintos) {
            proyectoResumen = `Remodelación: ${recintos} (${areaNum} m² · ${sistemaComercial})`;
        } else {
            proyectoResumen = `Remodelación (${areaNum} m² · ${sistemaComercial})`;
        }
    } else if (isAmpliacion) {
        if (pisosNum === 2) {
            proyectoResumen = `Ampliación en 2º Piso / Sobreelevación (${areaNum} m² · ${sistemaComercial})`;
        } else {
            proyectoResumen = `Ampliación en 1º Piso (${areaNum} m² · ${sistemaComercial})`;
        }
    } else if (isCasaHabitable) {
        proyectoResumen = `Casa Nueva Habitable (${areaNum} m², ${pisosComercial}, ${sistemaComercial})`;
    } else {
        proyectoResumen = `Casa Nueva (${areaNum} m², ${pisosComercial}, ${sistemaComercial})`;
    }

    // 4. Permisos contextualizados por tipo
    const permisosData = getPermisosData(permisos, tipo);

    return {
        isQuincho,
        isRemodelacion,
        isAmpliacion,
        isCasaNueva,
        isCasaHabitable,
        terminacionesNorm: termNorm,
        terminacionesComercial,
        terminacionesPdfCorta,
        tipoComercial,
        sistemaComercial,
        pisosComercial,
        noPisos,
        recintos,
        proyectoResumen,
        permisosData,
        areaNum,
        pisosNum
    };
}

// --- ANÁLISIS SEMÁNTICO DE RECINTOS PARA REMODELACIÓN (SPEC 013) ---
const NOTA_ALCANCE_BANO = 'Nota de alcance (Baño incluido en remodelación general): Considera artefactos en línea estándar (inodoro tradicional y lavamanos simple sin vanitorio de diseño), receptáculo de ducha en obra o tina estándar con cortina/barra, cerámicos nacionales y grifería monomando básica. No incluye showerdoor de cristal templado, vanitorios a medida en cuarzo ni artefactos suspendidos.';
const NOTA_ALCANCE_COCINA = 'Nota de alcance (Cocina incluida en remodelación general): Considera muebles modulares en melamina estándar de 15 mm con tiradores básicos, cubierta postformada resistente a la humedad, lavaplatos sobrepuesto de acero inoxidable y grifería monomando estándar. Se excluye taxativamente todo tipo de electrodomésticos y línea blanca (tanto empotrada como tradicional: encimera, horno, campana de extracción, lavavajillas o refrigerador), así como cubiertas de cuarzo o granito y herrajes especiales, partidas que se cubican y cotizan exclusivamente en el presupuesto definitivo tras la visita técnica.';

function analyzeRemodelingSpaces(espaciosInput) {
    if (!espaciosInput || typeof espaciosInput !== 'string') {
        return {
            hasBano: false,
            hasCocina: false,
            hasSeco: false,
            isHumedoPuro: false,
            tipoHumedo: null,
            notasAlcance: []
        };
    }

    const raw = espaciosInput.trim();
    if (!raw) {
        return {
            hasBano: false,
            hasCocina: false,
            hasSeco: false,
            isHumedoPuro: false,
            tipoHumedo: null,
            notasAlcance: []
        };
    }

    const text = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    const hasBano = /\b(bano|banos|toilet|wc|ducha|duchas|sanitario)\b/i.test(text) ||
                    /(baño|baños)/i.test(raw);

    const hasCocina = /\b(cocina|cocinas|kitchen|kitchenette)\b/i.test(text);

    const hasSeco = /\b(living|comedor|dormitorio|dormitorios|pieza|piezas|habitacion|habitaciones|estar|sala|pasillo|terraza|quincho|escritorio|oficina|bodega|mansarda|acceso|hall|recibidor|casa|departamento|depto)\b/i.test(text);

    const isHumedoPuro = (hasBano || hasCocina) && !hasSeco;
    let tipoHumedo = null;
    if (isHumedoPuro) {
        if (hasBano && hasCocina) {
            tipoHumedo = 'Baño y Cocina';
        } else if (hasBano) {
            tipoHumedo = 'Baño';
        } else if (hasCocina) {
            tipoHumedo = 'Cocina';
        }
    }

    const notasAlcance = [];
    if (hasBano) notasAlcance.push(NOTA_ALCANCE_BANO);
    if (hasCocina) notasAlcance.push(NOTA_ALCANCE_COCINA);

    return {
        hasBano,
        hasCocina,
        hasSeco,
        isHumedoPuro,
        tipoHumedo,
        notasAlcance
    };
}

const NOTA_ALCANCE_CASA_HABITABLE = 'Casa Habitable (sin terminaciones finas · -4 UF/m²): Incluye estructura calculada, fundaciones estándar, techumbre, aislación térmica obligatoria y barrera de humedad, cerramiento exterior, puertas y ventanas estándar, redes interiores certificadas de agua/luz/desagüe, baño habilitado con puerta y artefactos básicos operativos, cocina habilitada en lo básico y piso de cerámica nacional. Excluye muebles de cocina, closets, pinturas decorativas y terminaciones finas de detalle.';
const NOTA_DOM_CASA_HABITABLE = 'Aprobación municipal (DOM): Es 100% aprobable obtener Recepción Final sin terminaciones finas siempre que el Permiso de Edificación declare ese estándar desde el inicio y queden ejecutados los mínimos obligatorios (aislación térmica, baño con puerta, cocina ventilada y certificados SEC/sanitarios). Si el permiso se ingresa con terminaciones completas y se entrega sin ellas sin modificar planos, la DOM frena la recepción. Recomendada para financiamiento con recursos propios (créditos hipotecarios bancarios o ciertos subsidios pueden exigir terminaciones completas).';
const NOTA_ALCANCE_NIVEL_BASICO = 'Nivel Básico Llave en Mano: Mantiene tarifa base Llave en Mano con terminaciones completas en pintura blanca general; el propietario solo puede escoger color de pintura para la habitación principal y el comedor/sala (resto en blanco).';

// --- MATRIZ OFICIAL DE PRECIOS CUATROPUNTAS (UF/m² NETAS +IVA) ---
function calculateQuote({ tipo = '', sistema = '', area = 0, pisos = 1, terminaciones = 'Estandar', comuna = '', permisos = 'Idea', espacios = '', espacios_remodelar = '' } = {}) {
    const areaNum = parseFloat(area) || 0;
    const pisosNum = parseInt(pisos) || 1;
    const espaciosInput = (espacios_remodelar || espacios || '').trim();

    const isAmpliacion = tipo.toLowerCase().includes("segundo") || tipo.toLowerCase().includes("amplia");
    const isQuincho = tipo.toLowerCase().includes("quincho");
    const isRemodelacion = tipo.toLowerCase().includes("remodela");
    const isCasaNueva = !isQuincho && !isRemodelacion && !isAmpliacion;

    const spacesAnalysis = isRemodelacion ? analyzeRemodelingSpaces(espaciosInput) : {
        hasBano: false,
        hasCocina: false,
        hasSeco: false,
        isHumedoPuro: false,
        tipoHumedo: null,
        notasAlcance: []
    };

    const sistemaNorm = normalizarMaterialidad(sistema) || sistema;
    const terminacionesNorm = normalizarTerminaciones(terminaciones) || terminaciones;
    const isCasaHabitable = isCasaNueva && terminacionesNorm === 'Habitable' && (sistemaNorm === 'AceroGalvanizado' || sistemaNorm === 'SIP');
    let baseUFm2 = 19; // Fallback general

    if (isQuincho) {
        if (sistemaNorm === 'AceroGalvanizado' || sistemaNorm === 'Madera') baseUFm2 = 12;
        else baseUFm2 = 15; // Albañilería / Acero Estructural
    } else if (isRemodelacion) {
        if (sistemaNorm === 'AceroGalvanizado') baseUFm2 = 11;
        else baseUFm2 = 13; // Albañilería / otros sistemas sólidos
    } else if (isAmpliacion || pisosNum >= 2) {
        if (sistemaNorm === 'AceroGalvanizado') baseUFm2 = 22;
        else if (sistemaNorm === 'SIP') baseUFm2 = 24;
        else if (sistemaNorm === 'Mixto') baseUFm2 = 25;
        else baseUFm2 = 27; // Albañilería sólida
    } else {
        // Casa Nueva (1 Piso)
        if (sistemaNorm === 'AceroGalvanizado') baseUFm2 = 19;
        else if (sistemaNorm === 'SIP') baseUFm2 = 21;
        else if (sistemaNorm === 'Mixto') baseUFm2 = 23;
        else baseUFm2 = 25; // Albañilería sólida
    }

    if (isCasaHabitable) {
        baseUFm2 -= 4; // 1 piso: 15 / 17 UF/m²; 2+ pisos: 18 / 20 UF/m²
    }

    // Ajustes por escala y terminaciones
    let multiplicador = 1.0;
    if (areaNum < 40) multiplicador += 0.08; // Proyectos pequeños
    if (terminacionesNorm === 'Premium') multiplicador += 0.10; // Terminaciones Premium

    const factorComuna = getFactorComuna(comuna);
    const permisosData = getPermisosData(permisos, tipo);
    const factorPermisos = permisosData.factor;

    const costoM2Final = baseUFm2 * multiplicador * factorComuna * factorPermisos;
    let totalEstimado = costoM2Final * areaNum;

    // Ajuste técnico para remodelaciones y recintos pequeños
    if (isRemodelacion) {
        if (spacesAnalysis.isHumedoPuro) {
            if (spacesAnalysis.tipoHumedo === 'Baño y Cocina') {
                totalEstimado = 185;
            } else if (spacesAnalysis.tipoHumedo === 'Baño') {
                totalEstimado = 75;
            } else if (spacesAnalysis.tipoHumedo === 'Cocina') {
                totalEstimado = 110;
            }
        } else {
            if (areaNum <= 8) {
                const baseRecinto = (sistemaNorm === 'AceroGalvanizado' ? 60 : 70) * (terminacionesNorm === 'Premium' ? 1.18 : (terminacionesNorm === 'Basico' ? 0.90 : 1.0));
                totalEstimado = Math.max(totalEstimado, baseRecinto * factorComuna * factorPermisos);
            } else if (areaNum < 20) {
                const baseRecinto = (sistemaNorm === 'AceroGalvanizado' ? 85 : 98) * (terminacionesNorm === 'Premium' ? 1.18 : (terminacionesNorm === 'Basico' ? 0.90 : 1.0));
                totalEstimado = Math.max(totalEstimado, baseRecinto * factorComuna * factorPermisos);
            }
        }
    }

    // Rango referencial: -4% a +5%
    const minUF_raw = Math.round(totalEstimado * 0.96);
    const maxUF_raw = Math.round(totalEstimado * 1.05);

    const formatter = new Intl.NumberFormat('es-CL');
    const minUF = formatter.format(minUF_raw);
    const maxUF = formatter.format(maxUF_raw);
    const comunaHuman = getComunaLabel(comuna);

    let notasAlcance = spacesAnalysis.notasAlcance || [];
    if (isQuincho) {
        notasAlcance = [
            "Quincho Base Incluye: Cobertizo o techumbre (madera o acero según diseño), radier de hormigón afinado, parrilla tradicional en obra revestida en ladrillos refractarios con mecanismo elevable y manivela frontal, campana de hojalatería con ducto de tiraje y mesón de apoyo lateral básico.",
            "Partidas Adicionales (a presupuestar en terreno tras visita técnica): No contempla conexiones sanitarias (empalme de agua potable, grifería, lavacopas ni canalización de desagües a alcantarillado), canalización eléctrica desde tablero general o iluminación decorativa, muebles cerrados bajo mesón (puertas de madera o cajoneras) ni cubiertas en piedra natural (granito, mármol o cuarzo)."
        ];
    } else if (isCasaHabitable) {
        notasAlcance = [NOTA_ALCANCE_CASA_HABITABLE, NOTA_DOM_CASA_HABITABLE];
    } else if (!isRemodelacion && terminacionesNorm === 'Basico') {
        notasAlcance = [NOTA_ALCANCE_NIVEL_BASICO];
    }

    const commercial = resolveCommercialLabels({
        tipo,
        sistema,
        area: areaNum,
        pisos: pisosNum,
        terminaciones: terminacionesNorm,
        permisos,
        espacios_remodelar: espaciosInput
    });

    return {
        baseUFm2,
        multiplicador,
        factorComuna,
        factorPermisos,
        costoM2Final,
        totalEstimado,
        minUF_raw,
        maxUF_raw,
        minUF,
        maxUF,
        permisosData,
        comunaHuman,
        isAmpliacion,
        isQuincho,
        isRemodelacion,
        isCasaHabitable,
        terminacionesNorm,
        areaNum,
        pisosNum,
        espacios_remodelar: espaciosInput,
        isHumedoPuro: spacesAnalysis.isHumedoPuro,
        tipoHumedo: spacesAnalysis.tipoHumedo,
        notasAlcance,
        commercial
    };
}

// --- PERSISTENCIA FAIL-SAFE EN GOOGLE SHEETS ---
async function persistLeadToGoogleSheets(leadData) {
    const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
    if (!webhookUrl) {
        console.warn("⚠️ [PERSISTENCE WARNING] GOOGLE_SHEETS_WEBHOOK_URL no configurada. Saltando registro en hoja.");
        return { success: false, reason: "URL_NOT_CONFIGURED" };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    try {
        const payload = {
            timestamp: new Date().toISOString(),
            fecha_hora_chile: new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' }),
            nombre: leadData.nombre,
            email: leadData.email,
            telefono: leadData.telefono,
            tipo_obra: leadData.tipo,
            espacios_remodelar: leadData.espacios_remodelar || '',
            sistema_constructivo: leadData.sistema,
            superficie_m2: leadData.areaNum,
            pisos: leadData.pisosNum,
            terminaciones: leadData.terminaciones,
            comuna: leadData.comunaHuman,
            estado_dom: leadData.permisosData?.label || leadData.permisos || 'No especificado',
            rango_uf_estimado: `${leadData.minUF} a ${leadData.maxUF} UF`,
            total_estimado_uf: leadData.totalEstimado,
            origen: "Web Cotizador Cuatropuntas",
            estado_lead: "NUEVO_SIN_CONTACTAR",
            vertical: leadData.vertical || 'residencial',
            alcance_obra: sanitizeSheetText(leadData.alcance_obra || '', 60),
            estandar_deportivo: sanitizeSheetText(leadData.estandar_deportivo || '', 120),
            mandante: sanitizeSheetText(leadData.mandante || '', 80),
            institucion: sanitizeSheetText(leadData.institucion || '', 120),
            adicionales: sanitizeSheetText(leadData.adicionales || '', 160),
            utm_source: sanitizeSheetText(leadData.utm_source || '', 120),
            utm_medium: sanitizeSheetText(leadData.utm_medium || '', 120),
            utm_campaign: sanitizeSheetText(leadData.utm_campaign || '', 120),
            utm_term: sanitizeSheetText(leadData.utm_term || '', 120),
            utm_content: sanitizeSheetText(leadData.utm_content || '', 120),
            gclid: sanitizeSheetText(leadData.gclid || '', 120),
            fbclid: sanitizeSheetText(leadData.fbclid || '', 120)
        };

        const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            console.error(`⚠️ [PERSISTENCE ERROR] Google Sheets respondió con HTTP ${response.status}`);
            return { success: false, reason: `HTTP_${response.status}` };
        }

        console.log(`✅ [PERSISTENCE SUCCESS] Lead de ${leadData.nombre} persistido con éxito en Google Sheets.`);
        return { success: true };
    } catch (error) {
        clearTimeout(timeoutId);
        const reason = error.name === 'AbortError' ? 'TIMEOUT_EXCEEDED' : error.message;
        console.error(`⚠️ [PERSISTENCE EXCEPTION] No se pudo persistir en Google Sheets: ${reason}`);
        return { success: false, reason };
    }
}

/**
 * Genera el documento PDF oficial en memoria (PDFKit) con QR Vectorial y Metodología en 4 Pasos.
 * Restricción estricta: Exactamente 1 sola página Letter (Letter = 612x792 pt, márgenes 45 pt).
 */
async function generatePdfBuffer(data) {
    const {
        tipo = 'Casa Nueva',
        sistema = 'AceroGalvanizado',
        terminaciones = 'Estandar',
        comuna = 'Las Condes',
        permisos = 'Idea',
        nombre = 'Cliente',
        email = '',
        telefono = '',
        espacios_remodelar = ''
    } = data;

    const areaNum = parseFloat(data.area !== undefined ? data.area : (data.areaNum || 50));
    const pisosNum = parseInt(data.pisos !== undefined ? data.pisos : (data.pisosNum || 1));

    const quote = calculateQuote({
        tipo,
        sistema,
        area: areaNum,
        pisos: pisosNum,
        terminaciones,
        comuna,
        permisos,
        espacios_remodelar: (espacios_remodelar || '').trim()
    });

    const minUF = data.minUF || quote.minUF;
    const maxUF = data.maxUF || quote.maxUF;
    const permisosData = data.permisosData || quote.permisosData;
    const comunaHuman = data.comunaHuman || quote.comunaHuman || getComunaLabel(comuna);
    const factorComuna = data.factorComuna !== undefined
        ? Number(data.factorComuna)
        : (data.comuna !== undefined ? quote.factorComuna : getFactorComuna(data.comunaHuman || ''));
    const notasAlcance = data.notasAlcance || quote.notasAlcance || [];
    const isQuincho = quote.isQuincho;
    const isRemodelacion = tipo.toLowerCase().includes("remodela");
    const calendarUrl = data.calendarUrl || "https://cal.com/cuatropuntas.com/visita-tecnica";
    // Aislamiento por categoría: los recintos solo aplican a Remodelación (AGENTS.md §7).
    const espaciosComercial = isRemodelacion ? (espacios_remodelar || '').trim() : '';
    const commercial = data.commercial || quote.commercial || resolveCommercialLabels({
        tipo,
        sistema,
        area: areaNum,
        pisos: pisosNum,
        terminaciones,
        permisos,
        espacios_remodelar
    });

    const doc = new PDFDocument({ margin: 45, size: 'LETTER' });
    const buffers = [];
    doc.on('data', buffers.push.bind(buffers));

    const pdfPromise = new Promise((resolve) => {
        doc.on('end', () => resolve(Buffer.concat(buffers)));
    });

    // 1. Encabezado Institucional
    doc.rect(45, 45, 522, 4).fill('#00B4F0'); // Barra acento cian oficial

    // Marca y Subtítulo
    doc.fontSize(17).font('Helvetica-Bold').fillColor('#0E1A24').text('CONSTRUCTORA CUATROPUNTAS', 45, 56);
    doc.save().fontSize(8.5).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24').text('Arquitectura, Ingeniería & Construcción Habitacional  |  www.cuatropuntas.com', 45, 75).restore();

    // Metadatos a la derecha
    const fechaEmision = new Date().toLocaleDateString('es-CL');
    doc.save().fontSize(8).font('Helvetica-Bold').fillOpacity(0.72).fillColor('#0E1A24').text(`Fecha: ${fechaEmision}`, 400, 56, { width: 167, align: 'right' }).restore();
    doc.save().fontSize(8).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24').text('Validez referencia: 30 días', 400, 69, { width: 167, align: 'right' }).restore();

    // Línea divisoria
    doc.save().strokeOpacity(0.18).strokeColor('#0E1A24').lineWidth(1).moveTo(45, 88).lineTo(567, 88).stroke().restore();

    // 2. Título Principal y Datos del Cliente
    doc.fontSize(11.5).font('Helvetica-Bold').fillColor('#05080B').text('DIAGNÓSTICO Y ESTIMACIÓN REFERENCIAL DE PROYECTO', 45, 96);
    doc.save().fontSize(8.5).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
       .text(`Cliente: ${nombre}   |   Email: ${email}   |   Santiago de Chile`, 45, 111)
       .restore();

    // 3. Ficha Resumen del Proyecto
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#05080B').text('1. Parámetros Técnicos del Proyecto', 45, 126);

    const cardTop = 138;
    const cardHeight = espaciosComercial ? 64 : 52;
    doc.save().fillOpacity(0.04).roundedRect(45, cardTop, 522, cardHeight, 4).fill('#0E1A24').restore();
    doc.save().strokeOpacity(0.18).roundedRect(45, cardTop, 522, cardHeight, 4).stroke('#0E1A24').restore();
    
    doc.fillColor('#0E1A24').fontSize(8).font('Helvetica');
    doc.text(`• Tipo de Obra: ${tipo}`, 55, cardTop + 8);
    if (espaciosComercial) {
        doc.text(`• Recintos: ${espaciosComercial}`, 55, cardTop + 20, { width: 235 });
        doc.text(`• Sistema Constructivo: ${commercial.sistemaComercial}`, 55, cardTop + 34, { width: 235 });
        doc.text(`• Superficie: ${areaNum} m² | Term.: ${terminaciones}`, 55, cardTop + 48, { width: 235 });
    } else {
        doc.text(`• Sistema Constructivo: ${commercial.sistemaComercial}`, 55, cardTop + 20, { width: 240 });
        if (commercial.noPisos) {
            doc.text(`• Superficie: ${areaNum} m²`, 55, cardTop + 32);
        } else if (commercial.isAmpliacion) {
            doc.text(`• Superficie: ${areaNum} m² (Ubicación: ${commercial.pisosComercial})`, 55, cardTop + 32, { width: 245 });
        } else {
            doc.text(`• Superficie: ${areaNum} m² (${pisosNum} piso${pisosNum > 1 ? 's' : ''})`, 55, cardTop + 32);
        }
        doc.text(`• Nivel Terminaciones: ${commercial.terminacionesPdfCorta || terminaciones}`, 55, cardTop + 44, { width: 240 });
    }

    doc.text(`• Sector / Ubicación: ${comunaHuman}`, 305, cardTop + 8, { width: 250 });
    doc.text(`• Estado Planos / DOM: ${permisosData.badgePdf}`, 305, cardTop + 20, { width: 250 });
    doc.text(`• Modalidad: ${commercial.isCasaHabitable ? 'Casa Habitable (Sin Term. Finas) a Suma Alzada' : 'Llave en Mano Integral a Suma Alzada'}`, 305, cardTop + 32, { width: 255 });
    doc.text(`• Alcance DOM: ${permisosData.gestionPdf || 'Asesoría Técnica y DOM'}`, 305, cardTop + (espaciosComercial ? 48 : 44), { width: 250 });

    // 3.b Observaciones del lead (fidelidad literal, redactada y acotada a 2 líneas)
    const notasPdf = sanitizeNotesForPdf(data.notas);
    let notasPdfHeight = 0;
    if (notasPdf) {
        doc.save().fontSize(7).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24');
        doc.text(`Observaciones del lead: ${notasPdf}`, 45, cardTop + cardHeight + 6, { width: 522, height: 18, ellipsis: true, lineGap: 1 });
        doc.restore();
        notasPdfHeight = 22;
    }

    // 4. Inversión Estimada Referencial
    const sec2Top = cardTop + cardHeight + 8 + notasPdfHeight;
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#05080B').text('2. Estimación Económica Referencial (Sin IVA)', 45, sec2Top);
    doc.save().fontSize(7.5).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
       .text('Rango paramétrico preliminar calculado según m², tipo de obra y sistema constructivo:', 45, sec2Top + 12)
       .restore();

    const priceBoxTop = sec2Top + 24;
    const priceSubnote = factorComuna > 1
        ? 'Los valores del presupuesto son estimativos y calculados en base al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago.'
        : 'Presupuesto definitivo cerrado a suma alzada sujeto a evaluación técnica en terreno.';
    doc.save().fillOpacity(0.12).roundedRect(45, priceBoxTop, 522, 34, 4).fill('#00B4F0').restore();
    doc.save().strokeOpacity(0.45).roundedRect(45, priceBoxTop, 522, 34, 4).stroke('#00B4F0').restore();
    doc.fillColor('#05080B').fontSize(14).font('Helvetica-Bold')
       .text(`${minUF} UF  —  ${maxUF} UF (sin IVA)`, 45, priceBoxTop + 6, { width: 522, align: 'center' });
    doc.fontSize(factorComuna > 1 ? 6.4 : 7).font('Helvetica').fillColor('#0E1A24')
       .text(priceSubnote, 45, priceBoxTop + 22, { width: 522, align: 'center' });

    // 5. Bloque Garantía y Seguridad Contractual (Art. 18 LGUC) - Espaciado Dinámico
    const sec3Top = priceBoxTop + 40;
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#05080B').text('3. Garantía y Seguridad Contractual (Art. 18 LGUC)', 45, sec3Top);
    
    doc.save().fontSize(7.5).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24');
    let curY = sec3Top + 14;
    const sec3Bullets = [
        '• Contrato a Suma Alzada: Presupuesto cerrado e inalterable sobre el 100% de las partidas acordadas: total certeza sin cobros sorpresa.',
        '• Garantía Legal Art. 18 LGUC: Respaldo contractual de 10 años en estructura soportante, 5 años en instalaciones y 3 años en terminaciones.',
        isRemodelacion
            ? '• Protocolo ante Preexistencias: Inspección de redes previas. Si surgen vicios ocultos, se emite informe técnico y presupuesto aprobado por el mandante.'
            : '• Protocolo ante Preexistencias: Ante imprevistos ocultos en terreno (suelo o asbesto), se emite informe técnico y presupuesto aprobado por el mandante.'
    ];

    for (const bullet of sec3Bullets) {
        doc.text(bullet, 45, curY, { width: 522, lineGap: 1.5 });
        curY += doc.heightOfString(bullet, { width: 522, lineGap: 1.5 }) + 3;
    }
    doc.restore();

    // 6. Infografía: Metodología Cuatropuntas en 4 Pasos
    const sec4Top = curY + 2;
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#05080B').text('Metodología de Ejecución en 4 Pasos', 45, sec4Top);
    doc.save().fontSize(7.5).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
       .text('Proceso estructurado de ingeniería para garantizar plazos, costos y calidad en obra:', 45, sec4Top + 12)
       .restore();

    const gridY = sec4Top + 24;
    const cardW = 124.5;
    const cardH = 46;
    const gap = 8;
    const stepsData = [
        { title: '1. Visita Inicial', desc: 'Visita exploratoria: conocer el espacio, medidas generales, ideas y dudas.' },
        { title: '2. Alcance y Presupuesto', desc: 'Estudios de especialidad si aplican y presupuesto a suma alzada.' },
        { title: '3. Contrato', desc: 'Firma con plazos garantizados y respaldo legal Art. 18 LGUC.' },
        { title: '4. Recepción', desc: permisosData.step4Pdf || 'Entrega llave en mano de carpeta municipal DOM y obra conforme.' }
    ];

    for (let i = 0; i < 4; i++) {
        const boxX = 45 + i * (cardW + gap);
        doc.save().fillOpacity(0.04).roundedRect(boxX, gridY, cardW, cardH, 4).fill('#0E1A24').restore();
        doc.save().strokeOpacity(0.20).roundedRect(boxX, gridY, cardW, cardH, 4).stroke('#0E1A24').restore();
        doc.fillColor('#0E1A24').fontSize(8).font('Helvetica-Bold').text(stepsData[i].title, boxX + 6, gridY + 6, { width: cardW - 12 });
        doc.save().fillOpacity(0.72).fillColor('#0E1A24').fontSize(6.5).font('Helvetica').text(stepsData[i].desc, boxX + 6, gridY + 18, { width: cardW - 12, lineGap: 1 }).restore();
    }

    curY = gridY + cardH + 8;

    // Notas de Alcance Condicionales (si aplica)
    if (notasAlcance && notasAlcance.length > 0) {
        const alcanceLabel = isQuincho ? 'Quincho / Terraza' : (isRemodelacion ? 'Remodelación' : (commercial.isAmpliacion ? 'Ampliación / Segundo Piso' : 'Casa Nueva'));
        doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#0E1A24').text(`Alcance Específico de Partidas (${alcanceLabel}):`, 45, curY);
        curY += 10;
        doc.save().fontSize(6.6).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24');
        for (const nota of notasAlcance) {
            doc.text(`• ${nota}`, 55, curY, { width: 505, lineGap: 1 });
            curY += doc.heightOfString(`• ${nota}`, { width: 505, lineGap: 1 }) + 2;
        }
        doc.restore();
        curY += 2;
    }

    // 7. Siguiente Paso — Coordinar Visita Técnica en Terreno
    const sec5Top = curY + 4;
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#05080B').text('4. Siguiente Paso — Visita Técnica en Terreno', 45, sec5Top);
    doc.save().fontSize(7.5).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
       .text('Para conversar tus ideas o referentes, conocer el espacio, tomar medidas generales aproximadas y resolver tus dudas iniciales (sin estudios invasivos en esta etapa), puedes agendar una primera visita exploratoria:', 45, sec5Top + 12, { width: 522 })
       .restore();

    const ctaY = sec5Top + 32;
    // Columna Izquierda: Botón interactivo Cal.com y texto
    const btnW = 325;
    const btnH = 32;
    doc.roundedRect(45, ctaY, btnW, btnH, 6).fill('#00B4F0');
    doc.fillColor('#05080B').fontSize(10).font('Helvetica-Bold')
       .text('AGENDAR VISITA TÉCNICA A TERRENO', 45, ctaY + 10, { 
           width: btnW, 
           align: 'center' 
       });
    doc.link(45, ctaY, btnW, btnH, calendarUrl);

    doc.save().fontSize(7).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
       .text('Haz clic en el botón o escanea el código QR contiguo para coordinar tu cita en Cal.com.\nConsultas y coordinación directa a contacto@cuatropuntas.com', 45, ctaY + 36, { width: btnW })
       .restore();

    // Columna Derecha: Código QR Vectorial
    const qrSize = 58;
    const qrX = 440;
    const qrY = ctaY - 8;
    const qrMatrix = generateQrMatrix(calendarUrl);
    const moduleCount = qrMatrix.length;
    const cellSize = qrSize / moduleCount;

    doc.save();
    doc.fillColor('#0E1A24');
    for (let r = 0; r < moduleCount; r++) {
        for (let c = 0; c < moduleCount; c++) {
            if (qrMatrix[r][c]) {
                doc.rect(qrX + c * cellSize, qrY + r * cellSize, cellSize, cellSize).fill();
            }
        }
    }
    doc.restore();

    doc.save().fontSize(6.5).font('Helvetica-Bold').fillOpacity(0.72).fillColor('#0E1A24')
       .text('📱 Escanear con smartphone', qrX - 20, qrY + qrSize + 4, { width: qrSize + 40, align: 'center' })
       .restore();

    // 8. Pie de Página
    doc.save().strokeOpacity(0.18).strokeColor('#0E1A24').lineWidth(1).moveTo(45, 718).lineTo(567, 718).stroke().restore();
    doc.save().fontSize(7).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
       .text('Constructora Cuatropuntas SpA · Santiago de Chile · www.cuatropuntas.com · contacto@cuatropuntas.com · Documento técnico referencial conforme a Ley 21.305 y LGUC.', 45, 726, { width: 522, align: 'center' })
       .restore();

    doc.end();
    return await pdfPromise;
}

/**
 * Genera el Asunto dinámico y el cuerpo HTML del correo con Copywriting High-Ticket B2C.
 */
function generateEmailData(data) {
    const {
        tipo = 'Casa Nueva',
        sistema = 'AceroGalvanizado',
        terminaciones = 'Estandar',
        comuna = 'Las Condes',
        permisos = 'Idea',
        nombre = 'Cliente',
        email = '',
        telefono = '',
        espacios_remodelar = '',
        notas: rawNotas = '',
        solicitaVisita = false
    } = data;

    const areaNum = parseFloat(data.area !== undefined ? data.area : (data.areaNum || 50));
    const pisosNum = parseInt(data.pisos !== undefined ? data.pisos : (data.pisosNum || 1));

    const quote = calculateQuote({
        tipo,
        sistema,
        area: areaNum,
        pisos: pisosNum,
        terminaciones,
        comuna,
        permisos,
        espacios_remodelar: (espacios_remodelar || '').trim()
    });

    const minUF = data.minUF || quote.minUF;
    const maxUF = data.maxUF || quote.maxUF;
    const permisosData = data.permisosData || quote.permisosData;
    const comunaHuman = data.comunaHuman || quote.comunaHuman || getComunaLabel(comuna);
    const factorComuna = data.factorComuna !== undefined
        ? Number(data.factorComuna)
        : (data.comuna !== undefined ? quote.factorComuna : getFactorComuna(data.comunaHuman || ''));
    const notasAlcance = data.notasAlcance || quote.notasAlcance || [];
    const isQuincho = quote.isQuincho;
    const isRemodelacion = tipo.toLowerCase().includes("remodela");
    const commercial = data.commercial || quote.commercial || resolveCommercialLabels({
        tipo,
        sistema,
        area: areaNum,
        pisos: pisosNum,
        terminaciones,
        permisos,
        espacios_remodelar
    });

    const firstName = (nombre || '').trim().split(' ')[0] || 'Cliente';
    const cleanComuna = comunaHuman.split(',')[0].trim();
    const calendarUrl = "https://cal.com/cuatropuntas.com/visita-tecnica";
    const safeNotas = sanitizeLeadNotes(rawNotas, 1000);
    const safeFirstName = escapeHtml(firstName);
    const safeTipo = escapeHtml(tipo);
    const safeComunaHuman = escapeHtml(comunaHuman);
    // Aislamiento por categoría: recintos solo en Remodelación (AGENTS.md §7).
    const safeEspacios = isRemodelacion ? escapeHtml((espacios_remodelar || '').trim()) : '';
    const safeTerminaciones = escapeHtml(commercial.terminacionesComercial || terminaciones);
    const safeSistemaComercial = escapeHtml(commercial.sistemaComercial);
    const emailAlcanceLabel = isQuincho ? 'Quincho / Terraza' : (isRemodelacion ? 'Remodelación' : (commercial.isAmpliacion ? 'Ampliación / Segundo Piso' : 'Casa Nueva'));
    const safeNotasHtml = safeNotas ? escapeHtml(safeNotas).replace(/\n/g, '<br>') : '';

    const subject = sanitizeHeaderValue(`📐 Diagnóstico y Presupuesto Preliminar: ${tipo} en ${cleanComuna} — Cuatropuntas`, 180);

    const faqTimelineAnswer = isRemodelacion
        ? 'En remodelaciones, el plazo típico varía entre 1 y 3 meses tras coordinar partidas y materiales.'
        : 'Como referencia orientativa: una casa nueva de 50 a 100 m² toma entre 3 y 5 meses de obra en terreno; una ampliación o segundo piso, entre 2 y 4 meses; y un quincho completo, entre 4 y 8 semanas (adicional al diseño previo y revisión municipal DOM cuando corresponda).';

    const faqEmailHtml = `
        <div style="background-color:rgba(0,180,240,0.08); border:1px solid rgba(0,180,240,0.35); border-radius:8px; padding:18px; margin:24px 0; color:#0E1A24; line-height:1.55;">
            <h3 style="margin:0 0 14px 0; color:#05080B; font-size:16px;">Preguntas Frecuentes de Nuestros Clientes</h3>
            <p style="margin:0 0 12px 0; font-size:14px;"><strong>¿En qué consiste la primera visita exploratoria en terreno?</strong><br>Construimos 100% <em>in situ</em> a medida (no vendemos casas prefabricadas modulares). La primera visita exploratoria en terreno sirve para conocer el espacio, revisar tus ideas o referentes (fotos o bosquejos), tomar medidas generales aproximadas y responder tus dudas iniciales sobre alcances y etapas. Los estudios de especialidad (suelo, cálculo, topografía o instalaciones) y el itemizado detallado se desarrollan posteriormente solo si decides avanzar.</p>
            <p style="margin:0 0 12px 0; font-size:14px;"><strong>¿Cómo se manejan los imprevistos en obra?</strong><br>Trabajamos con presupuestos cerrados a suma alzada sobre las partidas contratadas. Si surge un vicio oculto no visible al inicio (ej. necesidad de retiro de asbesto por norma o refuerzo de cimientos previos), se emite un informe técnico y cotización previa aprobada por ti.</p>
            <p style="margin:0 0 12px 0; font-size:14px;"><strong>¿Cuánto demora la obra?</strong><br>${faqTimelineAnswer}</p>
            <p style="margin:0; font-size:14px;"><strong>¿Trabajan con subsidio MINVU?</strong><br>Sí, ejecutamos obras de <strong>Construcción en Sitio Propio (DS1 y DS49)</strong> para beneficiarios con subsidio ya adjudicado y terreno propio.</p>
        </div>
    `;

    const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 620px; margin: auto; padding: 24px; color: #05080B; background-color: #FFFFFF; border: 1px solid rgba(14,26,36,0.14); border-radius: 12px;">
        <!-- Header -->
        <div style="text-align: center; border-bottom: 3px solid #00B4F0; padding-bottom: 16px; margin-bottom: 20px;">
            <h1 style="color: #0E1A24; margin: 0; font-size: 22px; letter-spacing: 0.5px;">CONSTRUCTORA CUATROPUNTAS</h1>
            <p style="color: rgba(14,26,36,0.72); font-weight: bold; margin: 4px 0 0 0; font-size: 13px;">Arquitectura, Ingeniería & Construcción Habitacional</p>
        </div>

        <!-- Saludo cálido y validación de proyecto -->
        <p style="font-size: 16px; margin-bottom: 12px;">Estimado(a) <strong>${safeFirstName}</strong>,</p>
        <p style="font-size: 15px; line-height: 1.6; color: #0E1A24; margin-top: 0;">
            Agradecemos tu interés en cotizar con nosotros. Planificar tu <strong>${commercial.isAmpliacion ? (pisosNum === 2 ? `Ampliación en 2º Piso (Sobreelevación) de ${areaNum} m²` : `Ampliación en 1º Piso de ${areaNum} m²`) : `${safeTipo} de ${areaNum} m²`}</strong> en <strong>${safeComunaHuman}</strong> es una decisión fundamental para tu patrimonio familiar. En Cuatropuntas ejecutamos proyectos 100% <em>in situ</em> con respaldo técnico, rigor de ingeniería y total transparencia contractual.
        </p>

        ${solicitaVisita ? `
        <div style="background-color: rgba(0,180,240,0.10); border: 1px solid rgba(0,180,240,0.35); border-radius: 6px; padding: 12px 16px; margin: 14px 0; font-size: 13.5px; color: #0E1A24;">
            <strong>Solicitud de Visita Técnica registrada:</strong> Nuestro equipo recibió tu solicitud. Si aún no escoges tu horario, haz clic en el botón de agendamiento al final de este correo.
        </div>
        ` : ''}

        <!-- Tarjeta Resumen Visual Inmediato -->
        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.14); border-left: 4px solid #00B4F0; border-radius: 6px; padding: 18px; margin: 20px 0;">
            <h3 style="margin: 0 0 10px 0; color: #05080B; font-size: 16px;">Ficha de Estimación Referencial</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #0E1A24;">
                <tr><td style="padding: 4px 0; width: 40%;"><strong>Proyecto:</strong></td><td>${commercial.noPisos ? `${safeTipo} (${areaNum} m²)` : (commercial.isAmpliacion ? `Ampliación (${areaNum} m² - Ubicación: ${escapeHtml(commercial.pisosComercial)})` : `${safeTipo} (${areaNum} m² - ${escapeHtml(commercial.pisosComercial)})`)}</td></tr>
                ${safeEspacios ? `<tr><td style="padding: 4px 0;"><strong>Recintos a remodelar:</strong></td><td>${safeEspacios}</td></tr>` : ''}
                <tr><td style="padding: 4px 0;"><strong>Sistema Constructivo:</strong></td><td>${safeSistemaComercial} (${safeTerminaciones})</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Sector de la obra:</strong></td><td>${safeComunaHuman}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Planos / Permiso DOM:</strong></td><td>${escapeHtml(permisosData.label)}</td></tr>
                <tr>
                    <td style="padding: 8px 0 4px 0;"><strong>Inversión Estimada:</strong></td>
                    <td style="padding: 8px 0 4px 0;"><span style="background-color: rgba(0,180,240,0.18); color: #05080B; padding: 2px 8px; border-radius: 4px; font-size: 18px; font-weight: bold;">${minUF} a ${maxUF} UF</span> <span style="font-size: 12px; color: rgba(14,26,36,0.72);">(sin IVA)</span></td>
                </tr>
            </table>
            <p style="margin: 10px 0 0 0; font-size: 12px; color: rgba(14,26,36,0.72);">
                <strong>Alcance Municipal DOM:</strong> ${escapeHtml(permisosData.notePdf)}${factorComuna > 1 ? '<br><strong>Nota sobre estimación:</strong> Los valores del presupuesto son estimativos y calculados en base al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago, aspectos que revisaremos personalmente en la visita a terreno.' : ''}<br>
                *Valores paramétricos calculados según m², tipo de obra y sistema constructivo. Adjunto encontrarás el documento PDF oficial con el desglose técnico y código QR de agendamiento.
            </p>
        </div>

        ${safeNotasHtml ? `
        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.22); border-radius: 6px; padding: 14px 16px; margin: 16px 0; font-size: 13.5px; color: #0E1A24;">
            <strong style="display:block; margin-bottom:6px; color:#05080B;">Observaciones registradas en tu solicitud:</strong>
            <div style="line-height: 1.55;">${safeNotasHtml}</div>
        </div>
        ` : ''}

        ${notasAlcance && notasAlcance.length > 0 ? `
        <!-- Notas de Alcance Técnico Condicionales -->
        <div style="background-color: rgba(0,180,240,0.08); border: 1px solid rgba(0,180,240,0.35); border-left: 4px solid #00B4F0; border-radius: 6px; padding: 16px; margin: 20px 0;">
            <h4 style="margin: 0 0 8px 0; color: #05080B; font-size: 14px;">Alcance Técnico de Partidas (${emailAlcanceLabel})</h4>
            ${notasAlcance.map(nota => `<p style="margin: 0 0 8px 0; font-size: 13px; line-height: 1.5; color: #0E1A24;">• ${escapeHtml(nota)}</p>`).join('')}
            <p style="margin: 4px 0 0 0; font-size: 11.5px; color: rgba(14,26,36,0.72); font-style: italic;">*Detalle referencial preliminar. Las especificaciones y cubicaciones exactas se definen y valorizan en la propuesta definitiva tras la visita técnica en terreno.</p>
        </div>
        ` : ''}

        <!-- Bloque Cero Sobrecostos y Garantía Legal Art. 18 LGUC -->
        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.14); border-left: 4px solid #0E1A24; border-radius: 8px; padding: 18px; margin: 24px 0;">
            <h3 style="margin: 0 0 12px 0; color: #05080B; font-size: 16px;">Compromiso Cero Sobrecostos y Garantía Legal Art. 18 LGUC</h3>
            <p style="margin: 0 0 10px 0; font-size: 14px; line-height: 1.6; color: #0E1A24;">
                • <strong>Contrato a Suma Alzada con Itemizado Detallado:</strong> Tu presupuesto definitivo es cerrado e inalterable sobre el 100% de las partidas, planos y especificaciones acordadas en el contrato. Total transparencia sin cobros imprevistos ni costos ocultos durante la obra.
            </p>
            <p style="margin: 0 0 10px 0; font-size: 14px; line-height: 1.6; color: #0E1A24;">
                • <strong>Respaldo y Garantía Legal (Art. 18 de la LGUC):</strong> Todas nuestras obras cuentan con el marco legal de garantías más riguroso de Chile:
                <br>&nbsp;&nbsp;— <strong>10 años</strong> en estructura soportante (fundaciones, muros portantes y techumbre).
                <br>&nbsp;&nbsp;— <strong>5 años</strong> en elementos constructivos e instalaciones (redes de agua potable, electricidad y alcantarillado).
                <br>&nbsp;&nbsp;— <strong>3 años</strong> en terminaciones y revestimientos superficiales.
            </p>
            <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #0E1A24;">
                • <strong>Protocolo Transparente ante Imprevistos:</strong> ${isRemodelacion ? 'En remodelaciones y recintos húmedos, inspeccionamos redes preexistentes. Si surge alguna anomalía oculta no visible, emitimos un informe técnico pericial y presupuesto complementario aprobado previamente por ti antes de ejecutar.' : 'Si en la obra surgen preexistencias o vicios no visibles preliminarmente (ej. refuerzos de cimientos o retiro normado de asbesto), nuestro equipo emite informe técnico y cotización complementaria con tu aprobación previa.'}
            </p>
        </div>

        <!-- Cláusula Honesta de Capacidad Operativa -->
        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.14); border-radius: 8px; padding: 14px 18px; margin: 20px 0; font-size: 13.5px; color: #0E1A24; line-height: 1.55;">
            <strong>Supervisión Técnica Directa y Cupos Limitados:</strong> Para asegurar la presencia permanente de nuestros directores de obra en faena y un estricto control de calidad, limitamos el inicio simultáneo de proyectos a un <strong>máximo de 3 a 4 faenas por mes</strong>.
        </div>

        <!-- Explicación del Siguiente Paso (Primera Visita Exploratoria en Terreno) -->
        <div style="background-color: rgba(0,180,240,0.08); border: 1px solid rgba(0,180,240,0.35); border-radius: 8px; padding: 18px; margin: 24px 0;">
            <h3 style="margin: 0 0 8px 0; color: #05080B; font-size: 16px;">¿Cómo pasamos de esta estimación a tu proyecto definitivo?</h3>
            <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #0E1A24;">
                ${solicitaVisita
                    ? 'El siguiente paso es coordinar una <strong>primera visita exploratoria en terreno</strong> para conocer el espacio, revisar tus ideas o referentes (fotos o bosquejos), tomar medidas generales aproximadas y responder tus dudas iniciales sobre alcances y etapas. Los estudios de especialidad (suelo, cálculo, topografía o instalaciones) y el itemizado detallado se desarrollan posteriormente solo si decides avanzar.'
                    : 'Si por ahora estás explorando ideas y presupuestos, guarda esta ficha como referencia. Cuando quieras dar el siguiente paso, podemos coordinar una <strong>primera visita exploratoria en terreno</strong> para conocer el espacio, revisar tus ideas o referentes (fotos o bosquejos), tomar medidas generales aproximadas y responder tus dudas iniciales sobre alcances y etapas. Los estudios de especialidad (suelo, cálculo, topografía o instalaciones) y el itemizado detallado se desarrollan posteriormente solo si decides avanzar.'}
            </p>
        </div>

        <!-- LLAMADO A LA ACCIÓN PRINCIPAL (VISITA TÉCNICA) -->
        <div style="text-align: center; margin: 28px 0 20px 0;">
            <a href="${calendarUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #00B4F0; color: #05080B; padding: 16px 32px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                Agendar Visita Técnica a Terreno
            </a>
            <p style="font-size: 12px; color: rgba(14,26,36,0.72); margin-top: 12px;">Atención técnica y coordinación de visitas en terreno: Lunes a Viernes de 09:00 a 18:30 hrs</p>
        </div>

        ${faqEmailHtml}

        <!-- Footer -->
        <div style="text-align: center; border-top: 1px solid rgba(14,26,36,0.14); padding-top: 16px; margin-top: 24px;">
            <p style="margin: 0; font-size: 13px; color: rgba(14,26,36,0.72); font-weight: bold;">Constructora Cuatropuntas SpA</p>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: rgba(14,26,36,0.72);">Santiago de Chile · <a href="https://www.cuatropuntas.com" style="color: #0E1A24; font-weight: 600; text-decoration: underline;">www.cuatropuntas.com</a></p>
        </div>
    </div>
    `;

    return {
        subject,
        html
    };
}

/**
 * Construye asunto y cuerpo HTML sanitizados del correo interno de alerta comercial.
 */
function generateAdminEmailData(data = {}) {
    const {
        nombre = 'Lead',
        firstName = 'Cliente',
        email = '',
        telefono = '',
        commercial = {},
        espacios_remodelar = '',
        terminaciones = 'Estandar',
        comunaHuman = 'Región Metropolitana',
        permisosData = {},
        minUF = '',
        maxUF = '',
        notasAlcance = [],
        adminReplyWaUrl = '#',
        solicitaVisita = false,
        notas = '',
        driveResult = null,
        declaredAttachments = []
    } = data;

    const cleanNombre = sanitizeHeaderValue(nombre, 100);
    const cleanComunaShort = sanitizeHeaderValue(String(comunaHuman).split(',')[0].trim(), 60);
    const visitaPrefix = solicitaVisita ? '[VISITA TÉCNICA] ' : '';
    const subject = sanitizeHeaderValue(
        `${visitaPrefix}NUEVA COTIZACIÓN WEB: ${cleanNombre} (${commercial.proyectoResumen || ''} - ${minUF}-${maxUF} UF) [${permisosData.badgeShort || 'Web'}] - ${cleanComunaShort}`,
        220
    );

    const safeNombre = escapeHtml(nombre);
    const safeFirstName = escapeHtml(firstName).toUpperCase();
    const safeEmail = escapeHtml(email);
    const safeTelefono = escapeHtml(telefono);
    const safeResumen = escapeHtml(commercial.proyectoResumen || '');
    // Aislamiento por categoría: recintos solo en Remodelación (AGENTS.md §7).
    const safeEspacios = commercial.isRemodelacion ? escapeHtml((espacios_remodelar || '').trim()) : '';
    const safeTerminaciones = escapeHtml(commercial.terminacionesComercial || terminaciones);
    const safeComuna = escapeHtml(comunaHuman);
    const safeAdminBadge = escapeHtml(permisosData.adminBadge || '');
    const safeNotas = sanitizeLeadNotes(notas, 1000);
    const safeNotasHtml = safeNotas ? escapeHtml(safeNotas).replace(/\n/g, '<br>') : '';
    const attachments = Array.isArray(declaredAttachments) ? declaredAttachments.slice(0, 10) : [];

    let driveSectionHtml = '';
    if (solicitaVisita) {
        const hasValidFolder = driveResult && driveResult.enabled && isSafeDriveUrl(driveResult.folderUrl);
        const filesListHtml = attachments.length > 0
            ? `${hasValidFolder ? '<p style="margin: 8px 0 0 0; font-size: 12px; color: #0E1A24;"><strong>Archivos declarados</strong> (pendientes de confirmación tras la carga desde el navegador):</p>' : ''}<ul style="margin: 6px 0 0 18px; padding: 0; font-size: 12.5px; color: #0E1A24;">${attachments.map(f => `<li>${escapeHtml(f.name)} (${escapeHtml(formatReadableSize(f.size))})</li>`).join('')}</ul>`
            : `<p style="margin: 6px 0 0 0; font-size: 12.5px; color: rgba(14,26,36,0.72);">El prospecto solicitó visita técnica sin adjuntar archivos adicionales (carpeta creada con copia de la cotización PDF).</p>`;

        const driveActionHtml = hasValidFolder
            ? `<div style="margin-top: 12px;">
                    <a href="${escapeHtml(driveResult.folderUrl)}" target="_blank" rel="noopener noreferrer" style="background-color: #0E1A24; color: #FFFFFF; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 13px; display: inline-block;">
                        Abrir Carpeta en Google Drive (${escapeHtml(driveResult.folderName || buildQuoteFolderName(nombre, cleanComunaShort))})
                    </a>
               </div>`
            : `<p style="margin: 10px 0 0 0; font-size: 12px; color: #0E1A24;"><strong>Aviso Drive interno:</strong> ${driveResult && driveResult.status === 'disabled' ? 'Integración Google Drive aún no configurada en variables de entorno.' : `No se pudo crear automáticamente la carpeta en Drive (${escapeHtml((driveResult && (driveResult.detail || driveResult.status)) || 'sin detalle')}).`}</p>`;

        driveSectionHtml = `
        <div style="background-color: rgba(0,180,240,0.08); border: 1px solid rgba(0,180,240,0.35); border-left: 4px solid #00B4F0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
            <p style="margin: 0; font-weight: bold; color: #05080B; font-size: 14px;">SOLICITA VISITA TÉCNICA EN TERRENO</p>
            ${filesListHtml}
            ${driveActionHtml}
        </div>`;
    }

    const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #FFFFFF; border: 2px solid #00B4F0; border-radius: 8px; max-width: 600px;">
        <h2 style="color: #0E1A24; margin-top: 0;">NUEVO CLIENTE HA COTIZADO EN LA WEB</h2>
        <p>El sistema automático ha emitido y enviado una estimación referencial de <strong>${escapeHtml(minUF)} a ${escapeHtml(maxUF)} UF</strong> al siguiente prospecto:</p>
        ${driveSectionHtml}
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold; width: 30%;">Nombre:</td><td style="padding: 8px;">${safeNombre}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Email:</td><td style="padding: 8px;"><a href="mailto:${safeEmail}" style="color: #0E1A24;">${safeEmail}</a></td></tr>
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Teléfono:</td><td style="padding: 8px;"><a href="tel:${safeTelefono}" style="color: #0E1A24;">${safeTelefono}</a></td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Proyecto:</td><td style="padding: 8px;"><strong>${safeResumen}</strong></td></tr>
            ${safeEspacios ? `<tr style="background-color: rgba(0,180,240,0.12);"><td style="padding: 8px; font-weight: bold; color: #05080B;">Recintos Remodelar:</td><td style="padding: 8px; font-weight: bold; color: #05080B;">${safeEspacios}</td></tr>` : ''}
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Terminaciones:</td><td style="padding: 8px;">${safeTerminaciones}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Ubicación:</td><td style="padding: 8px;">${safeComuna}</td></tr>
            <tr style="background-color: rgba(0,180,240,0.12);"><td style="padding: 8px; font-weight: bold; color: #05080B;">Estado DOM / Planos:</td><td style="padding: 8px; font-weight: bold; color: #05080B;">${safeAdminBadge}</td></tr>
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Rango UF:</td><td style="padding: 8px; color: #0E1A24; font-weight: bold;">${escapeHtml(minUF)} a ${escapeHtml(maxUF)} UF (sin IVA)</td></tr>
            ${safeNotasHtml ? `<tr><td style="padding: 8px; font-weight: bold; vertical-align: top;">Observaciones Lead:</td><td style="padding: 8px; font-size: 13px; color: #05080B;">${safeNotasHtml}</td></tr>` : ''}
            ${notasAlcance && notasAlcance.length > 0 ? `
            <tr><td style="padding: 8px; font-weight: bold; vertical-align: top;">Notas Alcance:</td><td style="padding: 8px; font-size: 12px; color: rgba(14,26,36,0.72);">${notasAlcance.map(n => escapeHtml(n)).join('<br><br>')}</td></tr>
            ` : ''}
        </table>

        <!-- BOTÓN 1-TOUCH WHATSAPP PARA CONTACTO RÁPIDO DESDE EL CELULAR -->
        <div style="text-align: center; margin: 24px 0;">
            <a href="${escapeHtml(adminReplyWaUrl)}" target="_blank" rel="noopener noreferrer" style="background-color: #00B4F0; color: #05080B; padding: 14px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                ESCRIBIR A ${safeFirstName} POR WHATSAPP
            </a>
            <p style="font-size: 12px; color: rgba(14,26,36,0.72); margin-top: 8px;">Abre WhatsApp con mensaje de saludo e invitación a reunión técnica pre-redactado</p>
        </div>
    </div>
    `;

    return { subject, html };
}

function buildClientDriveUploadPayload({ solicitaVisita, declaredAttachments, driveResult, uploadTicket }) {
    if (!solicitaVisita || !Array.isArray(declaredAttachments) || declaredAttachments.length === 0 || !driveResult || !driveResult.enabled) {
        return { enabled: false };
    }
    if (driveResult.mode === 'drive_resumable' && Array.isArray(driveResult.uploads) && driveResult.uploads.length > 0 && driveResult.confirmToken) {
        return {
            enabled: true,
            mode: 'drive_resumable',
            uploads: driveResult.uploads,
            confirmToken: driveResult.confirmToken
        };
    }
    if (driveResult.folderId && driveResult.scriptUrl && uploadTicket) {
        return {
            enabled: true,
            mode: 'apps_script',
            scriptUrl: driveResult.scriptUrl,
            folderId: driveResult.folderId,
            uploadTicket
        };
    }
    return { enabled: false };
}

/**
 * Confirmación verificada post-subida directa a Google Drive API v3 (Spec 039 v2).
 * Se ejecuta dentro de api/quote.js para conservar 11/12 Serverless Functions.
 */
async function handleConfirmDriveUploads(req, res, { rawIp }) {
    const ipRate = await checkAndIncrementRateLimit(`rl:drive_confirm:ip:${rawIp}`, 30, 900);
    if (!ipRate.allowed) {
        return res.status(429).json({ error: 'Demasiadas solicitudes de verificación. Intenta más tarde.' });
    }

    const token = req.body && typeof req.body.confirmToken === 'string' ? req.body.confirmToken.trim() : '';
    const check = verifyDriveConfirmToken(token);
    if (!check.valid) {
        return res.status(401).json({ error: 'Token de confirmación inválido o expirado.' });
    }

    const { folderId, phone, nombre, expectedFiles = [] } = check.payload;
    let folderFiles = [];
    try {
        folderFiles = await listDriveFolderFiles(folderId, DRIVE_TIMEOUT_MS);
    } catch (err) {
        console.warn('⚠️ [DRIVE CONFIRM] No se pudo listar carpeta en Drive:', err.message);
        return res.status(502).json({ error: 'No se pudo verificar los archivos en este momento.' });
    }

    const uploaded = folderFiles.filter(f => f.role !== 'quote_pdf');
    const uploadedLower = new Set(uploaded.map(f => f.name.toLowerCase()));
    const missing = expectedFiles.filter(exp => !uploadedLower.has(String(exp.name || '').toLowerCase()));
    const status = uploaded.length === 0
        ? 'empty'
        : (missing.length === 0 ? 'completed' : 'partial');
    const confirmedAt = Date.now();
    const folderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;

    try {
        if (phone) {
            await hydrateLeadState(phone, { bypassCache: true });
            setLeadState(phone, {
                driveFolderId: folderId,
                driveFolderUrl: folderUrl,
                uploadedAttachments: uploaded.slice(0, 10).map(f => ({ id: f.id, name: f.name, size: f.size })),
                driveUploadStatus: status,
                driveUploadConfirmedAt: confirmedAt
            });
            await flushLeadState(phone);
        }
    } catch (stateErr) {
        console.warn('⚠️ [DRIVE CONFIRM] No se pudo actualizar leads-state:', stateErr.message);
    }

    const user = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';
    const pass = process.env.ZOHO_PASS;
    if (pass) {
        try {
            const transporter = nodemailer.createTransport({
                host: 'smtp.zoho.com',
                port: 465,
                secure: true,
                connectionTimeout: 4000,
                greetingTimeout: 4000,
                socketTimeout: 6000,
                auth: { user, pass }
            });
            const safeNombre = escapeHtml(nombre || 'Lead');
            const badge = status === 'completed'
                ? 'ARCHIVOS CONFIRMADOS EN DRIVE'
                : (status === 'partial' ? 'CARGA PARCIAL DE ARCHIVOS EN DRIVE' : 'SIN ADJUNTOS EN DRIVE');
            const uploadedHtml = uploaded.length > 0
                ? `<ul style="margin:6px 0 12px 18px;padding:0;font-size:13px;color:#0E1A24;">${uploaded.map(f => `<li>${escapeHtml(f.name)} (${escapeHtml(formatReadableSize(f.size))})</li>`).join('')}</ul>`
                : '<p style="font-size:13px;color:#0E1A24;">No se detectaron archivos adjuntos subidos en la carpeta.</p>';
            const missingHtml = missing.length > 0
                ? `<p style="margin:10px 0 4px 0;font-size:12.5px;color:#05080B;"><strong>Archivos declarados faltantes:</strong></p><ul style="margin:4px 0 12px 18px;padding:0;font-size:12.5px;color:#0E1A24;">${missing.map(f => `<li>${escapeHtml(f.name)} (${escapeHtml(formatReadableSize(f.size))})</li>`).join('')}</ul>`
                : '';

            await transporter.sendMail({
                from: `"Sitio Web Cuatropuntas" <${user}>`,
                to: process.env.ADMIN_EMAIL || 'contacto@cuatropuntas.com',
                subject: sanitizeHeaderValue(`[ADJUNTOS ${status.toUpperCase()}] ${nombre || 'Lead'} (${uploaded.length}/${expectedFiles.length} en Drive)`, 180),
                html: `
                <div style="font-family: Arial, sans-serif; padding: 18px; background-color: #FFFFFF; border: 2px solid #00B4F0; border-radius: 8px; max-width: 560px;">
                    <h3 style="color: #0E1A24; margin: 0 0 10px 0;">${badge}</h3>
                    <p style="font-size: 13.5px; color: #0E1A24; margin: 0 0 10px 0;">Lead: <strong>${safeNombre}</strong> · Verificados en carpeta: <strong>${uploaded.length} de ${expectedFiles.length}</strong></p>
                    ${uploadedHtml}
                    ${missingHtml}
                    <div style="margin-top: 12px;">
                        <a href="${escapeHtml(folderUrl)}" target="_blank" rel="noopener noreferrer" style="background-color: #0E1A24; color: #FFFFFF; padding: 10px 16px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 13px; display: inline-block;">Abrir Carpeta en Google Drive</a>
                    </div>
                </div>`
            });
        } catch (mailErr) {
            console.warn('⚠️ [DRIVE CONFIRM] No se pudo enviar correo de confirmación interna:', mailErr.message);
        }
    }

    return res.status(200).json({
        ok: true,
        status,
        verifiedCount: uploaded.length,
        expectedCount: expectedFiles.length,
        missingCount: missing.length
    });
}

/**
 * Handler aislado para cotizaciones de Recintos Deportivos (Spec 042).
 * Persiste Fail-Safe en leads-state + Google Sheets ANTES de generar PDF o enviar SMTP.
 */
async function handleSportsQuote(req, res, { rawIp, startTimeMs }) {
    const body = (req && req.body && typeof req.body === 'object') ? req.body : {};
    const {
        comuna,
        nombre,
        email,
        telefono,
        institucion: rawInstitucion,
        notas: rawNotas,
        solicitaVisita: rawSolicitaVisita,
        attachmentsMeta
    } = body;

    if (!comuna || !nombre || !email || !telefono) {
        return res.status(400).json({ error: 'Faltan campos obligatorios en el formulario (nombre, email, teléfono o comuna).' });
    }

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(email) || String(email).length > 100) {
        return res.status(400).json({ error: 'El formato de correo electrónico no es válido.' });
    }

    const solicitaVisita = rawSolicitaVisita === true || rawSolicitaVisita === 'true' || rawSolicitaVisita === 'si';
    const notas = sanitizeLeadNotes(rawNotas, 1000);
    let declaredAttachments = [];
    if (solicitaVisita && Array.isArray(attachmentsMeta) && attachmentsMeta.length > 0) {
        const attachmentCheck = validateAttachmentMetadata(attachmentsMeta);
        if (!attachmentCheck.valid) {
            return res.status(400).json({ error: attachmentCheck.error });
        }
        declaredAttachments = attachmentCheck.files.map((f) => ({ name: f.name, size: f.size, ext: f.ext }));
    }

    // Whitelist estricta y límites por tipología (Constitución VI) — aborta con HTTP 400 antes de persistir/PDF/SMTP
    const valid = validarSolicitudDeportiva(body);
    if (!valid.valida) {
        return res.status(400).json({ error: valid.error });
    }

    const attribution = extractSanitizedAttribution(body);
    const institucion = sanitizeSheetText(rawInstitucion || '', 120);
    const sportsQuote = calcularPresupuestoDeportivo({ ...valid.normalized, area: valid.normalized.areaNum, comuna });

    const firstName = (nombre || '').trim().split(' ')[0] || 'Mandante';
    const calendarUrl = 'https://cal.com/cuatropuntas.com/visita-tecnica';
    const cleanClientPhone = (telefono || '').replace(/\D/g, '');
    const formattedClientPhone = cleanClientPhone.startsWith('56')
        ? cleanClientPhone
        : (cleanClientPhone.length === 9 ? `56${cleanClientPhone}` : cleanClientPhone);
    const normalizedEmail = normalizeEmail(email);

    let driveRateLimited = false;
    let uploadTicket = '';
    const quoteId = `q_${crypto.randomBytes(12).toString('hex')}`;
    const driveEngineMode = getDriveEngineMode();
    if (solicitaVisita) {
        const ipRate = await checkAndIncrementRateLimit(`rl:drive:ip:${rawIp}`, 4, 900);
        const leadKey = formattedClientPhone || normalizedEmail || 'anon';
        const leadRate = await checkAndIncrementRateLimit(`rl:drive:lead:${leadKey}`, 3, 3600);
        if (!ipRate.allowed || !leadRate.allowed) {
            driveRateLimited = true;
            console.warn(`⚠️ [DRIVE RATE LIMIT] Límite alcanzado para IP=${rawIp} lead=${leadKey}`);
        } else if (declaredAttachments.length > 0 && driveEngineMode === 'apps_script') {
            uploadTicket = crypto.randomBytes(16).toString('hex');
        }
    }

    // --- PERSISTENCIA FAIL-SAFE PREVIA (Constitución IV) ---
    await Promise.allSettled([
        (async () => {
            try {
                const existingPhoneLead = await hydrateLeadState(formattedClientPhone, { bypassCache: true });
                const nowTs = Date.now();
                const preservedEstado = isActiveVisitState(existingPhoneLead?.estado) ? existingPhoneLead.estado : 'COTIZADO';

                setLeadState(formattedClientPhone, {
                    name: nombre,
                    email: normalizedEmail,
                    estado: preservedEstado,
                    hasQuoted: true,
                    quotedAt: nowTs,
                    initialEmailSent: false,
                    vertical: 'deportivo',
                    tipo: sportsQuote.tipoDeportivo,
                    tipoDeportivo: sportsQuote.tipoDeportivo,
                    estandarDeportivo: sportsQuote.estandarDeportivo,
                    alcanceObra: sportsQuote.alcanceObra,
                    mandante: sportsQuote.mandante,
                    institucion,
                    iluminacionLed: sportsQuote.iluminacionLed,
                    cierreAlto: sportsQuote.cierreAlto,
                    terrenoComplejo: sportsQuote.terrenoComplejo,
                    areaNum: sportsQuote.areaNum,
                    comunaHuman: sportsQuote.comunaHuman,
                    sistema: sportsQuote.estandarDeportivo,
                    sistemaComercial: sportsQuote.estandarComercial,
                    proyectoResumen: sportsQuote.proyectoResumen,
                    ufMin: sportsQuote.ufMin,
                    ufMax: sportsQuote.ufMax,
                    minUF: sportsQuote.minUF,
                    maxUF: sportsQuote.maxUF,
                    permisos: sportsQuote.permisosData.adminBadge,
                    permisosKey: sportsQuote.permisosKey,
                    solicitaVisita,
                    notas,
                    declaredAttachments: solicitaVisita ? declaredAttachments : undefined,
                    ...attribution
                });
                await flushLeadState(formattedClientPhone);

                if (normalizedEmail) {
                    await syncEmailLeadByEmail(normalizedEmail, {
                        hasQuoted: true,
                        quotedAt: nowTs,
                        vertical: 'deportivo',
                        tipo: sportsQuote.tipoDeportivo,
                        tipoDeportivo: sportsQuote.tipoDeportivo,
                        estandarDeportivo: sportsQuote.estandarDeportivo,
                        alcanceObra: sportsQuote.alcanceObra,
                        mandante: sportsQuote.mandante,
                        institucion,
                        permisosKey: sportsQuote.permisosKey,
                        solicitaVisita,
                        notas,
                        ...attribution
                    });
                    await markBrevoLeadState(normalizedEmail, 'COTIZADO').catch(() => {});
                }
            } catch (stateErr) {
                console.warn('⚠️ No se pudo registrar estado deportivo previo en leads-state:', stateErr.message);
            }
        })(),
        persistLeadToGoogleSheets({
            vertical: 'deportivo',
            nombre,
            email,
            telefono: formattedClientPhone,
            tipo: sportsQuote.tipoComercial,
            alcance_obra: sportsQuote.alcanceLabel,
            estandar_deportivo: sportsQuote.estandarComercial,
            mandante: sportsQuote.mandanteLabel,
            institucion,
            adicionales: sportsQuote.adicionalesResumen,
            sistema: sportsQuote.estandarComercial,
            areaNum: sportsQuote.areaNum,
            pisosNum: 1,
            terminaciones: sportsQuote.alcanceLabel,
            comunaHuman: sportsQuote.comunaHuman,
            permisosData: sportsQuote.permisosData,
            minUF: sportsQuote.minUF,
            maxUF: sportsQuote.maxUF,
            totalEstimado: sportsQuote.ufMin,
            ...attribution
        })
    ]);

    const user = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';
    const pass = process.env.ZOHO_PASS;
    if (!pass) {
        console.error('ERROR: Variable de entorno ZOHO_PASS no configurada.');
        return res.status(500).json({ error: 'Error en el servidor de correo. Por favor escríbenos a contacto@cuatropuntas.com o intenta nuevamente más tarde.' });
    }

    const adminWaText = encodeURIComponent(
        `Hola ${firstName}, te escribo de Constructora Cuatropuntas respecto a tu solicitud de cotización deportiva para ${sportsQuote.proyectoResumen}. ¿Te parece si coordinamos una visita técnica a terreno para evaluar el recinto y afinar el presupuesto?`
    );
    const adminReplyWaUrl = `https://wa.me/${formattedClientPhone}?text=${adminWaText}`;

    const pdfBuffer = await generateSportsPdfBuffer({
        quote: sportsQuote,
        nombre,
        email,
        institucion,
        notas,
        calendarUrl
    });

    const emailData = buildSportsEmailData({
        quote: sportsQuote,
        nombre,
        email,
        institucion,
        notas,
        solicitaVisita,
        calendarUrl
    });

    const transporter = nodemailer.createTransport({
        host: 'smtp.zoho.com',
        port: 465,
        secure: true,
        connectionTimeout: 3000,
        greetingTimeout: 3000,
        socketTimeout: 4500,
        auth: { user, pass }
    });

    const mailToClient = {
        from: `"Constructora Cuatropuntas" <${user}>`,
        to: email,
        subject: emailData.subject,
        html: emailData.html,
        attachments: [
            {
                filename: `Cotizacion_Deportiva_Cuatropuntas_${firstName}_${sportsQuote.tipoDeportivo}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf'
            }
        ]
    };

    const stage1Results = await Promise.allSettled([
        solicitaVisita
            ? (driveRateLimited
                ? Promise.resolve({ enabled: false, status: 'rate_limited', folderId: null, folderUrl: null, scriptUrl: null })
                : initDriveFolderAndPdf({
                    nombre,
                    comuna,
                    phone: formattedClientPhone,
                    pdfBuffer,
                    pdfFileName: buildQuotePdfFileName(nombre, comuna),
                    attachmentsMeta: declaredAttachments,
                    origin: req.headers?.origin || '',
                    quoteId,
                    uploadTicket,
                    expectsUploads: declaredAttachments.length > 0,
                    timeoutMs: DRIVE_TIMEOUT_MS,
                    budgetDeadlineMs: startTimeMs + DRIVE_BUDGET_MS
                }))
            : Promise.resolve({ enabled: false, status: 'not_requested', folderId: null, folderUrl: null, scriptUrl: null }),
        transporter.sendMail(mailToClient)
    ]);

    const driveResult = stage1Results[0].status === 'fulfilled'
        ? stage1Results[0].value
        : { enabled: false, status: 'exception', detail: stage1Results[0].reason?.message || 'drive_error' };

    if (stage1Results[1].status === 'rejected') {
        throw stage1Results[1].reason;
    }

    const adminEmailData = buildSportsAdminEmailData({
        quote: sportsQuote,
        nombre,
        email,
        telefono,
        institucion,
        adminReplyWaUrl,
        solicitaVisita,
        notas,
        driveResult,
        declaredAttachments,
        attribution
    });

    const mailToAdmin = {
        from: `"Sitio Web Cuatropuntas" <${user}>`,
        to: 'contacto@cuatropuntas.com',
        subject: adminEmailData.subject,
        html: adminEmailData.html,
        attachments: [
            {
                filename: `Copia_Cotizacion_Deportiva_${nombre}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf'
            }
        ]
    };

    const safeDriveUrlForWa = driveResult && driveResult.enabled && isSafeDriveUrl(driveResult.folderUrl)
        ? driveResult.folderUrl
        : '';

    const stage2Results = await Promise.allSettled([
        transporter.sendMail(mailToAdmin),
        (async () => {
            try {
                setLeadState(formattedClientPhone, {
                    initialEmailSent: true,
                    driveFolderId: driveResult && driveResult.enabled ? driveResult.folderId : undefined,
                    driveFolderUrl: safeDriveUrlForWa || undefined,
                    driveUploadStatus: solicitaVisita
                        ? (driveResult && driveResult.enabled
                            ? (declaredAttachments.length > 0 ? 'pending' : 'not_needed')
                            : 'failed')
                        : undefined
                });
                await flushLeadState(formattedClientPhone);
            } catch (stateErr) {
                console.warn('⚠️ No se pudo actualizar confirmación post-envío en leads-state:', stateErr.message);
            }
        })(),
        (async () => {
            const token = process.env.WHATSAPP_TOKEN;
            const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || '1243578125508024';
            if (!token) return;
            const waController = new AbortController();
            const waTimer = setTimeout(() => waController.abort(), 2000);
            try {
                const adminMsg = buildSportsAdminWhatsAppMessage({
                    quote: sportsQuote,
                    nombre,
                    telefono,
                    email,
                    institucion,
                    formattedClientPhone,
                    solicitaVisita,
                    declaredAttachments,
                    safeDriveUrlForWa,
                    notas
                });

                await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        messaging_product: 'whatsapp',
                        recipient_type: 'individual',
                        to: '56979092027',
                        type: 'text',
                        text: { body: adminMsg }
                    }),
                    signal: waController.signal
                });
            } catch (waErr) {
                console.log('Aviso WhatsApp deportivo opcional no despachado:', waErr.message);
            } finally {
                clearTimeout(waTimer);
            }
        })()
    ]);

    if (stage2Results[0].status === 'rejected') {
        throw stage2Results[0].reason;
    }

    const sportsDriveUpload = buildClientDriveUploadPayload({
        solicitaVisita,
        declaredAttachments,
        driveResult,
        uploadTicket
    });

    return res.status(200).json({
        success: true,
        vertical: 'deportivo',
        message: 'Cotización deportiva generada y enviada correctamente',
        calendarUrl,
        ufMin: sportsQuote.ufMin,
        ufMax: sportsQuote.ufMax,
        minUF: sportsQuote.minUF,
        maxUF: sportsQuote.maxUF,
        ufM2Min: sportsQuote.ufM2Min,
        ufM2Max: sportsQuote.ufM2Max,
        alcanceObra: sportsQuote.alcanceObra,
        tipoComercial: sportsQuote.tipoComercial,
        estandarComercial: sportsQuote.estandarComercial,
        alcanceResumen: sportsQuote.alcanceResumen,
        exclusiones: sportsQuote.exclusiones,
        notaPermisos: sportsQuote.notaPermisos,
        solicitaVisita,
        driveUpload: sportsDriveUpload
    });
}

const quoteHandler = async (req, res) => {


    // Enable CORS
    res.setHeader('Access-Control-Allow-Credentials', true);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
    );

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
        const rawIp = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();

        // Confirmación verificada post-subida directa a Drive API v3 (autenticada por HMAC, sin BotGuard)
        if (req.body && req.body.action === 'confirm_drive_uploads') {
            return await handleConfirmDriveUploads(req, res, { rawIp });
        }

        const botCheck = isBotSubmission(req.body);

        if (botCheck.isBot) {
            console.log(`[BOT BLOCKED api/quote.js] Reason: ${botCheck.reason}. Name: ${req.body?.nombre}, Email: ${req.body?.email}`);
            // Responder con HTTP 200 para simular éxito y evitar que el bot reintente
            return res.status(200).json({ success: true, message: 'Cotización generada y enviada correctamente' });
        }

        const generalIpRate = await checkAndIncrementRateLimit(`rl:quote:ip:${rawIp}`, 20, 900);
        if (!generalIpRate.allowed) {
            return res.status(429).json({ error: 'Has enviado demasiadas solicitudes en pocos minutos. Intenta nuevamente más tarde.' });
        }

        if (isSportsQuotePayload(req.body)) {
            return await handleSportsQuote(req, res, { rawIp, startTimeMs: Date.now() });
        }

        const attribution = extractSanitizedAttribution(req.body);
        const presentAttribution = Object.fromEntries(Object.entries(attribution).filter(([, v]) => Boolean(v)));

        const {
            tipo,
            sistema: sistemaRaw,
            area,
            pisos,
            terminaciones,
            comuna,
            permisos,
            nombre,
            email,
            telefono,
            espacios_remodelar,
            notas: rawNotas,
            solicitaVisita: rawSolicitaVisita,
            attachmentsMeta
        } = req.body;

        // 2. Validación de campos obligatorios
        if (!tipo || !sistemaRaw || area === undefined || pisos === undefined || !terminaciones || !comuna || !nombre || !email || !telefono) {
            return res.status(400).json({ error: 'Faltan campos obligatorios en el formulario.' });
        }

        const solicitaVisita = rawSolicitaVisita === true || rawSolicitaVisita === 'true' || rawSolicitaVisita === 'si';
        const notas = sanitizeLeadNotes(rawNotas, 1000);
        let declaredAttachments = [];
        if (solicitaVisita && Array.isArray(attachmentsMeta) && attachmentsMeta.length > 0) {
            const attachmentCheck = validateAttachmentMetadata(attachmentsMeta);
            if (!attachmentCheck.valid) {
                return res.status(400).json({ error: attachmentCheck.error });
            }
            declaredAttachments = attachmentCheck.files.map(f => ({ name: f.name, size: f.size, ext: f.ext }));
        }

        // 3. Saneamiento y Límites Estrictos
        const areaNum = parseFloat(area);
        const pisosNum = parseInt(pisos);

        const isAmpliacion = tipo.toLowerCase().includes("segundo") || tipo.toLowerCase().includes("amplia");
        const isQuincho = tipo.toLowerCase().includes("quincho");
        const isRemodelacion = tipo.toLowerCase().includes("remodela");

        // Coherencia Total 1:1 (AGENTS.md §7): whitelist por categoría, sin fallbacks silenciosos.
        // Se aborta ANTES de generar PDF o despachar correos.
        const validacionMaterialidad = validarMaterialidadPorCategoria(tipo, sistemaRaw);
        if (!validacionMaterialidad.valida) {
            return res.status(400).json({ error: validacionMaterialidad.error });
        }
        const sistema = validacionMaterialidad.materialidad;

        const validacionTerminaciones = validarTerminacionesPorCategoriaYSistema(tipo, sistema, terminaciones);
        if (!validacionTerminaciones.valida) {
            return res.status(400).json({ error: validacionTerminaciones.error });
        }
        const terminacionesCanon = validacionTerminaciones.terminaciones;

        const minAllowedArea = isRemodelacion ? 3 : 10;

        if (isNaN(areaNum) || areaNum < minAllowedArea || areaNum > 5000) {
            return res.status(400).json({ error: `La superficie ingresada no es válida. Por favor ingresa un valor entre ${minAllowedArea} y 5000 m².` });
        }

        if (isNaN(pisosNum) || pisosNum < 1 || pisosNum > 4) {
            return res.status(400).json({ error: 'El número de pisos debe estar entre 1 y 4.' });
        }

        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!emailRegex.test(email) || email.length > 100) {
            return res.status(400).json({ error: 'El formato de correo electrónico no es válido.' });
        }

        const user = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';
        const pass = process.env.ZOHO_PASS;

        if (!pass) {
            console.error("ERROR: Variable de entorno ZOHO_PASS no configurada.");
            return res.status(500).json({ error: 'Error en el servidor de correo. Por favor escríbenos a contacto@cuatropuntas.com o intenta nuevamente más tarde.' });
        }

        const startTimeMs = Date.now();
        const firstName = (nombre || '').trim().split(' ')[0] || 'Cliente';
        const calendarUrl = "https://cal.com/cuatropuntas.com/visita-tecnica";

        const quote = calculateQuote({
            tipo,
            sistema,
            area: areaNum,
            pisos: pisosNum,
            terminaciones: terminacionesCanon,
            comuna,
            permisos,
            espacios_remodelar: (espacios_remodelar || '').trim()
        });

        const {
            totalEstimado,
            minUF,
            maxUF,
            permisosData,
            comunaHuman,
            isHumedoPuro,
            tipoHumedo,
            notasAlcance,
            commercial: quoteCommercial
        } = quote;

        const commercial = quoteCommercial || resolveCommercialLabels({
            tipo,
            sistema,
            area: areaNum,
            pisos: pisosNum,
            terminaciones,
            permisos,
            espacios_remodelar
        });

        // Enlace directo a WhatsApp para contacto interno comercial de Cuatropuntas
        const cleanClientPhone = (telefono || '').replace(/\D/g, '');
        const formattedClientPhone = cleanClientPhone.startsWith('56') ? cleanClientPhone : (cleanClientPhone.length === 9 ? `56${cleanClientPhone}` : cleanClientPhone);

        const adminWaText = encodeURIComponent(`Hola ${firstName}, te escribo de Constructora Cuatropuntas respecto a tu solicitud de cotización para ${commercial.proyectoResumen}. ¿Te parece si coordinamos una visita técnica a terreno para revisar los detalles de tu propiedad y afinar la propuesta?`);
        const adminReplyWaUrl = `https://wa.me/${formattedClientPhone}?text=${adminWaText}`;

        // --- GENERACIÓN DE PDF Y CORREO AL CLIENTE ---
        const pdfBuffer = await generatePdfBuffer({
            nombre,
            email,
            telefono,
            tipo,
            sistema,
            areaNum,
            pisosNum,
            terminaciones: terminacionesCanon,
            comuna,
            comunaHuman,
            factorComuna: quote.factorComuna,
            permisosData,
            minUF,
            maxUF,
            espacios_remodelar,
            notasAlcance,
            notas,
            calendarUrl,
            commercial
        });

        const emailData = generateEmailData({
            nombre,
            email,
            telefono,
            tipo,
            sistema,
            areaNum,
            pisosNum,
            terminaciones: terminacionesCanon,
            comuna,
            comunaHuman,
            factorComuna: quote.factorComuna,
            permisosData,
            minUF,
            maxUF,
            espacios_remodelar,
            notasAlcance,
            commercial,
            notas,
            solicitaVisita
        });

        const transporter = nodemailer.createTransport({
            host: 'smtp.zoho.com',
            port: 465,
            secure: true,
            connectionTimeout: 3000,
            greetingTimeout: 3000,
            socketTimeout: 4500,
            auth: {
                user: user,
                pass: pass
            }
        });

        const mailToClient = {
            from: `"Constructora Cuatropuntas" <${user}>`,
            to: email,
            subject: emailData.subject,
            html: emailData.html,
            attachments: [
                {
                    filename: `Cotizacion_Cuatropuntas_${firstName}_${tipo.replace(/\s+/g, '_')}.pdf`,
                    content: pdfBuffer,
                    contentType: 'application/pdf'
                }
            ]
        };

        // --- RATE LIMIT DRIVE CUANDO SOLICITA VISITA TÉCNICA ---
        const normalizedEmail = normalizeEmail(email);
        let driveRateLimited = false;
        let uploadTicket = '';
        const quoteId = `q_${crypto.randomBytes(12).toString('hex')}`;
        const driveEngineMode = getDriveEngineMode();
        if (solicitaVisita) {
            const leadKey = formattedClientPhone || normalizedEmail || 'anon';
            const ipRate = await checkAndIncrementRateLimit(`rl:drive:ip:${rawIp}`, 4, 900);
            const leadRate = await checkAndIncrementRateLimit(`rl:drive:lead:${leadKey}`, 3, 3600);
            if (!ipRate.allowed || !leadRate.allowed) {
                driveRateLimited = true;
                console.warn(`⚠️ [DRIVE RATE LIMIT] Límite alcanzado para IP=${rawIp} lead=${leadKey}`);
            } else if (declaredAttachments.length > 0 && driveEngineMode === 'apps_script') {
                uploadTicket = crypto.randomBytes(16).toString('hex');
            }
        }

        // --- ETAPA 1 CONCURRENTE (Sheets + Drive Init/PDF + SMTP Cliente) bajo presupuesto Fluid Compute ---
        const stage1Results = await Promise.allSettled([
            persistLeadToGoogleSheets({
                nombre,
                email,
                telefono: formattedClientPhone,
                tipo: commercial.tipoComercial,
                sistema: commercial.sistemaComercial,
                areaNum,
                pisosNum: commercial.noPisos ? 1 : pisosNum,
                terminaciones: terminacionesCanon,
                comunaHuman,
                permisosData,
                minUF,
                maxUF,
                totalEstimado,
                espacios_remodelar: (espacios_remodelar || '').trim(),
                ...attribution
            }),
            solicitaVisita
                ? (driveRateLimited
                    ? Promise.resolve({ enabled: false, status: 'rate_limited', folderId: null, folderUrl: null, scriptUrl: null })
                    : initDriveFolderAndPdf({
                        nombre,
                        comuna,
                        phone: formattedClientPhone,
                        pdfBuffer,
                        pdfFileName: buildQuotePdfFileName(nombre, comuna),
                        attachmentsMeta: declaredAttachments,
                        origin: req.headers?.origin || '',
                        quoteId,
                        uploadTicket,
                        expectsUploads: declaredAttachments.length > 0,
                        timeoutMs: DRIVE_TIMEOUT_MS,
                        budgetDeadlineMs: startTimeMs + DRIVE_BUDGET_MS
                    }))
                : Promise.resolve({ enabled: false, status: 'not_requested', folderId: null, folderUrl: null, scriptUrl: null }),
            transporter.sendMail(mailToClient)
        ]);

        const driveResult = stage1Results[1].status === 'fulfilled'
            ? stage1Results[1].value
            : { enabled: false, status: 'exception', detail: stage1Results[1].reason?.message || 'drive_error' };

        if (stage1Results[2].status === 'rejected') {
            throw stage1Results[2].reason;
        }

        const adminEmailData = generateAdminEmailData({
            nombre,
            firstName,
            email,
            telefono,
            commercial,
            espacios_remodelar,
            terminaciones: terminacionesCanon,
            comunaHuman,
            permisosData,
            minUF,
            maxUF,
            notasAlcance,
            adminReplyWaUrl,
            solicitaVisita,
            notas,
            driveResult,
            declaredAttachments
        });

        const mailToAdmin = {
            from: `"Sitio Web Cuatropuntas" <${user}>`,
            to: 'contacto@cuatropuntas.com',
            subject: adminEmailData.subject,
            html: adminEmailData.html,
            attachments: [
                {
                    filename: `Copia_Cotizacion_${nombre}.pdf`,
                    content: pdfBuffer,
                    contentType: 'application/pdf'
                }
            ]
        };

        const safeDriveUrlForWa = driveResult && driveResult.enabled && isSafeDriveUrl(driveResult.folderUrl)
            ? driveResult.folderUrl
            : '';

        const stage2Results = await Promise.allSettled([
            transporter.sendMail(mailToAdmin),
            (async () => {
                try {
                    const existingPhoneLead = await hydrateLeadState(formattedClientPhone, { bypassCache: true });
                    const nowTs = Date.now();
                    const preservedEstado = isActiveVisitState(existingPhoneLead?.estado) ? existingPhoneLead.estado : 'COTIZADO';

                    setLeadState(formattedClientPhone, {
                        name: nombre,
                        email: normalizedEmail,
                        estado: preservedEstado,
                        hasQuoted: true,
                        quotedAt: nowTs,
                        initialEmailSent: true,
                        tipo: tipo,
                        areaNum: areaNum,
                        comunaHuman: comunaHuman,
                        sistema: sistema,
                        sistemaComercial: commercial.sistemaComercial,
                        proyectoResumen: commercial.proyectoResumen,
                        minUF: minUF,
                        maxUF: maxUF,
                        permisos: permisosData ? permisosData.adminBadge : '',
                        permisosKey: permisos || 'Idea',
                        solicitaVisita: solicitaVisita,
                        notas: notas,
                        driveFolderId: driveResult && driveResult.enabled ? driveResult.folderId : undefined,
                        driveFolderUrl: safeDriveUrlForWa || undefined,
                        declaredAttachments: solicitaVisita ? declaredAttachments : undefined,
                        driveUploadStatus: solicitaVisita
                            ? (driveResult && driveResult.enabled
                                ? (declaredAttachments.length > 0 ? 'pending' : 'not_needed')
                                : 'failed')
                            : undefined,
                        ...presentAttribution
                    });
                    await flushLeadState(formattedClientPhone);

                    if (normalizedEmail) {
                        await syncEmailLeadByEmail(normalizedEmail, {
                            hasQuoted: true,
                            quotedAt: nowTs,
                            tipo: tipo,
                            permisosKey: permisos || 'Idea',
                            solicitaVisita: solicitaVisita,
                            notas: notas,
                            ...presentAttribution
                        });
                        await markBrevoLeadState(normalizedEmail, 'COTIZADO').catch(() => {});
                    }
                } catch (stateErr) {
                    console.warn('⚠️ No se pudo registrar estado en leads-state:', stateErr.message);
                }
            })(),
            (async () => {
                const token = process.env.WHATSAPP_TOKEN;
                const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || "1243578125508024";
                if (!token) return;
                const waController = new AbortController();
                const waTimer = setTimeout(() => waController.abort(), 2000);
                try {
                    const adminPhone = "56979092027";
                    const waNombre = neutralizeWhatsAppText(nombre, 80);
                    const waNotas = notas ? `\n*Notas*: ${neutralizeWhatsAppText(notas, 350)}` : '';
                    const waTerm = quote.isCasaHabitable ? `\n*Terminaciones*: Casa Habitable (sin terminaciones finas)` : '';
                    const waVisita = solicitaVisita
                        ? `\n*Visita Técnica*: SOLICITADA (${declaredAttachments.length} adjuntos)${safeDriveUrlForWa ? `\n*Carpeta Drive*: ${safeDriveUrlForWa}` : ''}`
                        : '';
                    const adminMsg = `*NUEVA COTIZACIÓN WEB CUATROPUNTAS*${solicitaVisita ? ' [VISITA TÉCNICA]' : ''}\n\n*Cliente*: ${waNombre}\n*Teléfono*: ${telefono}\n*Email*: ${email}\n*Proyecto*: ${commercial.proyectoResumen}\n*Sector*: ${comunaHuman.split(',')[0].trim()}\n*Estado DOM*: ${permisosData.adminBadge}\n*Rango*: ${minUF} a ${maxUF} UF${waTerm}${waVisita}${waNotas}\n\n*Contactar*: https://wa.me/${formattedClientPhone}`;

                    await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${token}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            messaging_product: "whatsapp",
                            recipient_type: "individual",
                            to: adminPhone,
                            type: "text",
                            text: { body: adminMsg }
                        }),
                        signal: waController.signal
                    });
                } catch (waErr) {
                    console.log("Aviso WhatsApp opcional no despachado:", waErr.message);
                } finally {
                    clearTimeout(waTimer);
                }
            })()
        ]);

        if (stage2Results[0].status === 'rejected') {
            throw stage2Results[0].reason;
        }

        const clientDriveUpload = buildClientDriveUploadPayload({
            solicitaVisita,
            declaredAttachments,
            driveResult,
            uploadTicket
        });

        res.status(200).json({ 
            success: true, 
            message: 'Cotización generada y enviada correctamente',
            calendarUrl: calendarUrl || null,
            totalEstimado,
            minUF,
            maxUF,
            isHumedoPuro: !!isHumedoPuro,
            tipoHumedo: tipoHumedo || null,
            notasAlcance: notasAlcance || [],
            solicitaVisita,
            driveUpload: clientDriveUpload
        });

    } catch (error) {
        console.error('Error generando o enviando cotización:', error);
        res.status(500).json({ error: 'Error interno en el servidor de cotizaciones' });
    }
};


module.exports = quoteHandler;
module.exports.calculateQuote = calculateQuote;
module.exports.resolveCommercialLabels = resolveCommercialLabels;
module.exports.normalizarTerminaciones = normalizarTerminaciones;
module.exports.validarTerminacionesPorCategoriaYSistema = validarTerminacionesPorCategoriaYSistema;
module.exports.analyzeRemodelingSpaces = analyzeRemodelingSpaces;
module.exports.getComunaLabel = getComunaLabel;
module.exports.getPermisosData = getPermisosData;
module.exports.getFactorComuna = getFactorComuna;
module.exports.sanitizeNotesForPdf = sanitizeNotesForPdf;
module.exports.persistLeadToGoogleSheets = persistLeadToGoogleSheets;
module.exports.generatePdfBuffer = generatePdfBuffer;
module.exports.generateEmailData = generateEmailData;
module.exports.generateAdminEmailData = generateAdminEmailData;



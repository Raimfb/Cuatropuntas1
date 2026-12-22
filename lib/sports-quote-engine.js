/**
 * lib/sports-quote-engine.js
 *
 * Spec 042: Motor de cotización paramétrica y builders de entregables 1:1
 * para la vertical de Recintos Deportivos (Multicanchas, Fútbol 7/Futsal, Tenis,
 * Camarines con Baños y Duchas, y Recinto de Gimnasio solo obra civil).
 *
 * Se ejecuta dentro de api/quote.js (0 nuevas Serverless Functions; cuota 11/12).
 */

const PDFDocument = require('pdfkit');
const { generateQrMatrix } = require('../api/_qrMatrix');
const {
    escapeHtml,
    buildQuoteFolderName,
    sanitizeLeadNotes,
    sanitizeHeaderValue,
    neutralizeWhatsAppText,
    formatReadableSize,
    isSafeDriveUrl
} = require('./drive-storage');
const {
    getFactorComuna,
    getComunaLabel,
    sanitizeNotesForPdf
} = require('./quote-shared');

const CALENDAR_URL = 'https://cal.com/cuatropuntas.com/visita-tecnica';

const SPORTS_TYPES = Object.freeze([
    'Multicancha',
    'Futbol7_Futsal',
    'Tenis',
    'Camarines',
    'Recinto_Gimnasio'
]);

const CANCHA_TYPES = Object.freeze([
    'Multicancha',
    'Futbol7_Futsal',
    'Tenis'
]);

const VALID_ALCANCES = Object.freeze([
    'ObraNueva',
    'RenovacionExistente'
]);

const VALID_PERMISOS = Object.freeze([
    'Idea',
    'Planos',
    'PermisoAprobado',
    'ArquitectoPropio'
]);

const VALID_MANDANTES = Object.freeze([
    'Colegio',
    'Condominio',
    'Club_Inversionista',
    'Empresa',
    'Particular'
]);

const MANDANTE_LABELS = Object.freeze({
    Colegio: 'Colegio / Establecimiento Educacional',
    Condominio: 'Condominio / Comunidad (Ley 21.442)',
    Club_Inversionista: 'Club Deportivo / Inversionista',
    Empresa: 'Empresa / Institución Privada',
    Particular: 'Mandante Particular'
});

const EXCLUSION_RENOVACION_TAXATIVA = 'No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno.';

const SPORTS_CATALOG = Object.freeze({
    Multicancha: {
        label: 'Multicancha',
        minArea: 300,
        maxArea: 1200,
        escalaThreshold: 0,
        alcanceBase: {
            ObraNueva: 'Subbase estabilizada, radier o carpeta asfáltica con pendiente 0,8%–1%, pintura/sellado deportivo, demarcación reglamentaria, arcos multifunción con tableros metálicos de básquetbol y cierre perimetral básico.',
            RenovacionExistente: 'Preparación superficial de losa existente, puente de adherencia/sellado, pintura acrílica o epóxica deportiva, demarcación reglamentaria y mantención de arcos/tableros según alcance.'
        },
        exclusionesTipologia: [
            'No incluye muros de contención mayores, empalmes eléctricos de media tensión ni obras anexas fuera del perímetro deportivo salvo cubicación en terreno.',
            'Derechos municipales y empalmes definitivos de mayor capacidad se cotizan al costo real tras factibilidad en terreno.'
        ],
        estandares: {
            Hormigon_Acrilico: {
                label: 'Hormigón H-30 + Pintura Acrílica / Epóxica',
                RenovacionExistente: { min: 1.2, max: 1.8 },
                ObraNueva: { min: 2.8, max: 3.8 }
            },
            Asfalto_Deportivo: {
                label: 'Carpeta Asfáltica + Sellado Acrílico',
                RenovacionExistente: { min: 1.6, max: 2.2 },
                ObraNueva: { min: 3.4, max: 4.5 }
            }
        }
    },
    Futbol7_Futsal: {
        label: 'Cancha de Fútbol 7 / Futsal',
        minArea: 600,
        maxArea: 2500,
        escalaThreshold: 0,
        alcanceBase: {
            ObraNueva: 'Subbase drenante compactada, carpeta deportiva seleccionada, demarcación reglamentaria, arcos oficiales y cierre perimetral base.',
            RenovacionExistente: 'Retiro o reacondicionamiento de carpeta existente, nivelación menor de superficie, instalación de nueva carpeta deportiva y demarcación reglamentaria.'
        },
        exclusionesTipologia: [
            'No incluye muros de contención mayores, empalmes eléctricos de media tensión ni obras anexas fuera del perímetro deportivo salvo cubicación en terreno.',
            'Derechos municipales y empalmes definitivos de mayor capacidad se cotizan al costo real tras factibilidad en terreno.'
        ],
        estandares: {
            Carpeta_Futsal: {
                label: 'Radier Pulido + Revestimiento Acrílico / Modular',
                RenovacionExistente: { min: 1.5, max: 2.0 },
                ObraNueva: { min: 2.5, max: 3.3 }
            },
            PastoSintetico_50mm: {
                label: 'Pasto Sintético 50 mm + Caucho / Sílice',
                RenovacionExistente: { min: 1.8, max: 2.3 },
                ObraNueva: { min: 3.1, max: 4.0 }
            }
        }
    },
    Tenis: {
        label: 'Cancha de Tenis',
        minArea: 500,
        maxArea: 900,
        escalaThreshold: 0,
        alcanceBase: {
            ObraNueva: 'Base nivelada con pendiente reglamentaria, canaleta de drenaje, superficie elegida, postes, red oficial, demarcación y cerco perimetral básico.',
            RenovacionExistente: 'Reacondicionamiento superficial sobre base existente, sellado/reposición de capa de juego y demarcación reglamentaria.'
        },
        exclusionesTipologia: [
            'No incluye muros de contención mayores, empalmes eléctricos de media tensión ni obras anexas fuera del perímetro deportivo salvo cubicación en terreno.',
            'Derechos municipales y empalmes definitivos de mayor capacidad se cotizan al costo real tras factibilidad en terreno.'
        ],
        estandares: {
            Arcilla_Tenis: {
                label: 'Subbase + Ladrillo Molido / Maicillo',
                RenovacionExistente: { min: 1.3, max: 1.8 },
                ObraNueva: { min: 3.2, max: 3.9 }
            },
            Dura_Acrilica: {
                label: 'Radier / Asfalto + Acrílico Multicapa',
                RenovacionExistente: { min: 1.5, max: 2.0 },
                ObraNueva: { min: 3.6, max: 4.4 }
            },
            Pasto_Sintetico_Tenis: {
                label: 'Pasto Sintético Fibrilado / Monofilamento',
                RenovacionExistente: { min: 1.7, max: 2.2 },
                ObraNueva: { min: 3.9, max: 4.8 }
            }
        }
    },
    Camarines: {
        label: 'Camarines con Baños y Duchas',
        minArea: 30,
        maxArea: 300,
        escalaThreshold: 50,
        alcanceBase: {
            ObraNueva: 'Obra civil húmeda completa, red sanitaria intensiva, impermeabilización integral, artefactos y grifería institucional, agua caliente, extracción forzada y tablero eléctrico SEC.',
            RenovacionExistente: 'Habilitación interior integral sobre recinto existente: impermeabilización de zonas húmedas, renovación de revestimientos, red sanitaria interior, artefactos institucionales, extracción y tablero SEC.'
        },
        exclusionesTipologia: [
            'Ampliación de matriz pública o planta elevadora de alcantarillado se cubican tras visita técnica en terreno.',
            'Empalmes definitivos de agua/alcantarillado/energía de mayor capacidad y derechos municipales se cotizan al costo real tras factibilidad.'
        ],
        estandares: {
            Funcional: {
                label: 'Funcional (Acero Galvanizado / Tabiquería RH / Cerámica estándar)',
                RenovacionExistente: { min: 15, max: 20 },
                ObraNueva: { min: 22, max: 28 }
            },
            Comercial: {
                label: 'Comercial (Albañilería / Hormigón, Porcelanato alto tráfico y Divisiones Fenólicas)',
                RenovacionExistente: { min: 19, max: 24 },
                ObraNueva: { min: 28, max: 35 }
            }
        }
    },
    Recinto_Gimnasio: {
        label: 'Recinto de Gimnasio (Solo Obra Civil)',
        minArea: 100,
        maxArea: 1500,
        escalaThreshold: 200,
        alcanceBase: {
            ObraNueva: 'Fundaciones, radier industrial reforzado, estructura metálica de acero galvanizado/estructural (altura libre >= 6 m bajo NCh 427/2369), cubierta, cerramientos e instalación eléctrica base.',
            RenovacionExistente: 'Habilitación de galpón o nave existente: radier afinado, cerramientos perimetrales, aislación térmica/acústica e instalación eléctrica base.'
        },
        exclusionesTipologia: [
            'Exclusión taxativa: incluye exclusivamente el recinto y obra civil; no incluye máquinas de musculación, equipamiento deportivo móvil, sonido ni mobiliario comercial.',
            'Derechos municipales y empalmes eléctricos definitivos de mayor capacidad se cotizan al costo real tras factibilidad en terreno.'
        ],
        estandares: {
            Basico_Estructura: {
                label: 'Básico Estructura (Estructura Acero + Zinc-alum + Radier)',
                RenovacionExistente: { min: 8, max: 12 },
                ObraNueva: { min: 16, max: 21 }
            },
            Intermedio_Aislado: {
                label: 'Intermedio Aislado (Acero + Panel Sándwich Térmico/Acústico + Radier)',
                RenovacionExistente: { min: 11, max: 15 },
                ObraNueva: { min: 21, max: 26 }
            }
        }
    }
});

function parseBooleanFlag(val) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const s = val.trim().toLowerCase();
        if (s === 'true' || s === '1' || s === 'si') return true;
    }
    return false;
}

function isSportsQuotePayload(body = {}) {
    if (!body || typeof body !== 'object') return false;
    if (String(body.vertical || '').trim().toLowerCase() === 'deportivo') return true;
    if (body.tipoDeportivo !== undefined && String(body.tipoDeportivo).trim() !== '') return true;
    const tipo = String(body.tipo || '').trim();
    return SPORTS_TYPES.includes(tipo);
}

function getSportsPermisosData(permisosKey = 'Idea', tipoDeportivo = '', alcanceObra = 'ObraNueva') {
    const esEdificacion = tipoDeportivo === 'Camarines' || tipoDeportivo === 'Recinto_Gimnasio';
    const notaDerechos = 'Derechos municipales y empalmes definitivos de mayor capacidad se cotizan al costo real tras factibilidad en terreno.';

    if (alcanceObra === 'RenovacionExistente') {
        const labelsRenov = {
            Idea: 'Evaluación técnica en terreno (Pertinencia DOM / certificación eléctrica SEC según alcance)',
            Planos: 'Planos existentes (Verificación técnica en terreno y certificación SEC según alcance)',
            PermisoAprobado: 'Permiso o carpeta previa disponible (Ejecución según evaluación técnica en terreno)',
            ArquitectoPropio: 'Con arquitecto patrocinante propio (Ejecución coordinada en terreno)'
        };
        const chosenLabel = labelsRenov[permisosKey] || labelsRenov.Idea;
        return {
            factor: 1.00,
            label: chosenLabel,
            adminBadge: `RENOVACIÓN / HABILITACIÓN — ${permisosKey || 'Idea'} (Evaluación DOM/SEC en terreno)`,
            badgeShort: 'Renov. / Terreno',
            badgePdf: 'Eval. Terreno (DOM/SEC)',
            gestionPdf: 'Eval. DOM/SEC en Terreno',
            step4Pdf: 'Entrega de carpeta técnica del constructor y recepción conforme en terreno.',
            notePdf: `Modalidad Renovación / Habilitación: no aplica recargo de diseño integral desde cero; la pertinencia de expediente DOM o certificación eléctrica SEC TE1 se confirma en visita técnica. ${notaDerechos}`
        };
    }

    const ambitoNormativo = esEdificacion
        ? 'DOM (CIP, Permiso de Edificación y Recepción Final Definitiva), SEC TE1 y normativa sanitaria Seremi cuando corresponda'
        : 'DOM (CIP, Permiso de Edificación y Recepción Final Definitiva) y certificación eléctrica SEC TE1 cuando corresponda';

    switch (permisosKey) {
        case 'PermisoAprobado':
            return {
                factor: 0.94,
                label: 'Permiso de Edificación DOM Aprobado (Solo ejecución de obra)',
                adminBadge: 'PERMISO DOM APROBADO (Solo ejecución obra deportiva)',
                badgeShort: 'Permiso DOM Listo',
                badgePdf: 'Permiso DOM Aprobado',
                gestionPdf: 'Solo Obra (Patrocinio Externo)',
                step4Pdf: 'Entrega de carpeta técnica del constructor (Libro de Obras, calidad y SEC).',
                notePdf: `Modalidad solo ejecución de obra con Permiso DOM aprobado. Cuatropuntas entrega carpeta técnica del constructor; la Recepción Final queda bajo el patrocinante externo. ${notaDerechos}`
            };
        case 'ArquitectoPropio':
            return {
                factor: 0.94,
                label: 'Arquitecto propio a cargo de la DOM (Solo ejecución de obra)',
                adminBadge: 'ARQUITECTO PROPIO (Solo ejecución obra deportiva)',
                badgeShort: 'Arq. Propio',
                badgePdf: 'Arq. Propio (Solo Obra)',
                gestionPdf: 'Solo Obra (Arq. Externo)',
                step4Pdf: 'Entrega de carpeta técnica del constructor bajo dirección del arquitecto propio.',
                notePdf: `Modalidad solo ejecución material de obra bajo tu arquitecto patrocinante externo, con entrega de carpeta técnica del constructor para Recepción Final. ${notaDerechos}`
            };
        case 'Planos':
            return {
                factor: 0.97,
                label: `Planos de arquitectura listos (Cálculo estructural y gestión ${ambitoNormativo})`,
                adminBadge: 'PLANOS LISTOS (Cálculo + Gestión DOM/SEC)',
                badgeShort: 'Con Planos',
                badgePdf: 'Planos Listos (DOM/SEC)',
                gestionPdf: 'DOM a Recepción Final*',
                step4Pdf: 'Gestión hasta Recepción Final Definitiva y certificación SEC en obra contratada.',
                notePdf: `Incluye ingeniería de cálculo y gestión ${ambitoNormativo} exclusivamente sobre la obra ejecutada por Cuatropuntas (excluye obras anexas de terceros o preexistencias sin regularizar). ${notaDerechos}`
            };
        case 'Idea':
        default:
            return {
                factor: 1.08,
                label: `Proyecto desde cero (Diseño, cálculo estructural y gestión ${ambitoNormativo})`,
                adminBadge: 'PROYECTO COMPLETO DEPORTIVO (Diseño + Cálculo + DOM/SEC + Obra)',
                badgeShort: 'Desde Cero',
                badgePdf: 'Diseño + DOM/SEC + Obra',
                gestionPdf: 'DOM a Recepción Final*',
                step4Pdf: 'Gestión hasta Recepción Final Definitiva y certificación SEC en obra contratada.',
                notePdf: `Modalidad Obra Nueva Integral: incluye diseño, cálculo estructural, obra civil y gestión ${ambitoNormativo} exclusivamente sobre lo ejecutado por Cuatropuntas (excluye obras anexas no contratadas o preexistencias sin regularizar). ${notaDerechos}`
            };
    }
}

function validarSolicitudDeportiva(input = {}) {
    const raw = (input && typeof input === 'object') ? input : {};
    const tipoDeportivo = String(raw.tipoDeportivo ?? raw.tipo ?? '').trim();
    const cfg = SPORTS_CATALOG[tipoDeportivo];
    if (!tipoDeportivo || !cfg) {
        return {
            valida: false,
            error: `Tipología deportiva no válida: "${tipoDeportivo.slice(0, 40)}". Opciones válidas: ${SPORTS_TYPES.join(', ')}.`
        };
    }

    const alcanceObra = String(raw.alcanceObra ?? '').trim();
    if (!VALID_ALCANCES.includes(alcanceObra)) {
        return {
            valida: false,
            error: `Modalidad de obra (alcanceObra) no válida: "${alcanceObra.slice(0, 40)}". Opciones válidas: ${VALID_ALCANCES.join(', ')}.`
        };
    }

    const estandarDeportivo = String(raw.estandarDeportivo ?? raw.sistema ?? '').trim();
    const estandarCfg = cfg.estandares[estandarDeportivo];
    if (!estandarDeportivo || !estandarCfg) {
        const opciones = Object.keys(cfg.estandares).join(', ');
        return {
            valida: false,
            error: `Estándar/superficie no permitido para ${cfg.label}: "${estandarDeportivo.slice(0, 40)}". Opciones válidas: ${opciones}.`
        };
    }

    const areaRaw = raw.area !== undefined ? raw.area : raw.areaNum;
    const areaStr = areaRaw === undefined || areaRaw === null ? '' : String(areaRaw).trim();
    const areaNum = (typeof areaRaw === 'number')
        ? areaRaw
        : (/^\d+(?:\.\d+)?$/.test(areaStr) ? Number(areaStr) : NaN);

    if (!Number.isFinite(areaNum) || areaNum < cfg.minArea || areaNum > cfg.maxArea) {
        return {
            valida: false,
            error: `La superficie ingresada para ${cfg.label} no es válida. Ingresa un valor entre ${cfg.minArea} y ${cfg.maxArea} m².`
        };
    }

    const permisosRaw = raw.permisos === undefined || raw.permisos === null ? '' : String(raw.permisos).trim();
    const permisosKey = permisosRaw || 'Idea';
    if (!VALID_PERMISOS.includes(permisosKey)) {
        return {
            valida: false,
            error: `Estado de permisos no válido: "${permisosKey.slice(0, 40)}". Opciones válidas: ${VALID_PERMISOS.join(', ')}.`
        };
    }

    const mandanteRaw = raw.mandante === undefined || raw.mandante === null ? '' : String(raw.mandante).trim();
    const mandante = mandanteRaw || 'Particular';
    if (!VALID_MANDANTES.includes(mandante)) {
        return {
            valida: false,
            error: `Tipo de mandante no válido: "${mandante.slice(0, 40)}". Opciones válidas: ${VALID_MANDANTES.join(', ')}.`
        };
    }

    const iluminacionLed = parseBooleanFlag(raw.iluminacionLed);
    const cierreAlto = parseBooleanFlag(raw.cierreAlto);
    const terrenoComplejo = parseBooleanFlag(raw.terrenoComplejo);

    if ((iluminacionLed || cierreAlto) && !CANCHA_TYPES.includes(tipoDeportivo)) {
        return {
            valida: false,
            error: `Los adicionales iluminacionLed y cierreAlto aplican únicamente a canchas (${CANCHA_TYPES.join(', ')}) y no están permitidos para ${cfg.label}.`
        };
    }

    if (terrenoComplejo && alcanceObra === 'RenovacionExistente') {
        return {
            valida: false,
            error: 'El adicional de movimiento de tierras complejo (terrenoComplejo) solo aplica a ObraNueva y no está permitido en RenovacionExistente.'
        };
    }

    return {
        valida: true,
        normalized: {
            tipoDeportivo,
            estandarDeportivo,
            alcanceObra,
            areaNum,
            permisosKey,
            mandante,
            iluminacionLed,
            cierreAlto,
            terrenoComplejo
        }
    };
}

function calcularPresupuestoDeportivo(params = {}) {
    const valid = validarSolicitudDeportiva(params);
    if (!valid.valida) {
        const err = new Error(valid.error);
        err.statusCode = 400;
        throw err;
    }

    const {
        tipoDeportivo,
        estandarDeportivo,
        alcanceObra,
        areaNum,
        permisosKey,
        mandante,
        iluminacionLed,
        cierreAlto,
        terrenoComplejo
    } = valid.normalized;

    const comuna = params.comuna || '';
    const cfg = SPORTS_CATALOG[tipoDeportivo];
    const estandarCfg = cfg.estandares[estandarDeportivo];
    const subTramo = estandarCfg[alcanceObra];

    // 1. Obra base sobre sub-tramo
    const baseMin = areaNum * subTramo.min;
    const baseMax = areaNum * subTramo.max;

    // 2. Multiplicadores sobre obra base
    const aplicaEscala = cfg.escalaThreshold > 0 && areaNum < cfg.escalaThreshold;
    const factorEscala = aplicaEscala ? { min: 1.10, max: 1.15 } : { min: 1.0, max: 1.0 };
    const factorTerreno = (alcanceObra === 'ObraNueva' && terrenoComplejo)
        ? { min: 1.12, max: 1.20 }
        : { min: 1.0, max: 1.0 };

    const permisosData = getSportsPermisosData(permisosKey, tipoDeportivo, alcanceObra);
    const factorPermisos = permisosData.factor;

    const obraMin = baseMin * factorEscala.min * factorTerreno.min * factorPermisos;
    const obraMax = baseMax * factorEscala.max * factorTerreno.max * factorPermisos;

    // 3. Adicionales fijos compatibles (solo canchas)
    const adicMin = (iluminacionLed ? 50 : 0) + (cierreAlto ? 45 : 0);
    const adicMax = (iluminacionLed ? 130 : 0) + (cierreAlto ? 120 : 0);

    // 4. Factor territorial privado y redondeo final
    const factorComuna = getFactorComuna(comuna);
    const ufMin = Math.round((obraMin + adicMin) * factorComuna);
    const ufMax = Math.round((obraMax + adicMax) * factorComuna);
    const ufM2Min = Number((ufMin / areaNum).toFixed(2));
    const ufM2Max = Number((ufMax / areaNum).toFixed(2));

    const formatter = new Intl.NumberFormat('es-CL');
    const minUF = formatter.format(ufMin);
    const maxUF = formatter.format(ufMax);

    const comunaHuman = getComunaLabel(comuna);
    const alcanceLabel = alcanceObra === 'ObraNueva'
        ? 'Obra Nueva Llave en Mano'
        : 'Renovación / Habilitación';
    const tipoComercial = cfg.label;
    const estandarComercial = estandarCfg.label;
    const mandanteLabel = MANDANTE_LABELS[mandante] || mandante;

    const adicionalesList = [];
    if (iluminacionLed) adicionalesList.push('Iluminación LED Nocturna + Proyecto SEC TE1');
    if (cierreAlto) adicionalesList.push('Cierre Perimetral Reforzado / Malla Alta');
    if (terrenoComplejo) adicionalesList.push('Movimiento de Tierras Complejo / Pendiente');
    const adicionalesResumen = adicionalesList.length > 0
        ? adicionalesList.join(' · ')
        : 'Sin adicionales especiales seleccionados';

    const alcanceResumen = cfg.alcanceBase[alcanceObra];
    const exclusiones = [...cfg.exclusionesTipologia];
    if (alcanceObra === 'RenovacionExistente') {
        exclusiones.push(EXCLUSION_RENOVACION_TAXATIVA);
    }

    const proyectoResumen = `${tipoComercial} — ${alcanceLabel} (${areaNum} m² · ${estandarComercial})`;

    return {
        vertical: 'deportivo',
        tipoDeportivo,
        tipoComercial,
        estandarDeportivo,
        estandarComercial,
        alcanceObra,
        alcanceLabel,
        areaNum,
        permisosKey,
        permisosData,
        mandante,
        mandanteLabel,
        iluminacionLed,
        cierreAlto,
        terrenoComplejo,
        aplicaEscala,
        factorEscala,
        factorTerreno,
        factorPermisos,
        factorComuna,
        subTramo,
        ufMin,
        ufMax,
        minUF,
        maxUF,
        ufM2Min,
        ufM2Max,
        comunaHuman,
        proyectoResumen,
        adicionalesList,
        adicionalesResumen,
        alcanceResumen,
        exclusiones,
        notaPermisos: permisosData.notePdf
    };
}

function resolveQuoteFromData(data = {}) {
    if (data && data.quote && data.quote.vertical === 'deportivo') {
        return data.quote;
    }
    return calcularPresupuestoDeportivo({
        tipoDeportivo: data.tipoDeportivo || data.tipo,
        estandarDeportivo: data.estandarDeportivo || data.sistema,
        alcanceObra: data.alcanceObra,
        area: data.area !== undefined ? data.area : data.areaNum,
        comuna: data.comuna,
        permisos: data.permisos || data.permisosKey || 'Idea',
        mandante: data.mandante || 'Particular',
        iluminacionLed: data.iluminacionLed,
        cierreAlto: data.cierreAlto,
        terrenoComplejo: data.terrenoComplejo
    });
}

/**
 * Builder 1: PDF oficial de 1 página Letter (Paleta SSOT: #05080B, #0E1A24, #00B4F0, #FFFFFF).
 */
async function generateSportsPdfBuffer(data = {}) {
    const q = resolveQuoteFromData(data);
    const nombre = String(data.nombre || 'Mandante').trim();
    const email = String(data.email || '').trim();
    const institucion = String(data.institucion || '').trim();
    const calendarUrl = data.calendarUrl || CALENDAR_URL;
    const notasPdf = sanitizeNotesForPdf(data.notas);

    const doc = new PDFDocument({ margin: 45, size: 'LETTER' });
    const buffers = [];
    doc.on('data', buffers.push.bind(buffers));

    const pdfPromise = new Promise((resolve) => {
        doc.on('end', () => resolve(Buffer.concat(buffers)));
    });

    // 1. Encabezado Institucional
    doc.rect(45, 42, 522, 4).fill('#00B4F0');
    doc.fontSize(16.5).font('Helvetica-Bold').fillColor('#0E1A24').text('CONSTRUCTORA CUATROPUNTAS', 45, 52);
    doc.save().fontSize(8.2).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
        .text('Arquitectura, Ingeniería & Obra Civil Deportiva  |  www.cuatropuntas.com', 45, 70).restore();

    const fechaEmision = new Date().toLocaleDateString('es-CL');
    doc.save().fontSize(7.8).font('Helvetica-Bold').fillOpacity(0.72).fillColor('#0E1A24')
        .text(`Fecha: ${fechaEmision}`, 400, 52, { width: 167, align: 'right' }).restore();
    doc.save().fontSize(7.8).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
        .text('Validez referencia: 30 días', 400, 64, { width: 167, align: 'right' }).restore();

    doc.save().strokeOpacity(0.18).strokeColor('#0E1A24').lineWidth(1).moveTo(45, 83).lineTo(567, 83).stroke().restore();

    // 2. Título y Datos del Mandante
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#05080B').text('ESTIMACIÓN REFERENCIAL DE INFRAESTRUCTURA DEPORTIVA', 45, 90);
    const clienteLine = institucion
        ? `Contacto: ${nombre}   |   Institución: ${institucion}   |   Email: ${email}`
        : `Contacto: ${nombre}   |   Email: ${email}   |   Región Metropolitana`;
    doc.save().fontSize(8).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
        .text(clienteLine, 45, 104, { width: 522, ellipsis: true, height: 12 }).restore();

    // 3. Parámetros Técnicos del Recinto
    const sec1Top = 119;
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#05080B').text('1. Parámetros Técnicos del Proyecto Deportivo', 45, sec1Top);

    const cardTop = sec1Top + 12;
    const cardHeight = 62;
    doc.save().fillOpacity(0.04).roundedRect(45, cardTop, 522, cardHeight, 4).fill('#0E1A24').restore();
    doc.save().strokeOpacity(0.18).roundedRect(45, cardTop, 522, cardHeight, 4).stroke('#0E1A24').restore();

    doc.fillColor('#0E1A24').fontSize(7.8).font('Helvetica');
    doc.text(`• Tipología: ${q.tipoComercial}`, 54, cardTop + 7, { width: 245, height: 11, ellipsis: true });
    doc.text(`• Modalidad: ${q.alcanceLabel}`, 54, cardTop + 19, { width: 245, height: 11, ellipsis: true });
    doc.text(`• Estándar: ${q.estandarComercial}`, 54, cardTop + 31, { width: 245, height: 12, ellipsis: true });
    doc.text(`• Superficie: ${q.areaNum} m²`, 54, cardTop + 45, { width: 245, height: 11, ellipsis: true });

    doc.text(`• Ubicación: ${q.comunaHuman}`, 305, cardTop + 7, { width: 254, height: 11, ellipsis: true });
    doc.text(`• Mandante: ${q.mandanteLabel}`, 305, cardTop + 19, { width: 254, height: 11, ellipsis: true });
    doc.text(`• Permisos: ${q.permisosData.badgePdf}`, 305, cardTop + 31, { width: 254, height: 11, ellipsis: true });
    doc.text(`• Adicionales: ${q.adicionalesResumen}`, 305, cardTop + 43, { width: 254, height: 16, ellipsis: true });

    let cursorY = cardTop + cardHeight + 6;
    if (notasPdf) {
        doc.save().fontSize(6.8).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24');
        doc.text(`Observaciones del mandante: ${notasPdf}`, 45, cursorY, { width: 522, height: 18, ellipsis: true, lineGap: 0.8 });
        doc.restore();
        cursorY += 20;
    }

    // 4. Estimación Económica Referencial (+IVA)
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#05080B').text('2. Estimación Económica Referencial (Valores Netos +IVA)', 45, cursorY);
    cursorY += 12;

    const priceBoxTop = cursorY;
    const priceSubnote = q.factorComuna > 1
        ? `Rango referencial equivalente a ${q.ufM2Min} – ${q.ufM2Max} UF/m² (+IVA), ajustado según tipo de obra, terreno y ubicación en la RM.`
        : `Rango referencial equivalente a ${q.ufM2Min} – ${q.ufM2Max} UF/m² (+IVA). Suma alzada definitiva sujeta a visita técnica en terreno.`;

    doc.save().fillOpacity(0.12).roundedRect(45, priceBoxTop, 522, 34, 4).fill('#00B4F0').restore();
    doc.save().strokeOpacity(0.45).roundedRect(45, priceBoxTop, 522, 34, 4).stroke('#00B4F0').restore();
    doc.fillColor('#05080B').fontSize(13.5).font('Helvetica-Bold')
        .text(`${q.minUF} UF  —  ${q.maxUF} UF netos (+IVA)`, 45, priceBoxTop + 5, { width: 522, align: 'center' });
    doc.fontSize(6.5).font('Helvetica').fillColor('#0E1A24')
        .text(priceSubnote, 48, priceBoxTop + 22, { width: 516, align: 'center', height: 11, ellipsis: true });

    cursorY = priceBoxTop + 40;

    // 5. Alcance Técnico Base y Exclusiones Taxativas
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#05080B').text('3. Alcance Base, Normativa y Exclusiones Taxativas', 45, cursorY);
    cursorY += 12;

    const scopeItems = [
        `• Alcance Base (${q.alcanceLabel}): ${q.alcanceResumen}`,
        ...q.exclusiones.map((ex) => `• ${ex}`),
        `• Permisos y Normativa: ${q.notaPermisos}`
    ];

    doc.save().fontSize(6.8).font('Helvetica').fillOpacity(0.78).fillColor('#0E1A24');
    for (const item of scopeItems) {
        const h = doc.heightOfString(item, { width: 522, lineGap: 1 });
        doc.text(item, 45, cursorY, { width: 522, lineGap: 1 });
        cursorY += h + 2.5;
    }
    doc.restore();

    // 6. Respaldo Contractual Art. 18 LGUC y Metodología en 4 Pasos
    cursorY += 3;
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#05080B').text('4. Respaldo Contractual (Art. 18 LGUC) y Ejecución en 4 Pasos', 45, cursorY);
    cursorY += 12;

    doc.save().fontSize(6.8).font('Helvetica').fillOpacity(0.75).fillColor('#0E1A24');
    const lgucLine = '• Contrato a suma alzada con itemizado cerrado tras inspección en terreno y garantías legales Art. 18 LGUC (10 años estructura, 5 instalaciones, 3 terminaciones).';
    doc.text(lgucLine, 45, cursorY, { width: 522, lineGap: 1 });
    cursorY += doc.heightOfString(lgucLine, { width: 522, lineGap: 1 }) + 5;
    doc.restore();

    const gridY = cursorY;
    const cardW = 124.5;
    const cardH = 42;
    const gap = 8;
    const stepsData = [
        { title: '1. Visita Inicial', desc: 'Visita exploratoria: conocer el espacio, medidas generales, ideas y dudas.' },
        { title: '2. Alcance y Presupuesto', desc: 'Estudios de especialidad si aplican y presupuesto a suma alzada.' },
        { title: '3. Ejecución', desc: 'Obra civil bajo normas chilenas, control SEC y plazos acordados.' },
        { title: '4. Entrega', desc: q.permisosData.step4Pdf }
    ];

    for (let i = 0; i < 4; i++) {
        const boxX = 45 + i * (cardW + gap);
        doc.save().fillOpacity(0.04).roundedRect(boxX, gridY, cardW, cardH, 4).fill('#0E1A24').restore();
        doc.save().strokeOpacity(0.20).roundedRect(boxX, gridY, cardW, cardH, 4).stroke('#0E1A24').restore();
        doc.fillColor('#0E1A24').fontSize(7.6).font('Helvetica-Bold').text(stepsData[i].title, boxX + 6, gridY + 5, { width: cardW - 12 });
        doc.save().fillOpacity(0.72).fillColor('#0E1A24').fontSize(6.3).font('Helvetica')
            .text(stepsData[i].desc, boxX + 6, gridY + 16, { width: cardW - 12, lineGap: 0.8 }).restore();
    }

    // 7. Siguiente Paso — Visita Técnica en Terreno + QR Vectorial
    const sec5Top = Math.max(gridY + cardH + 8, 616);
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#05080B').text('5. Siguiente Paso — Visita Técnica de Factibilidad en Terreno', 45, sec5Top);
    doc.save().fontSize(7.2).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
        .text('Agenda una primera visita exploratoria en tu recinto o terreno (RM) para conocer el espacio, tomar medidas generales, revisar ideas y responder dudas iniciales:', 45, sec5Top + 12, { width: 390 })
        .restore();

    const ctaY = sec5Top + 33;
    const btnW = 325;
    const btnH = 29;
    doc.roundedRect(45, ctaY, btnW, btnH, 6).fill('#00B4F0');
    doc.fillColor('#05080B').fontSize(9.5).font('Helvetica-Bold')
        .text('AGENDAR VISITA TÉCNICA A TERRENO', 45, ctaY + 9, { width: btnW, align: 'center' });
    doc.link(45, ctaY, btnW, btnH, calendarUrl);

    doc.save().fontSize(6.8).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
        .text('Haz clic en el botón o escanea el código QR para coordinar en Cal.com · contacto@cuatropuntas.com', 45, ctaY + 33, { width: btnW })
        .restore();

    const qrSize = 54;
    const qrX = 468;
    const qrY = sec5Top + 6;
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
    doc.save().fontSize(6.2).font('Helvetica-Bold').fillOpacity(0.72).fillColor('#0E1A24')
        .text('Escanear QR', qrX - 10, qrY + qrSize + 3, { width: qrSize + 20, align: 'center' }).restore();

    // 8. Pie de Página (fijo en 1 sola página Letter)
    doc.save().strokeOpacity(0.18).strokeColor('#0E1A24').lineWidth(1).moveTo(45, 720).lineTo(567, 720).stroke().restore();
    doc.save().fontSize(6.8).font('Helvetica').fillOpacity(0.72).fillColor('#0E1A24')
        .text('Constructora Cuatropuntas SpA · Santiago de Chile · www.cuatropuntas.com · contacto@cuatropuntas.com · Presupuesto referencial sujeto a visita técnica.', 45, 727, { width: 522, align: 'center' })
        .restore();

    doc.end();
    return await pdfPromise;
}

/**
 * Builder 2: Correo HTML al mandante (100% independiente de copy residencial).
 */
function buildSportsEmailData(data = {}) {
    const q = resolveQuoteFromData(data);
    const nombre = String(data.nombre || 'Mandante').trim();
    const firstName = nombre.split(' ')[0] || 'Mandante';
    const institucion = String(data.institucion || '').trim();
    const rawNotas = String(data.notas || '');
    const solicitaVisita = Boolean(data.solicitaVisita);
    const calendarUrl = data.calendarUrl || CALENDAR_URL;

    const cleanComuna = q.comunaHuman.split(',')[0].trim();
    const safeFirstName = escapeHtml(firstName);
    const safeInstitucion = institucion ? escapeHtml(institucion) : '';
    const safeNotas = sanitizeLeadNotes(rawNotas, 1000);
    const safeNotasHtml = safeNotas ? escapeHtml(safeNotas).replace(/\n/g, '<br>') : '';

    const subject = sanitizeHeaderValue(
        `📐 Estimación Referencial Obra Deportiva: ${q.tipoComercial} (${q.alcanceLabel}) en ${cleanComuna} — Cuatropuntas`,
        180
    );

    const gimnasioNota = q.tipoDeportivo === 'Recinto_Gimnasio'
        ? '<li><strong>Equipamiento de gimnasio:</strong> Constructora Cuatropuntas ejecuta íntegramente el recinto y la obra civil (estructura, radier, cerramientos, aislación y red eléctrica base). Las máquinas y equipamiento deportivo móvil son provistos por el mandante.</li>'
        : '';

    const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 620px; margin: auto; padding: 24px; color: #05080B; background-color: #FFFFFF; border: 1px solid rgba(14,26,36,0.14); border-radius: 12px;">
        <div style="text-align: center; border-bottom: 3px solid #00B4F0; padding-bottom: 16px; margin-bottom: 20px;">
            <h1 style="color: #0E1A24; margin: 0; font-size: 22px; letter-spacing: 0.5px;">CONSTRUCTORA CUATROPUNTAS</h1>
            <p style="color: rgba(14,26,36,0.72); font-weight: bold; margin: 4px 0 0 0; font-size: 13px;">Arquitectura, Ingeniería & Obra Civil Deportiva</p>
        </div>

        <p style="font-size: 16px; margin-bottom: 12px;">Estimado(a) <strong>${safeFirstName}</strong>,</p>
        <p style="font-size: 15px; line-height: 1.6; color: #0E1A24; margin-top: 0;">
            Agradecemos tu solicitud para evaluar el proyecto de <strong>${escapeHtml(q.tipoComercial)}</strong> en modalidad <strong>${escapeHtml(q.alcanceLabel)}</strong> (${q.areaNum} m²) en <strong>${escapeHtml(q.comunaHuman)}</strong>${safeInstitucion ? ` para <strong>${safeInstitucion}</strong>` : ''}. Ejecutamos obras deportivas y recintos civiles con especificación técnica chilena, contrato a suma alzada y respaldo normativo completo.
        </p>

        ${solicitaVisita ? `
        <div style="background-color: rgba(0,180,240,0.10); border: 1px solid rgba(0,180,240,0.35); border-radius: 6px; padding: 12px 16px; margin: 14px 0; font-size: 13.5px; color: #0E1A24;">
            <strong>Solicitud de Visita Técnica registrada:</strong> Nuestro equipo recibió tu solicitud. Si aún no escoges tu horario, puedes hacerlo directamente al final de este correo.
        </div>
        ` : ''}

        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.14); border-left: 4px solid #00B4F0; border-radius: 6px; padding: 18px; margin: 20px 0;">
            <h3 style="margin: 0 0 10px 0; color: #05080B; font-size: 16px;">Ficha Técnica y Estimación Referencial</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #0E1A24;">
                <tr><td style="padding: 4px 0; width: 38%;"><strong>Tipología:</strong></td><td>${escapeHtml(q.tipoComercial)}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Modalidad:</strong></td><td>${escapeHtml(q.alcanceLabel)}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Estándar / Superficie:</strong></td><td>${escapeHtml(q.estandarComercial)}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Superficie estimada:</strong></td><td>${q.areaNum} m²</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Adicionales:</strong></td><td>${escapeHtml(q.adicionalesResumen)}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Mandante:</strong></td><td>${escapeHtml(q.mandanteLabel)}${safeInstitucion ? ` · ${safeInstitucion}` : ''}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Sector / Comuna:</strong></td><td>${escapeHtml(q.comunaHuman)}</td></tr>
                <tr><td style="padding: 4px 0;"><strong>Permisos DOM / SEC:</strong></td><td>${escapeHtml(q.permisosData.label)}</td></tr>
                <tr>
                    <td style="padding: 8px 0 4px 0;"><strong>Inversión Estimada:</strong></td>
                    <td style="padding: 8px 0 4px 0;"><span style="background-color: rgba(0,180,240,0.18); color: #05080B; padding: 3px 9px; border-radius: 4px; font-size: 17px; font-weight: bold;">${escapeHtml(q.minUF)} a ${escapeHtml(q.maxUF)} UF</span> <span style="font-size: 12px; color: rgba(14,26,36,0.72);">netos (+IVA) · ref. ${q.ufM2Min}–${q.ufM2Max} UF/m²</span></td>
                </tr>
            </table>
            <p style="margin: 10px 0 0 0; font-size: 12px; color: rgba(14,26,36,0.72);">
                <strong>Normativa y Permisos:</strong> ${escapeHtml(q.notaPermisos)}<br>
                *Valores paramétricos referenciales. Adjuntamos el resumen PDF de 1 página con código QR de agendamiento.
            </p>
        </div>

        ${safeNotasHtml ? `
        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.22); border-radius: 6px; padding: 14px 16px; margin: 16px 0; font-size: 13.5px; color: #0E1A24;">
            <strong style="display:block; margin-bottom:6px; color:#05080B;">Observaciones registradas en tu solicitud:</strong>
            <div style="line-height: 1.55;">${safeNotasHtml}</div>
        </div>
        ` : ''}

        <div style="background-color: rgba(0,180,240,0.08); border: 1px solid rgba(0,180,240,0.35); border-left: 4px solid #00B4F0; border-radius: 6px; padding: 16px; margin: 20px 0;">
            <h4 style="margin: 0 0 8px 0; color: #05080B; font-size: 14px;">Alcance Base y Exclusiones Taxativas (${escapeHtml(q.tipoComercial)} · ${escapeHtml(q.alcanceLabel)})</h4>
            <p style="margin: 0 0 8px 0; font-size: 13px; line-height: 1.5; color: #0E1A24;"><strong>• Alcance Base Incluido:</strong> ${escapeHtml(q.alcanceResumen)}</p>
            ${q.exclusiones.map((ex) => `<p style="margin: 0 0 6px 0; font-size: 13px; line-height: 1.5; color: #0E1A24;">• ${escapeHtml(ex)}</p>`).join('')}
        </div>

        <div style="background-color: rgba(14,26,36,0.04); border: 1px solid rgba(14,26,36,0.14); border-left: 4px solid #0E1A24; border-radius: 8px; padding: 18px; margin: 20px 0;">
            <h3 style="margin: 0 0 10px 0; color: #05080B; font-size: 15px;">Contrato a Suma Alzada y Garantías Art. 18 LGUC</h3>
            <p style="margin: 0 0 8px 0; font-size: 13.5px; line-height: 1.55; color: #0E1A24;">
                • <strong>Presupuesto definitivo tras inspección:</strong> La propuesta final se entrega con itemizado detallado a suma alzada, plazos definidos y respaldo legal Art. 18 de la LGUC (10 años estructura, 5 años instalaciones y 3 años terminaciones).
            </p>
            <p style="margin: 0; font-size: 13.5px; line-height: 1.55; color: #0E1A24;">
                • <strong>Preguntas frecuentes clave:</strong>
            </p>
            <ul style="margin: 6px 0 0 18px; padding: 0; font-size: 13px; line-height: 1.55; color: #0E1A24;">
                <li><strong>Permisos y copropiedad:</strong> Evaluamos CIP, Permiso de Edificación y Recepción Final DOM, certificación eléctrica SEC TE1, accesibilidad Ley 20.422 en colegios y requisitos Ley 21.442 / D.S. 146 en condominios.</li>
                ${gimnasioNota}
                <li><strong>Preexistencias:</strong> En renovaciones sobre recintos o losas existentes comenzamos con una primera visita exploratoria en terreno para conocer el espacio, revisar tus ideas o referentes (fotos o bosquejos), tomar medidas generales aproximadas y responder dudas iniciales; los estudios detallados de pendientes, drenajes o estructura se realizan en etapa posterior solo si decides avanzar.</li>
            </ul>
        </div>

        <div style="text-align: center; margin: 26px 0 18px 0;">
            <a href="${calendarUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #00B4F0; color: #05080B; padding: 15px 30px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                Agendar Visita Técnica a Terreno
            </a>
            <p style="font-size: 12px; color: rgba(14,26,36,0.72); margin-top: 10px;">Coordinación técnica en toda la Región Metropolitana: Lunes a Viernes de 09:00 a 18:30 hrs</p>
        </div>

        <div style="text-align: center; border-top: 1px solid rgba(14,26,36,0.14); padding-top: 14px; margin-top: 20px;">
            <p style="margin: 0; font-size: 13px; color: rgba(14,26,36,0.72); font-weight: bold;">Constructora Cuatropuntas SpA</p>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: rgba(14,26,36,0.72);">Santiago de Chile · <a href="https://www.cuatropuntas.com/servicios/espacios-deportivos" style="color: #0E1A24; font-weight: 600; text-decoration: underline;">www.cuatropuntas.com/servicios/espacios-deportivos</a></p>
        </div>
    </div>
    `;

    return { subject, html };
}

/**
 * Builder 3: Correo HTML interno de alerta comercial.
 */
function buildSportsAdminEmailData(data = {}) {
    const q = resolveQuoteFromData(data);
    const {
        nombre = 'Lead',
        email = '',
        telefono = '',
        institucion = '',
        adminReplyWaUrl = '#',
        solicitaVisita = false,
        notas = '',
        driveResult = null,
        declaredAttachments = [],
        attribution = {}
    } = data;

    const firstName = String(nombre || 'Lead').trim().split(' ')[0] || 'Lead';
    const cleanNombre = sanitizeHeaderValue(nombre, 100);
    const cleanComunaShort = sanitizeHeaderValue(String(q.comunaHuman).split(',')[0].trim(), 60);
    const visitaPrefix = solicitaVisita ? '[VISITA TÉCNICA] ' : '';

    const subject = sanitizeHeaderValue(
        `${visitaPrefix}[DEPORTIVO] NUEVA COTIZACIÓN WEB: ${cleanNombre} (${q.proyectoResumen} - ${q.minUF}-${q.maxUF} UF) [${q.permisosData.badgeShort}] - ${cleanComunaShort}`,
        220
    );

    const safeNombre = escapeHtml(nombre);
    const safeFirstName = escapeHtml(firstName).toUpperCase();
    const safeEmail = escapeHtml(email);
    const safeTelefono = escapeHtml(telefono);
    const safeInstitucion = institucion ? escapeHtml(institucion) : '';
    const safeNotas = sanitizeLeadNotes(notas, 1000);
    const safeNotasHtml = safeNotas ? escapeHtml(safeNotas).replace(/\n/g, '<br>') : '';
    const attachments = Array.isArray(declaredAttachments) ? declaredAttachments.slice(0, 10) : [];

    const utmPairs = Object.entries(attribution || {})
        .filter(([, v]) => Boolean(v))
        .map(([k, v]) => `${escapeHtml(k)}=${escapeHtml(v)}`)
        .join(' · ');

    let driveSectionHtml = '';
    if (solicitaVisita) {
        const hasValidFolder = driveResult && driveResult.enabled && isSafeDriveUrl(driveResult.folderUrl);
        const filesListHtml = attachments.length > 0
            ? `${hasValidFolder ? '<p style="margin: 8px 0 0 0; font-size: 12px; color: #0E1A24;"><strong>Archivos declarados</strong> (pendientes de confirmación tras la carga desde el navegador):</p>' : ''}<ul style="margin: 6px 0 0 18px; padding: 0; font-size: 12.5px; color: #0E1A24;">${attachments.map((f) => `<li>${escapeHtml(f.name)} (${escapeHtml(formatReadableSize(f.size))})</li>`).join('')}</ul>`
            : `<p style="margin: 6px 0 0 0; font-size: 12.5px; color: rgba(14,26,36,0.72);">El prospecto solicitó visita técnica sin adjuntar archivos adicionales (carpeta creada con copia del PDF).</p>`;

        const driveActionHtml = hasValidFolder
            ? `<div style="margin-top: 12px;">
                    <a href="${escapeHtml(driveResult.folderUrl)}" target="_blank" rel="noopener noreferrer" style="background-color: #0E1A24; color: #FFFFFF; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 13px; display: inline-block;">
                        Abrir Carpeta en Google Drive (${escapeHtml(driveResult.folderName || buildQuoteFolderName(nombre, cleanComunaShort))})
                    </a>
               </div>`
            : `<p style="margin: 10px 0 0 0; font-size: 12px; color: #0E1A24;"><strong>Aviso Drive interno:</strong> ${driveResult && driveResult.status === 'disabled' ? 'Integración Google Drive aún no configurada en variables de entorno.' : `No se pudo crear automáticamente la carpeta en Drive (${escapeHtml((driveResult && (driveResult.detail || driveResult.status)) || 'sin detalle')}).`}</p>`;

        driveSectionHtml = `
        <div style="background-color: rgba(0,180,240,0.08); border: 1px solid rgba(0,180,240,0.35); border-left: 4px solid #00B4F0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
            <p style="margin: 0; font-weight: bold; color: #05080B; font-size: 14px;">SOLICITA VISITA TÉCNICA EN TERRENO (DEPORTIVO)</p>
            ${filesListHtml}
            ${driveActionHtml}
        </div>`;
    }

    const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #FFFFFF; border: 2px solid #00B4F0; border-radius: 8px; max-width: 620px;">
        <h2 style="color: #0E1A24; margin-top: 0;">NUEVA COTIZACIÓN DEPORTIVA WEB</h2>
        <p>El sistema registró el lead y emitió una estimación de <strong>${escapeHtml(q.minUF)} a ${escapeHtml(q.maxUF)} UF netos (+IVA)</strong>:</p>
        ${driveSectionHtml}
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold; width: 32%;">Contacto:</td><td style="padding: 8px;">${safeNombre}</td></tr>
            ${safeInstitucion ? `<tr><td style="padding: 8px; font-weight: bold;">Institución / Club:</td><td style="padding: 8px;"><strong>${safeInstitucion}</strong></td></tr>` : ''}
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Mandante:</td><td style="padding: 8px;">${escapeHtml(q.mandanteLabel)}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Email:</td><td style="padding: 8px;"><a href="mailto:${safeEmail}" style="color: #0E1A24;">${safeEmail}</a></td></tr>
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Teléfono:</td><td style="padding: 8px;"><a href="tel:${safeTelefono}" style="color: #0E1A24;">${safeTelefono}</a></td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Tipología:</td><td style="padding: 8px;"><strong>${escapeHtml(q.tipoComercial)}</strong> (${q.areaNum} m²)</td></tr>
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Modalidad:</td><td style="padding: 8px;"><strong>${escapeHtml(q.alcanceLabel)}</strong></td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Estándar:</td><td style="padding: 8px;">${escapeHtml(q.estandarComercial)}</td></tr>
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Adicionales:</td><td style="padding: 8px;">${escapeHtml(q.adicionalesResumen)}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold;">Ubicación:</td><td style="padding: 8px;">${escapeHtml(q.comunaHuman)}</td></tr>
            <tr style="background-color: rgba(0,180,240,0.12);"><td style="padding: 8px; font-weight: bold; color: #05080B;">Permisos DOM / SEC:</td><td style="padding: 8px; font-weight: bold; color: #05080B;">${escapeHtml(q.permisosData.adminBadge)}</td></tr>
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold;">Rango UF:</td><td style="padding: 8px; color: #0E1A24; font-weight: bold;">${escapeHtml(q.minUF)} a ${escapeHtml(q.maxUF)} UF netos (+IVA)</td></tr>
            ${safeNotasHtml ? `<tr><td style="padding: 8px; font-weight: bold; vertical-align: top;">Observaciones Lead:</td><td style="padding: 8px; font-size: 13px; color: #05080B;">${safeNotasHtml}</td></tr>` : ''}
            <tr style="background-color: rgba(14,26,36,0.04);"><td style="padding: 8px; font-weight: bold; vertical-align: top;">Exclusiones 1:1:</td><td style="padding: 8px; font-size: 12px; color: rgba(14,26,36,0.72);">${q.exclusiones.map((e) => escapeHtml(e)).join('<br>')}</td></tr>
            ${utmPairs ? `<tr><td style="padding: 8px; font-weight: bold;">Atribución Ads:</td><td style="padding: 8px; font-size: 12px; color: #0E1A24;">${utmPairs}</td></tr>` : ''}
        </table>

        <div style="text-align: center; margin: 24px 0;">
            <a href="${escapeHtml(adminReplyWaUrl)}" target="_blank" rel="noopener noreferrer" style="background-color: #00B4F0; color: #05080B; padding: 14px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                ESCRIBIR A ${safeFirstName} POR WHATSAPP
            </a>
            <p style="font-size: 12px; color: rgba(14,26,36,0.72); margin-top: 8px;">Abre WhatsApp con saludo e invitación a visita técnica pre-redactado</p>
        </div>
    </div>
    `;

    return { subject, html };
}

/**
 * Builder 4: Alerta WhatsApp al equipo comercial (+56 9 7909 2027).
 */
function buildSportsAdminWhatsAppMessage(data = {}) {
    const q = resolveQuoteFromData(data);
    const {
        nombre = '',
        telefono = '',
        email = '',
        institucion = '',
        formattedClientPhone = '',
        solicitaVisita = false,
        declaredAttachments = [],
        safeDriveUrlForWa = '',
        notas = ''
    } = data;

    const waNombre = neutralizeWhatsAppText(nombre, 80);
    const waInstitucion = institucion ? `\n*Institución*: ${neutralizeWhatsAppText(institucion, 80)}` : '';
    const waNotas = notas ? `\n*Notas*: ${neutralizeWhatsAppText(notas, 350)}` : '';
    const waVisita = solicitaVisita
        ? `\n*Visita Técnica*: SOLICITADA (${Array.isArray(declaredAttachments) ? declaredAttachments.length : 0} adjuntos)${safeDriveUrlForWa ? `\n*Carpeta Drive*: ${safeDriveUrlForWa}` : ''}`
        : '';

    return [
        `*NUEVA COTIZACIÓN DEPORTIVA CUATROPUNTAS*${solicitaVisita ? ' [VISITA TÉCNICA]' : ''}`,
        '',
        `*Contacto*: ${waNombre}${waInstitucion}`,
        `*Mandante*: ${q.mandanteLabel}`,
        `*Teléfono*: ${telefono}`,
        `*Email*: ${email}`,
        `*Proyecto*: ${q.proyectoResumen}`,
        `*Adicionales*: ${q.adicionalesResumen}`,
        `*Sector*: ${q.comunaHuman.split(',')[0].trim()}`,
        `*Permisos*: ${q.permisosData.adminBadge}`,
        `*Rango*: ${q.minUF} a ${q.maxUF} UF netos (+IVA)${waVisita}${waNotas}`,
        '',
        `*Contactar*: https://wa.me/${formattedClientPhone}`
    ].join('\n');
}

module.exports = {
    CALENDAR_URL,
    SPORTS_TYPES,
    CANCHA_TYPES,
    VALID_ALCANCES,
    VALID_PERMISOS,
    VALID_MANDANTES,
    MANDANTE_LABELS,
    EXCLUSION_RENOVACION_TAXATIVA,
    SPORTS_CATALOG,
    isSportsQuotePayload,
    getSportsPermisosData,
    validarSolicitudDeportiva,
    calcularPresupuestoDeportivo,
    generateSportsPdfBuffer,
    buildSportsEmailData,
    buildSportsAdminEmailData,
    buildSportsAdminWhatsAppMessage
};

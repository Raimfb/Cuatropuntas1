/**
 * api/_emailNurturing.js
 *
 * Spec 038: Motor de Secuencia Automatizada de Nurturing por Email (Día 3 y Día 7 en 4 Perfiles).
 * Prefijo `_` para excluir del límite de 12 Serverless Functions en Vercel Hobby (enrutado vía api/contact.js).
 */

const crypto = require('crypto');
const nodemailer = require('nodemailer');
const leadsState = require('../lib/leads-state');
const { escapeHtml } = require('../lib/drive-storage');

const PROFILES = {
    GUIA_DOM: 'PERFIL_GUIA_DOM',
    OBRA_MAYOR_INTEGRAL: 'PERFIL_OBRA_MAYOR_INTEGRAL',
    OBRA_MAYOR_EJECUCION: 'PERFIL_OBRA_MAYOR_EJECUCION',
    QUINCHO_REMODELACION: 'PERFIL_QUINCHO_REMODELACION'
};

const TRACKS = Object.freeze({
    EXPLORATORIO: 'EXPLORATORIO',
    VISITA_PENDIENTE: 'VISITA_PENDIENTE'
});

const HOUR_MS = 3600 * 1000;
const DAY3_MIN_MS = 72 * HOUR_MS;
const DAY5_MIN_MS = 120 * HOUR_MS;
const DAY7_MIN_MS = 168 * HOUR_MS;
const DAY15_MIN_MS = 360 * HOUR_MS;
const MAX_AGE_MS = 336 * HOUR_MS;
const MAX_AGE_EXPLORATORY_MS = 504 * HOUR_MS;
const CALCOM_LOOKBACK_MS = 25 * 24 * HOUR_MS;
const DEFAULT_MAX_BATCH = 12;
const DEFAULT_TIME_BUDGET_MS = 6000;
const MAX_PERMANENT_FAILURES = 2;

const BLOG_POSTS = Object.freeze({
    comparativaSistemas: {
        title: 'Acero Galvanizado vs Albañilería vs Panel SIP: Comparativa de costos y velocidad',
        url: 'https://www.cuatropuntas.com/blog/posts/acero-galvanizado-vs-albanileria-vs-sip'
    },
    aceroGalvanizado: {
        title: 'Vale la pena construir con Acero Galvanizado en Santiago',
        url: 'https://www.cuatropuntas.com/blog/posts/vale-la-pena-construir-con-acero-galvanizado'
    },
    antesConstruir: {
        title: '¿En qué debes fijarte antes de construir o ampliar tu casa en Santiago?',
        url: 'https://www.cuatropuntas.com/blog/posts/en-que-fijarse-antes-de-construir'
    },
    sumaAlzada: {
        title: 'Contrato de construcción a suma alzada: Cómo evitar cobros sorpresa',
        url: 'https://www.cuatropuntas.com/blog/posts/contrato-construccion-suma-alzada-proteger-patrimonio'
    },
    partidas: {
        title: '¿Qué son las Partidas de Construcción y por qué definen un presupuesto real?',
        url: 'https://www.cuatropuntas.com/blog/posts/que-son-las-partidas-de-construccion-y-por-que-son-importantes'
    },
    ampliacionEtapas: {
        title: 'Ampliación por etapas y faena limpia: Protocolos para cuidar la rutina del hogar',
        url: 'https://www.cuatropuntas.com/blog/posts/ampliacion-por-etapas-faena-limpia-rutina-hogar'
    },
    regularizarDom: {
        title: 'Regularizar ampliaciones ante la DOM: Impacto en tasación bancaria y venta',
        url: 'https://www.cuatropuntas.com/blog/posts/regularizar-ampliaciones-dom-tasacion-bancaria-venta'
    },
    permisosDom: {
        title: 'Permisos de edificación DOM en Santiago: Guía práctica',
        url: 'https://www.cuatropuntas.com/blog/posts/permisos-edificacion-dom-santiago-guia'
    },
    banoCocinaM2: {
        title: '¿Por qué remodelar un baño o cocina no se cobra por metro cuadrado?',
        url: 'https://www.cuatropuntas.com/blog/posts/por-que-remodelar-bano-cocina-no-se-cobra-por-metro-cuadrado'
    },
    cocinaCanerias: {
        title: 'Remodelación de cocinas: La trampa de cambiar muebles sin renovar cañerías y electricidad',
        url: 'https://www.cuatropuntas.com/blog/posts/remodelacion-de-cocinas-trampa-cambiar-muebles-renovar-canerias-gas-electricidad'
    },
    aislacionOguc: {
        title: 'Nueva Reglamentación Térmica OGUC en Santiago: Niveles de confort y precios',
        url: 'https://www.cuatropuntas.com/blog/posts/normativa-aislacion-termica-oguc-santiago-precios'
    }
});

const EXPLORATORY_VISIT_DESC = 'primera visita exploratoria en terreno para conocer el espacio, revisar tus ideas o referentes (fotos o bosquejos), tomar medidas generales aproximadas y responder tus dudas iniciales sobre alcances y etapas. Los estudios de especialidad (suelo, cálculo, topografía o instalaciones) y el itemizado detallado se desarrollan posteriormente solo si decides avanzar.';

const RESERVED_TEST_DOMAINS = new Set([
    'ejemplo.cl',
    'ejemplo.com',
    'example.com',
    'example.org',
    'example.net',
    'test.cl',
    'test.com',
    'localhost',
    'invalid'
]);
const RESERVED_TEST_TLDS = ['.example', '.test', '.invalid', '.localhost'];

function isReservedTestEmail(email) {
    const norm = leadsState.normalizeEmail(email);
    const atIdx = norm.lastIndexOf('@');
    if (atIdx < 0) return false;
    const domain = norm.slice(atIdx + 1).replace(/\.+$/, '');
    if (!domain) return false;
    if (RESERVED_TEST_DOMAINS.has(domain)) return true;
    return RESERVED_TEST_TLDS.some(tld => domain === tld.slice(1) || domain.endsWith(tld));
}

const CAL_URL = 'https://cal.com/cuatropuntas.com/visita-tecnica';
const COTIZADOR_URL = 'https://www.cuatropuntas.com/#cotizador';
const WA_URL = 'https://wa.me/56927384075';

function normalizeAscii(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function safeTokenCompare(expected, provided) {
    if (!expected || !provided) return false;
    const hExpected = crypto.createHash('sha256').update(String(expected), 'utf8').digest();
    const hProvided = crypto.createHash('sha256').update(String(provided), 'utf8').digest();
    return crypto.timingSafeEqual(hExpected, hProvided);
}

function getCronSecret() {
    return (process.env.CRON_SECRET || '').trim();
}

function getUnsubSecret() {
    return (process.env.NURTURING_UNSUB_SECRET || process.env.CRON_SECRET || '').trim();
}

function signUnsubscribeToken(email) {
    const secret = getUnsubSecret();
    const normEmail = leadsState.normalizeEmail(email);
    if (!secret || !normEmail) return null;
    return crypto.createHmac('sha256', secret).update(normEmail).digest('hex');
}

function verifyUnsubscribeToken(email, token) {
    const expected = signUnsubscribeToken(email);
    if (!expected || !token) return false;
    return safeTokenCompare(expected, String(token).trim());
}

function buildUnsubscribeUrl(email) {
    const normEmail = leadsState.normalizeEmail(email);
    const token = signUnsubscribeToken(normEmail);
    if (!normEmail || !token) return 'https://www.cuatropuntas.com/politicas';
    return `https://www.cuatropuntas.com/api/unsubscribe?email=${encodeURIComponent(normEmail)}&token=${encodeURIComponent(token)}`;
}

function isAuthorizedCronRequest(req) {
    const secret = getCronSecret();
    if (!secret) return false;
    const headers = (req && req.headers) || {};
    const authHeader = headers.authorization || headers.Authorization || '';
    const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
    if (!match) return false;
    return safeTokenCompare(secret, match[1].trim());
}

function isQuoteRecord(rec) {
    if (!rec || typeof rec !== 'object') return false;
    if (rec.hasQuoted === true) return true;
    if (rec.estado === 'COTIZADO') return true;
    if (Number(rec.areaNum) > 0) return true;
    if (Boolean(rec.minUF) && rec.minUF !== 0 && rec.minUF !== '0') return true;
    return false;
}

function getRecordTimestamp(rec, preferQuoted = false) {
    if (!rec) return 0;
    const candidates = preferQuoted
        ? [rec.quotedAt, rec.createdAt, Date.parse(rec.timestamp || ''), rec.updatedAt]
        : [rec.createdAt, Date.parse(rec.timestamp || ''), rec.updatedAt];
    for (const val of candidates) {
        const num = Number(val);
        if (Number.isFinite(num) && num > 0) return num;
    }
    return 0;
}

function classifyQuotedProfile(quoteRec) {
    if (!quoteRec || quoteRec.vertical === 'deportivo') return null;
    const tipoNorm = normalizeAscii(quoteRec.tipo || quoteRec.proyectoResumen || '');
    if (!tipoNorm) return null;

    if (tipoNorm.includes('quincho')) {
        return { profile: PROFILES.QUINCHO_REMODELACION, variant: 'quincho' };
    }
    if (tipoNorm.includes('remodela')) {
        return { profile: PROFILES.QUINCHO_REMODELACION, variant: 'remodelacion' };
    }
    if (tipoNorm.includes('casa') || tipoNorm.includes('segundo') || tipoNorm.includes('amplia')) {
        const rawPerm = String(quoteRec.permisosKey || quoteRec.permisos || '').trim();
        const permNorm = normalizeAscii(rawPerm);
        const isEjecucion =
            permNorm === 'permisoaprobado' ||
            permNorm === 'arquitectopropio' ||
            permNorm.includes('permiso dom aprobado') ||
            permNorm.includes('arquitecto propio');

        if (isEjecucion) {
            return { profile: PROFILES.OBRA_MAYOR_EJECUCION, variant: 'ejecucion' };
        }
        return { profile: PROFILES.OBRA_MAYOR_INTEGRAL, variant: 'integral' };
    }

    return null;
}

function resolveFieldValue(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'object') return String(value.optionValue || value.value || value.address || '').trim();
    return String(value).trim();
}

function extractNormalizedPhoneFromEntry(entry, data = {}) {
    const rawCandidate = data.phone || data.telefono || '';
    if (rawCandidate && !String(rawCandidate).includes('@')) {
        const norm = leadsState.normalizePhone(rawCandidate);
        if (norm) return norm;
    }
    const key = entry && typeof entry.key === 'string' ? entry.key : '';
    const keyMatch = key.match(/^lead:(\d{8,15})$/);
    if (keyMatch) {
        return leadsState.normalizePhone(keyMatch[1]);
    }
    return '';
}

function collectActiveCalcomContacts(rawBookings = [], emails = new Set(), phones = new Set()) {
    for (const raw of rawBookings) {
        if (!raw || typeof raw !== 'object') continue;
        const status = String(raw.status || '').trim().toLowerCase();
        if (status === 'cancelled' || status === 'rejected') continue;

        const responses = raw.bookingFieldsResponses || raw.responses || {};
        const attendees = Array.isArray(raw.attendees) ? raw.attendees : [];

        const rawEmail = leadsState.normalizeEmail(raw.email || resolveFieldValue(responses.email));
        if (rawEmail && rawEmail.includes('@')) emails.add(rawEmail);

        const respPhone = leadsState.normalizePhone(
            resolveFieldValue(responses.attendeePhoneNumber) ||
            resolveFieldValue(responses.phone) ||
            resolveFieldValue(responses.telefono)
        );
        if (respPhone) phones.add(respPhone);

        for (const attendee of attendees) {
            if (!attendee || typeof attendee !== 'object') continue;
            const aEmail = leadsState.normalizeEmail(attendee.email);
            if (aEmail && aEmail.includes('@')) emails.add(aEmail);
            const aPhone = leadsState.normalizePhone(resolveFieldValue(attendee.phoneNumber));
            if (aPhone) phones.add(aPhone);
        }
    }
    return { emails, phones };
}

async function fetchActiveCalcomBookings({ nowTs = Date.now(), timeoutMs = 2000, calcomBookingsFetcher = null } = {}) {
    const emails = new Set();
    const phones = new Set();

    if (typeof calcomBookingsFetcher === 'function') {
        try {
            const rawList = await calcomBookingsFetcher({ nowTs });
            if (!Array.isArray(rawList)) {
                return { checked: false, emails, phones };
            }
            collectActiveCalcomContacts(rawList, emails, phones);
            return { checked: true, emails, phones };
        } catch (err) {
            console.warn('⚠️ [NURTURING CALCOM CHECK] Error en fetcher personalizado (fail-open):', err.message);
            return { checked: false, emails, phones };
        }
    }

    const calcomKey = String(process.env.CALCOM_API_KEY || '').trim();
    if (!calcomKey) {
        return { checked: false, emails, phones };
    }

    const apiVersion = String(process.env.CALCOM_BOOKINGS_API_VERSION || '2026-05-01').trim();
    const afterStart = new Date(nowTs - CALCOM_LOOKBACK_MS).toISOString();
    let cursor = null;

    try {
        for (let page = 0; page < 3; page += 1) {
            const params = new URLSearchParams({ afterStart, limit: '100' });
            if (cursor) params.set('cursor', cursor);

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            let resp;
            try {
                resp = await fetch(`https://api.cal.com/v2/bookings?${params.toString()}`, {
                    headers: {
                        Authorization: `Bearer ${calcomKey}`,
                        Accept: 'application/json',
                        'cal-api-version': apiVersion
                    },
                    signal: controller.signal
                });
            } finally {
                clearTimeout(timer);
            }

            if (!resp || !resp.ok) {
                console.warn(`⚠️ [NURTURING CALCOM CHECK] HTTP ${resp ? resp.status : 'NO_RESP'} (fail-open).`);
                return { checked: false, emails, phones };
            }

            const json = await resp.json().catch(() => null);
            const rows = json && Array.isArray(json.data) ? json.data : [];
            collectActiveCalcomContacts(rows, emails, phones);

            cursor = json && json.pagination ? json.pagination.nextCursor : null;
            if (!cursor || rows.length === 0) break;
        }
        return { checked: true, emails, phones };
    } catch (err) {
        console.warn('⚠️ [NURTURING CALCOM CHECK] Error consultando Cal.com API v2 (fail-open):', err.message);
        return { checked: false, emails, phones };
    }
}

/**
 * Consolida registros `lead:*` por email normalizado, aplica reglas de parada
 * y determina perfil exclusivo + carril (EXPLORATORIO o VISITA_PENDIENTE) + día pendiente.
 */
function consolidateAndClassifyLeads(records = [], unsubMap = new Map(), nurturingMap = new Map(), nowTs = Date.now(), options = {}) {
    const grouped = new Map();
    const recordKeyMap = new WeakMap();
    const phonesByEmail = new Map();
    const visitPhones = new Set();

    for (const entry of records) {
        const data = entry && entry.data ? entry.data : entry;
        if (!data || typeof data !== 'object') continue;
        const rawKey = entry && typeof entry.key === 'string' ? entry.key.replace(/^lead:/, '') : '';
        const phone = extractNormalizedPhoneFromEntry(entry, data);
        if (phone && leadsState.hasActiveVisitRecord(data)) {
            visitPhones.add(phone);
        }
        const email = leadsState.normalizeEmail(data.email);
        if (!email || !email.includes('@')) continue;

        recordKeyMap.set(data, rawKey || phone || `email:${email}`);
        if (!grouped.has(email)) grouped.set(email, []);
        grouped.get(email).push(data);
        if (phone) {
            if (!phonesByEmail.has(email)) phonesByEmail.set(email, new Set());
            phonesByEmail.get(email).add(phone);
        }
    }

    const blockTestDomains = Boolean(options && options.blockTestDomains);
    const calcomBooked = options && options.calcomBooked ? options.calcomBooked : null;
    const calcomEmails = calcomBooked && calcomBooked.emails instanceof Set ? calcomBooked.emails : null;
    const calcomPhones = calcomBooked && calcomBooked.phones instanceof Set ? calcomBooked.phones : null;
    const candidates = [];
    const skipped = [];

    for (const [email, recs] of grouped.entries()) {
        if (blockTestDomains && isReservedTestEmail(email)) {
            skipped.push({ email, reason: 'TEST_DOMAIN_BLOCKED' });
            continue;
        }

        if (unsubMap.get(email)) {
            skipped.push({ email, reason: 'UNSUBSCRIBED' });
            continue;
        }

        const activeVisitRecs = recs.filter(r => leadsState.hasActiveVisitRecord(r));
        if (activeVisitRecs.length > 0) {
            const reason = activeVisitRecs.some(r => r.estado === leadsState.VISIT_STATES.CONFIRMADA || Boolean(r.visitConfirmedAt))
                ? 'VISITA_CONFIRMADA'
                : (activeVisitRecs.some(r => r.estado === leadsState.VISIT_STATES.AGENDADA) ? 'VISITA_AGENDADA' : 'BOOKING_ACTIVO');
            skipped.push({ email, reason });
            continue;
        }

        const emailPhones = phonesByEmail.get(email) || new Set();
        if ([...emailPhones].some(p => visitPhones.has(p))) {
            skipped.push({ email, reason: 'VISITA_POR_TELEFONO' });
            continue;
        }

        if (calcomBooked && (
            (calcomEmails && calcomEmails.has(email)) ||
            (calcomPhones && [...emailPhones].some(p => calcomPhones.has(p)))
        )) {
            skipped.push({ email, reason: 'CALCOM_BOOKING_ACTIVO' });
            continue;
        }

        const quotedRecords = recs.filter(isQuoteRecord);
        const classifiableQuoted = quotedRecords.filter(r => classifyQuotedProfile(r) !== null);
        const isBrevoGuide = (r) => r.nurturingProvider === 'brevo' || r.guia === 'comparativa-contrato' || r.estado === 'LEAD_COMPARATIVA_CONTRATO';
        const brevoRecords = recs.filter(r => !isQuoteRecord(r) && isBrevoGuide(r));
        const guideRecords = recs.filter(r => !isQuoteRecord(r) && !isBrevoGuide(r) && (r.estado === 'LEAD_GUIA_DOM' || Boolean(r.guia)));

        let classification = null;
        let selectedLead = null;
        let originTs = 0;

        if (classifiableQuoted.length > 0) {
            classifiableQuoted.sort((a, b) => getRecordTimestamp(b, true) - getRecordTimestamp(a, true));
            selectedLead = classifiableQuoted[0];
            classification = classifyQuotedProfile(selectedLead);
            originTs = getRecordTimestamp(selectedLead, true);
        } else if (quotedRecords.length > 0) {
            skipped.push({ email, reason: 'UNCLASSIFIABLE_TIPO' });
            continue;
        } else if (guideRecords.length > 0) {
            guideRecords.sort((a, b) => (Number(b.updatedAt) || getRecordTimestamp(b, false)) - (Number(a.updatedAt) || getRecordTimestamp(a, false)));
            selectedLead = guideRecords[0];
            const guiaNorm = normalizeAscii(selectedLead.guia || '');
            classification = {
                profile: PROFILES.GUIA_DOM,
                variant: guiaNorm.includes('recepcion') ? 'recepcion-final' : 'permiso-edificacion'
            };
            originTs = getRecordTimestamp(selectedLead, false);
        } else if (brevoRecords.length > 0) {
            skipped.push({ email, reason: 'MANAGED_BY_BREVO' });
            continue;
        } else {
            skipped.push({ email, reason: 'COLD_NO_PROFILE' });
            continue;
        }

        if (!originTs || originTs > nowTs) {
            skipped.push({ email, reason: 'INVALID_ORIGIN_TS' });
            continue;
        }

        const track = (classification.profile !== PROFILES.GUIA_DOM && Boolean(selectedLead && selectedLead.solicitaVisita === true))
            ? TRACKS.VISITA_PENDIENTE
            : TRACKS.EXPLORATORIO;
        const isExploratory = track === TRACKS.EXPLORATORIO;
        const firstDay = isExploratory ? 5 : 3;
        const secondDay = isExploratory ? 15 : 7;
        const firstMinMs = isExploratory ? DAY5_MIN_MS : DAY3_MIN_MS;
        const secondMinMs = isExploratory ? DAY15_MIN_MS : DAY7_MIN_MS;
        const maxAgeMs = isExploratory ? MAX_AGE_EXPLORATORY_MS : MAX_AGE_MS;
        const expiredReason = isExploratory ? 'EXPIRED_21D' : 'EXPIRED_14D';

        const elapsedMs = nowTs - originTs;
        if (elapsedMs < firstMinMs) {
            skipped.push({ email, profile: classification.profile, track, reason: 'TOO_EARLY' });
            continue;
        }
        if (elapsedMs >= maxAgeMs) {
            skipped.push({ email, profile: classification.profile, track, reason: expiredReason });
            continue;
        }

        const nurtState = nurturingMap.get(email) || null;
        const sameSequence = Boolean(
            nurtState &&
            nurtState.profile === classification.profile &&
            (!nurtState.track || nurtState.track === track) &&
            (!nurtState.originTs || Math.abs(Number(nurtState.originTs) - originTs) < 60000)
        );

        if (sameSequence && Number(nurtState.failures || 0) >= MAX_PERMANENT_FAILURES) {
            skipped.push({ email, profile: classification.profile, track, reason: 'PERMANENT_BOUNCE_QUARANTINE' });
            continue;
        }

        // Protección legacy: leads antiguos sin `track` que ya recibieron Día 7 no deben recibir Día 15.
        if (sameSequence && isExploratory && !nurtState.track && Number(nurtState.lastSentDay || 0) >= 7) {
            skipped.push({ email, profile: classification.profile, track, reason: 'ALREADY_SENT_FOR_WINDOW' });
            continue;
        }

        const lastSentDay = sameSequence ? Number(nurtState.lastSentDay || 0) : 0;
        let targetDay = null;

        if (elapsedMs >= secondMinMs) {
            if (lastSentDay < secondDay) targetDay = secondDay;
        } else if (elapsedMs >= firstMinMs) {
            if (lastSentDay < firstDay) targetDay = firstDay;
        }

        if (!targetDay) {
            skipped.push({ email, profile: classification.profile, track, reason: 'ALREADY_SENT_FOR_WINDOW' });
            continue;
        }

        candidates.push({
            email,
            storageKey: recordKeyMap.get(selectedLead) || '',
            phones: [...emailPhones],
            profile: classification.profile,
            variant: classification.variant,
            track,
            day: targetDay,
            originTs,
            elapsedHours: Math.floor(elapsedMs / HOUR_MS),
            lead: selectedLead
        });
    }

    return { candidates, skipped };
}

function wrapEmailLayout({ title, innerHtml, unsubUrl }) {
    const safeUnsub = escapeHtml(unsubUrl);
    return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #05080B; max-width: 600px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid rgba(14,26,36,0.14); border-radius: 10px; overflow: hidden;">
        <div style="background-color: #0E1A24; color: #FFFFFF; padding: 20px 24px; border-bottom: 4px solid #00B4F0;">
            <p style="margin: 0; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #00B4F0;">Constructora Cuatropuntas SpA</p>
            <h2 style="margin: 6px 0 0; font-size: 19px; line-height: 1.35;">${escapeHtml(title)}</h2>
        </div>
        <div style="padding: 24px; font-size: 14.5px; line-height: 1.6;">
            ${innerHtml}
        </div>
        <div style="background-color: rgba(14,26,36,0.04); border-top: 1px solid rgba(14,26,36,0.14); padding: 16px 24px; text-align: center; font-size: 12px; color: rgba(14,26,36,0.72);">
            <p style="margin: 0 0 6px 0;"><strong>Constructora Cuatropuntas SpA</strong> · Santiago de Chile · <a href="https://www.cuatropuntas.com" style="color: #0E1A24; font-weight: bold; text-decoration: none;">www.cuatropuntas.com</a></p>
            <p style="margin: 0 0 8px 0;">WhatsApp Captura Técnica: <a href="${WA_URL}" style="color: #0E1A24; font-weight: bold; text-decoration: none;">+56 9 2738 4075</a> · contacto@cuatropuntas.com</p>
            <p style="margin: 0;"><a href="${safeUnsub}" style="color: rgba(14,26,36,0.72); text-decoration: underline;">Darme de baja de estos correos</a></p>
        </div>
    </div>`;
}

function renderBlogLinksHtml(posts = []) {
    if (!posts.length) return '';
    return `
        <div style="background-color:rgba(0,180,240,0.08);border:1px solid rgba(0,180,240,0.35);border-left:4px solid #00B4F0;padding:16px;margin:18px 0;border-radius:4px;">
            <p style="margin:0 0 8px 0;font-weight:bold;color:#05080B;">Lectura recomendada para tu proyecto:</p>
            <ul style="margin:0;padding-left:18px;font-size:14px;color:#0E1A24;line-height:1.55;">
                ${posts.map(p => `<li style="margin-bottom:6px;"><a href="${escapeHtml(p.url)}" style="color:#0E1A24;font-weight:bold;text-decoration:underline;">${escapeHtml(p.title)}</a></li>`).join('')}
            </ul>
        </div>`;
}

function renderBlogLinksText(posts = []) {
    if (!posts.length) return '';
    return `\nLectura recomendada:\n${posts.map(p => `- ${p.title}: ${p.url}`).join('\n')}\n`;
}

function renderSoftVisitNoteHtml() {
    return `<p style="font-size:13px;line-height:1.55;color:rgba(14,26,36,0.72);background:rgba(14,26,36,0.04);padding:12px 14px;border-radius:6px;border:1px solid rgba(14,26,36,0.14);margin-top:20px;"><strong>¿Y si más adelante quieres conversar tu idea en terreno?</strong> Sin compromiso, podemos coordinar una ${escapeHtml(EXPLORATORY_VISIT_DESC)} <a href="${CAL_URL}" style="color:#0E1A24;font-weight:bold;text-decoration:underline;">Ver disponibilidad cuando quieras</a>.</p>`;
}

function renderSoftVisitNoteText() {
    return `\nSi más adelante quieres conversar tu idea en terreno, sin compromiso podemos coordinar una ${EXPLORATORY_VISIT_DESC} Disponibilidad cuando quieras: ${CAL_URL}\n`;
}

/**
 * Renderiza Asunto, HTML y Texto Plano según Perfil, Variante, Carril y Día (3/7 o 5/15).
 */
function renderNurturingEmail({ profile, variant, day, track, lead = {}, unsubUrl = '' }) {
    const rawName = String(lead.name || lead.nombre || '').trim();
    const rawFirst = rawName ? rawName.split(/\s+/)[0] : 'Estimado(a)';
    const firstNameHtml = escapeHtml(rawFirst);
    const firstNameTxt = rawFirst;

    const rawComuna = String(lead.comunaHuman || 'Región Metropolitana').split(',')[0].trim() || 'Región Metropolitana';
    const comunaHtml = escapeHtml(rawComuna);
    const comunaTxt = rawComuna;

    const rawTipoComercial = String(lead.tipo || 'Proyecto Habitacional').trim();
    const tipoNorm = normalizeAscii(rawTipoComercial);
    const isAmpliacionTipo = tipoNorm.includes('amplia') || tipoNorm.includes('segundo');
    const tipoTxt = isAmpliacionTipo
        ? 'Ampliación'
        : (tipoNorm.includes('quincho')
            ? 'Quincho'
            : (tipoNorm.includes('remodela') ? 'Remodelación' : 'Casa Nueva'));

    const sistemaNorm = normalizeAscii(lead.sistemaComercial || lead.sistema || '');
    const rawResumen = String(lead.proyectoResumen || `${tipoTxt}${lead.areaNum ? ` (${lead.areaNum} m²)` : ''}`).trim();
    const resumenHtml = escapeHtml(rawResumen);
    const resumenTxt = rawResumen;

    const rawRango = (lead.minUF && lead.maxUF) ? `${lead.minUF} a ${lead.maxUF}` : 'estimado preliminar';
    const rangoHtml = escapeHtml(rawRango);
    const rangoTxt = rawRango;

    const unsubLink = unsubUrl || buildUnsubscribeUrl(lead.email || '');
    const effectiveTrack = track || (
        (day === 5 || day === 15 || profile === PROFILES.GUIA_DOM)
            ? TRACKS.EXPLORATORIO
            : (day === 3 || day === 7 ? TRACKS.VISITA_PENDIENTE : (lead && lead.solicitaVisita === true ? TRACKS.VISITA_PENDIENTE : TRACKS.EXPLORATORIO))
    );

    // =========================================================================
    // CARRIL A: EXPLORATORIO (Día 5 y Día 15 — educativo + blog + /#cotizador)
    // =========================================================================
    if (effectiveTrack === TRACKS.EXPLORATORIO) {
        const isFirstTouch = day === 5 || day === 3;

        // --- GUÍA DOM ---
        if (profile === PROFILES.GUIA_DOM) {
            if (variant === 'recepcion-final') {
                if (isFirstTouch) {
                    const posts = [BLOG_POSTS.regularizarDom, BLOG_POSTS.antesConstruir];
                    const subject = `${firstNameTxt}, ¿sabías que una obra terminada igual puede trabarse en la tasación?`;
                    const innerHtml = `
                        <p>Hola <strong>${firstNameHtml}</strong>,</p>
                        <p>Hace unos días vimos que descargaste nuestro <em>Checklist de Recepción Final Municipal (DOM)</em>. <strong>¿Sabías que</strong> muchas propiedades se ven listas por fuera, pero se frenan al vender o pedir crédito hipotecario si faltan certificados SEC (TE1/TC6), Libro de Obras o concordancia con el plano aprobado?</p>
                        <p>Además, si en el predio existen obras anexas no contratadas o construcciones preexistentes sin regularizar, la DOM suele objetar la recepción del conjunto.</p>
                        ${renderBlogLinksHtml(posts)}
                        <p>Si quieres probar escenarios y estimar un rango preliminar neto (+IVA) según metros cuadrados y materialidad, puedes hacerlo con calma en nuestro cotizador:</p>
                        <p style="text-align:center;margin:24px 0;">
                            <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Simular o Actualizar Mi Cotización</a>
                        </p>
                        <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Dudas generales? Escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
                    const text = `Hola ${firstNameTxt},\n\nHace unos días vimos que descargaste nuestro Checklist de Recepción Final Municipal (DOM). ¿Sabías que una propiedad terminada igual puede frenar una tasación bancaria o venta si faltan certificados SEC (TE1/TC6), Libro de Obras o concordancia con planos aprobados, o si existen preexistencias sin regularizar?\n${renderBlogLinksText(posts)}\nSi quieres simular escenarios netos (+IVA) con calma:\n${COTIZADOR_URL}\n\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
                    return { subject, html: wrapEmailLayout({ title: 'Lo que Revisan la DOM y el Banco', innerHtml, unsubUrl: unsubLink }), text };
                }

                const posts = [BLOG_POSTS.sumaAlzada];
                const subject = `${firstNameTxt}, una lectura breve para planificar sin apuro`;
                const innerHtml = `
                    <p>Hola <strong>${firstNameHtml}</strong>,</p>
                    <p>Hace un tiempo vimos que revisaste nuestro <em>Checklist de Recepción Final DOM</em>. Sabemos que este tipo de decisiones se evalúan con tiempo, así que te dejamos una lectura corta sobre cómo ordenar un proyecto desde el día 1 con contrato a suma alzada.</p>
                    ${renderBlogLinksHtml(posts)}
                    <p style="text-align:center;margin:24px 0;">
                        <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar o Simular Mi Proyecto</a>
                    </p>
                    ${renderSoftVisitNoteHtml()}
                    <p style="font-size:13px;color:rgba(14,26,36,0.72);">WhatsApp directo: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
                const text = `Hola ${firstNameTxt},\n\nHace un tiempo vimos que revisaste nuestro Checklist de Recepción Final DOM. Te dejamos una lectura breve sobre cómo planificar con contrato a suma alzada:\n${renderBlogLinksText(posts)}\nActualizar o simular mi proyecto:\n${COTIZADOR_URL}\n${renderSoftVisitNoteText()}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
                return { subject, html: wrapEmailLayout({ title: 'Planificar sin Apuro ni Sorpresas', innerHtml, unsubUrl: unsubLink }), text };
            }

            // Guía permiso-edificacion
            if (isFirstTouch) {
                const posts = [BLOG_POSTS.permisosDom, BLOG_POSTS.aislacionOguc];
                const subject = `${firstNameTxt}, ¿sabías que un error previo al Permiso de Edificación puede frenar todo?`;
                const innerHtml = `
                    <p>Hola <strong>${firstNameHtml}</strong>,</p>
                    <p>Hace unos días vimos que descargaste nuestra <em>Guía del Permiso de Edificación en la RM</em>. <strong>¿Sabías que</strong> muchos proyectos pagan planos dos veces por no revisar antes las condiciones del predio (CIP), factibilidad sanitaria o preexistencias sin regularizar?</p>
                    <p>Informarse primero ahorra meses y evita reajustes innecesarios antes de diseñar o cotizar en serio.</p>
                    ${renderBlogLinksHtml(posts)}
                    <p>Cuando quieras probar metros cuadrados o comparar materialidades (Acero Galvanizado desde 19 UF/m², Panel SIP desde 21 UF/m² o Albañilería desde 25 UF/m² +IVA), usa nuestro cotizador online:</p>
                    <p style="text-align:center;margin:24px 0;">
                        <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Simular Mi Proyecto en Línea</a>
                    </p>
                    <p style="font-size:13px;color:rgba(14,26,36,0.72);">Consultas generales por WhatsApp: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
                const text = `Hola ${firstNameTxt},\n\nHace unos días vimos que descargaste nuestra Guía del Permiso de Edificación en la RM. ¿Sabías que muchos proyectos pagan planos dos veces por no revisar antes CIP, factibilidad sanitaria o preexistencias?\n${renderBlogLinksText(posts)}\nPrueba m² y materialidades (Acero Galvanizado desde 19 UF/m², Panel SIP desde 21 UF/m², Albañilería desde 25 UF/m² +IVA):\n${COTIZADOR_URL}\n\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
                return { subject, html: wrapEmailLayout({ title: 'Antes de Ingresar un Permiso DOM', innerHtml, unsubUrl: unsubLink }), text };
            }

            const posts = [BLOG_POSTS.antesConstruir];
            const subject = `${firstNameTxt}, 7 puntos clave para cuando decidas dar el primer paso`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Hace un tiempo vimos que descargaste nuestra <em>Guía del Permiso de Edificación</em>. Como sabemos que construir es un proceso que se madura con calma, te compartimos esta lista práctica para tener a mano cuando quieras comparar alternativas.</p>
                ${renderBlogLinksHtml(posts)}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar o Simular Presupuesto</a>
                </p>
                ${renderSoftVisitNoteHtml()}
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">WhatsApp directo: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
            const text = `Hola ${firstNameTxt},\n\nHace un tiempo vimos que descargaste nuestra Guía del Permiso de Edificación. Te dejamos 7 puntos clave para cuando decidas avanzar:\n${renderBlogLinksText(posts)}\nSimular presupuesto preliminar:\n${COTIZADOR_URL}\n${renderSoftVisitNoteText()}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Lista Práctica Antes de Construir', innerHtml, unsubUrl: unsubLink }), text };
        }

        // --- OBRA MAYOR INTEGRAL ---
        if (profile === PROFILES.OBRA_MAYOR_INTEGRAL) {
            if (isFirstTouch) {
                const posts = isAmpliacionTipo
                    ? [BLOG_POSTS.ampliacionEtapas, BLOG_POSTS.regularizarDom]
                    : (sistemaNorm.includes('acero') || sistemaNorm.includes('galvanizado')
                        ? [BLOG_POSTS.comparativaSistemas, BLOG_POSTS.aceroGalvanizado]
                        : [BLOG_POSTS.comparativaSistemas, BLOG_POSTS.antesConstruir]);
                const hook = isAmpliacionTipo
                    ? 'en una ampliación o segundo piso, la clave para no transformar tu casa en un caos es planificar por etapas con protocolos de faena limpia —y regularizar ante la DOM para no castigar el valor de tasación al vender?'
                    : 'el sistema constructivo que elijas (Acero Galvanizado, Panel SIP o Albañilería) no solo cambia el valor por m², sino también los plazos, el confort térmico en verano/invierno y el desempeño sísmico?';
                const subject = isAmpliacionTipo
                    ? `${firstNameTxt}, ¿sabías cómo se planifica una ampliación para cuidar la rutina del hogar?`
                    : `${firstNameTxt}, ¿sabías cuánto cambia tu casa según el sistema constructivo?`;
                const innerHtml = `
                    <p>Hola <strong>${firstNameHtml}</strong>,</p>
                    <p>Hace unos días vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (referencia <strong>${rangoHtml} UF netas, sin IVA</strong>).</p>
                    <p><strong>¿Sabías que</strong> ${hook}</p>
                    <p>Cuando nos toca llevar el ciclo integral (diseño/cálculo y obra), gestionamos el expediente hasta el <strong>Certificado de Recepción Final Definitiva</strong> exclusivamente sobre lo ejecutado por Cuatropuntas (siempre que no existan obras anexas no contratadas ni construcciones preexistentes sin regularizar en el predio).</p>
                    ${renderBlogLinksHtml(posts)}
                    <p>Si estás evaluando ideas a tu ritmo, puedes volver al cotizador para probar otros metros cuadrados, materialidad o etapa de planos y actualizar tu referencia:</p>
                    <p style="text-align:center;margin:24px 0;">
                        <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar o Simular Otra Cotización</a>
                    </p>
                    <p style="font-size:13px;color:rgba(14,26,36,0.72);">Si te surge una duda rápida mientras miras opciones, escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
                const text = `Hola ${firstNameTxt},\n\nHace unos días vimos que pediste un presupuesto en nuestra página para ${resumenTxt} en ${comunaTxt} (referencia ${rangoTxt} UF netas, sin IVA).\n\n¿Sabías que ${hook}\n\nEn modalidad integral gestionamos desde el Permiso de Edificación hasta el Certificado de Recepción Final Definitiva exclusivamente sobre lo ejecutado por Cuatropuntas (excluyendo obras anexas no contratadas o preexistencias sin regularizar).\n${renderBlogLinksText(posts)}\nPrueba otros m² o materialidades y actualiza tu cotización aquí:\n${COTIZADOR_URL}\n\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
                return { subject, html: wrapEmailLayout({ title: isAmpliacionTipo ? 'Ideas Clave para tu Ampliación' : 'Elegir Bien Antes de Construir', innerHtml, unsubUrl: unsubLink }), text };
            }

            const posts = [BLOG_POSTS.sumaAlzada, BLOG_POSTS.aislacionOguc];
            const subject = `${firstNameTxt}, ¿cambió tu idea desde que cotizaste tu ${tipoTxt}?`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Hace un tiempo vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA). Sabemos que un proyecto se madura con calma y muchas veces cambian las medidas, la distribución o los plazos.</p>
                <p><strong>¿Sabías que</strong> antes de comparar dos presupuestos distintos conviene revisar que ambos estén bajo <strong>contrato a suma alzada</strong> y con el mismo estándar de aislación térmica para la RM? Así evitas comparar peras con manzanas.</p>
                ${renderBlogLinksHtml(posts)}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar Mi Presupuesto Preliminar</a>
                </p>
                ${renderSoftVisitNoteHtml()}
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">WhatsApp directo: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
            const text = `Hola ${firstNameTxt},\n\nHace un tiempo vimos que pediste un presupuesto en nuestra página para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA). Sabemos que las ideas y medidas cambian con el tiempo.\n\n¿Sabías que comparar dos presupuestos solo tiene sentido si ambos son a suma alzada y cumplen el mismo nivel térmico?\n${renderBlogLinksText(posts)}\nActualiza tu presupuesto preliminar en línea:\n${COTIZADOR_URL}\n${renderSoftVisitNoteText()}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Actualiza tu Idea Cuando Quieras', innerHtml, unsubUrl: unsubLink }), text };
        }

        // --- OBRA MAYOR SOLO EJECUCIÓN ---
        if (profile === PROFILES.OBRA_MAYOR_EJECUCION) {
            if (isFirstTouch) {
                const posts = [BLOG_POSTS.partidas, BLOG_POSTS.sumaAlzada];
                const subject = `${firstNameTxt}, ¿sabías qué revisar en un presupuesto sobre planos antes de construir?`;
                const innerHtml = `
                    <p>Hola <strong>${firstNameHtml}</strong>,</p>
                    <p>Hace unos días vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA), en modalidad de <strong>solo ejecución material de obra (-6%)</strong>.</p>
                    <p><strong>¿Sabías que</strong> cuando ya tienes planos o arquitecto propio, la diferencia entre una obra ordenada y una con sobrecostos suele estar en qué tan claras vienen las partidas y el respaldo documental (<strong>Libro de Obras</strong> y certificados SEC <strong>TE1</strong> / <strong>TC6</strong>)?</p>
                    ${renderBlogLinksHtml(posts)}
                    <p>Si ajustas superficies o especificaciones con tu arquitecto, puedes actualizar tu referencia preliminar en cualquier momento:</p>
                    <p style="text-align:center;margin:24px 0;">
                        <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar o Simular Otra Cotización</a>
                    </p>
                    <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Tienes dudas puntuales? Escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a> o a <a href="mailto:contacto@cuatropuntas.com" style="color:#0E1A24;font-weight:bold;">contacto@cuatropuntas.com</a>.</p>`;
                const text = `Hola ${firstNameTxt},\n\nHace unos días vimos que pediste un presupuesto en nuestra página para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA), modalidad solo ejecución material de obra (-6%).\n\n¿Sabías que con planos o arquitecto propio la clave está en partidas claras, Libro de Obras al día y certificados SEC TE1/TC6?\n${renderBlogLinksText(posts)}\nActualiza tu estimación cuando cambien los planos:\n${COTIZADOR_URL}\n\nWhatsApp: +56 9 2738 4075 (${WA_URL}) · contacto@cuatropuntas.com\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
                return { subject, html: wrapEmailLayout({ title: 'Comparar Presupuestos Sobre Planos', innerHtml, unsubUrl: unsubLink }), text };
            }

            const posts = [BLOG_POSTS.antesConstruir];
            const subject = `${firstNameTxt}, ¿avanzó tu proyecto sobre planos en ${comunaTxt}?`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Hace un tiempo vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> (${rangoHtml} UF netas, sin IVA). Sabemos que entre revisiones de arquitectura y presupuesto los plazos se mueven.</p>
                <p>Te dejamos esta lectura práctica sobre los 7 puntos clave que conviene tener listos antes de contratar la ejecución (incluyendo <strong>Libro de Obras</strong> y certificados SEC <strong>TE1</strong> / <strong>TC6</strong> para tu modalidad de <strong>solo ejecución material de obra</strong>).</p>
                ${renderBlogLinksHtml(posts)}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar Mi Presupuesto Preliminar</a>
                </p>
                ${renderSoftVisitNoteHtml()}
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">WhatsApp: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a> · contacto@cuatropuntas.com</p>`;
            const text = `Hola ${firstNameTxt},\n\nHace un tiempo vimos que pediste un presupuesto en nuestra página para ${resumenTxt} (${rangoTxt} UF netas, sin IVA).\n\nTe dejamos esta lectura sobre 7 puntos clave antes de contratar la ejecución material de obra (Libro de Obras y certificados SEC TE1/TC6):\n${renderBlogLinksText(posts)}\nActualizar presupuesto preliminar:\n${COTIZADOR_URL}\n${renderSoftVisitNoteText()}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Guía Rápida Antes de Ejecutar', innerHtml, unsubUrl: unsubLink }), text };
        }

        // --- QUINCHO / REMODELACIÓN ---
        if (isFirstTouch) {
            if (variant === 'quincho') {
                const posts = [BLOG_POSTS.partidas, BLOG_POSTS.sumaAlzada];
                const subject = `${firstNameTxt}, ¿sabías qué es lo que realmente hace variar el precio de un quincho?`;
                const innerHtml = `
                    <p>Hola <strong>${firstNameHtml}</strong>,</p>
                    <p>Hace unos días vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (referencia <strong>${rangoHtml} UF netas, sin IVA</strong>).</p>
                    <p><strong>¿Sabías que</strong> dos quinchos del mismo tamaño pueden costar muy distinto según lo que incluyen? Nuestra referencia base (desde 12 UF/m² en Madera o Acero Galvanizado, o 15 UF/m² en Albañilería +IVA) contempla techumbre, radier afinado, parrilla en obra con ladrillo refractario y manivela frontal, campana con tiraje y mesón básico. Apartes como agua/desagües, electricidad, muebles cerrados o cubiertas de piedra cambian bastante el total.</p>
                    ${renderBlogLinksHtml(posts)}
                    <p>Si estás comparando medidas o materialidades, ajusta tu estimación cuando quieras:</p>
                    <p style="text-align:center;margin:24px 0;">
                        <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Ajustar Medidas o Materialidad</a>
                    </p>
                    <p style="font-size:13px;color:rgba(14,26,36,0.72);">Consultas rápidas por WhatsApp: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
                const text = `Hola ${firstNameTxt},\n\nHace unos días vimos que pediste un presupuesto en nuestra página para ${resumenTxt} en ${comunaTxt} (referencia ${rangoTxt} UF netas, sin IVA).\n\n¿Sabías que dos quinchos del mismo tamaño varían mucho según partidas adicionales? La base (12 UF/m² Madera o Acero Galvanizado; 15 UF/m² Albañilería +IVA) incluye techumbre, radier, parrilla refractaria con manivela, campana y mesón básico.\n${renderBlogLinksText(posts)}\nAjusta medidas o materialidad aquí:\n${COTIZADOR_URL}\n\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
                return { subject, html: wrapEmailLayout({ title: 'Qué Define el Costo de un Quincho', innerHtml, unsubUrl: unsubLink }), text };
            }

            const posts = [BLOG_POSTS.banoCocinaM2, BLOG_POSTS.cocinaCanerias];
            const subject = `${firstNameTxt}, ¿sabías por qué remodelar baños o cocinas no funciona por m²?`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Hace unos días vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (referencia <strong>${rangoHtml} UF netas, sin IVA</strong>).</p>
                <p><strong>¿Sabías que</strong> el error más caro al remodelar es cambiar solo terminaciones o muebles sin revisar la antigüedad de las cañerías y la red eléctrica? Por eso los baños (65–95 UF +IVA) y cocinas (90–160 UF +IVA) se evalúan por densidad de instalaciones y no por m² lineal.</p>
                ${renderBlogLinksHtml(posts)}
                <p>Si estás afinando qué espacios intervenir, puedes simular otro alcance en línea:</p>
                <p style="text-align:center;margin:24px 0;">
                    <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Simular Otro Alcance en Línea</a>
                </p>
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">WhatsApp directo: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
            const text = `Hola ${firstNameTxt},\n\nHace unos días vimos que pediste un presupuesto en nuestra página para ${resumenTxt} en ${comunaTxt} (referencia ${rangoTxt} UF netas, sin IVA).\n\n¿Sabías que el error más caro al remodelar es cambiar muebles o revestimientos sin considerar el estado de cañerías y electricidad? Por eso baños (65–95 UF +IVA) y cocinas (90–160 UF +IVA) se valorizan por densidad de instalaciones.\n${renderBlogLinksText(posts)}\nSimula otro alcance aquí:\n${COTIZADOR_URL}\n\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Lo Que No Se Ve en una Remodelación', innerHtml, unsubUrl: unsubLink }), text };
        }

        const posts = variant === 'quincho' ? [BLOG_POSTS.sumaAlzada] : [BLOG_POSTS.partidas];
        const subject = `${firstNameTxt}, ¿cambió tu idea para tu ${tipoTxt} en ${comunaTxt}?`;
        const innerHtml = `
            <p>Hola <strong>${firstNameHtml}</strong>,</p>
            <p>Hace un tiempo vimos que pediste un presupuesto en nuestra página para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA). Sabemos que estas mejoras del hogar suelen planificarse con calma.</p>
            <p>Te compartimos una lectura breve que te servirá cuando quieras retomar y comparar propuestas en igualdad de condiciones.</p>
            ${renderBlogLinksHtml(posts)}
            <p style="text-align:center;margin:24px 0;">
                <a href="${COTIZADOR_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:13px 24px;border-radius:6px;font-weight:bold;">Actualizar Mi Estimación</a>
            </p>
            ${renderSoftVisitNoteHtml()}
            <p style="font-size:13px;color:rgba(14,26,36,0.72);">WhatsApp directo: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
        const text = `Hola ${firstNameTxt},\n\nHace un tiempo vimos que pediste un presupuesto en nuestra página para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA).\n${renderBlogLinksText(posts)}\nActualiza tu estimación cuando quieras:\n${COTIZADOR_URL}\n${renderSoftVisitNoteText()}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
        return { subject, html: wrapEmailLayout({ title: 'Retoma Tu Idea Cuando Quieras', innerHtml, unsubUrl: unsubLink }), text };
    }

    // =========================================================================
    // CARRIL B: VISITA_PENDIENTE (Día 3 y Día 7 — primera visita exploratoria realista)
    // =========================================================================
    if (profile === PROFILES.OBRA_MAYOR_INTEGRAL) {
        if (day === 3) {
            const posts = [isAmpliacionTipo ? BLOG_POSTS.ampliacionEtapas : BLOG_POSTS.sumaAlzada];
            const subject = `${firstNameTxt}, cómo organizamos la primera visita exploratoria para tu ${tipoTxt} en ${comunaTxt}`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Hace unos días cotizaste <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (referencia <strong>${rangoHtml} UF netas, sin IVA</strong>) y nos indicaste interés en coordinar una visita.</p>
                <p>Para que sepas exactamente qué esperar (sin complicaciones ni compromisos), te contamos cómo funciona nuestra <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
                <div style="background-color:rgba(14,26,36,0.04);border-left:4px solid #0E1A24;padding:16px;margin:18px 0;border-radius:4px;">
                    <p style="margin:0 0 8px 0;font-weight:bold;color:#05080B;">1. Contrato a Suma Alzada y Garantías Art. 18 LGUC</p>
                    <p style="margin:0 0 10px 0;font-size:14px;color:#0E1A24;">Si avanzas tras la visita y los estudios correspondientes, trabajamos con itemizado cerrado sobre las partidas acordadas y respaldo legal de 10 años en estructura, 5 años en instalaciones y 3 años en terminaciones.</p>
                    <p style="margin:0 0 8px 0;font-weight:bold;color:#05080B;">2. Gestión DOM hasta Recepción Final Definitiva</p>
                    <p style="margin:0;font-size:14px;color:#0E1A24;">En modalidad integral cubrimos el ciclo completo desde el Permiso de Edificación hasta el <strong>Certificado de Recepción Final Definitiva</strong> exclusivamente sobre las obras ejecutadas por Cuatropuntas según planos aprobados (derechos municipales 1,5% tabla MINVU y empalmes aparte al costo real).</p>
                </div>
                <p style="font-size:13px;color:rgba(14,26,36,0.72);background:rgba(14,26,36,0.04);padding:12px;border-radius:4px;border:1px solid rgba(14,26,36,0.14);"><strong>Nota de transparencia técnica:</strong> Si en el predio se ejecutan obras anexas no contratadas por el mandante o terceros (quinchos, piscinas, ampliaciones adicionales o paisajismo/obras exteriores) o existen construcciones preexistentes sin regularizar, Cuatropuntas no tramitará la Recepción Final.</p>
                ${renderBlogLinksHtml(posts)}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
                </p>
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Quieres resolver una duda antes de agendar? Escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
            const text = `Hola ${firstNameTxt},\n\nHace unos días cotizaste ${resumenTxt} en ${comunaTxt} (referencia ${rangoTxt} UF netas, sin IVA) y nos indicaste interés en coordinar una visita.\n\nEsta consiste en una ${EXPLORATORY_VISIT_DESC}\n\nSi decides avanzar, trabajamos bajo contrato a Suma Alzada (garantía Art. 18 LGUC: 10/5/3 años) y en modalidad integral gestionamos desde el Permiso de Edificación hasta el Certificado de Recepción Final Definitiva exclusivamente sobre lo ejecutado por Cuatropuntas (excluyendo obras anexas no contratadas o preexistencias sin regularizar).\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Tu Primera Visita Exploratoria', innerHtml, unsubUrl: unsubLink }), text };
        }

        const posts = [BLOG_POSTS.antesConstruir];
        const subject = `${firstNameTxt}, ¿coordinamos la primera visita exploratoria en ${comunaTxt}?`;
        const innerHtml = `
            <p>Hola <strong>${firstNameHtml}</strong>,</p>
            <p>Queremos hacer un breve seguimiento respecto a tu solicitud para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA).</p>
            <p>Si aún quieres que pasemos a conocer tu proyecto, recuerda que se trata de una <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
            <p>Solo necesitas tener a mano tus ideas, dudas o alguna foto de referencia si quieres mostrarla; para resguardar la supervisión directa en obra limitamos nuestro inicio a <strong>3 a 4 faenas simultáneas por mes</strong>.</p>
            ${renderBlogLinksHtml(posts)}
            <p style="text-align:center;margin:24px 0;">
                <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
            </p>
            <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Prefieres dejarlo para más adelante o simular otra medida? <a href="${COTIZADOR_URL}" style="color:#0E1A24;font-weight:bold;">Actualiza tu cotización aquí</a> o escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
        const text = `Hola ${firstNameTxt},\n\nSeguimiento breve respecto a tu solicitud para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA).\n\nRecuerda que es una ${EXPLORATORY_VISIT_DESC}\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nActualizar cotización: ${COTIZADOR_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
        return { subject, html: wrapEmailLayout({ title: 'Coordinar Primera Visita Exploratoria', innerHtml, unsubUrl: unsubLink }), text };
    }

    if (profile === PROFILES.OBRA_MAYOR_EJECUCION) {
        if (day === 3) {
            const posts = [BLOG_POSTS.partidas];
            const subject = `${firstNameTxt}, primera visita exploratoria para revisar tus planos (Libro de Obras + SEC)`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Vimos en tu solicitud para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA) que cuentas con <strong>permiso DOM aprobado o arquitecto propio</strong> (modalidad de <strong>solo ejecución material de obra (-6%)</strong>) y te gustaría coordinar una visita.</p>
                <p>Nuestra <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
                <div style="background-color:rgba(14,26,36,0.04);border-left:4px solid #0E1A24;padding:16px;margin:18px 0;border-radius:4px;">
                    <p style="margin:0 0 8px 0;font-weight:bold;color:#05080B;">Qué incluye nuestra Carpeta Técnica del Constructor al ejecutar:</p>
                    <ul style="margin:0;padding-left:18px;font-size:14px;color:#0E1A24;">
                        <li><strong>Ejecución fiel a EETT y planos aprobados:</strong> Contrato a Suma Alzada coordinado con tu arquitecto.</li>
                        <li><strong>Libro de Obras reglamentario al día (Art. 1.2.9 OGUC):</strong> Registro continuo de hitos e inspecciones.</li>
                        <li><strong>Seguridad y faena limpia (Art. 5.8.3 OGUC):</strong> Cierres provisorios y orden de faena.</li>
                        <li><strong>Certificados SEC e instalaciones:</strong> Declaraciones <strong>TE1</strong> (electricidad) y <strong>TC6</strong> (gas) para que tu arquitecto tramite la Recepción Final.</li>
                    </ul>
                </div>
                ${renderBlogLinksHtml(posts)}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
                </p>
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">También puedes escribirnos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a> o a <a href="mailto:contacto@cuatropuntas.com" style="color:#0E1A24;font-weight:bold;">contacto@cuatropuntas.com</a>.</p>`;
            const text = `Hola ${firstNameTxt},\n\nVimos tu solicitud para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA), modalidad solo ejecución material de obra (-6%).\n\nNuestra ${EXPLORATORY_VISIT_DESC}\n\nAl ejecutar entregamos Carpeta Técnica del Constructor completa: Libro de Obras al día y certificados SEC TE1/TC6.\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL}) · contacto@cuatropuntas.com\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Primera Visita Exploratoria Sobre Planos', innerHtml, unsubUrl: unsubLink }), text };
        }

        const posts = [BLOG_POSTS.sumaAlzada];
        const subject = `${firstNameTxt}, ¿revisamos tu proyecto en una primera visita exploratoria?`;
        const innerHtml = `
            <p>Hola <strong>${firstNameHtml}</strong>,</p>
            <p>Seguimiento breve sobre tu solicitud para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA).</p>
            <p>Cuando te acomode podemos hacer una <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
            <p>Al momento de ejecutar, respaldamos la obra con garantías legales conforme al <strong>Art. 18 de la LGUC</strong> (10/5/3 años), Libro de Obras y certificados SEC TE1/TC6.</p>
            ${renderBlogLinksHtml(posts)}
            <p style="text-align:center;margin:24px 0;">
                <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
            </p>
            <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Prefieres enviar primero tus planos en PDF para mirar referencias? Escríbenos a <a href="mailto:contacto@cuatropuntas.com" style="color:#0E1A24;font-weight:bold;">contacto@cuatropuntas.com</a> o WhatsApp <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
        const text = `Hola ${firstNameTxt},\n\nSeguimiento breve sobre tu solicitud para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA).\n\nPodemos coordinar una ${EXPLORATORY_VISIT_DESC}\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL}) · contacto@cuatropuntas.com\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
        return { subject, html: wrapEmailLayout({ title: 'Visita Exploratoria para tus Planos', innerHtml, unsubUrl: unsubLink }), text };
    }

    // --- PERFIL 4: QUINCHOS Y REMODELACIONES (VISITA_PENDIENTE) ---
    if (day === 3) {
        if (variant === 'quincho') {
            const posts = [BLOG_POSTS.partidas];
            const subject = `${firstNameTxt}, primera visita exploratoria para conversar tu Quincho en ${comunaTxt}`;
            const innerHtml = `
                <p>Hola <strong>${firstNameHtml}</strong>,</p>
                <p>Vimos tu solicitud para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (referencia <strong>${rangoHtml} UF netas, sin IVA</strong>) y que te interesaba coordinar visita.</p>
                <p>Para que sea súper relajado: se trata de una <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
                <div style="background-color:rgba(0,180,240,0.08);border:1px solid rgba(0,180,240,0.35);border-left:4px solid #00B4F0;padding:16px;margin:18px 0;border-radius:4px;">
                    <p style="margin:0 0 8px 0;font-weight:bold;color:#05080B;">Alcance Base Referencial (Plazo típico: 4 a 8 semanas)</p>
                    <p style="margin:0;font-size:14px;color:#0E1A24;">Cobertizo o techumbre estructural, radier afinado, parrilla tradicional en obra con ladrillos refractarios y manivela frontal, campana de hojalatería con tiraje y mesón básico. Adicionales como redes de agua/desagüe, electricidad, muebles cerrados o cubiertas de piedra se definen según tu diseño.</p>
                </div>
                ${renderBlogLinksHtml(posts)}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
                </p>
                <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Dudas previas? Escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
            const text = `Hola ${firstNameTxt},\n\nVimos tu solicitud para ${resumenTxt} en ${comunaTxt} (referencia ${rangoTxt} UF netas, sin IVA).\n\nSe trata de una ${EXPLORATORY_VISIT_DESC}\n\nAlcance base referencial (4 a 8 semanas): techumbre/cobertizo, radier afinado, parrilla refractaria con manivela frontal, campana y mesón básico. Adicionales se definen según tu diseño.\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
            return { subject, html: wrapEmailLayout({ title: 'Primera Visita Exploratoria de Quincho', innerHtml, unsubUrl: unsubLink }), text };
        }

        const posts = [BLOG_POSTS.banoCocinaM2];
        const subject = `${firstNameTxt}, primera visita exploratoria para conversar tu remodelación en ${comunaTxt}`;
        const innerHtml = `
            <p>Hola <strong>${firstNameHtml}</strong>,</p>
            <p>Vimos tu solicitud para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (referencia <strong>${rangoHtml} UF netas, sin IVA</strong>) y que te interesaba coordinar visita.</p>
            <p>Partimos siempre con una <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
            <div style="background-color:rgba(14,26,36,0.04);border-left:4px solid #00B4F0;padding:16px;margin:18px 0;border-radius:4px;">
                <ul style="margin:0;padding-left:18px;font-size:14px;color:#0E1A24;line-height:1.6;">
                    <li><strong>Faena limpia y por etapas:</strong> Sectorización y protección de pisos para minimizar impacto en tu rutina diaria (plazo típico: 1 a 3 meses).</li>
                    <li><strong>Recintos húmedos:</strong> Baños (65–95 UF +IVA) y cocinas (90–160 UF +IVA) se presupuestan por densidad de instalaciones y no por m² lineal.</li>
                </ul>
            </div>
            ${renderBlogLinksHtml(posts)}
            <p style="text-align:center;margin:24px 0;">
                <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
            </p>
            <p style="font-size:13px;color:rgba(14,26,36,0.72);">Consultas rápidas por WhatsApp: <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
        const text = `Hola ${firstNameTxt},\n\nVimos tu solicitud para ${resumenTxt} en ${comunaTxt} (referencia ${rangoTxt} UF netas, sin IVA).\n\nPartimos con una ${EXPLORATORY_VISIT_DESC}\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
        return { subject, html: wrapEmailLayout({ title: 'Primera Visita Exploratoria de Remodelación', innerHtml, unsubUrl: unsubLink }), text };
    }

    const posts = variant === 'quincho' ? [BLOG_POSTS.sumaAlzada] : [BLOG_POSTS.cocinaCanerias];
    const subject = `${firstNameTxt}, ¿coordinamos la visita exploratoria para tu ${tipoTxt} en ${comunaTxt}?`;
    const innerHtml = `
        <p>Hola <strong>${firstNameHtml}</strong>,</p>
        <p>Seguimiento breve sobre tu solicitud para <strong>${resumenHtml}</strong> en <strong>${comunaHtml}</strong> (${rangoHtml} UF netas, sin IVA).</p>
        <p>Si te sirve conversar ideas y revisar el espacio con calma, recuerda que es una <strong>${escapeHtml(EXPLORATORY_VISIT_DESC)}</strong></p>
        ${renderBlogLinksHtml(posts)}
        <p style="text-align:center;margin:24px 0;">
            <a href="${CAL_URL}" style="display:inline-block;background:#00B4F0;color:#05080B;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;">Agendar Primera Visita Exploratoria</a>
        </p>
        <p style="font-size:13px;color:rgba(14,26,36,0.72);">¿Prefieres ajustar la cotización primero? <a href="${COTIZADOR_URL}" style="color:#0E1A24;font-weight:bold;">Actualízala aquí</a> o escríbenos por WhatsApp al <a href="${WA_URL}" style="color:#0E1A24;font-weight:bold;">+56 9 2738 4075</a>.</p>`;
    const text = `Hola ${firstNameTxt},\n\nSeguimiento breve sobre tu solicitud para ${resumenTxt} en ${comunaTxt} (${rangoTxt} UF netas, sin IVA).\n\nRecuerda que es una ${EXPLORATORY_VISIT_DESC}\n${renderBlogLinksText(posts)}\nAgendar Primera Visita Exploratoria: ${CAL_URL}\nActualizar cotización: ${COTIZADOR_URL}\nWhatsApp: +56 9 2738 4075 (${WA_URL})\n\n---\nConstructora Cuatropuntas SpA · Santiago de Chile\nDarse de baja: ${unsubLink}`;
    return { subject, html: wrapEmailLayout({ title: 'Visita Exploratoria sin Compromiso', innerHtml, unsubUrl: unsubLink }), text };
}

function createPooledSmtpTransport() {
    const zohoUser = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';
    const zohoPass = process.env.ZOHO_PASS;
    if (!zohoPass) return null;

    return nodemailer.createTransport({
        host: 'smtp.zoho.com',
        port: 465,
        secure: true,
        pool: true,
        maxConnections: 1,
        connectionTimeout: 3000,
        greetingTimeout: 3000,
        socketTimeout: 3000,
        auth: {
            user: zohoUser,
            pass: zohoPass
        }
    });
}

function classifySmtpError(err) {
    const code = Number(err && (err.responseCode || err.statusCode)) || 0;
    const msg = String((err && (err.code || err.message)) || '').toUpperCase();
    if (
        code === 421 || code === 450 || code === 451 || code === 454 || code === 535 ||
        msg.includes('EAUTH') || msg.includes('ETIMEDOUT') || msg.includes('ECONNECTION') || msg.includes('ESOCKET')
    ) {
        return 'CIRCUIT_BREAK';
    }
    if (code >= 500 && code < 600) {
        return 'PERMANENT_BOUNCE';
    }
    return 'TRANSIENT_OR_UNKNOWN';
}

async function runNurturingDispatch({
    dryRun = false,
    nowTs = Date.now(),
    transportFactory = null,
    maxBatch = DEFAULT_MAX_BATCH,
    timeBudgetMs = DEFAULT_TIME_BUDGET_MS,
    blockTestDomains,
    calcomBookingsFetcher = null
} = {}) {
    if (process.env.NURTURING_ENABLED === 'false') {
        return { ok: true, skipped: true, reason: 'NURTURING_DISABLED', sent: 0, previews: [] };
    }

    const startTime = Date.now();
    let lockId = null;

    if (!dryRun) {
        if (!getUnsubSecret()) {
            return { ok: false, error: 'UNSUBSCRIBE_SECRET_NOT_CONFIGURED', sent: 0 };
        }
        lockId = await leadsState.acquireNurturingLock(30);
        if (!lockId) {
            return { ok: true, skipped: true, reason: 'LOCK_BUSY', sent: 0, previews: [] };
        }
    }

    let transporter = null;
    try {
        const records = await leadsState.scanAllLeadRecords();
        const emails = [...new Set(records.map(r => leadsState.normalizeEmail(r?.data?.email)).filter(e => e && e.includes('@')))];
        const [unsubMap, nurturingMap] = await Promise.all([
            leadsState.getUnsubMap(emails),
            leadsState.getNurturingStatesMap(emails)
        ]);

        const shouldBlockTestDomains = blockTestDomains !== undefined
            ? Boolean(blockTestDomains)
            : (!dryRun && !transportFactory);
        const classified = consolidateAndClassifyLeads(records, unsubMap, nurturingMap, nowTs, {
            blockTestDomains: shouldBlockTestDomains
        });
        let candidates = classified.candidates;
        const skipped = classified.skipped;
        const existingNurturingMap = nurturingMap;

        if (candidates.length > 0) {
            const calBooked = await fetchActiveCalcomBookings({ nowTs, calcomBookingsFetcher });
            if (calBooked.checked) {
                const filteredCandidates = [];
                for (const item of candidates) {
                    const matchedEmail = calBooked.emails.has(item.email);
                    const matchedPhone = Array.isArray(item.phones) && item.phones.some(p => calBooked.phones.has(p));
                    if (matchedEmail || matchedPhone) {
                        skipped.push({ email: item.email, profile: item.profile, reason: 'CALCOM_BOOKING_ACTIVO' });
                    } else {
                        filteredCandidates.push(item);
                    }
                }
                candidates = filteredCandidates;
            }
        }

        const sentItems = [];
        const previews = [];
        const errors = [];
        let abortedReason = null;

        if (!dryRun && candidates.length > 0) {
            transporter = typeof transportFactory === 'function' ? transportFactory() : createPooledSmtpTransport();
            if (!transporter) {
                return {
                    ok: false,
                    error: 'SMTP_NOT_CONFIGURED',
                    candidatesCount: candidates.length,
                    sent: 0,
                    skippedCount: skipped.length
                };
            }
        }

        const zohoUser = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';

        for (const item of candidates) {
            if (sentItems.length >= maxBatch || previews.length >= maxBatch) {
                abortedReason = 'MAX_BATCH_REACHED';
                break;
            }
            if ((Date.now() - startTime) >= timeBudgetMs) {
                abortedReason = 'TIME_BUDGET_REACHED';
                break;
            }

            const unsubUrl = buildUnsubscribeUrl(item.email);
            const rendered = renderNurturingEmail({
                profile: item.profile,
                variant: item.variant,
                day: item.day,
                track: item.track,
                lead: item.lead,
                unsubUrl
            });

            if (dryRun) {
                previews.push({
                    email: item.email,
                    profile: item.profile,
                    variant: item.variant,
                    track: item.track,
                    day: item.day,
                    subject: rendered.subject
                });
                continue;
            }

            try {
                await transporter.sendMail({
                    from: `"Constructora Cuatropuntas SpA" <${zohoUser}>`,
                    to: item.email,
                    replyTo: zohoUser,
                    subject: rendered.subject,
                    html: rendered.html,
                    text: rendered.text,
                    headers: {
                        'List-Unsubscribe': `<${unsubUrl}>`,
                        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
                    }
                });

                await leadsState.saveNurturingState(item.email, {
                    profile: item.profile,
                    variant: item.variant,
                    track: item.track,
                    lastSentDay: item.day,
                    lastSentAt: Date.now(),
                    originTs: item.originTs,
                    failures: 0,
                    lastError: null
                });

                if (item.day === 5 && item.storageKey) {
                    await leadsState.refreshLeadTtl(item.storageKey);
                }

                sentItems.push({
                    email: item.email,
                    profile: item.profile,
                    variant: item.variant,
                    track: item.track,
                    day: item.day
                });
            } catch (smtpErr) {
                const kind = classifySmtpError(smtpErr);
                errors.push({ email: item.email, kind, message: smtpErr.message });

                if (kind === 'CIRCUIT_BREAK') {
                    abortedReason = `SMTP_CIRCUIT_BREAKER:${smtpErr.responseCode || smtpErr.code || smtpErr.message}`;
                    break;
                }

                if (kind === 'PERMANENT_BOUNCE') {
                    const prev = existingNurturingMap.get(item.email);
                    const prevFailures = (prev && prev.profile === item.profile) ? Number(prev.failures || 0) : 0;
                    await leadsState.saveNurturingState(item.email, {
                        profile: item.profile,
                        variant: item.variant,
                        lastSentDay: (prev && prev.profile === item.profile) ? Number(prev.lastSentDay || 0) : 0,
                        originTs: item.originTs,
                        failures: prevFailures + 1,
                        lastError: String(smtpErr.message || 'SMTP_5XX').slice(0, 160)
                    });
                }
            }
        }

        return {
            ok: true,
            dryRun: Boolean(dryRun),
            scannedRecords: records.length,
            uniqueEmails: emails.length,
            eligibleCount: candidates.length,
            sent: sentItems.length,
            sentItems,
            previews,
            skippedCount: skipped.length,
            errors,
            abortedReason,
            durationMs: Date.now() - startTime
        };
    } finally {
        if (transporter && typeof transporter.close === 'function') {
            try { transporter.close(); } catch {}
        }
        if (lockId) {
            await leadsState.releaseNurturingLock(lockId);
        }
    }
}

function parseBodySafe(req) {
    let body = req && req.body;
    if (typeof body === 'string') {
        try {
            return JSON.parse(body);
        } catch {
            const params = new URLSearchParams(body);
            const obj = {};
            for (const [k, v] of params.entries()) obj[k] = v;
            return obj;
        }
    }
    if (Buffer.isBuffer(body)) {
        return parseBodySafe({ body: body.toString('utf8') });
    }
    return body && typeof body === 'object' ? body : {};
}

async function handleCronRequest(req, res) {
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }
    if (!isAuthorizedCronRequest(req)) {
        return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }

    const body = parseBodySafe(req);
    const query = (req && req.query) || {};
    const dryRun =
        query.dryRun === '1' ||
        query.dryRun === 'true' ||
        query.dryRun === true ||
        body.dryRun === true ||
        body.dryRun === 'true';

    const result = await runNurturingDispatch({ dryRun, blockTestDomains: true });
    const status = result.ok === false ? 500 : 200;
    return res.status(status).json(result);
}

function renderUnsubHtml({ title, bodyHtml }) {
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head><body style="font-family:Arial,sans-serif;background:rgba(14,26,36,0.04);color:#05080B;padding:32px 16px;"><div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid rgba(14,26,36,0.14);border-radius:10px;padding:28px;">${bodyHtml}</div></body></html>`;
}

async function handleUnsubscribeRequest(req, res) {
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }

    const query = (req && req.query) || {};
    const body = parseBodySafe(req);
    const rawEmail = query.email || body.email || '';
    const email = leadsState.normalizeEmail(rawEmail);
    const token = query.token || body.token || '';

    const wantsJson = String((req.headers && (req.headers.accept || req.headers.Accept)) || '').includes('application/json');

    if (!verifyUnsubscribeToken(email, token)) {
        if (wantsJson) {
            return res.status(403).json({ ok: false, error: 'Token de baja inválido o expirado.' });
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(403).send(renderUnsubHtml({
            title: 'Enlace inválido — Cuatropuntas',
            bodyHtml: '<h2 style="color:#0E1A24;margin-top:0;">Enlace de baja inválido</h2><p>No fue posible validar la firma de seguridad de esta solicitud.</p><p><a href="https://www.cuatropuntas.com" style="color:#0E1A24;font-weight:bold;">Volver a Cuatropuntas</a></p>'
        }));
    }

    const safeEmail = escapeHtml(email);
    const safeToken = escapeHtml(token);

    if (req.method === 'GET') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(renderUnsubHtml({
            title: 'Confirmar baja de correos — Cuatropuntas',
            bodyHtml: `<h2 style="color:#0E1A24;margin-top:0;">Confirmar baja de seguimiento</h2><p>¿Deseas dejar de recibir correos de seguimiento técnico para <strong>${safeEmail}</strong>?</p><form method="POST" action="/api/unsubscribe?email=${encodeURIComponent(email)}&amp;token=${encodeURIComponent(token)}"><input type="hidden" name="email" value="${safeEmail}"><input type="hidden" name="token" value="${safeToken}"><button type="submit" style="background:#00B4F0;color:#05080B;border:none;padding:12px 22px;border-radius:6px;font-weight:bold;cursor:pointer;">Confirmar baja de correos</button></form>`
        }));
    }

    await leadsState.markUnsubscribed(email);

    if (wantsJson) {
        return res.status(200).json({ ok: true, unsubscribed: true, email });
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(renderUnsubHtml({
        title: 'Baja confirmada — Cuatropuntas',
        bodyHtml: `<h2 style="color:#0E1A24;margin-top:0;">Baja confirmada</h2><p>El correo <strong>${safeEmail}</strong> ha sido dado de baja de nuestra secuencia automatizada de seguimiento.</p><p><a href="https://www.cuatropuntas.com" style="color:#0E1A24;font-weight:bold;">Volver a www.cuatropuntas.com</a></p>`
    }));
}

module.exports = {
    PROFILES,
    TRACKS,
    BLOG_POSTS,
    EXPLORATORY_VISIT_DESC,
    DAY3_MIN_MS,
    DAY5_MIN_MS,
    DAY7_MIN_MS,
    DAY15_MIN_MS,
    MAX_AGE_MS,
    MAX_AGE_EXPLORATORY_MS,
    CALCOM_LOOKBACK_MS,
    DEFAULT_MAX_BATCH,
    DEFAULT_TIME_BUDGET_MS,
    escapeHtml,
    signUnsubscribeToken,
    verifyUnsubscribeToken,
    buildUnsubscribeUrl,
    isAuthorizedCronRequest,
    isReservedTestEmail,
    classifyQuotedProfile,
    consolidateAndClassifyLeads,
    fetchActiveCalcomBookings,
    renderNurturingEmail,
    runNurturingDispatch,
    handleCronRequest,
    handleUnsubscribeRequest
};

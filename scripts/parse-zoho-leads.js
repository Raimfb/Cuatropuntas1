#!/usr/bin/env node
/**
 * scripts/parse-zoho-leads.js
 *
 * Extractor automático de leads históricos desde Zoho Mail hacia `scripts/historical-leads.json`
 * compatible 100% con `scripts/import-historical-leads.js` y `Spec 038`.
 *
 * Modos de entrada (mutuamente excluyentes):
 *   --zip <ruta.zip>   Lee archivos `.eml` dentro de un export ZIP de Zoho Mail.
 *   --imap             Conecta vía TLS a `imap.zoho.com:993` con ZOHO_USER / ZOHO_PASS (.env.local / .env).
 *
 * Opciones adicionales:
 *   --out <ruta.json>          Archivo de salida (default: scripts/historical-leads.json).
 *   --modo-inicio <hoy|dia3_manana>  Programación de inicio en Spec 038 (default: hoy).
 *   --folders <a,b,c>          Carpetas IMAP específicas separadas por coma (default: todas salvo Spam/Trash/Drafts).
 *   -h, --help                 Muestra ayuda.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const AdmZip = require('adm-zip');
const { simpleParser } = require('mailparser');
const { ImapFlow } = require('imapflow');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT_FILE = path.join(__dirname, 'historical-leads.json');

const leadsState = require('../lib/leads-state');
const quoteModule = require('../api/quote');
const importer = require('./import-historical-leads');
const { PROFILES } = require('../api/_emailNurturing');

const EMAIL_FIND_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const IGNORED_SYSTEM_DOMAINS = [
    'cuatropuntas.com',
    'cal.com',
    'calendar.google.com',
    'group.calendar.google.com',
    'zohomail.com'
];

function loadLocalEnvFiles() {
    const candidates = [
        path.join(ROOT, '.env.local'),
        path.join(ROOT, '.env'),
        path.join(ROOT, '.vercel', '.env.production.local')
    ];
    for (const filePath of candidates) {
        if (fs.existsSync(filePath)) {
            dotenv.config({ path: filePath, override: false, quiet: true });
        }
    }
}

function parseCliArgs(argv = process.argv.slice(2)) {
    let mode = null;
    let zipPath = null;
    let outPath = DEFAULT_OUTPUT_FILE;
    let modoInicio = 'hoy';
    let folders = null;
    let help = false;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') {
            help = true;
        } else if (arg === '--imap') {
            if (mode === 'zip') throw new Error('Usa `--zip` o `--imap`, no ambos al mismo tiempo.');
            mode = 'imap';
        } else if (arg === '--zip') {
            if (mode === 'imap') throw new Error('Usa `--zip` o `--imap`, no ambos al mismo tiempo.');
            const nextVal = argv[i + 1];
            if (!nextVal || nextVal.startsWith('-')) {
                throw new Error('La opción `--zip` requiere la ruta del archivo .zip.');
            }
            mode = 'zip';
            zipPath = path.resolve(process.cwd(), nextVal);
            i += 1;
        } else if (arg.startsWith('--zip=')) {
            if (mode === 'imap') throw new Error('Usa `--zip` o `--imap`, no ambos al mismo tiempo.');
            const val = arg.slice('--zip='.length).trim();
            if (!val) throw new Error('La opción `--zip=` no puede estar vacía.');
            mode = 'zip';
            zipPath = path.resolve(process.cwd(), val);
        } else if (arg === '--out') {
            const nextVal = argv[i + 1];
            if (!nextVal || nextVal.startsWith('-')) {
                throw new Error('La opción `--out` requiere una ruta JSON válida.');
            }
            outPath = path.resolve(process.cwd(), nextVal);
            i += 1;
        } else if (arg.startsWith('--out=')) {
            const val = arg.slice('--out='.length).trim();
            if (!val) throw new Error('La opción `--out=` no puede estar vacía.');
            outPath = path.resolve(process.cwd(), val);
        } else if (arg === '--modo-inicio') {
            const nextVal = (argv[i + 1] || '').trim().toLowerCase();
            if (nextVal !== 'hoy' && nextVal !== 'dia3_manana') {
                throw new Error('`--modo-inicio` debe ser `hoy` o `dia3_manana`.');
            }
            modoInicio = nextVal;
            i += 1;
        } else if (arg.startsWith('--modo-inicio=')) {
            const val = arg.slice('--modo-inicio='.length).trim().toLowerCase();
            if (val !== 'hoy' && val !== 'dia3_manana') {
                throw new Error('`--modo-inicio=` debe ser `hoy` o `dia3_manana`.');
            }
            modoInicio = val;
        } else if (arg === '--folders') {
            const nextVal = argv[i + 1];
            if (!nextVal || nextVal.startsWith('-')) {
                throw new Error('La opción `--folders` requiere nombres separados por coma.');
            }
            folders = nextVal.split(',').map(s => s.trim()).filter(Boolean);
            i += 1;
        } else if (arg.startsWith('--folders=')) {
            folders = arg.slice('--folders='.length).split(',').map(s => s.trim()).filter(Boolean);
        } else {
            throw new Error(`Argumento CLI desconocido: "${arg}". Usa --help para ver las opciones.`);
        }
    }

    if (!help && !mode) {
        throw new Error('Debes indicar `--zip <ruta.zip>` o `--imap`. Usa --help para ver ejemplos.');
    }

    return { mode, zipPath, outPath, modoInicio, folders, help };
}

function printHelp() {
    console.log(`
Uso:
  node scripts/parse-zoho-leads.js --zip <ruta-al-export.zip> [--modo-inicio hoy|dia3_manana] [--out ruta.json]
  node scripts/parse-zoho-leads.js --imap [--folders INBOX,Sent] [--modo-inicio hoy|dia3_manana]

Opciones:
  --zip <ruta.zip>      Extrae y parsea archivos .eml de un export ZIP de Zoho Mail.
  --imap                Conecta vía TLS a imap.zoho.com:993 usando ZOHO_USER y ZOHO_PASS (.env.local / .env).
  --folders <lista>     Carpetas IMAP a escanear (default: todas excepto Spam, Trash, Drafts).
  --modo-inicio <modo>  'hoy' (default, recomendado para olas) o 'dia3_manana'.
  --out <ruta.json>     Archivo de salida (default: scripts/historical-leads.json).
  -h, --help            Muestra esta ayuda.
`.trim());
}

function normalizeAscii(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function decodeHtmlEntities(str) {
    if (!str) return '';
    const named = {
        aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
        Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
        nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
        deg: '°', ordm: 'º', sup2: '²', ndash: '–', mdash: '—', middot: '·'
    };
    return String(str)
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) ? String.fromCodePoint(code) : '';
        })
        .replace(/&#(\d+);/g, (_, dec) => {
            const code = parseInt(dec, 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : '';
        })
        .replace(/&([a-zA-Z0-9#]+);/g, (m, key) => (Object.prototype.hasOwnProperty.call(named, key) ? named[key] : m));
}

function htmlToLinesText(html) {
    if (!html) return '';
    const withBreaks = String(html)
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/[\r\n]+/g, ' ')
        .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ' ')
        .replace(/<\/(tr|li|p|div|h[1-6]|blockquote)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');

    return decodeHtmlEntities(withBreaks)
        .split('\n')
        .map(line => line.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}

function extractAddressList(addrField) {
    if (!addrField) return [];
    const entries = Array.isArray(addrField) ? addrField : [addrField];
    const emails = [];
    for (const entry of entries) {
        if (entry && Array.isArray(entry.value)) {
            for (const item of entry.value) {
                if (item && item.address) {
                    const norm = leadsState.normalizeEmail(item.address);
                    if (norm) emails.push(norm);
                }
            }
        } else if (entry && entry.address) {
            const norm = leadsState.normalizeEmail(entry.address);
            if (norm) emails.push(norm);
        }
    }
    return [...new Set(emails)];
}

function isIgnoredSystemEmail(email) {
    const em = leadsState.normalizeEmail(email);
    if (!em || !em.includes('@')) return true;
    const [local, domain] = em.split('@');
    if (local.startsWith('noreply') || local.startsWith('no-reply') || local.startsWith('mailer-daemon') || local.startsWith('postmaster') || local.startsWith('notifications')) {
        return true;
    }
    return IGNORED_SYSTEM_DOMAINS.some(d => domain === d || domain.endsWith(`.${d}`));
}

function extractLabeledField(textLines, labelPatterns) {
    const lines = String(textLines || '').split('\n');
    for (const line of lines) {
        for (const pat of labelPatterns) {
            const m = line.match(pat);
            if (m && m[1]) {
                const cleaned = importer.sanitizeInlineText(m[1]);
                if (cleaned) return cleaned;
            }
        }
    }
    return '';
}

function getIcsCalendarText(parsedMail) {
    const chunks = [];
    if (Array.isArray(parsedMail.attachments)) {
        for (const att of parsedMail.attachments) {
            const ct = String(att.contentType || '').toLowerCase();
            const fn = String(att.filename || '').toLowerCase();
            if (ct.includes('calendar') || fn.endsWith('.ics')) {
                if (Buffer.isBuffer(att.content)) {
                    chunks.push(att.content.toString('utf8'));
                } else if (typeof att.content === 'string') {
                    chunks.push(att.content);
                }
            }
        }
    }
    return chunks.join('\n').replace(/\r\n[ \t]/g, '');
}

/**
 * Detecta confirmaciones, reprogramaciones y cancelaciones de Cal.com y extrae el email del asistente.
 */
function parseCalcomEmail(parsedMail, combinedText, htmlRaw, icsText, dateMs) {
    const subject = importer.sanitizeInlineText(parsedMail.subject || '');
    const fromAddrs = extractAddressList(parsedMail.from);
    const fromText = normalizeAscii(parsedMail.from?.text || '');
    const isCalSender = fromAddrs.some(a => /@([a-z0-9-]+\.)?cal\.com$/i.test(a)) || fromText.includes('cal.com');
    const isCalIcs = /cal\.com/i.test(icsText);
    const isCalSubject = /^(confirmed|new booking|booking|rescheduled|cancelled|canceled|confirmad[oa]|nueva reserva|reprogramad[oa]|cancelad[oa]|invitation)/i.test(subject);
    const hasCalBody = /cal\.com|visita\s*t[eé]cnica|evaluaci[oó]n\s*t[eé]cnica/i.test(combinedText);

    if (!isCalSender && !isCalIcs && !(isCalSubject && hasCalBody)) {
        return null;
    }

    const isCancelled = /\b(cancelled|canceled|cancelad[oa]|declined|rejected)\b/i.test(subject);
    const status = isCancelled ? 'cancelled' : 'confirmed';

    const attendeeCandidates = [];

    // 1. Desde .ics ATTENDEE (máxima precisión)
    if (icsText) {
        const icsMatches = icsText.matchAll(/ATTENDEE[^:\r\n]*:mailto:([^\s;\r\n<>]+)/gi);
        for (const m of icsMatches) {
            attendeeCandidates.push(m[1]);
        }
    }

    // 2. Desde Reply-To (Cal.com suele poner el email del cliente en Reply-To)
    attendeeCandidates.push(...extractAddressList(parsedMail.replyTo));

    // 3. Desde etiquetas explícitas en el cuerpo
    const labeledVal = extractLabeledField(combinedText, [
        /^(?:attendee|attendees|invitado|invitados|participante|participantes|guest|who|email|correo)\s*[:\-]\s*(.+)$/i
    ]);
    if (labeledVal) {
        const m = labeledVal.match(EMAIL_FIND_REGEX);
        if (m) attendeeCandidates.push(...m);
    }

    // 4. Fallback: escanear emails en texto/HTML/To filtrando dominios de sistema
    for (const addr of extractAddressList(parsedMail.to)) {
        attendeeCandidates.push(addr);
    }
    const textEmails = `${combinedText}\n${htmlRaw || ''}`.match(EMAIL_FIND_REGEX) || [];
    attendeeCandidates.push(...textEmails);

    const attendeeEmails = [...new Set(
        attendeeCandidates
            .map(e => leadsState.normalizeEmail(e))
            .filter(e => e && !isIgnoredSystemEmail(e))
    )];

    if (attendeeEmails.length === 0) return null;

    return {
        kind: 'CALCOM',
        status,
        attendeeEmails,
        dateMs,
        subject
    };
}

function inferPermisosFromEmail(subject, estadoDomText, tipo) {
    // 1. Etiqueta en corchetes del asunto (ej: [Planos], [Permiso DOM Listo], [Desde Cero])
    const bracketMatch = subject.match(/\[([^\]]+)\]\s*-[^[]*$/i) || subject.match(/\[([^\]]+)\]/i);
    const candidates = [estadoDomText, bracketMatch ? bracketMatch[1] : ''].filter(Boolean);

    for (const raw of candidates) {
        const norm = normalizeAscii(raw);
        if (!norm) continue;
        if (norm.includes('permiso dom aprobado') || norm.includes('permiso dom listo') || norm.includes('permiso de edificacion dom aprobado')) {
            return 'PermisoAprobado';
        }
        if (norm.includes('arquitecto propio') || norm.includes('arq. propio')) {
            return 'ArquitectoPropio';
        }
        if (norm.includes('planos listos') || norm.includes('con planos') || norm.includes('planos de arquitectura listos')) {
            return 'Planos';
        }
        if (norm.includes('proyecto completo') || norm.includes('desde cero') || norm.includes('proyecto desde cero') || norm.includes('evaluacion de factibilidad')) {
            return 'Idea';
        }
    }

    // 2. Correos históricos anteriores a la introducción de `Estado DOM / Planos`
    return 'Idea';
}

function parseQuoteEmail(parsedMail, combinedText, htmlRaw, dateMs, modoInicio) {
    const subject = importer.sanitizeInlineText(parsedMail.subject || '');
    const normSubj = normalizeAscii(subject);
    const normBody = normalizeAscii(combinedText);

    // Excluir rebotes y seguimientos Spec 038 propios
    if (normSubj.includes('undelivered') || normSubj.includes('delivery status') || normSubj.includes('failure notice')) {
        return null;
    }

    const isAdminQuote =
        normSubj.includes('nueva cotizacion web') ||
        normSubj.includes('nuevo lead + estimacion referencial') ||
        normBody.includes('nuevo cliente ha cotizado en la web') ||
        normBody.includes('el sistema automatico ha emitido y enviado una estimacion referencial') ||
        normBody.includes('el sistema automatico acaba de enviarle una estimacion referencial');

    const isClientQuoteFallback =
        !isAdminQuote &&
        (normSubj.includes('diagnostico y presupuesto preliminar') || normBody.includes('ficha de estimacion referencial'));

    if (!isAdminQuote && !isClientQuoteFallback) {
        return null;
    }

    // 1. Email
    let email = '';
    for (const m of String(htmlRaw || '').matchAll(/mailto:([^"'>\s?]+)/gi)) {
        const candidate = leadsState.normalizeEmail(m[1]);
        if (candidate && !isIgnoredSystemEmail(candidate)) {
            email = candidate;
            break;
        }
    }
    if (!email) {
        const emailLabel = extractLabeledField(combinedText, [/^email\s*:\s*(.+)$/i, /^correo\s*:\s*(.+)$/i]);
        const found = (emailLabel || '').match(EMAIL_FIND_REGEX) || [];
        for (const cand of found) {
            const norm = leadsState.normalizeEmail(cand);
            if (norm && !isIgnoredSystemEmail(norm)) {
                email = norm;
                break;
            }
        }
    }
    if (!email && isClientQuoteFallback) {
        const toAddrs = extractAddressList(parsedMail.to).filter(e => !isIgnoredSystemEmail(e));
        if (toAddrs[0]) email = toAddrs[0];
    }
    if (!email || isIgnoredSystemEmail(email)) {
        return { incomplete: true, reason: 'COTIZADO sin email de cliente' };
    }

    // 2. Nombre
    let nombre = extractLabeledField(combinedText, [/^nombre\s*:\s*(.+)$/i]);
    if (!nombre) {
        const subMatch = subject.match(/NUEVA COTIZACI[ÓO]N WEB:\s*([^(]+)/i) ||
            subject.match(/NUEVO LEAD \+ ESTIMACI[ÓO]N REFERENCIAL:\s*([^(]+)/i);
        if (subMatch) nombre = importer.sanitizeInlineText(subMatch[1]);
    }
    if (!nombre && isClientQuoteFallback) {
        const salMatch = combinedText.match(/Estimado\(a\)\s+([^,\n]+)/i);
        if (salMatch && salMatch[1].trim().toLowerCase() !== 'cliente') {
            nombre = importer.sanitizeInlineText(salMatch[1]);
        }
    }
    if (!nombre) nombre = 'Estimado(a)';

    // 3. Teléfono (opcional -> +569XXXXXXXX)
    let telefono = '';
    const telCandidates = [];
    const telHref = String(htmlRaw || '').match(/href=["']tel:([^"']+)["']/i);
    if (telHref) telCandidates.push(telHref[1]);
    const waHref = String(htmlRaw || '').match(/https?:\/\/wa\.me\/(\d{8,15})/i);
    if (waHref) telCandidates.push(waHref[1]);
    const phoneLabel = extractLabeledField(combinedText, [/^(?:tel[eé]fono|celular|whatsapp)\s*:\s*(.+)$/i]);
    if (phoneLabel) telCandidates.push(phoneLabel);

    for (const rawPh of telCandidates) {
        const normPh = importer.normalizeChileanMobile(rawPh);
        if (!normPh.empty && !normPh.error) {
            telefono = normPh.e164;
            break;
        }
    }

    // 4. Proyecto -> Tipo, Área m², Sistema, Pisos
    const proyectoRaw = extractLabeledField(combinedText, [/^proyecto\s*:\s*(.+)$/i]);
    const projSource = `${proyectoRaw} ${subject}`;

    const areaMatch = projSource.match(/(\d+(?:[.,]\d+)?)\s*m[²2]/i);
    const areaNum = areaMatch ? importer.parseAreaValue(areaMatch[1]) : NaN;
    const canonicalTipo = importer.canonicalizeTipo(proyectoRaw || subject);

    if (!canonicalTipo || !Number.isFinite(areaNum) || areaNum < 3) {
        return { incomplete: true, email, reason: 'COTIZADO sin tipo o areaNum válidos (ej. formulario antiguo de contacto)' };
    }

    const pisosMatch = projSource.match(/(\d+)\s*(?:º|°)?\s*piso/i);
    const pisos = pisosMatch ? Number(pisosMatch[1]) : undefined;
    const sistemaRaw = extractLabeledField(combinedText, [/^sistema constructivo\s*:\s*(.+)$/i]) || proyectoRaw;
    const sistema = importer.canonicalizeSistema(sistemaRaw);

    // 5. Rango UF (`minUF`, `maxUF`)
    const rangeLabel = extractLabeledField(combinedText, [
        /^rango uf\s*:\s*(.+)$/i,
        /^inversi[oó]n estimada\s*:\s*(.+)$/i
    ]);
    let minUF = NaN;
    let maxUF = NaN;
    const rangePatterns = [
        rangeLabel,
        combinedText,
        subject
    ];
    for (const candidateText of rangePatterns) {
        if (!candidateText) continue;
        const m = candidateText.match(/([\d.,]+)\s*(?:a|-|–)\s*([\d.,]+)\s*UF/i);
        if (m) {
            minUF = importer.parseUfValue(m[1]);
            maxUF = importer.parseUfValue(m[2]);
            if (Number.isFinite(minUF) && Number.isFinite(maxUF) && minUF >= 15 && maxUF >= minUF) {
                break;
            }
        }
    }
    if (!Number.isFinite(minUF) || !Number.isFinite(maxUF) || minUF < 15 || maxUF < minUF) {
        return { incomplete: true, email, reason: 'COTIZADO sin rango minUF/maxUF válido' };
    }

    // 6. Comuna
    let comuna = extractLabeledField(combinedText, [
        /^ubicaci[oó]n\s*:\s*(.+)$/i,
        /^sector de la obra\s*:\s*(.+)$/i,
        /^comuna(?:\s*rm)?\s*:\s*(.+)$/i
    ]);
    if (!comuna) {
        const subComuna = subject.match(/\]\s*-\s*(.+)$/) || subject.match(/\ben\s+(.+?)\s*[—–-]\s*Cuatropuntas/i);
        if (subComuna) comuna = importer.sanitizeInlineText(subComuna[1]);
    }
    comuna = comuna.replace(/,\s*RM$/i, '').trim() || 'Región Metropolitana';

    // 7. Estado DOM (`permisosKey` y `adminBadge`)
    const estadoDomRaw = extractLabeledField(combinedText, [
        /^estado dom\s*\/\s*planos\s*:\s*(.+)$/i,
        /^planos\s*\/\s*permiso dom\s*:\s*(.+)$/i,
        /^estado dom\s*:\s*(.+)$/i
    ]);
    const permisosKey = inferPermisosFromEmail(subject, estadoDomRaw, canonicalTipo);
    const adminBadge = quoteModule.getPermisosData(permisosKey, canonicalTipo).adminBadge;

    const record = {
        email,
        nombre,
        ...(telefono ? { telefono } : {}),
        origen: 'COTIZADO',
        comuna,
        tipo: canonicalTipo,
        areaNum,
        ...(pisos ? { pisos } : {}),
        ...(sistema ? { sistema } : {}),
        minUF,
        maxUF,
        permisosKey,
        adminBadge,
        modoInicio
    };

    return {
        kind: 'LEAD',
        priority: isAdminQuote ? 2 : 1,
        dateMs,
        record
    };
}

function parseGuideEmail(parsedMail, combinedText, dateMs, modoInicio) {
    const subject = importer.sanitizeInlineText(parsedMail.subject || '');
    const normSubj = normalizeAscii(subject);
    const normBody = normalizeAscii(combinedText);

    const isAdminGuide =
        normSubj.includes('[lead email-gate dom]') ||
        normBody.includes('nuevo lead capturado por descarga de guia pdf');
    const isClientBccGuide = !isAdminGuide && normSubj.includes('tu guia pdf dom:');

    if (!isAdminGuide && !isClientBccGuide) {
        return null;
    }

    let email = '';
    const emailLabel = extractLabeledField(combinedText, [/^email\s*:\s*(.+)$/i]);
    if (emailLabel) {
        const found = emailLabel.match(EMAIL_FIND_REGEX);
        if (found && !isIgnoredSystemEmail(found[0])) email = leadsState.normalizeEmail(found[0]);
    }
    if (!email && isClientBccGuide) {
        const toAddrs = extractAddressList(parsedMail.to).filter(e => !isIgnoredSystemEmail(e));
        if (toAddrs[0]) email = toAddrs[0];
    }
    if (!email || isIgnoredSystemEmail(email)) {
        return { incomplete: true, reason: 'LEAD_GUIA_DOM sin email de cliente' };
    }

    let nombre = extractLabeledField(combinedText, [/^nombre\s*:\s*(.+)$/i]);
    if (!nombre) {
        const subName = subject.match(/\[Lead Email-Gate DOM\]\s*(.+?)\s+descarg[oó]/i);
        if (subName) nombre = importer.sanitizeInlineText(subName[1]);
    }
    if (!nombre && isClientBccGuide) {
        const sal = combinedText.match(/Hola\s+([^,\n]+),/i);
        if (sal) nombre = importer.sanitizeInlineText(sal[1]);
    }
    if (!nombre) nombre = 'Estimado(a)';

    const guiaText = `${subject} ${combinedText}`;
    const normGuiaText = normalizeAscii(guiaText);
    const guia = (normGuiaText.includes('recepcion-final') || normGuiaText.includes('checklist'))
        ? 'recepcion-final'
        : 'permiso-edificacion';

    return {
        kind: 'LEAD',
        priority: isAdminGuide ? 2 : 1,
        dateMs,
        record: {
            email,
            nombre,
            origen: 'LEAD_GUIA_DOM',
            guia,
            modoInicio
        }
    };
}

function resolveEmailTimestamp(parsedMail, combinedText) {
    if (parsedMail.date instanceof Date && !Number.isNaN(parsedMail.date.getTime())) {
        return parsedMail.date.getTime();
    }
    const fechaLine = extractLabeledField(combinedText, [/^fecha\s*:\s*(.+)$/i]);
    if (fechaLine) {
        const ts = Date.parse(fechaLine);
        if (Number.isFinite(ts) && ts > 0) return ts;
    }
    return 0;
}

async function parseSingleEmlBuffer(rawSource, options = {}) {
    const modoInicio = options.modoInicio || 'hoy';
    const parsedMail = await simpleParser(rawSource);
    const htmlRaw = typeof parsedMail.html === 'string' ? parsedMail.html : '';
    const textRaw = typeof parsedMail.text === 'string' ? decodeHtmlEntities(parsedMail.text) : '';
    const htmlLines = htmlRaw ? htmlToLinesText(htmlRaw) : '';
    const combinedText = [textRaw, htmlLines].filter(Boolean).join('\n');
    const icsText = getIcsCalendarText(parsedMail);
    const dateMs = resolveEmailTimestamp(parsedMail, combinedText);

    const calEvent = parseCalcomEmail(parsedMail, combinedText, htmlRaw, icsText, dateMs);
    if (calEvent) return calEvent;

    const quoteRes = parseQuoteEmail(parsedMail, combinedText, htmlRaw, dateMs, modoInicio);
    if (quoteRes) return quoteRes;

    const guideRes = parseGuideEmail(parsedMail, combinedText, dateMs, modoInicio);
    if (guideRes) return guideRes;

    return { kind: 'OTHER' };
}

/**
 * Consolida leads extraídos, excluye confirmados en Cal.com, valida contra schema oficial,
 * deduplica por email (COTIZADO > LEAD_GUIA_DOM, más reciente gana) y ordena descendente por fecha.
 */
async function parseAndConsolidateRawMessages(rawSources = [], options = {}) {
    const modoInicio = options.modoInicio || 'hoy';
    const nowTs = options.nowTs || Date.now();

    const calEventsByEmail = new Map();
    const rawLeadItems = [];
    let totalEmails = 0;
    let skippedOther = 0;
    let skippedIncomplete = 0;
    let invalidNormalized = 0;

    for (const item of rawSources) {
        totalEmails += 1;
        const src = Buffer.isBuffer(item) || typeof item === 'string' ? item : item?.source;
        if (!src) {
            skippedOther += 1;
            continue;
        }

        const parsed = await parseSingleEmlBuffer(src, { modoInicio });
        if (parsed.kind === 'CALCOM') {
            for (const em of parsed.attendeeEmails) {
                if (!calEventsByEmail.has(em)) calEventsByEmail.set(em, []);
                calEventsByEmail.get(em).push({ status: parsed.status, dateMs: parsed.dateMs });
            }
        } else if (parsed.kind === 'LEAD') {
            rawLeadItems.push(parsed);
        } else if (parsed.incomplete) {
            skippedIncomplete += 1;
        } else {
            skippedOther += 1;
        }
    }

    // Resolver correos con reserva Cal.com vigente (último evento confirmed y no cancelado)
    const calcomExcludedEmails = new Set();
    for (const [em, events] of calEventsByEmail.entries()) {
        events.sort((a, b) => a.dateMs - b.dateMs);
        const latest = events[events.length - 1];
        if (latest && latest.status === 'confirmed') {
            calcomExcludedEmails.add(em);
        }
    }

    const byEmail = new Map();
    let excludedByCalcom = 0;
    let duplicatesMerged = 0;

    // Agrupar y validar con normalizeAndBuildLead
    for (let i = 0; i < rawLeadItems.length; i++) {
        const entry = rawLeadItems[i];
        const em = entry.record.email;

        if (calcomExcludedEmails.has(em)) {
            excludedByCalcom += 1;
            continue;
        }

        const validation = importer.normalizeAndBuildLead(entry.record, i, nowTs);
        if (validation.error) {
            invalidNormalized += 1;
            continue;
        }

        const prev = byEmail.get(em);
        if (!prev) {
            byEmail.set(em, entry);
            continue;
        }

        duplicatesMerged += 1;
        const prevIsQuote = prev.record.origen === 'COTIZADO';
        const curIsQuote = entry.record.origen === 'COTIZADO';

        if (!prevIsQuote && curIsQuote) {
            if (entry.record.nombre === 'Estimado(a)' && prev.record.nombre && prev.record.nombre !== 'Estimado(a)') {
                entry.record.nombre = prev.record.nombre;
            }
            byEmail.set(em, entry);
        } else if (prevIsQuote && !curIsQuote) {
            // COTIZADO prevalece siempre sobre LEAD_GUIA_DOM
            continue;
        } else {
            // Mismo origen: gana el más reciente; en empate de fecha (<=60s), gana Admin alert (priority 2)
            const timeDiff = entry.dateMs - prev.dateMs;
            const curWins = timeDiff > 60000 || (Math.abs(timeDiff) <= 60000 && entry.priority >= prev.priority);
            if (curWins) {
                if (!entry.record.telefono && prev.record.telefono) {
                    entry.record.telefono = prev.record.telefono;
                }
                if (entry.record.nombre === 'Estimado(a)' && prev.record.nombre && prev.record.nombre !== 'Estimado(a)') {
                    entry.record.nombre = prev.record.nombre;
                }
                byEmail.set(em, entry);
            } else {
                if (!prev.record.telefono && entry.record.telefono) {
                    prev.record.telefono = entry.record.telefono;
                }
                if (prev.record.nombre === 'Estimado(a)' && entry.record.nombre && entry.record.nombre !== 'Estimado(a)') {
                    prev.record.nombre = entry.record.nombre;
                }
            }
        }
    }

    // Ordenar del más reciente al más antiguo
    const consolidated = [...byEmail.values()]
        .sort((a, b) => b.dateMs - a.dateMs);

    const profileCounts = {
        [PROFILES.OBRA_MAYOR_INTEGRAL]: 0,
        [PROFILES.OBRA_MAYOR_EJECUCION]: 0,
        [PROFILES.QUINCHO_REMODELACION]: 0,
        [PROFILES.GUIA_DOM]: 0
    };

    const outputLeads = consolidated.map((entry, idx) => {
        const built = importer.normalizeAndBuildLead(entry.record, idx, nowTs);
        const cls = importer.previewSpec038Classification(built);
        if (Object.prototype.hasOwnProperty.call(profileCounts, cls.profile)) {
            profileCounts[cls.profile] += 1;
        }
        return entry.record;
    });

    return {
        leads: outputLeads,
        stats: {
            totalEmailsScanned: totalEmails,
            calcomConfirmedEmails: calcomExcludedEmails.size,
            excludedLeadHitsByCalcom: excludedByCalcom,
            duplicatesMerged,
            skippedIncomplete,
            invalidNormalized,
            skippedOther,
            totalExported: outputLeads.length,
            profileCounts
        }
    };
}

function readEmlsFromZipFile(zipPath) {
    if (!fs.existsSync(zipPath)) {
        throw new Error(`Archivo ZIP no encontrado: ${zipPath}`);
    }
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries();
    const rawSources = [];

    for (const entry of entries) {
        if (!entry.isDirectory && /\.eml$/i.test(entry.entryName)) {
            rawSources.push({ name: entry.entryName, source: entry.getData() });
        }
    }
    return rawSources;
}

function isRelevantImapFolder(mailbox, customFolders = null) {
    const folderPath = String(mailbox.path || '');
    const flags = mailbox.flags ? [...mailbox.flags] : [];
    const specialUse = String(mailbox.specialUse || '').toLowerCase();

    if (flags.some(f => String(f).toLowerCase() === '\\noselect')) return false;

    if (Array.isArray(customFolders) && customFolders.length > 0) {
        const normPath = normalizeAscii(folderPath);
        return customFolders.some(cf => normalizeAscii(cf) === normPath);
    }

    if (['\\trash', '\\junk', '\\drafts'].includes(specialUse)) return false;
    if (/^(trash|papelera|spam|junk|drafts|borradores|outbox)$/i.test(normalizeAscii(mailbox.name || folderPath))) {
        return false;
    }
    return true;
}

function isCandidateEnvelope(envelope) {
    if (!envelope) return false;
    const subj = normalizeAscii(envelope.subject || '');
    const fromStr = (envelope.from || []).map(f => normalizeAscii(`${f.name || ''} ${f.address || ''}`)).join(' ');
    const toStr = (envelope.to || []).map(f => normalizeAscii(f.address || '')).join(' ');

    if (fromStr.includes('cal.com') || subj.includes('cal.com')) return true;
    if (/\b(confirmed|new booking|rescheduled|cancelled|canceled|confirmad[oa]|nueva reserva|reprogramad[oa]|invitation)\b/.test(subj)) {
        return true;
    }
    if (/cotizacion|estimacion|nuevo lead|email-gate|guia pdf dom|presupuesto preliminar/.test(subj)) {
        return true;
    }
    if (fromStr.includes('cuatropuntas') || toStr.includes('cuatropuntas')) {
        return subj.includes('cotiz') || subj.includes('lead') || subj.includes('guia') || subj.includes('presupuesto');
    }
    return false;
}

async function readEmlsFromZohoImap({ user, pass, folders = null } = {}) {
    if (!user || !pass) {
        throw new Error('Faltan credenciales ZOHO_USER y/o ZOHO_PASS en .env.local o .env para modo --imap.');
    }

    const client = new ImapFlow({
        host: 'imap.zoho.com',
        port: 993,
        secure: true,
        auth: { user, pass },
        logger: false
    });

    const rawSources = [];
    await client.connect();

    try {
        const mailboxes = await client.list();
        const targetBoxes = mailboxes.filter(m => isRelevantImapFolder(m, folders));

        for (const box of targetBoxes) {
            const lock = await client.getMailboxLock(box.path);
            try {
                if (!client.mailbox || client.mailbox.exists === 0) continue;

                const candidateUids = [];
                for await (const msg of client.fetch('1:*', { uid: true, envelope: true })) {
                    if (isCandidateEnvelope(msg.envelope)) {
                        candidateUids.push(msg.uid);
                    }
                }

                for (let i = 0; i < candidateUids.length; i += 40) {
                    const uidChunk = candidateUids.slice(i, i + 40).join(',');
                    for await (const fullMsg of client.fetch(uidChunk, { uid: true, source: true }, { uid: true })) {
                        if (fullMsg && fullMsg.source) {
                            rawSources.push({ name: `${box.path}#${fullMsg.uid}`, source: fullMsg.source });
                        }
                    }
                }
            } finally {
                lock.release();
            }
        }
    } finally {
        await client.logout().catch(() => {});
    }

    return rawSources;
}

async function runZohoParser({
    mode,
    zipPath = null,
    outPath = DEFAULT_OUTPUT_FILE,
    modoInicio = 'hoy',
    folders = null,
    zohoUser = null,
    zohoPass = null,
    rawSourcesOverride = null,
    nowTs = Date.now()
} = {}) {
    let rawSources = rawSourcesOverride;
    if (!Array.isArray(rawSources)) {
        if (mode === 'zip') {
            rawSources = readEmlsFromZipFile(zipPath);
        } else if (mode === 'imap') {
            const user = (zohoUser || process.env.ZOHO_USER || '').trim();
            const pass = (zohoPass || process.env.ZOHO_PASS || '').trim();
            rawSources = await readEmlsFromZohoImap({ user, pass, folders });
        } else {
            throw new Error(`Modo no válido: ${mode}`);
        }
    }

    const result = await parseAndConsolidateRawMessages(rawSources, { modoInicio, nowTs });

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(result.leads, null, 2) + '\n', 'utf8');

    return {
        outPath,
        ...result
    };
}

async function main() {
    loadLocalEnvFiles();
    const args = parseCliArgs(process.argv.slice(2));

    if (args.help) {
        printHelp();
        return;
    }

    console.log('=== EXTRACTOR DE LEADS HISTÓRICOS DESDE ZOHO MAIL ===');
    console.log(`Modo entrada : ${args.mode === 'zip' ? `ZIP (${args.zipPath})` : 'IMAP TLS (imap.zoho.com:993)'}`);
    console.log(`Salida JSON  : ${args.outPath}`);
    console.log(`modoInicio   : ${args.modoInicio}\n`);

    const res = await runZohoParser({
        mode: args.mode,
        zipPath: args.zipPath,
        outPath: args.outPath,
        modoInicio: args.modoInicio,
        folders: args.folders
    });

    const { stats } = res;
    console.log('Resumen de extracción y limpieza:');
    console.log(`- Correos analizados                  : ${stats.totalEmailsScanned}`);
    console.log(`- Agendados Cal.com excluidos (emails): ${stats.calcomConfirmedEmails} (${stats.excludedLeadHitsByCalcom} apariciones excluidas)`);
    console.log(`- Duplicados consolidados por email   : ${stats.duplicatesMerged}`);
    console.log(`- Incompletos / no compatibles        : ${stats.skippedIncomplete + stats.invalidNormalized}`);
    console.log(`- Total leads guardados               : ${stats.totalExported}\n`);

    console.log('Distribución por Perfil Spec 038:');
    console.log(`- ${PROFILES.OBRA_MAYOR_INTEGRAL}   : ${stats.profileCounts[PROFILES.OBRA_MAYOR_INTEGRAL]}`);
    console.log(`- ${PROFILES.OBRA_MAYOR_EJECUCION}  : ${stats.profileCounts[PROFILES.OBRA_MAYOR_EJECUCION]}`);
    console.log(`- ${PROFILES.QUINCHO_REMODELACION}  : ${stats.profileCounts[PROFILES.QUINCHO_REMODELACION]}`);
    console.log(`- ${PROFILES.GUIA_DOM}              : ${stats.profileCounts[PROFILES.GUIA_DOM]}`);

    console.log(`\n✅ Guardado en ${res.outPath}`);
    console.log('Siguiente paso seguro (ola de 70 leads en vista previa):');
    console.log('  node scripts/import-historical-leads.js --dry-run --limit 70');
}

if (require.main === module) {
    main().catch((err) => {
        console.error('❌ Error en parse-zoho-leads:', err.message);
        process.exit(1);
    });
}

module.exports = {
    parseCliArgs,
    decodeHtmlEntities,
    htmlToLinesText,
    isIgnoredSystemEmail,
    isRelevantImapFolder,
    isCandidateEnvelope,
    parseCalcomEmail,
    parseQuoteEmail,
    parseGuideEmail,
    parseSingleEmlBuffer,
    parseAndConsolidateRawMessages,
    readEmlsFromZipFile,
    readEmlsFromZohoImap,
    runZohoParser
};

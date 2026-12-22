#!/usr/bin/env node
/**
 * scripts/import-historical-leads.js
 *
 * CLI seguro (fail-closed) para importar leads históricos hacia Upstash Redis
 * respetando el esquema oficial de `lib/leads-state.js` y la segmentación `Spec 038`.
 *
 * Modos:
 *   --dry-run   (por defecto) Valida, consulta Upstash en modo estricto solo lectura e imprime tabla.
 *   --execute   Persiste en Upstash Redis los registros elegibles (aborta ante fallos de validación o Redis).
 *   --file      Ruta alternativa al JSON de entrada (default: scripts/historical-leads.json).
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_INPUT_FILE = path.join(__dirname, 'historical-leads.json');
const HOUR_MS = 3600 * 1000;
const DIA3_MANANA_OFFSET_MS = 73 * HOUR_MS;
const DIA5_MANANA_OFFSET_MS = 121 * HOUR_MS;
const MIN_COTIZADO_UF = 15;
const MIN_AREA_M2 = 3;
const MAX_AREA_M2 = 5000;
const MAX_SCAN_ITERATIONS = 1000;
const CRON_DAILY_BATCH_LIMIT = 12;

const leadsState = require('../lib/leads-state');
const quoteModule = require('../api/quote');
const { GUIDE_ALIASES } = require('../api/_leadMagnet');
const {
    consolidateAndClassifyLeads,
    classifyQuotedProfile
} = require('../api/_emailNurturing');

const VALID_PERMISOS_KEYS = ['Idea', 'Planos', 'PermisoAprobado', 'ArquitectoPropio'];
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const UF_FORMATTER = new Intl.NumberFormat('es-CL');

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
    let execute = false;
    let forceDryRun = false;
    let help = false;
    let filePath = DEFAULT_INPUT_FILE;
    let limit = null;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--execute') {
            execute = true;
        } else if (arg === '--dry-run') {
            forceDryRun = true;
        } else if (arg === '--help' || arg === '-h') {
            help = true;
        } else if (arg === '--file') {
            const nextVal = argv[i + 1];
            if (!nextVal || nextVal.startsWith('-')) {
                throw new Error('La opción `--file` requiere una ruta válida a continuación.');
            }
            filePath = path.resolve(process.cwd(), nextVal);
            i += 1;
        } else if (arg.startsWith('--file=')) {
            const val = arg.slice('--file='.length).trim();
            if (!val) {
                throw new Error('La opción `--file=` no puede estar vacía.');
            }
            filePath = path.resolve(process.cwd(), val);
        } else if (arg === '--limit') {
            const nextVal = argv[i + 1];
            if (!nextVal || nextVal.startsWith('-') || !/^\d+$/.test(nextVal) || Number(nextVal) < 1) {
                throw new Error('La opción `--limit` requiere un entero positivo (>= 1).');
            }
            limit = Number(nextVal);
            i += 1;
        } else if (arg.startsWith('--limit=')) {
            const val = arg.slice('--limit='.length).trim();
            if (!val || !/^\d+$/.test(val) || Number(val) < 1) {
                throw new Error('La opción `--limit=` requiere un entero positivo (>= 1).');
            }
            limit = Number(val);
        } else {
            throw new Error(`Argumento CLI desconocido: "${arg}". Usa --help para ver las opciones soportadas.`);
        }
    }

    const dryRun = forceDryRun || !execute;
    return { dryRun, execute: !dryRun && execute, help, filePath, limit };
}

function printHelp() {
    console.log(`
Uso:
  node scripts/import-historical-leads.js [--dry-run] [--execute] [--limit N] [--file ruta.json]

Opciones:
  --dry-run        Simula validación, deduplicación y clasificación Spec 038 (activo por defecto, solo lectura).
  --execute        Escribe en Upstash Redis los leads válidos no saltados.
  --limit <N>      Limita cuántos leads nuevos importar en esta ola (tras descontar saltos de Redis).
  --file <ruta>    Ruta al JSON de leads (por defecto: scripts/historical-leads.json).
  -h, --help       Muestra esta ayuda.
`.trim());
}

function normalizeAscii(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function sanitizeInlineText(str) {
    return String(str || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function resolveKvCredentialsStrict() {
    const kvUrl = (process.env.KV_REST_API_URL || '').trim();
    const kvTok = (process.env.KV_REST_API_TOKEN || '').trim();
    const upUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
    const upTok = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

    if ((kvUrl && !kvTok) || (!kvUrl && kvTok)) {
        throw new Error('Configuración parcial inválida: KV_REST_API_URL y KV_REST_API_TOKEN deben definirse juntos.');
    }
    if ((upUrl && !upTok) || (!upUrl && upTok)) {
        throw new Error('Configuración parcial inválida: UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN deben definirse juntos.');
    }

    const rawUrl = kvUrl || upUrl;
    const rawToken = kvTok || upTok;
    if (!rawUrl || !rawToken) return null;

    let parsedUrl;
    try {
        parsedUrl = new URL(rawUrl);
    } catch {
        throw new Error('La URL de Upstash/KV no tiene un formato HTTP(S) válido.');
    }

    return {
        kvUrl: rawUrl.replace(/\/+$/, ''),
        kvToken: rawToken,
        host: parsedUrl.host
    };
}

/**
 * Ejecuta comandos Upstash Redis REST en modo estricto (fail-closed).
 */
async function strictKvCommand(creds, args, { retries = 2 } = {}) {
    if (!creds || !creds.kvUrl || !creds.kvToken) {
        throw new Error('Credenciales Upstash no disponibles para comando Redis.');
    }

    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const resp = await fetch(creds.kvUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${creds.kvToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(args)
            });

            if (resp.status === 401 || resp.status === 403) {
                throw new Error(`Upstash rechazó autenticación (HTTP ${resp.status}). Verifica el token REST.`);
            }

            if (!resp.ok) {
                const bodyTxt = await resp.text().catch(() => '');
                const err = new Error(`Upstash HTTP ${resp.status}${bodyTxt ? `: ${bodyTxt.slice(0, 140)}` : ''}`);
                if ((resp.status === 429 || resp.status >= 500) && attempt < retries) {
                    lastErr = err;
                    await new Promise(r => setTimeout(r, 150 * (attempt + 1)));
                    continue;
                }
                throw err;
            }

            const data = await resp.json();
            if (data && data.error) {
                throw new Error(`Error comando Redis (${args[0]}): ${data.error}`);
            }

            return Object.prototype.hasOwnProperty.call(data, 'result') ? data.result : data;
        } catch (err) {
            lastErr = err;
            if (err.message && (err.message.includes('HTTP 401') || err.message.includes('HTTP 403'))) {
                throw err;
            }
            if (attempt >= retries) {
                throw err;
            }
            await new Promise(r => setTimeout(r, 150 * (attempt + 1)));
        }
    }

    throw lastErr || new Error(`Fallo ejecutando comando Redis (${args[0]}).`);
}

function parseKvJsonSafe(raw) {
    if (!raw) return null;
    let val = raw;
    for (let i = 0; i < 2 && typeof val === 'string'; i++) {
        try {
            val = JSON.parse(val);
        } catch {
            return null;
        }
    }
    return (val && typeof val === 'object') ? val : null;
}

function isRecordExpiredAt(rec, nowTs) {
    if (!rec || !rec.updatedAt) return false;
    return (nowTs - Number(rec.updatedAt)) > leadsState.TTL_14_DAYS_MS;
}

/**
 * Normaliza teléfono móvil chileno a E.164 (`+569XXXXXXXX`) y clave KV (`569XXXXXXXX`).
 * Retorna `{ empty: true }` si no fue provisto o `{ error }` si el formato es inválido.
 */
function normalizeChileanMobile(rawPhone) {
    if (rawPhone === undefined || rawPhone === null || String(rawPhone).trim() === '') {
        return { empty: true, digits: '', e164: '' };
    }

    let digits = String(rawPhone).replace(/\D/g, '');
    if (digits.startsWith('0056') && digits.length === 13) {
        digits = digits.slice(2);
    }
    if (digits.startsWith('09') && digits.length === 10) {
        digits = `56${digits.slice(1)}`;
    } else if (digits.startsWith('9') && digits.length === 9) {
        digits = `56${digits}`;
    } else if (digits.startsWith('5609') && digits.length === 12) {
        digits = `56${digits.slice(3)}`;
    }

    if (!/^569\d{8}$/.test(digits)) {
        return { error: `Teléfono móvil chileno inválido ("${rawPhone}"); esperado +569XXXXXXXX.` };
    }

    return {
        empty: false,
        digits,
        e164: `+${digits}`
    };
}

function canonicalizeTipo(rawTipo) {
    const norm = normalizeAscii(rawTipo);
    if (!norm) return null;
    if (norm.includes('quincho')) return 'Quincho';
    if (norm.includes('remodela')) return 'Remodelación';
    if (norm.includes('segundo') || norm.includes('amplia')) return 'Segundo Piso / Ampliación';
    if (norm.includes('casa')) return 'Casa Nueva';
    return null;
}

function canonicalizePermisosKey(rawKey) {
    if (!rawKey) return null;
    const rawTrim = sanitizeInlineText(rawKey);
    const direct = VALID_PERMISOS_KEYS.find(k => k.toLowerCase() === rawTrim.toLowerCase());
    if (direct) return direct;

    const norm = normalizeAscii(rawTrim);
    // Bloquear frases negativas ("Sin planos", "No tengo permiso", "Falta arquitecto") para no enrutar mal
    if (/\b(sin|no|falta|ningun[oa]?)\b/.test(norm)) {
        return null;
    }

    if (norm.includes('permiso') && norm.includes('aprobado')) return 'PermisoAprobado';
    if (norm.includes('arquitecto') && norm.includes('propio')) return 'ArquitectoPropio';
    if (norm === 'arquitecto' || norm.includes('con arquitecto')) return 'ArquitectoPropio';
    if (norm.includes('plano')) return 'Planos';
    if (norm.includes('idea') || norm.includes('desde cero') || norm.includes('proyecto completo')) return 'Idea';
    return null;
}

function canonicalizeSistema(rawSistema) {
    const clean = sanitizeInlineText(rawSistema);
    if (!clean) return '';
    const norm = normalizeAscii(clean);
    if (norm.includes('acero') || norm.includes('galvanizado') || norm.includes('metalcon') || norm.includes('metalcom')) return 'AceroGalvanizado';
    if (norm.includes('covintec')) return 'SIP';
    if (norm.includes('sip')) return 'SIP';
    if (norm.includes('albanileria') || norm.includes('hormigon') || norm.includes('solida')) return 'Albanileria';
    if (norm.includes('mixto')) return 'Mixto';
    return clean;
}

function canonicalizeComunaInput(rawComuna) {
    const clean = sanitizeInlineText(rawComuna);
    if (!clean) return '';
    const norm = normalizeAscii(clean);
    if (/^tier\s*1$/.test(norm)) return 'Tier1';
    if (/^tier\s*\d+$/.test(norm)) return 'Región Metropolitana';
    if (norm === 'rm' || norm === 'region metropolitana' || norm === 'santiago rm') {
        return 'Región Metropolitana';
    }
    return clean;
}

function parseUfValue(rawVal) {
    if (typeof rawVal === 'number') {
        return Number.isFinite(rawVal) && rawVal > 0 ? Math.round(rawVal) : NaN;
    }
    if (typeof rawVal === 'string') {
        let trimmed = rawVal.trim().replace(/^UF\s*/i, '').replace(/\s*UF$/i, '').replace(/\s+/g, '');
        if (!trimmed) return NaN;

        let normalized = trimmed;
        if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)) {
            // Formato chileno con separador de miles (ej. "2.380" o "2.380,50")
            normalized = trimmed.replace(/\./g, '').replace(',', '.');
        } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) {
            // Formato US/CSV con comas de miles (ej. "2,380" o "2,380.50")
            normalized = trimmed.replace(/,/g, '');
        } else if (/^\d+,\d+$/.test(trimmed)) {
            // Decimal con coma simple (ej. "450,5")
            normalized = trimmed.replace(',', '.');
        }

        if (!/^\d+(\.\d+)?$/.test(normalized)) {
            return NaN;
        }
        const num = Number(normalized);
        return Number.isFinite(num) && num > 0 ? Math.round(num) : NaN;
    }
    return NaN;
}

function parseAreaValue(rawVal) {
    if (typeof rawVal === 'number') {
        return Number.isFinite(rawVal) ? rawVal : NaN;
    }
    if (typeof rawVal === 'string') {
        const cleaned = rawVal.trim().replace(/\s*m[²2]?$/i, '').replace(',', '.');
        if (!/^\d+(\.\d+)?$/.test(cleaned)) return NaN;
        return Number(cleaned);
    }
    return NaN;
}

function computeOriginTimestamp(modoInicio, nowTs = Date.now(), isExploratory = true) {
    const mode = String(modoInicio || '').trim().toLowerCase();
    if (mode === 'hoy') {
        return { mode: 'hoy', originTs: nowTs };
    }
    if (mode === 'dia5_manana') {
        return { mode: 'dia5_manana', originTs: nowTs - DIA5_MANANA_OFFSET_MS };
    }
    if (mode === 'dia3_manana') {
        return { mode: 'dia3_manana', originTs: nowTs - (isExploratory ? DIA5_MANANA_OFFSET_MS : DIA3_MANANA_OFFSET_MS) };
    }
    return { error: `modoInicio inválido ("${modoInicio}"); usar 'hoy', 'dia3_manana' o 'dia5_manana'.` };
}

/**
 * Valida y transforma un registro crudo del JSON al esquema exacto de `lib/leads-state.js` y Spec 038.
 */
function normalizeAndBuildLead(rawRecord, index, nowTs = Date.now()) {
    if (!rawRecord || typeof rawRecord !== 'object' || Array.isArray(rawRecord)) {
        return { error: `Fila ${index + 1}: el registro debe ser un objeto JSON.` };
    }

    const email = leadsState.normalizeEmail(rawRecord.email);
    if (!email || !EMAIL_REGEX.test(email)) {
        return { error: `Fila ${index + 1}: email obligatorio inválido ("${rawRecord.email || ''}").` };
    }

    const rawName = sanitizeInlineText(rawRecord.nombre || rawRecord.name || '');
    const hasExplicitName = Boolean(rawName && rawName !== 'Estimado(a)');
    const nombre = rawName || 'Estimado(a)';

    const phoneRes = normalizeChileanMobile(rawRecord.telefono || rawRecord.phone);
    if (phoneRes.error) {
        return { error: `Fila ${index + 1} (${email}): ${phoneRes.error}` };
    }

    const origen = sanitizeInlineText(rawRecord.origen || '').toUpperCase();
    if (origen !== 'COTIZADO' && origen !== 'LEAD_GUIA_DOM') {
        return { error: `Fila ${index + 1} (${email}): origen inválido ("${rawRecord.origen || ''}"); usar 'COTIZADO' o 'LEAD_GUIA_DOM'.` };
    }

    const isExploratory = origen === 'LEAD_GUIA_DOM' || !(rawRecord.solicitaVisita === true || rawRecord.solicitaVisita === 'true');
    const timing = computeOriginTimestamp(rawRecord.modoInicio, nowTs, isExploratory);
    if (timing.error) {
        return { error: `Fila ${index + 1} (${email}): ${timing.error}` };
    }

    const { originTs, mode } = timing;
    const isoOrigin = new Date(originTs).toISOString();

    if (origen === 'LEAD_GUIA_DOM') {
        const rawGuia = sanitizeInlineText(rawRecord.guia || '').toLowerCase();
        const canonicalGuia = GUIDE_ALIASES[rawGuia];
        if (!canonicalGuia) {
            return {
                error: `Fila ${index + 1} (${email}): guia inválida ("${rawRecord.guia || ''}"); usar 'permiso-edificacion' o 'recepcion-final'.`
            };
        }

        const storageKey = `email:${email}`;
        const payload = {
            email,
            name: nombre,
            nombre,
            ...(phoneRes.empty ? {} : { phone: phoneRes.digits, telefono: phoneRes.e164 }),
            estado: 'LEAD_GUIA_DOM',
            segmento: 'EMAIL_MARKETING_DOM',
            guia: canonicalGuia,
            guiasDescargadas: [canonicalGuia],
            hasQuoted: false,
            sourcePage: sanitizeInlineText(rawRecord.sourcePage || '/#guias-dom') || '/#guias-dom',
            timestamp: isoOrigin,
            createdAt: originTs,
            updatedAt: nowTs,
            importedFrom: 'historical-cli'
        };

        return {
            index,
            email,
            nombre,
            hasExplicitName,
            phoneDigits: phoneRes.digits,
            telefonoE164: phoneRes.e164,
            origen,
            modoInicio: mode,
            originTs,
            storageKey,
            redisKey: `lead:${storageKey}`,
            payload
        };
    }

    // Origen: COTIZADO
    const rawComuna = canonicalizeComunaInput(rawRecord.comuna || rawRecord.comunaHuman || '');
    if (!rawComuna) {
        return { error: `Fila ${index + 1} (${email}): comuna es obligatoria para origen COTIZADO.` };
    }
    const comunaHuman = quoteModule.getComunaLabel(rawComuna);

    const canonicalTipo = canonicalizeTipo(rawRecord.tipo);
    if (!canonicalTipo) {
        return {
            error: `Fila ${index + 1} (${email}): tipo inválido ("${rawRecord.tipo || ''}"); usar 'Casa Nueva', 'Segundo Piso / Ampliación', 'Quincho' o 'Remodelación'.`
        };
    }

    const areaNum = parseAreaValue(rawRecord.areaNum !== undefined ? rawRecord.areaNum : rawRecord.area);
    if (!Number.isFinite(areaNum) || areaNum < MIN_AREA_M2 || areaNum > MAX_AREA_M2) {
        return { error: `Fila ${index + 1} (${email}): areaNum inválido ("${rawRecord.areaNum ?? rawRecord.area}"); debe estar entre ${MIN_AREA_M2} y ${MAX_AREA_M2} m².` };
    }

    const minNum = parseUfValue(rawRecord.minUF);
    const maxNum = parseUfValue(rawRecord.maxUF);
    if (!Number.isFinite(minNum) || !Number.isFinite(maxNum) || minNum < MIN_COTIZADO_UF || maxNum < minNum) {
        return {
            error: `Fila ${index + 1} (${email}): rango minUF/maxUF inválido (${rawRecord.minUF} - ${rawRecord.maxUF}; mínimo ${MIN_COTIZADO_UF} UF y maxUF >= minUF).`
        };
    }

    const permisosKey = canonicalizePermisosKey(rawRecord.permisosKey || rawRecord.permisos);
    if (!permisosKey) {
        return {
            error: `Fila ${index + 1} (${email}): permisosKey inválido ("${rawRecord.permisosKey || ''}"); usar ${VALID_PERMISOS_KEYS.join(', ')}.`
        };
    }

    const permisosData = quoteModule.getPermisosData(permisosKey, canonicalTipo);
    const adminBadge = sanitizeInlineText(rawRecord.adminBadge || '') || permisosData.adminBadge;

    let sistemaComercial = '';
    let proyectoResumen = `${canonicalTipo} (${areaNum} m²)`;
    const canonicalSistema = canonicalizeSistema(rawRecord.sistema || '');
    if (canonicalSistema) {
        const defaultPisos = (canonicalTipo === 'Segundo Piso / Ampliación' && normalizeAscii(rawRecord.tipo).includes('segundo'))
            ? 2
            : 1;
        const commercial = quoteModule.resolveCommercialLabels({
            tipo: canonicalTipo,
            sistema: canonicalSistema,
            area: areaNum,
            pisos: rawRecord.pisos || defaultPisos,
            permisos: permisosKey
        });
        sistemaComercial = commercial.sistemaComercial;
        proyectoResumen = commercial.proyectoResumen;
    }

    const storageKey = phoneRes.empty ? `email:${email}` : phoneRes.digits;
    const payload = {
        ...(phoneRes.empty ? {} : { phone: phoneRes.digits, telefono: phoneRes.e164 }),
        name: nombre,
        email,
        estado: 'COTIZADO',
        hasQuoted: true,
        quotedAt: originTs,
        initialEmailSent: true,
        tipo: canonicalTipo,
        areaNum,
        comunaHuman,
        sistema: canonicalSistema,
        sistemaComercial,
        proyectoResumen,
        minUF: UF_FORMATTER.format(minNum),
        maxUF: UF_FORMATTER.format(maxNum),
        permisos: adminBadge,
        permisosKey,
        timestamp: isoOrigin,
        createdAt: originTs,
        updatedAt: nowTs,
        conversationHistory: [],
        importedFrom: 'historical-cli'
    };

    if (!classifyQuotedProfile(payload)) {
        return { error: `Fila ${index + 1} (${email}): la combinación tipo/permisos no clasifica en Spec 038.` };
    }

    return {
        index,
        email,
        nombre,
        hasExplicitName,
        phoneDigits: phoneRes.digits,
        telefonoE164: phoneRes.e164,
        origen,
        modoInicio: mode,
        originTs,
        storageKey,
        redisKey: `lead:${storageKey}`,
        payload
    };
}

/**
 * Deduplica registros dentro del mismo JSON (prioriza COTIZADO sobre LEAD_GUIA_DOM y último registro).
 */
function deduplicateBatch(validLeads = []) {
    const byEmail = new Map();
    const batchDuplicates = [];

    for (const item of validLeads) {
        const prev = byEmail.get(item.email);
        if (!prev) {
            byEmail.set(item.email, item);
            continue;
        }

        const prevIsQuote = prev.origen === 'COTIZADO';
        const curIsQuote = item.origen === 'COTIZADO';
        if (prevIsQuote && !curIsQuote) {
            batchDuplicates.push({ email: item.email, reason: 'DUPLICATE_IN_FILE_LOWER_PRIORITY' });
            continue;
        }

        batchDuplicates.push({ email: prev.email, reason: 'DUPLICATE_IN_FILE_REPLACED' });
        byEmail.set(item.email, item);
    }

    // Evita colisión de clave `lead:<phone>` si dos emails distintos comparten teléfono en el JSON
    const seenPhoneKeys = new Set();
    const deduped = [];
    for (const item of byEmail.values()) {
        if (item.origen === 'COTIZADO' && item.phoneDigits) {
            if (seenPhoneKeys.has(item.phoneDigits)) {
                item.storageKey = `email:${item.email}`;
                item.redisKey = `lead:${item.storageKey}`;
            } else {
                seenPhoneKeys.add(item.phoneDigits);
            }
        }
        deduped.push(item);
    }

    return { deduped, batchDuplicates };
}

/**
 * Determina el perfil exacto Spec 038 usando el motor oficial `consolidateAndClassifyLeads`.
 */
function previewSpec038Classification(item) {
    const simulatedNow = item.originTs + DIA5_MANANA_OFFSET_MS;
    const { candidates } = consolidateAndClassifyLeads(
        [{ key: item.redisKey, data: item.payload }],
        new Map(),
        new Map(),
        simulatedNow
    );
    if (candidates.length > 0) {
        return {
            profile: candidates[0].profile,
            variant: candidates[0].variant
        };
    }
    return { profile: 'SIN_PERFIL', variant: '-' };
}

function isQuoteRecordStrict(rec) {
    if (!rec || typeof rec !== 'object') return false;
    if (rec.hasQuoted === true) return true;
    if (rec.estado === 'COTIZADO') return true;
    if (Number(rec.areaNum) > 0) return true;
    if (Boolean(rec.minUF) && rec.minUF !== 0 && rec.minUF !== '0') return true;
    return false;
}

function isRecentQuotedRecord(rec, nowTs) {
    if (!isQuoteRecordStrict(rec)) return false;
    const refTs = Math.max(
        Number(rec.quotedAt || 0),
        Number(rec.updatedAt || 0),
        Number(rec.createdAt || 0)
    );
    if (!refTs) return true;
    return (nowTs - refTs) <= leadsState.TTL_14_DAYS_MS;
}

/**
 * Escaneo completo estrictamente solo lectura de `lead:*` + `unsub:*` + `nurturing:*`.
 * Nunca usa `fetchRemoteKv` para evitar disparos `DEL` en modo `--dry-run`.
 */
async function readRemoteStateReadOnly(candidates = [], creds, kvExecutor, nowTs) {
    const runKv = (args) => kvExecutor
        ? kvExecutor(args)
        : strictKvCommand(creds, args);

    // 1. Handshake PING obligatorio (fail-closed)
    const pingRes = await runKv(['PING']);
    if (pingRes !== 'PONG' && pingRes !== true) {
        throw new Error(`Respuesta inesperada a Redis PING: ${JSON.stringify(pingRes)}`);
    }

    // 2. SCAN completo sin truncación silenciosa
    const scannedKeys = [];
    const seenKeys = new Set();
    let cursor = '0';
    let iterations = 0;

    do {
        const scanRes = await runKv(['SCAN', cursor, 'MATCH', 'lead:*', 'COUNT', '100']);
        if (!Array.isArray(scanRes)) {
            throw new Error('Respuesta inválida en Redis SCAN.');
        }
        cursor = String(scanRes[0] || '0');
        const batchKeys = Array.isArray(scanRes[1]) ? scanRes[1] : [];
        for (const k of batchKeys) {
            if (typeof k === 'string' && !k.startsWith('lead:unsub:') && !seenKeys.has(k)) {
                seenKeys.add(k);
                scannedKeys.push(k);
            }
        }
        iterations += 1;
    } while (cursor !== '0' && iterations < MAX_SCAN_ITERATIONS);

    if (cursor !== '0') {
        throw new Error(`SCAN de lead:* superó ${MAX_SCAN_ITERATIONS} iteraciones; abortado por seguridad para evitar lectura incompleta.`);
    }

    // Asegurar claves directas candidatas por si hubiera un edge case en mock/race
    for (const c of candidates) {
        for (const directKey of [c.redisKey, `lead:email:${c.email}`, ...(c.phoneDigits ? [`lead:${c.phoneDigits}`] : [])]) {
            if (!seenKeys.has(directKey)) {
                seenKeys.add(directKey);
                scannedKeys.push(directKey);
            }
        }
    }

    const activeEntries = [];
    for (let i = 0; i < scannedKeys.length; i += 100) {
        const chunk = scannedKeys.slice(i, i + 100);
        const values = await runKv(['MGET', ...chunk]);
        if (!Array.isArray(values)) {
            throw new Error('Respuesta inválida en Redis MGET de leads.');
        }
        for (let idx = 0; idx < chunk.length; idx++) {
            const parsed = parseKvJsonSafe(values[idx]);
            if (!parsed || isRecordExpiredAt(parsed, nowTs)) continue;
            activeEntries.push({ key: chunk[idx], data: parsed });
        }
    }

    const emails = [...new Set(candidates.map(c => c.email).filter(Boolean))];
    const unsubMap = new Map();
    const nurturingMap = new Map();

    for (let i = 0; i < emails.length; i += 100) {
        const chunk = emails.slice(i, i + 100);
        const [unsubVals, nurtVals] = await Promise.all([
            runKv(['MGET', ...chunk.map(e => `unsub:${e}`)]),
            runKv(['MGET', ...chunk.map(e => `nurturing:${e}`)])
        ]);
        if (!Array.isArray(unsubVals) || !Array.isArray(nurtVals)) {
            throw new Error('Respuesta inválida en Redis MGET de unsub/nurturing.');
        }

        for (let idx = 0; idx < chunk.length; idx++) {
            const em = chunk[idx];
            const parsedUnsub = parseKvJsonSafe(unsubVals[idx]);
            unsubMap.set(em, Boolean(parsedUnsub && parsedUnsub.unsubscribed));

            const parsedNurt = parseKvJsonSafe(nurtVals[idx]);
            if (parsedNurt) {
                nurturingMap.set(em, parsedNurt);
            }
        }
    }

    return { activeEntries, unsubMap, nurturingMap };
}

/**
 * Consulta Upstash (o memoria en pruebas) en modo solo lectura y aplica deduplicación y merge seguros.
 */
async function inspectAndFilterAgainstRedis(candidates = [], options = {}) {
    const nowTs = options.nowTs || Date.now();
    const isDryRun = options.isDryRun !== undefined ? Boolean(options.isDryRun) : true;
    const kvExecutor = typeof options.kvExecutor === 'function' ? options.kvExecutor : null;
    const creds = options.creds !== undefined ? options.creds : (kvExecutor ? { kvUrl: 'mock://kv', kvToken: 'mock', host: 'mock-kv' } : resolveKvCredentialsStrict());

    let remoteChecked = false;
    let remoteError = null;
    let unsubMap = new Map();
    let nurturingMap = new Map();
    const byKeyRecords = new Map();
    const byEmailRecords = new Map();
    const byPhoneRecords = new Map();

    const indexRecord = (key, data) => {
        if (!data || typeof data !== 'object') return;
        byKeyRecords.set(key, { key, data });
        const em = leadsState.normalizeEmail(data.email);
        if (em) {
            if (!byEmailRecords.has(em)) byEmailRecords.set(em, []);
            byEmailRecords.get(em).push({ key, data });
        }
        const rawPhone = data.phone || data.telefono || (String(key).startsWith('lead:') && !String(key).startsWith('lead:email:') ? String(key).slice(5) : '');
        const ph = leadsState.normalizePhone(rawPhone);
        if (ph && /^569\d{8}$/.test(ph)) {
            if (!byPhoneRecords.has(ph)) byPhoneRecords.set(ph, []);
            byPhoneRecords.get(ph).push({ key, data });
        }
    };

    if (creds || kvExecutor) {
        try {
            const remote = await readRemoteStateReadOnly(candidates, creds, kvExecutor, nowTs);
            unsubMap = remote.unsubMap;
            nurturingMap = remote.nurturingMap;
            for (const entry of remote.activeEntries) {
                indexRecord(entry.key, entry.data);
            }
            remoteChecked = true;
        } catch (err) {
            if (!isDryRun) {
                throw new Error(`Fallo en pre-chequeo obligatorio de Upstash (abortado --execute): ${err.message}`);
            }
            remoteError = err.message;
        }
    } else if (options.forceMemoryInspection) {
        const emails = candidates.map(c => c.email);
        const [scanned, unsubs, nurtStates] = await Promise.all([
            leadsState.scanAllLeadRecords(),
            leadsState.getUnsubMap(emails),
            leadsState.getNurturingStatesMap(emails)
        ]);
        unsubMap = unsubs;
        nurturingMap = nurtStates;
        for (const entry of scanned) {
            indexRecord(entry.key, entry.data);
        }
    }

    const planRows = [];
    for (const item of candidates) {
        const spec038 = previewSpec038Classification(item);
        const matchingEntries = [
            ...(byEmailRecords.get(item.email) || []),
            ...(item.phoneDigits ? (byPhoneRecords.get(item.phoneDigits) || []) : [])
        ];

        let action = 'IMPORTAR';
        let skipReason = '';
        let note = '';

        // 1. Verificar reglas de salto por seguridad
        if (unsubMap.get(item.email)) {
            action = 'SALTAR';
            skipReason = 'UNSUBSCRIBED (unsub:<email>)';
        } else if (matchingEntries.some(e => leadsState.hasActiveVisitRecord(e.data))) {
            action = 'SALTAR';
            skipReason = matchingEntries.some(e => e.data.estado === leadsState.VISIT_STATES.CONFIRMADA || Boolean(e.data.visitConfirmedAt))
                ? 'VISITA_CONFIRMADA en Redis'
                : 'VISITA_AGENDADA en Redis';
        } else if (matchingEntries.some(e => isRecentQuotedRecord(e.data, nowTs))) {
            action = 'SALTAR';
            skipReason = 'hasQuoted=true reciente en Redis';
        } else {
            const nurt = nurturingMap.get(item.email);
            const hasExistingSameGuide = item.origen === 'LEAD_GUIA_DOM' && matchingEntries.some((e) => {
                if (isQuoteRecordStrict(e.data) || e.data.estado !== 'LEAD_GUIA_DOM') return false;
                const prevGuides = Array.isArray(e.data.guiasDescargadas)
                    ? e.data.guiasDescargadas
                    : (e.data.guia ? [e.data.guia] : []);
                return prevGuides.includes(item.payload.guia);
            });

            if (nurt && Number(nurt.failures || 0) > 0) {
                action = 'SALTAR';
                skipReason = 'Bounce previo en cuarentena (failures > 0)';
            } else if (nurt && nurt.profile === spec038.profile && Number(nurt.lastSentDay || 0) > 0) {
                action = 'SALTAR';
                skipReason = 'Nurturing ya iniciado para este perfil';
            } else if (hasExistingSameGuide) {
                action = 'SALTAR';
                skipReason = 'LEAD_GUIA_DOM ya activo en Redis';
            }
        }

        // 2. Proteger colisión de teléfono cross-email y preservar datos existentes en merge seguro
        if (action === 'IMPORTAR') {
            if (item.phoneDigits && item.redisKey === `lead:${item.phoneDigits}`) {
                const existingAtPhone = byKeyRecords.get(item.redisKey);
                const existingEmailAtPhone = existingAtPhone ? leadsState.normalizeEmail(existingAtPhone.data.email) : '';
                if (existingAtPhone && existingEmailAtPhone && existingEmailAtPhone !== item.email) {
                    // Verificar además si el dueño actual del teléfono está unsubscribed
                    item.storageKey = `email:${item.email}`;
                    item.redisKey = `lead:${item.storageKey}`;
                    note = `Aislado en lead:email:${item.email} (teléfono asignado a otro email en Redis)`;
                }
            }

            const existingSameTarget = byKeyRecords.get(item.redisKey);
            const existingEmailEntry = byKeyRecords.get(`lead:email:${item.email}`);
            const mergeSource = existingSameTarget || existingEmailEntry || null;

            if (mergeSource && mergeSource.data) {
                const ex = mergeSource.data;

                // Preservar nombre real previo si el JSON no trajo nombre
                if (!item.hasExplicitName && ex.name && ex.name !== 'Estimado(a)') {
                    item.payload.name = ex.name;
                    if (item.origen === 'LEAD_GUIA_DOM') item.payload.nombre = ex.name;
                }

                // Preservar historial WhatsApp si coincide el registro en lead:<phone>
                if (
                    existingSameTarget &&
                    Array.isArray(existingSameTarget.data.conversationHistory) &&
                    existingSameTarget.data.conversationHistory.length > 0
                ) {
                    item.payload.conversationHistory = existingSameTarget.data.conversationHistory
                        .slice(-leadsState.MAX_CONVERSATION_TURNS);
                }

                // Preservar trazabilidad de guías si se actualiza o promociona sobre `lead:email:<email>`
                const prevGuides = Array.isArray(ex.guiasDescargadas) ? ex.guiasDescargadas : (ex.guia ? [ex.guia] : []);
                if (item.origen === 'LEAD_GUIA_DOM') {
                    item.payload.guiasDescargadas = [...new Set([...prevGuides, item.payload.guia])];
                    if (ex.sourcePage && item.payload.sourcePage === '/#guias-dom') {
                        item.payload.sourcePage = ex.sourcePage;
                    }
                    if (item.modoInicio === 'hoy' && Number(ex.createdAt) > 0) {
                        item.payload.createdAt = ex.createdAt;
                        item.payload.timestamp = ex.timestamp || new Date(ex.createdAt).toISOString();
                    }
                } else if (item.redisKey === `lead:email:${item.email}` && prevGuides.length > 0) {
                    item.payload.guiasDescargadas = prevGuides;
                    if (ex.guia) item.payload.guia = ex.guia;
                    if (ex.segmento) item.payload.segmento = ex.segmento;
                    if (ex.sourcePage) item.payload.sourcePage = ex.sourcePage;
                }
            }
        }

        planRows.push({
            ...item,
            profile: spec038.profile,
            variant: spec038.variant,
            action,
            skipReason,
            note
        });
    }

    return {
        remoteChecked,
        remoteError,
        host: creds ? creds.host : null,
        planRows
    };
}

function renderPlanTable(rows = []) {
    if (!Array.isArray(rows) || rows.length === 0) {
        return '(Sin registros para mostrar)';
    }

    const headers = ['#', 'Email', 'Origen', 'Perfil Spec 038', 'Inicio', 'Clave KV', 'Acción'];
    const matrix = rows.map((r, i) => [
        String(i + 1),
        String(r.email ?? ''),
        String(r.origen ?? ''),
        `${String(r.profile ?? '')} (${String(r.variant ?? '-')})`,
        r.modoInicio === 'dia3_manana' ? 'dia3_manana (-73h)' : 'hoy (Día 0)',
        String(r.redisKey ?? ''),
        r.action === 'SALTAR'
            ? `SALTAR: ${String(r.skipReason ?? '')}`
            : (r.note ? `IMPORTAR (${String(r.note)})` : 'IMPORTAR')
    ]);

    const widths = headers.map((h, col) =>
        Math.max(h.length, ...matrix.map(row => row[col].length))
    );

    const fmtRow = (cols) => cols.map((c, idx) => String(c).padEnd(widths[idx])).join(' | ');
    const sep = widths.map(w => '-'.repeat(w)).join('-+-');

    return [fmtRow(headers), sep, ...matrix.map(fmtRow)].join('\n');
}

async function runImportPipeline({
    filePath = DEFAULT_INPUT_FILE,
    dryRun,
    execute = false,
    limit = null,
    nowTs = Date.now(),
    forceMemoryInspection = false,
    kvExecutor = null
} = {}) {
    if (limit !== null && limit !== undefined) {
        if (!Number.isInteger(limit) || limit < 1) {
            throw new Error(`El parámetro limit debe ser un entero positivo (>= 1); recibido: ${limit}`);
        }
    }

    if (!fs.existsSync(filePath)) {
        throw new Error(`Archivo no encontrado: ${filePath}. Copia scripts/historical-leads.example.json a scripts/historical-leads.json.`);
    }

    // Quitar UTF-8 BOM frecuente en archivos generados en Windows
    const rawText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsedJson = JSON.parse(rawText);
    const rawList = Array.isArray(parsedJson)
        ? parsedJson
        : (parsedJson && Array.isArray(parsedJson.leads) ? parsedJson.leads : null);

    if (!rawList) {
        throw new Error('El JSON de entrada debe ser un arreglo [] o un objeto { "leads": [] }.');
    }

    const validLeads = [];
    const validationErrors = [];

    for (let i = 0; i < rawList.length; i++) {
        const res = normalizeAndBuildLead(rawList[i], i, nowTs);
        if (res.error) {
            validationErrors.push(res.error);
        } else {
            validLeads.push(res);
        }
    }

    const { deduped, batchDuplicates } = deduplicateBatch(validLeads);
    const isDryRun = dryRun === true || !execute;

    const creds = kvExecutor
        ? { kvUrl: 'mock://kv', kvToken: 'mock', host: 'mock-kv' }
        : resolveKvCredentialsStrict();

    if (!isDryRun && !creds) {
        throw new Error('Faltan credenciales Upstash (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN o KV_REST_API_*) para ejecutar --execute.');
    }

    if (!isDryRun && validationErrors.length > 0) {
        throw new Error(`Se abortó --execute por ${validationErrors.length} error(es) de validación:\n- ${validationErrors.join('\n- ')}`);
    }

    const { remoteChecked, remoteError, host, planRows } = await inspectAndFilterAgainstRedis(deduped, {
        nowTs,
        isDryRun,
        creds,
        kvExecutor,
        forceMemoryInspection
    });

    // Aplicar límite de ola (--limit N) DESPUÉS de descontar existentes / bajas / agendados
    let deferredCount = 0;
    if (limit !== null && limit !== undefined) {
        let kept = 0;
        for (const row of planRows) {
            if (row.action === 'IMPORTAR') {
                if (kept < limit) {
                    kept += 1;
                } else {
                    row.action = 'SALTAR';
                    row.skipReason = `Diferido por límite de ola (--limit ${limit})`;
                    deferredCount += 1;
                }
            }
        }
    }

    const toImport = planRows.filter(r => r.action === 'IMPORTAR');
    const skipped = planRows.filter(r => r.action === 'SALTAR');
    const dia3MananaCount = toImport.filter(r => r.modoInicio === 'dia3_manana').length;

    let written = 0;
    const writeErrors = [];
    const failedItems = [];

    if (!isDryRun) {
        const runWrite = (args) => kvExecutor
            ? kvExecutor(args)
            : strictKvCommand(creds, args, { retries: 2 });

        for (const item of toImport) {
            try {
                await runWrite([
                    'SET',
                    item.redisKey,
                    JSON.stringify(item.payload),
                    'EX',
                    leadsState.TTL_14_DAYS_SEC
                ]);
                written += 1;
            } catch (err) {
                writeErrors.push(`${item.redisKey} (${item.email}): ${err.message}`);
                failedItems.push(item.payload);
                if (err.message && (err.message.includes('HTTP 401') || err.message.includes('HTTP 403'))) {
                    break;
                }
            }
        }
    }

    return {
        dryRun: isDryRun,
        remoteChecked,
        remoteError,
        host,
        limit: limit ?? null,
        totalInput: rawList.length,
        validationErrors,
        batchDuplicates,
        planRows,
        toImportCount: toImport.length,
        skippedCount: skipped.length,
        deferredCount,
        dia3MananaCount,
        cronBatchWarning: dia3MananaCount > CRON_DAILY_BATCH_LIMIT,
        waveLimitWarning: toImport.length > 80,
        written,
        writeErrors,
        failedItems
    };
}

async function main() {
    loadLocalEnvFiles();
    const args = parseCliArgs(process.argv.slice(2));

    if (args.help) {
        printHelp();
        return;
    }

    console.log('=== IMPORTADOR DE LEADS HISTÓRICOS -> UPSTASH REDIS (SPEC 038) ===');
    console.log(`Archivo entrada : ${args.filePath}`);
    console.log(`Modo            : ${args.dryRun ? 'DRY-RUN (solo lectura, sin escrituras)' : 'EXECUTE (escritura real en Upstash)'}`);
    if (args.limit !== null) {
        console.log(`Límite de ola   : máx. ${args.limit} leads nuevos (--limit)`);
    }
    console.log('');

    const result = await runImportPipeline({
        filePath: args.filePath,
        dryRun: args.dryRun,
        execute: args.execute,
        limit: args.limit
    });

    if (result.host) {
        console.log(`Destino Upstash : ${result.host}`);
    }
    if (result.remoteChecked) {
        console.log('🔎 Consulta previa a Upstash completada (PING + SCAN lead:* + unsub + nurturing).\n');
    } else if (result.remoteError) {
        console.log(`⚠️  [AVISO] Falló consulta a Upstash (${result.remoteError}). Se muestra simulación local sin dedup remota.\n`);
    } else {
        console.log('⚠️  [AVISO] No se detectaron credenciales Upstash/KV locales; no se pudo consultar estado remoto (unsub/VISITA_AGENDADA/hasQuoted).\n');
    }

    if (result.validationErrors.length > 0) {
        console.log(`❌ Errores de validación (${result.validationErrors.length}):`);
        for (const err of result.validationErrors) {
            console.log(`   - ${err}`);
        }
        console.log('');
    }

    if (result.batchDuplicates.length > 0) {
        console.log(`♻️  Duplicados consolidados dentro del archivo (${result.batchDuplicates.length}):`);
        for (const dup of result.batchDuplicates) {
            console.log(`   - ${dup.email}: ${dup.reason}`);
        }
        console.log('');
    }

    console.log(renderPlanTable(result.planRows));

    if (result.cronBatchWarning) {
        console.log(`\n⚠️  [AVISO OPERATIVO] Hay ${result.dia3MananaCount} leads con 'dia3_manana', pero el cron diario procesa máx. ${CRON_DAILY_BATCH_LIMIT} correos/día (DEFAULT_MAX_BATCH=${CRON_DAILY_BATCH_LIMIT}). Si superas ~36–48 leads simultáneos, los restantes podrían pasar directo a Día 7.`);
    }
    if (result.waveLimitWarning) {
        console.log(`\n⚠️  [AVISO DE OLA] Vas a cargar ${result.toImportCount} leads en una sola corrida (>80). Para respetar la ventana de 14 días con MAX_BATCH=${CRON_DAILY_BATCH_LIMIT}, considera usar \`--limit 70\` por semana.`);
    }

    console.log('\nResumen:');
    console.log(`- Filas leídas       : ${result.totalInput}`);
    console.log(`- Listos a importar  : ${result.toImportCount}`);
    console.log(`- Saltados (total)   : ${result.skippedCount}${result.deferredCount > 0 ? ` (incluye ${result.deferredCount} diferidos por --limit ${result.limit})` : ''}`);

    if (result.dryRun) {
        console.log('- Escritos en Redis  : 0 (modo --dry-run activo)');
        console.log('\nPara ejecutar la carga real, agrega `--execute` (con UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN cargados).');
    } else {
        console.log(`- Escritos en Redis  : ${result.written}`);
        if (result.writeErrors.length > 0) {
            console.error(`❌ Errores de escritura (${result.writeErrors.length}):\n- ${result.writeErrors.join('\n- ')}`);
            process.exitCode = 1;
        }
    }

    if (result.validationErrors.length > 0 && result.dryRun) {
        process.exitCode = 1;
    }
}

if (require.main === module) {
    main().catch((err) => {
        console.error('❌ Error fatal en import-historical-leads:', err.message);
        process.exit(1);
    });
}

module.exports = {
    parseCliArgs,
    sanitizeInlineText,
    resolveKvCredentialsStrict,
    normalizeChileanMobile,
    canonicalizeTipo,
    canonicalizePermisosKey,
    canonicalizeSistema,
    canonicalizeComunaInput,
    parseUfValue,
    parseAreaValue,
    computeOriginTimestamp,
    normalizeAndBuildLead,
    deduplicateBatch,
    previewSpec038Classification,
    isRecentQuotedRecord,
    inspectAndFilterAgainstRedis,
    renderPlanTable,
    runImportPipeline
};

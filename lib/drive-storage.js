/**
 * lib/drive-storage.js
 *
 * Spec 039 (v2): Almacenamiento en Google Drive vía REST API v3 directa con OAuth 2.0
 * Refresh Token (scope drive.file) y Resumable Upload Session URIs para el navegador.
 * Conserva fallback legacy a Google Apps Script (timeout 15 s, sin reintento ciego tras
 * AbortError) mientras no estén configuradas las credenciales OAuth 2.0 en producción.
 */

const crypto = require('crypto');

const DEFAULT_PARENT_FOLDER_ID = '1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn';
const DEFAULT_ALLOWED_ORIGIN = 'https://www.cuatropuntas.com';
const MAX_ATTACHMENT_COUNT = 10;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TOTAL_BATCH_BYTES = 50 * 1024 * 1024; // 50 MB
const DRIVE_TIMEOUT_MS = 15000;
const DRIVE_BUDGET_MS = 25000;
const CONFIRM_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora

const DEFAULT_GOOGLE_ENDPOINTS = Object.freeze({
    tokenUrl: 'https://oauth2.googleapis.com/token',
    driveApiBase: 'https://www.googleapis.com/drive/v3',
    driveUploadBase: 'https://www.googleapis.com/upload/drive/v3'
});

const EXT_TO_MIME = Object.freeze({
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.dwg': 'application/acad',
    '.dxf': 'application/dxf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.zip': 'application/zip'
});

const ALLOWED_ATTACHMENT_EXTENSIONS = Object.keys(EXT_TO_MIME);

let _endpointsOverride = null;
let _tokenCache = { accessToken: null, expiresAtMs: 0, cacheKey: '' };

function getDriveEndpoints() {
    if (_endpointsOverride) {
        return {
            tokenUrl: _endpointsOverride.tokenUrl || DEFAULT_GOOGLE_ENDPOINTS.tokenUrl,
            driveApiBase: (_endpointsOverride.driveApiBase || DEFAULT_GOOGLE_ENDPOINTS.driveApiBase).replace(/\/+$/, ''),
            driveUploadBase: (_endpointsOverride.driveUploadBase || DEFAULT_GOOGLE_ENDPOINTS.driveUploadBase).replace(/\/+$/, '')
        };
    }
    return DEFAULT_GOOGLE_ENDPOINTS;
}

function setDriveApiEndpointsForTest(overrides) {
    _endpointsOverride = overrides || null;
    resetDriveTokenCache();
}

function resetDriveTokenCache() {
    _tokenCache = { accessToken: null, expiresAtMs: 0, cacheKey: '' };
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function stripControlChars(str) {
    return String(str || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ');
}

function sanitizeFolderSegment(raw, fallback = '') {
    const clean = stripControlChars(raw)
        .replace(/[/\\:*?"<>|\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return clean || fallback;
}

function normalizeComunaForFolder(comunaRaw) {
    if (!comunaRaw) return 'RM';
    let label = String(comunaRaw).trim();
    if (label === 'Tier1') label = 'Sector Oriente';
    else if (/^Tier\d+$/i.test(label)) label = 'RM';
    label = label.replace(/,\s*RM$/i, '').trim();
    return sanitizeFolderSegment(label, 'RM').slice(0, 45).trim();
}

function buildQuoteFolderName(nombre, comuna) {
    const cleanNombre = sanitizeFolderSegment(nombre, 'Lead').slice(0, 60).trim();
    const cleanComuna = normalizeComunaForFolder(comuna);
    return `Cotizacion ${cleanNombre} - ${cleanComuna}`.slice(0, 120).trim();
}

function buildQuotePdfFileName(nombre, comuna) {
    const slug = `${sanitizeFolderSegment(nombre, 'Cliente')}_${normalizeComunaForFolder(comuna)}`
        .replace(/\s+/g, '_')
        .slice(0, 80);
    return `Cotizacion_${slug}.pdf`;
}

function sanitizeLeadNotes(raw, maxLen = 1000) {
    if (raw === undefined || raw === null) return '';
    return stripControlChars(raw)
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .trim()
        .slice(0, maxLen);
}

function sanitizeHeaderValue(raw, maxLen = 160) {
    return stripControlChars(raw).replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function neutralizeWhatsAppText(raw, maxLen = 350) {
    return sanitizeLeadNotes(raw, maxLen)
        .replace(/[*_~`]/g, '')
        .replace(/https?:\/\//gi, '[url] ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function extractExtension(fileName) {
    const clean = String(fileName || '').trim();
    const idx = clean.lastIndexOf('.');
    if (idx <= 0) return '';
    return clean.slice(idx).toLowerCase();
}

function resolveSafeMimeType(fileName) {
    return EXT_TO_MIME[extractExtension(fileName)] || null;
}

function formatReadableSize(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${n} B`;
}

function validateAttachmentMetadata(attachmentsMeta) {
    if (!attachmentsMeta) {
        return { valid: true, files: [], totalBytes: 0 };
    }
    if (!Array.isArray(attachmentsMeta)) {
        return { valid: false, error: 'El listado de archivos adjuntos no es válido.' };
    }
    if (attachmentsMeta.length > MAX_ATTACHMENT_COUNT) {
        return { valid: false, error: `Puedes adjuntar un máximo de ${MAX_ATTACHMENT_COUNT} archivos por solicitud.` };
    }

    let totalBytes = 0;
    const files = [];

    for (const item of attachmentsMeta) {
        if (!item || typeof item !== 'object') {
            return { valid: false, error: 'Uno de los archivos adjuntos tiene metadata inválida.' };
        }
        const safeName = sanitizeFolderSegment(item.name, '').slice(0, 120);
        if (!safeName) {
            return { valid: false, error: 'Todos los archivos deben tener un nombre válido.' };
        }
        const ext = extractExtension(safeName);
        if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(ext)) {
            return {
                valid: false,
                error: `Formato no permitido (${ext || 'sin extensión'}). Usa fotos JPG/PNG/WEBP, PDF, planos DWG/DXF o DOC/DOCX/ZIP.`
            };
        }
        const size = Number(item.size);
        if (!Number.isFinite(size) || size <= 0) {
            return { valid: false, error: `El archivo "${safeName}" está vacío o no tiene tamaño válido.` };
        }
        if (size > MAX_SINGLE_FILE_BYTES) {
            return {
                valid: false,
                error: `El archivo "${safeName}" supera el máximo individual de ${Math.round(MAX_SINGLE_FILE_BYTES / (1024 * 1024))} MB.`
            };
        }
        totalBytes += size;
        if (totalBytes > MAX_TOTAL_BATCH_BYTES) {
            return {
                valid: false,
                error: `El tamaño total de los archivos supera el máximo de ${Math.round(MAX_TOTAL_BATCH_BYTES / (1024 * 1024))} MB.`
            };
        }
        files.push({ name: safeName, size: Math.round(size), ext });
    }

    return { valid: true, files, totalBytes };
}

function isSafeDriveUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
        const parsed = new URL(rawUrl.trim());
        return parsed.protocol === 'https:' && parsed.hostname === 'drive.google.com';
    } catch (_) {
        return false;
    }
}

function isSafeDriveUploadUri(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
        const parsed = new URL(rawUrl.trim());
        const { driveUploadBase } = getDriveEndpoints();
        const allowedBase = new URL(driveUploadBase);
        return parsed.origin === allowedBase.origin && parsed.pathname.startsWith(allowedBase.pathname);
    } catch (_) {
        return false;
    }
}

function resolveAllowedOrigin(rawOrigin) {
    const candidate = String(rawOrigin || '').trim();
    if (!candidate) return DEFAULT_ALLOWED_ORIGIN;
    try {
        const parsed = new URL(candidate);
        const origin = parsed.origin;
        if (origin === 'https://www.cuatropuntas.com' || origin === 'https://cuatropuntas.com') {
            return origin;
        }
        if (/^https:\/\/cuatropuntas1(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) {
            return origin;
        }
        if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
            return origin;
        }
    } catch (_) {}
    return DEFAULT_ALLOWED_ORIGIN;
}

function getDriveOAuthConfig() {
    const clientId = (process.env.DRIVE_OAUTH_CLIENT_ID || '').trim();
    const clientSecret = (process.env.DRIVE_OAUTH_CLIENT_SECRET || '').trim();
    const refreshToken = (process.env.DRIVE_OAUTH_REFRESH_TOKEN || '').trim();
    const parentFolderId = (process.env.DRIVE_PARENT_FOLDER_ID || DEFAULT_PARENT_FOLDER_ID).trim();
    return { clientId, clientSecret, refreshToken, parentFolderId };
}

function getDriveConfig() {
    const scriptUrl = (process.env.DRIVE_APPS_SCRIPT_URL || '').trim();
    const scriptSecret = (process.env.DRIVE_APPS_SCRIPT_SECRET || '').trim();
    const parentFolderId = (process.env.DRIVE_PARENT_FOLDER_ID || DEFAULT_PARENT_FOLDER_ID).trim();
    return { scriptUrl, scriptSecret, parentFolderId };
}

function getDriveEngineMode() {
    const oauth = getDriveOAuthConfig();
    if (oauth.clientId && oauth.clientSecret && oauth.refreshToken) {
        return 'drive_resumable';
    }
    const legacy = getDriveConfig();
    if (legacy.scriptUrl && legacy.scriptSecret) {
        return 'apps_script';
    }
    return 'disabled';
}

function escapeDriveQueryValue(val) {
    return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function getDriveAccessToken(timeoutMs = DRIVE_TIMEOUT_MS) {
    const { clientId, clientSecret, refreshToken } = getDriveOAuthConfig();
    if (!clientId || !clientSecret || !refreshToken) {
        throw new Error('DRIVE_OAUTH_NOT_CONFIGURED');
    }

    const cacheKey = crypto.createHash('sha256').update(`${clientId}:${refreshToken}`).digest('hex').slice(0, 16);
    if (_tokenCache.accessToken && _tokenCache.cacheKey === cacheKey && Date.now() < (_tokenCache.expiresAtMs - 60000)) {
        return _tokenCache.accessToken;
    }

    const { tokenUrl } = getDriveEndpoints();
    const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
    });

    const resp = await fetchWithTimeout(tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
    }, timeoutMs);

    const rawText = await resp.text();
    let parsed = null;
    try {
        parsed = JSON.parse(rawText);
    } catch (_) {
        throw new Error(`OAUTH_INVALID_JSON_${resp.status}`);
    }

    if (!resp.ok || !parsed || !parsed.access_token) {
        const errCode = (parsed && (parsed.error_description || parsed.error)) || `OAUTH_HTTP_${resp.status}`;
        throw new Error(String(errCode).slice(0, 120));
    }

    const expiresInSec = Number(parsed.expires_in) > 0 ? Number(parsed.expires_in) : 3600;
    _tokenCache = {
        accessToken: String(parsed.access_token),
        expiresAtMs: Date.now() + expiresInSec * 1000,
        cacheKey
    };
    return _tokenCache.accessToken;
}

async function findFolderByQuoteId(accessToken, parentFolderId, quoteId, timeoutMs) {
    const { driveApiBase } = getDriveEndpoints();
    const q = `'${escapeDriveQueryValue(parentFolderId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false and appProperties has { key='quoteId' and value='${escapeDriveQueryValue(quoteId)}' }`;
    const url = `${driveApiBase}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name,webViewLink)')}&pageSize=1`;

    const resp = await fetchWithTimeout(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
    }, timeoutMs);

    if (!resp.ok) {
        return null;
    }
    const parsed = await resp.json().catch(() => null);
    const first = parsed && Array.isArray(parsed.files) ? parsed.files[0] : null;
    if (!first || !first.id) return null;
    return {
        folderId: String(first.id),
        folderUrl: isSafeDriveUrl(first.webViewLink)
            ? String(first.webViewLink)
            : `https://drive.google.com/drive/folders/${encodeURIComponent(String(first.id))}`
    };
}

async function createOrGetDriveFolder({ accessToken, parentFolderId, folderName, quoteId, timeoutMs }) {
    const existing = await findFolderByQuoteId(accessToken, parentFolderId, quoteId, timeoutMs);
    if (existing) {
        return { ...existing, reused: true };
    }

    const { driveApiBase } = getDriveEndpoints();
    const resp = await fetchWithTimeout(`${driveApiBase}/files?fields=${encodeURIComponent('id,name,webViewLink')}`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8'
        },
        body: JSON.stringify({
            name: folderName,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [parentFolderId],
            appProperties: {
                quoteId,
                source: 'cotizador_web'
            }
        })
    }, timeoutMs);

    const rawText = await resp.text();
    let parsed = null;
    try {
        parsed = JSON.parse(rawText);
    } catch (_) {
        const err = new Error(`DRIVE_CREATE_FOLDER_INVALID_JSON_${resp.status}`);
        err.status = resp.status;
        err.transient = resp.status >= 500 || resp.status === 429;
        throw err;
    }

    if (!resp.ok || !parsed || !parsed.id) {
        const errMsg = (parsed && parsed.error && parsed.error.message) || `DRIVE_FOLDER_HTTP_${resp.status}`;
        const err = new Error(String(errMsg).slice(0, 120));
        err.status = resp.status;
        err.transient = resp.status >= 500 || resp.status === 429;
        throw err;
    }

    const folderId = String(parsed.id);
    return {
        folderId,
        folderUrl: isSafeDriveUrl(parsed.webViewLink)
            ? String(parsed.webViewLink)
            : `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`,
        reused: false
    };
}

async function findExistingQuotePdf(accessToken, folderId, quoteId, timeoutMs) {
    const { driveApiBase } = getDriveEndpoints();
    const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false and appProperties has { key='role' and value='quote_pdf' } and appProperties has { key='quoteId' and value='${escapeDriveQueryValue(quoteId)}' }`;
    const url = `${driveApiBase}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,webViewLink)')}&pageSize=1`;
    const resp = await fetchWithTimeout(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
    }, timeoutMs);
    if (!resp.ok) return null;
    const parsed = await resp.json().catch(() => null);
    const first = parsed && Array.isArray(parsed.files) ? parsed.files[0] : null;
    return first && first.id ? String(first.id) : null;
}

async function uploadPdfMultipart({ accessToken, folderId, fileName, pdfBuffer, quoteId, checkExisting, timeoutMs }) {
    if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) return null;

    if (checkExisting) {
        const existingPdfId = await findExistingQuotePdf(accessToken, folderId, quoteId, timeoutMs);
        if (existingPdfId) return existingPdfId;
    }

    const { driveUploadBase } = getDriveEndpoints();
    const boundary = `cuatropuntas_${crypto.randomBytes(12).toString('hex')}`;
    const metadataJson = JSON.stringify({
        name: fileName,
        parents: [folderId],
        mimeType: 'application/pdf',
        appProperties: {
            quoteId,
            role: 'quote_pdf'
        }
    });

    const preamble = Buffer.from(
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${metadataJson}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: application/pdf\r\n\r\n`,
        'utf8'
    );
    const closing = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const multipartBody = Buffer.concat([preamble, pdfBuffer, closing]);

    const resp = await fetchWithTimeout(`${driveUploadBase}/files?uploadType=multipart&fields=${encodeURIComponent('id,webViewLink')}`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
            'Content-Length': String(multipartBody.length)
        },
        body: multipartBody
    }, timeoutMs);

    if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        const err = new Error(`DRIVE_PDF_HTTP_${resp.status}:${errText.slice(0, 80)}`);
        err.transient = resp.status >= 500 || resp.status === 429;
        throw err;
    }

    const parsed = await resp.json().catch(() => null);
    return parsed && parsed.id ? String(parsed.id) : null;
}

async function createResumableUploadSession({ accessToken, folderId, file, quoteId, allowedOrigin, timeoutMs }) {
    const mimeType = resolveSafeMimeType(file.name);
    if (!mimeType) {
        throw new Error(`UNSUPPORTED_EXTENSION:${extractExtension(file.name) || 'none'}`);
    }

    const { driveUploadBase } = getDriveEndpoints();
    const url = `${driveUploadBase}/files?uploadType=resumable&fields=${encodeURIComponent('id,name,mimeType,size')}`;

    const resp = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            Origin: allowedOrigin,
            'X-Upload-Content-Type': mimeType,
            'X-Upload-Content-Length': String(file.size)
        },
        body: JSON.stringify({
            name: file.name,
            parents: [folderId],
            appProperties: {
                quoteId,
                role: 'lead_attachment'
            }
        })
    }, timeoutMs);

    if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`RESUMABLE_INIT_HTTP_${resp.status}:${errText.slice(0, 80)}`);
    }

    const sessionUri = resp.headers.get('location');
    if (!isSafeDriveUploadUri(sessionUri)) {
        throw new Error('RESUMABLE_INVALID_LOCATION_HEADER');
    }

    return {
        name: file.name,
        size: file.size,
        mimeType,
        sessionUri: sessionUri.trim()
    };
}

function signDriveConfirmToken({ quoteId, folderId, phone = '', nombre = '', expectedFiles = [] }) {
    const { clientSecret } = getDriveOAuthConfig();
    if (!clientSecret) return '';

    const payload = {
        quoteId: String(quoteId || ''),
        folderId: String(folderId || ''),
        phone: String(phone || ''),
        nombre: String(nombre || '').slice(0, 80),
        expectedFiles: Array.isArray(expectedFiles)
            ? expectedFiles.slice(0, MAX_ATTACHMENT_COUNT).map(f => ({
                name: String(f.name || '').slice(0, 120),
                size: Number(f.size) || 0
            }))
            : [],
        exp: Date.now() + CONFIRM_TOKEN_TTL_MS
    };

    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', clientSecret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
}

function verifyDriveConfirmToken(token) {
    const { clientSecret } = getDriveOAuthConfig();
    if (!clientSecret || !token || typeof token !== 'string') {
        return { valid: false, error: 'INVALID_TOKEN' };
    }
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0 || dotIdx === token.length - 1) {
        return { valid: false, error: 'MALFORMED_TOKEN' };
    }

    const encoded = token.slice(0, dotIdx);
    const receivedSig = token.slice(dotIdx + 1);
    const expectedSig = crypto.createHmac('sha256', clientSecret).update(encoded).digest('base64url');

    const a = Buffer.from(receivedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, error: 'BAD_SIGNATURE' };
    }

    let payload = null;
    try {
        payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch (_) {
        return { valid: false, error: 'INVALID_PAYLOAD' };
    }

    if (!payload || !payload.folderId || !payload.quoteId || !Number.isFinite(payload.exp) || Date.now() > payload.exp) {
        return { valid: false, error: 'EXPIRED_OR_INCOMPLETE' };
    }
    return { valid: true, payload };
}

async function listDriveFolderFiles(folderId, timeoutMs = DRIVE_TIMEOUT_MS) {
    const accessToken = await getDriveAccessToken(timeoutMs);
    const { driveApiBase } = getDriveEndpoints();
    const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
    const url = `${driveApiBase}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name,mimeType,size,webViewLink,appProperties)')}&pageSize=50`;

    const resp = await fetchWithTimeout(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
    }, timeoutMs);

    if (!resp.ok) {
        throw new Error(`DRIVE_LIST_HTTP_${resp.status}`);
    }
    const parsed = await resp.json().catch(() => null);
    const files = parsed && Array.isArray(parsed.files) ? parsed.files : [];
    return files.map(f => ({
        id: String(f.id || ''),
        name: String(f.name || ''),
        mimeType: String(f.mimeType || ''),
        size: Number(f.size) || 0,
        role: f.appProperties && f.appProperties.role ? String(f.appProperties.role) : '',
        webViewLink: isSafeDriveUrl(f.webViewLink) ? String(f.webViewLink) : ''
    }));
}

async function initViaDriveApiV3({
    nombre,
    comuna,
    phone = '',
    pdfBuffer,
    pdfFileName,
    attachmentsMeta = [],
    origin = '',
    quoteId,
    timeoutMs = DRIVE_TIMEOUT_MS,
    budgetDeadlineMs = Date.now() + DRIVE_BUDGET_MS
}) {
    const { parentFolderId } = getDriveOAuthConfig();
    const folderName = buildQuoteFolderName(nombre, comuna);
    const finalPdfName = pdfFileName || buildQuotePdfFileName(nombre, comuna);
    const allowedOrigin = resolveAllowedOrigin(origin);
    const activeQuoteId = String(quoteId || `q_${crypto.randomBytes(12).toString('hex')}`);

    const remaining = () => Math.max(1500, Math.min(timeoutMs, budgetDeadlineMs - Date.now()));

    let accessToken = null;
    try {
        accessToken = await getDriveAccessToken(remaining());
    } catch (authErr) {
        return {
            enabled: false,
            mode: 'drive_resumable',
            status: 'auth_error',
            detail: authErr && authErr.message ? authErr.message : 'oauth_failed',
            folderId: null,
            folderUrl: null,
            folderName,
            quoteId: activeQuoteId,
            uploads: [],
            confirmToken: ''
        };
    }

    let folderInfo = null;
    try {
        folderInfo = await createOrGetDriveFolder({
            accessToken,
            parentFolderId,
            folderName,
            quoteId: activeQuoteId,
            timeoutMs: remaining()
        });
    } catch (folderErr) {
        const canRetry = Boolean(folderErr && folderErr.transient && (budgetDeadlineMs - Date.now()) >= 2000);
        if (!canRetry) {
            return {
                enabled: false,
                mode: 'drive_resumable',
                status: folderErr && folderErr.name === 'AbortError' ? 'timeout' : 'folder_error',
                detail: folderErr && folderErr.message ? folderErr.message : 'folder_failed',
                folderId: null,
                folderUrl: null,
                folderName,
                quoteId: activeQuoteId,
                uploads: [],
                confirmToken: ''
            };
        }
        await new Promise(resolve => setTimeout(resolve, 300));
        try {
            folderInfo = await createOrGetDriveFolder({
                accessToken,
                parentFolderId,
                folderName,
                quoteId: activeQuoteId,
                timeoutMs: remaining()
            });
        } catch (retryErr) {
            return {
                enabled: false,
                mode: 'drive_resumable',
                status: retryErr && retryErr.name === 'AbortError' ? 'timeout' : 'folder_error',
                detail: retryErr && retryErr.message ? retryErr.message : 'folder_retry_failed',
                folderId: null,
                folderUrl: null,
                folderName,
                quoteId: activeQuoteId,
                uploads: [],
                confirmToken: ''
            };
        }
    }

    let pdfFileId = null;
    let pdfError = null;
    try {
        pdfFileId = await uploadPdfMultipart({
            accessToken,
            folderId: folderInfo.folderId,
            fileName: finalPdfName,
            pdfBuffer,
            quoteId: activeQuoteId,
            checkExisting: Boolean(folderInfo.reused),
            timeoutMs: remaining()
        });
    } catch (err) {
        pdfError = err && err.message ? err.message : 'pdf_upload_failed';
    }

    const declared = Array.isArray(attachmentsMeta) ? attachmentsMeta.slice(0, MAX_ATTACHMENT_COUNT) : [];
    let uploads = [];
    let sessionError = null;

    if (declared.length > 0) {
        try {
            uploads = await Promise.all(
                declared.map(file =>
                    createResumableUploadSession({
                        accessToken,
                        folderId: folderInfo.folderId,
                        file,
                        quoteId: activeQuoteId,
                        allowedOrigin,
                        timeoutMs: remaining()
                    })
                )
            );
        } catch (err) {
            sessionError = err && err.message ? err.message : 'resumable_session_failed';
            uploads = [];
        }
    }

    const confirmToken = uploads.length > 0
        ? signDriveConfirmToken({
            quoteId: activeQuoteId,
            folderId: folderInfo.folderId,
            phone,
            nombre,
            expectedFiles: declared
        })
        : '';

    return {
        enabled: true,
        mode: 'drive_resumable',
        status: sessionError ? 'partial_session_error' : (pdfError ? 'partial_pdf_error' : 'ok'),
        detail: sessionError || pdfError || null,
        folderId: folderInfo.folderId,
        folderUrl: folderInfo.folderUrl,
        fileId: pdfFileId,
        folderName,
        quoteId: activeQuoteId,
        uploads,
        confirmToken,
        scriptUrl: null
    };
}

async function postAppsScriptOnce(scriptUrl, payload, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
    try {
        const resp = await fetch(scriptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            redirect: 'follow',
            body: JSON.stringify(payload),
            signal: controller.signal
        });
        clearTimeout(timer);

        const rawText = await resp.text();
        let parsed = null;
        try {
            parsed = JSON.parse(rawText);
        } catch (_) {
            return { ok: false, transient: resp.status >= 500, status: 'invalid_json', detail: rawText.slice(0, 120) };
        }

        if (!resp.ok || !parsed || parsed.ok !== true || !parsed.folderId) {
            const errCode = (parsed && parsed.error) || `HTTP_${resp.status}`;
            const isTransient = resp.status >= 500 || errCode === 'INTERNAL_SCRIPT_ERROR';
            return { ok: false, transient: isTransient, status: 'script_error', detail: errCode };
        }

        return {
            ok: true,
            folderId: String(parsed.folderId),
            folderUrl: isSafeDriveUrl(parsed.folderUrl) ? String(parsed.folderUrl) : `https://drive.google.com/drive/folders/${encodeURIComponent(String(parsed.folderId))}`,
            fileId: parsed.fileId ? String(parsed.fileId) : null
        };
    } catch (err) {
        clearTimeout(timer);
        const isAbort = err && err.name === 'AbortError';
        // Spec 039 v2: NUNCA marcar AbortError como reintentable en Apps Script legacy;
        // el script remoto pudo seguir corriendo y crear la carpeta (riesgo de duplicados).
        return {
            ok: false,
            transient: !isAbort,
            status: isAbort ? 'timeout' : 'network_error',
            detail: err && err.message ? err.message : 'fetch_failed'
        };
    }
}

async function initViaAppsScript({
    nombre,
    comuna,
    pdfBuffer,
    pdfFileName,
    uploadTicket = '',
    expectsUploads = false,
    quoteId,
    timeoutMs = DRIVE_TIMEOUT_MS,
    budgetDeadlineMs = Date.now() + DRIVE_BUDGET_MS
}) {
    const { scriptUrl, scriptSecret, parentFolderId } = getDriveConfig();
    const folderName = buildQuoteFolderName(nombre, comuna);
    const idempotencyKey = quoteId || crypto.randomBytes(12).toString('hex');
    const payload = {
        action: 'init_folder_and_pdf',
        secret: scriptSecret,
        parentFolderId,
        folderName,
        fileName: pdfFileName || buildQuotePdfFileName(nombre, comuna),
        base64Data: Buffer.isBuffer(pdfBuffer) ? pdfBuffer.toString('base64') : '',
        expectsUploads: Boolean(expectsUploads),
        uploadTicket: expectsUploads ? uploadTicket : '',
        maxFiles: MAX_ATTACHMENT_COUNT,
        maxBytes: MAX_TOTAL_BATCH_BYTES,
        idempotencyKey
    };

    const firstAttempt = await postAppsScriptOnce(scriptUrl, payload, timeoutMs);
    if (firstAttempt.ok) {
        return {
            enabled: true,
            mode: 'apps_script',
            status: 'ok',
            folderId: firstAttempt.folderId,
            folderUrl: firstAttempt.folderUrl,
            fileId: firstAttempt.fileId,
            scriptUrl,
            folderName,
            quoteId: idempotencyKey,
            uploads: [],
            confirmToken: ''
        };
    }

    const remainingMs = budgetDeadlineMs - Date.now();
    if (firstAttempt.transient && remainingMs >= 2000) {
        await new Promise(resolve => setTimeout(resolve, 300));
        const retryTimeout = Math.max(1000, Math.min(timeoutMs, budgetDeadlineMs - Date.now()));
        const retryAttempt = await postAppsScriptOnce(scriptUrl, payload, retryTimeout);
        if (retryAttempt.ok) {
            return {
                enabled: true,
                mode: 'apps_script',
                status: 'ok',
                folderId: retryAttempt.folderId,
                folderUrl: retryAttempt.folderUrl,
                fileId: retryAttempt.fileId,
                scriptUrl,
                folderName,
                quoteId: idempotencyKey,
                uploads: [],
                confirmToken: ''
            };
        }
        return {
            enabled: false,
            mode: 'apps_script',
            status: retryAttempt.status || 'failed',
            detail: retryAttempt.detail || firstAttempt.detail,
            folderId: null,
            folderUrl: null,
            scriptUrl: null,
            folderName,
            quoteId: idempotencyKey,
            uploads: [],
            confirmToken: ''
        };
    }

    return {
        enabled: false,
        mode: 'apps_script',
        status: firstAttempt.status || 'failed',
        detail: firstAttempt.detail,
        folderId: null,
        folderUrl: null,
        scriptUrl: null,
        folderName,
        quoteId: idempotencyKey,
        uploads: [],
        confirmToken: ''
    };
}

async function initDriveFolderAndPdf(options = {}) {
    const mode = getDriveEngineMode();
    if (mode === 'drive_resumable') {
        return await initViaDriveApiV3(options);
    }
    if (mode === 'apps_script') {
        return await initViaAppsScript(options);
    }
    return {
        enabled: false,
        mode: 'disabled',
        status: 'disabled',
        folderId: null,
        folderUrl: null,
        scriptUrl: null,
        uploads: [],
        confirmToken: ''
    };
}

module.exports = {
    DEFAULT_PARENT_FOLDER_ID,
    DRIVE_TIMEOUT_MS,
    DRIVE_BUDGET_MS,
    MAX_ATTACHMENT_COUNT,
    MAX_SINGLE_FILE_BYTES,
    MAX_TOTAL_BATCH_BYTES,
    EXT_TO_MIME,
    ALLOWED_ATTACHMENT_EXTENSIONS,
    escapeHtml,
    sanitizeFolderSegment,
    normalizeComunaForFolder,
    buildQuoteFolderName,
    buildQuotePdfFileName,
    sanitizeLeadNotes,
    sanitizeHeaderValue,
    neutralizeWhatsAppText,
    extractExtension,
    resolveSafeMimeType,
    formatReadableSize,
    validateAttachmentMetadata,
    isSafeDriveUrl,
    isSafeDriveUploadUri,
    resolveAllowedOrigin,
    getDriveOAuthConfig,
    getDriveConfig,
    getDriveEngineMode,
    getDriveAccessToken,
    resetDriveTokenCache,
    setDriveApiEndpointsForTest,
    signDriveConfirmToken,
    verifyDriveConfirmToken,
    listDriveFolderFiles,
    initDriveFolderAndPdf
};

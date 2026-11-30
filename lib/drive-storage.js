/**
 * lib/drive-storage.js
 *
 * Spec 039: Utilidades compartidas de Google Drive (Apps Script), validación de adjuntos,
 * sanitización de nombres/notas, escaping HTML canónico y neutralización de texto WhatsApp.
 */

const crypto = require('crypto');

const DEFAULT_PARENT_FOLDER_ID = '1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn';
const MAX_ATTACHMENT_COUNT = 10;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TOTAL_BATCH_BYTES = 50 * 1024 * 1024; // 50 MB
const DRIVE_TIMEOUT_MS = 4000;

const ALLOWED_ATTACHMENT_EXTENSIONS = [
    '.jpg',
    '.jpeg',
    '.png',
    '.webp',
    '.pdf',
    '.dwg',
    '.dxf',
    '.doc',
    '.docx',
    '.zip'
];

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

function getDriveConfig() {
    const scriptUrl = (process.env.DRIVE_APPS_SCRIPT_URL || '').trim();
    const scriptSecret = (process.env.DRIVE_APPS_SCRIPT_SECRET || '').trim();
    const parentFolderId = (process.env.DRIVE_PARENT_FOLDER_ID || DEFAULT_PARENT_FOLDER_ID).trim();
    return { scriptUrl, scriptSecret, parentFolderId };
}

async function postAppsScriptOnce(scriptUrl, payload, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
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
        return {
            ok: false,
            transient: true,
            status: isAbort ? 'timeout' : 'network_error',
            detail: err && err.message ? err.message : 'fetch_failed'
        };
    }
}

async function initDriveFolderAndPdf({
    nombre,
    comuna,
    pdfBuffer,
    pdfFileName,
    uploadTicket = '',
    expectsUploads = false,
    timeoutMs = DRIVE_TIMEOUT_MS,
    budgetDeadlineMs = Date.now() + 4500
}) {
    const { scriptUrl, scriptSecret, parentFolderId } = getDriveConfig();
    if (!scriptUrl || !scriptSecret) {
        return {
            enabled: false,
            status: 'disabled',
            folderId: null,
            folderUrl: null,
            scriptUrl: null
        };
    }

    const folderName = buildQuoteFolderName(nombre, comuna);
    const idempotencyKey = crypto.randomBytes(12).toString('hex');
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
            status: 'ok',
            folderId: firstAttempt.folderId,
            folderUrl: firstAttempt.folderUrl,
            fileId: firstAttempt.fileId,
            scriptUrl,
            folderName
        };
    }

    const remainingMs = budgetDeadlineMs - Date.now();
    if (firstAttempt.transient && remainingMs >= 1600) {
        await new Promise(resolve => setTimeout(resolve, 300));
        const retryTimeout = Math.max(1000, Math.min(timeoutMs, budgetDeadlineMs - Date.now()));
        const retryAttempt = await postAppsScriptOnce(scriptUrl, payload, retryTimeout);
        if (retryAttempt.ok) {
            return {
                enabled: true,
                status: 'ok',
                folderId: retryAttempt.folderId,
                folderUrl: retryAttempt.folderUrl,
                fileId: retryAttempt.fileId,
                scriptUrl,
                folderName
            };
        }
        return {
            enabled: false,
            status: retryAttempt.status || 'failed',
            detail: retryAttempt.detail || firstAttempt.detail,
            folderId: null,
            folderUrl: null,
            scriptUrl: null,
            folderName
        };
    }

    return {
        enabled: false,
        status: firstAttempt.status || 'failed',
        detail: firstAttempt.detail,
        folderId: null,
        folderUrl: null,
        scriptUrl: null,
        folderName
    };
}

module.exports = {
    DEFAULT_PARENT_FOLDER_ID,
    MAX_ATTACHMENT_COUNT,
    MAX_SINGLE_FILE_BYTES,
    MAX_TOTAL_BATCH_BYTES,
    ALLOWED_ATTACHMENT_EXTENSIONS,
    escapeHtml,
    sanitizeFolderSegment,
    normalizeComunaForFolder,
    buildQuoteFolderName,
    buildQuotePdfFileName,
    sanitizeLeadNotes,
    sanitizeHeaderValue,
    neutralizeWhatsAppText,
    formatReadableSize,
    validateAttachmentMetadata,
    isSafeDriveUrl,
    getDriveConfig,
    initDriveFolderAndPdf
};

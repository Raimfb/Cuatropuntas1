/**
 * lib/brevo-client.js
 *
 * Cliente HTTP minimalista y fail-safe para Brevo API v3 (plan Free).
 * - Sin dependencias externas (usa fetch nativo + AbortController).
 * - Timeout corto (2500 ms) para no bloquear respuestas serverless.
 * - NUNCA registra ni expone BREVO_API_KEY en logs ni retornos.
 */

const { normalizeEmail } = require('./leads-state');

const BREVO_API_BASE = 'https://api.brevo.com/v3';
const DEFAULT_TIMEOUT_MS = 2500;

function getBrevoApiKey() {
    return String(process.env.BREVO_API_KEY || '').trim();
}

function isBrevoConfigured() {
    if (!getBrevoApiKey()) return false;
    if (process.env.SKIP_BREVO_SYNC === '1') return false;
    if (process.env.NODE_ENV === 'test') return false;
    return true;
}

function getContratoListId() {
    const raw = String(process.env.BREVO_LIST_ID_CONTRATO || '').trim();
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

async function brevoFetch(url, options, fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const fn = fetchImpl || globalThis.fetch;
    if (typeof fn !== 'function') {
        throw new Error('fetch no disponible en este runtime');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fn(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function upsertBrevoContact({
    email,
    nombre = '',
    whatsapp = '',
    interes = '',
    origen = 'ig_reel_contrato',
    estadoLead = 'ACTIVO_FASE1',
    listId = undefined,
    fetchImpl = null,
    timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
    const normEmail = normalizeEmail(email);
    if (!normEmail || !normEmail.includes('@')) {
        return { synced: false, skipped: true, reason: 'INVALID_EMAIL' };
    }

    const apiKey = getBrevoApiKey();
    const useCustomFetch = typeof fetchImpl === 'function';
    if (!useCustomFetch && !isBrevoConfigured()) {
        return { synced: false, skipped: true, reason: 'BREVO_NOT_CONFIGURED' };
    }

    const effectiveKey = apiKey || (useCustomFetch ? 'mock-test-key' : '');
    const resolvedListId = listId !== undefined ? listId : getContratoListId();
    const payload = {
        email: normEmail,
        updateEnabled: true,
        attributes: {
            NOMBRE: String(nombre || '').trim().slice(0, 80),
            WHATSAPP: String(whatsapp || '').trim().slice(0, 20),
            INTERES: String(interes || '').trim().slice(0, 40),
            ORIGEN: String(origen || 'ig_reel_contrato').trim().slice(0, 40),
            ESTADO_LEAD: String(estadoLead || 'ACTIVO_FASE1').trim().slice(0, 32)
        }
    };
    if (Number.isInteger(resolvedListId) && resolvedListId > 0) {
        payload.listIds = [resolvedListId];
    }

    try {
        const resp = await brevoFetch(
            `${BREVO_API_BASE}/contacts`,
            {
                method: 'POST',
                headers: {
                    'api-key': effectiveKey,
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                body: JSON.stringify(payload)
            },
            fetchImpl,
            timeoutMs
        );
        if (resp && (resp.ok || resp.status === 201 || resp.status === 204)) {
            return { synced: true, status: resp.status };
        }
        const status = resp ? resp.status : 0;
        console.warn(`⚠️ [BREVO SYNC WARNING] HTTP ${status} en upsert de contacto.`);
        return { synced: false, status };
    } catch (err) {
        console.warn('⚠️ [BREVO SYNC WARNING] Fallo de red/timeout en upsert:', err.message);
        return { synced: false, error: err.message };
    }
}

async function markBrevoLeadState(email, estadoLead, { fetchImpl = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    const normEmail = normalizeEmail(email);
    const nextState = String(estadoLead || '').trim().slice(0, 32);
    if (!normEmail || !normEmail.includes('@') || !nextState) {
        return { synced: false, skipped: true, reason: 'INVALID_PARAMS' };
    }

    const apiKey = getBrevoApiKey();
    const useCustomFetch = typeof fetchImpl === 'function';
    if (!useCustomFetch && !isBrevoConfigured()) {
        return { synced: false, skipped: true, reason: 'BREVO_NOT_CONFIGURED' };
    }

    const effectiveKey = apiKey || (useCustomFetch ? 'mock-test-key' : '');
    try {
        const resp = await brevoFetch(
            `${BREVO_API_BASE}/contacts/${encodeURIComponent(normEmail)}`,
            {
                method: 'PUT',
                headers: {
                    'api-key': effectiveKey,
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                body: JSON.stringify({ attributes: { ESTADO_LEAD: nextState } })
            },
            fetchImpl,
            timeoutMs
        );
        if (resp && (resp.ok || resp.status === 204)) {
            return { synced: true, status: resp.status };
        }
        if (resp && resp.status === 404) {
            return { synced: false, notFound: true, status: 404 };
        }
        const status = resp ? resp.status : 0;
        console.warn(`⚠️ [BREVO STOP-SYNC WARNING] HTTP ${status} al actualizar ESTADO_LEAD=${nextState}.`);
        return { synced: false, status };
    } catch (err) {
        console.warn('⚠️ [BREVO STOP-SYNC WARNING] Fallo de red/timeout:', err.message);
        return { synced: false, error: err.message };
    }
}

module.exports = {
    isBrevoConfigured,
    getContratoListId,
    upsertBrevoContact,
    markBrevoLeadState
};

/**
 * lib/meta-client.js
 * 
 * Cliente de Meta WhatsApp Cloud API con Modo Mock y Resiliencia Automática.
 * Si WHATSAPP_TOKEN no está definido, conmuta automáticamente a modo Mock en memoria,
 * permitiendo ejecutar la suite de pruebas unitarias y de integración sin dependencias externas.
 */

const sentMessagesHistory = [];

const ALLOWED_TEMPLATES = new Set([
    'confirmacion_visita_tecnica',
    'visita_anulada_sin_confirmacion'
]);
const TEMPLATE_TIMEOUT_MS = 5000;

function sanitizeTemplateParams(bodyParams) {
    if (!Array.isArray(bodyParams)) return [];
    return bodyParams
        .slice(0, 10)
        .map((param) => String(param === undefined || param === null ? '' : param)
            .replace(/[\r\n]+/g, ' ')
            .trim()
            .slice(0, 300));
}

/**
 * Envía una plantilla aprobada de WhatsApp fuera de la ventana de 24 horas.
 * @param {{ to: string, templateName: string, languageCode?: string, bodyParams?: string[], phoneNumberId?: string|null }} options
 * @returns {Promise<{success:boolean, mocked?:boolean, data?:any, messageId?:string, error?:any}>}
 */
async function sendWhatsAppTemplate({ to, templateName, languageCode, bodyParams = [], phoneNumberId = null } = {}) {
    const cleanNumber = String(to || '').replace(/\D/g, '');
    const name = String(templateName || '').trim();
    const params = sanitizeTemplateParams(bodyParams);
    const language = String(languageCode || process.env.WHATSAPP_TEMPLATE_LANG || 'es').trim() || 'es';

    if (!cleanNumber) {
        return { success: false, error: 'INVALID_RECIPIENT' };
    }
    if (!ALLOWED_TEMPLATES.has(name)) {
        return { success: false, error: 'TEMPLATE_NOT_ALLOWED' };
    }

    const token = process.env.WHATSAPP_TOKEN;
    const phoneId = phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || '1243578125508024';

    // 1. MODO MOCK AUTOMÁTICO (tests o ausencia de credenciales)
    if (!token || token === 'mock' || token === 'test') {
        const mockRecord = {
            to: cleanNumber,
            type: 'template',
            templateName: name,
            languageCode: language,
            bodyParams: params,
            phoneId,
            timestamp: Date.now(),
            text: `[template:${name}] ${params.join(' | ')}`
        };
        sentMessagesHistory.push(mockRecord);
        return { success: true, mocked: true, messageId: `mock_tpl_${Date.now()}` };
    }

    const payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanNumber,
        type: 'template',
        template: {
            name,
            language: { code: language },
            components: params.length > 0
                ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }]
                : []
        }
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TEMPLATE_TIMEOUT_MS);
    try {
        const response = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload),
            signal: controller.signal
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
            console.error('❌ Error devuelto por Meta Graph API (template):', JSON.stringify(data));
            return { success: false, error: data };
        }
        return { success: true, data };
    } catch (err) {
        console.error('❌ Excepción enviando plantilla de WhatsApp:', err.message);
        return { success: false, error: err.name === 'AbortError' ? 'TIMEOUT' : err.message };
    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Envía un mensaje de texto por WhatsApp a través de Meta Cloud API o Mock en memoria
 * @param {string} recipientNumber
 * @param {string} textBody
 * @param {string|null} incomingPhoneId
 * @returns {Promise<{success: boolean, mocked?: boolean, data?: any, error?: string}>}
 */
async function sendWhatsAppMessage(recipientNumber, textBody, incomingPhoneId = null) {
    const cleanNumber = String(recipientNumber || '').replace(/\D/g, '');
    const token = process.env.WHATSAPP_TOKEN;
    const phoneId = incomingPhoneId || process.env.WHATSAPP_PHONE_NUMBER_ID || '1243578125508024';

    // 1. MODO MOCK AUTOMÁTICO (Tests o ausencia de credenciales)
    if (!token || token === 'mock' || token === 'test') {
        const mockRecord = {
            to: cleanNumber,
            text: textBody,
            phoneId: phoneId,
            timestamp: Date.now()
        };
        sentMessagesHistory.push(mockRecord);
        return { success: true, mocked: true, messageId: `mock_msg_${Date.now()}` };
    }

    // 2. MODO PRODUCCIÓN: Envío real vía Meta Graph API v20.0
    const url = `https://graph.facebook.com/v20.0/${phoneId}/messages`;

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: cleanNumber,
                type: "text",
                text: { body: textBody }
            })
        });

        const data = await response.json();
        if (!response.ok) {
            console.error('❌ Error devuelto por Meta Graph API:', JSON.stringify(data));
            return { success: false, error: data };
        }

        return { success: true, data };
    } catch (err) {
        console.error('❌ Excepción conectando a Meta Graph API:', err.message);
        return { success: false, error: err.message };
    }
}

/**
 * Retorna los mensajes enviados registrados en memoria durante tests
 * @returns {Array}
 */
function getSentMessages() {
    return [...sentMessagesHistory];
}

/**
 * Limpia el registro de mensajes enviados en memoria
 */
function clearSentMessages() {
    sentMessagesHistory.length = 0;
}

module.exports = {
    sendWhatsAppMessage,
    sendWhatsAppTemplate,
    getSentMessages,
    clearSentMessages,
    ALLOWED_TEMPLATES
};

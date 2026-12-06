/**
 * lib/visit-utils.js
 * Utilidades compartidas de la Spec 041: normalización de comandos de visita,
 * formato de fecha/hora en America/Santiago y enlace de reagendamiento.
 */

const DEFAULT_BOOKING_URL = 'https://cal.com/cuatropuntas.com/visita-tecnica';

function normalizeVisitText(rawText) {
    return String(rawText || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Mapea botón/texto de Meta a un comando canónico de visita.
 * Los alias numéricos solo se aceptan con awaitingConfirmation=true.
 * @param {string} rawText
 * @param {Object} lead
 * @returns {'CONFIRMAR_VISITA'|'CORREGIR_DATOS'|'REAGENDAR'|null}
 */
function normalizeVisitCommand(rawText, lead = {}) {
    const text = normalizeVisitText(rawText);
    if (!text) return null;

    const commands = {
        'confirmar visita': 'CONFIRMAR_VISITA',
        'confirmar': 'CONFIRMAR_VISITA',
        'confirmo': 'CONFIRMAR_VISITA',
        'visita confirmada': 'CONFIRMAR_VISITA',
        'si confirmo': 'CONFIRMAR_VISITA',
        'corregir datos': 'CORREGIR_DATOS',
        'corregir': 'CORREGIR_DATOS',
        'cambiar datos': 'CORREGIR_DATOS',
        'reagendar': 'REAGENDAR',
        'reagendar visita': 'REAGENDAR',
        'cambiar fecha': 'REAGENDAR'
    };

    if (commands[text]) return commands[text];

    if (lead && lead.awaitingConfirmation === true) {
        if (text === '1') return 'CONFIRMAR_VISITA';
        if (text === '2') return 'CORREGIR_DATOS';
        if (text === '3') return 'REAGENDAR';
    }

    return null;
}

function formatVisitDate(isoDate) {
    if (!isoDate) return 'Fecha por confirmar';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return 'Fecha por confirmar';
    return date.toLocaleString('es-CL', {
        timeZone: 'America/Santiago',
        dateStyle: 'full',
        timeStyle: 'short'
    });
}

function formatVisitDateShort(isoDate) {
    if (!isoDate) return 'sin fecha';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return 'sin fecha';
    return date.toLocaleString('es-CL', {
        timeZone: 'America/Santiago',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
}

function buildRescheduleUrl(bookingId, baseUrl = process.env.CALCOM_BOOKING_URL || DEFAULT_BOOKING_URL) {
    const base = String(baseUrl || DEFAULT_BOOKING_URL).trim() || DEFAULT_BOOKING_URL;
    if (!bookingId) return base;
    const separator = base.includes('?') ? '&' : '?';
    return `${base}${separator}rescheduleUid=${encodeURIComponent(String(bookingId))}`;
}

function getVisitAddress(lead = {}) {
    return String(lead.bookingLocation || lead.comunaHuman || '').trim();
}

function hasActiveBooking(lead = {}) {
    return Boolean(lead && lead.bookingId && lead.bookingStartISO);
}

module.exports = {
    DEFAULT_BOOKING_URL,
    normalizeVisitText,
    normalizeVisitCommand,
    formatVisitDate,
    formatVisitDateShort,
    buildRescheduleUrl,
    getVisitAddress,
    hasActiveBooking
};

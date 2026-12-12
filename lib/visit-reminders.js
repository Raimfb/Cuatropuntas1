/**
 * lib/visit-reminders.js
 * Motor de la Spec 041: descubre reservas Cal.com, fusiona con el estado persistido,
 * envía recordatorios H-24 y anula por corte (19:30 previo para visitas AM; H-4 para PM).
 */

const leadsState = require('./leads-state');
const metaClient = require('./meta-client');
const notifications = require('./visit-notifications');
const {
    formatVisitDate,
    getVisitAddress,
    buildRescheduleUrl
} = require('./visit-utils');

const CALCOM_API = 'https://api.cal.com/v2';
const TIME_ZONE = 'America/Santiago';
const MAX_ACTIONS = 20;
const MAX_PAGES = 5;
const BUDGET_MS = 8500;
const DEFAULT_BOOKING_URL = 'https://cal.com/cuatropuntas.com/visita-tecnica';

function getConfig(overrides = {}) {
    return {
        calcomKey: process.env.CALCOM_API_KEY || '',
        bookingsVersion: process.env.CALCOM_BOOKINGS_API_VERSION || '2026-05-01',
        cancelVersion: process.env.CALCOM_CANCEL_API_VERSION || '2026-02-25',
        bookingUrl: process.env.CALCOM_BOOKING_URL || DEFAULT_BOOKING_URL,
        templateConfirm: process.env.WA_TEMPLATE_CONFIRM_24H || 'confirmacion_visita_tecnica',
        templateCancel: process.env.WA_TEMPLATE_CANCEL_4H || 'visita_anulada_sin_confirmacion',
        templateLang: process.env.WHATSAPP_TEMPLATE_LANG || 'es',
        remindersEnabled: String(process.env.VISIT_REMINDERS_ENABLED || 'true').toLowerCase() !== 'false',
        autocancelEnabled: String(process.env.VISIT_AUTOCANCEL_ENABLED || 'true').toLowerCase() !== 'false',
        ...overrides
    };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

function resolveFieldValue(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'object') return String(value.optionValue || value.value || value.address || '').trim();
    return String(value).trim();
}

function normalizeCalBooking(raw = {}) {
    const attendee = (raw.attendees || [])[0] || {};
    const responses = raw.bookingFieldsResponses || raw.responses || {};
    const phone = leadsState.normalizePhone(
        resolveFieldValue(attendee.phoneNumber) ||
        resolveFieldValue(responses.attendeePhoneNumber) ||
        resolveFieldValue(responses.phone) ||
        resolveFieldValue(responses.telefono)
    );
    const email = leadsState.normalizeEmail(
        resolveFieldValue(attendee.email) ||
        resolveFieldValue(responses.email) ||
        resolveFieldValue(raw.email)
    );
    const location = resolveFieldValue(raw.location) ||
        resolveFieldValue(responses.location) ||
        resolveFieldValue(responses.address) ||
        resolveFieldValue(responses.direccion);
    return {
        bookingId: raw.uid || raw.id || null,
        title: raw.title || 'Visita Técnica',
        startISO: raw.start || raw.startTime || null,
        endISO: raw.end || raw.endTime || null,
        status: raw.status || 'accepted',
        timeZone: raw.timeZone || attendee.timeZone || TIME_ZONE,
        location,
        name: attendee.name || responses.name || raw.name || 'Cliente',
        email,
        phone,
        calBooking: raw
    };
}

async function listUpcomingBookings({ now = Date.now(), config = getConfig() } = {}) {
    if (!config.calcomKey) return { ok: false, error: 'CALCOM_KEY_MISSING', data: [] };

    const afterStart = new Date(now - 60 * 60 * 1000).toISOString();
    const beforeEnd = new Date(now + 26 * 60 * 60 * 1000).toISOString();
    const all = [];
    let cursor = null;

    for (let page = 0; page < MAX_PAGES; page += 1) {
        const params = new URLSearchParams({
            status: 'upcoming',
            afterStart,
            beforeEnd,
            limit: '100'
        });
        if (cursor) params.set('cursor', cursor);

        let response;
        try {
            response = await fetchWithTimeout(`${CALCOM_API}/bookings?${params.toString()}`, {
                headers: {
                    Authorization: `Bearer ${config.calcomKey}`,
                    Accept: 'application/json',
                    'cal-api-version': config.bookingsVersion
                }
            });
        } catch (error) {
            return { ok: false, error: error.name === 'AbortError' ? 'TIMEOUT' : error.message, data: all };
        }

        if (!response.ok) {
            return { ok: false, error: `HTTP_${response.status}`, data: all };
        }

        const json = await response.json().catch(() => null);
        const data = (json && json.data) || [];
        all.push(...data);
        cursor = json && json.pagination ? json.pagination.nextCursor : null;
        if (!cursor || data.length === 0) break;
    }

    return { ok: true, data: all };
}

async function cancelBooking(bookingId, reason, { config = getConfig() } = {}) {
    if (!bookingId) return { ok: false, error: 'MISSING_BOOKING_ID' };

    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const response = await fetchWithTimeout(`${CALCOM_API}/bookings/${encodeURIComponent(bookingId)}/cancel`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${config.calcomKey}`,
                    'Content-Type': 'application/json',
                    'cal-api-version': config.cancelVersion
                },
                body: JSON.stringify({ cancellationReason: reason })
            });
            const body = await response.json().catch(() => null);
            if (response.ok) return { ok: true, status: response.status, data: body };
            if (response.status >= 500 && attempt === 0) {
                await new Promise((resolve) => setTimeout(resolve, 300));
                continue;
            }
            return { ok: false, status: response.status, error: body };
        } catch (error) {
            if (attempt === 0) {
                await new Promise((resolve) => setTimeout(resolve, 300));
                continue;
            }
            return { ok: false, error: error.name === 'AbortError' ? 'TIMEOUT' : error.message };
        }
    }
    return { ok: false, error: 'CANCEL_FAILED' };
}

function zonedParts(date, timeZone = TIME_ZONE) {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
    const parts = formatter.formatToParts(date);
    const map = {};
    for (const part of parts) {
        if (part.type !== 'literal') map[part.type] = Number(part.value);
    }
    return map;
}

function timeZoneOffsetMs(date, timeZone = TIME_ZONE) {
    const p = zonedParts(date, timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
}

function zonedTimeToUtc({ year, month, day, hour, minute }, timeZone = TIME_ZONE) {
    const wallClock = Date.UTC(year, month - 1, day, hour, minute, 0);
    let guess = wallClock;
    for (let i = 0; i < 2; i += 1) {
        const offset = timeZoneOffsetMs(new Date(guess), timeZone);
        guess = wallClock - offset;
    }
    return new Date(guess);
}

/**
 * Corte de anulación (EARS-041-46):
 * - inicio antes de las 12:00 local -> 19:30 del día anterior
 * - inicio a las 12:00 o después -> start - 4h
 */
function cutoffFor(startISO, timeZone = TIME_ZONE) {
    const start = new Date(startISO);
    if (Number.isNaN(start.getTime())) return new Date(NaN);
    const local = zonedParts(start, timeZone);
    if (local.hour < 12) {
        const previousDay = new Date(Date.UTC(local.year, local.month - 1, local.day - 1));
        return zonedTimeToUtc({
            year: previousDay.getUTCFullYear(),
            month: previousDay.getUTCMonth() + 1,
            day: previousDay.getUTCDate(),
            hour: 19,
            minute: 30
        }, timeZone);
    }
    return new Date(start.getTime() - 4 * 60 * 60 * 1000);
}

function isWithinWindow(now = Date.now(), timeZone = TIME_ZONE, startHour = 9, endHour = 20) {
    const local = zonedParts(new Date(now), timeZone);
    const minutes = local.hour * 60 + local.minute;
    return minutes >= startHour * 60 && minutes < endHour * 60;
}

function cutoffLabelFor(startISO) {
    const local = zonedParts(new Date(startISO));
    return local.hour < 12 ? '19:30 del día anterior (visita antes de las 12:00)' : '4 horas antes (visita desde las 12:00)';
}

function leadKey(lead = {}) {
    return lead.bookingId || lead.phone || lead.email || '';
}

function buildCandidates(bookings, records, now) {
    const leads = (records || [])
        .map((record) => record.data)
        .filter((lead) => lead && ['VISITA_AGENDADA', 'VISITA_CONFIRMADA', 'VISITA_ANULADA'].includes(lead.estado));

    const byId = new Map();
    const byPhone = new Map();
    const byEmail = new Map();
    for (const lead of leads) {
        if (lead.bookingId) byId.set(lead.bookingId, lead);
        if (lead.phone) byPhone.set(leadsState.normalizePhone(lead.phone), lead);
        if (lead.email) byEmail.set(leadsState.normalizeEmail(lead.email), lead);
    }

    const candidates = [];
    const used = new Set();
    for (const raw of bookings) {
        const booking = normalizeCalBooking(raw);
        const lead = (booking.bookingId && byId.get(booking.bookingId)) ||
            (booking.phone && byPhone.get(booking.phone)) ||
            (booking.email && byEmail.get(booking.email)) ||
            null;
        if (lead) used.add(leadKey(lead));
        candidates.push({
            ...booking,
            lead,
            startISO: booking.startISO || (lead && lead.bookingStartISO) || null,
            location: booking.location || (lead && lead.bookingLocation) || ''
        });
    }

    for (const lead of leads) {
        if (used.has(leadKey(lead))) continue;
        if (!lead.bookingStartISO) continue;
        const startMs = new Date(lead.bookingStartISO).getTime();
        if (Number.isNaN(startMs)) continue;
        if (startMs < now - 60 * 60 * 1000 || startMs > now + 26 * 60 * 60 * 1000) continue;
        candidates.push({
            bookingId: lead.bookingId,
            title: lead.bookingTitle || 'Visita Técnica',
            startISO: lead.bookingStartISO,
            endISO: lead.bookingEndISO || null,
            status: lead.bookingStatus || 'accepted',
            timeZone: lead.bookingTimeZone || TIME_ZONE,
            location: lead.bookingLocation || '',
            name: lead.name || 'Cliente',
            email: lead.email || '',
            phone: lead.phone || '',
            lead,
            calBooking: null
        });
    }

    return candidates;
}

async function persistLead(lead, patch, state = leadsState) {
    const next = {
        ...lead,
        ...patch,
        estado: (patch && patch.estado) || lead.estado || 'VISITA_AGENDADA'
    };
    if (next.phone) {
        const saved = state.setLeadState(next.phone, next);
        await state.flushLeadState(next.phone);
        return saved || state.getLeadState(next.phone) || next;
    }
    if (next.email) {
        const saved = state.setEmailLeadState(next.email, next);
        await state.flushLeadState(next.email);
        return saved || next;
    }
    return next;
}

async function ensureLead(candidate, state = leadsState) {
    if (candidate.lead) {
        return {
            ...candidate.lead,
            name: candidate.lead.name || candidate.name || 'Cliente',
            email: candidate.lead.email || candidate.email || '',
            phone: candidate.lead.phone || candidate.phone || '',
            bookingId: candidate.lead.bookingId || candidate.bookingId || null,
            bookingTitle: candidate.lead.bookingTitle || candidate.title || 'Visita Técnica',
            bookingStartISO: candidate.startISO || candidate.lead.bookingStartISO || null,
            bookingEndISO: candidate.endISO || candidate.lead.bookingEndISO || null,
            bookingTimeZone: candidate.timeZone || candidate.lead.bookingTimeZone || TIME_ZONE,
            bookingLocation: candidate.location || candidate.lead.bookingLocation || '',
            bookingStatus: candidate.status || candidate.lead.bookingStatus || 'accepted'
        };
    }
    const base = {
        name: candidate.name,
        email: candidate.email,
        phone: candidate.phone,
        estado: 'VISITA_AGENDADA',
        hasQuoted: true,
        bookingId: candidate.bookingId,
        bookingTitle: candidate.title,
        bookingDate: formatVisitDate(candidate.startISO),
        bookingStartISO: candidate.startISO,
        bookingEndISO: candidate.endISO,
        bookingTimeZone: candidate.timeZone,
        bookingLocation: candidate.location,
        bookingStatus: candidate.status,
        visitSource: 'calcom_api'
    };
    if (candidate.phone) {
        const lead = state.setLeadState(candidate.phone, base);
        await state.flushLeadState(candidate.phone);
        return lead;
    }
    if (candidate.email) {
        const lead = state.setEmailLeadState(candidate.email, base);
        await state.flushLeadState(candidate.email);
        return lead;
    }
    return null;
}

async function markManualFollowUp({ lead, now, mail, state = leadsState }) {
    if (lead.visitManualFollowUpNotifiedAt && (now - lead.visitManualFollowUpNotifiedAt) < 24 * 60 * 60 * 1000) {
        return lead;
    }
    const updated = await persistLead(lead, {
        visitManualFollowUpRequired: true,
        visitManualFollowUpNotifiedAt: now,
        visitLastActionAt: now
    }, state);
    await mail.sendVisitEmail('manual_followup_admin', { lead: updated });
    return updated;
}

async function processCandidate(candidate, { now, config, deps, state } = {}) {
    const mail = deps.notifications || notifications;
    const meta = deps.metaClient || metaClient;
    const calcom = deps.calcom || { cancel: cancelBooking };
    const lead = await ensureLead(candidate, state);
    if (!lead) return { action: 'skipped', reason: 'uncontactable' };

    if (candidate.status === 'cancelled' || lead.estado === 'VISITA_ANULADA') {
        if (lead.estado !== 'VISITA_ANULADA') {
            await persistLead(lead, { estado: 'VISITA_ANULADA', bookingStatus: 'cancelled', visitLastActionAt: now }, state);
        }
        return { action: 'skipped', reason: 'cancelled' };
    }

    if (lead.visitConfirmedAt || lead.estado === 'VISITA_CONFIRMADA') {
        return { action: 'skipped', reason: 'confirmed' };
    }

    const startMs = new Date(candidate.startISO || lead.bookingStartISO).getTime();
    if (Number.isNaN(startMs)) return { action: 'skipped', reason: 'invalid_start' };
    if (startMs <= now) return { action: 'skipped', reason: 'past' };

    const cutoff = cutoffFor(candidate.startISO || lead.bookingStartISO);
    const phone = leadsState.normalizePhone(lead.phone || candidate.phone || '');
    const address = lead.bookingLocation || candidate.location || getVisitAddress(lead);

    if (now >= cutoff.getTime()) {
        if (!config.autocancelEnabled) return { action: 'skipped', reason: 'autocancel_disabled' };
        if (lead.visitSkipAutoCancel) return { action: 'skipped', reason: 'autocancel_exempt' };
        if (!phone) {
            await markManualFollowUp({ lead, now, mail, state });
            return { action: 'skipped', reason: 'no_phone' };
        }

        await persistLead(lead, { visitCancellationAttemptedAt: now, visitLastActionAt: now }, state);
        const reason = 'Anulación automática: visita no confirmada antes del corte (Spec 041)';
        const cancel = await calcom.cancel(candidate.bookingId || lead.bookingId, reason, { config });
        if (!cancel || !cancel.ok) {
            if (!lead.visitCancelFailedNotifiedAt || (now - lead.visitCancelFailedNotifiedAt) > 60 * 60 * 1000) {
                await persistLead(lead, { visitCancelFailedNotifiedAt: now }, state);
                await mail.sendVisitEmail('cancel_failed_admin', {
                    lead,
                    extras: { error: String(cancel && (cancel.error || cancel.status) || 'sin detalle') }
                });
            }
            return { action: 'error', reason: 'cancel_failed' };
        }

        const cancelled = await persistLead(lead, {
            estado: 'VISITA_ANULADA',
            bookingStatus: 'cancelled',
            visitAutoCancelledAt: now,
            visitCancellationReason: reason,
            visitCancellationAttemptedAt: now,
            awaitingConfirmation: false,
            visitLastActionAt: now
        }, state);

        const rescheduleUrl = buildRescheduleUrl(candidate.bookingId || lead.bookingId, config.bookingUrl);
        const template = await meta.sendWhatsAppTemplate({
            to: phone,
            templateName: config.templateCancel,
            languageCode: config.templateLang,
            bodyParams: [cancelled.name || 'Cliente', formatVisitDate(candidate.startISO || lead.bookingStartISO), rescheduleUrl]
        });

        const email = await mail.sendVisitEmail('auto_cancelled_admin', {
            lead: cancelled,
            extras: { cutoffLabel: cutoffLabelFor(candidate.startISO || lead.bookingStartISO), rescheduleUrl }
        });

        await persistLead(cancelled, {
            visitCancellationTemplateSentAt: template.success ? now : null,
            visitCancellationNotifiedAt: email.success ? now : null
        }, state);

        return {
            action: template.success ? 'cancelled' : 'cancelled_template_failed',
            bookingId: candidate.bookingId || lead.bookingId
        };
    }

    const msUntil = startMs - now;
    if (msUntil > 24 * 60 * 60 * 1000) {
        return { action: 'skipped', reason: 'not_due' };
    }

    if (lead.visitReminder24SentAt) return { action: 'skipped', reason: 'already_reminded' };
    if (lead.visitReminder24AttemptedAt && (now - lead.visitReminder24AttemptedAt) < 15 * 60 * 1000) {
        return { action: 'skipped', reason: 'in_flight' };
    }
    if (!phone) {
        await markManualFollowUp({ lead, now, mail, state });
        return { action: 'skipped', reason: 'no_phone' };
    }

    const attempted = await persistLead(lead, { visitReminder24AttemptedAt: now, visitLastActionAt: now }, state);
    const template = await meta.sendWhatsAppTemplate({
        to: phone,
        templateName: config.templateConfirm,
        languageCode: config.templateLang,
        bodyParams: [lead.name || 'Cliente', formatVisitDate(candidate.startISO || lead.bookingStartISO), address || 'dirección por confirmar']
    });

    if (template.success) {
        await persistLead(attempted, {
            visitReminder24SentAt: now,
            visitReminder24Template: config.templateConfirm,
            visitReminder24AttemptedAt: null,
            awaitingConfirmation: true,
            visitLastActionAt: now
        }, state);
        return { action: 'reminded', bookingId: candidate.bookingId || lead.bookingId };
    }

    await persistLead(attempted, {
        visitReminder24AttemptedAt: null,
        visitReminder24Failures: (lead.visitReminder24Failures || 0) + 1,
        visitLastActionAt: now
    }, state);
    return { action: 'error', reason: 'template_failed' };
}

async function runVisitReminderCycle({ now = Date.now(), force = false, deps = {}, config: configOverrides = {} } = {}) {
    const startedAt = Date.now();
    const config = getConfig(configOverrides);
    const state = deps.leadsState || leadsState;

    if (!config.remindersEnabled) {
        return { success: true, disabled: true, reminders: [], cancellations: [], skipped: [], errors: [], durationMs: 0 };
    }
    if (!force && !isWithinWindow(now)) {
        return {
            success: true,
            skippedReason: 'outside_window',
            window: '09:00-20:00 America/Santiago',
            reminders: [],
            cancellations: [],
            skipped: [],
            errors: [],
            durationMs: Date.now() - startedAt
        };
    }

    const calResult = await (deps.calcom && deps.calcom.listUpcoming
        ? deps.calcom.listUpcoming({ now, config })
        : listUpcomingBookings({ now, config }));

    const records = await state.scanAllLeadRecords();
    const bookings = (calResult && calResult.ok && calResult.data) || [];
    const degraded = !(calResult && calResult.ok);
    if (degraded && records.length === 0) {
        return {
            success: false,
            code: 'NO_SOURCES',
            error: calResult && calResult.error ? calResult.error : 'CALCOM_UNAVAILABLE',
            degraded: true,
            reminders: [],
            cancellations: [],
            skipped: [],
            errors: [],
            durationMs: Date.now() - startedAt
        };
    }

    const candidates = buildCandidates(bookings, records, now);
    const reminders = [];
    const cancellations = [];
    const errors = [];
    const skippedCounts = new Map();
    let processed = 0;
    let hasMore = false;

    for (const candidate of candidates) {
        if (processed >= MAX_ACTIONS || (Date.now() - startedAt) > BUDGET_MS) {
            hasMore = true;
            break;
        }
        if (!candidate.startISO) {
            skippedCounts.set('invalid_start', (skippedCounts.get('invalid_start') || 0) + 1);
            continue;
        }
        processed += 1;
        try {
            const result = await processCandidate(candidate, { now, config, deps, state });
            if (result.action === 'reminded') reminders.push({ bookingId: result.bookingId, status: 'sent' });
            else if (result.action === 'cancelled') cancellations.push({ bookingId: result.bookingId, status: 'cancelled' });
            else if (result.action === 'error') errors.push({ bookingId: candidate.bookingId, stage: result.reason, code: result.reason });
            else if (result.reason) skippedCounts.set(result.reason, (skippedCounts.get(result.reason) || 0) + 1);
        } catch (error) {
            errors.push({ bookingId: candidate.bookingId || null, stage: 'process', code: 'EXCEPTION' });
            console.error('❌ [VISIT REMINDERS] Error procesando reserva:', error.message);
        }
    }

    return {
        success: true,
        window: force ? 'forced' : '09:00-20:00 America/Santiago',
        scanned: bookings.length,
        candidates: candidates.length,
        reminders,
        cancellations,
        skipped: [...skippedCounts.entries()].map(([reason, count]) => ({ reason, count })),
        errors,
        degraded,
        hasMore,
        disabled: false,
        durationMs: Date.now() - startedAt
    };
}

module.exports = {
    getConfig,
    listUpcomingBookings,
    cancelBooking,
    normalizeCalBooking,
    buildCandidates,
    cutoffFor,
    isWithinWindow,
    zonedTimeToUtc,
    runVisitReminderCycle,
    MAX_ACTIONS,
    BUDGET_MS
};

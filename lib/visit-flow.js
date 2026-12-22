/**
 * lib/visit-flow.js
 * Comandos de visita de la Spec 041: confirmar, corregir datos y reagendar.
 * Se ejecuta desde api/webhooks/whatsapp.js antes del silencio IA y del SDR.
 */

const leadsState = require('./leads-state');
const metaClient = require('./meta-client');
const notifications = require('./visit-notifications');
const {
    formatVisitDate,
    buildRescheduleUrl,
    getVisitAddress,
    hasActiveBooking
} = require('./visit-utils');

const DIRECTOR_PHONE = '+56 9 7909 2027';

function firstName(lead) {
    return String((lead && lead.name) || 'Cliente').split(' ')[0];
}

function noActiveVisitMessage() {
    return 'No encontramos una visita activa asociada a este número. Si necesitas ayuda para agendar o corregir tus datos, responde a este mensaje y te contactamos.';
}

async function confirmVisit({ lead, from, via = 'text', phoneNumberId = null }) {
    if (!hasActiveBooking(lead)) {
        await metaClient.sendWhatsAppMessage(from, noActiveVisitMessage(), phoneNumberId);
        return { handled: true, action: 'confirm_invalid' };
    }

    const now = Date.now();
    const alreadyConfirmed = Boolean(lead.visitConfirmedAt) && (now - lead.visitConfirmedAt) < 10 * 60 * 1000;
    if (alreadyConfirmed) {
        const ack = `Tu visita ya está confirmada para el *${formatVisitDate(lead.bookingStartISO)}*. Si necesitas cambiar algo, responde "Corregir datos" o "Reagendar".`;
        await metaClient.sendWhatsAppMessage(from, ack, phoneNumberId);
        return { handled: true, action: 'confirm_duplicate' };
    }

    const updated = leadsState.updateLeadState(lead.phone || from, 'VISITA_CONFIRMADA', {
        visitConfirmedAt: now,
        visitConfirmedVia: via,
        awaitingConfirmation: false,
        awaitingVisitCorrection: false,
        visitManualFollowUpRequired: false,
        visitLastActionAt: now
    });
    await leadsState.flushLeadState(lead.phone || from);

    const leadEmail = (updated || lead)?.email;
    if (leadEmail) {
        await leadsState.syncEmailLeadByEmail(leadEmail, {
            estado: 'VISITA_CONFIRMADA',
            visitConfirmedAt: now,
            visitConfirmedVia: via,
            awaitingConfirmation: false,
            awaitingVisitCorrection: false,
            visitManualFollowUpRequired: false,
            visitLastActionAt: now
        });
    }

    const address = getVisitAddress(updated || lead) || 'dirección por confirmar';
    const reply = `¡Gracias, ${firstName(lead)}! Tu visita técnica quedó *confirmada* para el *${formatVisitDate(lead.bookingStartISO)}* en *${address}*.

Raimundo, quien se encargará de tu visita técnica, te llamará desde el *${DIRECTOR_PHONE}* para coordinar la llegada y el acceso al lugar. Cuando vaya en camino, te avisaremos cuando esté cerca del lugar por este mismo canal.

Si necesitas cambiar algo, responde "Corregir datos" o "Reagendar".`;
    await metaClient.sendWhatsAppMessage(from, reply, phoneNumberId);

    const email = await notifications.sendVisitEmail('confirmed', { lead: updated || lead });
    leadsState.updateLeadState(lead.phone || from, 'VISITA_CONFIRMADA', {
        visitConfirmationNotifiedAt: email.success ? now : null,
        visitConfirmationEmailStatus: email.success ? 'sent' : (email.error || 'failed')
    });
    await leadsState.flushLeadState(lead.phone || from);

    return { handled: true, action: 'confirmed', emailSent: email.success };
}

async function requestCorrection({ lead, from, phoneNumberId = null }) {
    if (!hasActiveBooking(lead)) {
        await metaClient.sendWhatsAppMessage(from, noActiveVisitMessage(), phoneNumberId);
        return { handled: true, action: 'correction_invalid' };
    }

    const now = Date.now();
    const updated = leadsState.updateLeadState(lead.phone || from, lead.estado || 'VISITA_AGENDADA', {
        awaitingVisitCorrection: true,
        visitCorrectionRequestedAt: now,
        visitLastActionAt: now
    });
    await leadsState.flushLeadState(lead.phone || from);

    const reply = `Entendido, ${firstName(lead)}. ¿Qué dato necesitas corregir: fecha/hora, dirección o tus datos de contacto? Escríbelo en un solo mensaje y lo revisamos.`;
    await metaClient.sendWhatsAppMessage(from, reply, phoneNumberId);
    await notifications.sendVisitEmail('correction_requested', { lead: updated || lead });

    return { handled: true, action: 'correction_requested' };
}

async function captureCorrection({ lead, text, from, phoneNumberId = null }) {
    const cleanText = String(text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 500);
    if (!cleanText) return { handled: true, action: 'correction_empty' };

    const now = Date.now();
    const updated = leadsState.updateLeadState(lead.phone || from, lead.estado || 'VISITA_AGENDADA', {
        visitCorrectionText: cleanText,
        visitCorrectionReceivedAt: now,
        awaitingVisitCorrection: false,
        visitLastActionAt: now
    });
    await leadsState.flushLeadState(lead.phone || from);

    const reply = 'Recibido. Nuestro equipo revisará la corrección y te confirmará por este canal.';
    await metaClient.sendWhatsAppMessage(from, reply, phoneNumberId);
    await notifications.sendVisitEmail('correction_received', {
        lead: updated || lead,
        extras: { correctionText: cleanText }
    });

    return { handled: true, action: 'correction_received' };
}

async function requestReschedule({ lead, from, phoneNumberId = null }) {
    if (!hasActiveBooking(lead)) {
        await metaClient.sendWhatsAppMessage(from, noActiveVisitMessage(), phoneNumberId);
        return { handled: true, action: 'reschedule_invalid' };
    }

    const now = Date.now();
    const url = buildRescheduleUrl(lead.bookingId);
    const updated = leadsState.updateLeadState(lead.phone || from, lead.estado || 'VISITA_AGENDADA', {
        visitRescheduleRequestedAt: now,
        visitLastActionAt: now
    });
    await leadsState.flushLeadState(lead.phone || from);

    const reply = `Para reagendar tu visita, usa este enlace oficial de Cal.com:

${url}

Al elegir una nueva fecha, el bloque anterior se libera automáticamente.`;
    await metaClient.sendWhatsAppMessage(from, reply, phoneNumberId);
    await notifications.sendVisitEmail('reschedule_requested', {
        lead: updated || lead,
        extras: { rescheduleUrl: url }
    });

    return { handled: true, action: 'reschedule_requested', rescheduleUrl: url };
}

async function handleVisitCommand({ command, lead, from, via = 'text', phoneNumberId = null }) {
    switch (command) {
        case 'CONFIRMAR_VISITA':
            return confirmVisit({ lead, from, via, phoneNumberId });
        case 'CORREGIR_DATOS':
            return requestCorrection({ lead, from, phoneNumberId });
        case 'REAGENDAR':
            return requestReschedule({ lead, from, phoneNumberId });
        default:
            return { handled: false, action: 'unknown' };
    }
}

module.exports = {
    DIRECTOR_PHONE,
    confirmVisit,
    requestCorrection,
    captureCorrection,
    requestReschedule,
    handleVisitCommand
};

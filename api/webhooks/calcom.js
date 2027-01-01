/**
 * api/webhooks/calcom.js
 * 
 * Webhook Oficial de Cal.com para Constructora Cuatropuntas SpA.
 * Procesa el evento BOOKING_CREATED, transiciona el estado del lead a VISITA_AGENDADA
 * (silenciando la IA), entrega el contacto del Director Técnico (+56 9 7909 2027)
 * y emite una alerta interna prioritaria.
 */

const crypto = require('crypto');
const leadsState = require('../../lib/leads-state');
const metaClient = require('../../lib/meta-client');
const { markBrevoLeadState } = require('../../lib/brevo-client');

/**
 * Valida la firma HMAC sha256 de Cal.com si el secreto está configurado
 */
function verifyCalSignature(req, secret) {
    if (!secret) return true;
    const signature = req.headers ? req.headers['x-cal-signature-256'] : null;
    if (!signature) return false;

    try {
        const bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        const expectedSignature = crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');
        return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
    } catch (e) {
        return false;
    }
}

function resolveFieldValue(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'object') return String(value.optionValue || value.value || value.address || '').trim();
    return String(value).trim();
}

function resolveBookingLocation(payload = {}) {
    const raw = resolveFieldValue(payload.location);
    if (raw) return raw;
    const responses = payload.responses || {};
    return resolveFieldValue(responses.location) || resolveFieldValue(responses.address) || resolveFieldValue(responses.direccion);
}

function resetVisitFlags() {
    return {
        visitConfirmedAt: null,
        visitConfirmedVia: '',
        visitConfirmationNotifiedAt: null,
        visitConfirmationEmailStatus: '',
        awaitingConfirmation: false,
        visitReminder24AttemptedAt: null,
        visitReminder24SentAt: null,
        visitReminder24Template: '',
        visitReminder24Failures: 0,
        awaitingVisitCorrection: false,
        visitCorrectionRequestedAt: null,
        visitCorrectionText: '',
        visitCorrectionReceivedAt: null,
        visitCorrectionNotifiedAt: null,
        visitRescheduleRequestedAt: null,
        visitRescheduleNotifiedAt: null,
        visitCancellationAttemptedAt: null,
        visitAutoCancelledAt: null,
        visitCancellationReason: '',
        visitCancellationTemplateSentAt: null,
        visitCancellationNotifiedAt: null,
        visitCancelFailedNotifiedAt: null,
        visitManualFollowUpRequired: false,
        visitManualFollowUpNotifiedAt: null,
        visitLastActionAt: null
    };
}

async function findLeadForBooking(payload = {}) {
    const bookingId = payload.uid || payload.id || null;
    if (bookingId) {
        const byBooking = await leadsState.findLeadByBookingId(bookingId);
        if (byBooking) return byBooking;
    }
    const attendee = (payload.attendees || [])[0] || {};
    const email = leadsState.normalizeEmail(attendee.email || payload.email || '');
    const phone = leadsState.normalizePhone(
        resolveFieldValue((payload.responses || {}).phone) ||
        resolveFieldValue((payload.responses || {}).telefono) ||
        attendee.phoneNumber ||
        ''
    );
    if (phone) {
        await leadsState.hydrateLeadState(phone, { bypassCache: true });
        const lead = leadsState.getLeadState(phone);
        if (lead) return lead;
    }
    if (email) return leadsState.findLeadByPhoneOrEmail(email);
    return null;
}

module.exports = async (req, res) => {
    // Cabeceras CORS
    if (res.setHeader) {
        res.setHeader('Access-Control-Allow-Credentials', true);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-cal-signature-256');
    }

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method === 'GET') {
        return res.status(200).send('Cal.com Webhook Endpoint Active');
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    // Verificación de firma criptográfica
    const calSecret = process.env.CAL_WEBHOOK_SECRET;
    if (calSecret && !verifyCalSignature(req, calSecret)) {
        console.error('❌ [CALCOM WEBHOOK] Firma HMAC inválida');
        return res.status(401).json({ error: 'Unauthorized: Invalid signature' });
    }

    try {
        let body = req.body;
        if (typeof body === 'string') {
            try { body = JSON.parse(body); } catch (e) {}
        } else if (Buffer.isBuffer(body)) {
            try { body = JSON.parse(body.toString('utf-8')); } catch (e) {}
        }

        const triggerEvent = body.triggerEvent || body.type;
        const payload = body.payload || body;

        console.log(`📩 [CALCOM WEBHOOK] Evento recibido: ${triggerEvent}`);

        if (triggerEvent === 'BOOKING_CANCELLED' || triggerEvent === 'booking.cancelled') {
            const cancelledLead = await findLeadForBooking(payload);
            if (cancelledLead) {
                const rawPhone = cancelledLead.phone && !String(cancelledLead.phone).includes('@')
                    ? leadsState.normalizePhone(cancelledLead.phone)
                    : '';
                const lookupKey = rawPhone || cancelledLead.email;
                const freshLead = (lookupKey ? await leadsState.hydrateLeadState(lookupKey, { bypassCache: true }) : null) || cancelledLead;
                const nextLead = {
                    ...freshLead,
                    estado: 'VISITA_ANULADA',
                    bookingStatus: 'cancelled',
                    visitConfirmedAt: null,
                    awaitingConfirmation: false,
                    awaitingVisitCorrection: false,
                    visitLastActionAt: Date.now(),
                    visitCancellationReason: (freshLead.visitAutoCancelledAt && freshLead.visitCancellationReason)
                        ? freshLead.visitCancellationReason
                        : 'BOOKING_CANCELLED'
                };
                const targetPhone = freshLead.phone && !String(freshLead.phone).includes('@')
                    ? leadsState.normalizePhone(freshLead.phone)
                    : rawPhone;
                if (targetPhone) {
                    leadsState.setLeadState(targetPhone, nextLead);
                    await leadsState.flushLeadState(targetPhone);
                    if (freshLead.email) {
                        await leadsState.syncEmailLeadByEmail(freshLead.email, {
                            estado: 'VISITA_ANULADA',
                            bookingStatus: 'cancelled',
                            visitConfirmedAt: null,
                            awaitingConfirmation: false,
                            awaitingVisitCorrection: false,
                            visitLastActionAt: nextLead.visitLastActionAt,
                            visitCancellationReason: nextLead.visitCancellationReason
                        });
                    }
                } else if (freshLead.email) {
                    await leadsState.persistEmailLead(freshLead.email, nextLead);
                }
            }
            return res.status(200).json({ success: true, message: 'Reserva cancelada sincronizada' });
        }

        const isCreated = triggerEvent === 'BOOKING_CREATED' || triggerEvent === 'booking.created';
        const isRescheduled = triggerEvent === 'BOOKING_RESCHEDULED' || triggerEvent === 'booking.rescheduled';

        if (isCreated || isRescheduled) {
            const title = payload.title || 'Evaluación Técnica de Factibilidad en Terreno';
            const startTime = payload.startTime ? new Date(payload.startTime) : new Date();

            const formattedDate = startTime.toLocaleString('es-CL', {
                timeZone: 'America/Santiago',
                dateStyle: 'full',
                timeStyle: 'short'
            });

            const attendees = payload.attendees || [];
            const primaryAttendee = attendees[0] || {};
            const clientName = primaryAttendee.name || payload.name || 'Cliente';
            const rawClientEmail = primaryAttendee.email || payload.email || '';
            const clientEmail = leadsState.normalizeEmail(rawClientEmail);

            const responses = payload.responses || {};
            const rawClientPhone =
                resolveFieldValue(responses.phone) ||
                resolveFieldValue(responses.telefono) ||
                resolveFieldValue(responses.attendeePhoneNumber) ||
                resolveFieldValue(primaryAttendee.phoneNumber) ||
                '';
            const normalizedPhone = leadsState.normalizePhone(rawClientPhone);

            // 1. Hidratar desde KV ambos identificadores y transicionar el lead en la Máquina de Estados
            const targetPhone = normalizedPhone || rawClientPhone;
            if (targetPhone) {
                await leadsState.hydrateLeadState(targetPhone, { bypassCache: true });
            }
            if (clientEmail) {
                await leadsState.hydrateLeadState(clientEmail, { bypassCache: true });
            }

            const existingPhoneLead = targetPhone ? leadsState.getLeadState(targetPhone) : null;
            const existingEmailLead = clientEmail ? leadsState.findLeadByPhoneOrEmail(clientEmail) : null;
            const existingLead = existingPhoneLead || existingEmailLead;

            const bookingPatch = {
                bookingTitle: title,
                bookingDate: formattedDate,
                bookingId: payload.uid || payload.id || null,
                bookingStartISO: payload.startTime || payload.start || null,
                bookingEndISO: payload.endTime || payload.end || null,
                bookingTimeZone: payload.timeZone || primaryAttendee.timeZone || 'America/Santiago',
                bookingLocation: resolveBookingLocation({ ...payload, attendees, responses }),
                bookingStatus: isRescheduled ? 'accepted' : (payload.status || 'accepted'),
                visitSource: 'calcom_webhook',
                ...resetVisitFlags()
            };
            if (clientEmail) {
                bookingPatch.email = clientEmail;
            }

            if (targetPhone) {
                if (existingPhoneLead) {
                    leadsState.updateLeadState(existingPhoneLead.phone, 'VISITA_AGENDADA', bookingPatch);
                } else {
                    leadsState.setLeadState(targetPhone, {
                        name: clientName,
                        email: clientEmail,
                        estado: 'VISITA_AGENDADA',
                        hasQuoted: true,
                        ...bookingPatch
                    });
                }
                await leadsState.flushLeadState(targetPhone);
                console.log(`✅ [CALCOM WEBHOOK] Lead ${targetPhone} transicionado a VISITA_AGENDADA (IA Silenciada)`);
            }

            if (clientEmail) {
                const syncedEmailLead = await leadsState.syncEmailLeadByEmail(clientEmail, {
                    estado: 'VISITA_AGENDADA',
                    ...bookingPatch
                });
                if (!targetPhone && !syncedEmailLead) {
                    await leadsState.persistEmailLead(clientEmail, {
                        name: clientName,
                        estado: 'VISITA_AGENDADA',
                        ...bookingPatch
                    });
                }
                if (!targetPhone) {
                    console.log(`✅ [CALCOM WEBHOOK] Lead email ${clientEmail} transicionado a VISITA_AGENDADA (IA Silenciada)`);
                }
                await markBrevoLeadState(clientEmail, 'VISITA_AGENDADA').catch(() => {});
            }

            // 2. Enviar Confirmación por WhatsApp al Cliente Formalizando al Director Técnico (+56 9 7909 2027)
            const recipientPhone = normalizedPhone || (existingLead ? existingLead.phone : null);
            if (isCreated && recipientPhone) {
                const clientMessage = `Estimado(a) *${clientName}*,

Confirmamos que tu cita para "*${title}*" con Constructora Cuatropuntas ha sido agendada para el *${formattedDate}*.

Para coordinar detalles de acceso, portones o la llegada a tu propiedad el día de la visita, te dejamos el número directo de nuestro *Director Técnico*:
📞 *+56 9 7909 2027*

A partir de este momento, nuestro equipo humano toma el control directo de tu requerimiento. ¡Saludos cordiales!`;

                await metaClient.sendWhatsAppMessage(recipientPhone, clientMessage);
            }

            // 3. Enviar Alerta Interna al Director Técnico (+56 9 7909 2027)
            if (isCreated) {
                const adminPhone = '56979092027';
                const adminMessage = `*NUEVA REUNIÓN AGENDADA EN CAL.COM*

*Cliente*: ${clientName}
*Teléfono*: ${recipientPhone || 'No registrado'}
*Email*: ${clientEmail || 'No registrado'}
*Fecha y Hora*: ${formattedDate}
*Motivo*: ${title}
*Proyecto*: ${existingLead ? `${existingLead.tipo} (${existingLead.areaNum} m²)` : 'No asociado a cotización web preexistente'}

El asistente IA ha sido silenciado para este cliente y se le entregó tu número de contacto directo.`;

                await metaClient.sendWhatsAppMessage(adminPhone, adminMessage);
            }

            return res.status(200).json({
                success: true,
                message: isRescheduled ? 'Reserva reagendada y datos sincronizados' : 'Visita agendada, contacto entregado y bot silenciado'
            });
        }

        return res.status(200).json({ success: true, message: 'Evento recibido sin acción requerida' });
    } catch (error) {
        console.error('❌ [CALCOM WEBHOOK] Error procesando evento:', error);
        return res.status(500).json({ error: 'Error procesando webhook de Cal.com' });
    }
};

/**
 * lib/visit-notifications.js
 * Correos HTML de la Spec 041 (confirmación, corrección, reagenda y anulación).
 * Todo valor dinámico se escapa; el transporte reutiliza Zoho SMTP.
 */

const nodemailer = require('nodemailer');
const { escapeHtml } = require('./drive-storage');
const { formatVisitDate, formatVisitDateShort, buildRescheduleUrl, getVisitAddress } = require('./visit-utils');

const DEFAULT_RECIPIENT = 'contacto@cuatropuntas.com';

function getVisitRecipient() {
    return String(process.env.VISIT_ALERT_EMAIL || process.env.ADMIN_EMAIL || DEFAULT_RECIPIENT).trim();
}

function normalizePhoneDigits(phone) {
    return String(phone || '').replace(/\D/g, '');
}

function buttonHtml(href, label, secondary = false) {
    const bg = secondary ? '#0E1A24' : '#00B4F0';
    const fg = secondary ? '#FFFFFF' : '#05080B';
    return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:6px 8px 6px 0;padding:12px 18px;border-radius:8px;background:${bg};color:${fg};text-decoration:none;font-weight:600;font-size:14px;">${escapeHtml(label)}</a>`;
}

function buildLeadRows(lead) {
    const rows = [
        ['Nombre', lead.name || 'No registrado'],
        ['Teléfono', lead.phone || 'No registrado'],
        ['Email', lead.email || 'No registrado'],
        ['Comuna', lead.comunaHuman || lead.comuna || 'No registrada'],
        ['Proyecto', lead.tipo || 'No especificado'],
        ['Materialidad', lead.sistemaComercial || lead.sistema || 'No especificada'],
        ['Superficie', lead.areaNum ? `${lead.areaNum} m²` : 'No especificada'],
        ['Rango UF', lead.minUF ? `${lead.minUF} – ${lead.maxUF || lead.minUF} UF` : 'No calculado'],
        ['Notas', String(lead.notas || '').slice(0, 300) || '—']
    ];
    return rows.map(([label, value]) =>
        `<tr><td style="padding:6px 10px;color:rgba(14,26,36,0.72);font-size:13px;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 10px;color:#05080B;font-size:13px;">${escapeHtml(value)}</td></tr>`
    ).join('');
}

function buildVisitRows(lead) {
    return [
        ['Fecha y hora', formatVisitDate(lead.bookingStartISO)],
        ['Dirección', getVisitAddress(lead) || 'Por confirmar'],
        ['Reserva', lead.bookingId || 'No registrada'],
        ['Estado', lead.bookingStatus || lead.estado || 'No registrado']
    ].map(([label, value]) =>
        `<tr><td style="padding:6px 10px;color:rgba(14,26,36,0.72);font-size:13px;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 10px;color:#05080B;font-size:13px;">${escapeHtml(value)}</td></tr>`
    ).join('');
}

function buildConfirmationButtons(lead) {
    const phone = normalizePhoneDigits(lead.phone);
    if (!phone) {
        return `<p style="margin:12px 0;padding:10px 12px;background:rgba(0,180,240,0.10);border-left:4px solid #00B4F0;font-size:13px;color:#0E1A24;">Sin teléfono registrado: no es posible abrir WhatsApp. Contactar por email o llamada manual.</p>`;
    }
    const firstName = String(lead.name || 'Cliente').split(' ')[0];
    const visitDate = formatVisitDate(lead.bookingStartISO);
    const intro = `Hola ${firstName}, soy Raimundo de Constructora Cuatropuntas. Te contacto por tu visita técnica del ${visitDate}. ¿Coordinamos la llegada y el acceso al lugar?`;
    const nearby = `Hola ${firstName}, soy Raimundo. Voy en camino a tu propiedad y llegaré en aproximadamente 15 a 20 minutos.`;
    const address = getVisitAddress(lead);
    const mapsQuery = `${address || lead.comunaHuman || 'Santiago'}, ${lead.comunaHuman || 'Santiago'}, Chile`;
    return [
        buttonHtml(`https://wa.me/${phone}?text=${encodeURIComponent(intro)}`, 'Contactar ahora por WhatsApp'),
        buttonHtml(`https://wa.me/${phone}?text=${encodeURIComponent(nearby)}`, 'Avisar que estoy cerca'),
        buttonHtml(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`, 'Abrir dirección en Google Maps', true)
    ].join('');
}

function buildVisitEmail(kind, { lead = {}, booking = null, extras = {} } = {}) {
    const data = { ...lead, ...(booking || {}) };
    const name = data.name || 'Cliente';
    const displayName = String(name).replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || 'Cliente';
    const shortDate = formatVisitDateShort(data.bookingStartISO);
    const baseStyle = 'font-family:Arial,Helvetica,sans-serif;background:rgba(14,26,36,0.04);padding:24px;';
    const cardStyle = 'max-width:680px;margin:0 auto;background:#FFFFFF;border:1px solid rgba(14,26,36,0.14);border-radius:10px;overflow:hidden;';
    const headerStyle = 'background:#0E1A24;color:#FFFFFF;padding:18px 22px;border-bottom:3px solid #00B4F0;';
    const sectionStyle = 'padding:18px 22px;border-bottom:1px solid rgba(14,26,36,0.14);';
    const h2 = 'margin:0 0 10px;font-size:16px;color:#05080B;';

    const tables = `
        <div style="${sectionStyle}"><h2 style="${h2}">Datos del lead</h2><table style="width:100%;border-collapse:collapse;">${buildLeadRows(data)}</table></div>
        <div style="${sectionStyle}"><h2 style="${h2}">Visita técnica</h2><table style="width:100%;border-collapse:collapse;">${buildVisitRows(data)}</table></div>`;

    let subject = '';
    let title = '';
    let body = '';

    switch (kind) {
        case 'confirmed':
            subject = `✅ Visita CONFIRMADA — ${displayName} — ${shortDate}`;
            title = 'Visita confirmada por el lead';
            body = `${tables}<div style="${sectionStyle}"><h2 style="${h2}">Acciones rápidas</h2>${buildConfirmationButtons(data)}<p style="font-size:12px;color:rgba(14,26,36,0.72);margin-top:10px;">El lead recibió por WhatsApp el número de Raimundo (+56 9 7909 2027) y el aviso de llegada.</p></div>`;
            break;

        case 'correction_requested':
            subject = `✏️ Corrección solicitada — ${displayName} — ${shortDate}`;
            title = 'El lead solicitó corregir datos';
            body = `${tables}<div style="${sectionStyle}"><p style="font-size:14px;color:#05080B;">El lead pidió corregir fecha/hora, dirección o datos de contacto. Se le solicitó enviar la corrección en un solo mensaje; al recibirla se enviará otro aviso.</p>${buildConfirmationButtons(data)}</div>`;
            break;

        case 'correction_received':
            subject = `📝 Corrección recibida — ${displayName}`;
            title = 'Corrección recibida del lead';
            body = `${tables}<div style="${sectionStyle}"><h2 style="${h2}">Texto de la corrección</h2><p style="font-size:14px;color:#05080B;white-space:pre-wrap;background:rgba(14,26,36,0.06);padding:12px;border-radius:8px;">${escapeHtml(extras.correctionText || data.visitCorrectionText || '—')}</p><p style="font-size:12px;color:rgba(14,26,36,0.72);">Aplicar el cambio manualmente en Cal.com; el sistema no mueve reservas automáticamente.</p></div>`;
            break;

        case 'reschedule_requested':
            subject = `🔁 Reagendamiento solicitado — ${displayName} — ${shortDate}`;
            title = 'El lead solicitó reagendar';
            body = `${tables}<div style="${sectionStyle}"><p style="font-size:14px;color:#05080B;">Se envió al lead el enlace oficial de reagendamiento:</p><p><a href="${escapeHtml(extras.rescheduleUrl || buildRescheduleUrl(data.bookingId))}" style="color:#0E1A24;font-weight:600;word-break:break-all;">${escapeHtml(extras.rescheduleUrl || buildRescheduleUrl(data.bookingId))}</a></p></div>`;
            break;

        case 'auto_cancelled_admin':
            subject = `⚠️ Visita anulada por falta de confirmación — ${displayName} — ${shortDate}`;
            title = 'Bloque liberado automáticamente';
            body = `${tables}<div style="${sectionStyle}"><p style="font-size:14px;color:#05080B;">La visita no fue confirmada dentro del plazo y el bloque fue liberado en Cal.com.</p><p style="font-size:13px;color:rgba(14,26,36,0.72);">Corte aplicado: ${escapeHtml(extras.cutoffLabel || '19:30 del día anterior para visitas antes de las 12:00; 4 horas antes para visitas desde las 12:00')}.</p><p><a href="${escapeHtml(buildRescheduleUrl(data.bookingId))}" style="color:#0E1A24;font-weight:600;word-break:break-all;">Enlace de reagendamiento</a></p></div>`;
            break;

        case 'cancel_failed_admin':
            subject = `🛠️ Error anulando reserva — ${displayName} — ${shortDate}`;
            title = 'No se pudo anular la reserva';
            body = `${tables}<div style="${sectionStyle}"><p style="font-size:14px;color:#991b1b;">Cal.com rechazó o no respondió la anulación. La reserva sigue activa y no se envió la plantilla de anulación al lead.</p><p style="font-size:12px;color:rgba(14,26,36,0.72);">Detalle: ${escapeHtml(extras.error || 'sin detalle')}</p></div>`;
            break;

        case 'manual_followup_admin':
            subject = `📞 Visita sin WhatsApp: llamar al lead — ${displayName} — ${shortDate}`;
            title = 'Seguimiento manual requerido';
            body = `${tables}<div style="${sectionStyle}"><p style="font-size:14px;color:#05080B;">El lead no tiene teléfono válido para WhatsApp. No se envió plantilla y no se anuló la reserva automáticamente; requiere llamada o correo manual.</p></div>`;
            break;

        default:
            throw new Error(`Tipo de correo de visita no soportado: ${kind}`);
    }

    const html = `<!DOCTYPE html><html lang="es"><body style="${baseStyle}"><div style="${cardStyle}">
        <div style="${headerStyle}"><p style="margin:0;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#00B4F0;">Constructora Cuatropuntas · Spec 041</p><h1 style="margin:6px 0 0;font-size:20px;color:#FFFFFF;">${escapeHtml(title)}</h1></div>
        ${body}
        <div style="padding:14px 22px;background:rgba(14,26,36,0.04);color:rgba(14,26,36,0.72);font-size:11px;">Correo automático del sistema de visitas técnicas. No responder a este mensaje.</div>
    </div></body></html>`;

    return { subject, html };
}

function createTransporter() {
    if (!process.env.ZOHO_USER || !process.env.ZOHO_PASS) return null;
    return nodemailer.createTransport({
        host: 'smtp.zoho.com',
        port: 465,
        secure: true,
        auth: { user: process.env.ZOHO_USER, pass: process.env.ZOHO_PASS }
    });
}

async function sendVisitEmail(kind, payload = {}, { transporter = null } = {}) {
    const { subject, html } = buildVisitEmail(kind, payload);
    const to = payload.to || getVisitRecipient();
    const tx = transporter || createTransporter();
    if (!tx) {
        console.warn('⚠️ [VISIT EMAIL] SMTP no configurado; correo no enviado.');
        return { success: false, error: 'SMTP_NOT_CONFIGURED' };
    }

    try {
        const info = await tx.sendMail({
            from: `"Constructora Cuatropuntas" <${process.env.ZOHO_USER || DEFAULT_RECIPIENT}>`,
            to,
            subject,
            html
        });
        return { success: true, messageId: info && info.messageId };
    } catch (error) {
        console.error('❌ [VISIT EMAIL] Error enviando correo:', error.message);
        return { success: false, error: error.message };
    }
}

module.exports = {
    buildVisitEmail,
    sendVisitEmail,
    getVisitRecipient,
    buildConfirmationButtons
};

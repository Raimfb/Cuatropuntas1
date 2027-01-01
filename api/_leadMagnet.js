const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const { validateName, validateEmail } = require('./_botGuard');
const { persistEmailLead, normalizeEmail, normalizePhone } = require('../lib/leads-state');
const { upsertBrevoContact } = require('../lib/brevo-client');

const GUIDES = {
    'permiso-edificacion': {
        id: 'permiso-edificacion',
        filename: 'guia-permiso-edificacion-rm.pdf',
        downloadUrl: '/guias/guia-permiso-edificacion-rm.pdf',
        title: 'Guía Práctica del Permiso de Edificación en la RM',
        filePath: path.join(__dirname, '..', 'public', 'guias', 'guia-permiso-edificacion-rm.pdf'),
        leadState: 'LEAD_GUIA_DOM',
        segmento: 'EMAIL_MARKETING_DOM',
        nurturingProvider: 'zoho'
    },
    'recepcion-final': {
        id: 'recepcion-final',
        filename: 'checklist-recepcion-final-dom.pdf',
        downloadUrl: '/guias/checklist-recepcion-final-dom.pdf',
        title: 'Checklist Oficial de Recepción Final Municipal (DOM)',
        filePath: path.join(__dirname, '..', 'public', 'guias', 'checklist-recepcion-final-dom.pdf'),
        leadState: 'LEAD_GUIA_DOM',
        segmento: 'EMAIL_MARKETING_DOM',
        nurturingProvider: 'zoho'
    },
    'comparativa-contrato': {
        id: 'comparativa-contrato',
        filename: 'comparativa-suma-alzada-vs-mano-obra.pdf',
        downloadUrl: '/guias/comparativa-suma-alzada-vs-mano-obra.pdf',
        title: 'Comparativa Real: Suma Alzada vs. Solo Mano de Obra',
        filePath: path.join(__dirname, '..', 'public', 'guias', 'comparativa-suma-alzada-vs-mano-obra.pdf'),
        leadState: 'LEAD_COMPARATIVA_CONTRATO',
        segmento: 'BREVO_COMPARATIVA_CONTRATO',
        nurturingProvider: 'brevo'
    }
};

const GUIDE_ALIASES = {
    'permiso-edificacion': 'permiso-edificacion',
    'guia-permiso-edificacion-rm': 'permiso-edificacion',
    'recepcion-final': 'recepcion-final',
    'checklist-recepcion-final-dom': 'recepcion-final',
    'comparativa-contrato': 'comparativa-contrato',
    'comparativa-suma-alzada-vs-mano-obra': 'comparativa-contrato',
    'contrato': 'comparativa-contrato'
};

const VALID_INTERES = new Set([
    'casa_nueva',
    'segundo_piso',
    'quincho',
    'remodelacion',
    'informacion'
]);

function sanitizeText(str, maxLen = 120) {
    return String(str || '')
        .replace(/[\r\n<>]/g, ' ')
        .trim()
        .slice(0, maxLen);
}

/**
 * Envía el respaldo de la guía PDF y/o alerta interna por Zoho SMTP (fail-safe si falta ZOHO_PASS o falla la red).
 */
async function sendGuideBackupEmail({ nombre, email, guideInfo, sourcePage, whatsapp = '', interes = '', sendUserBackup = true }) {
    const zohoPass = process.env.ZOHO_PASS;
    if (!zohoPass || process.env.SKIP_LEAD_MAGNET_EMAIL === '1' || process.env.NODE_ENV === 'test') {
        return false;
    }

    const zohoUser = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';
    const transporter = nodemailer.createTransport({
        host: 'smtp.zoho.com',
        port: 465,
        secure: true,
        auth: {
            user: zohoUser,
            pass: zohoPass
        }
    });

    const attachments = fs.existsSync(guideInfo.filePath)
        ? [{ filename: guideInfo.filename, path: guideInfo.filePath, contentType: 'application/pdf' }]
        : [];

    const firstName = nombre.split(' ')[0] || nombre;
    const isComparativa = guideInfo.id === 'comparativa-contrato';
    const headerTitle = isComparativa
        ? 'Aquí tienes tu comparativa en PDF'
        : 'Aquí tienes tu guía técnica DOM en PDF';
    const subjectLine = isComparativa
        ? `Tu Comparativa PDF: ${guideInfo.title} | Cuatropuntas`
        : `Tu Guía PDF DOM: ${guideInfo.title} | Cuatropuntas`;
    const alertLabel = isComparativa ? 'Lead Comparativa Contrato' : 'Lead Email-Gate DOM';

    const htmlUser = `
        <div style="font-family: Arial, sans-serif; color: #05080B; max-width: 600px; margin: 0 auto; line-height: 1.55;">
            <div style="background: #0E1A24; color: #FFFFFF; padding: 20px 24px; border-radius: 8px 8px 0 0; border-bottom: 3px solid #00B4F0;">
                <p style="margin: 0; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #00B4F0;">Constructora Cuatropuntas SpA</p>
                <h2 style="margin: 6px 0 0; font-size: 20px; color: #FFFFFF;">${headerTitle}</h2>
            </div>
            <div style="border: 1px solid rgba(14,26,36,0.14); border-top: none; padding: 24px; border-radius: 0 0 8px 8px; background: #FFFFFF;">
                <p>Hola <strong>${firstName}</strong>,</p>
                <p>Tal como solicitaste en nuestro sitio web, adjuntamos tu copia en PDF de <strong>${guideInfo.title}</strong>.</p>
                <p style="margin: 18px 0;">
                    <a href="https://www.cuatropuntas.com${guideInfo.downloadUrl}" style="display: inline-block; background: #00B4F0; color: #05080B; text-decoration: none; padding: 11px 18px; border-radius: 6px; font-weight: bold;">Descargar PDF nuevamente</a>
                </p>
                <p style="font-size: 14px; color: rgba(14,26,36,0.72);">¿Ya tienes terreno o proyecto definido en la Región Metropolitana? Calcula un presupuesto preliminar por comuna o agenda una visita técnica en terreno:</p>
                <ul style="font-size: 14px; color: #0E1A24;">
                    <li><strong>Cotizador Oficial:</strong> <a href="https://www.cuatropuntas.com/#cotizador" style="color: #0E1A24; font-weight: 600;">www.cuatropuntas.com/#cotizador</a></li>
                    <li><strong>Visita Técnica en Terreno:</strong> <a href="https://cal.com/cuatropuntas.com/visita-tecnica" style="color: #0E1A24; font-weight: 600;">cal.com/cuatropuntas.com/visita-tecnica</a></li>
                    <li><strong>WhatsApp:</strong> <a href="https://wa.me/56927384075" style="color: #0E1A24; font-weight: 600;">+56 9 2738 4075</a></li>
                </ul>
            </div>
        </div>
    `;

    try {
        if (sendUserBackup) {
            await transporter.sendMail({
                from: `"Constructora Cuatropuntas SpA" <${zohoUser}>`,
                to: email,
                bcc: zohoUser,
                replyTo: zohoUser,
                subject: subjectLine,
                html: htmlUser,
                attachments
            });
        }

        const extraLines = [
            whatsapp ? `WhatsApp: +${whatsapp}` : null,
            interes ? `Interés: ${interes}` : null,
            isComparativa ? `Secuencia Brevo sincronizada: ${sendUserBackup ? 'NO (respaldo Zoho enviado)' : 'SI'}` : null
        ].filter(Boolean).join('\n');

        await transporter.sendMail({
            from: `"Alerta ${alertLabel}" <${zohoUser}>`,
            to: zohoUser,
            subject: `[${alertLabel}] ${nombre} descargó ${guideInfo.filename}`,
            text: `Nuevo lead capturado por descarga de guía PDF:\n\nNombre: ${nombre}\nEmail: ${email}\n${extraLines ? `${extraLines}\n` : ''}Guía: ${guideInfo.title} (${guideInfo.id})\nPágina origen: ${sourcePage}\nFecha: ${new Date().toISOString()}`
        });

        return sendUserBackup;
    } catch (err) {
        console.warn('⚠️ [LEAD MAGNET EMAIL WARNING] No se pudo enviar correo SMTP:', err.message);
        return false;
    }
}

module.exports = async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }

    let body = req.body;
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch {
            return res.status(400).json({ ok: false, error: 'Payload JSON inválido.' });
        }
    }
    body = body && typeof body === 'object' ? body : {};

    // Filtro Honeypot silencioso contra bots automatizados
    if (body.website_url || body._hp_check) {
        return res.status(400).json({ ok: false, error: 'Solicitud inválida.' });
    }

    const nombre = sanitizeText(body.nombre || body.name || '', 80);
    const email = normalizeEmail(body.email || '');
    const rawGuia = String(body.guia || '').trim().toLowerCase();
    const canonicalGuia = GUIDE_ALIASES[rawGuia];
    const sourcePage = sanitizeText(body.sourcePage || '/', 160) || '/';

    if (!nombre) {
        return res.status(400).json({ ok: false, error: 'Ingresa tu nombre completo.' });
    }
    const nameError = validateName(nombre);
    if (nameError) {
        return res.status(400).json({ ok: false, error: `Nombre inválido: ${nameError}` });
    }

    if (!email) {
        return res.status(400).json({ ok: false, error: 'Ingresa tu correo electrónico.' });
    }
    const emailError = validateEmail(email);
    if (emailError) {
        return res.status(400).json({ ok: false, error: `Correo electrónico inválido: ${emailError}` });
    }

    const guideInfo = canonicalGuia ? GUIDES[canonicalGuia] : null;
    if (!guideInfo) {
        return res.status(400).json({ ok: false, error: 'Guía solicitada no válida.' });
    }

    const rawWhatsapp = sanitizeText(body.whatsapp || body.telefono || body.phone || '', 24);
    const whatsapp = rawWhatsapp ? normalizePhone(rawWhatsapp) : '';
    const rawInteres = sanitizeText(body.interes || '', 40).toLowerCase();
    const interes = VALID_INTERES.has(rawInteres) ? rawInteres : '';
    const utmPatch = {
        utm_source: sanitizeText(body.utm_source || '', 80) || undefined,
        utm_medium: sanitizeText(body.utm_medium || '', 80) || undefined,
        utm_campaign: sanitizeText(body.utm_campaign || '', 120) || undefined,
        utm_term: sanitizeText(body.utm_term || '', 120) || undefined,
        utm_content: sanitizeText(body.utm_content || '', 120) || undefined
    };

    const isComparativa = guideInfo.nurturingProvider === 'brevo';
    const leadPatch = {
        nombre,
        name: nombre,
        email,
        guia: canonicalGuia,
        estado: guideInfo.leadState,
        segmento: guideInfo.segmento,
        nurturingProvider: guideInfo.nurturingProvider,
        sourcePage,
        timestamp: new Date().toISOString()
    };
    if (whatsapp) leadPatch.whatsapp = whatsapp;
    if (interes) leadPatch.interes = interes;
    Object.keys(utmPatch).forEach((k) => {
        if (utmPatch[k]) leadPatch[k] = utmPatch[k];
    });

    const lead = await persistEmailLead(email, leadPatch);

    let brevoSynced = false;
    if (isComparativa) {
        const brevoRes = await upsertBrevoContact({
            email,
            nombre,
            whatsapp: whatsapp ? `+${whatsapp}` : '',
            interes,
            origen: utmPatch.utm_source ? `${utmPatch.utm_source}_comparativa` : 'ig_reel_contrato',
            estadoLead: 'ACTIVO_FASE1'
        });
        brevoSynced = Boolean(brevoRes && brevoRes.synced);
    }

    const emailSent = await sendGuideBackupEmail({
        nombre,
        email,
        guideInfo,
        sourcePage,
        whatsapp,
        interes,
        sendUserBackup: !brevoSynced
    });

    return res.status(200).json({
        ok: true,
        guia: canonicalGuia,
        title: guideInfo.title,
        filename: guideInfo.filename,
        downloadUrl: guideInfo.downloadUrl,
        leadState: lead ? lead.estado : guideInfo.leadState,
        guiasDescargadas: lead ? lead.guiasDescargadas : [canonicalGuia],
        nurturingProvider: guideInfo.nurturingProvider,
        brevoSynced,
        emailSent
    });
};

module.exports.GUIDES = GUIDES;
module.exports.GUIDE_ALIASES = GUIDE_ALIASES;

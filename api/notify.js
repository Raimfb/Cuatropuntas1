const nodemailer = require('nodemailer');

module.exports = async (req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Credentials', true);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
    );

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
        const { isBotSubmission } = require('./_botGuard');
        const botCheck = isBotSubmission(req.body);

        if (botCheck.isBot) {
            console.log(`[BOT BLOCKED api/notify.js] Reason: ${botCheck.reason}. Email: ${req.body?.email}`);
            return res.status(200).json({ success: true, message: 'Notificación procesada correctamente' });
        }

        const {
            lead_type = 'Particular Privado',
            nombre,
            email,
            telefono,
            comuna,
            terreno_propio = 'Sí',
            subsidio_adjudicado = 'N/A',
            area_estimada = 'No especificado',
            sistema_preferido = 'Acero Galvanizado / SIP / Albañilería',
            lead_magnet_url = 'https://www.cuatropuntas.com/#guias-dom'
        } = req.body || {};

        // Validaciones mínimas
        if (!nombre || !email) {
            return res.status(400).json({ error: 'Faltan campos obligatorios: nombre y email.' });
        }

        const user = process.env.ZOHO_USER || 'contacto@cuatropuntas.com';
        const pass = process.env.ZOHO_PASS;
        const adminEmail = process.env.ADMIN_EMAIL || 'contacto@cuatropuntas.com';

        const leadDataFormatted = `
DATOS DEL LEAD (Meta WhatsApp Funnel)
------------------------------------------------
• Cliente: ${nombre}
• Email: ${email}
• Teléfono: ${telefono || 'No indicado'}
• Avatar: ${lead_type}
• Comuna RM: ${comuna || 'Por confirmar'}
• Terreno Propio: ${terreno_propio}
• Subsidio Adjudicado: ${subsidio_adjudicado}
• Superficie Estimada: ${area_estimada} m²
• Sistema Constructivo Preferido: ${sistema_preferido}
• Fecha de Captura: ${new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' })}
------------------------------------------------
`;

        console.log(leadDataFormatted);

        // Si existen credenciales de correo configuradas en Vercel
        if (pass) {
            const transporter = nodemailer.createTransport({
                host: 'smtp.zoho.com',
                port: 465,
                secure: true,
                auth: {
                    user: user,
                    pass: pass
                }
            });

            // 1. Email automático formal al CLIENTE con Lead Magnets DOM (Spec 033)
            const mailToClient = {
                from: `"Constructora Cuatropuntas" <${user}>`,
                to: email,
                subject: `¡Bienvenido a Cuatropuntas, ${nombre.split(' ')[0]}! Tu proyecto ha sido recibido con éxito`,
                html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid rgba(14,26,36,0.14); border-radius: 12px; background-color: #FFFFFF;">
                    <div style="text-align: center; margin-bottom: 24px; border-bottom: 3px solid #00B4F0; padding-bottom: 14px;">
                        <h1 style="color: #0E1A24; margin: 0; font-size: 24px;">CONSTRUCTORA CUATROPUNTAS</h1>
                        <p style="color: rgba(14,26,36,0.72); font-weight: bold; margin-top: 4px;">Ingeniería & Construcción Habitacional</p>
                    </div>

                    <p style="font-size: 16px; color: #05080B;">Hola <strong>${nombre}</strong>,</p>

                    <p style="font-size: 15px; color: #0E1A24; line-height: 1.6;">
                        Hemos verificado con éxito los antecedentes técnicos de tu proyecto en sector <strong>${comuna || 'Región Metropolitana'}</strong>. Tu solicitud ha ingresado a nuestra lista prioritaria de factibilidad.
                    </p>

                    <div style="background-color: rgba(14,26,36,0.04); border-left: 4px solid #00B4F0; padding: 16px; margin: 20px 0; border-radius: 4px;">
                        <h3 style="margin: 0 0 8px 0; color: #05080B; font-size: 16px;">Resumen Ficha Técnica:</h3>
                        <ul style="margin: 0; padding-left: 20px; color: #0E1A24; font-size: 14px;">
                            <li><strong>Tipo de Proyecto:</strong> ${lead_type}</li>
                            <li><strong>Dominio Terreno:</strong> ${terreno_propio}</li>
                            <li><strong>Comuna:</strong> ${comuna || 'RM'}</li>
                            <li><strong>Superficie Referencial:</strong> ${area_estimada} m²</li>
                        </ul>
                    </div>

                    <div style="text-align: center; margin: 32px 0;">
                        <p style="font-size: 15px; color: #05080B; font-weight: bold; margin-bottom: 12px;">Recursos Técnicos DOM Exclusivos:</p>
                        <a href="${lead_magnet_url}" target="_blank" rel="noopener noreferrer" style="background-color: #00B4F0; color: #05080B; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                            Descargar Guías DOM en PDF
                        </a>
                    </div>

                    <p style="font-size: 14px; color: rgba(14,26,36,0.72); line-height: 1.5;">
                        Un ejecutivo técnico de nuestro equipo te contactará directamente por teléfono o WhatsApp al <strong>${telefono || 'tu número registrado'}</strong> para agendar tu evaluación en terreno.
                    </p>

                    <hr style="border: none; border-top: 1px solid rgba(14,26,36,0.14); margin: 24px 0;">

                    <p style="font-size: 12px; color: rgba(14,26,36,0.72); text-align: center;">
                        Constructora Cuatropuntas SpA · Santiago de Chile · <a href="https://www.cuatropuntas.com" style="color: #0E1A24; font-weight: 600; text-decoration: underline;">www.cuatropuntas.com</a>
                    </p>
                </div>
                `
            };

            // 2. Email de ALERTA PRIORITARIA a la Bandeja Personal / Ejecutiva
            const mailToAdmin = {
                from: `"WhatsApp Meta Bot" <${user}>`,
                to: adminEmail,
                subject: `NUEVO LEAD META WHATSAPP: ${nombre} (${comuna || 'RM'} - ${lead_type})`,
                html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #FFFFFF; border: 2px solid #00B4F0; border-radius: 8px; color: #05080B;">
                    <h2 style="color: #0E1A24; margin-top: 0;">ALERTA DE LEAD (Meta WhatsApp)</h2>
                    <p>Un prospecto acaba de superar el funnel de filtrado estricto con los siguientes datos:</p>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 12px;">
                        <tr style="background-color: rgba(0,180,240,0.10);"><td style="padding: 8px; font-weight: bold;">Nombre:</td><td style="padding: 8px;">${nombre}</td></tr>
                        <tr><td style="padding: 8px; font-weight: bold;">Email:</td><td style="padding: 8px;"><a href="mailto:${email}" style="color: #0E1A24;">${email}</a></td></tr>
                        <tr style="background-color: rgba(0,180,240,0.10);"><td style="padding: 8px; font-weight: bold;">Teléfono:</td><td style="padding: 8px;"><a href="https://wa.me/${(telefono || '').replace(/\D/g, '')}" style="color: #0E1A24;">${telefono}</a></td></tr>
                        <tr><td style="padding: 8px; font-weight: bold;">Avatar:</td><td style="padding: 8px;">${lead_type}</td></tr>
                        <tr style="background-color: rgba(0,180,240,0.10);"><td style="padding: 8px; font-weight: bold;">Comuna RM:</td><td style="padding: 8px;">${comuna}</td></tr>
                        <tr><td style="padding: 8px; font-weight: bold;">Terreno Propio:</td><td style="padding: 8px;">${terreno_propio}</td></tr>
                        <tr style="background-color: rgba(0,180,240,0.10);"><td style="padding: 8px; font-weight: bold;">Subsidio Adjudicado:</td><td style="padding: 8px;">${subsidio_adjudicado}</td></tr>
                        <tr><td style="padding: 8px; font-weight: bold;">Superficie:</td><td style="padding: 8px;">${area_estimada} m²</td></tr>
                    </table>
                    <p style="margin-top: 20px; font-weight: bold; color: #05080B;">Realizar contacto dentro de las próximas 2 horas para coordinar visita técnica.</p>
                </div>
                `
            };

            await Promise.all([
                transporter.sendMail(mailToClient),
                transporter.sendMail(mailToAdmin)
            ]);
        }

        return res.status(200).json({
            success: true,
            message: 'Notificación procesada y correos despachados correctamente.',
            lead_summary: {
                nombre,
                email,
                lead_type,
                comuna,
                status: 'QUALIFIED_HOT_LEAD'
            }
        });

    } catch (error) {
        console.error('Error procesando webhook notify:', error);
        return res.status(500).json({ error: 'Error interno al procesar la notificación.' });
    }
};

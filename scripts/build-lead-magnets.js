const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { generateQrMatrix } = require('../api/_qrMatrix');

const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'guias');

const COLORS = {
    navy: '#0E1A24',
    dark: '#05080B',
    cyan: '#00B4F0',
    white: '#FFFFFF',
    dangerBg: '#fff5f5',
    dangerBorder: '#feb2b2',
    dangerText: '#9b2c2c'
};

const LINKS = {
    calendar: 'https://cal.com/cuatropuntas.com/visita-tecnica',
    cotizador: 'https://www.cuatropuntas.com/#contacto',
    whatsapp: 'https://wa.me/56927384075',
    website: 'https://www.cuatropuntas.com'
};

/**
 * Crea un PDFDocument LETTER (612x792 pt) con márgenes de 45 pt.
 */
function createLetterDoc(meta) {
    const doc = new PDFDocument({
        size: 'LETTER',
        margins: { top: 40, bottom: 24, left: 45, right: 45 },
        bufferPages: true,
        info: {
            Title: meta.title,
            Author: 'Constructora Cuatropuntas SpA',
            Subject: meta.subject,
            Keywords: meta.keywords,
            Creator: 'Constructora Cuatropuntas SpA (cuatropuntas.com)'
        }
    });

    const buffers = [];
    doc.on('data', buffers.push.bind(buffers));
    const bufferPromise = new Promise((resolve, reject) => {
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);
    });

    return { doc, bufferPromise };
}

/**
 * Dibuja el encabezado institucional superior homologado con el cotizador Cuatropuntas.
 */
function drawPageHeader(doc, badgeLabel, pageNumber, totalPages) {
    doc.rect(45, 36, 522, 4).fill(COLORS.cyan);

    doc.fontSize(15).font('Helvetica-Bold').fillColor(COLORS.navy)
        .text('CONSTRUCTORA CUATROPUNTAS SpA', 45, 48);
    doc.save().fontSize(8).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy)
        .text('Arquitectura, Ingeniería & Construcción Habitacional  |  Región Metropolitana, Chile', 45, 66)
        .restore();

    doc.save().fillOpacity(0.05).roundedRect(408, 46, 159, 26, 4).fill(COLORS.navy).restore();
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(COLORS.navy)
        .text(badgeLabel, 412, 51, { width: 151, align: 'center' });
    doc.save().fontSize(7).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy)
        .text(`Página ${pageNumber} de ${totalPages}  |  Edición 2026`, 412, 61, { width: 151, align: 'center' })
        .restore();

    doc.save().strokeOpacity(0.18).strokeColor(COLORS.navy).lineWidth(1).moveTo(45, 80).lineTo(567, 80).stroke().restore();
}

/**
 * Dibuja el pie de página institucional fijo en todas las páginas.
 */
function drawPageFooter(doc) {
    doc.save().strokeOpacity(0.18).strokeColor(COLORS.navy).lineWidth(1).moveTo(45, 734).lineTo(567, 734).stroke().restore();
    doc.save().fontSize(7).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy)
        .text(
            'Constructora Cuatropuntas SpA · www.cuatropuntas.com · contacto@cuatropuntas.com · WhatsApp +56 9 2738 4075 · Documento técnico referencial RM.',
            45,
            742,
            { width: 522, align: 'center', link: LINKS.website, lineBreak: false }
        )
        .restore();
}

/**
 * Dibuja un encabezado de sección numerado.
 */
function drawSectionTitle(doc, y, title, subtitle) {
    doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.dark).text(title, 45, y, { width: 522 });
    let nextY = y + doc.heightOfString(title, { width: 522 }) + 2;
    if (subtitle) {
        doc.save().fontSize(8).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy).text(subtitle, 45, nextY, { width: 522 }).restore();
        nextY += doc.heightOfString(subtitle, { width: 522 }) + 6;
    } else {
        nextY += 4;
    }
    return nextY;
}

/**
 * Dibuja el bloque de conversión final con QR vectorial hacia Cal.com, enlace al Cotizador y WhatsApp.
 */
function drawQrConversionBox(doc, y, ctaTitle, ctaDesc) {
    const titleW = 396;
    const titleH = doc.fontSize(9.6).font('Helvetica-Bold').heightOfString(ctaTitle, { width: titleW });
    const descY = y + 10 + titleH + 3;
    const boxH = Math.max(88, (descY - y) + 52);
    doc.save().fillOpacity(0.04).roundedRect(45, y, 522, boxH, 6).fill(COLORS.navy).restore();
    doc.save().strokeOpacity(0.20).roundedRect(45, y, 522, boxH, 6).stroke(COLORS.navy).restore();

    // Franja lateral izquierda cian oficial
    doc.rect(45, y, 5, boxH).fill(COLORS.cyan);

    // Columna de texto y botones
    doc.fontSize(9.6).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text(ctaTitle, 58, y + 10, { width: titleW });
    doc.fontSize(7.8).font('Helvetica').fillColor(COLORS.navy)
        .text(ctaDesc, 58, descY, { width: titleW, lineGap: 1.4 });

    // Botón 1: Visita Técnica Cal.com
    const btnY = y + boxH - 30;
    doc.roundedRect(58, btnY, 160, 22, 4).fill(COLORS.cyan);
    doc.fontSize(7.6).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('Agendar Visita Técnica a Terreno', 58, btnY + 7, { width: 160, align: 'center' });
    doc.link(58, btnY, 160, 22, LINKS.calendar);

    // Botón 2: Cotizador Paramétrico
    doc.roundedRect(225, btnY, 114, 22, 4).fillAndStroke(COLORS.white, COLORS.navy);
    doc.fontSize(7.6).font('Helvetica-Bold').fillColor(COLORS.navy)
        .text('Ir al Cotizador Web', 225, btnY + 7, { width: 114, align: 'center' });
    doc.link(225, btnY, 114, 22, LINKS.cotizador);

    // Texto contacto WhatsApp (una sola línea limpia sin solapar QR)
    doc.fontSize(7.4).font('Helvetica-Bold').fillColor(COLORS.navy)
        .text('WhatsApp: +56 9 2738 4075', 347, btnY + 7, { width: 138, align: 'left', link: LINKS.whatsapp, lineBreak: false });

    // QR Vectorial derecha
    const qrSize = 58;
    const qrX = 496;
    const qrY = y + 9;
    const qrMatrix = generateQrMatrix(LINKS.calendar);
    const moduleCount = qrMatrix.length;
    const cellSize = qrSize / moduleCount;

    doc.save();
    doc.fillColor(COLORS.navy);
    for (let r = 0; r < moduleCount; r++) {
        for (let c = 0; c < moduleCount; c++) {
            if (qrMatrix[r][c]) {
                doc.rect(qrX + c * cellSize, qrY + r * cellSize, cellSize, cellSize).fill();
            }
        }
    }
    doc.restore();
    doc.link(qrX, qrY, qrSize, qrSize, LINKS.calendar);

    doc.save().fontSize(6.3).font('Helvetica-Bold').fillOpacity(0.72).fillColor(COLORS.navy)
        .text('Escanear cita DOM', qrX - 8, qrY + qrSize + 4, { width: qrSize + 16, align: 'center' })
        .restore();

    return y + boxH;
}

/**
 * Genera el PDF 1: Guía Práctica del Permiso de Edificación en la RM (2 páginas exactas).
 */
async function buildPermisoEdificacionPdf(outputPath) {
    const { doc, bufferPromise } = createLetterDoc({
        title: 'Guía Práctica del Permiso de Edificación en la RM | Constructora Cuatropuntas',
        subject: 'Los 4 hitos legales DOM, pre-factibilidades en parcelas RM y alcance constructivo OGUC',
        keywords: 'Permiso de Edificación, DOM Santiago, OGUC, Obra Menor Art 5.1.4, SEREMI Salud, Art 55 LGUC, Cuatropuntas'
    });

    // ==================== PÁGINA 1 ====================
    drawPageHeader(doc, 'GUÍA TÉCNICA DOM · N° 1', 1, 2);

    // Banner Título
    doc.roundedRect(45, 90, 522, 68, 6).fill(COLORS.navy);
    doc.fontSize(15).font('Helvetica-Bold').fillColor(COLORS.white)
        .text('Guía Práctica del Permiso de Edificación en la RM', 60, 102, { width: 492 });
    doc.fontSize(9.5).font('Helvetica').fillColor(COLORS.cyan)
        .text('Cómo evitar multas, paralizaciones municipales y sobrecostos ocultos antes de excavar.', 60, 123, { width: 492 });
    doc.save().fontSize(7.8).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.white)
        .text('Aplicable a Casas Nuevas, Ampliaciones y Segundos Pisos en la Región Metropolitana bajo LGUC y OGUC.', 60, 139, { width: 492 })
        .restore();

    // Sección 1: Los 4 Hitos Legales en la DOM
    let y = drawSectionTitle(
        doc,
        172,
        '1. Los 4 Hitos Legales ante la Dirección de Obras Municipales (DOM)',
        'Iniciar faenas sin Permiso de Edificación aprobado expone al propietario a paralización de obra y multas del Juzgado de Policía Local.'
    );

    const hitos = [
        {
            num: 'HITO 1',
            title: 'Certificado de Informaciones Previas (CIP) y Cabida Normativa',
            desc: 'Documento base emitido por la municipalidad que fija las reglas de tu predio según el PRC/PRMS: coeficiente de constructibilidad, ocupación de suelo, altura máxima, rasantes, antejardín, adosamientos admisibles y afectación a utilidad pública.'
        },
        {
            num: 'HITO 2',
            title: 'Armado e Ingreso del Expediente Técnico MINVU (Arquitectura + Cálculo + Térmica)',
            desc: 'Carpeta firmada por Arquitecto e Ingeniero Civil Calculista: planos completos, especificaciones técnicas, cálculo sísmico (NCh433 / NCh432) y acreditación térmica obligatoria para Zona 3 RM (Art. 4.1.10 OGUC & Ley 21.305): techumbre U <= 0.38 W/m²K (R100 >= 260), aislación perimetral y barrera de vapor continua.'
        },
        {
            num: 'HITO 3',
            title: 'Revisión DOM (30 Días Hábiles) y Subsanación de Acta de Observaciones',
            desc: 'La DOM dispone de un plazo legal de 30 días hábiles para revisar el expediente (reducible a 15 días hábiles con Revisor Independiente). Si emite Acta de Observaciones, el patrocinante cuenta con un máximo de 60 días para subsanarlas y evitar el rechazo o caducidad.'
        },
        {
            num: 'HITO 4',
            title: 'Pago de Derechos (1,5% Tabla MINVU), Aviso de Inicio de Obras y Letrero',
            desc: 'Aprobado el expediente, se gira el 1,5% del presupuesto oficial calculado con la Tabla de Costos Unitarios del MINVU (para Obra Nueva). Con el permiso retirado, se presenta el Aviso de Inicio de Obras, se abre el Libro de Obras y se instala el letrero reglamentario antes de excavar.'
        }
    ];

    for (const h of hitos) {
        const descH = doc.heightOfString(h.desc, { width: 446, lineGap: 1.4 });
        const cardH = Math.max(54, descH + 26);
        doc.save().fillOpacity(0.04).roundedRect(45, y, 522, cardH, 5).fill(COLORS.navy).restore();
        doc.save().strokeOpacity(0.18).roundedRect(45, y, 522, cardH, 5).stroke(COLORS.navy).restore();

        doc.roundedRect(53, y + 10, 50, 18, 3).fill(COLORS.cyan);
        doc.fontSize(7.5).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(h.num, 53, y + 15, { width: 50, align: 'center' });

        doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(h.title, 112, y + 9, { width: 446 });
        doc.fontSize(7.8).font('Helvetica').fillColor(COLORS.navy)
            .text(h.desc, 112, y + 22, { width: 446, lineGap: 1.4 });

        y += cardH + 7;
    }

    // Sección 2: Diferenciación por Alcance
    y = drawSectionTitle(
        doc,
        y + 4,
        '2. Diferenciación por Alcance: ¿Qué Permiso Necesita Tu Proyecto?',
        'Confundir el régimen legal genera reparos en DOM o presupuestos mal dimensionados.'
    );

    const alcances = [
        {
            title: 'Permiso de Edificación Completo',
            tag: 'Obra Nueva / >100 m²',
            text: 'Obligatorio en casas nuevas y ampliaciones mayores a 100 m² o con alteración de estructura principal. Exige expediente completo, cálculo sísmico y 1,5% de derechos municipales.'
        },
        {
            title: 'Permiso de Obra Menor (Art. 5.1.4 OGUC)',
            tag: 'Ampliación <= 100 m²',
            text: 'Tramitación simplificada aplicable a ampliaciones habitacionales de hasta 100 m² edificados acumulados que no comprometan elementos soportantes principales ni superen rasantes.'
        },
        {
            title: 'Remodelación Interior / Mantención',
            tag: 'Sin permiso DOM',
            text: 'Cambios de terminaciones, tabiques no estructurales o recintos interiores sin ampliar m² ni alterar fachada/estructura. Requiere inspección técnica de redes y certificación SEC si interviene gas/luz.'
        }
    ];

    const colW = 168.5;
    const colGap = 8;
    const alcanceBoxH = 118;
    alcances.forEach((item, idx) => {
        const bx = 45 + idx * (colW + colGap);
        doc.roundedRect(bx, y, colW, alcanceBoxH, 5).fill(COLORS.white);
        doc.save().strokeOpacity(0.22).roundedRect(bx, y, colW, alcanceBoxH, 5).stroke(COLORS.navy).restore();
        doc.rect(bx, y, colW, 20).fill(idx === 1 ? COLORS.cyan : COLORS.navy);
        doc.fontSize(7.5).font('Helvetica-Bold').fillColor(idx === 1 ? COLORS.dark : COLORS.white)
            .text(item.tag, bx + 6, y + 6, { width: colW - 12, align: 'center' });
        doc.fontSize(8.2).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(item.title, bx + 8, y + 26, { width: colW - 16 });
        doc.save().fontSize(7.4).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy)
            .text(item.text, bx + 8, y + 48, { width: colW - 16, lineGap: 1.4 })
            .restore();
    });

    drawPageFooter(doc);

    // ==================== PÁGINA 2 ====================
    doc.addPage({ size: 'LETTER', margins: { top: 40, bottom: 24, left: 45, right: 45 } });
    drawPageHeader(doc, 'GUÍA TÉCNICA DOM · N° 1', 2, 2);

    // Sección 3: Pre-factibilidades Críticas en Parcelas RM
    let y2 = drawSectionTitle(
        doc,
        92,
        '3. Pre-factibilidades Críticas en Parcelas y Sectores Periurbanos de la RM',
        'Antes de comprar terreno o proyectar en Pirque, Chicureo/Colina, Buin, Paine, Talagante, Peñaflor, Isla de Maipo, Lampa, Curacaví o Melipilla, verifica estas 3 habilitaciones previas:'
    );

    const prefactibilidades = [
        {
            title: 'Resolución Sanitaria SEREMI de Salud RM (Alcantarillado y Agua Particular)',
            text: 'En terrenos sin red pública de alcantarillado, la DOM exige proyecto sanitario particular aprobado por la SEREMI de Salud (fosa séptica con drenes de infiltración o planta de tratamiento + pozo absorbente), junto con prueba de absorción de suelo.'
        },
        {
            title: 'Certificado de Factibilidad de Agua Potable Rural (APR) o Concesionaria',
            text: 'Todo permiso exige acreditar suministro continuo mediante certificado vigente de APR local, Aguas Andinas / SMAPA, o acreditación legal de derechos de aprovechamiento y potabilidad cuando exista noria o pozo profundo.'
        },
        {
            title: 'Informes SAG y SEREMI MINVU — Art. 55 LGUC (Suelo Rural / Parcelas de Agrado)',
            text: 'En predios fuera del límite urbano (ej. parcelas D.L. 3.516), la autorización para construir vivienda o segunda casa puede requerir Informe Favorable para la Construcción (IFC) ante SAG y SEREMI de Vivienda antes del ingreso en la DOM.'
        }
    ];

    for (const pf of prefactibilidades) {
        const textH = doc.heightOfString(pf.text, { width: 492, lineGap: 1.4 });
        const boxH = textH + 28;
        doc.save().fillOpacity(0.08).roundedRect(45, y2, 522, boxH, 5).fill(COLORS.cyan).restore();
        doc.save().strokeOpacity(0.35).roundedRect(45, y2, 522, boxH, 5).stroke(COLORS.cyan).restore();
        doc.fontSize(8.8).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(`• ${pf.title}`, 57, y2 + 8, { width: 498 });
        doc.fontSize(7.8).font('Helvetica').fillColor(COLORS.navy)
            .text(pf.text, 57, y2 + 21, { width: 498, lineGap: 1.4 });
        y2 += boxH + 7;
    }

    // Sección 4: Enfoque Cuatropuntas — Suma Alzada, Etapas DOM y Criterios de Presupuesto
    y2 = drawSectionTitle(
        doc,
        y2 + 6,
        '4. Cómo Cuatropuntas Absorbe Arquitectura, Cálculo y Gestión DOM a Suma Alzada',
        'El expediente técnico y la obra quedan coordinados bajo un único responsable técnico y presupuesto cerrado.'
    );

    // Bloque comparativo 3 columnas por etapa de planos
    const etapas = [
        {
            title: 'Etapa Idea (Desde Cero)',
            badge: '+8% sobre base',
            text: 'Diseño, cálculo y gestión DOM completa: desde Permiso de Edificación hasta Certificado de Recepción Final Definitiva (Casas Nuevas y Ampliaciones).'
        },
        {
            title: 'Con Planos Listos',
            badge: '-3% descuento técnico',
            text: 'Con planos definidos, asumimos cálculo estructural y ciclo DOM completo desde Permiso hasta Certificado de Recepción Final Definitiva.'
        },
        {
            title: 'Permiso Listo / Arq. Propio',
            badge: '-6% descuento técnico',
            text: 'Modalidad solo ejecución a Suma Alzada con entrega de carpeta técnica del constructor; la gestión DOM sigue bajo tu patrocinante externo.'
        }
    ];

    const eH = 92;
    etapas.forEach((et, idx) => {
        const ex = 45 + idx * (colW + colGap);
        doc.save().fillOpacity(0.04).roundedRect(ex, y2, colW, eH, 5).fill(COLORS.navy).restore();
        doc.save().strokeOpacity(0.22).roundedRect(ex, y2, colW, eH, 5).stroke(COLORS.navy).restore();
        doc.fontSize(8.2).font('Helvetica-Bold').fillColor(COLORS.navy)
            .text(et.title, ex + 8, y2 + 8, { width: colW - 16 });
        doc.fontSize(7.5).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(et.badge, ex + 8, y2 + 20, { width: colW - 16 });
        doc.save().fontSize(7.1).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy)
            .text(et.text, ex + 8, y2 + 33, { width: colW - 16, lineGap: 1.25 })
            .restore();
    });

    y2 += eH + 8;

    // Caja Matriz SSOT + Criterios de Presupuesto + Suma Alzada + Cláusula de Exclusión DOM
    const ssotH = 148;
    doc.roundedRect(45, y2, 522, ssotH, 6).fillAndStroke(COLORS.white, COLORS.navy);
    doc.rect(45, y2, 522, 22).fill(COLORS.navy);
    doc.fontSize(8.5).font('Helvetica-Bold').fillColor(COLORS.white)
        .text('Matriz Oficial Cuatropuntas (Valores Netos +IVA · Contrato Cerrado a Suma Alzada)', 55, y2 + 7, { width: 502 });

    const matrixLines = [
        '• Casas Nuevas (1 Piso): Acero Galvanizado desde 19 UF/m²  |  Panel SIP desde 21 UF/m²  |  Albañilería desde 25 UF/m².',
        '• Segundos Pisos y Ampliaciones: Acero Galvanizado desde 22 UF/m²  |  Panel SIP desde 24 UF/m²  |  Albañilería desde 27 UF/m².',
        '• Quinchos y Terrazas: Madera o Acero Galvanizado desde 12 UF/m²  |  Albañilería desde 15 UF/m²  ·  Remodelaciones (>25 m²): 11 / 13 UF/m².',
        '• Criterios de Presupuesto: Los valores son estimativos y se calculan según tipo de obra, tipo de terreno, valor de suelo, lejanía de la urbe de Santiago, escala (<40 m²: +8%) y etapa de planimetría/DOM.',
        '• Nota de Alcance: Derechos municipales (1,5% tabla MINVU) y empalmes se transparentan por separado al costo real del servicio.',
        '• Cláusula de Exclusión DOM: La Recepción Final Definitiva cubre solo obras ejecutadas por Cuatropuntas según planos aprobados; si el mandante/terceros ejecutan obras anexas no contratadas (quinchos, piscinas, ampliaciones o paisajismo/exteriores) o existen preexistencias sin regularizar, Cuatropuntas no tramitará la Recepción Final.'
    ];

    let my = y2 + 27;
    doc.fontSize(7.1).font('Helvetica').fillColor(COLORS.navy);
    for (const line of matrixLines) {
        doc.text(line, 55, my, { width: 502 });
        my += doc.heightOfString(line, { width: 502 }) + 2;
    }

    y2 += ssotH + 8;

    // Bloque QR y CTA final
    drawQrConversionBox(
        doc,
        y2,
        '¿Listo para evaluar la factibilidad DOM de tu terreno o ampliación?',
        'Calcula tu estimación paramétrica preliminar por comuna en el cotizador oficial o agenda una visita técnica en terreno con nuestro equipo.'
    );

    drawPageFooter(doc);
    const pageCount = doc.bufferedPageRange().count;
    doc.end();

    const buffer = await bufferPromise;
    fs.writeFileSync(outputPath, buffer);
    return { path: outputPath, bytes: buffer.length, pages: pageCount };
}

/**
 * Genera el PDF 2: Checklist Oficial de Recepción Final Municipal DOM (2 páginas exactas).
 */
async function buildChecklistRecepcionPdf(outputPath) {
    const { doc, bufferPromise } = createLetterDoc({
        title: 'Checklist Oficial de Recepción Final Municipal (DOM) | Constructora Cuatropuntas',
        subject: 'Ruta en 6 pasos, certificados SEC TE1/TC6, errores fatales de inspección e impacto en bancos y seguros',
        keywords: 'Recepción Final DOM, SEC TE1, SEC TC6, Art 5.2.6, Libro de Obras Art 1.2.9, Art 5.8.3 OGUC, CBR, Cuatropuntas'
    });

    // ==================== PÁGINA 1 ====================
    drawPageHeader(doc, 'CHECKLIST DOM · N° 2', 1, 2);

    // Banner Título
    doc.roundedRect(45, 90, 522, 68, 6).fill(COLORS.navy);
    doc.fontSize(15).font('Helvetica-Bold').fillColor(COLORS.white)
        .text('Checklist Oficial de Recepción Final Municipal (DOM)', 60, 102, { width: 492 });
    doc.fontSize(9.5).font('Helvetica').fillColor(COLORS.cyan)
        .text('Cómo aprobar la inspección municipal a la primera y habilitar tu propiedad para bancos y seguros.', 60, 123, { width: 492 });
    doc.save().fontSize(7.8).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.white)
        .text('Guía verificable paso a paso para viviendas nuevas, segundos pisos y ampliaciones en la Región Metropolitana.', 60, 139, { width: 492 })
        .restore();

    // Sección 1: Ruta Completa en 6 Pasos
    let y = drawSectionTitle(
        doc,
        172,
        '1. Ruta Completa en 6 Pasos y Certificados Obligatorios',
        'Ninguna edificación se considera legalmente terminada ni habitable sin reunir esta carpeta antes de solicitar inspección en terreno.'
    );

    const steps = [
        {
            paso: 'Paso 1 · Certificado Eléctrico SEC TE1',
            desc: 'Declaración de instalación interior inscrita en la Superintendencia de Electricidad y Combustibles por instalador autorizado Clase A o B, coincidente con los circuitos y potencia ejecutados en tablero.'
        },
        {
            paso: 'Paso 2 · Certificado de Gas SEC TC6 (Sello Verde)',
            desc: 'Certificación de redes interiores de gas, artefactos (calefont, caldera, cocina), ductos de evacuación de gases y rejillas de ventilación reglamentarias ante la SEC.'
        },
        {
            paso: 'Paso 3 · Recepción de Agua Potable y Alcantarillado',
            desc: 'Certificado de dotación e instalaciones emitido por Aguas Andinas / SMAPA / APR correspondiente, o Resolución de Recepción Definitiva de la SEREMI de Salud RM para fosa séptica y agua particular en parcelas.'
        },
        {
            paso: 'Paso 4 · Certificado de Número Municipal y Rol SII',
            desc: 'Asignación formal de numeración domiciliaria en el municipio (cuando corresponda a obra nueva) y tramitación de actualización de superficie edificada / avalúo (Rol) ante el Servicio de Impuestos Internos.'
        },
        {
            paso: 'Paso 5 · Expediente Profesional de Término de Obra (OGUC)',
            desc: 'Tres documentos críticos: (a) Informe del Arquitecto (Art. 5.2.6 OGUC) acreditando fiel cumplimiento del permiso aprobado; (b) Libro de Obras completo y foliado (Art. 1.2.9 OGUC); y (c) Informe de Medidas de Gestión y Control de Calidad del Constructor (Art. 5.8.3 OGUC) con patente profesional vigente.'
        },
        {
            paso: 'Paso 6 · Inspección DOM en Terreno, Certificado Definitivo e Inscripción CBR',
            desc: 'Revisión presencial del inspector municipal DOM contrastando obra vs. planos aprobados. Emitido el Certificado de Recepción Definitiva, se archiva e inscribe en el Conservador de Bienes Raíces (CBR) y se libera el Rol actualizado.'
        }
    ];

    for (const s of steps) {
        const descH = doc.heightOfString(s.desc, { width: 472, lineGap: 1.4 });
        const boxH = Math.max(54, descH + 26);
        doc.save().fillOpacity(0.04).roundedRect(45, y, 522, boxH, 5).fill(COLORS.navy).restore();
        doc.save().strokeOpacity(0.18).roundedRect(45, y, 522, boxH, 5).stroke(COLORS.navy).restore();

        // Casilla vectorial verificable [ ]
        doc.roundedRect(57, y + 12, 16, 16, 3).lineWidth(1.5).fillAndStroke(COLORS.white, COLORS.cyan);

        doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.navy)
            .text(s.paso, 83, y + 9, { width: 472 });
        doc.fontSize(7.8).font('Helvetica').fillColor(COLORS.dark)
            .text(s.desc, 83, y + 22, { width: 472, lineGap: 1.4 });

        y += boxH + 7;
    }

    drawPageFooter(doc);

    // ==================== PÁGINA 2 ====================
    doc.addPage({ size: 'LETTER', margins: { top: 40, bottom: 24, left: 45, right: 45 } });
    drawPageHeader(doc, 'CHECKLIST DOM · N° 2', 2, 2);

    // Sección 2: Los 3 Errores Fatales
    let y2 = drawSectionTitle(
        doc,
        92,
        '2. Los 3 Errores Fatales que Provocan Rechazo Inmediato en Terreno',
        'Evita perder meses en reaperturas de faena o regularizaciones costosas evitando estas faltas críticas:'
    );

    const errores = [
        {
            num: 'ERROR 1',
            title: 'Modificar vanos, ventanas, distanciamientos o agregar m² sin Modificación de Proyecto',
            text: 'Abrir o correr una ventana hacia un medianero sin respetar el distanciamiento mínimo OGUC, techar una terraza/logia o alterar la superficie proyectada respecto del plano timbrado provoca rechazo inmediato del inspector DOM y obliga a tramitar modificación antes de recepcionar.'
        },
        {
            num: 'ERROR 2',
            title: 'Construir con contratistas informales sin Constructor con patente municipal vigente',
            text: 'Por ley, un maestro o contratista sin título profesional habilitante ni patente vigente al día no puede firmar el Libro de Obras (Art. 1.2.9) ni suscribir el Informe de Calidad del Art. 5.8.3 OGUC. Sin esas firmas legales, la carpeta de Recepción Final queda bloqueada en mesón.'
        },
        {
            num: 'ERROR 3',
            title: 'Omitir exigencias térmicas de Zona 3 RM y cortafuegos en adosamientos',
            text: 'No acreditar el espesor/densidad de aislación exigido por el Art. 4.1.10 OGUC, descuidar resistencia al fuego F-60/F-120 en muros adosados a deslinde o instalar artefactos a gas sin ventilación conforme a SEC TC6 detiene la emisión del certificado definitivo.'
        }
    ];

    for (const err of errores) {
        const textH = doc.heightOfString(err.text, { width: 432, lineGap: 1.4 });
        const boxH = Math.max(54, textH + 26);
        doc.roundedRect(45, y2, 522, boxH, 5).fillAndStroke(COLORS.dangerBg, COLORS.dangerBorder);

        doc.roundedRect(53, y2 + 10, 56, 18, 3).fill(COLORS.dangerText);
        doc.fontSize(7.2).font('Helvetica-Bold').fillColor(COLORS.white)
            .text(err.num, 53, y2 + 15, { width: 56, align: 'center' });

        doc.fontSize(8.8).font('Helvetica-Bold').fillColor(COLORS.dangerText)
            .text(err.title, 118, y2 + 9, { width: 440 });
        doc.fontSize(7.7).font('Helvetica').fillColor(COLORS.dark)
            .text(err.text, 118, y2 + 22, { width: 440, lineGap: 1.4 });

        y2 += boxH + 7;
    }

    // Sección 3: Impacto Patrimonial de No Tener Recepción Final
    y2 = drawSectionTitle(
        doc,
        y2 + 6,
        '3. Impacto Patrimonial de Construir o Ampliar sin Recepción Final',
        'Construir sin recepción municipal convierte una inversión de decenas de millones en activo irregular:'
    );

    const impactos = [
        {
            title: 'Bloqueo de Tasación Bancaria e Hipotecaria',
            text: 'Los bancos e instituciones financieras tasan en $0 los metros cuadrados sin Recepción Final DOM, impidiendo aprobar créditos hipotecarios, refinanciamientos o compraventas financiadas al futuro comprador.'
        },
        {
            title: 'Exclusión en Seguros de Incendio y Sismo',
            text: 'Ante un siniestro eléctrico o terremoto, las pólizas pueden objetar o rechazar la indemnización de construcciones que carecen de recepción municipal y certificación SEC TE1/TC6 acreditada.'
        },
        {
            title: 'Trabas en Empalmes Definitivos y Obras Futuras',
            text: 'Las empresas eléctricas y sanitarias exigen respaldo de permisos para empalmes definitivos, y la DOM bloquea nuevas ampliaciones o patentes mientras existan obras previas sin regularizar.'
        }
    ];

    const impW = 168.5;
    const impH = 104;
    impactos.forEach((imp, idx) => {
        const ix = 45 + idx * (impW + 8);
        doc.save().fillOpacity(0.04).roundedRect(ix, y2, impW, impH, 5).fill(COLORS.navy).restore();
        doc.save().strokeOpacity(0.20).roundedRect(ix, y2, impW, impH, 5).stroke(COLORS.navy).restore();
        doc.rect(ix, y2, impW, 4).fill(COLORS.navy);
        doc.fontSize(8.2).font('Helvetica-Bold').fillColor(COLORS.navy)
            .text(imp.title, ix + 8, y2 + 11, { width: impW - 16 });
        doc.save().fontSize(7.4).font('Helvetica').fillOpacity(0.72).fillColor(COLORS.navy)
            .text(imp.text, ix + 8, y2 + 34, { width: impW - 16, lineGap: 1.35 })
            .restore();
    });

    y2 += impH + 10;

    // Caja Respaldo Cuatropuntas + Alcance DOM Definitivo + Art. 18 LGUC
    const resH = 108;
    doc.save().fillOpacity(0.08).roundedRect(45, y2, 522, resH, 6).fill(COLORS.cyan).restore();
    doc.save().strokeOpacity(0.35).roundedRect(45, y2, 522, resH, 6).stroke(COLORS.cyan).restore();
    doc.fontSize(8.8).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('4. Respaldo Contractual Cuatropuntas: Ciclo DOM Completo, Exclusiones + Art. 18 LGUC', 56, y2 + 8, { width: 500 });
    doc.fontSize(7.1).font('Helvetica').fillColor(COLORS.navy)
        .text(
            '• Ciclo Completo (Idea +8% / Planos -3%) vs Solo Ejecución (-6%): Entregamos Libro de Obras (Art. 1.2.9), Informe del Arquitecto (Art. 5.2.6), Informe de Calidad del Constructor (Art. 5.8.3) y certificaciones SEC TE1/TC6. En etapas integrales gestionamos desde el Permiso hasta el Certificado de Recepción Final Definitiva (en -6% queda bajo patrocinante externo).\n' +
            '• Cláusula de Exclusión DOM: Cubre solo obras ejecutadas por Cuatropuntas según planos aprobados; si el mandante/terceros ejecutan obras anexas no contratadas (quinchos, piscinas, ampliaciones o paisajismo/obras exteriores) o existen preexistencias sin regularizar, Cuatropuntas no tramitará la Recepción Final.\n' +
            '• Contrato a Suma Alzada con Garantía Legal Art. 18 LGUC: 10 años en estructura soportante, 5 años en instalaciones y 3 años en terminaciones.',
            56,
            y2 + 22,
            { width: 500, lineGap: 1.35 }
        );

    y2 += resH + 8;

    // Bloque QR y CTA final
    drawQrConversionBox(
        doc,
        y2,
        '¿Necesitas construir con expediente listo para Recepción Final o regularizar tu proyecto?',
        'Cotiza tu proyecto llave en mano en nuestra web o agenda una visita técnica en terreno para evaluar estructura, normativa DOM y presupuesto cerrado.'
    );

    drawPageFooter(doc);
    const pageCount = doc.bufferedPageRange().count;
    doc.end();

    const buffer = await bufferPromise;
    fs.writeFileSync(outputPath, buffer);
    return { path: outputPath, bytes: buffer.length, pages: pageCount };
}

/**
 * Dibuja QR vectorial sin dependencias en PDFKit.
 */
function drawComparativaQrVector(doc, x, y, size, url) {
    const mat = generateQrMatrix(url);
    const n = mat.length;
    const cell = size / n;
    doc.save().fillColor(COLORS.white).rect(x - 3, y - 3, size + 6, size + 6).fill().restore();
    doc.save().fillColor(COLORS.dark);
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            if (mat[r][c]) {
                doc.rect(x + c * cell, y + r * cell, cell + 0.12, cell + 0.12).fill();
            }
        }
    }
    doc.restore();
}

/**
 * Compila PDF 3: Comparativa Real — Suma Alzada vs. Solo Mano de Obra (2 páginas Letter exactas).
 */
async function buildComparativaContratoPdf(outputPath) {
    const { doc, bufferPromise } = createLetterDoc({
        title: 'Comparativa Real: Suma Alzada vs. Solo Mano de Obra',
        subject: 'Guía práctica para evaluar contratos de construcción en la Región Metropolitana',
        keywords: 'suma alzada, solo mano de obra, contrato construccion, Santiago, Art 18 LGUC, DOM'
    });

    const cotizadorUrl = 'https://www.cuatropuntas.com/#cotizador';

    // ========================== PÁGINA 1 ==========================
    drawPageHeader(doc, 'GUÍA COMPARATIVA · N° 3', 1, 2);

    doc.roundedRect(45, 88, 522, 62, 7).fill(COLORS.navy);
    doc.rect(45, 88, 6, 62).fill(COLORS.cyan);
    doc.fontSize(16.5).font('Helvetica-Bold').fillColor(COLORS.white)
        .text('Suma Alzada vs. Solo Mano de Obra', 62, 99, { width: 492 });
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor(COLORS.cyan)
        .text('Lo que casi nadie calcula antes de partir una obra en la Región Metropolitana.', 62, 121, { width: 492 });
    doc.fontSize(7.6).font('Helvetica').fillColor('#CBD5E1')
        .text('Hay maestros y contratistas excelentes (nosotros trabajamos con ellos). La diferencia es quién absorbe compras, riesgos, normativa y garantía.', 62, 134, { width: 492 });

    doc.fontSize(10.8).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('1. Comparativa Lado a Lado: 7 Dimensiones Clave', 45, 162);
    doc.fontSize(7.8).font('Helvetica').fillColor('#475569')
        .text('Por qué un presupuesto 20–30% más bajo al inicio puede terminar costando más si no considera los riesgos que asume el propietario.', 45, 176);

    const tx = 45;
    let ty = 193;
    const colW = [112, 200, 210];
    doc.roundedRect(tx, ty, colW[0] + colW[1] + colW[2], 22, 3).fill(COLORS.navy);
    doc.fontSize(7.8).font('Helvetica-Bold').fillColor(COLORS.white)
        .text('DIMENSIÓN', tx + 8, ty + 7, { width: colW[0] - 12 });
    doc.fontSize(7.8).font('Helvetica-Bold').fillColor('#FCA5A5')
        .text('SOLO MANO DE OBRA', tx + colW[0] + 8, ty + 7, { width: colW[1] - 14 });
    doc.fontSize(7.8).font('Helvetica-Bold').fillColor(COLORS.cyan)
        .text('CONSTRUCTORA A SUMA ALZADA', tx + colW[0] + colW[1] + 8, ty + 7, { width: colW[2] - 14 });
    ty += 22;

    const rows = [
        ['Precio final y\nitemizado', 'Parece 20–30% menor al partir, pero suele ser abierto y sin cubicación exacta.', 'Precio total cerrado por itemizado. Cualquier extra requiere anexo firmado previo.'],
        ['Compras, mermas\ny fletes', 'El dueño compra, coordina despachos y paga 100% de errores, sobrantes o atrasos.', 'La constructora cubica, compra, coordina logística y absorbe mermas del proyecto.'],
        ['Continuidad y\nanticipos', 'Si el maestro toma otra obra, los anticipos y el costo de rehacer quedan en riesgo.', 'Pagos contra hitos físicos verificables en terreno y contrato con empresa responsable.'],
        ['Garantías ante\nfallas', 'Garantía dividida: maestro culpa al material y ferretería culpa a la instalación.', 'Un solo responsable legal: respaldo Art. 18 LGUC (10 años estructura, 5 instalaciones, 3 terminaciones).'],
        ['Accidentes en\nterreno', 'Sin contrato ni prevención de riesgos, la responsabilidad legal recae en el dueño.', 'Personal bajo contrato, protocolos de seguridad y prevención de riesgos en faena.'],
        ['Permisos DOM y\ncertificados SEC', 'Sin planos ni firma profesional, la DOM puede frenar la Recepción Final y la tasación.', 'En etapas Idea/Planos gestionamos Permiso y Recepción Final sobre nuestras obras + SEC TE1/TC6.'],
        ['Tu tiempo y\ngestión diaria', 'Exige tiempo para cotizar, retirar materiales y resolver imprevistos durante meses.', 'Dirección de obra profesional, Libro de Obras al día y reportes claros por etapa.']
    ];

    rows.forEach((r, idx) => {
        const rh = 33;
        const bg = idx % 2 === 0 ? '#FFFFFF' : '#F4F7FA';
        doc.rect(tx, ty, colW[0] + colW[1] + colW[2], rh).fill(bg);
        doc.save().strokeColor('#E2E8F0').lineWidth(0.6).rect(tx, ty, colW[0] + colW[1] + colW[2], rh).stroke().restore();
        doc.save().strokeColor('#E2E8F0').lineWidth(0.5)
            .moveTo(tx + colW[0], ty).lineTo(tx + colW[0], ty + rh)
            .moveTo(tx + colW[0] + colW[1], ty).lineTo(tx + colW[0] + colW[1], ty + rh)
            .stroke().restore();

        doc.fontSize(7.4).font('Helvetica-Bold').fillColor(COLORS.navy)
            .text(r[0], tx + 8, ty + 6, { width: colW[0] - 14, lineGap: 1.2 });
        doc.fontSize(7.0).font('Helvetica').fillColor('#334155')
            .text(r[1], tx + colW[0] + 8, ty + 5, { width: colW[1] - 16, lineGap: 1.2 });
        doc.fontSize(7.0).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(r[2], tx + colW[0] + colW[1] + 8, ty + 5, { width: colW[2] - 16, lineGap: 1.2 });
        ty += rh;
    });

    let ry = ty + 14;
    doc.fontSize(10.6).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('2. Los 4 Sobrecostos Ocultos del Trato Informal', 45, ry);
    doc.fontSize(7.6).font('Helvetica').fillColor('#475569')
        .text('El costo real no se mide en la primera boleta, sino al terminar, recepcionar y habitar la propiedad.', 45, ry + 13);
    ry += 27;

    const risks = [
        {
            n: 'RIESGO 1',
            title: 'Errores en compras, mermas y tiempos muertos',
            body: 'Si falta cerámica, perfiles o tornillos específicos, el equipo se detiene igual mientras pagas nuevos fletes. Cada error de cubicación o material dañado sale directo de tu presupuesto familiar.'
        },
        {
            n: 'RIESGO 2',
            title: 'Abandono a mitad de camino y sobrecosto por rehacer',
            body: 'Un trato verbal sin hitos ni retenciones expone tus anticipos. Cuando entra un segundo equipo a terminar una obra ajena, suele cobrar más caro para corregir lo que quedó sin respaldo.'
        },
        {
            n: 'RIESGO 3',
            title: 'Garantía dividida: nadie responde ante filtraciones o fallas',
            body: 'Si a los meses aparece una filtración o problema eléctrico, el instalador culpa al material y la tienda culpa a la instalación. Sin contrato integral, el arreglo termina pagándose dos veces.'
        },
        {
            n: 'RIESGO 4',
            title: 'Responsabilidad legal por accidentes y freno DOM',
            body: 'En obras sin contrato formal ni prevención de riesgos, cualquier accidente en tu terreno te expone legalmente como dueño. Además, sin planos aprobados, el banco puede tasar esos m² en $0.'
        }
    ];

    risks.forEach((rk, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const rx = 45 + col * 267;
        const cardY = ry + row * 86;
        doc.roundedRect(rx, cardY, 255, 76, 5).fill('#FEF2F2');
        doc.save().strokeColor('#FECACA').lineWidth(0.9).roundedRect(rx, cardY, 255, 76, 5).stroke().restore();
        doc.roundedRect(rx + 10, cardY + 8, 52, 14, 3).fill('#991B1B');
        doc.fontSize(6.5).font('Helvetica-Bold').fillColor(COLORS.white)
            .text(rk.n, rx + 10, cardY + 11.5, { width: 52, align: 'center' });
        doc.fontSize(7.9).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(rk.title, rx + 68, cardY + 8, { width: 177, lineGap: 0.9 });
        doc.fontSize(7.0).font('Helvetica').fillColor('#334155')
            .text(rk.body, rx + 10, cardY + 30, { width: 235, lineGap: 1.5 });
    });

    const noteY = ry + 178;
    doc.roundedRect(45, noteY, 522, 46, 5).fill('#ECFEFF');
    doc.save().strokeColor(COLORS.cyan).lineWidth(0.9).roundedRect(45, noteY, 522, 46, 5).stroke().restore();
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(COLORS.navy)
        .text('NOTA HONESTA: ¿Cuándo sí puede servir contratar solo mano de obra?', 56, noteY + 8, { width: 500 });
    doc.fontSize(7.0).font('Helvetica').fillColor('#1E293B')
        .text('En arreglos menores sin intervención estructural, de gas ni de electricidad, y cuando tú tienes experiencia técnica y tiempo para comprar y supervisar. En casas nuevas, ampliaciones, segundos pisos o remodelaciones con redes, el contrato a suma alzada protege tu patrimonio y tu tranquilidad.', 56, noteY + 20, { width: 500, lineGap: 1.4 });

    drawPageFooter(doc);

    // ========================== PÁGINA 2 ==========================
    doc.addPage();
    drawPageHeader(doc, 'GUÍA COMPARATIVA · N° 3', 2, 2);

    doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('3. Checklist: 7 Preguntas Antes de Firmar Cualquier Obra', 45, 90);
    doc.fontSize(7.8).font('Helvetica').fillColor('#475569')
        .text('Lleva esta lista cuando compares dos presupuestos: si faltan respuestas por escrito, el precio más bajo probablemente esconde partidas fuera.', 45, 105);

    const questions = [
        ['1', '¿El presupuesto viene itemizado partida por partida?', 'Exige desglose de fundaciones, estructura, aislación térmica, ventanas, redes sanitarias/eléctricas y terminaciones.'],
        ['2', '¿Es contrato a suma alzada con precio total cerrado?', 'Verifica que cualquier obra extraordinaria requiera un anexo firmado y valorizado en UF antes de ejecutarse.'],
        ['3', '¿Los pagos están atados a hitos físicos verificables?', 'Evita entregar adelantos altos sin avance real en terreno (radier, estructura, techumbre, instalaciones, entrega).'],
        ['4', '¿Quién asume los errores de cubicación, mermas y fletes?', 'Debe quedar escrito si el mandante o la constructora paga los faltantes, despachos extra y pérdidas en obra.'],
        ['5', '¿Existe respaldo de prevención de riesgos y contratos?', 'Asegura que el personal cuente con medidas de seguridad, contrato y responsabilidad definida ante accidentes.'],
        ['6', '¿Quién gestiona el Permiso DOM, Libro de Obras y certificados SEC?', 'Define claramente si incluye arquitectura y Recepción Final (o si ya tienes arquitecto propio y permiso aprobado).'],
        ['7', '¿La garantía legal del Art. 18 de la LGUC queda por escrito?', 'La ley respalda hasta 10 años en estructura, 5 años en instalaciones y 3 años en terminaciones según contrato.']
    ];

    let qy = 118;
    questions.forEach((q) => {
        doc.roundedRect(45, qy, 522, 35, 4).fill('#F8FAFC');
        doc.save().strokeColor('#E2E8F0').lineWidth(0.7).roundedRect(45, qy, 522, 35, 4).stroke().restore();
        doc.save().strokeColor(COLORS.navy).lineWidth(1.2).roundedRect(55, qy + 10.5, 13, 13, 2).stroke().restore();
        doc.roundedRect(76, qy + 8.5, 18, 18, 9).fill(COLORS.cyan);
        doc.fontSize(8.0).font('Helvetica-Bold').fillColor(COLORS.dark)
            .text(q[0], 76, qy + 13.5, { width: 18, align: 'center' });
        doc.fontSize(8.0).font('Helvetica-Bold').fillColor(COLORS.navy)
            .text(q[1], 103, qy + 5.5, { width: 452 });
        doc.fontSize(6.9).font('Helvetica').fillColor('#475569')
            .text(q[2], 103, qy + 17.5, { width: 452, lineGap: 1.0 });
        qy += 40;
    });

    const my = qy + 10;
    doc.fontSize(10.6).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('4. Valores Referenciales Oficiales Cuatropuntas (Netos +IVA)', 45, my);
    doc.fontSize(7.4).font('Helvetica').fillColor('#475569')
        .text('Todos nuestros proyectos residenciales se ejecutan bajo contrato a suma alzada, itemizado cerrado y respaldo Art. 18 LGUC.', 45, my + 13);

    const boxM = my + 26;
    doc.roundedRect(45, boxM, 522, 120, 6).fill(COLORS.navy);
    doc.rect(45, boxM, 522, 3).fill(COLORS.cyan);

    const matrixItems = [
        ['Casas Nuevas (1 Piso · Llave en Mano)', 'Acero Galvanizado desde 19 UF/m²  ·  Panel SIP desde 21 UF/m²  ·  Albañilería Armada desde 25 UF/m²'],
        ['Casa Habitable (sin terminaciones finas · -4 UF/m²)', '1 Piso: Acero 15 / SIP 17 UF/m²  ·  2+ Pisos: Acero 18 / SIP 20 UF/m² (solo cerámica nacional)'],
        ['Segundos Pisos y Ampliaciones', 'Acero Galvanizado desde 22 UF/m²  ·  Panel SIP desde 24 UF/m²  ·  Albañilería desde 27 UF/m²'],
        ['Quinchos y Terrazas de Alto Estándar', 'Madera o Acero Galvanizado desde 12 UF/m²  ·  Albañilería / Acero Estructural desde 15 UF/m²'],
        ['Remodelaciones Integrales (>25 m²) y Recintos', 'Ligera 11 UF/m² · Sólida 13 UF/m²  |  Baño completo: 65–95 UF · Cocina integral: 90–160 UF']
    ];
    let mty = boxM + 9;
    matrixItems.forEach((mi) => {
        doc.fontSize(7.3).font('Helvetica-Bold').fillColor(COLORS.cyan).text(mi[0], 58, mty, { width: 496 });
        doc.fontSize(7.0).font('Helvetica').fillColor(COLORS.white).text(mi[1], 58, mty + 9.5, { width: 496 });
        mty += 21.5;
    });

    const exY = boxM + 128;
    doc.roundedRect(45, exY, 522, 42, 4).fill('#F1F5F9');
    doc.save().strokeColor('#CBD5E1').lineWidth(0.7).roundedRect(45, exY, 522, 42, 4).stroke().restore();
    doc.fontSize(6.7).font('Helvetica').fillColor('#334155')
        .text(
            'Alcance Municipal DOM y Exclusiones: En Casas Nuevas y Ampliaciones (etapas Idea +8% / Planos -3%), la gestión cubre desde Permiso de Edificación hasta Certificado de Recepción Final Definitiva exclusivamente sobre obras ejecutadas por Cuatropuntas (derechos municipales 1,5% tabla MINVU y empalmes aparte al costo real). Solo Ejecución (-6%) entrega carpeta técnica del constructor. Si existen obras anexas no contratadas o preexistencias sin regularizar en el predio, Cuatropuntas no tramitará la Recepción Final. Valores referenciales netos +IVA sujetos a visita técnica.',
            54, exY + 6.5, { width: 504, lineGap: 1.4 }
        );

    const cy = exY + 50;
    doc.roundedRect(45, cy, 522, 86, 6).fill('#F8FAFC');
    doc.save().strokeColor(COLORS.navy).lineWidth(0.9).roundedRect(45, cy, 522, 86, 6).stroke().restore();
    doc.rect(45, cy, 6, 86).fill(COLORS.cyan);

    doc.fontSize(10.0).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('¿Quieres cotizar tu proyecto a suma alzada con números claros?', 62, cy + 10, { width: 390 });
    doc.fontSize(7.4).font('Helvetica').fillColor('#334155')
        .text('Estima un rango preliminar en UF (+IVA) según comuna de la RM o agenda una visita técnica en terreno con nuestro equipo.', 62, cy + 25, { width: 390, lineGap: 1.3 });

    doc.roundedRect(62, cy + 50, 148, 24, 4).fill(COLORS.cyan);
    doc.fontSize(7.8).font('Helvetica-Bold').fillColor(COLORS.dark)
        .text('Ir al Cotizador Oficial', 62, cy + 58.5, { width: 148, align: 'center', link: cotizadorUrl });

    doc.roundedRect(218, cy + 50, 148, 24, 4).fill(COLORS.navy);
    doc.fontSize(7.8).font('Helvetica-Bold').fillColor(COLORS.white)
        .text('Agendar Visita Técnica', 218, cy + 58.5, { width: 148, align: 'center', link: LINKS.calendar });

    doc.fontSize(7.0).font('Helvetica-Bold').fillColor(COLORS.navy)
        .text('WhatsApp:\n+56 9 2738 4075', 376, cy + 52, { width: 88, link: LINKS.whatsapp });

    drawComparativaQrVector(doc, 480, cy + 9, 58, LINKS.calendar);
    doc.fontSize(6.2).font('Helvetica-Bold').fillColor('#475569')
        .text('Escanea para agendar', 466, cy + 71, { width: 86, align: 'center' });

    drawPageFooter(doc);
    const pageCount = doc.bufferedPageRange().count;
    doc.end();

    const buffer = await bufferPromise;
    fs.writeFileSync(outputPath, buffer);
    return { path: outputPath, bytes: buffer.length, pages: pageCount };
}

/**
 * Compila los 3 Lead Magnets PDF en public/guias/.
 */
async function buildLeadMagnets(targetDir = OUTPUT_DIR) {
    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }

    const guia1Path = path.join(targetDir, 'guia-permiso-edificacion-rm.pdf');
    const guia2Path = path.join(targetDir, 'checklist-recepcion-final-dom.pdf');
    const guia3Path = path.join(targetDir, 'comparativa-suma-alzada-vs-mano-obra.pdf');

    const res1 = await buildPermisoEdificacionPdf(guia1Path);
    const res2 = await buildChecklistRecepcionPdf(guia2Path);
    const res3 = await buildComparativaContratoPdf(guia3Path);

    return {
        guiaPermiso: res1,
        checklistRecepcion: res2,
        comparativaContrato: res3
    };
}

if (require.main === module) {
    buildLeadMagnets()
        .then((res) => {
            console.log(`✅ [LEAD MAGNETS] PDF 1 generado: ${res.guiaPermiso.path} (${res.guiaPermiso.pages} páginas, ${res.guiaPermiso.bytes} bytes)`);
            console.log(`✅ [LEAD MAGNETS] PDF 2 generado: ${res.checklistRecepcion.path} (${res.checklistRecepcion.pages} páginas, ${res.checklistRecepcion.bytes} bytes)`);
            console.log(`✅ [LEAD MAGNETS] PDF 3 generado: ${res.comparativaContrato.path} (${res.comparativaContrato.pages} páginas, ${res.comparativaContrato.bytes} bytes)`);
            process.exit(0);
        })
        .catch((err) => {
            console.error(`❌ [LEAD MAGNETS ERROR]: ${err.message}`);
            process.exit(1);
        });
}

module.exports = {
    buildLeadMagnets,
    buildPermisoEdificacionPdf,
    buildChecklistRecepcionPdf,
    buildComparativaContratoPdf,
    OUTPUT_DIR
};

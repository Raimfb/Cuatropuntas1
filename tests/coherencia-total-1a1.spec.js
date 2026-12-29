const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/**
 * Coherencia Total 1:1 (Oferta ↔ Entregable) — Principio VI de docs/constitution.md y AGENTS.md §7.
 * Recorre la matriz Categoría × Materialidad y verifica que correo al lead, aviso interno y PDF
 * conservan el tipo de proyecto, la materialidad literal, la tarifa UF/m² y los textos propios
 * de la categoría, sin sustituciones ni texto cruzado.
 */

const ROOT = path.resolve(__dirname, '..');
const quote = require(path.join(ROOT, 'api', 'quote.js'));

const AREA = 40;
const COMUNA = 'Puente Alto';
const BASE_CLIENT = {
  nombre: 'María Fernanda Soto',
  email: 'maria@ejemplo.cl',
  telefono: '+56912345678',
  area: AREA,
  pisos: 1,
  terminaciones: 'Estandar',
  comuna: COMUNA,
  permisos: 'Idea'
};

const MATRIX = [
  { tipo: 'Casa Nueva', tipoComercial: 'Casa Nueva', sistema: 'AceroGalvanizado', tarifa: 19, label: 'Acero Galvanizado Estructural' },
  { tipo: 'Casa Nueva', tipoComercial: 'Casa Nueva', sistema: 'SIP', tarifa: 21, label: 'Panel SIP Termoacústico' },
  { tipo: 'Casa Nueva', tipoComercial: 'Casa Nueva', sistema: 'Albanileria', tarifa: 25, label: 'Albañilería Tradicional / Hormigón' },
  { tipo: 'Ampliacion', tipoComercial: 'Ampliación', sistema: 'AceroGalvanizado', tarifa: 22, label: 'Acero Galvanizado Estructural' },
  { tipo: 'Ampliacion', tipoComercial: 'Ampliación', sistema: 'SIP', tarifa: 24, label: 'Panel SIP Termoacústico' },
  { tipo: 'Ampliacion', tipoComercial: 'Ampliación', sistema: 'Albanileria', tarifa: 27, label: 'Albañilería Tradicional / Hormigón' },
  { tipo: 'Quincho', tipoComercial: 'Quincho', sistema: 'Madera', tarifa: 12, label: 'Madera' },
  { tipo: 'Quincho', tipoComercial: 'Quincho', sistema: 'AceroGalvanizado', tarifa: 12, label: 'Acero Galvanizado' },
  { tipo: 'Quincho', tipoComercial: 'Quincho', sistema: 'Albanileria', tarifa: 15, label: 'Albañilería / Acero Estructural' },
  { tipo: 'Remodelacion', tipoComercial: 'Remodelación', sistema: 'AceroGalvanizado', tarifa: 11, label: 'Intervención en Tabiquería Liviana' },
  { tipo: 'Remodelacion', tipoComercial: 'Remodelación', sistema: 'SIP', tarifa: 13, label: 'Intervención Mixta' },
  { tipo: 'Remodelacion', tipoComercial: 'Remodelación', sistema: 'Albanileria', tarifa: 13, label: 'Intervención en Muros Sólidos / Albañilería' }
];

function extractPdf(buffer) {
  let fullText = '';
  const binaryStr = buffer.toString('binary');
  const markerRe = /stream\r?\n/g;
  let match;
  while ((match = markerRe.exec(binaryStr)) !== null) {
    const payloadStart = match.index + match[0].length;
    const dictSlice = binaryStr.slice(Math.max(0, match.index - 200), match.index);
    const lenMatch = dictSlice.match(/\/Length\s+(\d+)\b/);
    let streamData = null;

    if (lenMatch) {
      const len = Number(lenMatch[1]);
      streamData = Buffer.from(binaryStr.slice(payloadStart, payloadStart + len), 'binary');
      markerRe.lastIndex = payloadStart + len;
    } else {
      const endIdx = binaryStr.indexOf('endstream', payloadStart);
      if (endIdx === -1) break;
      let raw = binaryStr.slice(payloadStart, endIdx);
      if (raw.endsWith('\r\n')) raw = raw.slice(0, -2);
      else if (raw.endsWith('\n')) raw = raw.slice(0, -1);
      streamData = Buffer.from(raw, 'binary');
      markerRe.lastIndex = endIdx + 9;
    }

    try { streamData = zlib.inflateSync(streamData); } catch (e) { /* stream sin compresión */ }
    for (const tm of streamData.toString('latin1').matchAll(/<([0-9a-fA-F]+)>/g)) {
      fullText += Buffer.from(tm[1], 'hex').toString('latin1') + ' ';
    }
  }
  const flat = fullText.replace(/\s+/g, ' ').trim();
  return { flat, compact: flat.replace(/\s/g, '') };
}

function pdfPageCount(buffer) {
  const matches = buffer.toString('binary').match(/\/Type\s*\/Page(?!\w)/g);
  return matches ? matches.length : 0;
}

function buildClient(row, extra = {}) {
  return quote.generateEmailData({ ...BASE_CLIENT, tipo: row.tipo, sistema: row.sistema, ...extra });
}

function buildAdmin(row, q, extra = {}) {
  const commercial = quote.resolveCommercialLabels({ tipo: row.tipo, sistema: row.sistema, area: AREA, permisos: 'Idea' });
  return quote.generateAdminEmailData({
    nombre: BASE_CLIENT.nombre,
    firstName: 'María',
    email: BASE_CLIENT.email,
    telefono: BASE_CLIENT.telefono,
    commercial,
    espacios_remodelar: '',
    terminaciones: 'Estandar',
    comunaHuman: q.comunaHuman,
    permisosData: q.permisosData,
    minUF: q.minUF,
    maxUF: q.maxUF,
    notasAlcance: q.notasAlcance,
    ...extra
  });
}

function buildPdf(row, extra = {}) {
  return quote.generatePdfBuffer({ ...BASE_CLIENT, tipo: row.tipo, sistema: row.sistema, ...extra });
}

// Marcadores de resumen comercial exclusivos de cada categoría (para detectar texto cruzado)
const CATEGORY_MARKERS = {
  'Casa Nueva': 'Casa Nueva (',
  'Ampliación': 'Ampliación en ',
  'Quincho': 'Quincho (',
  'Remodelación': 'Remodelación ('
};

test.describe('Coherencia Total 1:1 (Oferta ↔ Entregable)', () => {

  test('T1: Matriz Categoría × Materialidad conserva tipo, materialidad, tarifa y exclusiones en correo, aviso interno y PDF', async () => {
    for (const row of MATRIX) {
      const ctx = `${row.tipo} / ${row.sistema}`;
      const q = quote.calculateQuote({ tipo: row.tipo, sistema: row.sistema, area: AREA, pisos: 1, terminaciones: 'Estandar', comuna: COMUNA, permisos: 'Idea' });

      // Tarifa exacta de la combinación (motor + total derivado de forma independiente)
      expect(q.baseUFm2, `${ctx}: tarifa base`).toBe(row.tarifa);
      const factorPermisos = quote.getPermisosData('Idea', row.tipo).factor;
      const totalEsperado = row.tarifa * AREA * factorPermisos;
      expect(q.totalEstimado, `${ctx}: total derivado de la tarifa ${row.tarifa} UF/m²`).toBeCloseTo(totalEsperado, 2);

      const commercial = quote.resolveCommercialLabels({ tipo: row.tipo, sistema: row.sistema, area: AREA, permisos: 'Idea' });
      expect(commercial.tipoComercial, `${ctx}: categoría`).toBe(row.tipoComercial);
      expect(commercial.sistemaComercial, `${ctx}: materialidad literal`).toBe(row.label);

      // Correo al lead
      const email = buildClient(row);
      expect(email.subject, `${ctx}: asunto conserva categoría`).toContain(row.tipo);
      const expectedTerm = (row.tipoComercial === 'Casa Nueva' || row.tipoComercial === 'Ampliación') ? 'Estándar Llave en Mano' : 'Estándar';
      expect(email.html, `${ctx}: correo conserva materialidad literal`).toContain(`${row.label} (${expectedTerm})`);
      expect(email.html, `${ctx}: correo conserva rango UF/tarifa`).toContain(`${q.minUF} a ${q.maxUF} UF`);

      // Aviso interno
      const admin = buildAdmin(row, q);
      expect(admin.subject, `${ctx}: aviso interno conserva materialidad`).toContain(row.label);
      expect(admin.html, `${ctx}: aviso interno conserva resumen`).toContain(row.label);
      expect(admin.subject, `${ctx}: aviso interno conserva rango`).toContain(`${q.minUF}-${q.maxUF} UF`);

      // PDF adjunto
      const pdf = await buildPdf(row);
      const { flat, compact } = extractPdf(pdf);
      expect(pdfPageCount(pdf), `${ctx}: PDF debe ser 1 página Letter`).toBe(1);
      expect(compact, `${ctx}: PDF conserva tipo de obra`).toContain(('Tipo de Obra: ' + row.tipo).replace(/\s/g, ''));
      expect(compact, `${ctx}: PDF conserva materialidad literal`).toContain(('Sistema Constructivo: ' + row.label).replace(/\s/g, ''));
      expect(compact, `${ctx}: PDF conserva rango UF/tarifa`).toContain(`${q.minUF}UF`);
      expect(compact, `${ctx}: PDF conserva rango UF/tarifa`).toContain(`${q.maxUF}UF`);

      // Sin texto cruzado entre categorías
      for (const [markerCategory, marker] of Object.entries(CATEGORY_MARKERS)) {
        if (markerCategory === row.tipoComercial) continue;
        expect(email.html, `${ctx}: correo no debe heredar "${marker}"`).not.toContain(marker);
        expect(compact, `${ctx}: PDF no debe heredar "${marker}"`).not.toContain(marker.replace(/\s/g, ''));
      }
      if (row.tipoComercial !== 'Quincho') {
        expect(email.html, `${ctx}: correo no debe heredar exclusiones de quincho`).not.toContain('Quincho Base Incluye');
        expect(compact, `${ctx}: PDF no debe heredar exclusiones de quincho`).not.toContain('AlcanceEspecíficodePartidas(Quincho');
      } else {
        // Quincho entrega sus propias exclusiones (redes, electricidad, piedra natural) y no las de otra categoría
        expect(compact, `${ctx}: PDF incluye exclusiones propias de quincho`).toContain('piedranatural');
        expect(compact, `${ctx}: PDF incluye alcance propio de quincho`).toContain('AlcanceEspecíficodePartidas(Quincho');
      }
    }
  });

  test('T2: Quinchos — Madera 12 / Acero Galvanizado 12 / Albañilería 15 con etiqueta literal y sin sustitución', async () => {
    const scenarios = [
      { sistema: 'Madera', tarifa: 12, label: 'Madera', asunto: 'Quincho en Madera' },
      { sistema: 'AceroGalvanizado', tarifa: 12, label: 'Acero Galvanizado', asunto: 'Quincho en Acero Galvanizado' },
      { sistema: 'Albanileria', tarifa: 15, label: 'Albañilería / Acero Estructural', asunto: 'Quincho en Albañilería' }
    ];
    const allLabels = scenarios.map((s) => s.label);

    for (const sc of scenarios) {
      const row = { tipo: 'Quincho', tipoComercial: 'Quincho', sistema: sc.sistema, tarifa: sc.tarifa, label: sc.label };
      const q = quote.calculateQuote({ tipo: 'Quincho', sistema: sc.sistema, area: 30, pisos: 1, terminaciones: 'Estandar', comuna: 'Maipú', permisos: 'Idea' });
      expect(q.baseUFm2, `Quincho ${sc.sistema}: tarifa`).toBe(sc.tarifa);

      const email = buildClient(row, { area: 30, comuna: 'Maipú' });
      expect(email.html).toContain(`${sc.label} (Estándar)`);
      expect(email.html).toContain(`${q.minUF} a ${q.maxUF} UF`);

      const pdf = await buildPdf(row, { area: 30, comuna: 'Maipú' });
      const { compact } = extractPdf(pdf);
      expect(pdfPageCount(pdf)).toBe(1);
      expect(compact).toContain(('Sistema Constructivo: ' + sc.label).replace(/\s/g, ''));
      expect(compact).toContain('Tipo de Obra: Quincho'.replace(/\s/g, ''));
      // Textos propios de quincho (alcance base + exclusiones)
      expect(compact).toContain('radierdehormigón');
      expect(compact).toContain('piedranatural');

      // Jamás se sustituye por otra de las materialidades de quincho
      for (const other of allLabels.filter((l) => l !== sc.label)) {
        expect(compact, `Quincho ${sc.sistema}: PDF no debe sustituir por ${other}`).not.toContain(('Sistema Constructivo: ' + other).replace(/\s/g, ''));
        expect(email.html, `Quincho ${sc.sistema}: correo no debe sustituir por ${other}`).not.toContain(`${other} (Estándar)`);
      }
      expect(email.subject).toContain('Quincho');
    }
  });

  test('T3: Aislamiento — Casa Nueva, Ampliación y Remodelación no ofrecen ni aceptan Madera', async () => {
    const wizardSrc = fs.readFileSync(path.join(ROOT, 'public', 'quote-wizard.js'), 'utf8');
    const keys = ["'Casa Nueva': {", "'Ampliacion': {", "'Remodelacion': {", "'Quincho': {"];
    const idx = keys.map((k) => wizardSrc.indexOf(k));
    expect(idx.every((i) => i >= 0), 'Bloques de tipología presentes en quote-wizard.js').toBe(true);

    const segments = {};
    keys.forEach((k, i) => {
      const start = idx[i];
      const end = i + 1 < keys.length ? idx[i + 1] : wizardSrc.length;
      segments[k] = wizardSrc.slice(start, end);
    });

    for (const key of ["'Casa Nueva': {", "'Ampliacion': {", "'Remodelacion': {"]) {
      expect(segments[key], `${key} no debe ofrecer Madera`).not.toContain('value: "Madera"');
    }
    expect(segments["'Quincho': {"]).toContain('value: "Madera"');
    expect(segments["'Quincho': {"]).toContain('value: "AceroGalvanizado"');
    expect(segments["'Quincho': {"]).toContain('value: "Albanileria"');
    expect(segments["'Quincho': {"]).toContain('12 UF/m²');
    expect(segments["'Quincho': {"]).toContain('15 UF/m²');

    // /api/quote rechaza combinaciones inválidas con 400 explícito
    const handler = require(path.join(ROOT, 'api', 'quote.js'));
    const invoke = async (body) => {
      let statusCode = 200;
      let payload = null;
      const res = {
        setHeader: () => {},
        status(code) { statusCode = code; return this; },
        json(p) { payload = p; return this; },
        end() {}
      };
      await handler({ method: 'POST', headers: { 'x-forwarded-for': '127.0.0.1' }, body }, res);
      return { statusCode, payload };
    };

    for (const tipo of ['Casa Nueva', 'Ampliacion', 'Remodelacion']) {
      const res = await invoke({ ...BASE_CLIENT, tipo, sistema: 'Madera' });
      expect(res.statusCode, `${tipo} + Madera debe rechazarse`).toBe(400);
      expect(res.payload.error, `${tipo} + Madera debe explicar la whitelist`).toMatch(/Materialidad no permitida/i);
      expect(res.payload.error).toContain('Madera');
      expect(res.payload.error).toMatch(/Opciones válidas/i);
    }

    const quinchoSip = await invoke({ ...BASE_CLIENT, tipo: 'Quincho', sistema: 'SIP' });
    expect(quinchoSip.statusCode).toBe(400);
    expect(quinchoSip.payload.error).toMatch(/Materialidad no permitida para Quincho/i);
    expect(quinchoSip.payload.error).toContain('SIP');

    // MCP: Madera solo en quinchos; en quinchos tarifa 12 y etiqueta literal
    const mcp = require(path.join(ROOT, 'api', 'mcp.js'));
    const mcpCall = async (args) => {
      let payload = null;
      await mcp({ method: 'POST', body: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'cotizar_construccion', arguments: args } } }, {
        setHeader: () => {},
        status: () => ({ json: (d) => { payload = d; }, end: () => {} })
      });
      return payload?.result?.content?.[0]?.text || '';
    };

    const casaMadera = await mcpCall({ metros_cuadrados: 40, materialidad: 'madera', tipo_proyecto: 'casa_nueva', comuna: COMUNA });
    expect(casaMadera).toMatch(/madera solo aplica a quinchos/i);

    const quinchoMadera = await mcpCall({ metros_cuadrados: 40, materialidad: 'madera', tipo_proyecto: 'quincho', comuna: COMUNA, permisos: 'Idea' });
    expect(quinchoMadera).toContain('480 UF');
    expect(quinchoMadera).toMatch(/en madera/i);
  });

  test('T4: Observaciones y recintos se reflejan con exactitud y sin cruce entre categorías', async () => {
    const notasQuincho = 'Quincho con parrilla a leña, mesón de 3 metros y enchufe exterior.';
    const quinchoRow = { tipo: 'Quincho', tipoComercial: 'Quincho', sistema: 'Madera', tarifa: 12, label: 'Madera' };

    const emailQuincho = buildClient(quinchoRow, { area: 30, notas: notasQuincho });
    expect(emailQuincho.html).toContain(notasQuincho);

    const qQuincho = quote.calculateQuote({ tipo: 'Quincho', sistema: 'Madera', area: 30, pisos: 1, terminaciones: 'Estandar', comuna: 'Maipú', permisos: 'Idea' });
    const adminQuincho = buildAdmin(quinchoRow, qQuincho, { notas: notasQuincho });
    expect(adminQuincho.html).toContain(notasQuincho);

    const pdfQuincho = await buildPdf(quinchoRow, { area: 30, notas: notasQuincho });
    const textoQuincho = extractPdf(pdfQuincho).compact;
    expect(textoQuincho).toContain('Observacionesdellead:Quinchoconparrillaaleña');
    expect(textoQuincho).toContain('mesónde3metros');

    // Redacción de datos de contacto en el PDF (sin teléfonos, enlaces ni correos)
    const pdfRedact = await buildPdf(quinchoRow, { area: 30, notas: 'Llamar al +56 9 1234 5678 o escribir a lead@ejemplo.cl' });
    const textoRedact = extractPdf(pdfRedact).compact;
    expect(textoRedact).toContain('[teléfonoomitido]');
    expect(textoRedact).toContain('[correoomitido]');
    expect(textoRedact).not.toContain('12345678');
    expect(textoRedact).not.toContain('lead@ejemplo.cl');

    // Quincho ignora recintos de remodelación (no hereda su campo)
    const emailCruzado = buildClient(quinchoRow, { area: 30, espacios_remodelar: 'Baño y cocina' });
    expect(emailCruzado.html).not.toContain('Recintos a remodelar:');
    expect(emailCruzado.html).not.toContain('Baño y cocina');
    const pdfCruzado = await buildPdf(quinchoRow, { area: 30, espacios_remodelar: 'Baño y cocina' });
    expect(extractPdf(pdfCruzado).compact).not.toContain('Recintos:');

    // Remodelación sí conserva sus recintos con exactitud
    const remodelaRow = { tipo: 'Remodelacion', tipoComercial: 'Remodelación', sistema: 'AceroGalvanizado', tarifa: 11, label: 'Intervención en Tabiquería Liviana' };
    const emailRemodela = buildClient(remodelaRow, { area: 28, espacios_remodelar: 'Baño y cocina' });
    expect(emailRemodela.html).toContain('Recintos a remodelar:');
    expect(emailRemodela.html).toContain('Baño y cocina');

    const pdfRemodela = await buildPdf(remodelaRow, { area: 28, espacios_remodelar: 'Baño y cocina' });
    const textoRemodela = extractPdf(pdfRemodela).compact;
    expect(textoRemodela).toContain('Recintos:Bañoycocina');
    expect(textoRemodela).not.toContain('AlcanceEspecíficodePartidas(Quincho');

    // Flujo real /api/quote: el PDF adjunto al correo conserva las observaciones del lead
    const nodemailer = require('nodemailer');
    const handler = require(path.join(ROOT, 'api', 'quote.js'));
    const origCreateTransport = nodemailer.createTransport;
    const origPass = process.env.ZOHO_PASS;
    const origWaToken = process.env.WHATSAPP_TOKEN;
    const sentMails = [];
    process.env.ZOHO_PASS = 'mock_pass_coherencia_1a1';
    // Nunca despachar alertas reales de WhatsApp durante las pruebas
    delete process.env.WHATSAPP_TOKEN;
    nodemailer.createTransport = () => ({ sendMail: async (mail) => { sentMails.push(mail); return { messageId: 'mock' }; } });
    try {
      const res = {
        statusCode: 200,
        body: null,
        setHeader: () => {},
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        end() {}
      };
      await handler({
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.3' },
        body: { ...BASE_CLIENT, tipo: 'Quincho', sistema: 'Madera', area: 30, notas: notasQuincho }
      }, res);

      expect(res.statusCode, 'flujo /api/quote responde 200').toBe(200);
      const clientMail = sentMails.find((m) => m.to === BASE_CLIENT.email);
      expect(clientMail, 'correo al lead despachado').toBeTruthy();
      expect(clientMail.subject).toContain('Quincho');
      const pdfAttachment = (clientMail.attachments || []).find((a) => a.contentType === 'application/pdf');
      expect(pdfAttachment, 'PDF adjunto al lead').toBeTruthy();
      const pdfFlujo = extractPdf(pdfAttachment.content).compact;
      expect(pdfFlujo).toContain('SistemaConstructivo:Madera');
      expect(pdfFlujo).toContain('Observacionesdellead:Quinchoconparrillaaleña');

      const adminMail = sentMails.find((m) => m.to === 'contacto@cuatropuntas.com');
      expect(adminMail, 'aviso interno despachado').toBeTruthy();
      expect(adminMail.subject).toContain('Quincho (30 m² · Madera)');
    } finally {
      nodemailer.createTransport = origCreateTransport;
      if (origPass === undefined) delete process.env.ZOHO_PASS;
      else process.env.ZOHO_PASS = origPass;
      if (origWaToken === undefined) delete process.env.WHATSAPP_TOKEN;
      else process.env.WHATSAPP_TOKEN = origWaToken;
    }
  });

  test('T5: Matriz negativa — /api/quote responde 400 y no despacha correos ante materialidades fuera de categoría', async () => {
    const nodemailer = require('nodemailer');
    const handler = require(path.join(ROOT, 'api', 'quote.js'));
    const origCreateTransport = nodemailer.createTransport;
    const origPass = process.env.ZOHO_PASS;
    const origWaToken = process.env.WHATSAPP_TOKEN;
    const sentMails = [];
    process.env.ZOHO_PASS = 'mock_pass_negativos_1a1';
    delete process.env.WHATSAPP_TOKEN;
    nodemailer.createTransport = () => ({ sendMail: async (mail) => { sentMails.push(mail); return { messageId: 'mock' }; } });

    const invoke = async (body) => {
      let statusCode = 200;
      let payload = null;
      const res = {
        setHeader: () => {},
        status(code) { statusCode = code; return this; },
        json(p) { payload = p; return this; },
        end() {}
      };
      await handler({ method: 'POST', headers: { 'x-forwarded-for': '127.0.0.4' }, body }, res);
      return { statusCode, payload };
    };

    const invalidas = [
      ['Casa Nueva', 'Madera'],
      ['Ampliacion', 'Madera'],
      ['Segundo Piso', 'Madera'],
      ['Remodelacion', 'Madera'],
      ['Quincho', 'SIP'],
      ['Casa Nueva', 'Covintec'],
      ['Ampliacion', 'Covintec'],
      ['Quincho', 'Covintec'],
      ['Casa Nueva', 'Mixto'],
      ['Casa Nueva', 'Material Inexistente']
    ];

    try {
      for (const [tipo, sistema] of invalidas) {
        const res = await invoke({ ...BASE_CLIENT, tipo, sistema });
        expect(res.statusCode, `${tipo} + ${sistema} debe responder 400`).toBe(400);
        expect(res.payload?.error || '', `${tipo} + ${sistema} debe explicar el rechazo`).toMatch(/Materialidad no permitida/i);
        expect(sentMails.length, `${tipo} + ${sistema} no debe despachar correos`).toBe(0);
      }

      const invalidasTerm = [
        ['Casa Nueva', 'Albanileria', 'Habitable'],
        ['Ampliacion', 'AceroGalvanizado', 'Habitable'],
        ['Ampliacion', 'SIP', 'Habitable'],
        ['Quincho', 'AceroGalvanizado', 'Habitable'],
        ['Quincho', 'Madera', 'Habitable'],
        ['Remodelacion', 'AceroGalvanizado', 'Habitable']
      ];
      for (const [tipo, sistema, terminaciones] of invalidasTerm) {
        const res = await invoke({ ...BASE_CLIENT, tipo, sistema, terminaciones });
        expect(res.statusCode, `${tipo} + ${sistema} + ${terminaciones} debe responder 400`).toBe(400);
        expect(res.payload?.error || '').toMatch(/Casa Habitable/i);
        expect(sentMails.length, `${tipo} + ${sistema} + ${terminaciones} no debe despachar correos`).toBe(0);
      }

      // Casa Nueva Habitable válida (AceroGalvanizado 15 UF/m² y SIP 17 UF/m²)
      const habAcero = await invoke({ ...BASE_CLIENT, tipo: 'Casa Nueva', sistema: 'AceroGalvanizado', area: 70, terminaciones: 'Habitable', comuna: 'Maipú', permisos: 'PermisoAprobado', notas: '' });
      expect(habAcero.statusCode, 'Casa Nueva + AceroGalvanizado + Habitable debe responder 200').toBe(200);
      const clienteHab = sentMails.filter((m) => m.to === BASE_CLIENT.email).pop();
      expect(clienteHab.html).toContain('Casa Habitable');
      expect(clienteHab.html).toContain('cerámica nacional');
      expect(clienteHab.html).toContain('Alcance Técnico de Partidas (Casa Nueva)');
      expect(clienteHab.html).not.toContain('Quincho / Terraza');

      // Alias legacy válido: "Metalcom" se normaliza silenciosamente a AceroGalvanizado y se acepta en Quincho sin emitir la marca
      const valido = await invoke({ ...BASE_CLIENT, tipo: 'Quincho', sistema: 'Metalcom', area: 40, notas: '' });
      expect(valido.statusCode, 'Quincho + Metalcom (alias legacy) debe aceptarse').toBe(200);
      const cliente = sentMails.filter((m) => m.to === BASE_CLIENT.email).pop();
      expect(cliente, 'correo del caso válido despachado').toBeTruthy();
      expect(cliente.html).toContain('Acero Galvanizado (Estándar)');
      expect(cliente.html).not.toMatch(/metalco[mn]/i);
    } finally {
      nodemailer.createTransport = origCreateTransport;
      if (origPass === undefined) delete process.env.ZOHO_PASS;
      else process.env.ZOHO_PASS = origPass;
      if (origWaToken === undefined) delete process.env.WHATSAPP_TOKEN;
      else process.env.WHATSAPP_TOKEN = origWaToken;
    }
  });

  test('T6: DOM del wizard — Madera solo en Quincho y Casa Habitable solo en Casa Nueva × Acero Galvanizado/SIP', async ({ page }) => {
    const casasUrl = 'file:///' + path.join(ROOT, 'public', 'servicios', 'casas-nuevas.html').replace(/\\/g, '/');
    await page.goto(casasUrl, { waitUntil: 'domcontentloaded' });

    const tipoSelect = page.locator('#qTipo');
    const leerOpciones = () => page.locator('#qSistema option').evaluateAll((opts) =>
      opts.map((o) => ({ value: o.value, label: (o.textContent || '').trim() })));
    const leerTerminaciones = () => page.locator('#qTerminaciones option').evaluateAll((opts) =>
      opts.map((o) => o.value));

    for (const tipo of ['Casa Nueva', 'Ampliacion', 'Remodelacion']) {
      await tipoSelect.selectOption(tipo);
      const opciones = await leerOpciones();
      expect(opciones.length, `${tipo} debe ofrecer materialidades`).toBeGreaterThanOrEqual(3);
      expect(opciones.map((o) => o.value), `${tipo} no debe ofrecer Madera`).not.toContain('Madera');
      if (tipo !== 'Casa Nueva') {
        expect(await leerTerminaciones(), `${tipo} no debe ofrecer Habitable`).not.toContain('Habitable');
      }
    }

    // Casa Nueva tampoco menciona "Madera" en las etiquetas visibles
    await tipoSelect.selectOption('Casa Nueva');
    const etiquetasCasa = (await leerOpciones()).map((o) => o.label);
    expect(etiquetasCasa.some((t) => /madera/i.test(t))).toBe(false);

    // Casa Habitable visible con AceroGalvanizado y SIP, oculta con Albanileria
    await page.locator('#qSistema').selectOption('AceroGalvanizado');
    expect(await leerTerminaciones()).toContain('Habitable');
    await page.locator('#qSistema').selectOption('SIP');
    expect(await leerTerminaciones()).toContain('Habitable');
    await page.locator('#qSistema').selectOption('Albanileria');
    expect(await leerTerminaciones()).not.toContain('Habitable');

    await tipoSelect.selectOption('Quincho');
    const opcionesQuincho = await leerOpciones();
    expect(opcionesQuincho.map((o) => o.value)).toEqual(expect.arrayContaining(['Madera', 'AceroGalvanizado', 'Albanileria']));
  });

});

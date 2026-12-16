// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');

function extractPdfText(pdfBuffer) {
  const raw = pdfBuffer.toString('latin1');
  const chunks = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(raw)) !== null) {
    let content = match[1];
    try {
      content = zlib.inflateSync(Buffer.from(content, 'latin1')).toString('latin1');
    } catch (_) {}
    const opRegex = /\[([^\]]+)\]\s*TJ|<([0-9a-fA-F]+)>\s*Tj|\(([^()]*(?:\\.[^()]*)*)\)\s*Tj/g;
    let op;
    while ((op = opRegex.exec(content)) !== null) {
      if (op[1]) {
        const hexParts = [...op[1].matchAll(/<([0-9a-fA-F]+)>/g)].map((m) =>
          (m[1].length % 2 === 0 ? Buffer.from(m[1], 'hex').toString('latin1') : '')
        );
        if (hexParts.length) chunks.push(hexParts.join(''));
      } else if (op[2]) {
        if (op[2].length % 2 === 0) chunks.push(Buffer.from(op[2], 'hex').toString('latin1'));
      } else if (op[3]) {
        chunks.push(op[3].replace(/\\([()\\])/g, '$1'));
      }
    }
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

function countPdfPages(pdfBuffer) {
  const raw = pdfBuffer.toString('latin1');
  const countMatches = raw.match(/\/Count\s+(\d+)/g) || [];
  const counts = countMatches.map((m) => parseInt(m.replace(/\D+/g, ''), 10));
  if (counts.length > 0) return Math.max(...counts);
  return (raw.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    payload: null,
    body: '',
    setHeader(k, v) {
      this.headers[String(k).toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.payload = data;
      this.body = JSON.stringify(data);
      return this;
    },
    send(data) {
      this.body = typeof data === 'string' ? data : JSON.stringify(data);
      return this;
    },
    end() {
      return this;
    }
  };
}

function buildHumanAuthTokens() {
  const _ts = Date.now() - 5000;
  const _token = Buffer.from(`${Math.floor(_ts / 1000)}_cuatropuntas_human`).toString('base64');
  return { _ts, _token, website_url: '', _hp_check: '' };
}

function startPublicStaticServer() {
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.json': 'application/json'
  };
  const server = http.createServer((req, res) => {
    const cleanPath = (req.url || '/').split('?')[0];
    let rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
    if (!path.extname(rel)) rel += '.html';
    const full = path.join(ROOT, 'public', rel);
    if (!fs.existsSync(full)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

test.describe('Spec 042: Recintos Deportivos, Cotizador Deportivo y Captación de Leads', () => {
  test('T042.1: Motor deportivo determinista y whitelist HTTP 400 en POST /api/quote sin persistir falsos leads', async () => {
    const {
      calcularPresupuestoDeportivo,
      EXCLUSION_RENOVACION_TAXATIVA
    } = require(path.join(ROOT, 'lib', 'sports-quote-engine.js'));
    const quoteHandler = require(path.join(ROOT, 'api', 'quote.js'));
    const leadsState = require(path.join(ROOT, 'lib', 'leads-state.js'));
    leadsState.resetStateStore();

    // 1. ObraNueva Multicancha Hormigón Acrílico 600 m² en Providencia, Idea, LED
    const qObraNueva = calcularPresupuestoDeportivo({
      tipoDeportivo: 'Multicancha',
      estandarDeportivo: 'Hormigon_Acrilico',
      alcanceObra: 'ObraNueva',
      area: 600,
      comuna: 'Providencia',
      permisos: 'Idea',
      iluminacionLed: true
    });
    expect(qObraNueva.factorPermisos).toBe(1.08);
    expect(qObraNueva.aplicaEscala).toBe(false);
    expect(qObraNueva.ufMin).toBe(Math.round((600 * 2.8 * 1.08 + 50) * qObraNueva.factorComuna));
    expect(qObraNueva.ufMax).toBe(Math.round((600 * 3.8 * 1.08 + 130) * qObraNueva.factorComuna));

    // 2. RenovacionExistente usa factorPermisos = 1.00 (cero +8% DOM) e incluye exclusión taxativa
    const qRenov = calcularPresupuestoDeportivo({
      tipoDeportivo: 'Multicancha',
      estandarDeportivo: 'Hormigon_Acrilico',
      alcanceObra: 'RenovacionExistente',
      area: 600,
      comuna: 'Providencia',
      permisos: 'Idea'
    });
    expect(qRenov.factorPermisos).toBe(1.00);
    expect(qRenov.ufMin).toBe(Math.round(600 * 1.2 * qRenov.factorComuna));
    expect(qRenov.ufMax).toBe(Math.round(600 * 1.8 * qRenov.factorComuna));
    expect(qRenov.exclusiones).toContain(EXCLUSION_RENOVACION_TAXATIVA);

    // 3. Escala menor en Camarines (< 50 m²) y terrenoComplejo solo en ObraNueva (1.12–1.20 sin +22%)
    const qCamarines = calcularPresupuestoDeportivo({
      tipoDeportivo: 'Camarines',
      estandarDeportivo: 'Funcional',
      alcanceObra: 'ObraNueva',
      area: 40,
      comuna: 'Santiago Centro',
      permisos: 'PermisoAprobado',
      terrenoComplejo: true
    });
    expect(qCamarines.aplicaEscala).toBe(true);
    expect(qCamarines.factorEscala).toEqual({ min: 1.10, max: 1.15 });
    expect(qCamarines.factorTerreno).toEqual({ min: 1.12, max: 1.20 });
    expect(qCamarines.factorPermisos).toBe(0.94);

    // 4. Matriz negativa HTTP 400 en POST /api/quote sin persistencia
    const origFetch = global.fetch;
    let sheetsCalled = 0;
    process.env.GOOGLE_SHEETS_WEBHOOK_URL = 'https://mock-sheets.example.com/webhook';
    global.fetch = async () => {
      sheetsCalled += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    };

    try {
      const invalidCases = [
        { tipoDeportivo: 'Camarines', estandarDeportivo: 'Funcional', alcanceObra: 'ObraNueva', area: 60, iluminacionLed: true },
        { tipoDeportivo: 'Recinto_Gimnasio', estandarDeportivo: 'Basico_Estructura', alcanceObra: 'ObraNueva', area: 250, cierreAlto: true },
        { tipoDeportivo: 'Multicancha', estandarDeportivo: 'Hormigon_Acrilico', alcanceObra: 'RenovacionExistente', area: 600, terrenoComplejo: true },
        { tipoDeportivo: 'Multicancha', estandarDeportivo: 'Hormigon_Acrilico', alcanceObra: 'ObraNueva', area: 100 },
        { tipoDeportivo: 'Tenis', estandarDeportivo: 'Dura_Acrilica', alcanceObra: 'ObraNueva', area: 1500 },
        { tipoDeportivo: 'Multicancha', estandarDeportivo: 'AltaGama_Profesional', alcanceObra: 'ObraNueva', area: 600 }
      ];

      for (let i = 0; i < invalidCases.length; i++) {
        const res = createMockRes();
        const phoneDigits = `569841256${String(10 + i)}`;
        await quoteHandler({
          method: 'POST',
          headers: { 'x-forwarded-for': `10.42.1.${10 + i}` },
          body: {
            vertical: 'deportivo',
            comuna: 'Providencia',
            permisos: 'Idea',
            nombre: 'Carlos Muñoz',
            email: `carlos${i}@colegio.cl`,
            telefono: `+56 9 8412 56${String(10 + i)}`,
            ...buildHumanAuthTokens(),
            ...invalidCases[i]
          }
        }, res);

        expect(res.statusCode, `Caso inválido #${i} debe retornar 400`).toBe(400);
        expect(res.payload.error).toBeTruthy();
        expect(leadsState.getLeadState(phoneDigits)).toBeNull();
      }
      expect(sheetsCalled).toBe(0);
    } finally {
      global.fetch = origFetch;
      delete process.env.GOOGLE_SHEETS_WEBHOOK_URL;
      leadsState.resetStateStore();
    }
  });

  test('T042.2: Persistencia Fail-Safe previa a SMTP, preservación de campos deportivos/UTMs y bloqueo nurturing', async () => {
    const quoteHandler = require(path.join(ROOT, 'api', 'quote.js'));
    const leadsState = require(path.join(ROOT, 'lib', 'leads-state.js'));
    const { classifyQuotedProfile } = require(path.join(ROOT, 'api', '_emailNurturing.js'));
    leadsState.resetStateStore();

    const origFetch = global.fetch;
    const origPass = process.env.ZOHO_PASS;
    delete process.env.ZOHO_PASS;
    process.env.KV_REST_API_URL = 'https://mock-kv.example.com';
    process.env.KV_REST_API_TOKEN = 'mock-kv-token';
    process.env.GOOGLE_SHEETS_WEBHOOK_URL = 'https://mock-sheets.example.com/webhook';

    const kvStore = new Map();
    const sheetPayloads = [];

    global.fetch = async (url, opts = {}) => {
      if (String(url) === 'https://mock-kv.example.com') {
        const cmd = JSON.parse(opts.body || '[]');
        const op = String(cmd[0]).toUpperCase();
        if (op === 'SET') {
          kvStore.set(cmd[1], cmd[2]);
          return { ok: true, status: 200, json: async () => ({ result: 'OK' }) };
        }
        if (op === 'GET') {
          return { ok: true, status: 200, json: async () => ({ result: kvStore.get(cmd[1]) || null }) };
        }
      }
      if (String(url) === 'https://mock-sheets.example.com/webhook') {
        sheetPayloads.push(JSON.parse(opts.body || '{}'));
        return { ok: true, status: 200, json: async () => ({ result: 'OK' }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };

    try {
      const res = createMockRes();
      await quoteHandler({
        method: 'POST',
        headers: { 'x-forwarded-for': '10.42.2.20' },
        body: {
          vertical: 'deportivo',
          tipoDeportivo: 'Futbol7_Futsal',
          estandarDeportivo: 'PastoSintetico_50mm',
          alcanceObra: 'ObraNueva',
          area: 900,
          comuna: 'Ñuñoa',
          permisos: 'Planos',
          mandante: 'Club_Inversionista',
          institucion: '=Club Deportivo Oriente',
          iluminacionLed: true,
          nombre: 'Rodrigo Soto',
          email: 'rodrigo@cluboriente.cl',
          telefono: '+56 9 7531 8642',
          utm_source: '=google_ads',
          utm_campaign: 'deportivo_rm',
          gclid: '-GCLID42',
          fbclid: '+FB42',
          ...buildHumanAuthTokens()
        }
      }, res);

      // SMTP falla por ZOHO_PASS ausente DESPUÉS de persistencia Fail-Safe
      expect(res.statusCode).toBe(500);
      expect(sheetPayloads.length).toBe(1);
      expect(sheetPayloads[0].vertical).toBe('deportivo');
      expect(sheetPayloads[0].institucion).toBe('Club Deportivo Oriente');
      expect(sheetPayloads[0].utm_source).toBe('google_ads');
      expect(sheetPayloads[0].gclid).toBe('GCLID42');
      expect(sheetPayloads[0].fbclid).toBe('FB42');

      const storedRaw = kvStore.get('lead:56975318642');
      expect(storedRaw).toBeTruthy();
      const stored = JSON.parse(storedRaw);
      expect(stored.vertical).toBe('deportivo');
      expect(stored.tipoDeportivo).toBe('Futbol7_Futsal');
      expect(stored.estandarDeportivo).toBe('PastoSintetico_50mm');
      expect(stored.alcanceObra).toBe('ObraNueva');
      expect(stored.mandante).toBe('Club_Inversionista');
      expect(stored.utm_source).toBe('google_ads');
      expect(stored.gclid).toBe('GCLID42');
      expect(stored.fbclid).toBe('FB42');

      // Re-escritura posterior (como Cal.com VISITA_AGENDADA) preserva campos deportivos y UTMs
      leadsState.setLeadState('56975318642', { estado: 'VISITA_AGENDADA' });
      const afterUpdate = leadsState.getLeadState('56975318642');
      expect(afterUpdate.vertical).toBe('deportivo');
      expect(afterUpdate.tipoDeportivo).toBe('Futbol7_Futsal');
      expect(afterUpdate.utm_source).toBe('google_ads');
      expect(afterUpdate.gclid).toBe('GCLID42');

      // api/_emailNurturing.js bloquea nurturing residencial para vertical deportivo
      expect(classifyQuotedProfile(afterUpdate)).toBeNull();
    } finally {
      global.fetch = origFetch;
      if (origPass !== undefined) process.env.ZOHO_PASS = origPass;
      delete process.env.KV_REST_API_URL;
      delete process.env.KV_REST_API_TOKEN;
      delete process.env.GOOGLE_SHEETS_WEBHOOK_URL;
      leadsState.resetStateStore();
    }
  });

  test('T042.3: Entregables 1:1 (PDF 1 página Letter, correo cliente, admin y WhatsApp) sin copy residencial cruzado', async () => {
    const {
      generateSportsPdfBuffer,
      buildSportsEmailData,
      buildSportsAdminEmailData,
      buildSportsAdminWhatsAppMessage
    } = require(path.join(ROOT, 'lib', 'sports-quote-engine.js'));

    // Caso A: Recinto Gimnasio Obra Nueva (exclusión explícita de máquinas)
    const gymInput = {
      tipoDeportivo: 'Recinto_Gimnasio',
      estandarDeportivo: 'Basico_Estructura',
      alcanceObra: 'ObraNueva',
      area: 300,
      comuna: 'Maipú',
      permisos: 'Idea',
      mandante: 'Colegio',
      nombre: 'María Herrera',
      institucion: 'Colegio San Mateo',
      email: 'maria@colegiosanmateo.cl',
      telefono: '+56 9 6421 9753',
      formattedClientPhone: '56964219753'
    };
    const gymPdf = await generateSportsPdfBuffer(gymInput);
    expect(countPdfPages(gymPdf)).toBe(1);
    const gymPdfText = extractPdfText(gymPdf);
    expect(gymPdfText).toMatch(/Recinto de Gimnasio/i);
    expect(gymPdfText).toMatch(/no incluye m[aá]quinas/i);

    const gymEmail = buildSportsEmailData(gymInput);
    const gymAdminEmail = buildSportsAdminEmailData(gymInput);
    const gymWa = buildSportsAdminWhatsAppMessage(gymInput);

    for (const surface of [gymPdfText, gymEmail.html, gymAdminEmail.html, gymWa]) {
      expect(surface).not.toMatch(/Casa Nueva|Quincho|patrimonio familiar|remodelaci[oó]n|\+22%|Anillo/i);
    }
    expect(gymEmail.html).toMatch(/no incluye m[aá]quinas/i);

    // Caso B: Multicancha Renovación / Habilitación (exclusión taxativa de losas fracturadas y drenaje oculto)
    const renovInput = {
      tipoDeportivo: 'Multicancha',
      estandarDeportivo: 'Hormigon_Acrilico',
      alcanceObra: 'RenovacionExistente',
      area: 600,
      comuna: 'La Florida',
      permisos: 'Idea',
      mandante: 'Condominio',
      institucion: 'Comunidad Parque Sur',
      nombre: 'Luis Araya',
      email: 'luis@parquesur.cl',
      telefono: '+56 9 6842 1357',
      formattedClientPhone: '56968421357'
    };
    const renovPdf = await generateSportsPdfBuffer(renovInput);
    expect(countPdfPages(renovPdf)).toBe(1);
    const renovPdfText = extractPdfText(renovPdf);
    const renovEmail = buildSportsEmailData(renovInput);
    const renovAdmin = buildSportsAdminEmailData(renovInput);
    const renovWa = buildSportsAdminWhatsAppMessage(renovInput);

    expect(renovPdfText).toMatch(/losas fracturadas/i);
    expect(renovEmail.html).toMatch(/Renovaci[oó]n \/ Habilitaci[oó]n/);
    expect(renovEmail.html).toMatch(/losas fracturadas/i);
    expect(renovAdmin.html).toMatch(/losas fracturadas/i);
    expect(renovWa).toMatch(/Renovaci[oó]n \/ Habilitaci[oó]n/);

    for (const surface of [renovPdfText, renovEmail.html, renovAdmin.html, renovWa]) {
      expect(surface).not.toMatch(/Casa Nueva|Quincho|patrimonio familiar|remodelaci[oó]n|\+22%|Anillo/i);
    }
  });

  test('T042.4: Landing /servicios/espacios-deportivos, JSON-LD @graph, wizard dedicado, ARCO y UTMs', async ({ page }) => {
    const htmlPath = path.join(ROOT, 'public', 'servicios', 'espacios-deportivos.html');
    const html = fs.readFileSync(htmlPath, 'utf8');

    const { validatePageSchemas, SPORTS_LOCAL_SCHEMA_RULE } = require(path.join(ROOT, 'scripts', 'seo-geo-guardian.js'));
    const schemaFindings = validatePageSchemas(html, '/servicios/espacios-deportivos', SPORTS_LOCAL_SCHEMA_RULE);
    expect(schemaFindings.some((f) => f.severity === 'CRÍTICO')).toBe(false);

    const ldRaw = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)[1];
    expect(ldRaw).not.toContain('@cuatropuntas.com');
    const ld = JSON.parse(ldRaw);
    expect(ld['@graph'].some((n) => n['@type'] === 'FAQPage')).toBe(true);
    expect(ld['@graph'].some((n) => n['@type'] === 'Service' && n.offers?.lowPrice === '1.2' && n.offers?.highPrice === '35')).toBe(true);

    const { server, port } = await startPublicStaticServer();
    const browserErrors = [];
    page.on('pageerror', (err) => browserErrors.push(err.message));
    page.on('console', (msg) => { if (msg.type() === 'error') browserErrors.push(msg.text()); });

    try {
      await page.route('**/api/quote', async (route) => {
        const post = JSON.parse(route.request().postData() || '{}');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            vertical: 'deportivo',
            calendarUrl: 'https://cal.com/cuatropuntas.com/visita-tecnica',
            ufMin: 1680,
            ufMax: 2280,
            minUF: '1.680',
            maxUF: '2.280',
            ufM2Min: 2.8,
            ufM2Max: 3.8,
            alcanceObra: post.alcanceObra,
            tipoComercial: 'Multicancha',
            estandarComercial: 'Hormigón H-30 + Pintura Acrílica / Epóxica',
            alcanceResumen: 'Subbase, radier y pintura.',
            exclusiones: ['Exclusión prueba 1:1'],
            notaPermisos: 'Nota DOM prueba.'
          })
        });
      });

      await page.goto(
        `http://127.0.0.1:${port}/servicios/espacios-deportivos?utm_source=%3Dgoogle_ads&gclid=-TEST42&fbclid=%2BFB42`,
        { waitUntil: 'networkidle' }
      );
      await page.evaluate(() => { window.dataLayer = []; });

      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('#contacto')).toHaveCount(1);
      await expect(page.locator('#cotizador')).toHaveCount(1);
      await expect(page.locator('#precios-deportivos table')).toHaveCount(1);
      expect((html.match(/Propuesta arquitectónica referencial/g) || []).length).toBeGreaterThanOrEqual(6);

      // Dinámica del wizard por tipología y alcance
      await page.selectOption('#sqTipoDeportivo', 'Camarines');
      await expect(page.locator('#sqAdicionalesCanchaContainer')).toHaveClass(/hidden/);
      await page.check('#sqAlcanceRenov');
      await expect(page.locator('#sqTerrenoComplejoContainer')).toHaveClass(/hidden/);

      // Volver a Multicancha ObraNueva, completar y verificar payload + ARCO + dataLayer
      await page.selectOption('#sqTipoDeportivo', 'Multicancha');
      await page.check('#sqAlcanceNueva');
      await page.click('#sqStep1 [data-sq-next="2"]');
      await page.click('#sqStep2 [data-sq-next="3"]');
      await page.fill('#sqArea', '600');
      await page.check('#sqIluminacionLed');
      await page.click('#sqStep3 [data-sq-next="4"]');
      await page.click('#sqStep4 [data-sq-next="5"]');

      await expect(page.locator('#sqStep5 a[href="/privacidad"]')).toHaveCount(1);
      await page.fill('#sqNombre', 'Carlos Muñoz');
      await page.fill('#sqInstitucion', 'Colegio San Marcos');
      await page.fill('#sqEmail', 'carlos@colegiosanmarcos.cl');
      await page.fill('#sqTelefono', '+56 9 8412 5673');

      const [req] = await Promise.all([
        page.waitForRequest('**/api/quote'),
        page.click('#sqSubmitBtn')
      ]);
      const sent = JSON.parse(req.postData() || '{}');
      await expect(page.locator('#sqStepSuccess')).not.toHaveClass(/hidden/);

      expect(sent.vertical).toBe('deportivo');
      expect(sent.nombre).toBe('Carlos Muñoz');
      expect(sent.institucion).toBe('Colegio San Marcos');
      expect(sent.utm_source).toBe('google_ads');
      expect(sent.gclid).toBe('TEST42');
      expect(sent.fbclid).toBe('FB42');

      const dl = await page.evaluate(() => window.dataLayer);
      expect(dl.some((e) => e.event === 'quote_started' && e.vertical === 'deportivo')).toBe(true);
      expect(dl.some((e) => e.event === 'quote_submitted' && e.vertical === 'deportivo')).toBe(true);
      expect(browserErrors).toEqual([]);
    } finally {
      server.close();
    }
  });

  test('T042.5: Superficies máquina (llms.txt LF <=4500, Skill sha256, Markdown, MCP y cuota 11/12)', async () => {
    const llms = fs.readFileSync(path.join(ROOT, 'public', 'llms.txt'), 'utf8');
    expect((llms.match(/\r\n/g) || []).length).toBe(0);
    expect(llms.length).toBeLessThanOrEqual(4500);
    const { validateLlmsTxt } = require(path.join(ROOT, 'scripts', 'seo-geo-guardian.js'));
    expect(validateLlmsTxt(llms).some((f) => f.severity === 'CRÍTICO')).toBe(false);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public', 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<loc>https://www.cuatropuntas.com/servicios/espacios-deportivos</loc>');

    // Digest LF de cotizar-recinto-deportivo/SKILL.md
    const indexJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', '.well-known', 'agent-skills', 'index.json'), 'utf8'));
    const sportsSkillEntry = indexJson.skills.find((s) => s.name === 'cotizar-recinto-deportivo');
    expect(sportsSkillEntry).toBeDefined();
    const skillRaw = fs.readFileSync(path.join(ROOT, 'public', sportsSkillEntry.url), 'utf8');
    expect((skillRaw.match(/\r\n/g) || []).length).toBe(0);
    const computedHash = 'sha256:' + crypto.createHash('sha256').update(skillRaw, 'utf8').digest('hex');
    expect(sportsSkillEntry.digest).toBe(computedHash);

    // Markdown deportivo sin correo ni remodelación
    const markdownHandler = require(path.join(ROOT, 'api', 'markdown.js'));
    const mdRes = createMockRes();
    markdownHandler({ query: { path: 'servicios/espacios-deportivos' }, headers: {} }, mdRes);
    expect(mdRes.statusCode).toBe(200);
    expect(mdRes.body).toContain('Multicancha');
    expect(mdRes.body).not.toMatch(/remodela|contacto@|\+22%/i);

    // MCP tools[0] intacto + cotizar_recinto_deportivo sincronizado con server-card.json
    const mcpHandler = require(path.join(ROOT, 'api', 'mcp.js'));
    const listRes = createMockRes();
    await mcpHandler({ method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, listRes);
    const toolNames = listRes.payload.result.tools.map((t) => t.name);
    expect(toolNames).toEqual(['cotizar_construccion', 'consultar_subsidio_minvu', 'cotizar_recinto_deportivo']);

    const serverCard = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', '.well-known', 'mcp', 'server-card.json'), 'utf8'));
    expect(serverCard.capabilities.tools.map((t) => t.name)).toEqual(toolNames);

    const callOk = createMockRes();
    await mcpHandler({
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'cotizar_recinto_deportivo',
          arguments: {
            tipo_deportivo: 'Multicancha',
            estandar_deportivo: 'Hormigon_Acrilico',
            alcance_obra: 'ObraNueva',
            metros_cuadrados: 600,
            comuna: 'Providencia'
          }
        }
      }
    }, callOk);
    expect(callOk.payload.result.content[0].text).toContain('UF netos (+IVA)');
    expect(callOk.payload.result.content[0].text).toContain('https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador');

    // Cuota Vercel Hobby 11/12 Serverless Functions en api/
    function countFunctions(dir) {
      let total = 0;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += countFunctions(full);
        else if (entry.name.endsWith('.js') && !entry.name.startsWith('_')) total += 1;
      }
      return total;
    }
    expect(countFunctions(path.join(ROOT, 'api'))).toBe(11);
  });

  test('T042.6: Intent router, RAG y Consultor enrutan vertical deportivo sin fallback a Casa Nueva', async () => {
    const { classifyIntent, routeAndGenerateReply } = require(path.join(ROOT, 'lib', 'intent-router.js'));
    const { executeParametricQuoteTool } = require(path.join(ROOT, 'lib', 'knowledge-retriever.js'));
    const { generateDeterministicConsultativeFallback } = require(path.join(ROOT, 'lib', 'agent-consultor.js'));

    for (const q of [
      'Quiero cotizar una multicancha escolar en Maipú',
      'Cuánto sale renovar carpeta de cancha de fútbol 7 de 900 m2',
      'Necesito construir cancha de tenis en Las Condes',
      'Valor m2 para camarines con duchas de 60 m2',
      'Cotización de recinto gimnasio obra civil 250 m2'
    ]) {
      expect(classifyIntent(q), q).toBe('DEPORTIVO');
    }

    const qRes = executeParametricQuoteTool('Quiero cotizar una multicancha de 600 m2 en Providencia');
    expect(qRes.calculated).toBe(true);
    expect(qRes.vertical).toBe('deportivo');
    expect(qRes.cotizadorUrl).toBe('https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador');

    const gymReply = await routeAndGenerateReply({
      channel: 'web',
      userText: 'Cuánto cuesta construir un recinto de gimnasio en Santiago?',
      from: 'test-spec042-gym'
    });
    expect(gymReply.intent).toBe('DEPORTIVO');
    expect(gymReply.reply).toContain('https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador');
    expect(gymReply.reply).toMatch(/no incluye m[aá]quinas/i);
    expect(gymReply.reply).not.toMatch(/Casa Nueva/i);

    const consultReply = generateDeterministicConsultativeFallback('Qué recomiendan para renovar la losa existente?', {
      name: 'Sofía Rojas',
      vertical: 'deportivo',
      tipoDeportivo: 'Multicancha',
      estandarDeportivo: 'Hormigon_Acrilico',
      alcanceObra: 'RenovacionExistente',
      areaNum: 600,
      comunaHuman: 'Ñuñoa'
    });
    expect(consultReply).toContain('cal.com/cuatropuntas.com/visita-tecnica');
    expect(consultReply).toMatch(/losas fracturadas/i);
  });
});

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const CASAS_HTML_PATH = path.join(PUBLIC_DIR, 'servicios', 'casas-nuevas.html');
const SCREENSHOTS_DIR = path.join(ROOT, 'test-results', 'screenshots');

const RENDERS = [
  'region_residencia_miami_1piso',
  'region_casa_costa_mirador',
  'region_tinyhouse_autor',
  'region_cabanas_boutique_tinyhouse'
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json'
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      let filePath = path.join(PUBLIC_DIR, reqPath === '/' ? 'index.html' : reqPath);
      if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
        filePath += '.html';
      }
      if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test.describe('Spec 007: Pedidos Especiales en Regiones y Parcelas Fuera de la RM (casas-nuevas)', () => {
  test('T007-REG-1: Contenido, assets optimizados, costos transparentes y guardrails SSOT', () => {
    const html = fs.readFileSync(CASAS_HTML_PATH, 'utf8');

    // Sección y enlaces de descubrimiento
    expect(html).toContain('id="pedidos-regiones"');
    expect(html).toContain('href="#pedidos-regiones"');

    // Existencia física y peso < 160 KB de los 4 renders WebP + fallback JPG
    for (const name of RENDERS) {
      const webpPath = path.join(PUBLIC_DIR, `${name}.webp`);
      const jpgPath = path.join(PUBLIC_DIR, `${name}.jpg`);
      expect(fs.existsSync(webpPath), `Falta ${name}.webp`).toBeTruthy();
      expect(fs.existsSync(jpgPath), `Falta ${name}.jpg`).toBeTruthy();
      expect(fs.statSync(webpPath).size, `${name}.webp debe pesar < 160 KB`).toBeLessThan(160 * 1024);
      expect(html).toContain(`/${name}.webp`);
      expect(html).toContain(`/${name}.jpg`);
    }

    // Exactamente 4 pies de referencia arquitectónica dentro de #pedidos-regiones
    const sectionMatch = html.match(/<section id="pedidos-regiones"[\s\S]*?<\/section>/i);
    expect(sectionMatch).not.toBeNull();
    const sectionHtml = sectionMatch[0];
    const captions = sectionHtml.match(/Propuesta arquitectónica referencial/g) || [];
    expect(captions.length).toBe(4);

    // Transparencia de costos fuera de la RM
    for (const token of [
      '$150.000',
      '6 a 8 UF',
      'Ingeniero Civil Calculista',
      'Traslados',
      'peajes',
      'camión',
      'combustible',
      'viáticos',
      'estadía',
      'Instalación de faenas',
      'fosa séptica'
    ]) {
      expect(sectionHtml, `Falta "${token}" en #pedidos-regiones`).toContain(token);
    }

    // Restricciones de redacción y anti-exclusión explícita
    expect(html).not.toMatch(/cami[oó]n\s+arrendado|arriendo\s+de\s+cami[oó]n/i);
    expect(html).not.toMatch(/solo\s+proyectos\s+exclusivos|solo\s+clientes\s+exclusivos|ticket\s+m[ií]nimo/i);

    // WhatsApp oficial y guardrails SSOT / Spec 031 / 034 / 036
    expect(sectionHtml).toContain('https://wa.me/56927384075?text=');
    expect(html).not.toMatch(/63482439|6348\s*2439/);
    expect(html).not.toMatch(/7909\s*2027|79092027/);
    expect(html).not.toMatch(/Art\.\s*4\.1\.10|W\/m²K|W\/m2K/);
    expect(html).not.toMatch(/metalco[mn]|cintac|covintec/i);
    expect(html).not.toMatch(/Anillo\s*[1-5]|5\s*[Aa]nillos|Base\s*Anillo|Base\s*Local|Cord[oó]n\s*Lejano|Sector Oriente \+?22%|\+22%|\+18%/i);

    // Meta description 120-165 chars y JSON-LD válido (Service.offers intacto + FAQPage de 6 preguntas sin email)
    const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
    expect(descMatch).not.toBeNull();
    expect(descMatch[1].length).toBeGreaterThanOrEqual(120);
    expect(descMatch[1].length).toBeLessThanOrEqual(165);

    const ldRaw = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)[1];
    expect(ldRaw).not.toContain('contacto@cuatropuntas.com');
    const jsonLd = JSON.parse(ldRaw);
    const serviceNode = jsonLd['@graph'].find((n) => n['@type'] === 'Service');
    expect(serviceNode.offers.lowPrice).toBe('15');
    expect(serviceNode.offers.highPrice).toBe('25');

    const faqNode = jsonLd['@graph'].find((n) => n['@type'] === 'FAQPage');
    expect(faqNode.mainEntity.length).toBe(6);
    expect(faqNode.mainEntity[5].name).toMatch(/regiones.*fuera de la Regi[oó]n Metropolitana/i);

    // llms.txt <= 4500 chars y sin email
    const llmsTxt = fs.readFileSync(path.join(PUBLIC_DIR, 'llms.txt'), 'utf8');
    expect(llmsTxt.length).toBeLessThanOrEqual(4500);
    expect(llmsTxt).not.toContain('contacto@cuatropuntas.com');
  });

  test('T007-REG-2: Renderizado real, carga de 4 imágenes, sin overflow en desktop/mobile y capturas QA', async ({ browser }) => {
    if (!fs.existsSync(SCREENSHOTS_DIR)) {
      fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    }
    const server = await startStaticServer();
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/servicios/casas-nuevas`;

    try {
      // Desktop 1440x900
      const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const deskPage = await deskCtx.newPage();
      await deskPage.goto(url, { waitUntil: 'networkidle' });

      const section = deskPage.locator('#pedidos-regiones');
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();

      // Forzar carga de lazy images y validar naturalWidth > 0
      const imgs = section.locator('img');
      expect(await imgs.count()).toBe(4);
      for (let i = 0; i < 4; i++) {
        const img = imgs.nth(i);
        await img.scrollIntoViewIfNeeded();
        await img.evaluate((el) => (el.complete ? Promise.resolve() : new Promise((r) => { el.onload = r; el.onerror = r; })));
        const dims = await img.evaluate((el) => ({ nw: el.naturalWidth, nh: el.naturalHeight, src: el.currentSrc || el.src }));
        expect(dims.nw, `Imagen ${i} rota: ${dims.src}`).toBeGreaterThan(0);
        expect(dims.nh, `Imagen ${i} sin altura: ${dims.src}`).toBeGreaterThan(0);
      }

      const deskOverflow = await deskPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(deskOverflow, 'Overflow horizontal en desktop').toBeLessThanOrEqual(1);

      await section.scrollIntoViewIfNeeded();
      await section.screenshot({ path: path.join(SCREENSHOTS_DIR, 'pedidos_regiones_desktop.png') });
      await deskCtx.close();

      // Mobile 390x844
      const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const mobPage = await mobCtx.newPage();
      await mobPage.goto(url, { waitUntil: 'networkidle' });
      const mobSection = mobPage.locator('#pedidos-regiones');
      await mobSection.scrollIntoViewIfNeeded();
      await expect(mobSection).toBeVisible();

      const mobOverflow = await mobPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(mobOverflow, 'Overflow horizontal en mobile').toBeLessThanOrEqual(1);

      await mobSection.screenshot({ path: path.join(SCREENSHOTS_DIR, 'pedidos_regiones_mobile.png') });
      await mobCtx.close();
    } finally {
      server.close();
    }
  });
});

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SCREENSHOTS_DIR = 'C:/Users/raimu/.gemini/antigravity/brain/46a2a1e7-0a4e-44ca-8517-5c46db713a81/scratch';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        if (fs.existsSync(`${filePath}.html`)) {
          filePath = `${filePath}.html`;
        } else if (fs.existsSync(path.join(filePath, 'index.html'))) {
          filePath = path.join(filePath, 'index.html');
        } else {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function collectHtmlFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectHtmlFiles(full));
    } else if (entry.name.endsWith('.html')) {
      results.push(full);
    }
  }
  return results;
}

function imageBase(src) {
  const clean = (src || '').split('?')[0].split('#')[0];
  return clean.replace(/\.(webp|jpg|jpeg|png|avif)$/i, '');
}

test.describe('Spec 007 — Carruseles Antes/Después e Imágenes Únicas en todo el sitio', () => {
  let server;
  let baseUrl;

  test.beforeAll(async () => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    const started = await startStaticServer();
    server = started.server;
    baseUrl = started.baseUrl;
  });

  test.afterAll(async () => {
    if (server) await new Promise((r) => server.close(r));
  });

  test('T007-BA.1: Todos los 9 WebP existen (< 160 KB) y sus 8 JPG de respaldo existen', async () => {
    const withJpg = [
      'segundo_piso_antes',
      'segundo_piso_despues',
      'remodelacion_1piso_antes',
      'remodelacion_1piso_despues',
      'servicio_casa_nueva_rm',
      'caso_casa_la_florida',
      'caso_segundo_piso_puente_alto',
      'caso_quincho_maipu',
    ];
    for (const name of withJpg) {
      const webpPath = path.join(PUBLIC_DIR, `${name}.webp`);
      const jpgPath = path.join(PUBLIC_DIR, `${name}.jpg`);
      expect(fs.existsSync(webpPath), `Falta ${name}.webp`).toBeTruthy();
      expect(fs.existsSync(jpgPath), `Falta ${name}.jpg`).toBeTruthy();
      expect(fs.statSync(webpPath).size, `${name}.webp excede 160 KB`).toBeLessThan(160 * 1024);
    }
    const heroSport = path.join(PUBLIC_DIR, 'deportivo_hero_complejo.webp');
    expect(fs.existsSync(heroSport), 'Falta deportivo_hero_complejo.webp').toBeTruthy();
    expect(fs.statSync(heroSport).size, 'deportivo_hero_complejo.webp excede 160 KB').toBeLessThan(160 * 1024);
  });

  test('T007-BA.2: Ningún HTML del sitio referencia ampliacion_antes_despues ni interior_basico_habitable', async () => {
    const htmlFiles = collectHtmlFiles(PUBLIC_DIR);
    expect(htmlFiles.length).toBeGreaterThan(20);
    const offenders = [];
    for (const file of htmlFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('ampliacion_antes_despues') || content.includes('interior_basico_habitable')) {
        offenders.push(path.relative(ROOT_DIR, file));
      }
    }
    expect(offenders, `Referencias obsoletas encontradas en: ${offenders.join(', ')}`).toEqual([]);
  });

  test('T007-BA.3: Home (/) en desktop y mobile — 0 imágenes duplicadas, carruseles interactivos y capturas', async ({ browser }) => {
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await desktopCtx.newPage();
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // Forzar carga de imágenes lazy antes de auditar naturalWidth
    await page.evaluate(async () => {
      document.querySelectorAll('img[loading="lazy"]').forEach((img) => img.setAttribute('loading', 'eager'));
      await new Promise((r) => setTimeout(r, 400));
    });

    const imgReport = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('main img, header#inicio img, section img'))
        .filter((img) => {
          const src = img.getAttribute('src') || '';
          return src && !src.includes('logo') && !src.includes('favicon');
        });
      return imgs.map((img) => ({
        src: img.currentSrc || img.getAttribute('src'),
        rawSrc: img.getAttribute('src'),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      }));
    });

    const broken = imgReport.filter((i) => !i.complete || i.naturalWidth === 0);
    expect(broken, `Imágenes rotas en /: ${JSON.stringify(broken)}`).toEqual([]);

    const bases = imgReport.map((i) => imageBase(new URL(i.rawSrc, baseUrl).pathname));
    const uniqueBases = new Set(bases);
    expect(bases.length, `Imágenes duplicadas en /: ${JSON.stringify(bases)}`).toBe(uniqueBases.size);

    // Probar interactividad de ambos carruseles
    for (const id of ['carousel-segundos-pisos', 'carousel-remodelaciones']) {
      const car = page.locator(`#${id}`);
      await car.scrollIntoViewIfNeeded();
      await page.waitForTimeout(350);
      await expect(car).toHaveAttribute('data-active', '1');
      await expect(car.locator('.ba-slide[data-slide="1"]')).toHaveCSS('opacity', '1');

      // Captura Después (desktop)
      await car.screenshot({ path: path.join(SCREENSHOTS_DIR, `${id}_despues_desktop.png`) });

      // Clic en botón Antes
      await car.locator('.ba-tab[data-ba-goto="0"]').click();
      await page.waitForTimeout(350);
      await expect(car).toHaveAttribute('data-active', '0');
      await expect(car.locator('.ba-slide[data-slide="0"]')).toHaveCSS('opacity', '1');
      await expect(car.locator('.ba-tab[data-ba-goto="0"]')).toHaveAttribute('aria-pressed', 'true');

      // Captura Antes (desktop)
      await car.screenshot({ path: path.join(SCREENSHOTS_DIR, `${id}_antes_desktop.png`) });

      // Flecha siguiente -> 1
      await car.locator('.ba-nav--next').click();
      await page.waitForTimeout(100);
      await expect(car).toHaveAttribute('data-active', '1');

      // Flecha anterior -> 0
      await car.locator('.ba-nav--prev').click();
      await page.waitForTimeout(100);
      await expect(car).toHaveAttribute('data-active', '0');

      // Dot 1 -> 1
      await car.locator('.ba-dot[data-ba-goto="1"]').click();
      await page.waitForTimeout(100);
      await expect(car).toHaveAttribute('data-active', '1');
    }

    // Captura Casos Reales desktop
    const casos = page.locator('#casos-reales');
    await casos.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await casos.screenshot({ path: path.join(SCREENSHOTS_DIR, 'casos_reales_desktop.png') });

    // Overflow horizontal desktop
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desktopOverflow, 'Overflow horizontal en desktop /').toBeLessThanOrEqual(1);
    await desktopCtx.close();

    // Mobile 390x844
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mob = await mobileCtx.newPage();
    await mob.goto(baseUrl, { waitUntil: 'networkidle' });
    await mob.locator('#carousel-segundos-pisos').scrollIntoViewIfNeeded();
    await mob.waitForTimeout(350);
    await mob.locator('#carousel-segundos-pisos').screenshot({ path: path.join(SCREENSHOTS_DIR, 'carousel-segundos-pisos_despues_mobile.png') });
    await mob.locator('#carousel-remodelaciones').scrollIntoViewIfNeeded();
    await mob.waitForTimeout(350);
    await mob.locator('#carousel-remodelaciones').screenshot({ path: path.join(SCREENSHOTS_DIR, 'carousel-remodelaciones_despues_mobile.png') });
    const mobOverflow = await mob.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(mobOverflow, 'Overflow horizontal en mobile /').toBeLessThanOrEqual(1);
    await mobileCtx.close();
  });

  test('T007-BA.4: Landings y páginas clave — 0 imágenes duplicadas y todas cargan correctamente', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const routes = [
      '/servicios/espacios-deportivos',
      '/servicios/casas-nuevas',
      '/servicios/segundos-pisos',
      '/servicios/remodelaciones',
      '/servicios/quinchos',
      '/precios',
      '/subsidio-minvu-sitio-propio',
      '/comparativa-contrato',
    ];
    for (const route of routes) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      await page.evaluate(async () => {
        document.querySelectorAll('img[loading="lazy"]').forEach((img) => img.setAttribute('loading', 'eager'));
        await new Promise((r) => setTimeout(r, 300));
      });
      const imgs = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('img'))
          .filter((img) => {
            const src = img.getAttribute('src') || '';
            return src && !src.includes('logo') && !src.includes('favicon');
          })
          .map((img) => ({
            rawSrc: img.getAttribute('src'),
            complete: img.complete,
            naturalWidth: img.naturalWidth,
          }));
      });
      const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0);
      expect(broken, `Imágenes rotas en ${route}: ${JSON.stringify(broken)}`).toEqual([]);
      const bases = imgs.map((i) => imageBase(new URL(i.rawSrc, baseUrl).pathname));
      expect(bases.length, `Imágenes duplicadas en ${route}: ${JSON.stringify(bases)}`).toBe(new Set(bases).size);

      if (route === '/servicios/espacios-deportivos') {
        await page.locator('main section').first().screenshot({
          path: path.join(SCREENSHOTS_DIR, 'espacios_deportivos_hero_desktop.png'),
        });
      }
    }
  });
});

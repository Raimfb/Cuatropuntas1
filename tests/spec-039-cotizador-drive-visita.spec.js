const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const driveStorage = require(path.join(ROOT, 'lib', 'drive-storage.js'));
const leadsState = require(path.join(ROOT, 'lib', 'leads-state.js'));

function countServerlessApiFunctions() {
    const apiDir = path.join(ROOT, 'api');
    const files = [];
    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.startsWith('_')) {
                files.push(path.relative(apiDir, full));
            }
        }
    }
    walk(apiDir);
    return files;
}

function countPdfPages(pdfBuffer) {
    const raw = pdfBuffer.toString('latin1');
    const matches = raw.match(/\/Count\s+(\d+)/g) || [];
    const counts = matches.map(m => parseInt(m.replace(/\D+/g, ''), 10));
    if (counts.length > 0) return Math.max(...counts);
    return (raw.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
}

function createMockRes() {
    const res = {
        statusCode: 200,
        headers: {},
        payload: null,
        setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
        status(code) { this.statusCode = code; return this; },
        json(data) { this.payload = data; return this; },
        end() { return this; }
    };
    return res;
}

test.describe('Spec 039: Cotizador Quote-First, Drive Apps Script, Adjuntos y Claridad In Situ', () => {

    test('T039.1: Guardrails Serverless (<=12 funciones), nomenclatura de carpetas, validación de adjuntos y sanitización', async () => {
        const apiFunctions = countServerlessApiFunctions();
        expect(apiFunctions.length).toBeLessThanOrEqual(12);

        expect(driveStorage.buildQuoteFolderName('Cristian Alfonso', 'Paine')).toBe('Cotizacion Cristian Alfonso - Paine');
        expect(driveStorage.buildQuoteFolderName('María José Núñez', 'Las Condes, RM')).toBe('Cotizacion María José Núñez - Las Condes');
        expect(driveStorage.buildQuoteFolderName('Ana/Diaz\\Test', 'Otra comuna de la RM')).toBe('Cotizacion Ana Diaz Test - Otra comuna de la RM');

        // Validación de adjuntos (hasta 10 archivos, 10 MB c/u, 50 MB total)
        expect(driveStorage.validateAttachmentMetadata([
            { name: 'plano-arquitectura.dwg', size: 9 * 1024 * 1024 },
            { name: 'foto_parcela.JPG', size: 2 * 1024 * 1024 },
            { name: 'cip.pdf', size: 150000 }
        ]).valid).toBe(true);

        expect(driveStorage.validateAttachmentMetadata([{ name: 'virus.exe', size: 500 }]).valid).toBe(false);
        expect(driveStorage.validateAttachmentMetadata([{ name: 'dibujo.svg', size: 500 }]).valid).toBe(false);
        expect(driveStorage.validateAttachmentMetadata([{ name: 'plano.pdf', size: (10 * 1024 * 1024) + 1 }]).valid).toBe(false);

        const oversizedBatch = Array.from({ length: 6 }, (_, i) => ({
            name: `foto_${i}.jpg`,
            size: 9 * 1024 * 1024
        }));
        expect(driveStorage.validateAttachmentMetadata(oversizedBatch).valid).toBe(false);

        const tooManyFiles = Array.from({ length: 11 }, (_, i) => ({
            name: `doc_${i}.pdf`,
            size: 1024
        }));
        expect(driveStorage.validateAttachmentMetadata(tooManyFiles).valid).toBe(false);

        // Sanitización HTML y WhatsApp
        expect(driveStorage.escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
        const waClean = driveStorage.neutralizeWhatsAppText('*hola* _mundo_ https://evil.com');
        expect(waClean).not.toContain('*');
        expect(waClean).not.toContain('_');
        expect(waClean).not.toContain('https://');
    });

    test('T039.2: Apps Script HTTP server mock + initDriveFolderAndPdf (retry idempotente en 500) y flujo completo api/quote.js', async () => {
        const scriptRequests = [];
        let failFirstCall = true;
        const createdFolderId = '1AbCdEfGhIjKlMnOpQrStUvWxYz';
        const createdFolderUrl = `https://drive.google.com/drive/folders/${createdFolderId}`;

        const mockServer = http.createServer((req, res) => {
            let body = '';
            req.on('data', chunk => { body += chunk; });
            req.on('end', () => {
                const parsed = JSON.parse(body || '{}');
                scriptRequests.push(parsed);
                if (failFirstCall && parsed.action === 'init_folder_and_pdf') {
                    failFirstCall = false;
                    res.writeHead(500, { 'Content-Type': 'text/plain' });
                    res.end('Transient Apps Script Error');
                    return;
                }
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    ok: true,
                    folderId: createdFolderId,
                    folderUrl: createdFolderUrl,
                    fileId: 'file_pdf_001',
                    fileUrl: 'https://drive.google.com/file/d/file_pdf_001/view'
                }));
            });
        });

        await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
        const port = mockServer.address().port;
        const scriptUrl = `http://127.0.0.1:${port}/exec`;

        const prevEnv = {
            DRIVE_APPS_SCRIPT_URL: process.env.DRIVE_APPS_SCRIPT_URL,
            DRIVE_APPS_SCRIPT_SECRET: process.env.DRIVE_APPS_SCRIPT_SECRET,
            DRIVE_PARENT_FOLDER_ID: process.env.DRIVE_PARENT_FOLDER_ID,
            ZOHO_PASS: process.env.ZOHO_PASS,
            ZOHO_USER: process.env.ZOHO_USER,
            WHATSAPP_TOKEN: process.env.WHATSAPP_TOKEN
        };

        const sentMails = [];
        const nodemailer = require('nodemailer');
        const origCreateTransport = nodemailer.createTransport;
        nodemailer.createTransport = () => ({
            sendMail: async (mail) => {
                sentMails.push(mail);
                return { messageId: `<mock-${sentMails.length}@cuatropuntas.com>` };
            }
        });

        try {
            leadsState.resetStateStore();
            process.env.DRIVE_APPS_SCRIPT_URL = scriptUrl;
            process.env.DRIVE_APPS_SCRIPT_SECRET = 'test_secret_spec_039';
            process.env.DRIVE_PARENT_FOLDER_ID = '1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn';
            process.env.ZOHO_USER = 'contacto@cuatropuntas.com';
            process.env.ZOHO_PASS = 'mock_pass';
            delete process.env.WHATSAPP_TOKEN;

            // Recargar api/quote.js limpio con nodemailer mockeado
            delete require.cache[require.resolve(path.join(ROOT, 'api', 'quote.js'))];
            const quoteHandler = require(path.join(ROOT, 'api', 'quote.js'));

            // 1) CASO A: solicitaVisita = false -> 0 llamadas a Apps Script
            const resNo = createMockRes();
            await quoteHandler({
                method: 'POST',
                headers: { 'x-forwarded-for': '200.1.1.1' },
                body: {
                    tipo: 'Casa Nueva',
                    sistema: 'AceroGalvanizado',
                    area: 70,
                    pisos: 1,
                    terminaciones: 'Estandar',
                    comuna: 'Paine',
                    permisos: 'Idea',
                    nombre: 'Carlos Soto',
                    email: 'carlos.soto@example.com',
                    telefono: '+56 9 8111 2222',
                    notas: 'Casa 2D/2B con <script>alert(1)</script>',
                    solicitaVisita: false,
                    attachmentsMeta: [{ name: 'ignored.pdf', size: 1024 }]
                }
            }, resNo);

            expect(resNo.statusCode).toBe(200);
            expect(resNo.payload.solicitaVisita).toBe(false);
            expect(resNo.payload.driveUpload.enabled).toBe(false);
            expect(scriptRequests.length).toBe(0);
            expect(sentMails.length).toBe(2);
            expect(sentMails[0].html).not.toContain('<script>alert(1)</script>');
            expect(sentMails[0].html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
            expect(sentMails[1].subject).not.toContain('[VISITA TÉCNICA]');

            // 2) CASO B: solicitaVisita = true con adjuntos + XSS en notas -> retry idempotente en 500 -> Drive OK
            sentMails.length = 0;
            const resSi = createMockRes();
            await quoteHandler({
                method: 'POST',
                headers: { 'x-forwarded-for': '200.1.1.2' },
                body: {
                    tipo: 'Casa Nueva',
                    sistema: 'SIP',
                    area: 75,
                    pisos: 1,
                    terminaciones: 'Estandar',
                    comuna: 'Paine',
                    permisos: 'Idea',
                    nombre: 'Cristian Alfonso',
                    email: 'cristian.alfonso@example.com',
                    telefono: '+56 9 8222 3333',
                    notas: 'Parcela en Pintué, 2D/2B <b>pendiente suave</b>',
                    solicitaVisita: true,
                    attachmentsMeta: [
                        { name: 'plano_paine.dwg', size: 2048000 },
                        { name: 'foto_<img src=x>.jpg', size: 512000 }
                    ]
                }
            }, resSi);

            expect(resSi.statusCode).toBe(200);
            expect(resSi.payload.solicitaVisita).toBe(true);
            expect(resSi.payload.driveUpload.enabled).toBe(true);
            expect(resSi.payload.driveUpload.folderId).toBe(createdFolderId);
            expect(resSi.payload.driveUpload.uploadTicket).toMatch(/^[a-f0-9]{32}$/);
            // Seguridad Rule 9: driveFolderUrl JAMÁS debe exponerse al navegador
            expect(JSON.stringify(resSi.payload)).not.toContain('drive.google.com');

            // 2 requests por el retry idempotente (con la misma idempotencyKey!)
            expect(scriptRequests.length).toBe(2);
            expect(scriptRequests[0].idempotencyKey).toBe(scriptRequests[1].idempotencyKey);
            expect(scriptRequests[1].secret).toBe('test_secret_spec_039');
            expect(scriptRequests[1].parentFolderId).toBe('1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn');
            expect(scriptRequests[1].folderName).toBe('Cotizacion Cristian Alfonso - Paine');
            expect(scriptRequests[1].expectsUploads).toBe(true);

            // Verificar PDF enviado a Apps Script sigue siendo de exactamente 1 página
            const sentPdfBuf = Buffer.from(scriptRequests[1].base64Data, 'base64');
            expect(countPdfPages(sentPdfBuf)).toBe(1);

            // Verificar correos cliente vs admin
            const clientMail = sentMails.find(m => m.to === 'cristian.alfonso@example.com');
            const adminMail = sentMails.find(m => m.to === 'contacto@cuatropuntas.com');
            expect(clientMail).toBeDefined();
            expect(adminMail).toBeDefined();
            expect(clientMail.html).not.toContain('drive.google.com');
            expect(clientMail.html).toContain('&lt;b&gt;pendiente suave&lt;/b&gt;');
            expect(adminMail.subject).toContain('[VISITA TÉCNICA]');
            expect(adminMail.html).toContain(createdFolderUrl);
            expect(adminMail.html).toContain('plano_paine.dwg');
            expect(adminMail.html).not.toContain('<img src=x>');

            // Verificar estado en leads-state preservado ante re-escrituras sin campos Drive
            const savedLead = leadsState.getLeadState('56982223333');
            expect(savedLead.solicitaVisita).toBe(true);
            expect(savedLead.driveFolderUrl).toBe(createdFolderUrl);
            expect(savedLead.declaredAttachments.length).toBe(2);

            leadsState.setLeadState('56982223333', { estado: 'VISITA_AGENDADA' });
            const preservedAfterCalcom = leadsState.getLeadState('56982223333');
            expect(preservedAfterCalcom.driveFolderUrl).toBe(createdFolderUrl);
            expect(preservedAfterCalcom.solicitaVisita).toBe(true);
        } finally {
            nodemailer.createTransport = origCreateTransport;
            delete require.cache[require.resolve(path.join(ROOT, 'api', 'quote.js'))];
            mockServer.close();
            for (const [k, v] of Object.entries(prevEnv)) {
                if (v === undefined) delete process.env[k];
                else process.env[k] = v;
            }
            leadsState.resetStateStore();
        }
    });

    test('T039.3: UI Cotizador (toggle Visita Técnica, validación adjuntos, envío Quote-First, reintento parcial y T01.7)', async ({ page }) => {
        const publicDir = path.join(ROOT, 'public');
        const staticServer = http.createServer((req, res) => {
            const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
            const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
            const target = path.resolve(publicDir, rel);
            if (!target.startsWith(publicDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const ext = path.extname(target).toLowerCase();
            const mimeMap = {
                '.html': 'text/html; charset=utf-8',
                '.js': 'application/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.webp': 'image/webp',
                '.svg': 'image/svg+xml'
            };
            res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' });
            fs.createReadStream(target).pipe(res);
        });
        await new Promise(resolve => staticServer.listen(0, '127.0.0.1', resolve));
        const baseHttpUrl = `http://127.0.0.1:${staticServer.address().port}`;
        const indexUrl = `${baseHttpUrl}/servicios/casas-nuevas.html`;
        const mockAppsScriptUrl = 'https://script.google.com/macros/s/mock-deploy/exec';

        const quoteCalls = [];
        const uploadCalls = [];
        let failSecondUploadOnce = true;

        try {
            await page.route('**/api/quote', async route => {
                const payload = JSON.parse(route.request().postData() || '{}');
                quoteCalls.push(payload);
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        success: true,
                        message: 'Cotización enviada',
                        calendarUrl: 'https://cal.com/cuatropuntas.com/visita-tecnica',
                        solicitaVisita: payload.solicitaVisita,
                        driveUpload: payload.solicitaVisita
                            ? {
                                enabled: true,
                                scriptUrl: mockAppsScriptUrl,
                                folderId: 'fld_mock_039',
                                uploadTicket: 'abcdef0123456789abcdef0123456789'
                            }
                            : { enabled: false }
                    })
                });
            });

            await page.route(mockAppsScriptUrl, async route => {
                const payload = JSON.parse(route.request().postData() || '{}');
                uploadCalls.push({
                    contentType: route.request().headers()['content-type'],
                    payload
                });
                if (failSecondUploadOnce && uploadCalls.length === 2) {
                    failSecondUploadOnce = false;
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ ok: false, error: 'NETWORK_GLITCH' })
                    });
                    return;
                }
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        ok: true,
                        fileId: `f_${uploadCalls.length}`,
                        fileName: payload.fileName
                    })
                });
            });

            await page.goto(indexUrl, { waitUntil: 'domcontentloaded' });

            // Navegar Paso 1 -> Paso 2 -> Paso 3
            await page.locator('#qArea').fill('70');
            await page.locator('#step1 button:has-text("Siguiente")').click();
            await page.locator('#qComuna').selectOption('Paine');
            await page.locator('#step2 button:has-text("Siguiente")').click();

            // Por defecto #qVisitaNo seleccionado y #visitAttachmentsContainer oculto
            await expect(page.locator('#qVisitaNo')).toBeChecked();
            await expect(page.locator('#visitAttachmentsContainer')).toBeHidden();

            // Al seleccionar #qVisitaSi se muestra la zona de carga
            await page.locator('#qVisitaSi').check();
            await expect(page.locator('#visitAttachmentsContainer')).toBeVisible();

            // Validar rechazo de extensión .exe
            await page.setInputFiles('#visitAttachmentsInput', {
                name: 'malicioso.exe',
                mimeType: 'application/octet-stream',
                buffer: Buffer.from('MZ')
            });
            await expect(page.locator('#visitAttachmentsError')).toBeVisible();
            await expect(page.locator('#visitAttachmentsList')).toBeHidden();

            // Adjuntar 2 archivos válidos (incluyendo caracteres HTML en nombre para verificar no XSS)
            await page.setInputFiles('#visitAttachmentsInput', [
                {
                    name: 'plano_paine.pdf',
                    mimeType: 'application/pdf',
                    buffer: Buffer.from('%PDF-1.4 fake pdf content')
                },
                {
                    name: 'terreno_<img src=x>.jpg',
                    mimeType: 'image/jpeg',
                    buffer: Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10])
                }
            ]);
            await expect(page.locator('#visitAttachmentsList li')).toHaveCount(2);

            await page.locator('#qNombre').fill('Cristian Alfonso');
            await page.locator('#qEmail').fill('cristian@example.com');
            await page.locator('#qTelefono').fill('987654321');
            await page.locator('#qNotas').fill('60 a 80 m2, 2D/2B en Pintué con pendiente suave.');

            // Enviar -> 1er archivo sube, 2do falla la primera vez -> aparece botón de reintento sin re-llamar /api/quote
            await page.locator('#quoteSubmitBtn').click();

            await expect(page.locator('#quoteUploadRetryBox')).toBeVisible();
            expect(quoteCalls.length).toBe(1);
            expect(quoteCalls[0].solicitaVisita).toBe(true);
            expect(quoteCalls[0].attachmentsMeta.length).toBe(2);
            expect(uploadCalls.length).toBe(2);
            expect(uploadCalls[0].contentType).toContain('text/plain');

            // Reintentar solo pendiente -> solo 1 upload adicional y transición a #stepSuccess
            await page.locator('#retryUploadsBtn').click();
            await expect(page.locator('#stepSuccess')).toBeVisible();
            expect(quoteCalls.length).toBe(1);
            expect(uploadCalls.length).toBe(3);

            const calHref = await page.locator('#calendarBtnLink').getAttribute('href');
            expect(calHref).toContain('https://cal.com/cuatropuntas.com/visita-tecnica');
            expect(calHref).toContain('name=Cristian+Alfonso');
            expect(calHref).toContain('email=cristian%40example.com');
        } finally {
            staticServer.close();
        }
    });

    test('T039.4: Páginas comerciales (index, casas-nuevas, precios) comunican in situ, alcance rural, plazos, financiamiento 2026 y FAQPage válido', async ({ page }) => {
        const htmlPages = [
            'public/index.html',
            'public/servicios/casas-nuevas.html',
            'public/precios.html'
        ];

        const forbiddenRe = /Art\.\s*4\.1\.10|W\/m[²2]K|Anillo\s*[1-5]|5\s*[Aa]nillos|\+22%|\+18%/i;

        for (const rel of htmlPages) {
            const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
            expect(html, `${rel} no debe contener jerga prohibida`).not.toMatch(forbiddenRe);
            expect(html, `${rel} debe explicitar construcción in situ`).toMatch(/100%\s*(?:<em>)?in situ(?:<\/em>)?/i);
            expect(html, `${rel} debe descartar prefabricadas/casa piloto`).toMatch(/prefabricadas/i);
            expect(html, `${rel} debe aclarar fosa séptica y empalmes rurales`).toMatch(/fosa s[eé]ptica/i);
            expect(html, `${rel} debe explicitar pagos por avance y ausencia de crédito directo`).toMatch(/no otorgamos cr[eé]dito directo/i);
            expect(html, `${rel} debe exigir subsidio ya adjudicado y terreno propio`).toMatch(/subsidio.*adjudicado.*terreno propio/i);

            const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
            expect(ldMatches.length).toBeGreaterThan(0);
            let foundFaqNode = false;
            for (const m of ldMatches) {
                const parsed = JSON.parse(m[1]);
                const graph = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
                if (graph.some(node => node['@type'] === 'FAQPage')) foundFaqNode = true;
            }
            expect(foundFaqNode, `${rel} debe incluir nodo FAQPage válido en JSON-LD`).toBe(true);
        }

        // Probar interactividad del acordeón FAQ (vía navigation.js) en precios.html
        const preciosUrl = `file:///${path.join(ROOT, 'public', 'precios.html').replace(/\\/g, '/')}`;
        await page.goto(preciosUrl, { waitUntil: 'domcontentloaded' });
        const faqBtn = page.locator('button:has-text("¿Cómo funcionan las formas de pago")');
        await expect(faqBtn).toBeVisible();
        await faqBtn.click();
        const maxHeight = await faqBtn.evaluate(el => el.nextElementSibling.style.maxHeight);
        expect(maxHeight).not.toBe('0px');
        expect(maxHeight).not.toBe('');
    });

    test('T039.5: Drive API v3 (OAuth2 refresh, carpeta idempotente quoteId, PDF multipart, resumable Origin/CORS y confirm_drive_uploads HMAC)', async () => {
        const events = [];
        const storedFolders = new Map();
        const storedFiles = [];
        let port = 0;

        const mockGoogleServer = http.createServer((req, res) => {
            const chunks = [];
            req.on('data', c => chunks.push(c));
            req.on('end', () => {
                const bodyBuf = Buffer.concat(chunks);
                const urlObj = new URL(req.url, `http://127.0.0.1:${port}`);
                events.push({
                    method: req.method,
                    path: urlObj.pathname,
                    search: urlObj.search,
                    origin: req.headers['origin'] || '',
                    contentType: req.headers['content-type'] || '',
                    uploadContentType: req.headers['x-upload-content-type'] || '',
                    uploadContentLength: req.headers['x-upload-content-length'] || '',
                    auth: req.headers['authorization'] || ''
                });

                if (urlObj.pathname === '/token' && req.method === 'POST') {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ access_token: 'mock_oauth_access_tok_123', expires_in: 3600 }));
                    return;
                }

                if (urlObj.pathname === '/drive/v3/files' && req.method === 'GET') {
                    const q = urlObj.searchParams.get('q') || '';
                    if (q.includes('application/vnd.google-apps.folder')) {
                        const m = q.match(/value='([^']+)'/);
                        const found = m ? storedFolders.get(m[1]) : null;
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ files: found ? [found] : [] }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ files: storedFiles }));
                    return;
                }

                if (urlObj.pathname === '/drive/v3/files' && req.method === 'POST') {
                    const parsed = JSON.parse(bodyBuf.toString('utf8'));
                    const folderId = 'fld_v3_039_abc';
                    const folderObj = {
                        id: folderId,
                        name: parsed.name,
                        webViewLink: `https://drive.google.com/drive/folders/${folderId}`
                    };
                    if (parsed.appProperties && parsed.appProperties.quoteId) {
                        storedFolders.set(parsed.appProperties.quoteId, folderObj);
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify(folderObj));
                    return;
                }

                if (urlObj.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
                    const uploadType = urlObj.searchParams.get('uploadType');
                    if (uploadType === 'multipart') {
                        const pdfMarker = bodyBuf.indexOf(Buffer.from('%PDF-'));
                        const pdfSlice = pdfMarker >= 0 ? bodyBuf.subarray(pdfMarker) : bodyBuf;
                        expect(countPdfPages(pdfSlice)).toBe(1);
                        storedFiles.push({
                            id: 'pdf_v3_001',
                            name: 'Cotizacion_Hector_Molina_Maipú.pdf',
                            mimeType: 'application/pdf',
                            size: String(pdfSlice.length),
                            appProperties: { role: 'quote_pdf' }
                        });
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ id: 'pdf_v3_001', webViewLink: 'https://drive.google.com/file/d/pdf_v3_001/view' }));
                        return;
                    }
                    if (uploadType === 'resumable') {
                        const meta = JSON.parse(bodyBuf.toString('utf8'));
                        const uploadId = `uid_${storedFiles.length + Math.floor(Math.random() * 10000)}`;
                        const sessionUri = `http://127.0.0.1:${port}/upload/drive/v3/files?uploadType=resumable&upload_id=${uploadId}&name=${encodeURIComponent(meta.name)}`;
                        res.writeHead(200, { Location: sessionUri, 'Content-Type': 'application/json' });
                        res.end('');
                        return;
                    }
                }

                res.writeHead(404);
                res.end('Not found');
            });
        });

        await new Promise(resolve => mockGoogleServer.listen(0, '127.0.0.1', resolve));
        port = mockGoogleServer.address().port;

        const prevEnv = {
            DRIVE_OAUTH_CLIENT_ID: process.env.DRIVE_OAUTH_CLIENT_ID,
            DRIVE_OAUTH_CLIENT_SECRET: process.env.DRIVE_OAUTH_CLIENT_SECRET,
            DRIVE_OAUTH_REFRESH_TOKEN: process.env.DRIVE_OAUTH_REFRESH_TOKEN,
            DRIVE_APPS_SCRIPT_URL: process.env.DRIVE_APPS_SCRIPT_URL,
            DRIVE_APPS_SCRIPT_SECRET: process.env.DRIVE_APPS_SCRIPT_SECRET,
            ZOHO_PASS: process.env.ZOHO_PASS,
            ZOHO_USER: process.env.ZOHO_USER,
            WHATSAPP_TOKEN: process.env.WHATSAPP_TOKEN
        };

        const sentMails = [];
        const nodemailer = require('nodemailer');
        const origCreateTransport = nodemailer.createTransport;
        nodemailer.createTransport = () => ({
            sendMail: async (mail) => {
                sentMails.push(mail);
                return { messageId: `<mock-v3-${sentMails.length}@cuatropuntas.com>` };
            }
        });

        try {
            leadsState.resetStateStore();
            driveStorage.setDriveApiEndpointsForTest({
                tokenUrl: `http://127.0.0.1:${port}/token`,
                driveApiBase: `http://127.0.0.1:${port}/drive/v3`,
                driveUploadBase: `http://127.0.0.1:${port}/upload/drive/v3`
            });
            process.env.DRIVE_OAUTH_CLIENT_ID = 'mock_client_id';
            process.env.DRIVE_OAUTH_CLIENT_SECRET = 'mock_client_secret_hmac_key_039v2';
            process.env.DRIVE_OAUTH_REFRESH_TOKEN = 'mock_refresh_token';
            delete process.env.DRIVE_APPS_SCRIPT_URL;
            delete process.env.DRIVE_APPS_SCRIPT_SECRET;
            process.env.ZOHO_USER = 'contacto@cuatropuntas.com';
            process.env.ZOHO_PASS = 'mock_pass';
            delete process.env.WHATSAPP_TOKEN;

            expect(driveStorage.getDriveEngineMode()).toBe('drive_resumable');
            expect(driveStorage.DRIVE_TIMEOUT_MS).toBeGreaterThanOrEqual(15000);
            expect(driveStorage.resolveAllowedOrigin('https://www.cuatropuntas.com')).toBe('https://www.cuatropuntas.com');
            expect(driveStorage.resolveAllowedOrigin('https://evil.example.com')).toBe('https://www.cuatropuntas.com');

            delete require.cache[require.resolve(path.join(ROOT, 'api', 'quote.js'))];
            const quoteHandler = require(path.join(ROOT, 'api', 'quote.js'));

            const resQuote = createMockRes();
            await quoteHandler({
                method: 'POST',
                headers: {
                    'x-forwarded-for': '200.2.2.2',
                    origin: 'https://www.cuatropuntas.com'
                },
                body: {
                    tipo: 'Casa Nueva',
                    sistema: 'SIP',
                    area: 120,
                    pisos: 2,
                    terminaciones: 'Premium',
                    comuna: 'Maipú',
                    permisos: 'Planos',
                    nombre: 'Hector Molina',
                    email: 'hector.test@example.com',
                    telefono: '+56 9 9445 2424',
                    notas: 'Envío planos y foto 3D.',
                    solicitaVisita: true,
                    attachmentsMeta: [
                        { name: 'plantas_arq.pdf', size: 276136 },
                        { name: 'maipu4.png', size: 949879 }
                    ]
                }
            }, resQuote);

            expect(resQuote.statusCode).toBe(200);
            expect(resQuote.payload.driveUpload.enabled).toBe(true);
            expect(resQuote.payload.driveUpload.mode).toBe('drive_resumable');
            expect(resQuote.payload.driveUpload.uploads.length).toBe(2);
            expect(resQuote.payload.driveUpload.confirmToken).toBeTruthy();

            // Seguridad: jamás filtrar driveFolderUrl, folderId ni access_token al cliente
            const serialized = JSON.stringify(resQuote.payload);
            expect(serialized).not.toContain('drive.google.com');
            expect(serialized).not.toContain('fld_v3_039_abc');
            expect(serialized).not.toContain('mock_oauth_access_tok_123');

            // Verificar que Drive recibió Origin permitido + MIME estricto + Content-Length exacto
            const resumableCalls = events.filter(e => e.path === '/upload/drive/v3/files' && e.search.includes('uploadType=resumable'));
            expect(resumableCalls.length).toBe(2);
            for (const rc of resumableCalls) {
                expect(rc.origin).toBe('https://www.cuatropuntas.com');
                expect(rc.auth).toBe('Bearer mock_oauth_access_tok_123');
                expect(['application/pdf', 'image/png']).toContain(rc.uploadContentType);
                expect(['276136', '949879']).toContain(rc.uploadContentLength);
            }

            // Verificar que correo admin advierte que los archivos están pendientes de confirmación
            const adminMail = sentMails.find(m => m.to === 'contacto@cuatropuntas.com');
            expect(adminMail.html).toContain('pendientes de confirmación');
            expect(adminMail.html).toContain('https://drive.google.com/drive/folders/fld_v3_039_abc');

            // Verificar idempotencia de carpeta por quoteId (segunda llamada con mismo quoteId no crea carpeta nueva)
            const folderCreateCountBefore = events.filter(e => e.path === '/drive/v3/files' && e.method === 'POST').length;
            const retrySameQuote = await driveStorage.initDriveFolderAndPdf({
                nombre: 'Hector Molina',
                comuna: 'Maipú',
                pdfBuffer: Buffer.from('%PDF-1.4 stub'),
                quoteId: [...storedFolders.keys()][0],
                attachmentsMeta: []
            });
            const folderCreateCountAfter = events.filter(e => e.path === '/drive/v3/files' && e.method === 'POST').length;
            expect(retrySameQuote.folderId).toBe('fld_v3_039_abc');
            expect(folderCreateCountAfter).toBe(folderCreateCountBefore);

            // Confirmación HMAC inválida -> 401
            const resBadConfirm = createMockRes();
            await quoteHandler({
                method: 'POST',
                headers: { 'x-forwarded-for': '200.2.2.2' },
                body: { action: 'confirm_drive_uploads', confirmToken: 'tampered.token' }
            }, resBadConfirm);
            expect(resBadConfirm.statusCode).toBe(401);

            // Confirmación HMAC válida con solo 1 de 2 archivos en Drive -> status 'partial' + correo interno
            storedFiles.push({
                id: 'att_001',
                name: 'plantas_arq.pdf',
                mimeType: 'application/pdf',
                size: '276136',
                appProperties: { role: 'lead_attachment' }
            });
            sentMails.length = 0;
            const resConfirm = createMockRes();
            await quoteHandler({
                method: 'POST',
                headers: { 'x-forwarded-for': '200.2.2.2' },
                body: {
                    action: 'confirm_drive_uploads',
                    confirmToken: resQuote.payload.driveUpload.confirmToken
                }
            }, resConfirm);
            expect(resConfirm.statusCode).toBe(200);
            expect(resConfirm.payload.ok).toBe(true);
            expect(resConfirm.payload.status).toBe('partial');
            expect(resConfirm.payload.verifiedCount).toBe(1);
            expect(resConfirm.payload.missingCount).toBe(1);
            expect(sentMails.length).toBe(1);
            expect(sentMails[0].subject).toContain('ADJUNTOS PARTIAL');
            expect(sentMails[0].html).toContain('maipu4.png');

            const leadAfter = leadsState.getLeadState('56994452424');
            expect(leadAfter.driveUploadStatus).toBe('partial');
            expect(leadAfter.uploadedAttachments.length).toBe(1);

            // Verificar que setLeadState parcial posterior preserva campos v2
            leadsState.setLeadState('56994452424', { estado: 'VISITA_AGENDADA' });
            const leadPreserved = leadsState.getLeadState('56994452424');
            expect(leadPreserved.driveUploadStatus).toBe('partial');
            expect(leadPreserved.uploadedAttachments.length).toBe(1);
        } finally {
            nodemailer.createTransport = origCreateTransport;
            driveStorage.setDriveApiEndpointsForTest(null);
            delete require.cache[require.resolve(path.join(ROOT, 'api', 'quote.js'))];
            mockGoogleServer.close();
            for (const [k, v] of Object.entries(prevEnv)) {
                if (v === undefined) delete process.env[k];
                else process.env[k] = v;
            }
            leadsState.resetStateStore();
        }
    });

    test('T039.6: AbortError en fallback Apps Script NO reintenta ciegamente + UI resumable y fallback cero pérdida silenciosa', async ({ page }) => {
        // 1) Backend: AbortError en Apps Script legacy NO debe reintentar (evita carpetas duplicadas)
        let abortServerHits = 0;
        const slowServer = http.createServer((req, res) => {
            abortServerHits += 1;
            setTimeout(() => {
                if (!res.writableEnded) {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: true, folderId: 'late_folder' }));
                }
            }, 3000);
        });
        await new Promise(resolve => slowServer.listen(0, '127.0.0.1', resolve));
        const slowUrl = `http://127.0.0.1:${slowServer.address().port}/exec`;

        const prevUrl = process.env.DRIVE_APPS_SCRIPT_URL;
        const prevSec = process.env.DRIVE_APPS_SCRIPT_SECRET;
        const prevOauth = process.env.DRIVE_OAUTH_CLIENT_ID;
        try {
            delete process.env.DRIVE_OAUTH_CLIENT_ID;
            process.env.DRIVE_APPS_SCRIPT_URL = slowUrl;
            process.env.DRIVE_APPS_SCRIPT_SECRET = 'sec_abort_test';

            const result = await driveStorage.initDriveFolderAndPdf({
                nombre: 'Test Abort',
                comuna: 'Maipú',
                pdfBuffer: Buffer.from('%PDF-1.4'),
                timeoutMs: 1000,
                budgetDeadlineMs: Date.now() + 8000
            });
            expect(result.enabled).toBe(false);
            expect(result.status).toBe('timeout');
            expect(abortServerHits).toBe(1);
        } finally {
            slowServer.close();
            if (prevUrl === undefined) delete process.env.DRIVE_APPS_SCRIPT_URL; else process.env.DRIVE_APPS_SCRIPT_URL = prevUrl;
            if (prevSec === undefined) delete process.env.DRIVE_APPS_SCRIPT_SECRET; else process.env.DRIVE_APPS_SCRIPT_SECRET = prevSec;
            if (prevOauth === undefined) delete process.env.DRIVE_OAUTH_CLIENT_ID; else process.env.DRIVE_OAUTH_CLIENT_ID = prevOauth;
        }

        // 2) UI: modo drive_resumable (PUT binario directo + confirm_drive_uploads) y modo disabled sin pérdida silenciosa
        const publicDir = path.join(ROOT, 'public');
        const staticServer = http.createServer((req, res) => {
            const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
            const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
            const target = path.resolve(publicDir, rel);
            if (!target.startsWith(publicDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const ext = path.extname(target).toLowerCase();
            const mimeMap = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
            res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' });
            fs.createReadStream(target).pipe(res);
        });
        await new Promise(resolve => staticServer.listen(0, '127.0.0.1', resolve));
        const indexUrl = `http://127.0.0.1:${staticServer.address().port}/servicios/casas-nuevas.html`;

        try {
            // Subcaso A: driveUpload.enabled = false con archivos -> NO muestra éxito silencioso ni borra archivos; ofrece mailto:
            await page.route('**/api/quote', async route => {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        success: true,
                        calendarUrl: 'https://cal.com/cuatropuntas.com/visita-tecnica',
                        solicitaVisita: true,
                        driveUpload: { enabled: false }
                    })
                });
            });

            await page.goto(indexUrl, { waitUntil: 'domcontentloaded' });
            await page.locator('#qArea').fill('120');
            await page.locator('#step1 button:has-text("Siguiente")').click();
            await page.locator('#qComuna').selectOption('Maipú');
            await page.locator('#step2 button:has-text("Siguiente")').click();
            await page.locator('#qVisitaSi').check();
            await page.setInputFiles('#visitAttachmentsInput', {
                name: 'plantas_arq.pdf',
                mimeType: 'application/pdf',
                buffer: Buffer.from('%PDF-1.4 demo')
            });
            await page.locator('#qNombre').fill('Hector Molina');
            await page.locator('#qEmail').fill('hector@example.com');
            await page.locator('#qTelefono').fill('994452424');
            await page.locator('#quoteSubmitBtn').click();

            await expect(page.locator('#quoteUploadRetryBox')).toBeVisible();
            await expect(page.locator('#retryUploadsBtn')).toBeHidden();
            await expect(page.locator('#mailtoPendingUploadsLink')).toBeVisible();
            const mailtoHref = await page.locator('#mailtoPendingUploadsLink').getAttribute('href');
            expect(mailtoHref).toContain('mailto:contacto@cuatropuntas.com');
            expect(mailtoHref).toContain('plantas_arq.pdf');
            await expect(page.locator('#stepSuccess')).toBeHidden();
            await expect(page.locator('#quoteStatus')).toContainText('contacto@cuatropuntas.com');

            await page.locator('#continueWithoutUploadsBtn').click();
            await expect(page.locator('#stepSuccess')).toBeVisible();

            // Subcaso B: driveUpload mode = drive_resumable -> PUT binario directo + confirmación
            await page.unroute('**/api/quote');
            const putHits = [];
            let confirmPayload = null;
            const fakeSessionUri = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test_ok';

            await page.route('**/api/quote', async route => {
                const payload = JSON.parse(route.request().postData() || '{}');
                if (payload.action === 'confirm_drive_uploads') {
                    confirmPayload = payload;
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ ok: true, status: 'completed', verifiedCount: 1, expectedCount: 1, missingCount: 0 })
                    });
                    return;
                }
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        success: true,
                        calendarUrl: 'https://cal.com/cuatropuntas.com/visita-tecnica',
                        solicitaVisita: true,
                        driveUpload: {
                            enabled: true,
                            mode: 'drive_resumable',
                            confirmToken: 'tok_confirm_mock',
                            uploads: [{ name: 'maipu4.png', size: 8, mimeType: 'image/png', sessionUri: fakeSessionUri }]
                        }
                    })
                });
            });

            await page.route('https://www.googleapis.com/upload/drive/v3/**', async route => {
                putHits.push({
                    method: route.request().method(),
                    contentType: route.request().headers()['content-type']
                });
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ id: 'drive_file_png_1', name: 'maipu4.png', size: '8' })
                });
            });

            await page.goto(indexUrl, { waitUntil: 'domcontentloaded' });
            await page.locator('#qArea').fill('120');
            await page.locator('#step1 button:has-text("Siguiente")').click();
            await page.locator('#qComuna').selectOption('Maipú');
            await page.locator('#step2 button:has-text("Siguiente")').click();
            await page.locator('#qVisitaSi').check();
            await page.setInputFiles('#visitAttachmentsInput', {
                name: 'maipu4.png',
                mimeType: 'image/png',
                buffer: Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
            });
            await page.locator('#qNombre').fill('Hector Molina');
            await page.locator('#qEmail').fill('hector@example.com');
            await page.locator('#qTelefono').fill('994452424');
            await page.locator('#quoteSubmitBtn').click();

            await expect(page.locator('#stepSuccess')).toBeVisible();
            expect(putHits.length).toBe(1);
            expect(putHits[0].method).toBe('PUT');
            expect(putHits[0].contentType).toBe('image/png');
            expect(confirmPayload).toBeTruthy();
            expect(confirmPayload.confirmToken).toBe('tok_confirm_mock');
            expect(confirmPayload.uploadedFiles[0].fileId).toBe('drive_file_png_1');
        } finally {
            staticServer.close();
        }
    });
});

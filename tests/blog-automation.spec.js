const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const rootDir = path.join(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const blogPostsDir = path.join(publicDir, 'blog', 'posts');
const postsJsonPath = path.join(publicDir, 'blog', 'posts.json');
const blogIndexPath = path.join(publicDir, 'blog', 'index.html');
const sitemapPath = path.join(publicDir, 'sitemap.xml');
const fixturePath = path.join(__dirname, 'fixtures', 'test-post.md');
const testSlug = 'guia-construccion-acero-galvanizado-chile';
const testPostHtmlPath = path.join(blogPostsDir, `${testSlug}.html`);

// Helper para restaurar estado limpio del repositorio
function cleanupTestPost() {
    // 1. Eliminar archivo HTML generado
    if (fs.existsSync(testPostHtmlPath)) {
        try { fs.unlinkSync(testPostHtmlPath); } catch (e) {}
    }

    // 2. Limpiar entrada en posts.json si existe
    if (fs.existsSync(postsJsonPath)) {
        try {
            const posts = JSON.parse(fs.readFileSync(postsJsonPath, 'utf8'));
            const filtered = posts.filter(p => p.slug !== testSlug);
            if (filtered.length !== posts.length) {
                fs.writeFileSync(postsJsonPath, JSON.stringify(filtered, null, 2), 'utf8');
            }
        } catch (e) {}
    }

    // 3. Limpiar card en blog/index.html si existe
    if (fs.existsSync(blogIndexPath)) {
        try {
            let indexHtml = fs.readFileSync(blogIndexPath, 'utf8');
            const cardRegex = new RegExp(`\\s*<!-- Post Card: ${testSlug} -->[\\s\\S]*?<!-- End Post Card: ${testSlug} -->`, 'gi');
            if (indexHtml.includes(testSlug)) {
                indexHtml = indexHtml.replace(cardRegex, '');
                fs.writeFileSync(blogIndexPath, indexHtml, 'utf8');
            }
        } catch (e) {}
    }

    // 4. Limpiar nodo en sitemap.xml si existe
    if (fs.existsSync(sitemapPath)) {
        try {
            let sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
            const locStr = `https://www.cuatropuntas.com/blog/posts/${testSlug}`;
            if (sitemapXml.includes(locStr)) {
                const urlNodeRegex = new RegExp(`\\s*<url>\\s*<loc>${locStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\.html)?<\\/loc>[\\s\\S]*?<\\/url>`, 'g');
                sitemapXml = sitemapXml.replace(urlNodeRegex, '');
                fs.writeFileSync(sitemapPath, sitemapXml, 'utf8');
            }
        } catch (e) {}
    }
}

let originalSitemapContent = null;

test.describe('Spec 003: Pipeline y Motor Automatizado de Publicación del Blog', () => {

    test.beforeAll(async () => {
        if (fs.existsSync(sitemapPath)) {
            originalSitemapContent = fs.readFileSync(sitemapPath, 'utf8');
        }
        cleanupTestPost();
    });

    test.afterAll(async () => {
        cleanupTestPost();
        if (originalSitemapContent !== null && fs.existsSync(sitemapPath)) {
            fs.writeFileSync(sitemapPath, originalSitemapContent, 'utf8');
        }
    });

    test('T01.1: El script scripts/publish-blog.js debe existir y exportar la función compileAndPublishPost', async () => {
        const scriptPath = path.join(rootDir, 'scripts', 'publish-blog.js');
        expect(fs.existsSync(scriptPath), 'El script scripts/publish-blog.js debe existir').toBe(true);

        const compiler = require(scriptPath);
        expect(typeof compiler.compileAndPublishPost).toBe('function');
    });

    test('T01.2: Compilación por CLI desde archivo Markdown fixture', async () => {
        const scriptPath = path.join(rootDir, 'scripts', 'publish-blog.js');
        expect(fs.existsSync(scriptPath)).toBe(true);

        const cmd = `node "${scriptPath}" "${fixturePath}"`;
        const stdout = execSync(cmd, { cwd: rootDir, encoding: 'utf8' });
        expect(stdout).toContain(testSlug);

        // Verificar que el archivo HTML se generó físicamente
        expect(fs.existsSync(testPostHtmlPath), `El archivo ${testPostHtmlPath} debe existir tras compilar`).toBe(true);
    });

    test('T01.3: Validación de estructura canónica, SEO, OpenGraph y Schema.org en el HTML generado', async ({ page }) => {
        expect(fs.existsSync(testPostHtmlPath)).toBe(true);
        const fileUrl = `file:///${testPostHtmlPath.replace(/\\/g, '/')}`;
        await page.goto(fileUrl, { waitUntil: 'domcontentloaded' });

        // 1. Título y Metadatos SEO
        const title = await page.title();
        expect(title).toContain('Guía de Construcción en Acero Galvanizado');
        expect(title).toContain('Cuatropuntas');

        const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
        expect(canonical).toBe(`https://www.cuatropuntas.com/blog/posts/${testSlug}`);

        // 2. OpenGraph y Twitter Cards
        const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
        expect(ogTitle).toContain('Guía de Construcción en Acero Galvanizado');
        const twitterCard = await page.locator('meta[name="twitter:card"]').getAttribute('content');
        expect(twitterCard).toBe('summary_large_image');
        const twitterImage = await page.locator('meta[name="twitter:image"]').getAttribute('content');
        expect(twitterImage).toBe('https://www.cuatropuntas.com/blog_comparativa_sistemas.jpg');

        // 3. Schema.org JSON-LD
        const jsonLdContent = await page.locator('script[type="application/ld+json"]').textContent();
        expect(jsonLdContent).toBeTruthy();
        const schema = JSON.parse(jsonLdContent);
        const graph = schema['@graph'] || [schema];

        const articleNode = graph.find(n => n['@type'] === 'TechArticle' || n['@type'] === 'Article');
        expect(articleNode, 'Debe incluir nodo TechArticle o Article').toBeDefined();
        expect(articleNode.headline).toContain('Guía de Construcción en Acero Galvanizado');
        expect(articleNode.image).toBe('https://www.cuatropuntas.com/blog_comparativa_sistemas.jpg');

        const faqNode = graph.find(n => n['@type'] === 'FAQPage');
        expect(faqNode, 'Debe incluir nodo FAQPage si hay faqs').toBeDefined();
        expect(faqNode.mainEntity.length).toBeGreaterThanOrEqual(2);

        // 4. Ecosistema Oficial de Telefonía (SSOT)
        const htmlContent = fs.readFileSync(testPostHtmlPath, 'utf8');
        expect(htmlContent).toContain('56927384075');
        expect(htmlContent).not.toContain('63482439'); // Prohibido purgado
        expect(htmlContent).toContain('https://cal.com/cuatropuntas.com/visita-tecnica');
        expect(htmlContent).toContain('/#cotizador');

        // 5. Elementos de Contenido (Tablas, Listas y FAQs visuales)
        const table = page.locator('table');
        await expect(table).toHaveCount(1);
        const tableText = await table.textContent();
        expect(tableText).toContain('Acero Galvanizado Estructural');
        expect(tableText).toContain('19 UF/m²');

        const faqHeading = page.locator('h3:has-text("Preguntas Frecuentes")');
        await expect(faqHeading).toBeVisible();
    });

    test('T01.4: Sincronización atómica de posts.json, blog/index.html y sitemap.xml', async () => {
        // Asegurar que el post está publicado
        const scriptPath = path.join(rootDir, 'scripts', 'publish-blog.js');
        const compiler = require(scriptPath);
        const { metadata, content } = compiler.parseMarkdownWithFrontmatter(fs.readFileSync(fixturePath, 'utf8'));
        compiler.compileAndPublishPost({ ...metadata, content });

        // 1. posts.json
        expect(fs.existsSync(postsJsonPath)).toBe(true);
        const posts = JSON.parse(fs.readFileSync(postsJsonPath, 'utf8'));
        const postEntry = posts.find(p => p.slug === testSlug);
        expect(postEntry, `El post ${testSlug} debe estar presente en posts.json`).toBeDefined();
        expect(postEntry.title).toContain('Guía de Construcción en Acero Galvanizado');
        expect(postEntry.category).toBe('Materiales & Sistemas');

        // 2. blog/index.html (SSR Fallback Card)
        const indexHtml = fs.readFileSync(blogIndexPath, 'utf8');
        expect(indexHtml).toContain(testSlug);
        expect(indexHtml).toContain(`href="/blog/posts/${testSlug}"`);

        // 3. sitemap.xml
        const sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
        expect(sitemapXml).toContain(`https://www.cuatropuntas.com/blog/posts/${testSlug}`);
        // Idempotencia: Verificar que no esté duplicado
        const occurrences = (sitemapXml.match(new RegExp(testSlug, 'g')) || []).length;
        expect(occurrences).toBe(1);
    });

    test('T01.5: Asignación de imagen por defecto según categoría al omitir image', async () => {
        const scriptPath = path.join(rootDir, 'scripts', 'publish-blog.js');
        const compiler = require(scriptPath);

        const result = compiler.compileAndPublishPost({
            title: "Post de Prueba Casas Nuevas Sin Imagen",
            slug: "test-casa-nueva-sin-imagen",
            excerpt: "Descripción de prueba para verificar imagen por defecto de casas nuevas.",
            category: "Casas Nuevas",
            content: "## Contenido de prueba\n\nTexto de prueba.",
            date: "2026-09-08"
        }, { dryRun: true });

        expect(result.postData.image).toBeDefined();
        expect(result.postData.image).toMatch(/\/(blog_precios_construccion\.jpg|casa_solida_moderna)/);
        expect(result.postData.readTime).toBe('1 min de lectura');

        const longWords = Array.from({ length: 450 }, (_, idx) => `palabra${idx}`).join(' ');
        expect(compiler.calculateReadTime(longWords)).toBe('3 min de lectura');
    });

    test('T01.6: Seguridad del endpoint Serverless api/blog-publish.js (401 y 400)', async () => {
        const handlerPath = path.join(rootDir, 'api', 'blog-publish.js');
        expect(fs.existsSync(handlerPath), 'El handler api/blog-publish.js debe existir').toBe(true);

        const handler = require(handlerPath);

        // Test 1: 401 sin encabezado Authorization
        let statusCode = null;
        let responseBody = null;
        const mockRes = {
            status: (code) => {
                statusCode = code;
                return {
                    json: (data) => { responseBody = data; }
                };
            }
        };

        await handler({ headers: {}, body: {} }, mockRes);
        expect(statusCode).toBe(401);
        expect(responseBody.error).toMatch(/no autorizado|token/i);

        // Test 2: 401 con token incorrecto
        process.env.BLOG_PUBLISH_SECRET = 'secret-test-123456';
        await handler({
            headers: { authorization: 'Bearer token-invalido' },
            body: {}
        }, mockRes);
        expect(statusCode).toBe(401);

        // Test 3: 400 si faltan campos obligatorios
        await handler({
            headers: { authorization: 'Bearer secret-test-123456' },
            body: { title: 'Solo título sin slug ni contenido' }
        }, mockRes);
        expect(statusCode).toBe(400);
        expect(responseBody.error).toMatch(/faltan campos obligatorios/i);
    });

    test('T01.7: Publicación exitosa vía endpoint api/blog-publish.js con token válido (200 OK)', async () => {
        const handlerPath = path.join(rootDir, 'api', 'blog-publish.js');
        const handler = require(handlerPath);

        process.env.BLOG_PUBLISH_SECRET = 'secret-test-123456';
        let statusCode = null;
        let responseBody = null;
        const mockRes = {
            status: (code) => {
                statusCode = code;
                return {
                    json: (data) => { responseBody = data; }
                };
            }
        };

        const markdownContent = fs.readFileSync(fixturePath, 'utf8');

        await handler({
            headers: { authorization: 'Bearer secret-test-123456' },
            body: { markdown: markdownContent }
        }, mockRes);

        expect(statusCode).toBe(200);
        expect(responseBody.success).toBe(true);
        expect(responseBody.slug).toBe(testSlug);
        expect(responseBody.url).toBe(`https://www.cuatropuntas.com/blog/posts/${testSlug}`);
    });

    test('T01.8: Agente Centinela auto-repara borrador corrupto (sin frontmatter YAML, sin fecha y sin imagen) y completa la publicación', async () => {
        const { selfHealBlog } = require(path.join(rootDir, 'scripts', 'self-heal-blog.js'));
        const corruptedDraftName = 'test-corrupted-draft-sentinel.md';
        const draftsDir = path.join(rootDir, 'content', 'drafts');
        if (!fs.existsSync(draftsDir)) fs.mkdirSync(draftsDir, { recursive: true });
        const corruptedDraftPath = path.join(draftsDir, corruptedDraftName);

        // Contenido intencionalmente roto: sin delimitadores ---, sin fecha, sin slug, sin imagen
        const brokenContent = `# Radieres de Hormigón H-20 para Viviendas en Santiago

En este artículo explicamos por qué el radier de hormigón armado H-20 es la solución estándar para construir viviendas sólidas y de Acero Galvanizado en la Región Metropolitana.

## Especificaciones Técnicas y Dosificación

- Dosificación de cemento certificada para resistencia R28.
- Malla electrosoldada C-139 con separadores plásticos.
- Polietileno de 0.2 mm como barrera de vapor contra la humedad del suelo.
`;
        fs.writeFileSync(corruptedDraftPath, brokenContent, 'utf8');

        // Respaldar estado del sitemap
        let originalSitemap = null;
        if (fs.existsSync(sitemapPath)) {
            originalSitemap = fs.readFileSync(sitemapPath, 'utf8');
        }

        let healedSlug = null;
        try {
            const healResult = await selfHealBlog({
                targetDraft: corruptedDraftPath,
                dryRun: false
            });

            expect(healResult).toBeDefined();
            expect(healResult.success).toBe(true);
            expect(healResult.slug).toBeDefined();
            healedSlug = healResult.slug;

            // 1. El borrador ahora tiene Frontmatter YAML canónico entre ---
            const healedContent = fs.readFileSync(corruptedDraftPath, 'utf8');
            expect(healedContent).toMatch(/^---\n[\s\S]*?\n---\n/);
            expect(healedContent).toContain('title:');
            expect(healedContent).toContain('slug:');
            expect(healedContent).toContain('image:');

            // 2. El archivo HTML existe físicamente
            const generatedHtmlPath = path.join(blogPostsDir, `${healedSlug}.html`);
            expect(fs.existsSync(generatedHtmlPath)).toBe(true);

            // 3. La portada WebP existe físicamente y cumple presupuesto < 100 KB
            const expectedWebp = path.join(publicDir, 'blog', 'images', `${healedSlug}.webp`);
            expect(fs.existsSync(expectedWebp)).toBe(true);
            const stats = fs.statSync(expectedWebp);
            expect(stats.size).toBeLessThan(100 * 1024);

            // 4. posts.json contiene la entrada actualizada
            const posts = JSON.parse(fs.readFileSync(postsJsonPath, 'utf8'));
            const entry = posts.find(p => p.slug === healedSlug);
            expect(entry).toBeDefined();
            expect(entry.slug).toBe(healedSlug);

        } finally {
            // Teardown limpio
            if (fs.existsSync(corruptedDraftPath)) {
                try { fs.unlinkSync(corruptedDraftPath); } catch (e) {}
            }
            if (healedSlug) {
                const generatedHtmlPath = path.join(blogPostsDir, `${healedSlug}.html`);
                if (fs.existsSync(generatedHtmlPath)) {
                    try { fs.unlinkSync(generatedHtmlPath); } catch (e) {}
                }
                const generatedWebp = path.join(publicDir, 'blog', 'images', `${healedSlug}.webp`);
                if (fs.existsSync(generatedWebp)) {
                    try { fs.unlinkSync(generatedWebp); } catch (e) {}
                }
                if (fs.existsSync(postsJsonPath)) {
                    try {
                        const posts = JSON.parse(fs.readFileSync(postsJsonPath, 'utf8'));
                        const filtered = posts.filter(p => p.slug !== healedSlug);
                        fs.writeFileSync(postsJsonPath, JSON.stringify(filtered, null, 2), 'utf8');
                    } catch (e) {}
                }
                if (fs.existsSync(blogIndexPath)) {
                    try {
                        let indexHtml = fs.readFileSync(blogIndexPath, 'utf8');
                        const cardRegex = new RegExp(`\\s*<!-- Post Card: ${healedSlug} -->[\\s\\S]*?<!-- End Post Card: ${healedSlug} -->`, 'gi');
                        if (indexHtml.includes(healedSlug)) {
                            indexHtml = indexHtml.replace(cardRegex, '');
                            fs.writeFileSync(blogIndexPath, indexHtml, 'utf8');
                        }
                    } catch (e) {}
                }
            }
            if (originalSitemap && fs.existsSync(sitemapPath)) {
                try { fs.writeFileSync(sitemapPath, originalSitemap, 'utf8'); } catch (e) {}
            }
        }
    });

    test('T032.1: Portada del blog (public/blog/index.html) muestra cintillo de vigencia con asterisco y enlace a /#contacto', async ({ page }) => {
        const fileUrl = `file:///${blogIndexPath.replace(/\\/g, '/')}`;
        await page.goto(fileUrl, { waitUntil: 'domcontentloaded' });

        const disclaimer = page.locator('#blog-pricing-disclaimer');
        await expect(disclaimer).toBeVisible();

        const disclaimerText = await disclaimer.innerText();
        expect(disclaimerText).toContain('*Nota sobre valores referenciales:');
        expect(disclaimerText).toContain('corresponden exclusivamente a las condiciones de mercado vigentes en la fecha de publicación indicada en cada entrada, por lo que pueden haber variado a la fecha actual.');

        const ctaLink = disclaimer.locator('a[href="/#contacto"]');
        await expect(ctaLink).toBeVisible();
        await expect(ctaLink).toHaveText('Cotizador Paramétrico Oficial');
    });

    test('T032.2: Plantilla de nuevos artículos (publish-blog.js) incluye nota de vigencia ligada a la fecha y preserva article p:first-of-type', async ({ page }) => {
        const scriptPath = path.join(rootDir, 'scripts', 'publish-blog.js');
        const compiler = require(scriptPath);
        const { metadata, content } = compiler.parseMarkdownWithFrontmatter(fs.readFileSync(fixturePath, 'utf8'));

        const compiled = compiler.compileAndPublishPost({ ...metadata, content }, { dryRun: true });
        expect(compiled.success).toBe(true);
        expect(compiled.html).toBeTruthy();

        await page.setContent(compiled.html, { waitUntil: 'domcontentloaded' });

        const postDisclaimer = page.locator('article header .blog-post-pricing-disclaimer');
        await expect(postDisclaimer).toBeVisible();

        const postDisclaimerText = await postDisclaimer.innerText();
        const expectedDateText = compiler.formatDateFullSpanish(metadata.date);
        expect(postDisclaimerText).toContain('*Nota sobre valores referenciales:');
        expect(postDisclaimerText).toContain(expectedDateText);

        const postCtaLink = postDisclaimer.locator('a[href="/#contacto"]');
        await expect(postCtaLink).toBeVisible();
        await expect(postCtaLink).toHaveText('Cotizador Paramétrico Oficial');

        // Verificar que SpeakableSpecification (article p:first-of-type) sigue apuntando al extracto y no al disclaimer
        await expect(postDisclaimer.locator('p')).toHaveCount(0);
        const firstParagraph = page.locator('article p:first-of-type').first();
        await expect(firstParagraph).toContainText(metadata.excerpt);
        const firstParagraphText = await firstParagraph.innerText();
        expect(firstParagraphText).not.toContain('*Nota sobre valores referenciales:');
    });

});

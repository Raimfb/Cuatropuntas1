const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const rootDir = path.join(__dirname, '..');
const scriptCoverPath = path.join(rootDir, 'scripts', 'generate-blog-cover.js');
const imagesDir = path.join(rootDir, 'public', 'blog', 'images');
const testImageSlug = 'test-cover-spec012';
const testWebpPath = path.join(imagesDir, `${testImageSlug}.webp`);
const fixtureInputPath = path.join(rootDir, 'public', 'blog_precios_construccion.jpg');

// Helper para limpiar artefactos de prueba
function cleanupTestImages() {
    if (fs.existsSync(testWebpPath)) {
        try { fs.unlinkSync(testWebpPath); } catch (e) {}
    }
    const fallbackTestPath = path.join(imagesDir, 'test-fallback-spec012.webp');
    if (fs.existsSync(fallbackTestPath)) {
        try { fs.unlinkSync(fallbackTestPath); } catch (e) {}
    }
}

test.describe('Spec 012: Generación Automatizada de Portadas con IA para el Blog', () => {

    test.beforeEach(async () => {
        cleanupTestImages();
    });

    test.afterAll(async () => {
        cleanupTestImages();
    });

    test('T01.1: El script scripts/generate-blog-cover.js debe existir y exportar funciones clave', async () => {
        expect(fs.existsSync(scriptCoverPath), 'El script scripts/generate-blog-cover.js debe existir').toBe(true);

        const coverModule = require(scriptCoverPath);
        expect(typeof coverModule.buildVisualPrompt).toBe('function');
        expect(typeof coverModule.processImageToWebp).toBe('function');
        expect(typeof coverModule.generateBlogCover).toBe('function');
    });

    test('T01.2: buildVisualPrompt genera prompt fotográfico arquitectónico con negative prompt estricto', async () => {
        const coverModule = require(scriptCoverPath);

        const topic = {
            title: "Radier vs Sobrecimiento en Casas de Acero Galvanizado en Santiago",
            category: "Materiales & Sistemas",
            excerpt: "Guía técnica para fundaciones de hormigón en la Región Metropolitana."
        };

        const { prompt, negativePrompt } = coverModule.buildVisualPrompt(topic);

        // Aserciones sobre el prompt positivo
        expect(prompt.toLowerCase()).toContain('santiago');
        expect(prompt.toLowerCase()).toContain('chile');
        expect(prompt.toLowerCase()).toMatch(/residential|architecture|steel|galvanized|concrete/);
        expect(prompt.toLowerCase()).toMatch(/photorealistic|photography/);

        // Aserciones sobre el negative prompt estricto (EARS-012-02)
        expect(negativePrompt.toLowerCase()).toContain('people');
        expect(negativePrompt.toLowerCase()).toContain('text');
        expect(negativePrompt.toLowerCase()).toMatch(/faces|cartoon|render|logo|watermark/);
    });

    test('T01.3: processImageToWebp convierte a WebP 16:9 (1200x675) con presupuesto estricto < 100 KB', async () => {
        const coverModule = require(scriptCoverPath);
        expect(fs.existsSync(fixtureInputPath), 'El fixture de imagen base debe existir').toBe(true);

        const resultPath = await coverModule.processImageToWebp(fixtureInputPath, testWebpPath, {
            width: 1200,
            height: 675,
            maxBytes: 100 * 1024
        });

        // 1. Archivo físico existe en la ruta esperada
        expect(fs.existsSync(testWebpPath), 'El archivo WebP debe haber sido creado físicamente').toBe(true);
        expect(resultPath).toBe(testWebpPath);

        // 2. Presupuesto de peso estricto < 100 KB (EARS-012-03)
        const stats = fs.statSync(testWebpPath);
        expect(stats.size).toBeLessThan(100 * 1024);
        expect(stats.size).toBeGreaterThan(1000); // No debe ser un archivo vacío corrupto

        // 3. Cabecera WebP válida (primeros bytes: RIFF...WEBP)
        const buffer = fs.readFileSync(testWebpPath);
        const header = buffer.toString('ascii', 0, 4);
        const format = buffer.toString('ascii', 8, 12);
        expect(header).toBe('RIFF');
        expect(format).toBe('WEBP');
    });

    test('T01.4: generateBlogCover implementa graceful fallback ante fallos de cuota o clave inválida', async () => {
        const coverModule = require(scriptCoverPath);

        const topic = {
            title: "Aislamiento Térmico y Confort en Invierno para Santiago",
            category: "Materiales & Sistemas"
        };
        const fallbackSlug = 'test-fallback-spec012';

        // Ejecución forzando clave ficticia para simular fallo de API
        const result = await coverModule.generateBlogCover(topic, fallbackSlug, {
            apiKey: 'AIzaSy_FAKE_INVALID_KEY_FOR_TESTING',
            dryRun: false
        });

        // Debe resolver con éxito utilizando el mecanismo de fallback no destructivo
        expect(result).toBeDefined();
        expect(result.success).toBe(true);
        expect(result.imagePath).toBe(`/blog/images/${fallbackSlug}.webp`);

        const physicalPath = path.join(imagesDir, `${fallbackSlug}.webp`);
        expect(fs.existsSync(physicalPath), 'La imagen de contingencia WebP debe existir físicamente').toBe(true);
        const stats = fs.statSync(physicalPath);
        expect(stats.size).toBeLessThan(100 * 1024);
    });

    test('T01.5: Integración en publish-blog.js propaga la ruta única /blog/images/${slug}.webp a metadatos y HTML', async () => {
        const { compileAndPublishPost, BLOG_POSTS_DIR } = require(path.join(rootDir, 'scripts', 'publish-blog.js'));
        const integrationSlug = 'post-prueba-imagen-unica-spec012';
        const expectedImagePath = `/blog/images/${integrationSlug}.webp`;
        const postHtmlPath = path.join(rootDir, 'public', 'blog', 'posts', `${integrationSlug}.html`);

        const sitemapPath = path.join(rootDir, 'public', 'sitemap.xml');
        let originalSitemapContent = null;
        if (fs.existsSync(sitemapPath)) {
            originalSitemapContent = fs.readFileSync(sitemapPath, 'utf8');
        }

        try {
            const publishResult = compileAndPublishPost({
                title: "Post de Prueba Integración Portada WebP Única",
                slug: integrationSlug,
                excerpt: "Validación de metadatos og:image y Schema.org con imágenes únicas de Spec 012.",
                category: "Casas Nuevas",
                content: "## Sección de Prueba\n\nContenido verificado.",
                image: expectedImagePath,
                date: "2026-09-09"
            });

            expect(publishResult.postData.image).toBe(expectedImagePath);
            expect(fs.existsSync(postHtmlPath)).toBe(true);

            const htmlContent = fs.readFileSync(postHtmlPath, 'utf8');

            // 1. og:image apunta a la URL canónica absoluta
            expect(htmlContent).toContain(`content="https://www.cuatropuntas.com${expectedImagePath}"`);

            // 2. twitter:image o imagen del artículo
            expect(htmlContent).toContain(`src="${expectedImagePath}"`);

            // 3. Schema.org TechArticle o metadatos
            expect(htmlContent).toContain('TechArticle');

            // 4. posts.json actualizado con la ruta de la portada
            const postsJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'public', 'blog', 'posts.json'), 'utf8'));
            const entry = postsJson.find(p => p.slug === integrationSlug);
            expect(entry).toBeDefined();
            expect(entry.image).toBe(expectedImagePath);

        } finally {
            // Teardown limpio del post de prueba
            if (fs.existsSync(postHtmlPath)) {
                try { fs.unlinkSync(postHtmlPath); } catch (e) {}
            }
            const postsJsonPath = path.join(rootDir, 'public', 'blog', 'posts.json');
            if (fs.existsSync(postsJsonPath)) {
                try {
                    const posts = JSON.parse(fs.readFileSync(postsJsonPath, 'utf8'));
                    const filtered = posts.filter(p => p.slug !== integrationSlug);
                    fs.writeFileSync(postsJsonPath, JSON.stringify(filtered, null, 2), 'utf8');
                } catch (e) {}
            }

            const blogIndexPath = path.join(rootDir, 'public', 'blog', 'index.html');
            if (fs.existsSync(blogIndexPath)) {
                try {
                    let indexHtml = fs.readFileSync(blogIndexPath, 'utf8');
                    const cardRegex = new RegExp(`\\s*<!-- Post Card: ${integrationSlug} -->[\\s\\S]*?<!-- End Post Card: ${integrationSlug} -->`, 'gi');
                    if (indexHtml.includes(integrationSlug)) {
                        indexHtml = indexHtml.replace(cardRegex, '');
                        fs.writeFileSync(blogIndexPath, indexHtml, 'utf8');
                    }
                } catch (e) {}
            }

            if (originalSitemapContent !== null && fs.existsSync(sitemapPath)) {
                fs.writeFileSync(sitemapPath, originalSitemapContent, 'utf8');
            }
        }
    });

    test('T01.6: Tier 3 Resilient Fallback genera portada WebP válida (< 100 KB) sin dependencias externas (sin Pillow ni FFmpeg)', async () => {
        const coverModule = require(scriptCoverPath);
        const resilientSlug = 'test-tier3-resilience-spec012';
        const resilientPhysicalPath = path.join(imagesDir, `${resilientSlug}.webp`);

        if (fs.existsSync(resilientPhysicalPath)) {
            try { fs.unlinkSync(resilientPhysicalPath); } catch (e) {}
        }

        try {
            const topic = {
                title: "Guía de Estructuras de Acero Galvanizado",
                category: "Materiales & Sistemas"
            };

            // Forzar modo sin herramientas externas (simula runner sin Pillow ni FFmpeg)
            const result = await coverModule.generateBlogCover(topic, resilientSlug, {
                apiKey: 'AIzaSy_SIMULATED_FAILING_API_KEY',
                forceNoExternalTools: true,
                dryRun: false
            });

            expect(result.success).toBe(true);
            expect(result.fallback).toBe(true);
            expect(result.imagePath).toBe(`/blog/images/${resilientSlug}.webp`);
            expect(fs.existsSync(resilientPhysicalPath)).toBe(true);

            // Validar cabecera WebP y tamaño < 100 KB
            const stats = fs.statSync(resilientPhysicalPath);
            expect(stats.size).toBeLessThan(100 * 1024);
            expect(stats.size).toBeGreaterThan(1000);

            const buffer = fs.readFileSync(resilientPhysicalPath);
            expect(buffer.toString('ascii', 0, 4)).toBe('RIFF');
            expect(buffer.toString('ascii', 8, 12)).toBe('WEBP');
        } finally {
            if (fs.existsSync(resilientPhysicalPath)) {
                try { fs.unlinkSync(resilientPhysicalPath); } catch (e) {}
            }
        }
    });

    test('T01.7: Integridad y unicidad de portadas del blog (cero portadas duplicadas y rotación anti-repetición)', async () => {
        const crypto = require('crypto');
        const postsJsonPath = path.join(rootDir, 'public', 'blog', 'posts.json');
        const posts = JSON.parse(fs.readFileSync(postsJsonPath, 'utf8'));
        expect(posts.length).toBeGreaterThan(0);

        const hashToSlugs = new Map();
        for (const post of posts) {
            expect(post.image, `${post.slug} debe definir image`).toBeTruthy();
            const imgPath = path.join(rootDir, 'public', post.image.replace(/^\//, ''));
            expect(fs.existsSync(imgPath), `Falta imagen física para ${post.slug}: ${post.image}`).toBe(true);

            const hash = crypto.createHash('sha256').update(fs.readFileSync(imgPath)).digest('hex');
            if (!hashToSlugs.has(hash)) hashToSlugs.set(hash, []);
            hashToSlugs.get(hash).push(post.slug);
        }

        const duplicates = [...hashToSlugs.entries()].filter(([, slugs]) => slugs.length > 1);
        expect(duplicates, `Portadas duplicadas detectadas: ${JSON.stringify(duplicates)}`).toEqual([]);

        const { resolveFallbackAsset } = require(scriptCoverPath);

        const noCatAsset = resolveFallbackAsset('', 'nuevo-slug-sin-categoria');
        expect(fs.existsSync(noCatAsset)).toBe(true);
        expect(path.basename(noCatAsset)).toMatch(/\.webp$/);
        expect(path.basename(noCatAsset)).not.toBe('template-quinchos.webp');

        const segAsset = resolveFallbackAsset('Segundos Pisos & Ampliaciones', 'ampliacion-prueba');
        expect(fs.existsSync(segAsset)).toBe(true);
        expect(path.basename(segAsset)).toBe('template-segundos-pisos.webp');

        // Anti-repetición: si la plantilla preferida ya fue usada recientemente, elige otra alternativa no-quincho
        const segHash = crypto.createHash('sha256').update(fs.readFileSync(segAsset)).digest('hex');
        const rotatedAsset = resolveFallbackAsset('Segundos Pisos & Ampliaciones', 'ampliacion-prueba', new Set([segHash]));
        expect(fs.existsSync(rotatedAsset)).toBe(true);
        expect(rotatedAsset).not.toBe(segAsset);
        expect(path.basename(rotatedAsset)).not.toBe('template-quinchos.webp');

        const quinchoAsset = resolveFallbackAsset('Quinchos', 'quincho-obra-prueba');
        expect(path.basename(quinchoAsset)).toBe('template-quinchos.webp');

        // Sin modelos deprecados en scripts/generate-blog-cover.js
        const coverSrc = fs.readFileSync(scriptCoverPath, 'utf8');
        expect(coverSrc).not.toMatch(/gemini-(1\.5|2\.0|2\.5)/i);
    });

    test('T01.8 (Spec 004): buildVisualPrompt prioriza detección deportiva antes que baño/remodel y excluye máquinas en gimnasio', async () => {
        const coverModule = require(scriptCoverPath);

        const camarinesPrompt = coverModule.buildVisualPrompt({
            title: 'Construcción de camarines con baños y duchas para clubes en Santiago',
            category: 'Recintos Deportivos',
            vertical: 'deportivo'
        });
        expect(camarinesPrompt.prompt.toLowerCase()).toContain('locker room');
        expect(camarinesPrompt.prompt.toLowerCase()).not.toContain('residential single-family house');

        const gymPrompt = coverModule.buildVisualPrompt({
            title: 'Obra civil para gimnasios y centros deportivos en RM',
            category: 'Recintos Deportivos',
            vertical: 'deportivo'
        });
        expect(gymPrompt.prompt.toLowerCase()).toContain('zero exercise equipment');
        expect(gymPrompt.prompt.toLowerCase()).not.toContain('residential single-family house');
        expect(gymPrompt.negativePrompt.toLowerCase()).toContain('gym machines');
    });

    test('T01.9 (Spec 004): 5 plantillas deportivas (< 100 KB) aisladas bidireccionalmente y unicidad SHA-256 en fallbacks deportivos seguidos', async () => {
        const crypto = require('crypto');
        const coverModule = require(scriptCoverPath);

        // 1. Verificar existencia, cabecera RIFF...WEBP y tamaño < 100 KB de las 5 plantillas deportivas
        const sportsPaths = Object.values(coverModule.SPORTS_TEMPLATE_FILES);
        expect(sportsPaths.length).toBe(5);
        for (const tplPath of sportsPaths) {
            expect(fs.existsSync(tplPath), `Falta plantilla deportiva ${tplPath}`).toBe(true);
            const st = fs.statSync(tplPath);
            expect(st.size).toBeGreaterThan(1000);
            expect(st.size).toBeLessThan(100 * 1024);
            const buf = fs.readFileSync(tplPath);
            expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
            expect(buf.toString('ascii', 8, 12)).toBe('WEBP');
        }

        // 2. Aislamiento bidireccional entre pool residencial y pool deportivo
        const allSportsSet = new Set(coverModule.SPORTS_TEMPLATE_NAMES);
        const resAsset = coverModule.resolveFallbackAsset('Casas Nuevas', 'casa-nueva-prueba', new Set(), { vertical: 'residencial', title: 'Casa en Acero Galvanizado' });
        expect(allSportsSet.has(path.basename(resAsset))).toBe(false);

        const sportTenis = coverModule.resolveFallbackAsset('Recintos Deportivos', 'cancha-tenis-club', new Set(), { vertical: 'deportivo', title: 'Cancha de Tenis en Arcilla' });
        expect(allSportsSet.has(path.basename(sportTenis))).toBe(true);
        expect(path.basename(sportTenis)).toBe('template-deportivo-tenis.webp');

        const sportCamarines = coverModule.resolveFallbackAsset('Recintos Deportivos', 'camarines-club', new Set(), { vertical: 'deportivo', title: 'Camarines con Baños y Duchas' });
        expect(path.basename(sportCamarines)).toBe('template-deportivo-camarines.webp');

        // 3. Unicidad SHA-256 ante fallbacks deportivos consecutivos con hashes previos saturados
        const allSportsHashes = new Set(sportsPaths.map(p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')));
        const slugA = 'test-sport-unique-a-spec004';
        const slugB = 'test-sport-unique-b-spec004';
        const pathA = path.join(imagesDir, `${slugA}.webp`);
        const pathB = path.join(imagesDir, `${slugB}.webp`);

        try {
            await coverModule.generateBlogCover(
                { title: 'Multicancha escolar en RM', category: 'Recintos Deportivos', vertical: 'deportivo' },
                slugA,
                { apiKey: 'AIzaSy_FAKE_TEST_KEY', recentHashesOverride: allSportsHashes }
            );
            const hashA = crypto.createHash('sha256').update(fs.readFileSync(pathA)).digest('hex');

            await coverModule.generateBlogCover(
                { title: 'Multicancha condominio en RM', category: 'Recintos Deportivos', vertical: 'deportivo' },
                slugB,
                { apiKey: 'AIzaSy_FAKE_TEST_KEY', recentHashesOverride: new Set([...allSportsHashes, hashA]) }
            );
            const hashB = crypto.createHash('sha256').update(fs.readFileSync(pathB)).digest('hex');

            expect(hashA).not.toBe(hashB);
            expect(fs.statSync(pathA).size).toBeLessThan(100 * 1024);
            expect(fs.statSync(pathB).size).toBeLessThan(100 * 1024);
        } finally {
            for (const p of [pathA, pathB]) {
                if (fs.existsSync(p)) {
                    try { fs.unlinkSync(p); } catch (e) {}
                }
            }
        }
    });

});

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const curatorScriptPath = path.join(rootDir, 'scripts', 'auto-curate-and-publish.js');
const evergreenCatalogPath = path.join(rootDir, 'content', 'evergreen-topics.json');
const tempCatalogPath = path.join(rootDir, 'content', 'temp-test-evergreen.json');

function cleanupTempCatalog() {
    if (fs.existsSync(tempCatalogPath)) {
        try { fs.unlinkSync(tempCatalogPath); } catch (e) {}
    }
}

test.describe('Spec 019: Motor de Curaduría Multi-Fuente y Respaldo Evergreen para el Blog', () => {

    test.beforeEach(() => {
        cleanupTempCatalog();
    });

    test.afterAll(() => {
        cleanupTempCatalog();
    });

    test('T01.1: El script auto-curate-and-publish.js debe exportar las funciones clave de curaduría multi-fuente', async () => {
        expect(fs.existsSync(curatorScriptPath), 'El script auto-curate-and-publish.js debe existir').toBe(true);

        const curator = require(curatorScriptPath);
        expect(typeof curator.fetchArchitectureRssFeed).toBe('function');
        expect(typeof curator.extractArchitectureTopics).toBe('function');
        expect(typeof curator.loadEvergreenCatalog).toBe('function');
        expect(typeof curator.markEvergreenTopicAsUsed).toBe('function');
        expect(typeof curator.selectNextTopicMultiSource).toBe('function');
        expect(typeof curator.buildGeminiPrompt).toBe('function');
    });

    test('T01.2: El catálogo content/evergreen-topics.json debe contener al menos 31 temas duales (residencial + deportivo) con estacionalidad DEC-05', async () => {
        expect(fs.existsSync(evergreenCatalogPath), 'content/evergreen-topics.json debe existir físicamente').toBe(true);

        const curator = require(curatorScriptPath);
        const topics = curator.loadEvergreenCatalog(evergreenCatalogPath);

        expect(Array.isArray(topics)).toBe(true);
        expect(topics.length).toBeGreaterThanOrEqual(31);

        // Validar esquema estricto de cada tema
        for (const topic of topics) {
            expect(topic.id, 'Cada tema debe tener id único').toBeTruthy();
            expect(topic.title, 'Cada tema debe tener title').toBeTruthy();
            expect(topic.category, 'Cada tema debe tener category').toBeTruthy();
            expect(topic.service, 'Cada tema debe tener service asociado').toBeTruthy();
            expect(['residencial', 'deportivo']).toContain(topic.vertical);
            expect(Array.isArray(topic.keywords), 'Keywords debe ser un array').toBe(true);
            expect(topic.keywords.length).toBeGreaterThanOrEqual(2);
            expect(typeof topic.used).toBe('boolean');
        }

        // Validar cobertura residencial, deportiva y estacionalidad DEC-05
        const services = topics.map(t => t.service.toLowerCase());
        expect(services.some(s => s.includes('casa'))).toBe(true);
        expect(services.some(s => s.includes('amplia') || s.includes('segundo'))).toBe(true);
        expect(services.some(s => s.includes('remodela'))).toBe(true);
        expect(services.some(s => s.includes('quincho'))).toBe(true);

        const sportsTopics = topics.filter(t => t.vertical === 'deportivo');
        expect(sportsTopics.length).toBe(5);
        expect(sportsTopics.every(t => t.category === 'Recintos Deportivos')).toBe(true);

        const quinchos = topics.filter(t => t.service === 'Quincho');
        expect(quinchos.length).toBeGreaterThanOrEqual(5);
        expect(quinchos.every(t => t.season === 'ago-feb')).toBe(true);

        const ampliaciones = topics.filter(t => t.service === 'Ampliacion');
        expect(ampliaciones.length).toBeGreaterThanOrEqual(5);
        expect(ampliaciones.every(t => t.season === 'mar-jul')).toBe(true);
    });

    test('T01.3: Cascada de resolución jerárquica (Fuente 1 YouTube -> Fuente 2 RSS -> Fuente 3 Evergreen)', async () => {
        const curator = require(curatorScriptPath);

        const existingPosts = [
            { title: 'Post Antiguo sobre Casas', slug: 'post-antiguo-casas' }
        ];

        // 1. Caso A: YouTube tiene temas viables y no duplicados -> Gana YouTube (Fuente 1)
        const sampleYouTubeTopics = [
            { title: 'Novedades de Construcción en Seco 2026', url: 'https://youtube.com/watch?v=123', source: 'youtube' }
        ];
        const sampleRssTopics = [
            { title: 'Tendencias de Madera en Chile', url: 'https://archdaily.cl/madera', source: 'architecture_rss' }
        ];
        const sampleEvergreen = [
            { id: 'eg-01', title: 'Quinchos Habitables todo el Año', category: 'Quinchos', used: false }
        ];

        const selectedA = curator.selectNextTopicMultiSource({
            youtubeTopics: sampleYouTubeTopics,
            rssTopics: sampleRssTopics,
            evergreenTopics: sampleEvergreen,
            existingPosts
        });
        expect(selectedA.source).toBe('youtube');
        expect(selectedA.title).toBe('Novedades de Construcción en Seco 2026');

        // 2. Caso B: YouTube vacío o con error -> Gana RSS de Arquitectura (Fuente 2)
        const selectedB = curator.selectNextTopicMultiSource({
            youtubeTopics: [],
            rssTopics: sampleRssTopics,
            evergreenTopics: sampleEvergreen,
            existingPosts
        });
        expect(selectedB.source).toBe('architecture_rss');
        expect(selectedB.title).toBe('Tendencias de Madera en Chile');

        // 3. Caso C: YouTube y RSS vacíos/fallidos -> Gana Catálogo Evergreen (Fuente 3)
        const selectedC = curator.selectNextTopicMultiSource({
            youtubeTopics: [],
            rssTopics: [],
            evergreenTopics: sampleEvergreen,
            existingPosts
        });
        expect(selectedC.source).toBe('evergreen_catalog');
        expect(selectedC.title).toBe('Quinchos Habitables todo el Año');
    });

    test('T01.4: Resiliencia ante fallos de red y deduplicación contra posts existentes', async () => {
        const curator = require(curatorScriptPath);

        // 1. Timeout / Error en RSS retorna null o array vacío sin lanzar excepción
        const deadUrl = 'https://dominio-inexistente-12345-fake.cl/feed.xml';
        const rssResult = await curator.fetchArchitectureRssFeed(deadUrl, 500);
        expect(rssResult === null || Array.isArray(rssResult)).toBe(true);

        // 2. Deduplicación semántica: descarta temas que coincidan en título o slug con posts.json
        const existingPosts = [
            { title: 'Aislación Térmica Zona 3 RM OGUC', slug: 'aislacion-termica-zona-3-rm-oguc' }
        ];
        const duplicateCandidate = [
            { title: 'Aislación Térmica en la Zona 3 de la RM con Norma OGUC', source: 'architecture_rss' }
        ];
        const freshEvergreen = [
            { id: 'eg-99', title: 'Impermeabilización de Duchas y Prevención de Filtraciones', category: 'Remodelaciones', used: false }
        ];

        const selected = curator.selectNextTopicMultiSource({
            youtubeTopics: [],
            rssTopics: duplicateCandidate,
            evergreenTopics: freshEvergreen,
            existingPosts
        });

        // Debe descartar el candidato duplicado de RSS y saltar al evergreen limpio
        expect(selected.source).toBe('evergreen_catalog');
        expect(selected.title).toContain('Impermeabilización de Duchas');
    });

    test('T01.5: Persistencia de estado used: true en el catálogo evergreen', async () => {
        const curator = require(curatorScriptPath);

        const initialMockCatalog = [
            { id: 'eg-test-01', title: 'Tema Test 1', used: false, lastUsedDate: null },
            { id: 'eg-test-02', title: 'Tema Test 2', used: false, lastUsedDate: null }
        ];
        fs.writeFileSync(tempCatalogPath, JSON.stringify(initialMockCatalog, null, 2), 'utf8');

        // Marcar tema 1 como usado
        const success = curator.markEvergreenTopicAsUsed(tempCatalogPath, 'eg-test-01');
        expect(success).toBe(true);

        // Verificar persistencia en disco
        const updatedCatalog = JSON.parse(fs.readFileSync(tempCatalogPath, 'utf8'));
        const topic1 = updatedCatalog.find(t => t.id === 'eg-test-01');
        const topic2 = updatedCatalog.find(t => t.id === 'eg-test-02');

        expect(topic1.used).toBe(true);
        expect(topic1.lastUsedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(topic2.used).toBe(false);
    });

    test('T01.6: buildGeminiPrompt debe orientar a audiencia B2C e inyectar doble CTA (Cotizador + Cal.com)', async () => {
        const curator = require(curatorScriptPath);

        const prompt = curator.buildGeminiPrompt({
            title: "¿Conviene ampliar hacia el patio o construir un segundo piso?",
            category: "Segundos Pisos & Ampliaciones"
        });

        // 1. Tono y audiencia B2C para dueños de casa
        expect(prompt).toMatch(/dueños de casa|familias|propietarios|b2c/i);
        expect(prompt).toMatch(/elevar el nivel de conciencia|mitos|cotidiano/i);

        // 2. Doble CTA obligatorio de agendamiento
        expect(prompt).toContain('https://www.cuatropuntas.com/#cotizador');
        expect(prompt).toMatch(/cal\.com\/cuatropuntas(\.com)?\/visita-tecnica/i);
    });

    test('T01.7 (Spec 004): resolveTargetVertical alterna 50/50 según posts[0], respeta overrides y autodetección en force-topic', async () => {
        const curator = require(curatorScriptPath);

        const lastRes = [{ slug: 'casa-nueva', category: 'Casas Nuevas', vertical: 'residencial', date: '2026-12-12' }];
        const lastDep = [{ slug: 'multicancha-rm', category: 'Recintos Deportivos', vertical: 'deportivo', date: '2026-12-16' }];

        expect(curator.resolveTargetVertical(lastRes)).toBe('deportivo');
        expect(curator.resolveTargetVertical(lastDep)).toBe('residencial');
        expect(curator.resolveTargetVertical([])).toBe('residencial');

        expect(curator.resolveTargetVertical(lastRes, 'auto')).toBe('deportivo');
        expect(curator.resolveTargetVertical(lastRes, 'residencial')).toBe('residencial');
        expect(curator.resolveTargetVertical(lastDep, 'deportivo')).toBe('deportivo');
        expect(() => curator.resolveTargetVertical(lastRes, 'industrial')).toThrow(/Vertical inválido/i);

        expect(curator.resolveTargetVertical(lastRes, null, 'Construcción de camarines con baños para clubes')).toBe('deportivo');
        expect(curator.resolveTargetVertical(lastDep, null, 'Construcción de quincho en acero galvanizado')).toBe('residencial');
    });

    test('T01.8 (Spec 004): Turno deportivo aísla duplicados, usa SPORTS_CONTINGENCY_POOL y entra a ciclo 2 sin caer a residencial', async () => {
        const curator = require(curatorScriptPath);
        const topics = curator.loadEvergreenCatalog(evergreenCatalogPath);
        const sportsPillars = topics.filter(t => t.vertical === 'deportivo');

        // Un post residencial con palabras en común ("santiago", "precios") no bloquea pilares deportivos
        const residentialOnlyPosts = [
            { title: 'Precios construir casa en Santiago obra civil 2026', slug: 'precios-casa-santiago', vertical: 'residencial', category: 'Casas Nuevas' }
        ];
        const firstPick = curator.selectNextTopicMultiSource({
            evergreenTopics: topics,
            existingPosts: residentialOnlyPosts,
            targetVertical: 'deportivo',
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(firstPick.vertical).toBe('deportivo');
        expect(firstPick.category).toBe('Recintos Deportivos');
        expect(firstPick.source).toBe('evergreen_catalog');

        // Con los 5 pilares deportivos ya publicados -> debe pasar a SPORTS_CONTINGENCY_POOL
        const publishedPillars = sportsPillars.map(t => ({
            title: t.title,
            slug: t.id,
            vertical: 'deportivo',
            category: 'Recintos Deportivos'
        }));
        const secondPick = curator.selectNextTopicMultiSource({
            evergreenTopics: topics,
            existingPosts: publishedPillars,
            targetVertical: 'deportivo',
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(secondPick.vertical).toBe('deportivo');
        expect(secondPick.category).toBe('Recintos Deportivos');
        expect(secondPick.source).toBe('sports_contingency_pool');

        // Con pilares + SPORTS_CONTINGENCY_POOL publicados -> ciclo 2 deportivo (nunca contingencia residencial)
        const allSportsPublished = [
            ...publishedPillars,
            ...curator.SPORTS_CONTINGENCY_POOL.map((t, idx) => ({
                title: t.title,
                slug: `sport-cont-${idx}`,
                vertical: 'deportivo',
                category: 'Recintos Deportivos'
            }))
        ];
        const cyclePick = curator.selectNextTopicMultiSource({
            evergreenTopics: topics,
            existingPosts: allSportsPublished,
            targetVertical: 'deportivo',
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(cyclePick.vertical).toBe('deportivo');
        expect(cyclePick.category).toBe('Recintos Deportivos');
        expect(cyclePick.source).toBe('evergreen_catalog_cycle');
        expect(cyclePick.title).toContain('2026');
    });

    test('T01.9 (Spec 004): Estacionalidad DEC-05 en America/Santiago, reinicio >= 180 días y lazy skip de YouTube/RSS', async () => {
        const curator = require(curatorScriptPath);
        const topics = curator.loadEvergreenCatalog(evergreenCatalogPath);

        // Borde horario UTC que ya es mes siguiente vs Santiago (2026-08-01T02:00:00Z = 2026-07-31 22:00 en Santiago => julio = mar-jul)
        const julySantiago = new Date('2026-08-01T02:00:00Z');
        expect(curator.getSantiagoDateParts(julySantiago).month).toBe(7);

        const julyPick = curator.selectNextTopicMultiSource({
            youtubeTopics: [{ title: 'Video Externo YouTube Cualquiera Largo', source: 'youtube' }],
            rssTopics: [{ title: 'Noticia Arquitectura Externa Chilena', source: 'architecture_rss' }],
            evergreenTopics: topics,
            existingPosts: [],
            targetVertical: 'residencial',
            referenceDate: julySantiago
        });
        expect(julyPick.service).toBe('Ampliacion');
        expect(julyPick.seasonalPriority).toBe('mar-jul');

        // Diciembre en Santiago => ago-feb => Quinchos gana antes de YouTube/RSS
        const decPick = curator.selectNextTopicMultiSource({
            youtubeTopics: [{ title: 'Video Externo YouTube Cualquiera Largo', source: 'youtube' }],
            rssTopics: [{ title: 'Noticia Arquitectura Externa Chilena', source: 'architecture_rss' }],
            evergreenTopics: topics,
            existingPosts: [],
            targetVertical: 'residencial',
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(decPick.service).toBe('Quincho');
        expect(decPick.seasonalPriority).toBe('ago-feb');

        // Reinicio anual >= 180 días: si todos los Quinchos están usados hace < 180 días cae a YouTube; si >= 180 días reaparece
        const mockSeasonOnly = [
            { id: 'q-1', title: 'Quincho de Obra Tradicional Verano', category: 'Quinchos', service: 'Quincho', vertical: 'residencial', season: 'ago-feb', used: true, lastUsedDate: '2026-10-01' }
        ];
        const within180 = curator.selectNextTopicMultiSource({
            youtubeTopics: [{ title: 'Video Externo YouTube Construcción en Seco', source: 'youtube' }],
            evergreenTopics: mockSeasonOnly,
            existingPosts: [],
            targetVertical: 'residencial',
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(within180.source).toBe('youtube');

        const after180Catalog = [
            { id: 'q-1', title: 'Quincho de Obra Tradicional Verano', category: 'Quinchos', service: 'Quincho', vertical: 'residencial', season: 'ago-feb', used: true, lastUsedDate: '2026-01-10' }
        ];
        const over180 = curator.selectNextTopicMultiSource({
            youtubeTopics: [{ title: 'Video Externo YouTube Construcción en Seco', source: 'youtube' }],
            evergreenTopics: after180Catalog,
            existingPosts: [],
            targetVertical: 'residencial',
            referenceDate: new Date('2026-08-20T15:00:00Z')
        });
        expect(over180.id).toBe('q-1');
        expect(over180.seasonalPriority).toBe('ago-feb');

        // Lazy skip: ni YouTube ni RSS se ejecutan en turno deportivo ni cuando hay tema estacional disponible
        let fetchCount = 0;
        const spyFetch = async () => { fetchCount++; return null; };
        const dryDep = await curator.autoCurateAndPublish({
            dryRun: true,
            mockAi: true,
            vertical: 'deportivo',
            fetchYouTube: spyFetch,
            fetchArchitecture: spyFetch,
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(dryDep.success).toBe(true);
        expect(dryDep.vertical).toBe('deportivo');
        expect(fetchCount).toBe(0);

        const dryResSeasonal = await curator.autoCurateAndPublish({
            dryRun: true,
            mockAi: true,
            vertical: 'residencial',
            fetchYouTube: spyFetch,
            fetchArchitecture: spyFetch,
            referenceDate: new Date('2026-12-16T15:00:00Z')
        });
        expect(dryResSeasonal.success).toBe(true);
        expect(dryResSeasonal.vertical).toBe('residencial');
        expect(fetchCount).toBe(0);
    });

});

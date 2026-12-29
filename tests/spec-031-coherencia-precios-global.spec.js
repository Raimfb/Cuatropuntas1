const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const baseDir = path.resolve(__dirname, '..');

test.describe('Spec 031 & 036: Coherencia Total de Precios y Reserva Interna Territorial (Sitio, Servicios y Agentes)', () => {

    test('T031.1: api/mcp.js usa matriz SSOT, cálculo interno RM, +8% DOM etapa Idea y valores netos (+IVA) sin exponer anillos', async () => {
        const mcpHandler = require(path.join(baseDir, 'api', 'mcp.js'));
        const mcpSource = fs.readFileSync(path.join(baseDir, 'api', 'mcp.js'), 'utf8');

        expect(mcpSource).not.toContain('13.5');
        expect(mcpSource).not.toContain('15.5');

        const invokeMcp = async (method, body = {}) => {
            let statusCode = 200;
            let payload = null;
            await mcpHandler({ method, body }, {
                setHeader: () => {},
                status: (code) => {
                    statusCode = code;
                    return {
                        json: (data) => { payload = data; },
                        end: () => {}
                    };
                }
            });
            return { statusCode, payload };
        };

        // 1. GET schema exposes tipo_proyecto, comuna, permisos
        const getRes = await invokeMcp('GET');
        expect(getRes.statusCode).toBe(200);
        const cotizarGet = getRes.payload.tools.find(t => t.name === 'cotizar_construccion');
        expect(cotizarGet.inputSchema.properties.tipo_proyecto.enum).toEqual(['casa_nueva', 'segundo_piso', 'quincho', 'remodelacion']);
        expect(cotizarGet.inputSchema.properties.comuna.type).toBe('string');
        expect(cotizarGet.inputSchema.properties.permisos.enum).toContain('Idea');
        expect(cotizarGet.inputSchema.required).toEqual(['metros_cuadrados', 'materialidad']);

        // 2. POST tools/list matches schema
        const listRes = await invokeMcp('POST', { method: 'tools/list', id: 10 });
        expect(listRes.statusCode).toBe(200);
        expect(listRes.payload.result.tools[0].inputSchema.properties.comuna).toBeDefined();

        // 3. POST tools/call across all 5 rings + DOM stages
        const cases = [
            { args: { metros_cuadrados: 100, materialidad: 'acero_galvanizado', tipo_proyecto: 'casa_nueva', comuna: 'Puente Alto', permisos: 'Idea' }, expectedUF: '2052 UF', raised: false },
            { args: { metros_cuadrados: 100, materialidad: 'acero_galvanizado', tipo_proyecto: 'casa_nueva', comuna: 'Pirque', permisos: 'Idea' }, expectedUF: '2093 UF', raised: true },
            { args: { metros_cuadrados: 100, materialidad: 'acero_galvanizado', tipo_proyecto: 'casa_nueva', comuna: 'Buin', permisos: 'Idea' }, expectedUF: '2216 UF', raised: true },
            { args: { metros_cuadrados: 100, materialidad: 'acero_galvanizado', tipo_proyecto: 'casa_nueva', comuna: 'Chicureo', permisos: 'Idea' }, expectedUF: '2421 UF', raised: true },
            { args: { metros_cuadrados: 100, materialidad: 'acero_galvanizado', tipo_proyecto: 'casa_nueva', comuna: 'Las Condes', permisos: 'Idea' }, expectedUF: '2503 UF', raised: true },
            { args: { metros_cuadrados: 60, materialidad: 'sip', tipo_proyecto: 'segundo_piso', comuna: 'Puente Alto', permisos: 'Planos' }, expectedUF: '1397 UF', raised: false },
            { args: { metros_cuadrados: 25, materialidad: 'albanileria', tipo_proyecto: 'quincho', comuna: 'Puente Alto', permisos: 'Idea' }, expectedUF: '405 UF', raised: false },
            { args: { metros_cuadrados: 50, materialidad: 'albanileria', tipo_proyecto: 'remodelacion', comuna: 'Puente Alto', permisos: 'Idea' }, expectedUF: '650 UF', raised: false }
        ];

        for (const c of cases) {
            const callRes = await invokeMcp('POST', { method: 'tools/call', id: 20, params: { name: 'cotizar_construccion', arguments: c.args } });
            const text = callRes.payload.result.content[0].text;
            expect(text).toContain(c.expectedUF);
            expect(text).toContain('netos (+IVA)');
            expect(text).not.toMatch(/Anillo\s*[1-5]|Territorio:|x1\.(22|18|02)|\+22%|\+18%/i);
            if (c.raised) {
                expect(text).toContain('valor de suelo y lejanía de la urbe de Santiago');
            }
        }

        // Quinchos no tienen tarifa en Panel SIP (decisión comercial 2026-12-04)
        const quinchoSip = await invokeMcp('POST', { method: 'tools/call', id: 21, params: { name: 'cotizar_construccion', arguments: { metros_cuadrados: 25, materialidad: 'sip', tipo_proyecto: 'quincho', comuna: 'Puente Alto', permisos: 'Idea' } } });
        const quinchoSipText = quinchoSip.payload.result.content[0].text;
        expect(quinchoSipText).toMatch(/no existe tarifa en panel SIP/i);
        expect(quinchoSipText).not.toContain('UF netos (+IVA)');

        // Casa Habitable válida (15 UF/m² Acero Galvanizado y 17 UF/m² SIP) y rechazos fuera de Casa Nueva / Albañilería
        const habAcero = await invokeMcp('POST', { method: 'tools/call', id: 22, params: { name: 'cotizar_construccion', arguments: { metros_cuadrados: 70, materialidad: 'acero_galvanizado', tipo_proyecto: 'casa_nueva', terminaciones: 'habitable', comuna: 'Puente Alto', permisos: 'PermisoAprobado' } } });
        expect(habAcero.payload.result.content[0].text).toContain('987 UF');
        expect(habAcero.payload.result.content[0].text).toContain('Casa Nueva Habitable');

        const habSip = await invokeMcp('POST', { method: 'tools/call', id: 23, params: { name: 'cotizar_construccion', arguments: { metros_cuadrados: 70, materialidad: 'sip', tipo_proyecto: 'casa_nueva', terminaciones: 'habitable', comuna: 'Puente Alto', permisos: 'PermisoAprobado' } } });
        expect(habSip.payload.result.content[0].text).toContain('1119 UF');

        const habAlba = await invokeMcp('POST', { method: 'tools/call', id: 24, params: { name: 'cotizar_construccion', arguments: { metros_cuadrados: 70, materialidad: 'albanileria', tipo_proyecto: 'casa_nueva', terminaciones: 'habitable', comuna: 'Puente Alto', permisos: 'Idea' } } });
        expect(habAlba.payload.result.content[0].text).toMatch(/exclusivamente a casa_nueva/i);
        expect(habAlba.payload.result.content[0].text).not.toContain('UF netos (+IVA)');

        const habAmpl = await invokeMcp('POST', { method: 'tools/call', id: 25, params: { name: 'cotizar_construccion', arguments: { metros_cuadrados: 40, materialidad: 'acero_galvanizado', tipo_proyecto: 'segundo_piso', terminaciones: 'habitable', comuna: 'Puente Alto', permisos: 'Idea' } } });
        expect(habAmpl.payload.result.content[0].text).toMatch(/exclusivamente a casa_nueva/i);
    });

    test('T031.2: Coherencia HTML, +IVA, reserva territorial, DOM y WebMCP en precios.html e index.html', async () => {
        const preciosHtml = fs.readFileSync(path.join(baseDir, 'public', 'precios.html'), 'utf8');
        const indexHtml = fs.readFileSync(path.join(baseDir, 'public', 'index.html'), 'utf8');

        // precios.html checks
        expect(preciosHtml).not.toContain('hay zonas donde el costo es más accesible');
        expect(preciosHtml).not.toContain('5 Anillos Logísticos RM');
        expect(preciosHtml).not.toContain('+22%');
        expect(preciosHtml).not.toContain('+18%');
        expect(preciosHtml).toContain('+8%');
        expect(preciosHtml).not.toContain('+2%');
        expect(preciosHtml).toContain('valor del suelo');
        expect(preciosHtml).toContain('Desde 19 UF<span class="text-sm font-normal text-gray-500">/m² +IVA</span>');
        expect(preciosHtml).toContain('Desde 22 UF<span class="text-sm font-normal text-gray-500">/m² +IVA</span>');
        expect(preciosHtml).toContain('Desde 12 UF<span class="text-sm font-normal text-gray-500">/m² +IVA</span>');
        expect(preciosHtml).toContain('Desde 11 UF<span class="text-sm font-normal text-gray-500">/m² +IVA</span>');
        expect(preciosHtml).toContain('65 a 95 UF<span class="text-sm font-normal text-gray-500">/recinto +IVA</span>');
        expect(preciosHtml).toContain('90 a 160 UF<span class="text-sm font-normal text-gray-500">/recinto +IVA</span>');

        // WebMCP en precios.html sincronizado (quincho madera/acero_galvanizado 12 y albanileria 15, sin SIP)
        expect(preciosHtml).toContain('quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }');
        expect(preciosHtml).toContain('remodelacion: { acero_galvanizado: 11, sip: 13, albanileria: 13 }');
        expect(preciosHtml).toContain('nota_condiciones:');

        // index.html checks
        expect(indexHtml).toContain('/m² +IVA</span>');
        expect(indexHtml).not.toContain('5 Anillos Logísticos RM');
        expect(indexHtml).not.toContain('Anillo 1');
        expect(indexHtml).not.toContain('Sector Oriente +22%');
        expect(indexHtml).toContain('valor de suelo');
        expect(indexHtml).toContain('nota_condiciones:');
        expect(indexHtml).toContain('total_estimado_neto_uf:');

        // Guardrail: sin jerga térmica de laboratorio en ventas
        expect(preciosHtml).not.toContain('Art. 4.1.10');
        expect(preciosHtml).not.toContain('W/m²K');
        expect(indexHtml).not.toContain('Art. 4.1.10');
        expect(indexHtml).not.toContain('W/m²K');
    });

    test('T031.3: Transparencia comercial y preservación SEO en /servicios/*, subsidio-minvu y politicas.html', async () => {
        const serviceFiles = [
            { file: 'casas-nuevas.html', low: '15', high: '25', isObraNueva: true },
            { file: 'segundos-pisos.html', low: '22', high: '27', isObraNueva: true },
            { file: 'remodelaciones.html', low: '11', high: '13', isObraNueva: false },
            { file: 'quinchos.html', low: '12', high: '15', isObraNueva: false }
        ];

        for (const item of serviceFiles) {
            const html = fs.readFileSync(path.join(baseDir, 'public', 'servicios', item.file), 'utf8');
            expect(html).toContain('Valores netos (+IVA)');
            expect(html).not.toContain('Anillo 1');
            expect(html).not.toContain('5 Anillos Logísticos RM');
            expect(html).not.toContain('Sector Oriente +22%');
            expect(html).toContain('valor del suelo');
            if (item.isObraNueva) {
                expect(html).toContain('+8% desde cero');
            } else {
                expect(html).toContain('evaluación');
            }

            // Guardrails intactos: meta description 120-165 & JSON-LD AggregateOffer
            const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
            expect(descMatch).not.toBeNull();
            expect(descMatch[1].length).toBeGreaterThanOrEqual(120);
            expect(descMatch[1].length).toBeLessThanOrEqual(165);

            const jsonLd = JSON.parse(html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)[1]);
            const serviceNode = jsonLd['@graph'].find(n => n['@type'] === 'Service');
            expect(serviceNode.offers.lowPrice).toBe(item.low);
            expect(serviceNode.offers.highPrice).toBe(item.high);
        }

        const subsidioHtml = fs.readFileSync(path.join(baseDir, 'public', 'subsidio-minvu-sitio-propio.html'), 'utf8');
        expect(subsidioHtml).toContain('Desde 19 UF<span class="text-base font-normal text-gray-500">/m² +IVA</span>');
        expect(subsidioHtml).toContain('Desde 21 UF<span class="text-base font-normal text-gray-500">/m² +IVA</span>');
        expect(subsidioHtml).toContain('Desde 25 UF<span class="text-base font-normal text-gray-500">/m² +IVA</span>');
        expect(subsidioHtml).not.toContain('5 Anillos Logísticos RM');
        expect(subsidioHtml).toContain('valor de suelo');

        const politicasHtml = fs.readFileSync(path.join(baseDir, 'public', 'politicas.html'), 'utf8');
        expect(politicasHtml).toContain('valores netos (+IVA) referenciales de partida');
        expect(politicasHtml).not.toContain('5 Anillos Logísticos de la Región Metropolitana');
        expect(politicasHtml).toContain('+8% en proyectos desde cero');
    });

    test('T031.4: api/markdown.js, lib/whatsapp-ai.js, api/chat.js y lib/agent-consultor.js ocultan anillos RM y preservan +8% DOM', async () => {
        const markdownHandler = require(path.join(baseDir, 'api', 'markdown.js'));
        const fetchMd = (query) => {
            let body = '';
            markdownHandler({ query }, {
                setHeader: () => {},
                status: () => ({ send: (s) => { body = s; } })
            });
            return body;
        };

        const preciosMd = fetchMd({ page: 'precios' });
        expect(preciosMd).toContain('Criterios de Evaluación Técnica y Gestión DOM');
        expect(preciosMd).not.toContain('Anillo 5');
        expect(preciosMd).not.toContain('x1.22');
        expect(preciosMd).not.toContain('x1.18');
        expect(preciosMd).toContain('`1.08`');
        expect(preciosMd).not.toContain('x1.02');
        expect(preciosMd).toContain('`1.00`');
        expect(preciosMd).toContain('+8% (`1.08`)');

        const defaultMd = fetchMd({});
        expect(defaultMd).toContain('Ligera Acero Galvanizado desde 11 UF/m² | Sólida Albañilería desde 13 UF/m²');
        expect(defaultMd).toContain('Condiciones de Obra y Emplazamiento RM');
        expect(defaultMd).not.toContain('5 Anillos Logísticos RM');
        expect(defaultMd).toContain('**+8%** por etapa desde cero');

        const whatsappSrc = fs.readFileSync(path.join(baseDir, 'lib', 'whatsapp-ai.js'), 'utf8');
        expect(whatsappSrc).toContain('PROHIBIDO mencionar anillos logísticos, porcentajes territoriales internos');
        expect(whatsappSrc).not.toContain('x1.22');
        expect(whatsappSrc).toContain('suma +8% (x1.08)');
        const waMatrizMatch = whatsappSrc.match(/### MATRIZ OFICIAL[\s\S]*?(?=### FORMATO DE NEGRITAS)/);
        expect(waMatrizMatch).not.toBeNull();
        expect(waMatrizMatch[0]).not.toContain('**'); // Estricto formato WhatsApp sin negritas dobles

        const chatSrc = fs.readFileSync(path.join(baseDir, 'api', 'chat.js'), 'utf8');
        expect(chatSrc).toContain('PROHIBIDO mencionar anillos logísticos, porcentajes territoriales internos');
        expect(chatSrc).toContain('suma +8% (x1.08)');
        expect(chatSrc).not.toContain('Anillo 5 Sector Oriente');

        const consultorSrc = fs.readFileSync(path.join(baseDir, 'lib', 'agent-consultor.js'), 'utf8');
        expect(consultorSrc).toContain('PROHIBIDO mencionar anillos logísticos, porcentajes territoriales internos');
        expect(consultorSrc).toContain('+8% desde cero / etapa Idea');
    });

    test('T031.5: Agent Skill SKILL.md, index.json SHA-256 y script curador están sincronizados', async () => {
        const skillPath = path.join(baseDir, 'public', '.well-known', 'agent-skills', 'cotizar-proyecto', 'SKILL.md');
        const indexPath = path.join(baseDir, 'public', '.well-known', 'agent-skills', 'index.json');

        const skillContent = fs.readFileSync(skillPath, 'utf8');
        expect(skillContent).toContain('Criterios de Obra, Terreno y Emplazamiento RM');
        expect(skillContent).not.toContain('5 Anillos Logísticos');
        expect(skillContent).toContain('+8%` (`1.08`)');
        expect(skillContent).toContain('desde 19 UF/m²');
        expect(skillContent).toContain('desde 21 UF/m²');
        expect(skillContent).toContain('desde 25 UF/m²');

        const indexJson = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        const entry = indexJson.skills.find(s => s.name === 'cotizar-proyecto');
        const expectedHash = 'sha256:' + crypto.createHash('sha256').update(fs.readFileSync(skillPath, 'utf8').replace(/\r\n/g, '\n'), 'utf8').digest('hex');
        expect(entry.digest).toBe(expectedHash);

        const curateSrc = fs.readFileSync(path.join(baseDir, 'scripts', 'auto-curate-and-publish.js'), 'utf8');
        expect(curateSrc).toContain('prohibido exponer anillos logísticos o porcentajes territoriales por comuna');
        expect(curateSrc).toContain('+8% desde cero');
    });

    test('T031.6: Catálogo cerrado — sin paneles alternativos, sin marcas registradas Metalcom/Metalcon/Cintac y quinchos Acero Galvanizado 12 / Albañilería 15', async () => {
        const forbidden = /covintec/i;
        const commercialSurfaces = [
            'AGENTS.md',
            'api/quote.js', 'api/mcp.js', 'api/markdown.js', 'api/chat.js',
            'lib/whatsapp-ai.js', 'lib/agent-consultor.js', 'lib/knowledge-retriever.js',
            'public/index.html', 'public/precios.html',
            'public/servicios/casas-nuevas.html', 'public/servicios/segundos-pisos.html',
            'public/servicios/quinchos.html', 'public/servicios/remodelaciones.html',
            'public/subsidio-minvu-sitio-propio.html',
            'public/llms.txt', 'public/llms-full.txt'
        ];
        for (const rel of commercialSurfaces) {
            const content = fs.readFileSync(path.join(baseDir, rel), 'utf8');
            expect(content, `${rel} no debe ofrecer paneles alternativos`).not.toMatch(forbidden);
        }

        // Quinchos: sin rama de 14 UF/m² ni opción SIP en motor, MCP y wizard
        const quoteSrc = fs.readFileSync(path.join(baseDir, 'api', 'quote.js'), 'utf8');
        expect(quoteSrc).not.toMatch(/baseUFm2 = 14/);
        const mcpSrc = fs.readFileSync(path.join(baseDir, 'api', 'mcp.js'), 'utf8');
        expect(mcpSrc).not.toMatch(/quincho:\s*\{[^}]*sip/);
        const wizardSrc = fs.readFileSync(path.join(baseDir, 'public', 'quote-wizard.js'), 'utf8');
        expect(wizardSrc).not.toContain('Estructura Mixta con Cubierta Termoaislada');

        const preciosHtml = fs.readFileSync(path.join(baseDir, 'public', 'precios.html'), 'utf8');
        expect(preciosHtml).toContain('quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }');
        expect(preciosHtml).not.toMatch(/sip:\s*14/);

        // SDR: regla de catálogo cerrado, sin quinchos en Panel SIP
        const waSrc = fs.readFileSync(path.join(baseDir, 'lib', 'whatsapp-ai.js'), 'utf8');
        expect(waSrc).toContain('Catálogo Cerrado de Sistemas (Regla Prohibida)');
        expect(waSrc).toContain('NO se ofrece en quinchos');
        expect(waSrc).not.toMatch(/14 UF\/m² \+IVA quinchos/);

        // Guardrail permanente: cero ocurrencias de marcas registradas Metalcom / Metalcon / Cintac en superficies comerciales, blog y agénticas
        const FORBIDDEN_TRADEMARK_RE = /metalco[mn]|cintac/i;
        const collectFiles = (dir, extFilter) => {
            const fullDir = path.join(baseDir, dir);
            if (!fs.existsSync(fullDir)) return [];
            const results = [];
            for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
                const rel = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    results.push(...collectFiles(rel, extFilter));
                } else if (!extFilter || extFilter.some((ext) => entry.name.endsWith(ext))) {
                    results.push(rel);
                }
            }
            return results;
        };
        const staticSurfaces = [
            'AGENTS.md',
            'whatsapp_meta_funnel.md',
            'api/markdown.js',
            'api/chat.js',
            'api/notify.js',
            'api/_emailNurturing.js',
            'lib/whatsapp-ai.js',
            'lib/agent-consultor.js',
            'public/index.html',
            'public/precios.html',
            'public/quote-wizard.js',
            'public/subsidio-minvu-sitio-propio.html',
            'public/llms.txt',
            'public/llms-full.txt',
            'public/blog/index.html',
            'public/blog/posts.json',
            'public/sitemap.xml',
            'content/evergreen-topics.json',
            ...collectFiles('public/servicios', ['.html']),
            ...collectFiles('public/.well-known', ['.json', '.md', 'oauth-authorization-server']),
            ...collectFiles('public/blog/posts', ['.html']),
            ...collectFiles('content/drafts', ['.md'])
        ];
        for (const relPath of staticSurfaces) {
            const content = fs.readFileSync(path.join(baseDir, relPath), 'utf8');
            expect(content, `${relPath} no debe mencionar Metalcom/Metalcon/Cintac`).not.toMatch(FORBIDDEN_TRADEMARK_RE);
        }
    });

});

const { test, expect } = require('@playwright/test');

test.describe('Spec 001 - Quote Engine Core Unit Tests', () => {
    test('api/quote.js se puede requerir sin errores de sintaxis y exporta calculateQuote', async () => {
        const quoteModule = require('../api/quote');
        expect(quoteModule).toBeDefined();
        expect(typeof quoteModule.calculateQuote).toBe('function');
    });

    test('Casas Nuevas 1 Piso: Matriz base oficial (19 UF Acero Galvanizado, 21 UF SIP, 25 UF Albañilería) + Factor Idea (+8%)', async () => {
        const { calculateQuote } = require('../api/quote');

        // Acero Galvanizado: 19 UF/m² * 100 m² * 1.08 (Idea: Diseño + Cálculo + DOM) = 2052 UF
        const aceroQuote = calculateQuote({
            tipo: 'Casa Nueva',
            sistema: 'AceroGalvanizado',
            area: 100,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'Idea'
        });
        expect(aceroQuote.baseUFm2).toBe(19);
        expect(aceroQuote.factorPermisos).toBe(1.08);
        expect(aceroQuote.totalEstimado).toBeCloseTo(2052, 2);
        expect(aceroQuote.minUF).toBe('1.970'); // Math.round(2052 * 0.96) = 1970
        expect(aceroQuote.maxUF).toBe('2.155'); // Math.round(2052 * 1.05) = 2155

        // Alias legacy silencioso "Metalcon" sigue normalizando a tarifa 19 UF/m²
        const legacyAliasQuote = calculateQuote({ tipo: 'Casa Nueva', sistema: 'Metalcon', area: 100, pisos: 1, comuna: 'Santiago', permisos: 'Idea' });
        expect(legacyAliasQuote.baseUFm2).toBe(19);
        expect(legacyAliasQuote.totalEstimado).toBeCloseTo(2052, 2);

        // SIP: 21 UF/m² * 100 m² * 1.08 = 2268 UF
        const sipQuote = calculateQuote({
            tipo: 'Casa Nueva',
            sistema: 'SIP',
            area: 100,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'Idea'
        });
        expect(sipQuote.baseUFm2).toBe(21);
        expect(sipQuote.totalEstimado).toBeCloseTo(2268, 2);

        // Albañilería: 25 UF/m² * 100 m² * 1.08 = 2700 UF
        const albanileriaQuote = calculateQuote({
            tipo: 'Casa Nueva',
            sistema: 'Albañilería',
            area: 100,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'Idea'
        });
        expect(albanileriaQuote.baseUFm2).toBe(25);
        expect(albanileriaQuote.totalEstimado).toBeCloseTo(2700, 2);
    });

    test('Segundos Pisos y Ampliaciones: Matriz base (22 UF Acero Galvanizado, 24 UF SIP, 27 UF Albañilería) + Factor Idea (+8%)', async () => {
        const { calculateQuote } = require('../api/quote');

        const amplQuote = calculateQuote({
            tipo: 'Segundo Piso',
            sistema: 'AceroGalvanizado',
            area: 50,
            pisos: 2,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'Idea'
        });
        expect(amplQuote.baseUFm2).toBe(22);
        expect(amplQuote.factorPermisos).toBe(1.08);
        expect(amplQuote.totalEstimado).toBeCloseTo(1188, 2); // 1100 * 1.08 = 1188
    });

    test('Quinchos de Alto Estándar: Matriz base (12 UF Acero Galvanizado, 15 UF Albañilería)', async () => {
        const { calculateQuote } = require('../api/quote');

        const quinchoQuote = calculateQuote({
            tipo: 'Quincho',
            sistema: 'AceroGalvanizado',
            area: 30,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'Idea'
        });
        expect(quinchoQuote.baseUFm2).toBe(12);
        // Área < 40 m² tiene factor escala +8%: 12 * 1.08 * 30 = 388.8
        expect(quinchoQuote.multiplicador).toBe(1.08);
        expect(quinchoQuote.totalEstimado).toBeCloseTo(388.8, 1);
    });

    test('Remodelación de Baño Pequeño (4 m²): Aplica piso base técnico (60-70 UF)', async () => {
        const { calculateQuote } = require('../api/quote');

        const banoQuote = calculateQuote({
            tipo: 'Remodelacion',
            sistema: 'AceroGalvanizado',
            area: 4,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'Idea'
        });

        // En lugar de 4 * 11 UF = 44 UF, aplica baseRecinto = 60 UF
        expect(banoQuote.totalEstimado).toBe(60);
        expect(banoQuote.minUF).toBe('58'); // 60 * 0.96 = 57.6 -> 58
        expect(banoQuote.maxUF).toBe('63'); // 60 * 1.05 = 63
    });

    test('Factores de Descuento por Permiso DOM y Recargo Premium', async () => {
        const { calculateQuote } = require('../api/quote');

        // Permiso DOM aprobado aplica factor 0.94 (~6% descuento técnico)
        const domQuote = calculateQuote({
            tipo: 'Casa Nueva',
            sistema: 'AceroGalvanizado',
            area: 100,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Santiago',
            permisos: 'PermisoAprobado'
        });
        expect(domQuote.factorPermisos).toBe(0.94);
        expect(domQuote.totalEstimado).toBe(1900 * 0.94);

        // Terminaciones Premium aplica +10% (y permisos Idea +8% en Casa Nueva)
        const premiumQuote = calculateQuote({
            tipo: 'Casa Nueva',
            sistema: 'AceroGalvanizado',
            area: 100,
            pisos: 1,
            terminaciones: 'Premium',
            comuna: 'Santiago',
            permisos: 'Idea'
        });
        expect(premiumQuote.multiplicador).toBe(1.10);
        expect(premiumQuote.factorPermisos).toBe(1.08);
        expect(premiumQuote.totalEstimado).toBeCloseTo(1900 * 1.10 * 1.08, 2);
    });

    test('Spec 029.2: Calibración Sector Oriente (1.22) y Gestión Arquitectura/DOM (1.08) en Casa Nueva 100 m² Las Condes (~2.400 a 2.630 UF)', async () => {
        const { calculateQuote, getFactorComuna, getPermisosData } = require('../api/quote');

        // 1. Validar factor 1.22 en las 5 comunas del Sector Oriente (incluyendo variaciones de mayúsculas/tildes)
        for (const comuna of ['Las Condes', 'VITACURA', 'Lo Barnechea', 'La Reina', 'Providencia', 'las condes']) {
            expect(getFactorComuna(comuna)).toBe(1.22);
        }
        // Resto de comunas con Anillos Territoriales RM (Spec 029.3)
        expect(getFactorComuna('Santiago Centro')).toBe(1.00);
        expect(getFactorComuna('Ñuñoa')).toBe(1.00);
        expect(getFactorComuna('Colina (Chicureo)')).toBe(1.18);
        expect(getFactorComuna('Pirque')).toBe(1.02);

        // 2. Validar factorPermisos para 'Idea' según tipología
        expect(getPermisosData('Idea', 'Casa Nueva').factor).toBe(1.08);
        expect(getPermisosData('Idea', 'Ampliacion').factor).toBe(1.08);
        expect(getPermisosData('Idea', 'Quincho').factor).toBe(1.00);
        expect(getPermisosData('Idea', 'Remodelacion').factor).toBe(1.00);

        // 3. Caso objetivo: Casa Nueva 100 m² en Las Condes (Acero Galvanizado, Estándar, Idea)
        // Subtotal = 19 * 100 * 1.22 * 1.08 = 2503.44 UF -> Rango: 2.403 a 2.629 UF + IVA
        const lasCondesQuote = calculateQuote({
            tipo: 'Casa Nueva',
            sistema: 'AceroGalvanizado',
            area: 100,
            pisos: 1,
            terminaciones: 'Estandar',
            comuna: 'Las Condes',
            permisos: 'Idea'
        });

        expect(lasCondesQuote.factorComuna).toBe(1.22);
        expect(lasCondesQuote.factorPermisos).toBe(1.08);
        expect(lasCondesQuote.totalEstimado).toBeCloseTo(2503.44, 2);
        expect(lasCondesQuote.minUF_raw).toBeGreaterThanOrEqual(2400);
        expect(lasCondesQuote.minUF_raw).toBeLessThanOrEqual(2410);
        expect(lasCondesQuote.maxUF_raw).toBeGreaterThanOrEqual(2620);
        expect(lasCondesQuote.maxUF_raw).toBeLessThanOrEqual(2635);
        expect(lasCondesQuote.minUF).toBe('2.403');
        expect(lasCondesQuote.maxUF).toBe('2.629');
    });

    test('T029.3: Spec 029.3 - Calibración de 5 Anillos Logísticos y Mercado RM (1.22, 1.18, 1.08, 1.02, 1.00)', async () => {
        const { calculateQuote, getFactorComuna } = require('../api/quote');

        const ringExpectations = [
            {
                factor: 1.22,
                comunas: ['Las Condes', 'VITACURA', 'Lo Barnechea', 'La Reina', 'Providencia', 'Tier1']
            },
            {
                factor: 1.18,
                comunas: ['Colina', 'Colina (Chicureo)', 'Chicureo', 'Piedra Roja', 'Chamisero']
            },
            {
                factor: 1.08,
                comunas: [
                    'Buin', 'Paine', 'Calera de Tango', 'Talagante', 'Peñaflor', 'Penaflor',
                    'Isla de Maipo', 'El Monte', 'Padre Hurtado', 'Melipilla',
                    'Curacaví', 'Curacavi', 'Lampa', 'Lampa (Batuco)', 'Tiltil'
                ]
            },
            {
                factor: 1.02,
                comunas: ['Pirque', 'pirque']
            },
            {
                factor: 1.00,
                comunas: ['Puente Alto', 'La Florida', 'Santiago Centro', 'Ñuñoa', 'Maipú', '', null, undefined]
            }
        ];

        for (const { factor, comunas } of ringExpectations) {
            for (const comuna of comunas) {
                const actual = getFactorComuna(comuna);
                expect(actual, `Factor incorrecto para comuna "${comuna}"`).toBe(factor);
                expect(actual).not.toBe(0.98);
            }
        }

        // Cálculo integral Casa Nueva 100 m², Acero Galvanizado (19 UF/m²), Estándar, Idea (+8%) por cada anillo
        const quoteCases = [
            { comuna: 'Las Condes', expectedFactor: 1.22, total: 2503.44, minUF: '2.403', maxUF: '2.629' },
            { comuna: 'Colina (Chicureo)', expectedFactor: 1.18, total: 2421.36, minUF: '2.325', maxUF: '2.542' },
            { comuna: 'Buin', expectedFactor: 1.08, total: 2216.16, minUF: '2.128', maxUF: '2.327' },
            { comuna: 'Talagante', expectedFactor: 1.08, total: 2216.16, minUF: '2.128', maxUF: '2.327' },
            { comuna: 'Pirque', expectedFactor: 1.02, total: 2093.04, minUF: '2.009', maxUF: '2.198' },
            { comuna: 'Puente Alto', expectedFactor: 1.00, total: 2052.00, minUF: '1.970', maxUF: '2.155' },
            { comuna: 'La Florida', expectedFactor: 1.00, total: 2052.00, minUF: '1.970', maxUF: '2.155' }
        ];

        for (const tc of quoteCases) {
            const q = calculateQuote({
                tipo: 'Casa Nueva',
                sistema: 'AceroGalvanizado',
                area: 100,
                pisos: 1,
                terminaciones: 'Estandar',
                comuna: tc.comuna,
                permisos: 'Idea'
            });

            expect(q.baseUFm2).toBe(19);
            expect(q.factorPermisos).toBe(1.08);
            expect(q.factorComuna).toBe(tc.expectedFactor);
            expect(q.totalEstimado).toBeCloseTo(tc.total, 2);
            expect(q.minUF).toBe(tc.minUF);
            expect(q.maxUF).toBe(tc.maxUF);
        }
    });

    test('Casa Nueva Habitable (-4 UF/m² en Acero Galvanizado y SIP) y Nivel Básico Llave en Mano', async () => {
        const { calculateQuote, validarTerminacionesPorCategoriaYSistema } = require('../api/quote');

        const hab1Acero = calculateQuote({ tipo: 'Casa Nueva', sistema: 'AceroGalvanizado', area: 70, pisos: 1, terminaciones: 'Habitable', comuna: 'Puente Alto', permisos: 'PermisoAprobado' });
        expect(hab1Acero.baseUFm2).toBe(15);
        expect(hab1Acero.isCasaHabitable).toBe(true);
        expect(hab1Acero.notasAlcance.length).toBe(2);

        const hab1Sip = calculateQuote({ tipo: 'Casa Nueva', sistema: 'SIP', area: 70, pisos: 1, terminaciones: 'Habitable', comuna: 'Puente Alto', permisos: 'PermisoAprobado' });
        expect(hab1Sip.baseUFm2).toBe(17);
        expect(hab1Sip.isCasaHabitable).toBe(true);

        const hab2Acero = calculateQuote({ tipo: 'Casa Nueva', sistema: 'AceroGalvanizado', area: 100, pisos: 2, terminaciones: 'Habitable', comuna: 'Puente Alto', permisos: 'Idea' });
        expect(hab2Acero.baseUFm2).toBe(18);
        const hab2Sip = calculateQuote({ tipo: 'Casa Nueva', sistema: 'SIP', area: 100, pisos: 2, terminaciones: 'Habitable', comuna: 'Puente Alto', permisos: 'Idea' });
        expect(hab2Sip.baseUFm2).toBe(20);

        const basico = calculateQuote({ tipo: 'Casa Nueva', sistema: 'AceroGalvanizado', area: 70, pisos: 1, terminaciones: 'Basico', comuna: 'Puente Alto', permisos: 'Idea' });
        expect(basico.baseUFm2).toBe(19);
        expect(basico.isCasaHabitable).toBe(false);
        expect(basico.notasAlcance[0]).toMatch(/pintura blanca/i);
        expect(basico.notasAlcance[0]).toMatch(/habitación principal y el comedor\/sala/i);

        expect(validarTerminacionesPorCategoriaYSistema('Casa Nueva', 'Albanileria', 'Habitable').valida).toBe(false);
        expect(validarTerminacionesPorCategoriaYSistema('Ampliacion', 'AceroGalvanizado', 'Habitable').valida).toBe(false);
        expect(validarTerminacionesPorCategoriaYSistema('Casa Nueva', 'SIP', 'Habitable').valida).toBe(true);
    });

    test('Persistencia Fail-Safe: Resiliencia de persistLeadToGoogleSheets ante URL no configurada o error', async () => {
        const { persistLeadToGoogleSheets } = require('../api/quote');
        const dummyLead = {
            nombre: 'Test Lead Resiliencia',
            email: 'test@resiliencia.com',
            telefono: '+56912345678',
            tipo: 'Casa Nueva',
            sistema: 'AceroGalvanizado',
            areaNum: 100,
            pisosNum: 1,
            terminaciones: 'Estandar',
            comunaHuman: 'Las Condes, RM',
            permisos: 'Idea',
            minUF: '1.824',
            maxUF: '1.995',
            totalEstimado: 1900
        };

        // Caso A: Sin variable de entorno configurada
        const originalEnv = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
        delete process.env.GOOGLE_SHEETS_WEBHOOK_URL;

        const resWithoutEnv = await persistLeadToGoogleSheets(dummyLead);
        expect(resWithoutEnv.success).toBe(false);
        expect(resWithoutEnv.reason).toBe('URL_NOT_CONFIGURED');

        // Caso B: URL inalcanzable (simulando timeout / error de red sin botar el proceso)
        process.env.GOOGLE_SHEETS_WEBHOOK_URL = 'http://127.0.0.1:59999/unreachable-sheets-webhook';
        const resUnreachable = await persistLeadToGoogleSheets(dummyLead);
        expect(resUnreachable.success).toBe(false);
        expect(resUnreachable.reason).toBeDefined();

        // Restaurar variable original si existía
        if (originalEnv) {
            process.env.GOOGLE_SHEETS_WEBHOOK_URL = originalEnv;
        } else {
            delete process.env.GOOGLE_SHEETS_WEBHOOK_URL;
        }
    });
});


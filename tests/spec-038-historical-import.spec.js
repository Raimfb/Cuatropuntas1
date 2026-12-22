const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXAMPLE_FILE = path.join(ROOT, 'scripts', 'historical-leads.example.json');
const SCRATCH_DIR = path.join(ROOT, 'scratch');

const importer = require('../scripts/import-historical-leads');
const { PROFILES, consolidateAndClassifyLeads, renderNurturingEmail } = require('../api/_emailNurturing');
const leadsState = require('../lib/leads-state');

function createMockUpstashExecutor(initialEntries = {}) {
    const store = new Map(Object.entries(initialEntries));
    const commands = [];

    const executor = async (args) => {
        commands.push(args);
        const cmd = String(args[0] || '').toUpperCase();
        if (cmd === 'PING') {
            return 'PONG';
        }
        if (cmd === 'SCAN') {
            const matchPattern = args[3] || '*';
            const prefix = matchPattern.endsWith('*') ? matchPattern.slice(0, -1) : matchPattern;
            const keys = [...store.keys()].filter(k => k.startsWith(prefix));
            return ['0', keys];
        }
        if (cmd === 'MGET') {
            return args.slice(1).map(k => (store.has(k) ? store.get(k) : null));
        }
        if (cmd === 'SET') {
            const key = args[1];
            const val = args[2];
            store.set(key, val);
            return 'OK';
        }
        if (cmd === 'DEL') {
            let deleted = 0;
            for (const k of args.slice(1)) {
                if (store.delete(k)) deleted += 1;
            }
            return deleted;
        }
        throw new Error(`Comando mock no soportado: ${cmd}`);
    };

    return { store, commands, executor };
}

test.describe('Spec 038 Historical Leads CLI Importer', () => {
    let origKvUrl;
    let origKvToken;
    let origUpUrl;
    let origUpToken;
    let origFetch;

    test.beforeEach(() => {
        origKvUrl = process.env.KV_REST_API_URL;
        origKvToken = process.env.KV_REST_API_TOKEN;
        origUpUrl = process.env.UPSTASH_REDIS_REST_URL;
        origUpToken = process.env.UPSTASH_REDIS_REST_TOKEN;
        origFetch = global.fetch;

        delete process.env.KV_REST_API_URL;
        delete process.env.KV_REST_API_TOKEN;
        delete process.env.UPSTASH_REDIS_REST_URL;
        delete process.env.UPSTASH_REDIS_REST_TOKEN;
        leadsState.resetStateStore();
    });

    test.afterEach(() => {
        const restore = (k, v) => {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        };
        restore('KV_REST_API_URL', origKvUrl);
        restore('KV_REST_API_TOKEN', origKvToken);
        restore('UPSTASH_REDIS_REST_URL', origUpUrl);
        restore('UPSTASH_REDIS_REST_TOKEN', origUpToken);
        global.fetch = origFetch;
    });

    test('T038H.1: .gitignore, CLI flags estrictos, UTF-8 BOM y validaciones chilenas', () => {
        const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
        expect(gitignore).toContain('scripts/historical-leads*.json');
        expect(gitignore).toContain('!scripts/historical-leads.example.json');

        // Default dry-run y precedencia de --dry-run sobre --execute
        expect(importer.parseCliArgs([])).toMatchObject({ dryRun: true, execute: false });
        expect(importer.parseCliArgs(['--execute'])).toMatchObject({ dryRun: false, execute: true });
        expect(importer.parseCliArgs(['--execute', '--dry-run'])).toMatchObject({ dryRun: true, execute: false });

        expect(() => importer.parseCliArgs(['--exceute'])).toThrow(/desconocido/i);
        expect(() => importer.parseCliArgs(['--file'])).toThrow(/ruta válida/i);
        expect(() => importer.parseCliArgs(['--file', '--execute'])).toThrow(/ruta válida/i);

        // Parseo UF seguro (sin corrupción x1000 en comas US/CSV y mínimo realista >= 15 UF)
        expect(importer.parseUfValue(2380)).toBe(2380);
        expect(importer.parseUfValue('2.380')).toBe(2380);
        expect(importer.parseUfValue('2,380')).toBe(2380);
        expect(importer.parseUfValue('2.380,50')).toBe(2381);
        expect(importer.parseUfValue('UF 1.480')).toBe(1480);

        // Permisos no debe mapear negaciones a Planos/PermisoAprobado
        expect(importer.canonicalizePermisosKey('Idea')).toBe('Idea');
        expect(importer.canonicalizePermisosKey('Permiso DOM aprobado')).toBe('PermisoAprobado');
        expect(importer.canonicalizePermisosKey('Sin planos')).toBeNull();
        expect(importer.canonicalizePermisosKey('No tengo arquitecto')).toBeNull();

        // Teléfono chileno móvil -> +569... y digits 569...
        expect(importer.normalizeChileanMobile('+56 9 8765 4321')).toEqual({
            empty: false,
            digits: '56987654321',
            e164: '+56987654321'
        });
        expect(importer.normalizeChileanMobile('9 8765 4321').e164).toBe('+56987654321');
        expect(importer.normalizeChileanMobile('12345').error).toBeTruthy();

        // Rechazo de UF < 15 y nombre con saltos de línea sanitizados
        const badUf = importer.normalizeAndBuildLead({
            email: 'bad@ejemplo.cl',
            origen: 'COTIZADO',
            comuna: 'Ñuñoa',
            tipo: 'Casa Nueva',
            areaNum: 100,
            minUF: 2,
            maxUF: 5,
            permisosKey: 'Idea',
            modoInicio: 'hoy'
        }, 0);
        expect(badUf.error).toMatch(/minUF\/maxUF/i);

        const cleanNameRes = importer.normalizeAndBuildLead({
            email: 'USER@EJEMPLO.CL',
            nombre: "Ana\r\nBcc: evil@attacker.com",
            origen: 'LEAD_GUIA_DOM',
            guia: 'permiso-edificacion',
            modoInicio: 'hoy'
        }, 1);
        expect(cleanNameRes.error).toBeUndefined();
        expect(cleanNameRes.email).toBe('user@ejemplo.cl');
        expect(cleanNameRes.payload.name).not.toMatch(/[\r\n]/);
    });

    test('T038H.2: Archivo ejemplo clasifica en los 4 perfiles Spec 038 y respeta modoInicio (hoy vs dia3_manana)', async () => {
        const now = Date.now();
        const res = await importer.runImportPipeline({
            filePath: EXAMPLE_FILE,
            dryRun: true,
            nowTs: now
        });

        expect(res.dryRun).toBe(true);
        expect(res.validationErrors).toEqual([]);
        expect(res.written).toBe(0);
        expect(res.planRows.length).toBe(5);

        const byEmail = new Map(res.planRows.map(r => [r.email, r]));
        expect(byEmail.get('camila.ejemplo1@ejemplo.cl')).toMatchObject({
            profile: PROFILES.OBRA_MAYOR_INTEGRAL,
            redisKey: 'lead:56900000001'
        });
        expect(byEmail.get('matias.ejemplo2@ejemplo.cl')).toMatchObject({
            profile: PROFILES.OBRA_MAYOR_EJECUCION,
            nombre: 'Estimado(a)',
            redisKey: 'lead:56900000002'
        });
        expect(byEmail.get('felipe.ejemplo3@ejemplo.cl')).toMatchObject({
            profile: PROFILES.QUINCHO_REMODELACION,
            variant: 'quincho',
            redisKey: 'lead:email:felipe.ejemplo3@ejemplo.cl' // Sin teléfono
        });
        expect(byEmail.get('paula.ejemplo4@ejemplo.cl')).toMatchObject({
            profile: PROFILES.GUIA_DOM,
            variant: 'permiso-edificacion',
            redisKey: 'lead:email:paula.ejemplo4@ejemplo.cl'
        });
        expect(byEmail.get('diego.ejemplo5@ejemplo.cl')).toMatchObject({
            profile: PROFILES.GUIA_DOM,
            variant: 'recepcion-final',
            redisKey: 'lead:email:diego.ejemplo5@ejemplo.cl'
        });

        // Verificar compatibilidad real con consolidateAndClassifyLeads de api/_emailNurturing.js
        // Simular que el cron corre al día siguiente (+24h desde importación -> dia3_manana lleva 97h, hoy lleva 24h)
        const nextCronTs = now + (24 * 3600 * 1000);
        const recordsForCron = res.planRows.map(r => ({ key: r.redisKey, data: r.payload }));
        const { candidates, skipped } = consolidateAndClassifyLeads(recordsForCron, new Map(), new Map(), nextCronTs);

        const eligibleEmails = new Set(candidates.map(c => c.email));
        expect(eligibleEmails.has('camila.ejemplo1@ejemplo.cl')).toBe(true);
        expect(eligibleEmails.has('felipe.ejemplo3@ejemplo.cl')).toBe(true);
        expect(eligibleEmails.has('paula.ejemplo4@ejemplo.cl')).toBe(true);
        expect(eligibleEmails.has('matias.ejemplo2@ejemplo.cl')).toBe(false);
        expect(eligibleEmails.has('diego.ejemplo5@ejemplo.cl')).toBe(false);
        expect(skipped.filter(s => s.reason === 'TOO_EARLY').length).toBe(2);

        // Verificar renderizado HTML/texto del lead sin teléfono y sin nombre fallback
        const matias = byEmail.get('matias.ejemplo2@ejemplo.cl').payload;
        const rendered = renderNurturingEmail({
            profile: PROFILES.OBRA_MAYOR_EJECUCION,
            variant: 'ejecucion',
            day: 3,
            lead: matias
        });
        expect(rendered.subject).toContain('Estimado(a)');
        expect(rendered.html).toContain('1.350 a 1.480');
    });

    test('T038H.3: Seguridad y deduplicación (unsub, VISITA_AGENDADA, hasQuoted reciente, quarantine, colisión teléfono y merges)', async () => {
        const now = Date.now();
        const freshTs = now - (2 * 24 * 3600 * 1000);
        const oldQuotedRecentUpdatedTs = now - (2 * 24 * 3600 * 1000);
        const veryOldTs = now - (20 * 24 * 3600 * 1000);

        fs.mkdirSync(SCRATCH_DIR, { recursive: true });
        const tempFile = path.join(SCRATCH_DIR, 'temp-import-test-038.json');

        try {
            // Archivo con UTF-8 BOM
            const inputLeads = [
                { email: 'baja@ejemplo.cl', origen: 'LEAD_GUIA_DOM', guia: 'permiso-edificacion', modoInicio: 'dia3_manana' },
                { email: 'agendado@ejemplo.cl', telefono: '+56 9 1111 1111', origen: 'COTIZADO', comuna: 'La Florida', tipo: 'Casa Nueva', areaNum: 90, minUF: 1800, maxUF: 2000, permisosKey: 'Idea', modoInicio: 'hoy' },
                { email: 'confirmado@ejemplo.cl', telefono: '+56 9 4444 4444', origen: 'COTIZADO', comuna: 'Las Condes', tipo: 'Casa Nueva', areaNum: 110, minUF: 2300, maxUF: 2550, permisosKey: 'Idea', modoInicio: 'hoy' },
                { email: 'reciente@ejemplo.cl', origen: 'COTIZADO', comuna: 'Puente Alto', tipo: 'Quincho', areaNum: 30, minUF: 400, maxUF: 450, permisosKey: 'Idea', modoInicio: 'dia3_manana' },
                { email: 'rebote1@ejemplo.cl', origen: 'COTIZADO', comuna: 'Maipú', tipo: 'Remodelación', areaNum: 45, minUF: 550, maxUF: 620, permisosKey: 'Idea', modoInicio: 'dia3_manana' },
                { email: 'colision@ejemplo.cl', telefono: '+56 9 2222 2222', origen: 'COTIZADO', comuna: 'Providencia', tipo: 'Casa Nueva', areaNum: 120, minUF: 2600, maxUF: 2900, permisosKey: 'Planos', modoInicio: 'hoy' },
                { email: 'upgrade@ejemplo.cl', origen: 'COTIZADO', comuna: 'Ñuñoa', tipo: 'Segundo Piso / Ampliación', sistema: 'Metalcom', areaNum: 55, minUF: 1150, maxUF: 1280, permisosKey: 'ArquitectoPropio', modoInicio: 'dia3_manana' }
            ];
            fs.writeFileSync(tempFile, '\uFEFF' + JSON.stringify(inputLeads), 'utf8');

            const mockKv = createMockUpstashExecutor({
                'unsub:baja@ejemplo.cl': JSON.stringify({ unsubscribed: true, email: 'baja@ejemplo.cl', timestamp: freshTs }),
                // Teléfono en Redis con VISITA_AGENDADA aunque email sea distinto
                'lead:56911111111': JSON.stringify({ phone: '56911111111', email: 'otro@ejemplo.cl', estado: 'VISITA_AGENDADA', updatedAt: freshTs }),
                // Teléfono en Redis con VISITA_CONFIRMADA
                'lead:56944444444': JSON.stringify({ phone: '56944444444', email: 'confirmado@ejemplo.cl', estado: 'VISITA_CONFIRMADA', visitConfirmedAt: freshTs, updatedAt: freshTs }),
                // Cotización antigua en quotedAt pero actualizada recientemente (updatedAt hace 2 días)
                'lead:56933333333': JSON.stringify({ phone: '56933333333', email: 'reciente@ejemplo.cl', estado: 'EN_CONVERSACION', hasQuoted: true, quotedAt: veryOldTs, updatedAt: oldQuotedRecentUpdatedTs }),
                // Lead con bounce previo (failures: 1) -> no resetear cuarentena
                'nurturing:rebote1@ejemplo.cl': JSON.stringify({ profile: PROFILES.QUINCHO_REMODELACION, failures: 1, lastSentDay: 0 }),
                // Colisión cross-email en EN_CONVERSACION (pertenece a personaA)
                'lead:56922222222': JSON.stringify({
                    phone: '56922222222',
                    email: 'personaA@ejemplo.cl',
                    name: 'Persona A',
                    estado: 'EN_CONVERSACION',
                    hasQuoted: false,
                    conversationHistory: [{ role: 'user', text: 'Hola persona A' }],
                    updatedAt: freshTs
                }),
                // Upgrade de LEAD_GUIA_DOM (con nombre real y guía previa) -> COTIZADO sin teléfono
                'lead:email:upgrade@ejemplo.cl': JSON.stringify({
                    email: 'upgrade@ejemplo.cl',
                    name: 'Carlos Mendoza',
                    estado: 'LEAD_GUIA_DOM',
                    guia: 'permiso-edificacion',
                    guiasDescargadas: ['permiso-edificacion'],
                    hasQuoted: false,
                    sourcePage: '/blog',
                    createdAt: freshTs,
                    updatedAt: freshTs
                }),
                // Lead expirado en Redis (>14 días) para probar que --dry-run NO dispara DEL
                'lead:56999999999': JSON.stringify({ phone: '56999999999', email: 'expirado@ejemplo.cl', estado: 'COTIZADO', updatedAt: veryOldTs })
            });

            // 1. Verificar --dry-run (cero DEL y cero SET!)
            const dryRes = await importer.runImportPipeline({
                filePath: tempFile,
                dryRun: true,
                nowTs: now,
                kvExecutor: mockKv.executor
            });

            expect(mockKv.commands.some(c => c[0] === 'DEL' || c[0] === 'SET')).toBe(false);
            const dryByEmail = new Map(dryRes.planRows.map(r => [r.email, r]));

            expect(dryByEmail.get('baja@ejemplo.cl').action).toBe('SALTAR');
            expect(dryByEmail.get('agendado@ejemplo.cl').action).toBe('SALTAR');
            expect(dryByEmail.get('confirmado@ejemplo.cl').action).toBe('SALTAR');
            expect(dryByEmail.get('confirmado@ejemplo.cl').skipReason).toBe('VISITA_CONFIRMADA en Redis');
            expect(dryByEmail.get('reciente@ejemplo.cl').action).toBe('SALTAR');
            expect(dryByEmail.get('rebote1@ejemplo.cl').action).toBe('SALTAR');

            // Colisión cross-email debe aislarse en lead:email:... sin copiar historial de personaA
            expect(dryByEmail.get('colision@ejemplo.cl')).toMatchObject({
                action: 'IMPORTAR',
                redisKey: 'lead:email:colision@ejemplo.cl'
            });
            expect(dryByEmail.get('colision@ejemplo.cl').payload.conversationHistory).toEqual([]);

            // Upgrade preserva nombre real, guías previas y corrige pisos=2 para Segundo Piso
            expect(dryByEmail.get('upgrade@ejemplo.cl')).toMatchObject({
                action: 'IMPORTAR',
                redisKey: 'lead:email:upgrade@ejemplo.cl'
            });
            expect(dryByEmail.get('upgrade@ejemplo.cl').payload).toMatchObject({
                name: 'Carlos Mendoza',
                guiasDescargadas: ['permiso-edificacion'],
                sourcePage: '/blog',
                hasQuoted: true,
                sistema: 'AceroGalvanizado',
                sistemaComercial: 'Acero Galvanizado Estructural'
            });
            expect(dryByEmail.get('upgrade@ejemplo.cl').payload.proyectoResumen).toContain('2º Piso');

            // 2. Verificar --execute programático sin `dryRun: false` explícito
            const execRes = await importer.runImportPipeline({
                filePath: tempFile,
                execute: true,
                nowTs: now,
                kvExecutor: mockKv.executor
            });
            expect(execRes.dryRun).toBe(false);
            expect(execRes.written).toBe(2);
            expect(mockKv.commands.filter(c => c[0] === 'SET').length).toBe(2);
            expect(mockKv.store.has('lead:email:colision@ejemplo.cl')).toBe(true);
            expect(mockKv.store.has('lead:email:upgrade@ejemplo.cl')).toBe(true);
            // Persona A quedó intacta en su clave original
            expect(JSON.parse(mockKv.store.get('lead:56922222222')).email).toBe('personaA@ejemplo.cl');
        } finally {
            if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        }
    });

    test('T038H.4: Fail-closed ante caída Upstash (401/500) en --execute y CLI real --dry-run', async () => {
        // Simular fallo HTTP 401 de Upstash en fetch real
        process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.upstash.io';
        process.env.UPSTASH_REDIS_REST_TOKEN = 'bad_token';

        global.fetch = async () => ({
            ok: false,
            status: 401,
            text: async () => 'Unauthorized'
        });

        await expect(
            importer.runImportPipeline({
                filePath: EXAMPLE_FILE,
                execute: true
            })
        ).rejects.toThrow(/Pre-chequeo obligatorio de Upstash|401/i);

        // Ejecución CLI real por subproceso con --file scripts/historical-leads.example.json
        const stdout = execFileSync(
            process.execPath,
            [path.join(ROOT, 'scripts', 'import-historical-leads.js'), '--file', EXAMPLE_FILE],
            { cwd: ROOT, encoding: 'utf8', env: { ...process.env, UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', KV_REST_API_URL: '', KV_REST_API_TOKEN: '' } }
        );
        expect(stdout).toContain('PERFIL_OBRA_MAYOR_INTEGRAL');
        expect(stdout).toContain('PERFIL_OBRA_MAYOR_EJECUCION');
        expect(stdout).toContain('PERFIL_QUINCHO_REMODELACION');
        expect(stdout).toContain('PERFIL_GUIA_DOM');
        expect(stdout).toContain('Escritos en Redis  : 0 (modo --dry-run activo)');
    });

    test('T038H.5: Soporte --limit <N> en olas semanales (aplica tras descontar saltos de Redis)', async () => {
        expect(importer.parseCliArgs(['--limit', '70'])).toMatchObject({ limit: 70, dryRun: true });
        expect(importer.parseCliArgs(['--execute', '--limit=60'])).toMatchObject({ limit: 60, execute: true, dryRun: false });
        expect(() => importer.parseCliArgs(['--limit', '0'])).toThrow(/entero positivo/i);
        expect(() => importer.parseCliArgs(['--limit', '--execute'])).toThrow(/entero positivo/i);

        const now = Date.now();
        const freshTs = now - (2 * 24 * 3600 * 1000);
        fs.mkdirSync(SCRATCH_DIR, { recursive: true });
        const waveFile = path.join(SCRATCH_DIR, 'temp-wave-limit-038.json');

        try {
            const waveInput = [
                { email: 'yaunsub@ejemplo.cl', origen: 'LEAD_GUIA_DOM', guia: 'permiso-edificacion', modoInicio: 'hoy' },
                { email: 'yaguia@ejemplo.cl', origen: 'LEAD_GUIA_DOM', guia: 'permiso-edificacion', modoInicio: 'hoy' },
                { email: 'nuevo1@ejemplo.cl', nombre: 'Uno', origen: 'COTIZADO', comuna: 'Puente Alto', tipo: 'Casa Nueva', areaNum: 90, minUF: 1800, maxUF: 1980, permisosKey: 'Idea', modoInicio: 'hoy' },
                { email: 'nuevo2@ejemplo.cl', nombre: 'Dos', origen: 'COTIZADO', comuna: 'La Florida', tipo: 'Quincho', areaNum: 28, minUF: 360, maxUF: 410, permisosKey: 'Idea', modoInicio: 'hoy' },
                { email: 'nuevo3@ejemplo.cl', nombre: 'Tres', origen: 'LEAD_GUIA_DOM', guia: 'recepcion-final', modoInicio: 'hoy' }
            ];
            fs.writeFileSync(waveFile, JSON.stringify(waveInput), 'utf8');

            const mockKv = createMockUpstashExecutor({
                'unsub:yaunsub@ejemplo.cl': JSON.stringify({ unsubscribed: true, email: 'yaunsub@ejemplo.cl', timestamp: freshTs }),
                'lead:email:yaguia@ejemplo.cl': JSON.stringify({
                    email: 'yaguia@ejemplo.cl',
                    estado: 'LEAD_GUIA_DOM',
                    guia: 'permiso-edificacion',
                    guiasDescargadas: ['permiso-edificacion'],
                    hasQuoted: false,
                    createdAt: freshTs,
                    updatedAt: freshTs
                })
            });

            const res = await importer.runImportPipeline({
                filePath: waveFile,
                execute: true,
                limit: 2,
                nowTs: now,
                kvExecutor: mockKv.executor
            });

            // 2 saltados por Redis (yaunsub + yaguia), luego toma 2 elegibles (nuevo1, nuevo2) y difiere nuevo3
            expect(res.toImportCount).toBe(2);
            expect(res.deferredCount).toBe(1);
            expect(res.skippedCount).toBe(3);
            expect(res.written).toBe(2);
            expect(mockKv.store.has('lead:email:nuevo1@ejemplo.cl')).toBe(true);
            expect(mockKv.store.has('lead:email:nuevo2@ejemplo.cl')).toBe(true);
            expect(mockKv.store.has('lead:email:nuevo3@ejemplo.cl')).toBe(false);

            const byEmail = new Map(res.planRows.map(r => [r.email, r]));
            expect(byEmail.get('yaguia@ejemplo.cl').skipReason).toMatch(/LEAD_GUIA_DOM ya activo/i);
            expect(byEmail.get('nuevo3@ejemplo.cl').skipReason).toMatch(/Diferido.*--limit 2/i);
        } finally {
            if (fs.existsSync(waveFile)) fs.unlinkSync(waveFile);
        }
    });

    test('T038H.6: parse-zoho-leads (--zip) extrae COTIZADO + LEAD_GUIA_DOM, excluye Cal.com, deduplica y ordena descendente', async () => {
        const AdmZip = require('adm-zip');
        const zohoParser = require('../scripts/parse-zoho-leads');

        expect(zohoParser.parseCliArgs(['--zip', 'export.zip'])).toMatchObject({ mode: 'zip', modoInicio: 'hoy' });
        expect(zohoParser.parseCliArgs(['--imap', '--modo-inicio', 'dia3_manana', '--folders', 'INBOX,Sent'])).toMatchObject({
            mode: 'imap',
            modoInicio: 'dia3_manana',
            folders: ['INBOX', 'Sent']
        });
        expect(() => zohoParser.parseCliArgs(['--zip', 'a.zip', '--imap'])).toThrow(/no ambos/i);
        expect(() => zohoParser.parseCliArgs([])).toThrow(/--zip.*--imap/i);

        // Validar filtros de carpetas y envelopes IMAP
        expect(zohoParser.isRelevantImapFolder({ path: 'INBOX', name: 'INBOX', flags: new Set() })).toBe(true);
        expect(zohoParser.isRelevantImapFolder({ path: 'Trash', name: 'Trash', specialUse: '\\Trash', flags: new Set() })).toBe(false);
        expect(zohoParser.isRelevantImapFolder({ path: 'Spam', name: 'Spam', specialUse: '\\Junk', flags: new Set() })).toBe(false);
        expect(zohoParser.isCandidateEnvelope({ subject: 'NUEVA COTIZACIÓN WEB: Camila (120 m²)', from: [] })).toBe(true);
        expect(zohoParser.isCandidateEnvelope({ subject: 'Confirmed: Visita Técnica', from: [{ address: 'notifications@cal.com' }] })).toBe(true);
        expect(zohoParser.isCandidateEnvelope({ subject: 'Factura luz mensual', from: [{ address: 'facturacion@enel.cl' }] })).toBe(false);

        fs.mkdirSync(SCRATCH_DIR, { recursive: true });
        const zipFile = path.join(SCRATCH_DIR, 'temp-zoho-export.zip');
        const outJson = path.join(SCRATCH_DIR, 'temp-parsed-historical.json');

        try {
            const zip = new AdmZip();

            // 1. Admin table moderno (más antiguo: 2026-10-05) - además tuvo descarga de guía previa (2026-10-01) -> COTIZADO prevalece
            zip.addFile('INBOX/msg1-guide.eml', Buffer.from([
                'From: "Alerta Lead Magnet DOM" <contacto@cuatropuntas.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: [Lead Email-Gate DOM] Laura Soto descargó guia-permiso-edificacion-rm.pdf',
                'Date: Thu, 01 Oct 2026 12:00:00 +0000',
                'Content-Type: text/plain; charset=utf-8',
                '',
                'Nuevo lead capturado por descarga de guía PDF:',
                'Nombre: Laura Soto',
                'Email: laura@ejemplo.cl',
                'Guía: Guía Práctica del Permiso de Edificación en la RM (permiso-edificacion)',
                'Página origen: /blog'
            ].join('\r\n')));

            zip.addFile('INBOX/msg2-quote-modern.eml', Buffer.from([
                'From: "Sitio Web Cuatropuntas" <contacto@cuatropuntas.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: =?UTF-8?Q?NUEVA_COTIZACI=C3=93N_WEB:_Laura_Soto_(Casa_Nueva_120_m2_-_2.450-2.680_UF)_[Con_Planos]_-_Puente_Alto?=',
                'Date: Mon, 05 Oct 2026 15:30:00 +0000',
                'Content-Type: text/html; charset=utf-8',
                '',
                '<div><table>',
                '<tr><td>Nombre:</td>\n<td>Laura Soto</td></tr>',
                '<tr><td>Email:</td><td><a href="mailto:LAURA@EJEMPLO.CL">LAURA@EJEMPLO.CL</a></td></tr>',
                '<tr><td>Tel&eacute;fono:</td><td><a href="tel:+56988887777">+56 9 8888 7777</a></td></tr>',
                '<tr><td>Proyecto:</td><td><strong>Casa Nueva (120 m&sup2;, 1 piso, Metalcom Estructural)</strong></td></tr>',
                '<tr><td>Ubicaci&oacute;n:</td><td>Puente Alto, RM</td></tr>',
                '<tr><td>Estado DOM / Planos:</td><td>PLANOS LISTOS (Falta c&aacute;lculo y tr&aacute;mite DOM)</td></tr>',
                '<tr><td>Rango UF:</td><td>2.450 a 2.680 UF (sin IVA)</td></tr>',
                '</table><a href="https://wa.me/56988887777?text=Hola">WhatsApp</a></div>'
            ].join('\r\n')));

            // 2. Ampliación 2º piso (2026-10-20) con [Arq. Propio] y Cal.com CONFIRMADO luego CANCELADO -> NO se excluye
            zip.addFile('INBOX/msg3-ampliacion.eml', Buffer.from([
                'From: "Sitio Web Cuatropuntas" <contacto@cuatropuntas.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: NUEVA COTIZACION WEB: Rodrigo Paz (Ampliacion 2do Piso 64 m2 - 1.320-1.450 UF) [Arq. Propio] - Nunoa',
                'Date: Tue, 20 Oct 2026 14:00:00 +0000',
                'Content-Type: text/html; charset=utf-8',
                '',
                '<table>',
                '<tr><td>Nombre:</td><td>Rodrigo Paz</td></tr>',
                '<tr><td>Email:</td><td>rodrigo@ejemplo.cl</td></tr>',
                '<tr><td>Proyecto:</td><td>Ampliación en 2º Piso / Sobreelevación (64 m² · Panel SIP Termoacústico)</td></tr>',
                '<tr><td>Ubicación:</td><td>Ñuñoa, RM</td></tr>',
                '<tr><td>Estado DOM / Planos:</td><td>ARQUITECTO PROPIO (Solo requiere Construcción)</td></tr>',
                '<tr><td>Rango UF:</td><td>1.320 a 1.450 UF (sin IVA)</td></tr>',
                '</table>'
            ].join('\r\n')));

            zip.addFile('INBOX/msg3b-cal-confirmed.eml', Buffer.from([
                'From: Cal.com <notifications@cal.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: Confirmed: Visita Tecnica with Rodrigo Paz',
                'Date: Wed, 21 Oct 2026 10:00:00 +0000',
                'Content-Type: text/plain; charset=utf-8',
                '',
                'Attendee: Rodrigo Paz <rodrigo@ejemplo.cl>',
                'Manage at https://cal.com/booking/123'
            ].join('\r\n')));

            zip.addFile('INBOX/msg3c-cal-cancelled.eml', Buffer.from([
                'From: Cal.com <notifications@cal.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: Cancelled: Visita Tecnica with Rodrigo Paz',
                'Date: Thu, 22 Oct 2026 11:00:00 +0000',
                'Content-Type: text/plain; charset=utf-8',
                '',
                'Attendee: Rodrigo Paz <rodrigo@ejemplo.cl>'
            ].join('\r\n')));

            // 3. Agendado en Cal.com vía .ics -> DEBE EXCLUIRSE completamente
            zip.addFile('INBOX/msg4-agendado-quote.eml', Buffer.from([
                'From: "Sitio Web Cuatropuntas" <contacto@cuatropuntas.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: NUEVO LEAD + ESTIMACION REFERENCIAL: Sofia Agendada (100 m2)',
                'Date: Fri, 23 Oct 2026 09:00:00 +0000',
                'Content-Type: text/html; charset=utf-8',
                '',
                '<div><p>El sistema automático acaba de enviarle una estimación referencial de <strong>2.000 a 2.200 UF</strong>:</p><ul>',
                '<li><strong>Nombre:</strong> Sofía Agendada</li>',
                '<li><strong>Email:</strong> agendada@ejemplo.cl</li>',
                '<li><strong>Teléfono:</strong> 955554444</li>',
                '<li><strong>Comuna:</strong> Las Condes</li>',
                '<li><strong>Proyecto:</strong> Casa Nueva de 100 m², 1 piso(s), calidad Estandar, material Metalcon.</li>',
                '</ul></div>'
            ].join('\r\n')));

            zip.addFile('INBOX/msg4b-cal-ics.eml', Buffer.from([
                'From: "Cal.com" <notifications@cal.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: Confirmed: Evaluacion Tecnica en Terreno',
                'Date: Sat, 24 Oct 2026 16:00:00 +0000',
                'MIME-Version: 1.0',
                'Content-Type: multipart/mixed; boundary="CALBOUND"',
                '',
                '--CALBOUND',
                'Content-Type: text/plain; charset=utf-8',
                '',
                'Nueva reunión agendada via cal.com',
                '--CALBOUND',
                'Content-Type: text/calendar; method=REQUEST',
                '',
                'BEGIN:VCALENDAR',
                'PRODID:-//Cal.com//Cal.com//EN',
                'BEGIN:VEVENT',
                'ORGANIZER;CN=Cuatropuntas:mailto:contacto@cuatropuntas.com',
                'ATTENDEE;CN=Sofia:mailto:agendada@ejemplo.cl',
                'END:VEVENT',
                'END:VCALENDAR',
                '--CALBOUND--'
            ].join('\r\n')));

            // 4. Solo Guía DOM recepción final (más reciente: 2026-11-01)
            zip.addFile('Archive/msg5-guia-only.eml', Buffer.from([
                'From: "Alerta Lead Magnet DOM" <contacto@cuatropuntas.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: [Lead Email-Gate DOM] Tomas Vera descargó checklist-recepcion-final-dom.pdf',
                'Date: Sun, 01 Nov 2026 18:00:00 +0000',
                'Content-Type: text/plain; charset=utf-8',
                '',
                'Nombre: Tomás Vera',
                'Email: tomas@ejemplo.cl',
                'Guía: Checklist Oficial de Recepción Final Municipal (DOM) (recepcion-final)'
            ].join('\r\n')));

            // 5. Correo irrelevante + contacto legacy sin UF (no debe romper el proceso)
            zip.addFile('INBOX/msg6-legacy-incomplete.eml', Buffer.from([
                'From: "Sitio Web Cuatropuntas" <contacto@cuatropuntas.com>',
                'To: contacto@cuatropuntas.com',
                'Subject: Nueva Cotización Web: Casa en Maipu',
                'Date: Sun, 02 Nov 2026 10:00:00 +0000',
                'Content-Type: text/plain; charset=utf-8',
                '',
                'Nombre: Sin Monto',
                'Comuna: Maipu',
                'Proyecto: Consulta sin UF'
            ].join('\r\n')));

            zip.writeZip(zipFile);

            const parsedRes = await zohoParser.runZohoParser({
                mode: 'zip',
                zipPath: zipFile,
                outPath: outJson,
                modoInicio: 'hoy'
            });

            expect(parsedRes.stats.calcomConfirmedEmails).toBe(1);
            expect(parsedRes.stats.excludedLeadHitsByCalcom).toBe(1);
            expect(parsedRes.stats.duplicatesMerged).toBe(1);
            expect(parsedRes.stats.totalExported).toBe(3);

            const savedLeads = JSON.parse(fs.readFileSync(outJson, 'utf8'));
            // Orden descendente (más reciente primero): tomas (Nov 1) -> rodrigo (Oct 20) -> laura (Oct 5)
            expect(savedLeads.map(l => l.email)).toEqual([
                'tomas@ejemplo.cl',
                'rodrigo@ejemplo.cl',
                'laura@ejemplo.cl'
            ]);

            expect(savedLeads[0]).toMatchObject({
                origen: 'LEAD_GUIA_DOM',
                guia: 'recepcion-final',
                modoInicio: 'hoy'
            });
            expect(savedLeads[1]).toMatchObject({
                origen: 'COTIZADO',
                permisosKey: 'ArquitectoPropio',
                minUF: 1320,
                maxUF: 1450,
                comuna: 'Ñuñoa'
            });
            expect(savedLeads[2]).toMatchObject({
                origen: 'COTIZADO',
                telefono: '+56988887777',
                permisosKey: 'Planos',
                minUF: 2450,
                maxUF: 2680,
                comuna: 'Puente Alto'
            });

            // 100% compatible con import-historical-leads.js
            const dryImport = await importer.runImportPipeline({
                filePath: outJson,
                dryRun: true
            });
            expect(dryImport.validationErrors).toEqual([]);
            expect(dryImport.toImportCount).toBe(3);
        } finally {
            if (fs.existsSync(zipFile)) fs.unlinkSync(zipFile);
            if (fs.existsSync(outJson)) fs.unlinkSync(outJson);
        }
    });
});

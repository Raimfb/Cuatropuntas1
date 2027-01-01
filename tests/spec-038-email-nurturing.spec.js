const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function createMockRes() {
    const res = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        send(payload) { this.body = payload; return this; },
        end() { return this; }
    };
    return res;
}

test.describe('Spec 038: Secuencia Automatizada de Nurturing por Email (4 Perfiles)', () => {

    let origCronSecret;
    let origUnsubSecret;
    let origNurturingEnabled;
    let origZohoPass;
    let origKvUrl;
    let origKvToken;
    let origCalcomApiKey;

    test.beforeEach(() => {
        origCronSecret = process.env.CRON_SECRET;
        origUnsubSecret = process.env.NURTURING_UNSUB_SECRET;
        origNurturingEnabled = process.env.NURTURING_ENABLED;
        origZohoPass = process.env.ZOHO_PASS;
        origKvUrl = process.env.KV_REST_API_URL;
        origKvToken = process.env.KV_REST_API_TOKEN;
        origCalcomApiKey = process.env.CALCOM_API_KEY;

        delete process.env.KV_REST_API_URL;
        delete process.env.KV_REST_API_TOKEN;
        delete process.env.UPSTASH_REDIS_REST_URL;
        delete process.env.UPSTASH_REDIS_REST_TOKEN;
        delete process.env.WHATSAPP_TOKEN;
        delete process.env.CALCOM_API_KEY;
        process.env.CRON_SECRET = 'test_cron_secret_038';
        process.env.NURTURING_UNSUB_SECRET = 'test_unsub_secret_038';
        process.env.NURTURING_ENABLED = 'true';

        require('../lib/leads-state').resetStateStore();
        require('../lib/meta-client').clearSentMessages();
    });

    test.afterEach(() => {
        const restore = (k, v) => {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        };
        restore('CRON_SECRET', origCronSecret);
        restore('NURTURING_UNSUB_SECRET', origUnsubSecret);
        restore('NURTURING_ENABLED', origNurturingEnabled);
        restore('ZOHO_PASS', origZohoPass);
        restore('KV_REST_API_URL', origKvUrl);
        restore('KV_REST_API_TOKEN', origKvToken);
        restore('CALCOM_API_KEY', origCalcomApiKey);
    });

    test('T038.1: Clasificación exclusiva en los 4 perfiles (incluyendo adminBadge heredado, hasQuoted undefined y tie-breaker)', () => {
        const { PROFILES, DAY3_MIN_MS, DAY5_MIN_MS, consolidateAndClassifyLeads } = require('../api/_emailNurturing');
        const now = Date.now();
        const age80h = now - (DAY3_MIN_MS + 8 * 3600 * 1000);
        const age130h = now - (DAY5_MIN_MS + 10 * 3600 * 1000);

        const records = [
            // Perfil 1A: Guía permiso (carril EXPLORATORIO -> Día 5 a las 120h)
            { key: 'lead:email:guia1@ejemplo.cl', data: { email: 'guia1@ejemplo.cl', estado: 'LEAD_GUIA_DOM', guia: 'permiso-edificacion', createdAt: age130h, updatedAt: age130h } },
            // Perfil 1B: Guía recepción final (carril EXPLORATORIO -> Día 5 a las 120h)
            { key: 'lead:email:guia2@ejemplo.cl', data: { email: 'guia2@ejemplo.cl', estado: 'LEAD_GUIA_DOM', guia: 'recepcion-final', createdAt: age130h, updatedAt: age130h } },
            // Perfil 2: Obra Mayor Integral vía adminBadge heredado (solicitaVisita: true -> Día 3 a las 72h)
            { key: 'lead:56911111111', data: { email: 'integral@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Casa Nueva', permisos: 'PROYECTO COMPLETO (Diseño + DOM + Construcción)', createdAt: age80h, updatedAt: age80h } },
            // Perfil 3: Obra Mayor Solo Ejecución vía adminBadge y vía permisosKey (solicitaVisita: true -> Día 3)
            { key: 'lead:56922222222', data: { email: 'ejecucion1@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Ampliacion', permisos: 'PERMISO DOM APROBADO (Listo para inicio inmediato)', createdAt: age80h, updatedAt: age80h } },
            { key: 'lead:56933333333', data: { email: 'ejecucion2@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'segundo_piso', permisosKey: 'ArquitectoPropio', createdAt: age80h, updatedAt: age80h } },
            // Perfil 4: Quincho y Remodelación (solicitaVisita: true -> Día 3)
            { key: 'lead:56944444444', data: { email: 'quincho@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Quincho', createdAt: age80h, updatedAt: age80h } },
            { key: 'lead:56955555555', data: { email: 'remodela@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Remodelacion', createdAt: age80h, updatedAt: age80h } },
            // Multi-cotización mismo email: gana la más reciente (Quincho sobre Casa Nueva)
            { key: 'lead:56966666661', data: { email: 'multi@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Casa Nueva', permisosKey: 'Idea', quotedAt: now - 110 * 3600 * 1000, updatedAt: now - 110 * 3600 * 1000 } },
            { key: 'lead:56966666662', data: { email: 'multi@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Quincho', quotedAt: age80h, updatedAt: age80h } }
        ];

        const { candidates } = consolidateAndClassifyLeads(records, new Map(), new Map(), now);
        const byEmail = new Map(candidates.map(c => [c.email, c]));

        expect(byEmail.get('guia1@ejemplo.cl')).toMatchObject({ profile: PROFILES.GUIA_DOM, variant: 'permiso-edificacion', track: 'EXPLORATORIO', day: 5 });
        expect(byEmail.get('guia2@ejemplo.cl')).toMatchObject({ profile: PROFILES.GUIA_DOM, variant: 'recepcion-final', track: 'EXPLORATORIO', day: 5 });
        expect(byEmail.get('integral@ejemplo.cl')).toMatchObject({ profile: PROFILES.OBRA_MAYOR_INTEGRAL, track: 'VISITA_PENDIENTE', day: 3 });
        expect(byEmail.get('ejecucion1@ejemplo.cl')).toMatchObject({ profile: PROFILES.OBRA_MAYOR_EJECUCION, track: 'VISITA_PENDIENTE', day: 3 });
        expect(byEmail.get('ejecucion2@ejemplo.cl')).toMatchObject({ profile: PROFILES.OBRA_MAYOR_EJECUCION, track: 'VISITA_PENDIENTE', day: 3 });
        expect(byEmail.get('quincho@ejemplo.cl')).toMatchObject({ profile: PROFILES.QUINCHO_REMODELACION, variant: 'quincho', track: 'VISITA_PENDIENTE', day: 3 });
        expect(byEmail.get('remodela@ejemplo.cl')).toMatchObject({ profile: PROFILES.QUINCHO_REMODELACION, variant: 'remodelacion', track: 'VISITA_PENDIENTE', day: 3 });
        expect(byEmail.get('multi@ejemplo.cl')).toMatchObject({ profile: PROFILES.QUINCHO_REMODELACION, variant: 'quincho', track: 'VISITA_PENDIENTE', day: 3 });
    });

    test('T038.2: Cadencia temporal exacta (72h Día 3, 168h Día 7, catch-up sin duplicar, 336h expiración)', async () => {
        const leadsState = require('../lib/leads-state');
        const { runNurturingDispatch } = require('../api/_emailNurturing');
        const h = 3600 * 1000;
        const baseTs = Date.now() - (2 * 24 * h); // Dentro del TTL real de 14 días

        // Lead A: solicitaVisita=true (carril VISITA_PENDIENTE -> 71h no, 73h Día 3, 170h Día 7)
        leadsState.setLeadState('56910000001', {
            name: 'Camila Díaz',
            email: 'camila@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Casa Nueva',
            permisosKey: 'Idea',
            quotedAt: baseTs,
            createdAt: baseTs,
            updatedAt: Date.now()
        });

        // Lead B: solicitaVisita=true (73h Día 3 y 170h Día 7)
        leadsState.setLeadState('56910000002', {
            name: 'Pedro Lagos',
            email: 'pedro@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: baseTs,
            createdAt: baseTs,
            updatedAt: Date.now()
        });

        const sentMails = [];
        const mockTransportFactory = () => ({
            sendMail: async (mail) => { sentMails.push(mail); return { messageId: 'ok' }; },
            close: () => {}
        });

        // 1) A las 71h: ninguno debe recibir Día 3
        const r71 = await runNurturingDispatch({ nowTs: baseTs + 71 * h, transportFactory: mockTransportFactory });
        expect(r71.sent).toBe(0);

        // 2) A las 73h: ambos reciben Día 3
        const r73 = await runNurturingDispatch({ nowTs: baseTs + 73 * h, transportFactory: mockTransportFactory });
        expect(r73.sent).toBe(2);
        expect(r73.sentItems.every(i => i.day === 3)).toBe(true);

        // 3) Re-ejecución a las 90h: idempotencia total (0 envíos)
        const r90 = await runNurturingDispatch({ nowTs: baseTs + 90 * h, transportFactory: mockTransportFactory });
        expect(r90.sent).toBe(0);

        // 4) Lead C aparece directamente en 170h sin haber recibido Día 3 previo -> solo 1 envío (Día 7)
        leadsState.setLeadState('56910000003', {
            name: 'Ignacio Soto',
            email: 'ignacio@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Remodelacion',
            quotedAt: baseTs,
            createdAt: baseTs,
            updatedAt: Date.now()
        });

        // 5) A las 170h: A, B y C reciben Día 7 una sola vez
        const r170 = await runNurturingDispatch({ nowTs: baseTs + 170 * h, transportFactory: mockTransportFactory });
        expect(r170.sent).toBe(3);
        expect(r170.sentItems.every(i => i.day === 7)).toBe(true);

        // 6) A las 200h: todos completaron Día 7 -> 0 envíos
        const r200 = await runNurturingDispatch({ nowTs: baseTs + 200 * h, transportFactory: mockTransportFactory });
        expect(r200.sent).toBe(0);

        // 7) Lead D con >336h (14d) queda excluido por ventana máxima
        leadsState.setLeadState('56910000004', {
            name: 'Antiguo',
            email: 'antiguo@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            tipo: 'Quincho',
            quotedAt: baseTs - (16 * 24 * h),
            createdAt: baseTs - (16 * 24 * h),
            updatedAt: Date.now()
        });
        const r336 = await runNurturingDispatch({ nowTs: baseTs + 170 * h, transportFactory: mockTransportFactory });
        expect(r336.sent).toBe(0);
    });

    test('T038.3: Transición Guía DOM -> Cotizado, lead frío WhatsApp -> Cotizado (quotedAt) y preservación de VISITA_AGENDADA', async () => {
        const leadsState = require('../lib/leads-state');
        const quoteHandler = require('../api/quote');
        const { PROFILES, runNurturingDispatch } = require('../api/_emailNurturing');
        const nodemailer = require('nodemailer');

        const origCreateTransport = nodemailer.createTransport;
        process.env.ZOHO_PASS = 'mock_pass';
        nodemailer.createTransport = () => ({
            sendMail: async () => ({ messageId: 'mock-id' }),
            close: () => {}
        });

        try {
            // 1. Lead descarga guía hace 4 días y chatea frío en WhatsApp hace 5 días
            const fourDaysAgo = Date.now() - (96 * 3600 * 1000);
            const fiveDaysAgo = Date.now() - (120 * 3600 * 1000);
            await leadsState.persistEmailLead('transicion@ejemplo.cl', {
                nombre: 'Andrea Molina',
                guia: 'permiso-edificacion',
                createdAt: fourDaysAgo,
                updatedAt: fourDaysAgo
            });
            leadsState.setLeadState('56977771111', {
                estado: 'EN_CONVERSACION',
                hasQuoted: false,
                createdAt: fiveDaysAgo,
                updatedAt: fiveDaysAgo
            });

            // 2. Cotiza hoy en api/quote.js
            const req = {
                method: 'POST',
                body: {
                    tipo: 'Casa Nueva',
                    sistema: 'AceroGalvanizado',
                    area: 100,
                    pisos: 1,
                    terminaciones: 'Estandar',
                    comuna: 'Providencia',
                    permisos: 'Idea',
                    nombre: 'Andrea Molina',
                    email: 'Transicion@Ejemplo.CL',
                    telefono: '+56 9 7777 1111',
                    solicitaVisita: true
                }
            };
            const res = createMockRes();
            await quoteHandler(req, res);
            expect(res.statusCode).toBe(200);

            // Verificar que lead:email también quedó marcado hasQuoted: true y lead:phone tiene quotedAt reciente
            const phoneLead = leadsState.getLeadState('56977771111');
            const emailLead = leadsState.findLeadByPhoneOrEmail('transicion@ejemplo.cl');
            expect(phoneLead.hasQuoted).toBe(true);
            expect(phoneLead.permisosKey).toBe('Idea');
            expect(phoneLead.quotedAt).toBeGreaterThan(fourDaysAgo);
            expect(emailLead.hasQuoted).toBe(true);

            // 3. Cron ejecutado hoy mismo NO debe enviar Guía DOM ni Día 3 prematuro (solo pasaron minutos desde quotedAt)
            const dryToday = await runNurturingDispatch({ dryRun: true, nowTs: Date.now() });
            expect(dryToday.eligibleCount).toBe(0);

            // 4. Cron a +73h desde quotedAt sí enruta en PERFIL_OBRA_MAYOR_INTEGRAL Día 3
            const dry73h = await runNurturingDispatch({ dryRun: true, nowTs: phoneLead.quotedAt + (73 * 3600 * 1000) });
            expect(dry73h.eligibleCount).toBe(1);
            expect(dry73h.previews[0]).toMatchObject({
                email: 'transicion@ejemplo.cl',
                profile: PROFILES.OBRA_MAYOR_INTEGRAL,
                day: 3
            });

            // 5. Si estaba en VISITA_AGENDADA y re-cotiza, preserva VISITA_AGENDADA
            leadsState.updateLeadState('56977771111', 'VISITA_AGENDADA');
            const resRequote = createMockRes();
            await quoteHandler(req, resRequote);
            expect(leadsState.getLeadState('56977771111').estado).toBe('VISITA_AGENDADA');
        } finally {
            nodemailer.createTransport = origCreateTransport;
        }
    });

    test('T038.4: Parada por Cal.com (lead solo-email), Unsubscribe en 2 pasos (anti-scanner) + RFC 8058 y dryRun', async () => {
        const leadsState = require('../lib/leads-state');
        const calWebhook = require('../api/webhooks/calcom');
        const contactRouter = require('../api/contact');
        const { buildUnsubscribeUrl, runNurturingDispatch } = require('../api/_emailNurturing');

        const age80h = Date.now() - (80 * 3600 * 1000);

        // 1. Lead solo-email que agenda en Cal.com sin teléfono
        await leadsState.persistEmailLead('soloemail@ejemplo.cl', {
            nombre: 'Mateo Vera',
            guia: 'recepcion-final',
            createdAt: age80h,
            updatedAt: age80h
        });
        const calRes = createMockRes();
        await calWebhook({
            method: 'POST',
            headers: {},
            body: {
                triggerEvent: 'BOOKING_CREATED',
                payload: {
                    title: 'Visita Técnica',
                    startTime: '2026-11-20T15:00:00Z',
                    attendees: [{ name: 'Mateo Vera', email: 'soloemail@ejemplo.cl' }],
                    responses: {}
                }
            }
        }, calRes);
        expect(calRes.statusCode).toBe(200);
        expect(leadsState.findLeadByPhoneOrEmail('soloemail@ejemplo.cl').estado).toBe('VISITA_AGENDADA');

        // 2. Lead activo para probar Unsubscribe seguro en 2 pasos (carril VISITA_PENDIENTE a 80h)
        leadsState.setLeadState('56988881111', {
            name: 'Elena Ríos',
            email: 'elena@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: age80h
        });

        const unsubUrl = buildUnsubscribeUrl('elena@ejemplo.cl');
        const parsed = new URL(unsubUrl);
        const token = parsed.searchParams.get('token');

        // 2a. GET /api/unsubscribe (pre-fetcher / scanner) NO debe mutar el estado
        const resGet = createMockRes();
        await contactRouter({
            method: 'GET',
            url: `/api/unsubscribe?email=elena@ejemplo.cl&token=${token}`,
            query: { email: 'elena@ejemplo.cl', token },
            headers: {}
        }, resGet);
        expect(resGet.statusCode).toBe(200);
        expect(resGet.body).toContain('Confirmar baja de correos');
        expect(await leadsState.isUnsubscribed('elena@ejemplo.cl')).toBe(false);

        // 2b. dryRun muestra elegible a Elena (y excluye a Mateo por VISITA_AGENDADA)
        const dryRes = await runNurturingDispatch({ dryRun: true, nowTs: Date.now() });
        expect(dryRes.eligibleCount).toBe(1);
        expect(dryRes.previews[0].email).toBe('elena@ejemplo.cl');
        expect(dryRes.sent).toBe(0);

        // 2c. POST /api/unsubscribe (botón confirmación o RFC 8058 One-Click) sí da de baja
        const resPost = createMockRes();
        await contactRouter({
            method: 'POST',
            url: `/api/unsubscribe?email=elena@ejemplo.cl&token=${token}`,
            query: { email: 'elena@ejemplo.cl', token },
            headers: { accept: 'application/json' },
            body: 'List-Unsubscribe=One-Click'
        }, resPost);
        expect(resPost.statusCode).toBe(200);
        expect(resPost.body).toMatchObject({ ok: true, unsubscribed: true, email: 'elena@ejemplo.cl' });
        expect(await leadsState.isUnsubscribed('elena@ejemplo.cl')).toBe(true);

        // 2d. Token inválido -> 403 fail-closed
        const resBad = createMockRes();
        await contactRouter({
            method: 'POST',
            url: '/api/unsubscribe?email=elena@ejemplo.cl&token=forged',
            query: { email: 'elena@ejemplo.cl', token: 'forged' },
            headers: { accept: 'application/json' },
            body: {}
        }, resBad);
        expect(resBad.statusCode).toBe(403);

        // 3. Cron ya no incluye ni a Mateo ni a Elena
        const dryAfter = await runNurturingDispatch({ dryRun: true, nowTs: Date.now() });
        expect(dryAfter.eligibleCount).toBe(0);
    });

    test('T038.5: Auth 401 Cron, Kill-Switch, Escaping XSS, Lock, Batch Cap, Bounce 5xx/Circuit Breaker y KV REST SCAN+MGET', async () => {
        const contactRouter = require('../api/contact');
        const leadsState = require('../lib/leads-state');
        const { runNurturingDispatch, renderNurturingEmail, PROFILES } = require('../api/_emailNurturing');

        // 1. Auth fail-closed
        const resUnauth = createMockRes();
        await contactRouter({ method: 'GET', url: '/api/nurturing-cron', query: { action: 'nurturing-cron' }, headers: {} }, resUnauth);
        expect(resUnauth.statusCode).toBe(401);

        const resWrong = createMockRes();
        await contactRouter({
            method: 'GET',
            url: '/api/nurturing-cron?dryRun=true',
            query: { action: 'nurturing-cron', dryRun: 'true' },
            headers: { authorization: 'Bearer wrong_secret' }
        }, resWrong);
        expect(resWrong.statusCode).toBe(401);

        const resAuthOk = createMockRes();
        await contactRouter({
            method: 'GET',
            url: '/api/nurturing-cron?dryRun=true',
            query: { action: 'nurturing-cron', dryRun: 'true' },
            headers: { authorization: 'Bearer test_cron_secret_038' }
        }, resAuthOk);
        expect(resAuthOk.statusCode).toBe(200);
        expect(resAuthOk.body.dryRun).toBe(true);

        // 2. Kill-switch
        process.env.NURTURING_ENABLED = 'false';
        const resDisabled = await runNurturingDispatch({ dryRun: false });
        expect(resDisabled).toMatchObject({ ok: true, skipped: true, reason: 'NURTURING_DISABLED' });
        process.env.NURTURING_ENABLED = 'true';

        // 3. Escaping XSS en datos del lead
        const xssMail = renderNurturingEmail({
            profile: PROFILES.OBRA_MAYOR_INTEGRAL,
            variant: 'integral',
            day: 3,
            lead: {
                name: '<script>alert(1)</script>',
                email: 'xss@ejemplo.cl',
                comunaHuman: '<img src=x onerror=alert(1)>',
                proyectoResumen: 'Casa <b onclick=x>',
                minUF: 1900,
                maxUF: 2100
            }
        });
        expect(xssMail.html).not.toContain('<script>');
        expect(xssMail.html).not.toContain('<img src=x');
        expect(xssMail.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

        // 4. Rebote 550 cuarentena tras 2 fallos y Circuit Breaker 421
        const age80h = Date.now() - (80 * 3600 * 1000);
        leadsState.setLeadState('56991111111', {
            name: 'Rebote',
            email: 'bounce@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: age80h
        });
        leadsState.setLeadState('56992222222', {
            name: 'Valido',
            email: 'valid@ejemplo.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: age80h
        });

        let calls = 0;
        const bounceTransport = () => ({
            sendMail: async (mail) => {
                calls++;
                if (mail.to === 'bounce@ejemplo.cl') {
                    const err = new Error('550 User unknown');
                    err.responseCode = 550;
                    throw err;
                }
                return { messageId: 'ok' };
            },
            close: () => {}
        });

        const rBounce1 = await runNurturingDispatch({ transportFactory: bounceTransport });
        expect(rBounce1.sent).toBe(1);
        expect(rBounce1.errors.length).toBe(1);

        // Segundo fallo 550 deja a bounce en cuarentena (failures = 2)
        const rBounce2 = await runNurturingDispatch({ transportFactory: bounceTransport });
        expect(rBounce2.sent).toBe(0);
        expect(rBounce2.errors.length).toBe(1);

        // Tercer intento: ya ni siquiera intenta llamar a sendMail por cuarentena
        const prevCalls = calls;
        const rBounce3 = await runNurturingDispatch({ transportFactory: bounceTransport });
        expect(rBounce3.eligibleCount).toBe(0);
        expect(calls).toBe(prevCalls);

        // 4b. Circuit breaker 421 y maxBatch cap + lock distribuido
        leadsState.setLeadState('56993333333', { name: 'L1', email: 'l1@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Quincho', quotedAt: age80h, createdAt: age80h, updatedAt: age80h });
        leadsState.setLeadState('56994444444', { name: 'L2', email: 'l2@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Quincho', quotedAt: age80h, createdAt: age80h, updatedAt: age80h });
        leadsState.setLeadState('56994444445', { name: 'L3', email: 'l3@ejemplo.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: true, tipo: 'Quincho', quotedAt: age80h, createdAt: age80h, updatedAt: age80h });

        const rBatch = await runNurturingDispatch({
            maxBatch: 1,
            transportFactory: () => ({ sendMail: async () => ({ messageId: 'ok' }), close: () => {} })
        });
        expect(rBatch.sent).toBe(1);
        expect(rBatch.abortedReason).toBe('MAX_BATCH_REACHED');

        const rCircuit = await runNurturingDispatch({
            transportFactory: () => ({
                sendMail: async () => { const e = new Error('421 Rate limit'); e.responseCode = 421; throw e; },
                close: () => {}
            })
        });
        expect(rCircuit.sent).toBe(0);
        expect(rCircuit.abortedReason).toContain('SMTP_CIRCUIT_BREAKER:421');

        const activeLock = await leadsState.acquireNurturingLock(30);
        expect(activeLock).toBeTruthy();
        const rLocked = await runNurturingDispatch({ dryRun: false });
        expect(rLocked).toMatchObject({ ok: true, skipped: true, reason: 'LOCK_BUSY' });
        await leadsState.releaseNurturingLock(activeLock);

        // 5. Upstash KV REST JSON SCAN + MGET end-to-end
        leadsState.resetStateStore();
        const origFetch = global.fetch;
        const kvMemory = new Map();
        const mockLead = {
            email: 'kv@ejemplo.cl',
            name: 'KV Test',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Casa Nueva',
            permisosKey: 'Planos',
            comunaHuman: 'Ñuñoa',
            minUF: 2000,
            maxUF: 2200,
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: age80h
        };
        kvMemory.set('lead:56995555555', JSON.stringify(mockLead));

        process.env.KV_REST_API_URL = 'https://mock-upstash.example.com';
        process.env.KV_REST_API_TOKEN = 'mock_token';

        global.fetch = async (_url, opts = {}) => {
            const cmd = JSON.parse(opts.body);
            const op = String(cmd[0]).toUpperCase();
            if (op === 'SCAN') {
                return { ok: true, status: 200, json: async () => ({ result: ['0', [...kvMemory.keys()].filter(k => k.startsWith('lead:'))] }) };
            }
            if (op === 'MGET') {
                return { ok: true, status: 200, json: async () => ({ result: cmd.slice(1).map(k => kvMemory.get(k) || null) }) };
            }
            if (op === 'SET') {
                const key = cmd[1];
                const val = cmd[2];
                const hasNx = cmd.includes('NX');
                if (hasNx && kvMemory.has(key)) {
                    return { ok: true, status: 200, json: async () => ({ result: null }) };
                }
                kvMemory.set(key, val);
                return { ok: true, status: 200, json: async () => ({ result: 'OK' }) };
            }
            if (op === 'GET') {
                return { ok: true, status: 200, json: async () => ({ result: kvMemory.get(cmd[1]) || null }) };
            }
            if (op === 'DEL') {
                kvMemory.delete(cmd[1]);
                return { ok: true, status: 200, json: async () => ({ result: 1 }) };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        try {
            const kvDispatch = await runNurturingDispatch({
                transportFactory: () => ({ sendMail: async () => ({ messageId: 'kv-ok' }), close: () => {} })
            });
            expect(kvDispatch.ok).toBe(true);
            expect(kvDispatch.sent).toBe(1);
            expect(kvMemory.has('nurturing:kv@ejemplo.cl')).toBe(true);
            expect(kvMemory.has('nurturing:lock')).toBe(false);
        } finally {
            global.fetch = origFetch;
        }
    });

    test('T038.6: Auditoría SSOT en plantillas y preservación estricta de <= 12 Serverless Functions en api/', () => {
        const { PROFILES, TRACKS, renderNurturingEmail } = require('../api/_emailNurturing');

        const cases = [
            { profile: PROFILES.GUIA_DOM, variant: 'permiso-edificacion', lead: { name: 'Ana', email: 'a@b.cl' }, tracks: [{ track: TRACKS.EXPLORATORIO, days: [5, 15] }] },
            { profile: PROFILES.GUIA_DOM, variant: 'recepcion-final', lead: { name: 'Ana', email: 'a@b.cl' }, tracks: [{ track: TRACKS.EXPLORATORIO, days: [5, 15] }] },
            { profile: PROFILES.OBRA_MAYOR_INTEGRAL, variant: 'integral', lead: { name: 'Carlos', email: 'c@d.cl', tipo: 'Casa Nueva', comunaHuman: 'Las Condes', minUF: 2400, maxUF: 2620 }, tracks: [{ track: TRACKS.EXPLORATORIO, days: [5, 15] }, { track: TRACKS.VISITA_PENDIENTE, days: [3, 7] }] },
            { profile: PROFILES.OBRA_MAYOR_EJECUCION, variant: 'ejecucion', lead: { name: 'Luis', email: 'l@m.cl', tipo: 'Casa Nueva', comunaHuman: 'La Reina', minUF: 2100, maxUF: 2300 }, tracks: [{ track: TRACKS.EXPLORATORIO, days: [5, 15] }, { track: TRACKS.VISITA_PENDIENTE, days: [3, 7] }] },
            { profile: PROFILES.QUINCHO_REMODELACION, variant: 'quincho', lead: { name: 'Sofía', email: 's@t.cl', tipo: 'Quincho', comunaHuman: 'Providencia', minUF: 380, maxUF: 420 }, tracks: [{ track: TRACKS.EXPLORATORIO, days: [5, 15] }, { track: TRACKS.VISITA_PENDIENTE, days: [3, 7] }] },
            { profile: PROFILES.QUINCHO_REMODELACION, variant: 'remodelacion', lead: { name: 'Paula', email: 'p@q.cl', tipo: 'Remodelacion', comunaHuman: 'Ñuñoa', minUF: 550, maxUF: 610 }, tracks: [{ track: TRACKS.EXPLORATORIO, days: [5, 15] }, { track: TRACKS.VISITA_PENDIENTE, days: [3, 7] }] }
        ];

        const FORBIDDEN = /Anillo\s*[1-5]|5\s*[Aa]nillos|Cord[oó]n\s*Lejano|\+22%|\+18%|aprobaci[oó]n\s+garantizada|sin\s+interrumpir\s+la\s+habitabilidad|6348\s?2439|7909\s?2027/i;
        const FORBIDDEN_OVERPROMISE = /capacidad\s+de\s+carga|deslindes\s+y\s+pendientes|levantar\s+cotas|Carta\s+Gantt|tablero\s+el[eé]ctrico|muros\s+portantes\s+o\s+cotas|verificar\s+descargas|equipo\s+de\s+ingenier[ií]a\s+y\s+arquitectura\s+audita/i;

        for (const c of cases) {
            for (const t of c.tracks) {
                for (const day of t.days) {
                    const mail = renderNurturingEmail({ profile: c.profile, variant: c.variant, lead: c.lead, track: t.track, day });
                    const combined = `${mail.subject}\n${mail.html}\n${mail.text}`;
                    expect(combined, `Fuga SSOT en ${c.profile}/${c.variant} ${t.track} Día ${day}`).not.toMatch(FORBIDDEN);
                    expect(combined, `Sobrepromesa de 1ª visita en ${c.profile}/${c.variant} ${t.track} Día ${day}`).not.toMatch(FORBIDDEN_OVERPROMISE);
                    expect(combined).toContain('+56 9 2738 4075');
                    expect(combined).toContain('/api/unsubscribe');
                }
            }
        }

        // Validaciones específicas Spec 035 en perfiles de Obra Mayor
        const integralDay3 = renderNurturingEmail({ ...cases[2], track: TRACKS.VISITA_PENDIENTE, day: 3 });
        expect(integralDay3.html).toContain('Certificado de Recepción Final Definitiva');
        expect(integralDay3.html).toContain('obras anexas no contratadas');
        expect(integralDay3.html).toContain('preexistentes sin regularizar');

        const ejecucionDay3 = renderNurturingEmail({ ...cases[3], track: TRACKS.VISITA_PENDIENTE, day: 3 });
        expect(ejecucionDay3.html).toContain('Libro de Obras');
        expect(ejecucionDay3.html).toContain('TE1');
        expect(ejecucionDay3.html).toContain('TC6');
        expect(ejecucionDay3.html).toContain('solo ejecución material de obra');

        // Validar conteo exacto <= 12 funciones serverless (excluyendo _*.js) en api/
        const collectFunctions = (dir) => {
            let count = 0;
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                if (entry.isDirectory()) count += collectFunctions(path.join(dir, entry.name));
                else if (entry.name.endsWith('.js') && !entry.name.startsWith('_')) count += 1;
            }
            return count;
        };
        expect(collectFunctions(path.join(ROOT, 'api'))).toBeLessThanOrEqual(12);

        // Validar JSON válido y cron/rewrites en vercel.json
        const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
        expect(vercelCfg.crons).toEqual([{ path: '/api/contact?action=nurturing-cron', schedule: '0 13 * * *' }]);
        expect(vercelCfg.rewrites.some(r => r.source === '/api/unsubscribe')).toBe(true);
        expect(vercelCfg.rewrites.some(r => r.source === '/api/nurturing-cron')).toBe(true);
    });

    test('T038.8: Bloqueo de dominios reservados y de prueba en consolidación y cron de producción', async () => {
        const leadsState = require('../lib/leads-state');
        const {
            DAY3_MIN_MS,
            isReservedTestEmail,
            consolidateAndClassifyLeads,
            handleCronRequest
        } = require('../api/_emailNurturing');

        const blockedEmails = [
            'carolina.soto@ejemplo.cl',
            'mariana@ejemplo.com',
            'carlos.soto@example.com',
            'qa@sub.test',
            'bot@foo.invalid'
        ];
        const validEmail = 'cliente@constructora-cliente.cl';

        for (const em of blockedEmails) {
            expect(isReservedTestEmail(em), `Debe detectar dominio reservado: ${em}`).toBe(true);
        }
        expect(isReservedTestEmail(validEmail)).toBe(false);

        const now = Date.now();
        const age80h = now - (DAY3_MIN_MS + 8 * 3600 * 1000);

        const age130h = now - (5 * 24 * 3600 * 1000 + 10 * 3600 * 1000);

        const records = [
            ...blockedEmails.map((em, idx) => ({
                key: `lead:5697000000${idx}`,
                data: {
                    name: `Test ${idx}`,
                    email: em,
                    estado: 'COTIZADO',
                    hasQuoted: true,
                    solicitaVisita: true,
                    tipo: 'Casa Nueva',
                    permisosKey: 'Idea',
                    quotedAt: age80h,
                    createdAt: age80h,
                    updatedAt: age80h
                }
            })),
            {
                key: 'lead:56979999999',
                data: {
                    name: 'Cliente Real',
                    email: validEmail,
                    estado: 'COTIZADO',
                    hasQuoted: true,
                    solicitaVisita: false,
                    tipo: 'Casa Nueva',
                    permisosKey: 'Idea',
                    quotedAt: age130h,
                    createdAt: age130h,
                    updatedAt: age130h
                }
            }
        ];

        const classified = consolidateAndClassifyLeads(records, new Map(), new Map(), now, { blockTestDomains: true });
        expect(classified.candidates.map(c => c.email)).toEqual([validEmail]);

        const skippedByEmail = new Map(classified.skipped.map(s => [s.email, s.reason]));
        for (const em of blockedEmails) {
            expect(skippedByEmail.get(em)).toBe('TEST_DOMAIN_BLOCKED');
        }

        // Cron endpoint con dryRun=true también bloquea dominios reservados/de prueba
        blockedEmails.forEach((em, idx) => {
            leadsState.setLeadState(`5697000000${idx}`, {
                name: `Test ${idx}`,
                email: em,
                estado: 'COTIZADO',
                hasQuoted: true,
                solicitaVisita: true,
                tipo: 'Casa Nueva',
                permisosKey: 'Idea',
                quotedAt: age80h,
                createdAt: age80h,
                updatedAt: age80h
            });
        });
        leadsState.setLeadState('56979999999', {
            name: 'Cliente Real',
            email: validEmail,
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: false,
            tipo: 'Casa Nueva',
            permisosKey: 'Idea',
            quotedAt: age130h,
            createdAt: age130h,
            updatedAt: age130h
        });

        const cronRes = createMockRes();
        await handleCronRequest({
            method: 'GET',
            url: '/api/nurturing-cron?dryRun=true',
            query: { action: 'nurturing-cron', dryRun: 'true' },
            headers: { authorization: 'Bearer test_cron_secret_038' }
        }, cronRes);

        expect(cronRes.statusCode).toBe(200);
        expect(cronRes.body.ok).toBe(true);
        expect(cronRes.body.dryRun).toBe(true);
        expect(cronRes.body.eligibleCount).toBe(1);
        expect(cronRes.body.skippedCount).toBe(blockedEmails.length);
        expect(cronRes.body.previews.map(p => p.email)).toEqual([validEmail]);
    });

    test('T038.9: Regresión incidente Héctor Molina — VISITA_CONFIRMADA, reserva activa, cruce por teléfono y verificación Cal.com (fail-open)', async () => {
        const leadsState = require('../lib/leads-state');
        const calWebhook = require('../api/webhooks/calcom');
        const visitFlow = require('../lib/visit-flow');
        const quoteHandler = require('../api/quote');
        const nodemailer = require('nodemailer');
        const {
            DAY3_MIN_MS,
            DAY7_MIN_MS,
            consolidateAndClassifyLeads,
            runNurturingDispatch
        } = require('../api/_emailNurturing');

        const h = 3600 * 1000;
        const baseTs = Date.now() - (4 * 24 * h);
        const hectorPhone = '56994452424';
        const hectorEmail = 'hector.molina.peredo@gmail.com';
        const sentMails = [];
        const mockTransportFactory = () => ({
            sendMail: async (mail) => { sentMails.push(mail); return { messageId: 'ok' }; },
            close: () => {}
        });

        // 1. Flujo real Héctor Molina: cotización -> BOOKING_CREATED -> confirmVisit -> VISITA_CONFIRMADA
        leadsState.setLeadState(hectorPhone, {
            name: 'Hector Molina',
            email: hectorEmail,
            estado: 'COTIZADO',
            hasQuoted: true,
            tipo: 'Casa Nueva',
            areaNum: 120,
            comunaHuman: 'Maipú, RM',
            permisosKey: 'Planos',
            quotedAt: baseTs,
            createdAt: baseTs,
            updatedAt: Date.now()
        });
        await leadsState.persistEmailLead(hectorEmail, {
            name: 'Hector Molina',
            guia: 'permiso-edificacion',
            createdAt: baseTs - h,
            updatedAt: baseTs - h
        });

        const calRes = createMockRes();
        await calWebhook({
            method: 'POST',
            headers: {},
            body: {
                triggerEvent: 'BOOKING_CREATED',
                payload: {
                    uid: 'bk_hector_038',
                    title: 'Visita Técnica',
                    startTime: new Date(baseTs + 75 * h).toISOString(),
                    endTime: new Date(baseTs + 76 * h).toISOString(),
                    status: 'accepted',
                    attendees: [{ name: 'Hector Molina', email: hectorEmail, phoneNumber: `+${hectorPhone}` }],
                    responses: { attendeePhoneNumber: `+${hectorPhone}` }
                }
            }
        }, calRes);
        expect(calRes.statusCode).toBe(200);
        expect(leadsState.getLeadState(hectorPhone).estado).toBe('VISITA_AGENDADA');

        await visitFlow.confirmVisit({
            lead: leadsState.getLeadState(hectorPhone),
            from: hectorPhone,
            via: 'button'
        });
        expect(leadsState.getLeadState(hectorPhone).estado).toBe('VISITA_CONFIRMADA');
        expect(leadsState.findLeadByPhoneOrEmail(hectorEmail).estado).toBe('VISITA_CONFIRMADA');

        // Ni en Día 3 (+73h) ni en Día 7 (+170h) debe enviarse nurturing
        const rDay3 = await runNurturingDispatch({ nowTs: baseTs + 73 * h, transportFactory: mockTransportFactory });
        const rDay7 = await runNurturingDispatch({ nowTs: baseTs + 170 * h, transportFactory: mockTransportFactory });
        expect(rDay3.eligibleCount).toBe(0);
        expect(rDay3.sent).toBe(0);
        expect(rDay7.eligibleCount).toBe(0);
        expect(rDay7.sent).toBe(0);
        expect(sentMails.length).toBe(0);

        const classifiedHector = consolidateAndClassifyLeads(await leadsState.scanAllLeadRecords(), new Map(), new Map(), baseTs + 73 * h);
        expect(classifiedHector.skipped.find(s => s.email === hectorEmail)?.reason).toBe('VISITA_CONFIRMADA');

        // 2. Re-cotización en api/quote.js preserva VISITA_CONFIRMADA (no degrada a COTIZADO)
        const origCreateTransport = nodemailer.createTransport;
        process.env.ZOHO_PASS = 'mock_pass';
        nodemailer.createTransport = () => ({
            sendMail: async () => ({ messageId: 'mock-id' }),
            close: () => {}
        });
        try {
            const requoteRes = createMockRes();
            await quoteHandler({
                method: 'POST',
                body: {
                    tipo: 'Casa Nueva',
                    sistema: 'SIP',
                    area: 120,
                    pisos: 2,
                    terminaciones: 'Estandar',
                    comuna: 'Maipú',
                    permisos: 'Planos',
                    nombre: 'Hector Molina',
                    email: hectorEmail,
                    telefono: `+${hectorPhone}`
                }
            }, requoteRes);
            expect(requoteRes.statusCode).toBe(200);
            expect(leadsState.getLeadState(hectorPhone).estado).toBe('VISITA_CONFIRMADA');
        } finally {
            nodemailer.createTransport = origCreateTransport;
        }

        // 3. Reserva activa con estado COTIZADO, cruce por teléfono con email distinto y visita anulada
        const now = Date.now();
        const age80h = now - (DAY3_MIN_MS + 8 * h);
        expect(leadsState.hasActiveVisitRecord({ estado: 'VISITA_ANULADA', bookingId: 'bk_old', bookingStatus: 'cancelled' })).toBe(false);
        expect(leadsState.hasActiveVisitRecord({ estado: 'COTIZADO', bookingId: 'bk_live', bookingStatus: 'accepted' })).toBe(true);

        const multiRecords = [
            // bookingId activo aunque estado sea COTIZADO
            {
                key: 'lead:56910000101',
                data: {
                    name: 'Booking Activo',
                    email: 'booking-activo@cliente.cl',
                    estado: 'COTIZADO',
                    hasQuoted: true,
                    solicitaVisita: true,
                    tipo: 'Casa Nueva',
                    permisosKey: 'Idea',
                    bookingId: 'bk_live',
                    bookingStatus: 'accepted',
                    quotedAt: age80h,
                    createdAt: age80h,
                    updatedAt: age80h
                }
            },
            // Cruce por teléfono: email A cotizado con mismo teléfono que email B en VISITA_CONFIRMADA
            {
                key: 'lead:email:persona-a@cliente.cl',
                data: {
                    name: 'Persona A',
                    email: 'persona-a@cliente.cl',
                    phone: '56912345678',
                    estado: 'COTIZADO',
                    hasQuoted: true,
                    solicitaVisita: true,
                    tipo: 'Quincho',
                    quotedAt: age80h,
                    createdAt: age80h,
                    updatedAt: age80h
                }
            },
            {
                key: 'lead:56912345678',
                data: {
                    name: 'Persona B',
                    email: 'persona-b@cliente.cl',
                    phone: '56912345678',
                    estado: 'VISITA_CONFIRMADA',
                    visitConfirmedAt: now - h,
                    updatedAt: now
                }
            },
            // Visita anulada NO debe bloquear por bookingId viejo
            {
                key: 'lead:56910000103',
                data: {
                    name: 'Visita Anulada',
                    email: 'anulada@cliente.cl',
                    estado: 'VISITA_ANULADA',
                    bookingId: 'bk_cancelled_old',
                    bookingStatus: 'cancelled',
                    hasQuoted: true,
                    solicitaVisita: true,
                    tipo: 'Quincho',
                    quotedAt: age80h,
                    createdAt: age80h,
                    updatedAt: age80h
                }
            },
            {
                key: 'lead:56910000104',
                data: {
                    name: 'Visita Anulada Cotizada',
                    email: 'anulada@cliente.cl',
                    estado: 'COTIZADO',
                    hasQuoted: true,
                    solicitaVisita: true,
                    tipo: 'Quincho',
                    quotedAt: age80h,
                    createdAt: age80h,
                    updatedAt: age80h
                }
            }
        ];

        const multiClassified = consolidateAndClassifyLeads(multiRecords, new Map(), new Map(), now);
        expect(multiClassified.candidates.map(c => c.email)).toEqual(['anulada@cliente.cl']);
        const multiSkipped = new Map(multiClassified.skipped.map(s => [s.email, s.reason]));
        expect(multiSkipped.get('booking-activo@cliente.cl')).toBe('BOOKING_ACTIVO');
        expect(multiSkipped.get('persona-a@cliente.cl')).toBe('VISITA_POR_TELEFONO');
        expect(multiSkipped.get('persona-b@cliente.cl')).toBe('VISITA_CONFIRMADA');

        // 4. Verificación en vivo Cal.com API v2: bloquea por email/teléfono, ignora cancelled y hace fail-open en HTTP 500
        leadsState.resetStateStore();
        leadsState.setLeadState('56940000001', {
            name: 'Bloqueado Email',
            email: 'cal-email@cliente.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: now
        });
        leadsState.setLeadState('56940000002', {
            name: 'Bloqueado Phone',
            email: 'cal-phone@cliente.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: now
        });
        leadsState.setLeadState('56940000003', {
            name: 'Cal Cancelled OK',
            email: 'cal-cancelled@cliente.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: true,
            tipo: 'Quincho',
            quotedAt: age80h,
            createdAt: age80h,
            updatedAt: now
        });

        const calResCustom = await runNurturingDispatch({
            dryRun: true,
            nowTs: now,
            calcomBookingsFetcher: async () => ([
                { status: 'accepted', attendees: [{ email: 'cal-email@cliente.cl' }] },
                { status: 'accepted', bookingFieldsResponses: { attendeePhoneNumber: '+56940000002' } },
                { status: 'cancelled', attendees: [{ email: 'cal-cancelled@cliente.cl', phoneNumber: '+56940000003' }] }
            ])
        });
        expect(calResCustom.previews.map(p => p.email)).toEqual(['cal-cancelled@cliente.cl']);

        // Vía CALCOM_API_KEY + global.fetch mockeado (bloqueo real y fail-open en HTTP 500)
        const origFetch = global.fetch;
        process.env.CALCOM_API_KEY = 'cal_test_key_038';
        try {
            global.fetch = async () => ({
                ok: true,
                status: 200,
                json: async () => ({
                    data: [
                        { status: 'accepted', hosts: [{ email: 'cal-cancelled@cliente.cl' }], attendees: [{ email: 'cal-email@cliente.cl' }] },
                        { status: 'accepted', attendees: [{ email: 'otro@cliente.cl', phoneNumber: '+56940000002' }] }
                    ],
                    pagination: { nextCursor: null }
                })
            });
            const calResFetch = await runNurturingDispatch({ dryRun: true, nowTs: now });
            // hosts no debe bloquear a cal-cancelled@cliente.cl
            expect(calResFetch.previews.map(p => p.email)).toEqual(['cal-cancelled@cliente.cl']);

            // Fail-open ante HTTP 500
            global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
            const calResFailOpen = await runNurturingDispatch({ dryRun: true, nowTs: now });
            expect(calResFailOpen.ok).toBe(true);
            expect(calResFailOpen.eligibleCount).toBe(3);

            // Día 7 tampoco se re-envía si está bloqueado
            const day7Check = await runNurturingDispatch({
                dryRun: true,
                nowTs: age80h + DAY7_MIN_MS + h,
                calcomBookingsFetcher: async () => ([
                    { status: 'accepted', attendees: [{ email: 'cal-email@cliente.cl' }] },
                    { status: 'accepted', attendees: [{ email: 'cal-phone@cliente.cl' }] },
                    { status: 'accepted', attendees: [{ email: 'cal-cancelled@cliente.cl' }] }
                ])
            });
            expect(day7Check.eligibleCount).toBe(0);
        } finally {
            global.fetch = origFetch;
        }
    });

    test('T038.10: Carril EXPLORATORIO (Día 5 / Día 15), catálogo real del blog, refreshLeadTtl y cero sobrepromesas en Día 0/deportivo', async () => {
        const leadsState = require('../lib/leads-state');
        const quoteMod = require('../api/quote');
        const sportsEngine = require('../lib/sports-quote-engine');
        const {
            TRACKS,
            BLOG_POSTS,
            runNurturingDispatch,
            consolidateAndClassifyLeads
        } = require('../api/_emailNurturing');

        // 1. Verificar que todos los slugs de BLOG_POSTS existen realmente en public/blog/posts.json
        const postsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'blog', 'posts.json'), 'utf8'));
        const validSlugs = new Set(postsJson.map(p => p.slug));
        for (const [key, entry] of Object.entries(BLOG_POSTS)) {
            const slug = entry.url.split('/blog/posts/')[1];
            expect(validSlugs.has(slug), `Slug inexistente en posts.json para BLOG_POSTS.${key}: ${slug}`).toBe(true);
        }

        // 2. Simulación completa carril EXPLORATORIO (solicitaVisita: false)
        const h = 3600 * 1000;
        const baseTs = Date.now() - (2 * 24 * h);
        const origUpdatedAt = baseTs;
        leadsState.setLeadState('56960000001', {
            name: 'Daniela Paz',
            email: 'daniela@cliente.cl',
            estado: 'COTIZADO',
            hasQuoted: true,
            solicitaVisita: false,
            tipo: 'Casa Nueva',
            sistemaComercial: 'Panel SIP Termoacústico',
            areaNum: 100,
            comunaHuman: 'La Reina, RM',
            permisosKey: 'Idea',
            minUF: '2.100',
            maxUF: '2.300',
            quotedAt: baseTs,
            createdAt: baseTs,
            updatedAt: origUpdatedAt
        });

        const sentMails = [];
        const mockTransportFactory = () => ({
            sendMail: async (mail) => { sentMails.push(mail); return { messageId: 'ok' }; },
            close: () => {}
        });

        // A las 73h: NO debe disparar (carril EXPLORATORIO espera hasta 120h = Día 5)
        const r73 = await runNurturingDispatch({ nowTs: baseTs + 73 * h, transportFactory: mockTransportFactory });
        expect(r73.sent).toBe(0);

        // A las 121h (Día 5): envía educativo con "¿sabías que", link al blog, botón /#cotizador y SIN Cal.com
        const r121 = await runNurturingDispatch({ nowTs: baseTs + 121 * h, transportFactory: mockTransportFactory });
        expect(r121.sent).toBe(1);
        expect(r121.sentItems[0]).toMatchObject({ track: TRACKS.EXPLORATORIO, day: 5 });
        const day5Mail = sentMails[0];
        expect(day5Mail.html.toLowerCase()).toContain('¿sabías que');
        expect(day5Mail.html).toContain('/blog/posts/');
        expect(day5Mail.html).toContain('https://www.cuatropuntas.com/#cotizador');
        expect(day5Mail.html).not.toContain('cal.com/cuatropuntas.com/visita-tecnica');
        // TTL renovado tras Día 5 (updatedAt > origUpdatedAt)
        expect(leadsState.getLeadState('56960000001').updatedAt).toBeGreaterThan(origUpdatedAt);

        // A las 240h (Día 10): 0 envíos
        const r240 = await runNurturingDispatch({ nowTs: baseTs + 240 * h, transportFactory: mockTransportFactory });
        expect(r240.sent).toBe(0);

        // A las 361h (Día 15, +10 días tras Día 5): envía segundo correo con CTA /#cotizador y primera visita exploratoria suave
        const r361 = await runNurturingDispatch({ nowTs: baseTs + 361 * h, transportFactory: mockTransportFactory });
        expect(r361.sent).toBe(1);
        expect(r361.sentItems[0]).toMatchObject({ track: TRACKS.EXPLORATORIO, day: 15 });
        const day15Mail = sentMails[1];
        expect(day15Mail.html).toContain('https://www.cuatropuntas.com/#cotizador');
        expect(day15Mail.html.toLowerCase()).toContain('primera visita exploratoria en terreno');

        // >504h (21 días): expirado EXPIRED_21D
        const expiredRes = consolidateAndClassifyLeads(
            [{ key: 'lead:56960000009', data: { email: 'exp21@cliente.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: false, tipo: 'Quincho', quotedAt: baseTs, createdAt: baseTs, updatedAt: Date.now() } }],
            new Map(),
            new Map(),
            baseTs + 505 * h
        );
        expect(expiredRes.candidates.length).toBe(0);
        expect(expiredRes.skipped[0]?.reason).toBe('EXPIRED_21D');

        // 3. Guardrail legacy: lead sin `track` con lastSentDay: 7 NO recibe Día 15
        const legacyRes = consolidateAndClassifyLeads(
            [{ key: 'lead:56960000010', data: { email: 'legacy@cliente.cl', estado: 'COTIZADO', hasQuoted: true, solicitaVisita: false, tipo: 'Quincho', quotedAt: baseTs, createdAt: baseTs, updatedAt: Date.now() } }],
            new Map(),
            new Map([['legacy@cliente.cl', { profile: 'PERFIL_QUINCHO_REMODELACION', lastSentDay: 7, originTs: baseTs }]]),
            baseTs + 365 * h
        );
        expect(legacyRes.candidates.length).toBe(0);
        expect(legacyRes.skipped[0]?.reason).toBe('ALREADY_SENT_FOR_WINDOW');

        // 4. Guardrail anti-sobrepromesa en Día 0 residencial (solicitaVisita false y true) y deportivo
        const FORBIDDEN_OVERPROMISE = /capacidad\s+de\s+carga|deslindes\s+y\s+pendientes|levantar\s+cotas|Carta\s+Gantt|tablero\s+el[eé]ctrico|muros\s+portantes\s+o\s+cotas|verificar\s+descargas|equipo\s+de\s+ingenier[ií]a\s+y\s+arquitectura\s+audita/i;
        for (const solicitaVisita of [false, true]) {
            const d0 = quoteMod.generateEmailData({
                nombre: 'Prueba Día 0',
                email: 'd0@cliente.cl',
                telefono: '56912345678',
                tipo: 'Casa Nueva',
                sistema: 'SIP',
                area: 90,
                pisos: 1,
                terminaciones: 'Estandar',
                comuna: 'Ñuñoa',
                permisos: 'Idea',
                solicitaVisita
            });
            expect(d0.html.toLowerCase()).toContain('primera visita exploratoria en terreno');
            expect(d0.html).not.toMatch(FORBIDDEN_OVERPROMISE);
        }

        const sportD0 = sportsEngine.buildSportsEmailData({
            vertical: 'deportivo',
            tipoDeportivo: 'Multicancha',
            alcanceObra: 'RenovacionExistente',
            estandarDeportivo: 'Hormigon_Acrilico',
            mandante: 'Club_Inversionista',
            area: 600,
            comuna: 'Maipú',
            nombre: 'Club Prueba',
            email: 'club@cliente.cl',
            telefono: '56912345678',
            permisos: 'Idea'
        });
        expect(sportD0.html.toLowerCase()).toContain('primera visita exploratoria en terreno');
        expect(sportD0.html).not.toMatch(FORBIDDEN_OVERPROMISE);
    });

    test('T038.13: Leads comparativa-contrato (Brevo) se excluyen con MANAGED_BY_BREVO y evitan doble envío Zoho', async () => {
        const { consolidateAndClassifyLeads } = require('../api/_emailNurturing');
        const now = Date.now();
        const age6Days = now - 6 * 24 * 60 * 60 * 1000;
        const records = [
            {
                key: 'lead:email:brevo-only@cliente.cl',
                data: {
                    name: 'Lead Brevo',
                    email: 'brevo-only@cliente.cl',
                    guia: 'comparativa-contrato',
                    estado: 'LEAD_COMPARATIVA_CONTRATO',
                    segmento: 'BREVO_COMPARATIVA_CONTRATO',
                    nurturingProvider: 'brevo',
                    createdAt: age6Days,
                    updatedAt: age6Days
                }
            }
        ];

        const classified = consolidateAndClassifyLeads(records, new Map(), new Map(), now);
        expect(classified.candidates).toEqual([]);
        expect(classified.skipped).toEqual([
            { email: 'brevo-only@cliente.cl', reason: 'MANAGED_BY_BREVO' }
        ]);
    });
});

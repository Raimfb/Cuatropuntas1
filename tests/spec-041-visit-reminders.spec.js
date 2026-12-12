/**
 * tests/spec-041-visit-reminders.spec.js
 * Suite de la Spec 041: plantillas, comandos, confirmación/corrección/reagenda,
 * recordatorio H-24, corte 19:30/H-4, sin teléfono, fallos Cal.com y cuota.
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const ROOT = path.join(__dirname, '..');
const leadsState = require('../lib/leads-state');
const metaClient = require('../lib/meta-client');
const notifications = require('../lib/visit-notifications');
const visitFlow = require('../lib/visit-flow');
const reminders = require('../lib/visit-reminders');
const { normalizeVisitCommand, cutoffFor } = { ...require('../lib/visit-utils'), ...require('../lib/visit-reminders') };
const whatsappHandler = require('../api/webhooks/whatsapp');
const calcomHandler = require('../api/webhooks/calcom');
const cronHandler = require('../api/cron-visits');

const PHONE = '56911112222';
const ORIGINAL_ENV = {
    WHATSAPP_TOKEN: process.env.WHATSAPP_TOKEN,
    ZOHO_USER: process.env.ZOHO_USER,
    ZOHO_PASS: process.env.ZOHO_PASS,
    VISIT_ALERT_EMAIL: process.env.VISIT_ALERT_EMAIL,
    CRON_SECRET: process.env.CRON_SECRET,
    CALCOM_API_KEY: process.env.CALCOM_API_KEY,
    KV_REST_API_URL: process.env.KV_REST_API_URL,
    KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN
};

function restoreEnv() {
    for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
}

function setTestEnv() {
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.ZOHO_USER = 'qa@cuatropuntas.test';
    process.env.ZOHO_PASS = 'qa_pass';
    process.env.VISIT_ALERT_EMAIL = 'admin@cuatropuntas.test';
    process.env.CRON_SECRET = 'test_cron_secret';
}

function mockMailer() {
    const mails = [];
    const original = nodemailer.createTransport;
    nodemailer.createTransport = () => ({
        sendMail: async (mail) => {
            mails.push(mail);
            return { messageId: `mock_${mails.length}` };
        }
    });
    return { mails, restore: () => { nodemailer.createTransport = original; } };
}

function makeLead(overrides = {}) {
    const now = Date.now();
    leadsState.setLeadState(PHONE, {
        name: 'María Soto',
        email: 'maria@example.com',
        estado: 'VISITA_AGENDADA',
        bookingId: 'bk_spec041',
        bookingTitle: 'Visita Técnica',
        bookingStartISO: new Date(now + 23 * 60 * 60 * 1000).toISOString(),
        bookingEndISO: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
        bookingLocation: 'Av. Los Trapenses 1234',
        comunaHuman: 'Lo Barnechea',
        tipo: 'Casa Nueva',
        sistemaComercial: 'Acero Galvanizado',
        areaNum: 100,
        minUF: 1900,
        maxUF: 2100,
        ...overrides
    });
    return leadsState.getLeadState(PHONE);
}

function whatsappBody(from, messageObj) {
    return {
        object: 'whatsapp_business_account',
        entry: [{
            changes: [{
                value: {
                    metadata: { phone_number_id: '1243578125508024' },
                    contacts: [{ wa_id: from, profile: { name: 'María' } }],
                    messages: [messageObj]
                }
            }]
        }]
    };
}

async function invokeWhatsApp(from, messageObj) {
    const res = {
        statusCode: 200,
        setHeader: () => {},
        status(code) { this.statusCode = code; return this; },
        send() { return this; },
        json() { return this; },
        end() { return this; }
    };
    await whatsappHandler({ method: 'POST', headers: { 'x-forwarded-for': '127.0.0.1' }, body: whatsappBody(from, messageObj) }, res);
    return res;
}

async function invokeCron({ method = 'POST', query = {}, auth } = {}) {
    const res = {
        statusCode: 200,
        body: null,
        setHeader: () => {},
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        send(payload) { this.body = payload; return this; },
        end() { return this; }
    };
    await cronHandler({
        method,
        query,
        headers: auth ? { authorization: `Bearer ${auth}` } : {}
    }, res);
    return res;
}

function whatsappLinkTexts(html) {
    return [...html.matchAll(/href="([^"]+)"/g)]
        .map((match) => match[1])
        .filter((href) => href.startsWith('https://wa.me/'))
        .map((href) => new URL(href).searchParams.get('text'));
}

test.describe('Spec 041 — Recordatorio, confirmación y anulación de visitas', () => {
    test.beforeEach(() => {
        setTestEnv();
        leadsState.resetStateStore();
        metaClient.clearSentMessages();
    });

    test.afterAll(() => restoreEnv());

    test('T01: sendWhatsAppTemplate envía type=template, 3 parámetros y rechaza plantillas no permitidas', async () => {
        const ok = await metaClient.sendWhatsAppTemplate({
            to: '+56 9 1111 2222',
            templateName: 'confirmacion_visita_tecnica',
            bodyParams: ['María', 'martes 8 de diciembre a las 10:00', 'Los Trapenses 1234\nLo Barnechea']
        });
        expect(ok.success).toBe(true);
        expect(ok.mocked).toBe(true);
        const record = metaClient.getSentMessages().at(-1);
        expect(record.type).toBe('template');
        expect(record.to).toBe('56911112222');
        expect(record.languageCode).toBe('es');
        expect(record.bodyParams).toHaveLength(3);
        expect(record.bodyParams[2]).not.toContain('\n');

        const rejected = await metaClient.sendWhatsAppTemplate({ to: PHONE, templateName: 'otra_plantilla', bodyParams: [] });
        expect(rejected.success).toBe(false);
        expect(rejected.error).toBe('TEMPLATE_NOT_ALLOWED');

        const originalFetch = global.fetch;
        const originalToken = process.env.WHATSAPP_TOKEN;
        let captured = null;
        global.fetch = async (url, options) => {
            captured = { url, options, body: JSON.parse(options.body) };
            return { ok: true, json: async () => ({ messages: [{ id: 'wamid.1' }] }) };
        };
        process.env.WHATSAPP_TOKEN = 'test_token';
        try {
            const sent = await metaClient.sendWhatsAppTemplate({
                to: PHONE,
                templateName: 'visita_anulada_sin_confirmacion',
                bodyParams: ['María', 'martes 8 de diciembre', 'https://cal.com/x']
            });
            expect(sent.success).toBe(true);
            expect(captured.body.type).toBe('template');
            expect(captured.body.template.name).toBe('visita_anulada_sin_confirmacion');
            expect(captured.body.template.components[0].parameters).toHaveLength(3);
        } finally {
            global.fetch = originalFetch;
            if (originalToken === undefined) delete process.env.WHATSAPP_TOKEN;
            else process.env.WHATSAPP_TOKEN = originalToken;
        }
    });

    test('T02: comandos canónicos, alias con tildes y guarda numérica con awaitingConfirmation', () => {
        expect(normalizeVisitCommand('CONFIRMAR_VISITA')).toBe('CONFIRMAR_VISITA');
        expect(normalizeVisitCommand('Confirmar visita!')).toBe('CONFIRMAR_VISITA');
        expect(normalizeVisitCommand('Corregir datos')).toBe('CORREGIR_DATOS');
        expect(normalizeVisitCommand('REAGENDAR')).toBe('REAGENDAR');
        expect(normalizeVisitCommand('1', {})).toBeNull();
        expect(normalizeVisitCommand('1', { awaitingConfirmation: true })).toBe('CONFIRMAR_VISITA');
        expect(normalizeVisitCommand('2', { awaitingConfirmation: true })).toBe('CORREGIR_DATOS');
        expect(normalizeVisitCommand('3', { awaitingConfirmation: true })).toBe('REAGENDAR');
        expect(normalizeVisitCommand('texto cualquiera', { awaitingConfirmation: true })).toBeNull();
    });

    test('T03: Confirmar visita marca VISITA_CONFIRMADA, responde con el Director y envía correo con 3 botones', async () => {
        makeLead({ name: 'María <b>Soto</b>' });
        const mailer = mockMailer();
        try {
            const res = await invokeWhatsApp(PHONE, {
                from: PHONE,
                type: 'button',
                button: { payload: 'CONFIRMAR_VISITA', text: 'Confirmar visita' }
            });
            expect(res.statusCode).toBe(200);

            const lead = leadsState.getLeadState(PHONE);
            expect(lead.estado).toBe('VISITA_CONFIRMADA');
            expect(lead.visitConfirmedVia).toBe('button');
            expect(lead.visitConfirmationNotifiedAt).toBeTruthy();

            const texts = metaClient.getSentMessages().map((message) => message.text);
            expect(texts.some((text) => text.includes('+56 9 7909 2027'))).toBe(true);
            expect(texts.some((text) => text.includes('Raimundo'))).toBe(true);
            expect(texts.some((text) => text.includes('acceso al lugar'))).toBe(true);
            expect(texts.some((text) => /Director Técnico/i.test(text))).toBe(false);
            expect(texts.some((text) => /avisaremos cuando esté cerca/i.test(text))).toBe(true);

            expect(mailer.mails).toHaveLength(1);
            const mail = mailer.mails[0];
            expect(mail.to).toBe('admin@cuatropuntas.test');
            expect(mail.subject).toContain('Visita CONFIRMADA');
            const links = whatsappLinkTexts(mail.html);
            expect(links).toHaveLength(2);
            expect(links[0]).toContain('Raimundo');
            expect(links[1]).toContain('15 a 20 minutos');
            expect(mail.html).toContain('google.com/maps/search');
            expect(mail.html).toContain('&lt;b&gt;Soto&lt;/b&gt;');

            await invokeWhatsApp(PHONE, {
                from: PHONE,
                type: 'button',
                button: { payload: 'CONFIRMAR_VISITA' }
            });
            expect(mailer.mails).toHaveLength(1);
        } finally {
            mailer.restore();
        }
    });

    test('T04: Corregir datos pide el dato, lo registra y notifica ambos correos sin tocar Cal.com', async () => {
        makeLead();
        const mailer = mockMailer();
        try {
            await invokeWhatsApp(PHONE, {
                from: PHONE,
                type: 'interactive',
                interactive: { type: 'button_reply', button_reply: { id: 'CORREGIR_DATOS', title: 'Corregir datos' } }
            });
            expect(leadsState.getLeadState(PHONE).awaitingVisitCorrection).toBe(true);
            expect(mailer.mails).toHaveLength(1);
            expect(mailer.mails[0].subject).toContain('Corrección solicitada');

            await invokeWhatsApp(PHONE, {
                from: PHONE,
                type: 'text',
                text: { body: 'La dirección correcta es <b>Los Aromos 456</b>' }
            });
            const lead = leadsState.getLeadState(PHONE);
            expect(lead.awaitingVisitCorrection).toBe(false);
            expect(lead.visitCorrectionText).toContain('Los Aromos 456');
            expect(mailer.mails).toHaveLength(2);
            expect(mailer.mails[1].subject).toContain('Corrección recibida');
            expect(mailer.mails[1].html).toContain('&lt;b&gt;Los Aromos 456&lt;/b&gt;');
        } finally {
            mailer.restore();
        }
    });

    test('T05: Reagendar entrega el enlace con rescheduleUid y notifica', async () => {
        makeLead({ bookingId: 'bk_reschedule_041' });
        const mailer = mockMailer();
        try {
            await invokeWhatsApp(PHONE, {
                from: PHONE,
                type: 'button',
                button: { text: 'Reagendar' }
            });
            const lead = leadsState.getLeadState(PHONE);
            expect(lead.visitRescheduleRequestedAt).toBeTruthy();
            const texts = metaClient.getSentMessages().map((message) => message.text);
            expect(texts.some((text) => text.includes('rescheduleUid=bk_reschedule_041'))).toBe(true);
            expect(mailer.mails[0].subject).toContain('Reagendamiento solicitado');
        } finally {
            mailer.restore();
        }
    });

    test('T06: cron exige CRON_SECRET, rechaza métodos y acepta force=1 y force=true', async () => {
        const originalSecret = process.env.CRON_SECRET;
        const originalFetch = global.fetch;
        try {
            delete process.env.CRON_SECRET;
            expect((await invokeCron()).statusCode).toBe(503);

            process.env.CRON_SECRET = 'test_cron_secret';
            expect((await invokeCron({ auth: 'incorrecto' })).statusCode).toBe(401);
            expect((await invokeCron({ method: 'PUT', auth: 'test_cron_secret' })).statusCode).toBe(405);

            process.env.CALCOM_API_KEY = 'test_calcom_key';
            global.fetch = async () => ({ ok: true, json: async () => ({ data: [], pagination: { nextCursor: null } }) });
            const one = await invokeCron({ auth: 'test_cron_secret', query: { force: '1' } });
            const truthy = await invokeCron({ auth: 'test_cron_secret', query: { force: 'true' } });
            expect(one.statusCode).toBe(200);
            expect(truthy.statusCode).toBe(200);
            expect(one.body.success).toBe(true);
        } finally {
            process.env.CRON_SECRET = originalSecret;
            if (ORIGINAL_ENV.CALCOM_API_KEY === undefined) delete process.env.CALCOM_API_KEY;
            else process.env.CALCOM_API_KEY = ORIGINAL_ENV.CALCOM_API_KEY;
            global.fetch = originalFetch;
        }
    });

    test('T07: H-24 envía una sola plantilla por reserva y es idempotente', async () => {
        makeLead();
        const templates = [];
        const emails = [];
        const deps = {
            calcom: { listUpcoming: async () => ({ ok: true, data: [] }) },
            metaClient: { sendWhatsAppTemplate: async (payload) => { templates.push(payload); return { success: true }; } },
            notifications: { sendVisitEmail: async (kind) => { emails.push(kind); return { success: true }; } }
        };
        const first = await reminders.runVisitReminderCycle({ force: true, deps, config: { calcomKey: 'k' } });
        expect(first.reminders).toHaveLength(1);
        expect(templates).toHaveLength(1);
        expect(templates[0].templateName).toBe('confirmacion_visita_tecnica');
        expect(templates[0].bodyParams).toHaveLength(3);
        expect(leadsState.getLeadState(PHONE).awaitingConfirmation).toBe(true);
        expect(leadsState.getLeadState(PHONE).visitReminder24SentAt).toBeTruthy();

        const second = await reminders.runVisitReminderCycle({ force: true, deps, config: { calcomKey: 'k' } });
        expect(second.reminders).toHaveLength(0);
        expect(templates).toHaveLength(1);
        expect(emails).toHaveLength(0);
    });

    test('T08: corte 19:30 para visitas AM y H-4 para visitas PM; antes del corte solo recuerda', async () => {
        const startAM = '2026-12-12T13:00:00.000Z'; // 10:00 America/Santiago
        const cutoffAM = cutoffFor(startAM);
        expect(cutoffAM.toISOString()).toBe('2026-12-11T22:30:00.000Z');

        makeLead({ bookingStartISO: startAM, bookingId: 'bk_am' });
        const cancelCalls = [];
        const templates = [];
        const emails = [];
        const deps = {
            calcom: {
                listUpcoming: async () => ({ ok: true, data: [] }),
                cancel: async (id, reason) => { cancelCalls.push({ id, reason }); return { ok: true }; }
            },
            metaClient: { sendWhatsAppTemplate: async (payload) => { templates.push(payload); return { success: true }; } },
            notifications: { sendVisitEmail: async (kind) => { emails.push(kind); return { success: true }; } }
        };

        const result = await reminders.runVisitReminderCycle({
            now: cutoffAM.getTime(),
            force: true,
            deps,
            config: { calcomKey: 'k', templateConfirm: 'confirmacion_visita_tecnica', templateCancel: 'visita_anulada_sin_confirmacion' }
        });
        expect(result.cancellations).toHaveLength(1);
        expect(cancelCalls).toHaveLength(1);
        expect(cancelCalls[0].reason).toContain('corte');
        expect(templates.map((t) => t.templateName)).toContain('visita_anulada_sin_confirmacion');
        expect(templates.map((t) => t.templateName)).not.toContain('confirmacion_visita_tecnica');
        expect(emails).toContain('auto_cancelled_admin');
        expect(leadsState.getLeadState(PHONE).estado).toBe('VISITA_ANULADA');
        expect(leadsState.getLeadState(PHONE).visitAutoCancelledAt).toBeTruthy();

        leadsState.resetStateStore();
        makeLead({ bookingStartISO: '2026-12-12T18:00:00.000Z', bookingId: 'bk_pm' }); // 15:00 local
        const cutoffPM = cutoffFor('2026-12-12T18:00:00.000Z');
        expect(cutoffPM.toISOString()).toBe('2026-12-12T14:00:00.000Z');
        const pm = await reminders.runVisitReminderCycle({
            now: cutoffPM.getTime(), force: true, deps, config: { calcomKey: 'k' }
        });
        expect(pm.cancellations).toHaveLength(1);

        leadsState.resetStateStore();
        makeLead({ bookingStartISO: startAM, bookingId: 'bk_am_early' });
        const before = await reminders.runVisitReminderCycle({
            now: cutoffAM.getTime() - 60 * 60 * 1000,
            force: true,
            deps,
            config: { calcomKey: 'k' }
        });
        expect(before.reminders).toHaveLength(1);
        expect(before.cancellations).toHaveLength(0);
    });

    test('T09: lead sin teléfono nunca se anula; solo alerta manual', async () => {
        const email = 'sin-telefono@example.com';
        leadsState.setEmailLeadState(email, {
            name: 'Sin Teléfono',
            email,
            estado: 'VISITA_AGENDADA',
            bookingId: 'bk_email',
            bookingStartISO: '2026-12-12T13:00:00.000Z',
            bookingLocation: 'Av. Los Aromos 456',
            comunaHuman: 'Puente Alto'
        });
        const cancelCalls = [];
        const templates = [];
        const emails = [];
        const deps = {
            calcom: {
                listUpcoming: async () => ({ ok: true, data: [] }),
                cancel: async (...args) => { cancelCalls.push(args); return { ok: true }; }
            },
            metaClient: { sendWhatsAppTemplate: async (payload) => { templates.push(payload); return { success: true }; } },
            notifications: { sendVisitEmail: async (kind) => { emails.push(kind); return { success: true }; } }
        };

        const result = await reminders.runVisitReminderCycle({
            now: cutoffFor('2026-12-12T13:00:00.000Z').getTime(),
            force: true,
            deps,
            config: { calcomKey: 'k' }
        });
        expect(result.cancellations).toHaveLength(0);
        expect(cancelCalls).toHaveLength(0);
        expect(templates).toHaveLength(0);
        expect(emails).toContain('manual_followup_admin');
        const lead = leadsState.findLeadByPhoneOrEmail(email);
        expect(lead.visitManualFollowUpRequired).toBe(true);
        expect(lead.estado).toBe('VISITA_AGENDADA');
    });

    test('T10: Cal.com caído usa el estado persistido y reporta degraded; sin fuentes responde NO_SOURCES', async () => {
        makeLead();
        const templates = [];
        const deps = {
            calcom: { listUpcoming: async () => ({ ok: false, error: 'HTTP_500' }) },
            metaClient: { sendWhatsAppTemplate: async (payload) => { templates.push(payload); return { success: true }; } },
            notifications: { sendVisitEmail: async () => ({ success: true }) }
        };
        const result = await reminders.runVisitReminderCycle({ force: true, deps, config: { calcomKey: 'k' } });
        expect(result.success).toBe(true);
        expect(result.degraded).toBe(true);
        expect(templates).toHaveLength(1);

        leadsState.resetStateStore();
        const empty = await reminders.runVisitReminderCycle({ force: true, deps, config: { calcomKey: 'k' } });
        expect(empty.success).toBe(false);
        expect(empty.code).toBe('NO_SOURCES');
    });

    test('T11: contrato Cal.com (versiones, query y cancelación)', async () => {
        const originalFetch = global.fetch;
        const requests = [];
        global.fetch = async (url, options) => {
            requests.push({ url, options });
            if (url.includes('/cancel')) {
                return { ok: true, json: async () => ({ status: 'success' }) };
            }
            return { ok: true, json: async () => ({ data: [], pagination: { nextCursor: null } }) };
        };
        try {
            const list = await reminders.listUpcomingBookings({
                now: Date.parse('2026-12-12T12:00:00.000Z'),
                config: { calcomKey: 'k', bookingsVersion: '2026-05-01', cancelVersion: '2026-02-25' }
            });
            expect(list.ok).toBe(true);
            expect(requests[0].url).toContain('status=upcoming');
            expect(requests[0].url).toContain('afterStart=');
            expect(requests[0].url).toContain('beforeEnd=');
            expect(requests[0].options.headers['cal-api-version']).toBe('2026-05-01');

            const cancel = await reminders.cancelBooking('bk_contract', 'motivo', {
                config: { calcomKey: 'k', cancelVersion: '2026-02-25' }
            });
            expect(cancel.ok).toBe(true);
            const cancelRequest = requests.find((request) => request.url.includes('/bookings/bk_contract/cancel'));
            expect(cancelRequest.options.method).toBe('POST');
            expect(cancelRequest.options.headers['cal-api-version']).toBe('2026-02-25');
            expect(JSON.parse(cancelRequest.options.body).cancellationReason).toBe('motivo');
        } finally {
            global.fetch = originalFetch;
        }
    });

    test('T12: ventana horaria, force y cuota estricta de 11/12 funciones con workflow', async () => {
        const outside = await reminders.runVisitReminderCycle({
            now: Date.parse('2026-12-12T23:30:00.000Z'), // 20:30 America/Santiago
            force: false,
            deps: { calcom: { listUpcoming: async () => ({ ok: true, data: [] }) } }
        });
        expect(outside.skippedReason).toBe('outside_window');

        const forced = await reminders.runVisitReminderCycle({
            now: Date.parse('2026-12-12T23:30:00.000Z'),
            force: true,
            deps: { calcom: { listUpcoming: async () => ({ ok: true, data: [] }) } }
        });
        expect(forced.success).toBe(true);
        expect(forced.window).toBe('forced');

        const apiDir = path.join(ROOT, 'api');
        const countFunctions = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) return total + countFunctions(full);
            return total + (entry.name.endsWith('.js') && !entry.name.startsWith('_') ? 1 : 0);
        }, 0);
        expect(countFunctions(apiDir)).toBe(11);

        const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'visit-reminders.yml'), 'utf8');
        expect(workflow).toContain("cron: '*/30 * * * *'");
        expect(workflow).toContain('secrets.CRON_SECRET');
        expect(workflow).toContain('/api/cron-visits');
    });

    test('T13: webhook Cal.com sincroniza cancelación y reagendamiento', async () => {
        makeLead({ bookingId: 'bk_cal_webhook' });
        const makeRes = () => ({
            statusCode: 200,
            body: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { this.body = payload; return this; },
            send() { return this; }
        });

        const cancelledRes = makeRes();
        await calcomHandler({
            method: 'POST',
            body: { triggerEvent: 'BOOKING_CANCELLED', payload: { uid: 'bk_cal_webhook' } }
        }, cancelledRes);
        expect(cancelledRes.statusCode).toBe(200);
        expect(leadsState.getLeadState(PHONE).estado).toBe('VISITA_ANULADA');
        expect(leadsState.getLeadState(PHONE).bookingStatus).toBe('cancelled');

        leadsState.updateLeadState(PHONE, 'VISITA_AGENDADA', { bookingId: 'bk_cal_webhook', bookingStatus: 'accepted' });
        const rescheduledRes = makeRes();
        await calcomHandler({
            method: 'POST',
            body: {
                triggerEvent: 'BOOKING_RESCHEDULED',
                payload: {
                    uid: 'bk_cal_new',
                    title: 'Visita Técnica',
                    startTime: '2026-12-20T13:00:00.000Z',
                    endTime: '2026-12-20T14:00:00.000Z',
                    location: 'Av. Nueva 789',
                    attendees: [{ name: 'María Soto', email: 'maria@example.com', phoneNumber: PHONE, timeZone: 'America/Santiago' }]
                }
            }
        }, rescheduledRes);
        expect(rescheduledRes.statusCode).toBe(200);
        const rescheduled = leadsState.getLeadState(PHONE);
        expect(rescheduled.estado).toBe('VISITA_AGENDADA');
        expect(rescheduled.bookingId).toBe('bk_cal_new');
        expect(rescheduled.bookingStartISO).toBe('2026-12-20T13:00:00.000Z');
        expect(rescheduled.bookingLocation).toBe('Av. Nueva 789');
        expect(rescheduled.visitConfirmedAt).toBeNull();
    });

    test('T14: cold-start serverless preserva bookingId, bookingStartISO y datos al enviar H-24', async () => {
        leadsState.resetStateStore();
        const startISO = '2026-12-08T00:30:00.000Z';
        const now = new Date('2026-12-07T02:00:00.000Z').getTime(); // 22.5h antes
        const remoteLead = {
            phone: PHONE,
            name: 'Raimundo Prueba',
            email: 'prueba@cuatropuntas.com',
            estado: 'VISITA_AGENDADA',
            bookingId: 'bk_cold_start_01',
            bookingStartISO: startISO,
            bookingEndISO: '2026-12-08T01:30:00.000Z',
            bookingLocation: 'Av. Apoquindo 4700, Las Condes',
            bookingStatus: 'accepted'
        };
        const coldState = {
            ...leadsState,
            scanAllLeadRecords: async () => [{ key: `lead:${PHONE}`, data: { ...remoteLead } }]
        };
        const deps = {
            leadsState: coldState,
            calcom: {
                listUpcoming: async () => ({
                    ok: true,
                    data: [{
                        uid: 'bk_cold_start_01',
                        start: startISO,
                        end: '2026-12-08T01:30:00.000Z',
                        status: 'accepted',
                        location: 'Av. Apoquindo 4700, Las Condes',
                        attendees: [{ name: 'Raimundo Prueba', email: 'prueba@cuatropuntas.com', phoneNumber: `+${PHONE}`, timeZone: 'America/Santiago' }]
                    }]
                })
            },
            metaClient: { sendWhatsAppTemplate: async () => ({ success: true }) },
            notifications: { sendVisitEmail: async () => ({ success: true }) }
        };

        const result = await reminders.runVisitReminderCycle({
            now,
            force: true,
            deps,
            config: { calcomKey: 'k' }
        });
        expect(result.reminders).toHaveLength(1);
        const persisted = leadsState.getLeadState(PHONE);
        expect(persisted).toBeTruthy();
        expect(persisted.bookingId).toBe('bk_cold_start_01');
        expect(persisted.bookingStartISO).toBe(startISO);
        expect(persisted.bookingLocation).toBe('Av. Apoquindo 4700, Las Condes');
        expect(persisted.name).toBe('Raimundo Prueba');
        expect(persisted.email).toBe('prueba@cuatropuntas.com');
        expect(persisted.awaitingConfirmation).toBe(true);
        expect(persisted.visitReminder24SentAt).toBe(now);
    });

    test('T15: BOOKING_CANCELLED tras auto-anulación preserva visitAutoCancelledAt, timestamps y razón', async () => {
        const autoReason = 'Anulación automática: visita no confirmada antes del corte (Spec 041)';
        const ts = 1796612550000;
        makeLead({
            estado: 'VISITA_ANULADA',
            bookingId: 'bk_auto_race',
            bookingStatus: 'cancelled',
            visitAutoCancelledAt: ts,
            visitCancellationTemplateSentAt: ts + 100,
            visitCancellationNotifiedAt: ts + 200,
            visitCancellationReason: autoReason
        });
        const res = {
            statusCode: 200,
            body: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { this.body = payload; return this; },
            send() { return this; }
        };
        await calcomHandler({
            method: 'POST',
            body: { triggerEvent: 'BOOKING_CANCELLED', payload: { uid: 'bk_auto_race' } }
        }, res);
        expect(res.statusCode).toBe(200);
        const lead = leadsState.getLeadState(PHONE);
        expect(lead.estado).toBe('VISITA_ANULADA');
        expect(lead.bookingStatus).toBe('cancelled');
        expect(lead.visitAutoCancelledAt).toBe(ts);
        expect(lead.visitCancellationTemplateSentAt).toBe(ts + 100);
        expect(lead.visitCancellationNotifiedAt).toBe(ts + 200);
        expect(lead.visitCancellationReason).toBe(autoReason);
    });

    test('T16: lead con visitSkipAutoCancel=true nunca se auto-anula tras el corte sin afectar leads normales', async () => {
        makeLead({
            bookingStartISO: '2026-12-12T15:00:00.000Z',
            visitSkipAutoCancel: true,
            visitReminder24SentAt: Date.now()
        });
        const cancelCalls = [];
        const templates = [];
        const emails = [];
        const deps = {
            calcom: {
                listUpcoming: async () => ({ ok: true, data: [] }),
                cancel: async (...args) => { cancelCalls.push(args); return { ok: true }; }
            },
            metaClient: { sendWhatsAppTemplate: async (payload) => { templates.push(payload); return { success: true }; } },
            notifications: { sendVisitEmail: async (kind) => { emails.push(kind); return { success: true }; } }
        };

        const result = await reminders.runVisitReminderCycle({
            now: Date.parse('2026-12-12T12:00:00.000Z'), // 09:00 Santiago (pasado corte de 08:00)
            force: true,
            deps,
            config: { calcomKey: 'k' }
        });

        expect(result.cancellations).toHaveLength(0);
        expect(cancelCalls).toHaveLength(0);
        expect(templates).toHaveLength(0);
        expect(emails).toHaveLength(0);
        expect(result.skipped).toContainEqual({ reason: 'autocancel_exempt', count: 1 });
        expect(leadsState.getLeadState(PHONE).estado).toBe('VISITA_AGENDADA');
    });
});

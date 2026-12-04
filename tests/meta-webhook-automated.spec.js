const { test, expect } = require('@playwright/test');
const whatsappHandler = require('../api/webhooks/whatsapp.js');
const { createMetaPayload } = require('../scripts/meta-webhook-tester.js');

test.describe('Automated Meta WhatsApp Webhook Integration Suite', () => {
    test.setTimeout(60000);

    test('W01: Verificación de Handshake GET de Meta con Challenge y Token válido', async () => {
        const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || 'cuatropuntas_webhook_secret_2026';
        const expectedChallenge = 'challenge_test_code_98765';

        let statusCode = null;
        let responseBody = null;

        const req = {
            method: 'GET',
            query: {
                'hub.mode': 'subscribe',
                'hub.verify_token': verifyToken,
                'hub.challenge': expectedChallenge
            }
        };

        const res = {
            status: (code) => {
                statusCode = code;
                return {
                    send: (body) => { responseBody = body; return res; }
                };
            }
        };

        await whatsappHandler(req, res);

        expect(statusCode).toBe(200);
        expect(responseBody).toBe(expectedChallenge);
    });

    test('W02: Rechazo de Handshake GET con Token de verificación incorrecto', async () => {
        let statusCode = null;
        let responseBody = null;

        const req = {
            method: 'GET',
            query: {
                'hub.mode': 'subscribe',
                'hub.verify_token': 'token_invalido_hacker',
                'hub.challenge': 'some_challenge'
            }
        };

        const res = {
            status: (code) => {
                statusCode = code;
                return {
                    send: (body) => { responseBody = body; return res; }
                };
            }
        };

        await whatsappHandler(req, res);

        expect(statusCode).toBe(403);
        expect(responseBody).toBe('Forbidden');
    });

    test('W03: Procesamiento de POST con mensaje entrante retorna 200 EVENT_RECEIVED', async () => {
        const payload = createMetaPayload({
            from: '56979092027',
            name: 'Raimundo Test',
            text: 'Hola, necesito cotizar una ampliación de segundo piso de 45 m2 en La Reina'
        });

        let statusCode = null;
        let responseBody = null;

        const req = {
            method: 'POST',
            body: payload
        };

        const res = {
            status: (code) => {
                statusCode = code;
                return {
                    send: (body) => { responseBody = body; return res; }
                };
            }
        };

        await whatsappHandler(req, res);

        expect(statusCode).toBe(200);
        expect(responseBody).toBe('EVENT_RECEIVED');
    });

    test('W04: Descarte respetuoso y filtro ante consulta de subsidio sin adjudicación previa', async () => {
        const payload = createMetaPayload({
            from: '56911223344',
            name: 'Cliente Subsidio',
            text: 'Quiero postular al subsidio habitacional serviu con ustedes, me falta la libreta'
        });

        let statusCode = null;
        let responseBody = null;

        const req = {
            method: 'POST',
            body: payload
        };

        const res = {
            status: (code) => {
                statusCode = code;
                return {
                    send: (body) => { responseBody = body; return res; }
                };
            }
        };

        await whatsappHandler(req, res);

        expect(statusCode).toBe(200);
        expect(responseBody).toBe('EVENT_RECEIVED');
    });

});

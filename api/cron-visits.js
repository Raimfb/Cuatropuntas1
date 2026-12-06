/**
 * api/cron-visits.js
 * Endpoint único de la Spec 041 para recordatorios H-24 y anulación por corte.
 * Autenticación: Authorization: Bearer <CRON_SECRET>.
 */

const crypto = require('crypto');
const { runVisitReminderCycle } = require('../lib/visit-reminders');

function safeEqual(a, b) {
    const left = Buffer.from(String(a || ''));
    const right = Buffer.from(String(b || ''));
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
}

function getBearerToken(req) {
    const headers = (req && req.headers) || {};
    const auth = headers.authorization || headers.Authorization || '';
    const match = String(auth).match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : '';
}

module.exports = async (req, res) => {
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    res.setHeader('Cache-Control', 'no-store');

    const secret = String(process.env.CRON_SECRET || '').trim();
    if (!secret) {
        return res.status(503).json({ success: false, error: 'CRON_SECRET_NOT_CONFIGURED' });
    }
    if (!safeEqual(secret, getBearerToken(req))) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const query = req.query || {};
    const force = ['1', 'true'].includes(String(query.force || '').toLowerCase());

    try {
        const result = await runVisitReminderCycle({ force });
        if (result.success === false && result.code === 'NO_SOURCES') {
            return res.status(503).json(result);
        }
        return res.status(200).json(result);
    } catch (error) {
        console.error('❌ [CRON VISITS] Error no controlado:', error.message);
        return res.status(500).json({ success: false, error: 'CRON_FAILED' });
    }
};

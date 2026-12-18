/**
 * scripts/setup-drive-oauth.js
 *
 * Helper local (1 sola vez) para generar DRIVE_OAUTH_REFRESH_TOKEN con la cuenta
 * creacion.activa@gmail.com usando scope mínimo drive.file.
 *
 * REQUISITOS PREVIOS EN GOOGLE CLOUD CONSOLE (1 sola vez):
 * 1. Habilitar "Google Drive API" en un proyecto de Google Cloud.
 * 2. En "Pantalla de consentimiento de OAuth" -> Publicar app ("In Production")
 *    para que el refresh token NO caduque a los 7 días (no requiere verificación formal
 *    para uso propio; basta aceptar la pantalla de aviso una vez).
 * 3. Crear credencial "ID de cliente de OAuth" -> Tipo "Aplicación de escritorio"
 *    (Desktop App) y obtener Client ID + Client Secret.
 *
 * USO:
 *   DRIVE_OAUTH_CLIENT_ID="..." DRIVE_OAUTH_CLIENT_SECRET="..." node scripts/setup-drive-oauth.js
 *
 * Opcionalmente, pasa --write-env para guardar las 3 variables en .env.local (gitignored).
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { exec } = require('child_process');

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function openBrowser(url) {
    const cmd = process.platform === 'win32'
        ? `start "" "${url}"`
        : (process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`);
    exec(cmd, () => {});
}

function upsertEnvLocal(envPath, entries) {
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    for (const [key, val] of Object.entries(entries)) {
        const line = `${key}="${String(val).replace(/"/g, '\\"')}"`;
        const re = new RegExp(`^\\s*${key}=.*$`, 'm');
        if (re.test(content)) {
            content = content.replace(re, line);
        } else {
            if (content && !content.endsWith('\n')) content += '\n';
            content += `${line}\n`;
        }
    }
    fs.writeFileSync(envPath, content, 'utf8');
}

async function main() {
    const clientId = (process.env.DRIVE_OAUTH_CLIENT_ID || process.argv[2] || '').trim();
    const clientSecret = (process.env.DRIVE_OAUTH_CLIENT_SECRET || process.argv[3] || '').trim();
    const writeEnv = process.argv.includes('--write-env');

    if (!clientId || !clientSecret || clientId.startsWith('--') || clientSecret.startsWith('--')) {
        console.error('Uso: DRIVE_OAUTH_CLIENT_ID="..." DRIVE_OAUTH_CLIENT_SECRET="..." node scripts/setup-drive-oauth.js [--write-env]');
        process.exit(1);
    }

    const state = crypto.randomBytes(16).toString('hex');

    const server = http.createServer(async (req, res) => {
        try {
            const addr = server.address();
            if (!addr) {
                res.writeHead(204);
                res.end();
                return;
            }
            const urlObj = new URL(req.url, `http://127.0.0.1:${addr.port}`);
            if (urlObj.pathname !== '/oauth2callback') {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const err = urlObj.searchParams.get('error');
            const code = urlObj.searchParams.get('code');
            const returnedState = urlObj.searchParams.get('state');

            if (err) {
                res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(`<h3>Autorización cancelada: ${err}</h3>`);
                server.close();
                process.exit(1);
            }
            if (!code || returnedState !== state) {
                res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end('<h3>Código o state inválido.</h3>');
                server.close();
                process.exit(1);
            }

            const redirectUri = `http://127.0.0.1:${server.address().port}/oauth2callback`;
            const body = new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code'
            });
            const tokenResp = await fetch(TOKEN_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body.toString()
            });
            const data = await tokenResp.json();
            if (!tokenResp.ok || !data.refresh_token) {
                console.error('Error intercambiando código:', data);
                res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end('<h3>No se obtuvo refresh_token. Verifica que la app esté en modo In Production y vuelve a intentar.</h3>');
                server.close();
                process.exit(1);
            }

            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<h2>Listo. Ya puedes cerrar esta pestaña y volver a la terminal.</h2>');

            if (writeEnv) {
                const envPath = path.resolve(__dirname, '..', '.env.local');
                upsertEnvLocal(envPath, {
                    DRIVE_OAUTH_CLIENT_ID: clientId,
                    DRIVE_OAUTH_CLIENT_SECRET: clientSecret,
                    DRIVE_OAUTH_REFRESH_TOKEN: data.refresh_token
                });
                console.log('✅ Variables DRIVE_OAUTH_* guardadas en .env.local.');
            } else {
                console.log('\n✅ Token obtenido. Configura estas 3 variables en Vercel (Production) y .env.local:');
                console.log(`DRIVE_OAUTH_CLIENT_ID=${clientId}`);
                console.log(`DRIVE_OAUTH_CLIENT_SECRET=${clientSecret}`);
                console.log(`DRIVE_OAUTH_REFRESH_TOKEN=${data.refresh_token}\n`);
            }

            server.close();
        } catch (e) {
            console.error('Error en callback OAuth:', e.message);
            server.close();
            process.exit(1);
        }
    });

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;

    const authParams = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPE,
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'false',
        state
    });
    const fullAuthUrl = `${AUTH_URL}?${authParams.toString()}`;

    console.log('\nAbriendo navegador para autorizar con creacion.activa@gmail.com (scope drive.file)...');
    console.log('Si no se abre automáticamente, copia esta URL:\n' + fullAuthUrl + '\n');
    openBrowser(fullAuthUrl);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});

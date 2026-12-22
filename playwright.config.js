const { defineConfig } = require('@playwright/test');

// Aísla las pruebas frente a credenciales productivas heredadas del entorno local.
for (const prodVar of [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'ZOHO_PASS',
  'DRIVE_APPS_SCRIPT_URL',
  'DRIVE_APPS_SCRIPT_SECRET',
  'CALCOM_API_KEY',
]) {
  delete process.env[prodVar];
}

/**
 * Configuración Playwright del repositorio.
 *
 * Se ejecuta con un único worker porque varias suites comparten estado en disco
 * (`public/blog/posts.json`, `public/blog/index.html`, `public/sitemap.xml`,
 * `content/social/facebook-feed-history.json`). La ejecución en paralelo provoca
 * carreras entre `blog-automation` (que publica un post fixture y lo restaura) y
 * `facebook-publisher` (que lee el post más reciente), además de otras suites que
 * escriben los mismos archivos.
 */
module.exports = defineConfig({
  testDir: './tests',
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['line']],
});

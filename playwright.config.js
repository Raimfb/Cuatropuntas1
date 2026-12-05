const { defineConfig } = require('@playwright/test');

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

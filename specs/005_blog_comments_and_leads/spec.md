# Especificación de Requerimientos: 005 - Sistema de Comentarios y Captura de Leads para Email Marketing

- **Feature ID:** `005_blog_comments_and_leads`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-03`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Única Fuente de Verdad:** [`AGENTS.md`](../../AGENTS.md) y [`docs/constitution.md`](../../docs/constitution.md)
- **Specs absorbidas:** Ninguna (spec independiente sincronizada con implementación productiva)
- **Integraciones transversales:** `Spec 003` (inyección canónica en `scripts/publish-blog.js`), `Spec 009` (enlace a `/privacidad` en consentimiento de comunicaciones)
- **Suites de pruebas:** [`tests/blog-comments.spec.js`](../../tests/blog-comments.spec.js)
- **Archivos gobernados:** [`api/blog-comments.js`](../../api/blog-comments.js), [`public/blog-comments.js`](../../public/blog-comments.js), `data/blog-comments.json` (creado en runtime con `mkdirSync` en el primer POST), [`scripts/publish-blog.js`](../../scripts/publish-blog.js)

---

## Trazabilidad de Fusión y Sincronización con Producción

| Origen / Aspecto | Disposición | Detalle |
| :--- | :--- | :--- |
| **Spec 005 (Original)** | Mantenida independiente (`PENDING APPROVAL` → `IMPLEMENTED`) | Se preservan el 100% de los IDs EARS (`UB-01`..`UB-05`, `EV-01`..`EV-05`, `ST-01`..`ST-03`, `UN-01`..`UN-04`) sincronizados con el comportamiento real verificado en `api/blog-comments.js` y `public/blog-comments.js`. |
| **Filtro anti-bot (`EV-03` / `UN-02`)** | Sincronizado con código real | `api/blog-comments.js` importa `validateName` y `validateEmail` desde `api/_botGuard.js` y evalúa directamente los honeypots `website_url` y `_hp_check` en el handler (devolviendo HTTP `200` silencioso sin persistir). |
| **Arquitectura de persistencia (`EV-03` / `UN-01`)** | Clarificado para Vercel Serverless | **Google Sheets (`GOOGLE_SHEETS_WEBHOOK_URL`, timeout 3.5s)** es la persistencia durable principal de leads/consultas en producción; `data/blog-comments.json` actúa como respaldo local (efímero/de solo lectura en funciones Vercel Serverless fuera de `/tmp`). |
| **Widget GIS + Formulario Manual (`EV-01` / `EV-02`)** | Sincronizado con código real | Documenta la sesión en `localStorage` (`cuatropuntas_blog_user`), la carga condicional de Google Identity Services vía `data-google-client-id` (con fallback interactivo `#btn-google-fallback-trigger`) y el formulario manual con enlace a `/privacidad` (`Spec 009`). |

---

## 1. Resumen Ejecutivo y Propósito

Convertir la sección inferior de cada artículo del blog de Constructora Cuatropuntas SpA en un canal de interacción técnica comunitaria y captura calificada de prospectos para Email Marketing (Lead Magnet). El sistema restringe la publicación de comentarios exclusivamente a usuarios identificados mediante autenticación dual (Google Identity Services "Continuar con Google" o formulario alternativo Nombre + Email con consentimiento de comunicaciones conforme a `/privacidad`).

Cada consulta se valida y sanitiza contra XSS antes de despacharse de forma fail-safe (timeout de `3500 ms`) al webhook de Google Sheets (`GOOGLE_SHEETS_WEBHOOK_URL`, persistencia durable principal en producción) y escribirse en el respaldo JSON local (`data/blog-comments.json`, útil en entorno local/tests y consciente de la naturaleza efímera del filesystem en Vercel Serverless).

---

## 2. Requerimientos Funcionales en Notación EARS

### 2.1. Requerimientos Ubicuos (Ubiquitous Requirements)

- **UB-01 (Gating de Conversión y Acceso Exclusivo):** El sistema **deberá** exigir que todo usuario esté identificado y haya aceptado suscripción antes de habilitar la redacción y envío de comentarios en cualquier artículo del blog.
- **UB-02 (Cumplimiento de Marca y SSOT de Canales):** Todo elemento del widget y del backend **deberá** cumplir las directrices de `AGENTS.md`:
  - Cero menciones al número purgado `63482439`.
  - Alineación con los canales oficiales (`+56 9 2738 4075`, `https://cal.com/cuatropuntas.com/visita-tecnica` y `/privacidad`).
- **UB-03 (Sanitización Estricta contra XSS):** Tanto `escapeHtml()` en `api/blog-comments.js` como el renderizador de `public/blog-comments.js` **deberán** neutralizar caracteres HTML peligrosos (`&`, `<`, `>`, `"`, `'`, `/`) en nombres y comentarios antes de persistir o inyectar en el DOM.
- **UB-04 (Captura de Leads para Email Marketing y Privacidad en Respuesta):** El endpoint `POST /api/blog-comments` **deberá** despachar los datos del suscriptor (`tipo: 'Comentario Blog'`, `timestamp`, `fecha_hora_chile`, `nombre`, `email`, `auth_provider`, `post_slug`, `comentario`, `opt_in: true`, `origen: 'Blog Post Cuatropuntas'`) al webhook de Google Sheets y **deberá omitir el `email` privado** en el objeto `comment` devuelto en la respuesta HTTP `201`.
- **UB-05 (Integración Canónica en el Blog):** El compilador `scripts/publish-blog.js` **deberá** inyectar automáticamente `<div id="blog-comments-container" data-slug="${postData.slug}"></div>`, `<script src="https://accounts.google.com/gsi/client" async defer></script>` y `<script src="/blog-comments.js" defer></script>` en todo artículo generado.

### 2.2. Requerimientos Basados en Eventos (Event-Driven Requirements)

- **EV-01 (Autenticación con Google Identity Services y Fallback):** **Cuando** `window.google.accounts.id` esté disponible en el navegador, el widget **deberá** inicializar GIS con el atributo `data-google-client-id` del contenedor (usando un `client_id` placeholder en ausencia de configuración productiva), renderizar el botón oficial y decodificar el JWT ID Token (`name`, `email`, `picture`) para persistir la sesión en `localStorage` (`cuatropuntas_blog_user`). Si GIS no carga o está bloqueado, **deberá** mantener operativo el botón fallback `#btn-google-fallback-trigger` y el formulario manual.
- **EV-02 (Identificación Alternativa con Formulario Tradicional):** **Cuando** el usuario utilice `#comment-manual-auth-form` (Nombre Completo + Correo Electrónico + checkbox obligatorio con enlace a `/privacidad`), el widget **deberá** validar la completitud, guardar `{ name, email, auth_provider: 'email', picture: null }` en `localStorage` y desbloquear la caja de redacción.
- **EV-03 (Publicación de Comentario — `POST /api/blog-comments`):** **Cuando** un usuario autenticado envíe su consulta, `api/blog-comments.js` **deberá**:
  1. Verificar los honeypots `website_url` y `_hp_check` (si alguno viene poblado, responder HTTP `200` simulado sin persistir).
  2. Validar campos obligatorios (`slug`, `name`, `email`, `comment`), longitud del comentario (`10` a `1.000` caracteres recortados) y formato de `email`/`name` mediante `validateEmail` y `validateName` de `api/_botGuard.js`.
  3. Sanitizar `name` y `comment` con `escapeHtml()`.
  4. Persistir el lead en Google Sheets (`GOOGLE_SHEETS_WEBHOOK_URL`) con `AbortController` y timeout estricto de `3.500 ms` (persistencia durable principal en producción).
  5. Guardar el comentario sanitizado (con `id = crypto.randomUUID()`) en el respaldo local `data/blog-comments.json` (considerando que en Vercel Serverless el filesystem local es efímero, por lo que cualquier error de escritura se registra sin romper la respuesta).
  6. Responder HTTP `201` con `{ success: true, message, comment }` (sin `email`) para inserción reactiva inmediata en el widget.
- **EV-04 (Consulta de Comentarios — `GET /api/blog-comments?slug=[slug]`):** **Cuando** el widget se monte en un artículo (leyendo `data-slug` o infiriendo el slug desde `window.location.pathname` sin `.html`), **deberá** consultar `GET /api/blog-comments?slug=[slug]` (el backend acepta `slug` o `post_slug` y responde HTTP `400` si falta) y renderizar los comentarios filtrados ordenados con el más reciente primero.
- **EV-05 (Cierre de Sesión / Cambio de Usuario):** **Cuando** el usuario pulse `#btn-logout-user` ("Cambiar usuario"), el widget **deberá** eliminar `cuatropuntas_blog_user` de `localStorage` y regresar al estado de invitación/bloqueado.

### 2.3. Requerimientos de Estado (State-Driven Requirements)

- **ST-01 (Estado Bloqueado / Invitación a Suscribirse):** **Mientras** no exista sesión en `localStorage`, el widget **deberá** mostrar la caja de invitación (*"Únete a la conversación técnica..."*), el contenedor GIS (`#blog-comments-google-auth`) y el formulario manual con consentimiento hacia `/privacidad`.
- **ST-02 (Estado Activo de Redacción):** **Mientras** exista sesión válida, el widget **deberá** mostrar la ficha de usuario (`#authenticated-user-badge` con avatar o inicial en círculo `bg-secondary`, nombre, badge `"Suscrito"` y email), el honeypot oculto `input[name="website_url"]`, el textarea `10..1000` con contador dinámico (`#comment-char-counter`) y el botón `"Publicar Consulta Técnica"`. Los comentarios cuyo autor incluya `"cuatropuntas"` o tengan `auth_provider === 'official'` mostrarán el badge `"Equipo Técnico Cuatropuntas"`.
- **ST-03 (Estado de Envío en Progreso):** **Mientras** la petición `POST /api/blog-comments` esté en vuelo, el widget **deberá** deshabilitar `#btn-submit-comment` y mostrar el indicador `"Publicando..."`.

### 2.4. Requerimientos No Deseados y Fallbacks (Unwanted Behavior / Fail-Safe)

- **UN-01 (Fallo, Ausencia o Timeout en Google Sheets):** **Si** `GOOGLE_SHEETS_WEBHOOK_URL` no está definida, devuelve error HTTP o excede `3.500 ms`, `persistCommentLeadToGoogleSheets()` **deberá** capturar el fallo, registrar la advertencia en consola y permitir que el endpoint complete el flujo sin devolver error al usuario.
- **UN-02 (Detección de Bots vía Honeypot):** **Si** el cuerpo del `POST` incluye valores en `website_url` o `_hp_check`, el backend **deberá** responder HTTP `200` (`{ success: true, message: 'Comentario recibido correctamente.' }`) descartando el envío sin escribir en Google Sheets ni en `data/blog-comments.json`.
- **UN-03 (Bloqueo de Scripts de Terceros / Adblockers):** **Si** `https://accounts.google.com/gsi/client` no carga o es bloqueado por el navegador, el widget **deberá** mantener 100% operativo el formulario alternativo (Nombre + Email + consentimiento) sin errores no capturados.
- **UN-04 (Validación de Longitud y Formato):** **Si** el texto tiene menos de `10` o más de `1.000` caracteres, o si `validateName`/`validateEmail` retornan error, el backend **deberá** rechazar la solicitud con HTTP `400` y mensaje descriptivo; el frontend valida además el mínimo de `10` caracteres antes de enviar.

---

## 3. Criterios de Aceptación Técnicos

1. `node -c api/blog-comments.js` y `node -c public/blog-comments.js` finalizan con código de salida `0`.
2. `api/blog-comments.js` maneja `OPTIONS` (CORS), `GET` (`400` sin `slug`, `200` con comentarios), `POST` (`400` validación, `200` honeypot silencioso, `201` sanitizado sin `email`) y `405` para otros métodos.
3. `persistCommentLeadToGoogleSheets()` implementa `AbortController` con timeout de `3.500 ms` y comportamiento fail-safe.
4. `scripts/publish-blog.js` inyecta `#blog-comments-container`, GIS y `/blog-comments.js` en todo artículo compilado, y el catálogo histórico en `public/blog/posts/` cuenta con el contenedor integrado.
5. `npx playwright test tests/blog-comments.spec.js` pasa al 100% validando renderizado, gating dual, validación de campos, sanitización anti-XSS, bloqueo de honeypots y resiliencia ante timeout de Google Sheets.

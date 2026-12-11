# Spec 006: Agent Auth Metadata, Well-Known Discovery y Agent Readiness (Level 5)

- **Feature ID:** `006_agent_auth_discovery`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-03`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Specs absorbidas:** `006_agent_auth_discovery`, `025_agent_readiness_precios_blog`
- **Suites de pruebas:** `tests/agent-readiness.spec.js`
- **Archivos gobernados:** `public/auth.md`, `public/.well-known/http-message-signatures-directory`, `public/.well-known/oauth-authorization-server`, `public/.well-known/oauth-protected-resource`, `public/.well-known/poppy.json`, `public/.well-known/agent-skills/index.json`, `public/.well-known/agent-skills/*/SKILL.md`, `api/markdown.js`, `vercel.json`, `public/index.html`, `public/precios.html`, `public/blog/index.html`

---

## Trazabilidad de Fusión

| Spec Fuente | Alcance Absorbido | Reglas Derogadas / Ajustes a Producción Vigente |
| :--- | :--- | :--- |
| **Spec 006** (`006_agent_auth_discovery`) | Frontmatter YAML y guía en `public/auth.md`, `/.well-known/http-message-signatures-directory` JWKS (`{ "keys": [] }`), bloque canónico `agent_auth` en `oauth-authorization-server`, MIME estricto y CORS `Access-Control-Allow-Origin: *` en `vercel.json`. | Estado actualizado de `PENDING APPROVAL` a `IMPLEMENTED`. Sin correo `contacto@cuatropuntas.com` en `public/auth.md` ni `/api/markdown` conforme a `Spec 034`. |
| **Spec 025** (`025_agent_readiness_precios_blog`) | Metadatos RFC 9728 para raíz y subrutas, cabecera global `Link` con `rel="oauth-protected-resource"`, protocolo Poppy v0.1 (`poppy.json`, `poppy_domains`, `revocation_endpoint`), herramientas WebMCP imperativas y declarativas en `/`, `/precios` y `/blog`, negociación `Accept: text/markdown` vía `/api/markdown` con `x-markdown-tokens`, y Agent Skills v0.2.0 con hashes SHA-256 en `index.json`. | **Purgada** la mención a una función serverless dedicada separada para RFC 9728: en producción el despacho dinámico (`/.well-known/oauth-protected-resource` y `/.well-known/oauth-protected-resource/:path*`) corre desde `api/markdown.js` (rewrites en `vercel.json` hacia `/api/markdown?page=oauth-protected-resource&resource_path=:path*`) para respetar el límite de **12/12 Serverless Functions** en Vercel Hobby.<br>**Actualizado** el conteo estático previo a carga dinámica desde `public/blog/posts.json`.<br>**Alineado** con `Spec 031 (incl. ex-036)`: prohibición de exponer anillos logísticos o porcentajes territoriales públicos en `SKILL.md` y sincronización estricta de sus digests SHA-256. |

---

## 1. Resumen Ejecutivo y Propósito

Consolidar la capa de **Agent Readiness ("Agent-Native Level 5")** y descubrimiento para Agentes de Inteligencia Artificial en **Constructora Cuatropuntas SpA** (`https://www.cuatropuntas.com`), cubriendo de extremo a extremo los estándares auditados por `isitagentready.com` y motores autónomos:
1. **Auth.md & Agent Registration:** Frontmatter YAML estructurado en `/auth.md` y bloque canónico `agent_auth` en `/.well-known/oauth-authorization-server`.
2. **Web Bot Auth Request Signing:** Endpoint `/.well-known/http-message-signatures-directory` con estructura JWKS válida (`{ "keys": [] }`) y `Content-Type: application/json; charset=utf-8`.
3. **OAuth Protected Resource (RFC 9728) Dinámico sin Función Extra:** Resolución en raíz y subrutas (`/.well-known/oauth-protected-resource/:path*`) despachada desde `api/markdown.js` vía `vercel.json` para preservar el cupo 12/12 de Vercel Hobby.
4. **Poppy v0.1 (Personal Agent Protocol):** Manifiesto `/.well-known/poppy.json` y enlace cruzado en `oauth-authorization-server` (`poppy_domains` y `revocation_endpoint`).
5. **WebMCP (Imperativo y Declarativo):** Exposición estructurada de herramientas (`cotizar_construccion`, `buscar_articulos_blog`) en `/`, `/precios` y `/blog` operando con la Matriz Oficial de Precios (`AGENTS.md`).
6. **Content Negotiation Markdown & Agent Skills v0.2.0:** Negociación `Accept: text/markdown` vía `/api/markdown` con encabezado `x-markdown-tokens` y carga dinámica desde `public/blog/posts.json`, más catálogo de skills con integridad SHA-256 verificada.

---

## 2. Requerimientos Funcionales en Notación EARS

### 2.1. Requerimientos Ubicuos de Descubrimiento, Cabeceras y SSOT (ex-006)

- **UB-01 (MIME Types y CORS en `.well-known`):** El servidor **deberá** servir todos los recursos bajo `/.well-known/*` con cabecera `Access-Control-Allow-Origin: *` y el `Content-Type` estricto correspondiente (`application/json; charset=utf-8` o `application/linkset+json; charset=utf-8` para `api-catalog`), impidiendo que el fallback de SPA o HTML estático intercepte estas rutas.
- **UB-02 (Cumplimiento de SSOT y Canales Oficiales):** Todo archivo de documentación o metadatos de agente **deberá** apegarse estrictamente a `AGENTS.md`, `Spec 031 (incl. ex-036)` y `Spec 034`:
  * Cero menciones al número purgado `63482439`.
  * Cero exposición de `contacto@cuatropuntas.com` en `public/auth.md` ni en respuestas de `/api/markdown` (`Spec 034`).
  * Cero exposición de anillos logísticos o porcentajes territoriales públicos en `SKILL.md` o respuestas Markdown (`Spec 031 (incl. ex-036)`).
  * Canal oficial de captura y prospección: `+56 9 2738 4075` (`https://wa.me/56927384075`).
  * Enlace oficial de visita técnica: `https://cal.com/cuatropuntas.com/visita-tecnica`.
- **UB-03 (Esquema Unificado de Agent Auth):** Los metadatos de autorización en `public/.well-known/oauth-authorization-server` **deberán** exponer el bloque oficial `agent_auth` conteniendo simultáneamente los atributos estándar requeridos por los escáneres de IA (`supported_identity_types`, `credential_types`, `register_uri`, `instructions`, `skill`, `identity_types_supported`).

### 2.2. Requerimientos Basados en Eventos y Estado (ex-006)

- **EV-01 (Consulta de Web Bot Auth Signatures Directory):** **Cuando** un agente o auditor HTTP consulte `GET /.well-known/http-message-signatures-directory`, el servidor **deberá** responder con HTTP 200, `Content-Type: application/json; charset=utf-8` y el payload JSON `{ "keys": [] }`.
- **EV-02 (Consulta de `auth.md` para Registro de Agentes):** **Cuando** un agente consulte `GET /auth.md`, el servidor **deberá** responder con HTTP 200, `Content-Type: text/markdown; charset=utf-8`, conteniendo:
  1. Frontmatter YAML estructurado con `name`, `version`, `register_uri`, `instructions`, `supported_identity_types` y `credential_types`.
  2. Encabezado principal H1 `# auth.md - Cuatro Puntas Agent Registration & API Authorization`.
  3. Instrucciones detalladas de registro sin credenciales previas para agentes autónomos y contacto dirigido a `https://www.cuatropuntas.com/#contacto` y `+56 9 2738 4075` (sin correo electrónico, `Spec 034`).
- **EV-03 (Consulta de OAuth Authorization Server y Protected Resource):** **Cuando** un cliente consulte `GET /.well-known/oauth-authorization-server` o `GET /.well-known/oauth-protected-resource`, el sistema **deberá** retornar la configuración JSON validada que vincula el recurso (`https://www.cuatropuntas.com`), el servidor de autorización y el bloque `agent_auth`.
- **ST-01 (Enrutamiento en Edge Middleware y Vercel CDN):** **Mientras** se procese cualquier solicitud HTTP hacia rutas de descubrimiento de agentes (`/.well-known/*`, `/auth.md`, `/llms.txt`, `/llms-full.txt`), la capa de distribución en Vercel **deberá** entregar los archivos y cabeceras definidas sin redirecciones ni reescrituras que degraden a HTML.
- **UN-01 (Prevención de Respuestas HTML 404/SPA):** **Si** un agente solicita cualquier archivo bajo `/.well-known/`, el servidor **no deberá** responder bajo ninguna circunstancia con páginas HTML ni texto plano `text/plain`.
- **UN-02 (Prevención de URLs con Caracteres de Escape Inválidos):** **Si** se documentan endpoints en `/auth.md`, **no deberán** incluirse backticks ni caracteres pegados que provoquen que los parsers automáticos generen URLs con `%60` u otros errores de escape.

### 2.3. RFC 9728 Dinámico, Poppy v0.1, WebMCP, Markdown Negotiation y Agent Skills (ex-025)

- **REQ-EARS-001 (RFC 9728 en Raíz y Subrutas vía `api/markdown.js`):** El sistema **DEBE** responder con metadatos JSON válidos de recurso protegido bajo RFC 9728 (`resource`, `authorization_servers`, `scopes_supported`, `bearer_methods_supported`) ante peticiones `GET /.well-known/oauth-protected-resource` y ante cualquier subruta derivada del recurso escaneado (ej. `/.well-known/oauth-protected-resource/precios`, `/.well-known/oauth-protected-resource/blog`). El despacho dinámico **DEBE** ejecutarse desde `api/markdown.js` mediante rewrites en `vercel.json` (`/.well-known/oauth-protected-resource/:path*` → `/api/markdown?page=oauth-protected-resource&resource_path=:path*`), sin crear una función serverless adicional sobre el límite 12/12 de Vercel Hobby.
- **REQ-EARS-002 (Cabecera `Link` Canónica Global):** Las cabeceras HTTP `Link` de todas las páginas (`source: "/(.*)"` en `vercel.json`) **DEBEN** incluir la relación canónica `</.well-known/oauth-protected-resource>; rel="oauth-protected-resource"` junto a `llms.txt`, `api-catalog`, `mcp/server-card.json` y `agent-card.json`.
- **REQ-EARS-003 (Manifiesto Poppy v0.1):** **CUANDO** un agente o escáner solicite `GET /.well-known/poppy.json`, el sistema **DEBE** retornar HTTP 200 con encabezado `Content-Type: application/json; charset=utf-8` y un manifiesto válido conforme al protocolo Poppy v0.1 (`protocol_version: "0.1"`, `organization: { name, domain: "cuatropuntas.com" }`, `web: {}`).
- **REQ-EARS-004 (Consistencia Cruzada en OAuth Authorization Server):** El archivo `public/.well-known/oauth-authorization-server` **DEBE** declarar `"poppy_domains": ["cuatropuntas.com"]` y `"revocation_endpoint": "https://www.cuatropuntas.com/api/auth/revoke"`.
- **REQ-EARS-005 (Herramientas WebMCP Imperativas y Declarativas):** **MIENTRAS** un navegador o agente autónomo cargue `/`, `/precios` o `/blog`, la página **DEBE** registrar herramientas estructuradas WebMCP mediante la API imperativa (`document.modelContext.registerTool` / `navigator.modelContext.registerTool`) y mediante elementos HTML declarativos (`<form toolname="..." tooldescription="...">`).
- **REQ-EARS-006 (Fidelidad SSOT en `cotizar_construccion` WebMCP):** La herramienta `cotizar_construccion` en WebMCP **DEBE** operar estrictamente con la Matriz Oficial de Precios (`AGENTS.md`, valores netos +IVA):
  - Casas nuevas (1 piso): desde 19 UF/m² (Acero Galvanizado), 21 UF/m² (Panel SIP), 25 UF/m² (Albañilería).
  - Segundos pisos / ampliaciones: desde 22 UF/m² (Acero Galvanizado), 24 UF/m² (Panel SIP), 27 UF/m² (Albañilería).
  - Quinchos y terrazas: desde 12 UF/m² (Acero Galvanizado), 15 UF/m² (Albañilería).
  - Remodelaciones integrales (>25 m²): desde 11 UF/m² (ligera) y 13 UF/m² (sólida).
- **REQ-EARS-007 (Herramienta WebMCP `buscar_articulos_blog` Dinámica):** En la landing de `/blog`, la página **DEBE** exponer la herramienta WebMCP `buscar_articulos_blog` cargando dinámicamente el catálogo vigente desde `public/blog/posts.json` para que los agentes filtren todos los artículos técnicos sin scrapear el DOM visual.
- **REQ-EARS-008 (Negociación Markdown en `/precios`):** **CUANDO** un cliente HTTP solicite `/precios` con cabecera `Accept: text/markdown`, el endpoint `/api/markdown` **DEBE** servir un resumen en Markdown estructurado y 100% fiel al SSOT (valores netos +IVA, recintos húmedos, quinchos, exclusiones, estándar térmico Zona 3 RM y sin correo electrónico ni anillos públicos conforme a `Spec 034` y `Spec 031 (incl. ex-036)`).
- **REQ-EARS-009 (Negociación Markdown en `/blog`):** **CUANDO** un cliente HTTP solicite `/blog` con cabecera `Accept: text/markdown`, el endpoint `/api/markdown` **DEBE** servir el índice completo y dinámico de los artículos publicados en `public/blog/posts.json` (clasificados por categoría, fecha, slug y resumen técnico), en lugar de redirigir o servir la página de inicio.
- **REQ-EARS-010 (Negociación Markdown por Artículo con `x-markdown-tokens`):** **CUANDO** un cliente HTTP solicite un artículo específico de blog (`/blog/posts/:post*` o `/blog/:slug`) con `Accept: text/markdown`, el endpoint `/api/markdown` **DEBE** extraer y devolver el contenido limpio del post en Markdown con cabecera `x-markdown-tokens`.
- **REQ-EARS-011 (Higiene de Telefonía y Canales):** Queda terminantemente **PROHIBIDO** el uso del número purgado `63482439`. Todo canal de captura debe apuntar a `+56 9 2738 4075` (`https://wa.me/56927384075`) y agendamiento a `https://cal.com/cuatropuntas.com/visita-tecnica`.
- **REQ-EARS-012 (Integridad Criptográfica SHA-256 de Agent Skills):** Los archivos de Agent Skills (`public/.well-known/agent-skills/cotizar-proyecto/SKILL.md`, `subsidio-minvu/SKILL.md`, `asesoria-materiales/SKILL.md` e `index.json`) **DEBEN** mantenerse sincronizados con la matriz SSOT y libres de referencias territoriales internas (`Spec 031 (incl. ex-036)`), y el campo `digest` (`sha256:...`) declarado en `index.json` **DEBE** coincidir exactamente con el hash SHA-256 de cada archivo físico `SKILL.md`.

---

## 3. Criterios de Aceptación Verificables

1. `public/.well-known/http-message-signatures-directory` existe, parsea como JSON válido y contiene `{ "keys": [] }`.
2. `public/auth.md` contiene el frontmatter YAML canónico, el H1 oficial, cero menciones a `contacto@cuatropuntas.com` (`Spec 034`) y cero menciones al número purgado `63482439`.
3. `public/.well-known/oauth-authorization-server` expone `agent_auth`, `poppy_domains: ["cuatropuntas.com"]` y `revocation_endpoint`.
4. `public/.well-known/poppy.json` cumple Poppy v0.1 (`protocol_version: "0.1"`, `organization.domain: "cuatropuntas.com"`, `web: {}`).
5. `vercel.json` enruta `/.well-known/oauth-protected-resource` y `/.well-known/oauth-protected-resource/:path*` hacia `api/markdown.js`, emite la cabecera `Link` con `rel="oauth-protected-resource"` y garantiza MIME/CORS estrictos bajo `/.well-known/*`.
6. `/api/markdown` sirve dinámicamente el catálogo de `public/blog/posts.json`, artículos individuales con `x-markdown-tokens` y la matriz SSOT de `/precios` sin exponer `contacto@cuatropuntas.com`.
7. Los digests `sha256:` en `public/.well-known/agent-skills/index.json` coinciden byte a byte con sus respectivos `SKILL.md`.
8. La suite `npx playwright test tests/agent-readiness.spec.js` pasa al 100%.

---

## 4. Limitaciones Conocidas (metadatos declarativos)

Para evitar falsas expectativas en agentes que consuman `/.well-known/oauth-authorization-server` y `auth.md`:

* El acceso real al servicio es **público y anónimo** (sin registro ni credenciales); no existe emisión de tokens. Los endpoints `authorization_endpoint`, `token_endpoint` y `revocation_endpoint` (`/api/auth/*`) y `/.well-known/jwks.json` se publican como **metadatos de descubrimiento declarativos**, requeridos por los escáneres de Agent Readiness, y no están implementados como funciones serverless (el proyecto opera en el límite **10/12** de Vercel Hobby). **Decisión 2026-12-04:** se mantienen documentados y sin implementar para preservar los 2 slots libres de Vercel.
* `http-message-signatures-directory` publica `{ "keys": [] }`: no hay firmas HTTP verificables, sólo el documento de descubrimiento.
* **Host canónico:** todas las URLs de servicio de `.well-known/*` usan `https://www.cuatropuntas.com` (el ápice `https://cuatropuntas.com` responde `307` hacia `www`). Los identificadores `did:web:cuatropuntas.com` y `poppy_domains: ["cuatropuntas.com"]` conservan el dominio raíz por convención del protocolo, no son URLs navegables.

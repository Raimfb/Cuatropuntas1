---
name: recintos-deportivos-sdd
description: >-
  Orquesta el ciclo SDD y revisión EGM (Goldfish) para planificar, auditar, implementar y verificar el apartado de Recintos Deportivos, su cotizador y la captación de leads (Spec 042) en Constructora Cuatropuntas SpA. Usar antes de escribir código productivo o al validar cambios de la vertical deportiva.
---

# Flujo SDD + EGM: Recintos Deportivos y Captación (Spec 042)

Esta skill define la secuencia obligatoria de trabajo para pasar desde la especificación en borrador (`specs/042_recintos_deportivos_y_captacion/`) hasta código verificado en producción sin romper las suites existentes ni exceder los límites de Vercel Hobby.

---

## 1. Compuerta Pre-Código (Regla SDD Estricto)

Antes de editar `api/`, `lib/`, `public/`, `scripts/`, `tests/` o `AGENTS.md`:

1. Confirmar las decisiones comerciales pendientes en `specs/042_recintos_deportivos_y_captacion/spec.md` (§3):
   - Aprobación de las 5 tipologías deportivas + modalidad Renovación / Habilitación.
   - Validación de los tramos `UF/m² + IVA` definidos en [matriz-precios-deportivos-uf.md](../cotizador-deportivo-pricing/references/matriz-precios-deportivos-uf.md).
   - Confirmación de ruta canónica (`/servicios/espacios-deportivos`).
   - Confirmación de aliado externo (Arquitecto + Proyectista SEC) antes de activar campañas pagadas.
2. Ejecutar auditoría EGM con subagentes limpios (sin historial previo) sobre `spec.md` y `plan.md`:
   - `egm-design`: validar cuota Vercel (`11/12` funciones — **0** funciones nuevas en `api/`), persistencia fail-safe (Constitución IV) y aislamiento residencial/deportivo.
   - `egm-codebase-details`: validar integración real con `api/quote.js`, `lib/leads-state.js`, `api/markdown.js`, `api/mcp.js`, `tests/coherencia-total-1a1.spec.js` y `scripts/seo-geo-guardian.js`.
   - `egm-implementation-readiness`: confirmar que `tasks.md` no deja decisiones ambiguas.
3. Cambiar `Estado` en `spec.md`, `plan.md`, `tasks.md` y `specs/README.md` de `DRAFT` a `APPROVED` tras la validación del usuario.

---

## 2. Regla de Sincronización Atómica (Spec 042)

Cuando se implemente `Spec 042`, todo cambio en rutas, precios UF/m² o alcance normativo debe actualizar en el **mismo commit**:

| Superficie | Archivo(s) a sincronizar | Regla clave |
| :--- | :--- | :--- |
| **Motor y Backend** | `lib/quote-shared.js`, `lib/sports-quote-engine.js`, `api/quote.js`, `lib/leads-state.js`, `api/_emailNurturing.js` | Cero nuevas funciones en `api/` (`11/12`); cero dependencia circular; persistencia fail-safe antes de PDF/SMTP + respaldo durable Google Sheets; whitelist `HTTP 400`; 4 builders independientes 1:1. |
| **Web y UI** | `public/servicios/espacios-deportivos.html`, `public/sports-quote-wizard.js`, `public/quote-wizard.js` (UTMs), `vercel.json`, navegación/footer de páginas principales | Clean URLs sin `.html`; anclas `#cotizador` y `#contacto`; paleta 4 colores (`#05080B`, `#0E1A24`, `#00B4F0` texto `#05080B`, `#FFFFFF`); 5 renders `.webp` 16:9 + `deportivo_og.jpg`. |
| **Superficies Máquina / IA** | `public/sitemap.xml`, `public/llms.txt`, `public/llms-full.txt`, `.gitattributes`, `public/.well-known/agent-skills/cotizar-recinto-deportivo/SKILL.md`, `index.json`, `server-card.json` | `llms.txt` `eol=lf`, `≤ 350` chars nuevos (**≤ 4500 chars** total); cero correos crudos (`Spec 034`); recalcular `sha256` sobre bytes **LF**. |
| **Agentes y MCP** | `api/markdown.js`, `api/mcp.js`, `api/chat.js`, `lib/whatsapp-ai.js`, `lib/intent-router.js`, `lib/knowledge-retriever.js`, `lib/agent-consultor.js` | Rama deportiva explícita; nueva tool `cotizar_recinto_deportivo` al final de `tools`; derivación a `/servicios/espacios-deportivos#contacto`; cero textos cruzados ni marcas registradas. |
| **Guardián y Tests** | `scripts/seo-geo-guardian.js`, `tests/spec-042-recintos-deportivos.spec.js`, `tests/spec-037-conversational-concierge-evals.spec.js`, `tests/seo-geo-optimization.spec.js`, `tests/spec-034-canalizacion-buscadores-ia.spec.js` | Validación HTML local antes de deploy y activación live post-deploy en `SSOT_SCHEMA_PRICE_RULES` (sin deadlock `T030.1`). |
| **SSOT Documental** | `AGENTS.md`, `specs/README.md`, `specs/042_.../*` | Actualizar estado a `IMPLEMENTED` con fecha y evidencia de pruebas. |

---

## 3. Verificación Obligatoria Antes de Cerrar Implementación

1. Sintaxis Node en cada archivo `.js` intervenido: `node -c <archivo>`.
2. Conteo de Serverless Functions en `api/` (excluyendo `_*.js`): debe mantenerse en **11/12**.
3. Suite completa Playwright: `npx playwright test` (todas las suites existentes + `spec-042` al 100% en verde).
4. Auditoría SEO/GEO en vivo/dry-run: `node scripts/seo-geo-guardian.js --dry-run` (0 críticos) y `node scripts/indexnow-notify.js --dry-run`.
5. Limpieza si corrieron tests de blog: verificar con `git status` que no queden mutaciones residuales en `public/blog` o `content/`.

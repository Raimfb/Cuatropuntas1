# Spec 040 — Migración explícita de modelos Gemini 2.5 a Gemini 3.5 / Nano Banana 2.1

## Contexto y Motivación
Google deprecó `gemini-2.5-flash` el **1 de diciembre de 2026** (redirigiendo automáticamente a `gemini-3.5-flash-lite`) y anunció el cierre de `gemini-2.5-flash-image` para el **15 de marzo de 2027** (reemplazo recomendado: `gemini-3.1-flash-lite-image` / `gemini-nano-banana-2.1`).

## Requisitos (EARS)
- **REQ-040-01:** El resolver centralizado `resolveGeminiModelName()` en `lib/agent-guardrails.js` **deberá** usar `'gemini-3.5-flash-lite'` como modelo por defecto cuando `process.env.GEMINI_MODEL` no esté definido.
- **REQ-040-02:** El probing AEO/GEO en `scripts/seo-geo-guardian.js` **deberá** usar `process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'` en lugar de `'gemini-2.5-flash'`.
- **REQ-040-03:** El pipeline editorial `scripts/auto-curate-and-publish.js` **deberá** sustituir el fallback redundante `'gemini-2.5-flash'` por `'gemini-3.8-flash'`.
- **REQ-040-04:** El generador de portadas `scripts/generate-blog-cover.js` **deberá** retirar `'gemini-2.5-flash-image'` y priorizar los modelos estables vigentes (`'gemini-nano-banana-2.1'`, `'gemini-3.1-flash-lite-image'`, `'gemini-3.1-flash-image'`, `'gemini-3-pro-image'`, `'nano-banana-pro-preview'`).
- **REQ-040-05:** La suite de pruebas (`tests/spec-037-conversational-concierge-evals.spec.js`, `tests/spec-030-guardian-seo-geo.spec.js`, `tests/blog-image-generation.spec.js`) y `node -c` sobre todos los archivos modificados **deberán** pasar al 100%, sin remanentes de `gemini-2.5` en código productivo.

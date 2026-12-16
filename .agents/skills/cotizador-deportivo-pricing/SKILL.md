---
name: cotizador-deportivo-pricing
description: >-
  Define la matriz de tarifas UF/m² + IVA, modificadores de alcance, whitelist estricta categoría × especificación, reglas de rango Mínimo–Máximo y coherencia 1:1 para el cotizador de Recintos Deportivos (Multicanchas, Fútbol 7/Futsal, Tenis, Camarines y Gimnasios). Usar al diseñar, ajustar o probar lib/sports-quote-engine.js, api/quote.js o textos de precios deportivos.
---

# Cotizador Deportivo: Matriz UF/m², Modificadores y Coherencia 1:1

Esta skill es la fuente técnica de cálculo para `Spec 042`. Complementa sin alterar la matriz residencial definida en `AGENTS.md` §3 y §7.

---

## 1. Documento de Referencia

- Matriz oficial de tarifas, modificadores, exclusiones taxativas y whitelist válida: [matriz-precios-deportivos-uf.md](./references/matriz-precios-deportivos-uf.md)

---

## 2. Reglas de Ingeniería del Motor (`lib/sports-quote-engine.js`)

1. **Cero nuevas Serverless Functions (`11/12`) y cero dependencia circular:** El cálculo deportivo vive como módulo CommonJS en `lib/sports-quote-engine.js` y se invoca desde `api/quote.js` cuando `vertical === 'deportivo'` o cuando `tipoDeportivo`/`tipo` pertenezca al catálogo deportivo. Los helpers compartidos (`getFactorComuna`, `getComunaLabel`, `getPermisosData`, `sanitizeNotesForPdf`) residen en `lib/quote-shared.js` y se re-exportan desde `api/quote.js` para mantener compatibilidad 100% con `api/mcp.js` y los tests existentes. Las rutas residenciales existentes (`Casa Nueva`, `Ampliacion`, `Quincho`, `Remodelacion`) deben conservar comportamiento idéntico al 100%.
2. **Rango Mínimo–Máximo Obligatorio:** A diferencia de una tarifa única cerrada, toda cotización deportiva entrega **`ufMin` – `ufMax` netos (+IVA)** basados en el sub-tramo `minUfM2`–`maxUfM2` de `tipoDeportivo × alcanceObra × estandarDeportivo` + multiplicadores sobre obra base (`factorEscala`, `factorTerreno` interno `+12% a +20%`, `getSportsPermisosData` con `1.00` en `RenovacionExistente`) + adicionales compatibles (`iluminacionLed`, `cierreAlto`) + `getFactorComuna(comuna)` sobre el total final y redondeo `Math.round()` (sin exponer anillos ni porcentajes internos según `Spec 031`).
3. **Whitelist Estricta (Constitución VI):**
   - Toda combinación inválida de `tipoDeportivo × estandarDeportivo × alcanceObra`, `area` fuera de `[minArea, maxArea]`, `iluminacionLed`/`cierreAlto` en `Camarines` o `Recinto_Gimnasio`, o `terrenoComplejo` en `RenovacionExistente` debe retornar **HTTP 400** con el listado de opciones válidas y **abortar antes de persistir, generar PDF o despachar correos**. (Nota: `api/mcp.js` tool `cotizar_recinto_deportivo` usa nombres `snake_case`, p. ej. `tipo_deportivo`).
   - Prohibido sustituir opciones silenciosamente o inyectar textos de viviendas/quinchos/remodelaciones en correos o PDFs deportivos (nunca usar la palabra `"remodelación"` en etiquetas deportivas; usar siempre `"Renovación / Habilitación"`).
4. **Persistencia Fail-Safe (Constitución IV):**
   - En el branch deportivo de `api/quote.js`, persistir en `lib/leads-state.js` (`setLeadState` + `await flushLeadState`, preservando explícitamente los campos deportivos y de atribución ante reescrituras como Cal.com) y en Google Sheets (`persistLeadToGoogleSheets` extendido como respaldo durable sin TTL de 14 días) **antes** de generar PDF o despachar correo al cliente, correo al equipo o alertas WhatsApp.
   - Guardar en el registro del lead los parámetros deportivos elegidos (`vertical: 'deportivo'`, `tipoDeportivo`, `alcanceObra`, `estandarDeportivo`, `iluminacionLed`, `cierreAlto`, `terrenoComplejo`, `permisos`, `mandante`, `institucion`, `ufMin`, `ufMax`) y los parámetros de atribución sanitizados (`utm_*`, `gclid`, `fbclid`).
5. **Fidelidad Literal en Entregables (1:1) con Builders Independientes:**
   - `lib/sports-quote-engine.js` expone 4 builders dedicados (`generateSportsPdfBuffer` de 1 página Letter, `buildSportsEmailData`, `buildSportsAdminEmailData`, `buildSportsAdminWhatsAppMessage`) totalmente aislados de los builders residenciales de `api/quote.js`.
   - El correo al mandante, el PDF adjunto y el aviso interno deben repetir literalmente: tipología deportiva, modalidad (*Obra Nueva* o *Renovación / Habilitación*), estándar/superficie elegida, rango `ufMin – ufMax UF netos (+IVA)`, adicionales incluidos, exclusiones taxativas (especialmente *"Solo obra civil de recinto; sin máquinas ni equipamiento deportivo"* en `Recinto_Gimnasio` y la exclusión de losas fracturadas/sub-base/drenaje oculto en `RenovacionExistente`) y CTA oficial de visita técnica (`https://cal.com/cuatropuntas.com/visita-tecnica`).

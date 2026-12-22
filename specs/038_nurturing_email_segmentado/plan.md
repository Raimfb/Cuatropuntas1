# Plan Técnico 038: Secuencia Automatizada de Nurturing por Email (4 Perfiles)

**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Fecha:** 2026-11-17  
**Estado:** IMPLEMENTED  

---

## 1. Arquitectura de Datos y Ejecución (Vercel Hobby <= 12 Funciones)

```text
[Vercel Cron (0 13 * * *) / Manual POST] ──GET/POST──> /api/nurturing-cron (rewrite)
                                                               │
[Usuario clic "Darme de baja"] ─────────────GET/POST──> /api/unsubscribe (rewrite)
                                                               │
                                                               ▼
                                                        api/contact.js (router antes de 405)
                                                               │ lazy-require
                                                               ▼
                                                     api/_emailNurturing.js (0 cuota función)
                                                               │
       ┌───────────────────────────────────────────────────────┴──────────────────────┐
       ▼                                                                              ▼
 [lib/leads-state.js + Upstash REST JSON]                              [Nodemailer Pool Zoho SMTP]
  • SCAN lead:* + MGET (descubrimiento sin índice SET)                  • pool: true, timeouts <= 3000ms
  • unsub:<email> (EX 180d, fuera de lead:*)                            • MAX_BATCH = 12 / 6000ms cutoff
  • nurturing:<email> (EX 14d, fuera de lead:*)                         • Escaping HTML + List-Unsubscribe
  • nurturing:lock (NX EX 30s)                                          • Circuit breaker 421/454/535 + 5xx
```

---

## 2. Componentes y Cambios por Archivo

1. **`lib/leads-state.js`:**
   - Añadir transporte Upstash REST JSON (`kvCommand(argsArray)`) + espejos en memoria (`unsubStore`, `nurturingStore`, `lockStore`) limpiados por `resetStateStore()`.
   - Preservar `existing.estado`, `existing.permisosKey` y `existing.quotedAt` en `setLeadState`; fijar `hasQuoted` explícito en `_buildAndStoreEmailLead` (default `false`); añadir `{ bypassCache: true }` a `hydrateLeadState`.
   - Exportar `scanAllLeadRecords()`, `getUnsubMap(emails)`, `isUnsubscribed(email)`, `markUnsubscribed(email)`, `getNurturingStatesMap(emails)`, `saveNurturingState(email, state)`, `acquireNurturingLock(ttlSec)`, `releaseNurturingLock(lockId)`.

2. **`api/quote.js` y `api/webhooks/calcom.js`:**
   - En `api/quote.js`: normalizar `email`, ejecutar `await hydrateLeadState(formattedClientPhone, { bypassCache: true })`, preservar `VISITA_AGENDADA` si existía, persistir `quotedAt: Date.now()` y `permisosKey: permisos || 'Idea'` (conservando intacto `permisos: permisosData.adminBadge`), y sincronizar `hasQuoted: true` en `lead:email:<email>` si existía.
   - En `api/webhooks/calcom.js`: normalizar `clientEmail`, hidratar siempre tanto `targetPhone` como `clientEmail`, guardar `email` normalizado en `lead:<phone>`, y marcar `VISITA_AGENDADA` en ambos registros (`lead:<phone>` y `lead:email:<email>`).

3. **`api/_emailNurturing.js`:**
   - Autenticación cron (`Authorization: Bearer <CRON_SECRET>`) con SHA-256 + `crypto.timingSafeEqual` (fail-closed HTTP 401).
   - Kill-switch `NURTURING_ENABLED === 'false'`.
   - Baja en 2 pasos: `GET /api/unsubscribe` muestra formulario HTML de confirmación seguro frente a *link pre-fetchers*; `POST /api/unsubscribe` (incluyendo RFC 8058 `List-Unsubscribe-Post`) valida HMAC con `NURTURING_UNSUB_SECRET || CRON_SECRET` y persiste `unsub:<email>` (EX 180d).
   - Consolidación de registros por email, tie-breaking por cotización más reciente (`quotedAt || updatedAt || createdAt`), clasificación exclusiva en los 4 perfiles (`PERFIL_GUIA_DOM`, `PERFIL_OBRA_MAYOR_INTEGRAL`, `PERFIL_OBRA_MAYOR_EJECUCION`, `PERFIL_QUINCHO_REMODELACION`), plantillas HTML/texto plano Día 3 y Día 7 escapadas contra XSS, batching (`MAX_BATCH = 12` / `6000 ms`) y soporte `dryRun`.

4. **`api/contact.js` y `vercel.json`:**
   - Delegar `action=nurturing-cron` (`/api/nurturing-cron`) y `action=unsubscribe` (`/api/unsubscribe`) antes del bloqueo `405` en `api/contact.js`.
   - Configurar rewrites y cron diario `0 13 * * *` en `vercel.json`.

5. **`tests/spec-038-email-nurturing.spec.js`:**
   - Suite TDD `T038.1`–`T038.6` validando perfiles, ventanas 72h/168h, transiciones, paradas (`VISITA_AGENDADA`, `unsubscribe`, `dryRun`), auth/XSS/resiliencia SMTP y auditoría SSOT.

---

## 3. Blindaje Post-Incidente `VISITA_CONFIRMADA` (2026-12-21)

1. **`lib/leads-state.js`:** Fuente única de verdad `ACTIVE_VISIT_STATES`, `isActiveVisitState(estado)` y `hasActiveVisitRecord(lead)` (cubre `VISITA_AGENDADA`, `VISITA_CONFIRMADA` y `bookingId`/`visitConfirmedAt` no cancelados; excluye `VISITA_ANULADA` y `cancelled`/`rejected`).
2. **`api/_emailNurturing.js`:** 3 capas de parada antes de despachar SMTP: (a) `hasActiveVisitRecord` por email, (b) cruce `VISITA_POR_TELEFONO` entre registros con distinto email, y (c) verificación en vivo *fail-open* contra Cal.com API v2 (`fetchActiveCalcomBookings`, sin leer `hosts`).
3. **Consistencia transversal:** `lib/visit-flow.js` sincroniza `lead:email:<email>` al confirmar visita; `api/quote.js` preserva cualquier estado activo (`VISITA_AGENDADA`/`VISITA_CONFIRMADA`); `api/webhooks/calcom.js` sincroniza cancelaciones y resuelve `attendeePhoneNumber` con `resolveFieldValue`; `lib/agent-consultor.js` y `lib/intent-router.js` habilitan teléfono del director en ambos estados activos; `scripts/import-historical-leads.js` salta registros con `hasActiveVisitRecord`.

---

## 4. Reencuadre Primera Visita Exploratoria y Doble Carril Educativo (2026-12-21)

1. **`lib/leads-state.js`:** Mantiene intacto `TTL_14_DAYS_MS`, agrega `TTL_NURTURING_30_DAYS_SEC` para `nurturing:<email>` y exporta `refreshLeadTtl(storageKey)` para renovar vida del lead tras envío Día 5 sin tocar `quotedAt` ni `createdAt`.
2. **`api/_emailNurturing.js`:** Enruta `EXPLORATORIO` (Día 5 / Día 15, ventana 21d, blog verificado + gancho `"¿Sabías que...?"` + CTA `/#cotizador`) y `VISITA_PENDIENTE` (Día 3 / Día 7, ventana 14d, primera visita exploratoria realista). `CALCOM_LOOKBACK_MS` ampliado a 25 días.
3. **`api/quote.js`, `lib/sports-quote-engine.js`, `lib/agent-consultor.js`:** Eliminan sobrepromesas de especialistas/estudios invasivos en la primera visita y reflejan el alcance exploratorio real.

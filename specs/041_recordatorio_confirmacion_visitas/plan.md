# Plan Técnico 041: Recordatorio, Confirmación y Anulación Automática de Visitas Técnicas

**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Fecha:** 2026-12-05  
**Estado:** `IMPLEMENTED` (Fases 1–9; Fase 10 pendiente)  
**Referencia Spec:** [`spec.md`](spec.md)  
**Metodología:** SDD / EARS — plan ejecutado el 2026-12-06.

---

## 1. Arquitectura propuesta

```text
Cal.com ──BOOKING_CREATED/CANCELLED/RESCHEDULED──► api/webhooks/calcom.js
                                                        │ persiste bookingId, start/end ISO,
                                                        │ location, status + flags
                                                        ▼
GitHub Actions (cada 30 min) ──POST /api/cron-visits──► api/cron-visits.js
                                                        │ auth CRON_SECRET + ventana 09–20 CLT
                                                        ▼
                                             lib/visit-reminders.js
                                               │ 1) GET /v2/bookings (Cal.com)
                                               │ 2) fusiona con leads-state
                                               │ 3) H-24: plantilla confirmación
                                               │ 4) corte sin confirmar: cancel + plantilla + correo
                                               ▼
                                     lib/meta-client.js (template)
                                     lib/visit-notifications.js (correos)
                                     lib/leads-state.js (persistencia KV)

Lead WhatsApp ──button/interactive/text──► api/webhooks/whatsapp.js
                                              │ comando de visita (antes de IA)
                                              ▼
                                        lib/visit-flow.js
                                          ├─ CONFIRMAR_VISITA → VISITA_CONFIRMADA + texto libre + correo 3 botones
                                          ├─ CORREGIR_DATOS   → captura corrección + 2 correos
                                          └─ REAGENDAR        → link rescheduleUid + correo
```

**Principio:** el endpoint de cron es un orquestador fino; toda la lógica testeable vive en `lib/`. No se agrega ninguna dependencia npm (nodemailer y fetch ya existen).

### 1.1. Módulos

| Archivo | Tipo | Responsabilidad |
| :--- | :--- | :--- |
| `lib/meta-client.js` | modificar | `sendWhatsAppTemplate`, whitelist, mock, timeout, saneamiento |
| `lib/leads-state.js` | modificar | Campos de visita preservados, `findLeadByBookingId`, `canBotReply` con nuevos estados |
| `lib/visit-flow.js` | nuevo | Normalización de comandos, confirmación/corrección/reagenda, idempotencia webhook |
| `lib/visit-utils.js` | nuevo | Normalización de comandos, formato `America/Santiago`, enlace `rescheduleUid` |
| `lib/visit-notifications.js` | nuevo | Builders HTML escapados + transporte Zoho (confirmación con 3 botones, corrección, reagenda, anulación) |
| `lib/visit-reminders.js` | nuevo | Motor H-24/corte, cliente Cal.com, fusión de fuentes, idempotencia, kill switches |
| `api/webhooks/whatsapp.js` | modificar | Extracción multicanal y despacho a `visit-flow` antes de `reset`/silencio/IA |
| `api/webhooks/calcom.js` | modificar | Persistencia ampliada + CANCELLED/RESCHEDULED + reset de flags |
| `api/cron-visits.js` | nuevo | Auth, ventana, método, invocación del motor, respuesta JSON |
| `.github/workflows/visit-reminders.yml` | nuevo | Disparo horario + manual |
| `.env.example` | modificar | Variables nuevas documentadas |
| `tests/spec-041-visit-reminders.spec.js` | nuevo | Cobertura de §6 |

**Cuota:** 10 funciones actuales + `api/cron-visits.js` = **11/12**. `lib/*` no consume cuota.

---

## 2. Máquina de estados y silencio

```text
                 booking CREADO
COTIZADO/EN_CONVERSACION ─────────────► VISITA_AGENDADA
                                              │
                          confirmación botón/texto
                                              ▼
                                       VISITA_CONFIRMADA
                                              │
                     BOOKING_CANCELLED ◄──────┴──────► corte sin confirmar (19:30 previo si <12:00; H-4 si >=12:00)
                              │                              │
                              ▼                              ▼
                       VISITA_ANULADA  ◄────────────────────┘
                              │
                     nuevo booking (reschedule) ──► VISITA_AGENDADA
```

- `canBotReply`: `false` para `VISITA_AGENDADA` y `VISITA_CONFIRMADA`; `true` para `VISITA_ANULADA` (permite reenganche SDR).
- Los comandos de visita se evalúan **antes** de `canBotReply`, `reset` y `routeAndGenerateReply`.
- `appendConversationTurn` se mantiene; los comandos se registran como turno `user` con `meta.kind='visit_command'` (sin enviarlos a la IA).

---

## 3. Flujo del webhook de WhatsApp

### 3.1. Extracción

```js
function extractMessageContent(m) {
  if (m.type === 'button') return { text: m.button?.payload || m.button?.text || '', via: 'button' };
  if (m.type === 'interactive') {
    const br = m.interactive?.button_reply;
    const lr = m.interactive?.list_reply;
    if (br) return { text: br.id || br.title || '', via: 'interactive' };
    if (lr) return { text: lr.id || lr.title || '', via: 'interactive' };
  }
  if (m.type === 'text') return { text: m.text?.body || '', via: 'text' };
  return { text: m.caption || '', via: 'caption' };
}
```

### 3.2. Orden de decisión (dentro del loop por mensaje)

1. `from` válido; extraer contenido (si vacío → `continue`).
2. `hydrateLeadState(from)`.
3. `const visitCmd = normalizeVisitCommand(text, lead)` (EARS-041-10/12).
4. **Si** `visitCmd` y `lead.bookingId` + `lead.bookingStartISO` → `handleVisitCommand(...)`; `flushLeadState`; `continue`.
5. Si `lead.awaitingVisitCorrection` y no es comando → `captureVisitCorrection(...)`; `continue`.
6. `reset` (sin cambios).
7. `canBotReply` (ahora incluye `VISITA_CONFIRMADA`).
8. Resto del flujo actual (SDR/consultor).

### 3.3. Confirmación

Persistencia previa al despacho (Constitución IV):

```js
updateLeadState(from, 'VISITA_CONFIRMADA', {
  visitConfirmedAt: now,
  visitConfirmedVia: via,
  awaitingConfirmation: false,
  awaitingVisitCorrection: false,
  visitLastActionAt: now
});
await flushLeadState(from);
```

Luego, en paralelo tolerante a fallos (`Promise.allSettled`):
- WhatsApp texto libre con fecha, dirección, `+56 9 7909 2027`, “te avisaremos cuando esté cerca”.
- `sendVisitEmail('confirmed', { lead, booking })`.

Idempotencia: si `visitConfirmedAt` existe y `now - visitConfirmedAt < 10 min` → solo acuse breve, sin correo.

### 3.4. Corrección

```text
CORREGIR_DATOS → awaitingVisitCorrection=true, visitCorrectionRequestedAt
                → reply "¿Qué dato necesitas corregir…?"
                → email "Corrección solicitada"
siguiente texto → visitCorrectionText (≤500), awaitingVisitCorrection=false
                → reply "Recibido…"
                → email "Corrección recibida" (texto literal escapado)
```

### 3.5. Reagenda

```text
REAGENDAR → visitRescheduleRequestedAt
          → reply con `${CALCOM_BOOKING_URL}?rescheduleUid=${bookingId}`
          → email "Reagendamiento solicitado"
```

Sin cambios de estado: el nuevo `uid` llegará por `BOOKING_CREATED`/`BOOKING_RESCHEDULED` y reseteará flags.

---

## 4. Cliente Cal.com (contratos exactos)

### 4.1. Listar próximas

```http
GET https://api.cal.com/v2/bookings?status=upcoming&afterStart=2026-12-05T00:00:00.000Z&beforeEnd=2026-12-06T02:00:00.000Z&limit=100
Authorization: Bearer ${CALCOM_API_KEY}
cal-api-version: 2026-05-01
Accept: application/json
```

- `afterStart = now - 1h`, `beforeEnd = now + 26h` (cubre H-24 con catch-up y el corte anticipado).
- Paginación por `pagination.nextCursor` → query `cursor=...`, máximo 5 páginas (500 reservas).
- Respuesta: `{ status:'success', data:[...], pagination:{nextCursor,hasMore} }`.
- Campos usados: `uid`, `status`, `start`, `end`, `title`, `location`, `attendees[].{name,email,phoneNumber}`, `bookingFieldsResponses`, `metadata`.

### 4.2. Cancelar

```http
POST https://api.cal.com/v2/bookings/{bookingUid}/cancel
Authorization: Bearer ${CALCOM_API_KEY}
cal-api-version: 2026-02-25
Content-Type: application/json

{ "cancellationReason": "Anulación automática: visita no confirmada 4 horas antes (Spec 041)" }
```

- Éxito: HTTP 200 + `{ status:'success' }`. Cualquier otro caso → no marcar anulada, no enviar plantilla, alertar.
- Timeout 5 s por request; 1 reintento exponencial (300 ms) solo para `5xx`/red, nunca para `4xx`.

### 4.3. Resolución de datos de la reserva

| Lead state | Cal.com booking |
| :--- | :--- |
| `bookingId` | `uid` |
| `bookingStartISO` | `start` |
| `bookingEndISO` | `end` |
| `bookingTimeZone` | `attendees[0].timeZone` o `America/Santiago` |
| `bookingLocation` | `location` (string físico; si es URL de videollamada → usar `comunaHuman`); fallback `bookingFieldsResponses.location.optionValue` → `.value` (verificado en F0.4: objeto `{value, optionValue}`) |
| `bookingStatus` | `status` |
| teléfono | `attendees[0].phoneNumber` → `bookingFieldsResponses.phone`/`telefono` → `lead.phone` |
| email | `attendees[0].email` → `lead.email` |
| nombre | `attendees[0].name` → `lead.name` |

### 4.4. Versiones oficiales

- Listar: `2026-05-01` — [Get all bookings](https://cal.com/docs/api-reference/v2/bookings/get-all-bookings).
- Cancelar: `2026-02-25` — [Cancel a booking](https://cal.com/docs/api-reference/v2/bookings/cancel-a-booking).
- Ambas parametrizadas: `CALCOM_BOOKINGS_API_VERSION`, `CALCOM_CANCEL_API_VERSION`.

---

## 5. Motor de recordatorios (`lib/visit-reminders.js`)

### 5.1. Firma

```js
async function runVisitReminderCycle({
  now = Date.now(),
  force = false,
  deps = { leads, meta, mailer, calcom, config }
}) → {
  success, window, scanned, candidates,
  reminders: [{ bookingId, status }],
  cancellations: [{ bookingId, status }],
  skipped: [{ reason, count }],
  errors: [{ bookingId, stage, code }],
  degraded, hasMore, disabled, durationMs
}
```

Dependencias inyectables para tests (sin red real).

### 5.2. Pseudocódigo

```text
if (!remindersEnabled) return { disabled:true }
if (!force && !withinWindow(now, 'America/Santiago', 9, 20)) return { skipped:'outside_window' }

bookings = await calcom.listUpcoming({ now })        // si falla → []
leads    = await leads.scanAllLeadRecords()          // filtrar estados de visita
candidates = mergeByBookingId(bookings, leads)       // Cal.com manda en hora/status/location

for (c of candidates.slice(0, MAX_ACTIONS=20)):
  try:
    if (c.status === 'cancelled' || lead.estado === 'VISITA_ANULADA') → markCancelled; continue
    if (lead.visitConfirmedAt || lead.estado === 'VISITA_CONFIRMADA') → skip('confirmed')
    start = parseISO(c.start)
    msUntil = start - now
    if (msUntil <= 0) → skip('past')
    if (now >= cutoff(start)):                     // EARS-041-46: 19:30 previo si <12:00; start-4h si >=12:00
        if (autocancelDisabled) → skip('autocancel_disabled')
        if (!lead.phone) → markManualFollowUp; alert; skip('no_phone')   // nunca anular sin WhatsApp
        res = await calcom.cancel(uid, reason)
        if (!res.ok) → alert; skip('cancel_failed')
        persist { estado:'VISITA_ANULADA', visitAutoCancelledAt, bookingStatus:'cancelled', ... }
        send template cancel (phone garantizado por la guarda anterior)
    else if (msUntil <= 24h):
        if (lead.visitReminder24SentAt) → skip('already_reminded')
        if (lead.visitReminder24AttemptedAt && now - attempted < 15min) → skip('in_flight')
        if (!lead.phone) → markManualFollowUp; alert; skip('no_phone')
        persist visitReminder24AttemptedAt
        res = await meta.sendTemplate(confirm)     // 3 params: nombre, fechaHora, dirección
        if (res.success) persist sent flags
        else persist failure count; clear attempt after backoff
    else skip('not_due')
  catch (e): errors.push; continue
```

### 5.3. Idempotencia

| Acción | Marca previa | Marca final | Reintento |
| :--- | :--- | :--- | :--- |
| H-24 | `visitReminder24AttemptedAt` | `visitReminder24SentAt`, `visitReminder24Template`, `awaitingConfirmation=true` | Si falla, `visitReminder24Failures++`, limpia intento; hasta 3 |
| Corte (H-4 o 19:30 previo) | `visitCancellationAttemptedAt` | `visitAutoCancelledAt`, `visitCancellationTemplateSentAt`, `visitCancellationNotifiedAt` | Si Cal.com falla, alerta y no marca; reintenta en la siguiente corrida (30 min) |
| Correo confirmación | `visitConfirmationNotifiedAt` | idem al enviar | 1 reintento en el mismo request |

### 5.4. Ventana horaria y DST

- `Intl.DateTimeFormat('en-CA', { timeZone:'America/Santiago', hour:'2-digit', hour12:false })` para hora local; minutos 0–59.
- Ventana `[09:00, 20:00)`; `force=1` o `force=true` omite la ventana.
- El workflow corre **cada 30 minutos** (`*/30 * * * *`) para capturar el corte de 19:30; en DST el guard sigue correcto porque la hora se evalúa en `America/Santiago`, no en UTC.
- `cutoff(start)` se calcula con la hora local: `< 12:00` → día anterior 19:30; `>= 12:00` → `start - 4h`. La comparación es `now >= cutoff` y se evalúa antes que el recordatorio H-24.

### 5.4.1. `cutoff` y DST

```js
function cutoffFor(startISO) {
  const start = new Date(startISO);
  const { y, m, d, h } = localParts(start, 'America/Santiago'); // hora local
  if (h < 12) {
    const prev = new Date(Date.UTC(y, m - 1, d - 1, 19, 30));
    return zonedToUtc({ y: prev.getUTCFullYear(), m: prev.getUTCMonth() + 1, d: prev.getUTCDate(), h: 19, min: 30 }, 'America/Santiago');
  }
  return new Date(start.getTime() - 4 * 3600 * 1000);
}
```

`zonedToUtc` resuelve el offset con dos pasadas de `Intl.DateTimeFormat` (soporta el cambio de horario de Chile). El cálculo se prueba con fechas de invierno y verano.

### 5.5. Presupuesto y límites

- Máx. 20 acciones por corrida; `Promise.allSettled` con concurrencia 5; timeout global 8,5 s; si queda trabajo → `hasMore:true` (la siguiente corrida continúa).
- `scanned` = reservas leídas; `candidates` = fusionadas dentro de 26 h.

---

## 6. Correos (`lib/visit-notifications.js`)

### 6.1. API

```js
buildVisitEmail(kind, { lead, booking, extras }) → { subject, html }
sendVisitEmail(kind, payload, { transporter? }) → { success, messageId?, error? }
```

`kind`: `confirmed`, `correction_requested`, `correction_received`, `reschedule_requested`, `auto_cancelled_admin`, `cancel_failed_admin`, `manual_followup_admin`.

### 6.2. Confirmación (3 botones)

```text
Asunto: ✅ Visita CONFIRMADA — {nombre} — {dd-mm HH:mm}

Datos del lead: nombre · teléfono (E.164) · email · comuna
Proyecto: tipo · materialidad comercial · m² · rango UF · notas
Visita: fecha larga es-CL · dirección · booking UID
[Contactar ahora por WhatsApp]  https://wa.me/{phone}?text={...}
[Avisar que estoy cerca]        https://wa.me/{phone}?text={...}
[Abrir dirección en Google Maps] https://www.google.com/maps/search/?api=1&query={...}
```

- `wa.me` usa `normalizePhone(lead.phone)` (solo dígitos).
- Los textos prellenados son literales de EARS-041-17; `encodeURIComponent` sobre el texto completo.
- Maps: `encodeURIComponent(`${address}, ${comuna}, Chile`)`; si no hay dirección, usa `comuna` + “Santiago, Chile”.
- Escape HTML con `escapeHtml` en todo valor dinámico; sin imágenes externas (evitar bloqueo de correo).
- Transporte: `nodemailer.createTransport({ host:'smtp.zoho.com', port:465, secure:true, auth:{ user: ZOHO_USER, pass: ZOHO_PASS }})`.
- Si faltan credenciales: `{ success:false, error:'SMTP_NOT_CONFIGURED' }`; el flujo de WhatsApp continúa.

### 6.3. Anulación por corte

- Admin: asunto `⚠️ Visita anulada por falta de confirmación — {nombre} — {fecha}`; cuerpo con datos, UID, “bloque liberado en Cal.com”, enlace de reagenda y el corte aplicado (19:30 previo para visitas antes de las 12:00; H-4 para visitas desde las 12:00).
- No se envía correo al lead en esta rama: la anulación solo ocurre si hay teléfono (EARS-041-32) y el aviso al lead es la plantilla `visita_anulada_sin_confirmacion`.

---

## 7. Persistencia (`lib/leads-state.js`)

### 7.1. Campos nuevos y defaults

| Campo | Tipo | Default |
| :--- | :--- | :--- |
| `bookingStartISO` / `bookingEndISO` | ISO string | `null` |
| `bookingTimeZone` | string | `America/Santiago` |
| `bookingLocation` | string | `''` |
| `bookingStatus` | string | `''` |
| `visitSource` | `calcom_webhook` \| `calcom_api` | `calcom_webhook` |
| `visitConfirmedAt` / `visitConfirmedVia` | number / string | `null` |
| `visitConfirmationNotifiedAt` | number | `null` |
| `awaitingConfirmation` | boolean | `false` |
| `visitReminder24AttemptedAt` / `visitReminder24SentAt` | number | `null` |
| `visitReminder24Template` | string | `''` |
| `visitReminder24Failures` | number | `0` |
| `awaitingVisitCorrection` | boolean | `false` |
| `visitCorrectionRequestedAt` / `ReceivedAt` / `NotifiedAt` | number | `null` |
| `visitCorrectionText` | string ≤500 | `''` |
| `visitRescheduleRequestedAt` / `NotifiedAt` | number | `null` |
| `visitCancellationAttemptedAt` / `visitAutoCancelledAt` | number | `null` |
| `visitCancellationReason` | string | `''` |
| `visitCancellationTemplateSentAt` / `visitCancellationNotifiedAt` | number | `null` |
| `visitManualFollowUpRequired` | boolean | `false` |
| `visitLastActionAt` | number | `null` |

Se preservan entre actualizaciones igual que `notas`/`driveFolderId` (patrón actual). `findLeadByBookingId` recorre `scanAllLeadRecords` (memoria/KV) y devuelve el primer lead con `bookingId === uid`.

### 7.2. Cambios mínimos

- `setLeadState`: lista de preservación + defaults.
- `updateLeadState`: sin cambios de firma; acepta `estado` nuevos.
- `canBotReply`: incluir `VISITA_CONFIRMADA` en silencio.
- Exportar `findLeadByBookingId` y constantes `VISIT_STATES`.

---

## 8. Endpoint de cron

### 8.1. `api/cron-visits.js`

```js
module.exports = async (req, res) => {
  // OPTIONS → 200; métodos GET/POST; resto 405
  // auth Bearer CRON_SECRET (timingSafeEqual) → 401
  // if (!secret) → 503
  // force = ['1','true'].includes(String(req.query.force || '').toLowerCase())
  // result = await runVisitReminderCycle({ force })
  // 200 { success:true, ...result }
  // catch → 500 { success:false, error:'CRON_FAILED' }
};
```

- Sin CORS abierto (endpoint servidor-a-servidor); `Cache-Control: no-store`.
- No acepta PII en query; `force` acepta `1` o `true` (booleano).
- Presupuesto: 9 s; `maxDuration` no configurable en Hobby (10 s), por eso límite interno.

### 8.2. Workflow

```yaml
name: Visit Reminders
on:
  schedule: [{ cron: '*/30 * * * *' }]
  workflow_dispatch:
    inputs:
      force: { description: 'Ignorar ventana horaria', default: 'false' }
concurrency: visit-reminders
permissions: { contents: read }
jobs:
  run:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Invocar cron de visitas
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          FORCE: ${{ github.event.inputs.force || 'false' }}
        run: |
          set -euo pipefail
          code=$(curl -sS -o out.json -w '%{http_code}' -X POST \
            -H "Authorization: Bearer ${CRON_SECRET}" \
            "https://www.cuatropuntas.com/api/cron-visits?force=${FORCE}")
          cat out.json
          test "$code" -ge 200 -a "$code" -lt 300
```

---

## 9. Variables de entorno

| Variable | Default | Uso |
| :--- | :--- | :--- |
| `CALCOM_API_KEY` | — (requerida) | Listar/cancelar reservas |
| `CALCOM_BOOKINGS_API_VERSION` | `2026-05-01` | Header GET bookings |
| `CALCOM_CANCEL_API_VERSION` | `2026-02-25` | Header POST cancel |
| `CALCOM_BOOKING_URL` | `https://cal.com/cuatropuntas.com/visita-tecnica` | Enlace de reagenda |
| `CRON_SECRET` | — (requerida) | Auth `/api/cron-visits` |
| `VISIT_ALERT_EMAIL` | `ADMIN_EMAIL` → `contacto@cuatropuntas.com` | Destinatario de correos |
| `WA_TEMPLATE_CONFIRM_24H` | `confirmacion_visita_tecnica` | Plantilla H-24 |
| `WA_TEMPLATE_CANCEL_4H` | `visita_anulada_sin_confirmacion` | Plantilla H-4 |
| `WHATSAPP_TEMPLATE_LANG` | `es` | Idioma de plantilla |
| `VISIT_REMINDERS_ENABLED` | `true` | Kill switch recordatorios |
| `VISIT_AUTOCANCEL_ENABLED` | `true` | Kill switch anulación |
| `ZOHO_USER` / `ZOHO_PASS` / `ADMIN_EMAIL` | existentes | SMTP y fallback |

`.env.example` se actualiza sin valores reales. En Vercel y GitHub Secrets deben existir `CALCOM_API_KEY` y `CRON_SECRET` antes del despliegue.

---

## 10. Preflight obligatorio (Fase 0, antes de código)

1. **Meta Business Suite:** crear/aprobar `confirmacion_visita_tecnica` (**3 params** + advertencia fija + 3 quick replies con textos visibles `Confirmar visita`/`Corregir datos`/`Reagendar`) y `visita_anulada_sin_confirmacion` (3 params). Capturar evidencia y verificar que los textos visibles llegan en `button.text`/`button.payload` (la UI no siempre expone `payload`).
2. **Cal.com:** confirmar que `CALCOM_API_KEY` tiene permisos de lectura de bookings y cancelación; validar versiones `2026-05-01`/`2026-02-25` con una reserva de prueba; confirmar que `location` trae dirección física (no videollamada).
3. **Reagenda:** validar `https://cal.com/cuatropuntas.com/visita-tecnica?rescheduleUid=<uid>` con una reserva real.
4. **SMTP:** verificar `ZOHO_USER`/`ZOHO_PASS` y definir `VISIT_ALERT_EMAIL` con el correo real de Raimundo.
5. **Secretos:** `CRON_SECRET` en Vercel y GitHub Secrets; `CALCOM_API_KEY` en Vercel; ejecutar `workflow_dispatch` en dry-run.
6. **Cuota:** confirmar 10 funciones actuales y que el nuevo total será 11/12.

---

## 11. Plan de pruebas

| Nivel | Archivo | Casos |
| :--- | :--- | :--- |
| Unitario | `tests/spec-041-visit-reminders.spec.js` | `T01` Payload template, whitelist, mock, timeout; `T02` alias de comandos, guarda numérica, normalización |
| Integración | idem | `T03` Webhook `button`/`interactive`/texto → `VISITA_CONFIRMADA` + correo con 3 botones + doble clic sin duplicado |
| Integración | idem | `T04` corrección en 2 pasos; `T05` reagenda con `rescheduleUid` |
| Integración | idem | `T06` Cron auth/ventana/`force=1|true`; `T07` H-24 una vez; `T08` corte (19:30 previo y H-4) cancel + plantilla + correos; `T09` confirmado skip; `T10` sin teléfono; `T11` Cal.com caído (fallback/degraded), paginación y límites |
| Contrato | idem | `T11` `fetch` mockeado verifica método, URL, headers (`cal-api-version`) y body de cancelación; `T13` webhook Cal.com de cancelación/reagenda |
| Regresión | suite completa | `T12` ventana/`force`/cuota 11 funciones + workflow; `npx playwright test` 253 tests; `node -c`; guardián 25/0/0 |
| Manual/E2E | staging/producción controlada | Reserva de prueba a **+23 h** → `workflow_dispatch force` → plantilla; respuesta “Confirmar visita” desde WhatsApp sandbox → correo con 3 botones; reserva a **+3 h** sin confirmar → anulación + correos; **visita a las 10:00** sin confirmar ejecutada a las 19:30 del día anterior → anulación; verificar Cal.com liberado |

---

## 12. Despliegue, observabilidad y rollback

- **Orden:** aprobar spec → Fase 0 → implementar libs → webhook → cron → workflow → tests → `node -c` → suite → guardián → deploy → `workflow_dispatch` con reserva de prueba → monitoreo 24 h.
- **Observabilidad:** logs estructurados `{ event:'visit_reminder', bookingId, action, result, ms }`; respuesta JSON sin PII; alertas por correo ante fallos de cancelación o SMTP.
- **Rollback:** `VISIT_REMINDERS_ENABLED=false` detiene recordatorios; `VISIT_AUTOCANCEL_ENABLED=false` detiene anulaciones; revertir workflow y `api/cron-visits.js`; los flags en estado no se borran (idempotencia segura).
- **Capacidad:** 20 acciones/corrida, 500 reservas escaneadas; suficiente para el volumen actual (≤10 visitas/semana).

---

## 13. Matriz de trazabilidad Spec → Plan → Tests

| EARS | Implementación | Test |
| :--- | :--- | :--- |
| 041-01…05 | `lib/meta-client.js` | T01 |
| 041-06…08 | Meta templates + env | Preflight + T01 |
| 041-09…13 | `api/webhooks/whatsapp.js` + `lib/visit-flow.js` | T02 |
| 041-14…19 | `lib/visit-flow.js` + `visit-notifications` | T03 |
| 041-20…21 | `lib/visit-flow.js` | T04 |
| 041-22…23 | `lib/visit-flow.js` + `api/webhooks/calcom.js` | T05 |
| 041-24…35 | `api/cron-visits.js` + `lib/visit-reminders.js` | T06–T10 |
| 041-36…38 | `lib/leads-state.js` | T02/T03/T06 |
| 041-39…41 | `lib/visit-notifications.js` | T03/T04/T05/T08 |
| 041-42…45 | workflow + `.env.example` + suite | T12 + regresión |
| 041-46 | `lib/visit-reminders.js` (`cutoff`) | T08 |

---

## 14. Resultados Fase 0 (2026-12-05)

| Ítem | Resultado | Evidencia / nota |
| :--- | :--- | :--- |
| F0.1–F0.2 Meta | **En revisión** (Raimundo) | Plantillas `confirmacion_visita_tecnica` (3 variables + advertencia fija + 3 textos visibles) y `visita_anulada_sin_confirmacion` (3 variables), enviadas a Meta; no bloquean mock ni desarrollo. |
| F0.3 API key/versiones | **OK** | `GET /v2/bookings?status=upcoming` → `200`; eventos `visita-tecnica` id `6800545`; cancelación con UID inexistente → `404` (auth/version `2026-02-25` aceptadas). |
| F0.4 Estructura reserva | **OK** | 1 reserva upcoming `accepted`, inicio/fin ISO, `duration=60`, `location` físico (28 chars), teléfono de 11 dígitos, `notes` 95 chars; `bookingFieldsResponses.location = { value, optionValue }` y `location === optionValue`. |
| F0.5 Reagenda | **OK** | `?rescheduleUid=<uid>` abre “Reprogramar Visita Técnica” y muestra “Hora anterior: sábado, 12 de diciembre de 2026, 12:00 p.m.”. |
| F0.6 SMTP | **OK** | `verify()` correcto; correo de prueba aceptado (`accepted:1`, `rejected:0`); `VISIT_ALERT_EMAIL=contacto@cuatropuntas.com` en Vercel. |
| F0.7 Cuota/secretos | **OK** | 10 funciones antes de implementar → **11/12** con `api/cron-visits.js`; `CALCOM_API_KEY` en Vercel Production; `CRON_SECRET` configurado en Vercel y GitHub Secrets (confirmado 2026-12-06). |

**Hallazgo de implementación:** `bookingFieldsResponses.location` no es un string sino `{ value, optionValue }`; el mapeo debe preferir `booking.location` (string físico) y caer a `.optionValue` → `.value`. La reserva verificada inicia exactamente a las 12:00 local, por lo que usa la rama H-4 (no el corte de 19:30).

**Bloqueos para cerrar F0:** solo la aprobación de las 2 plantillas en Meta. El resto del preflight está cerrado; Fase 10 (reservas en vivo) espera el verde de Meta.

### 14.1. Cierre de implementación (2026-12-06)

- Fases 1–9 implementadas: `lib/visit-utils.js`, `lib/visit-notifications.js`, `lib/visit-flow.js`, `lib/visit-reminders.js`, `api/cron-visits.js`, webhooks y workflow cada 30 min.
- `tests/spec-041-visit-reminders.spec.js`: **13/13** casos (T01–T13), incluyendo corte 19:30, H-4, sin teléfono, fallos Cal.com y cuota **11/12**.
- Suite completa: **253/253**; guardián SEO/GEO `25 OK / 0 / 0`; `node -c` sin errores.
- Fase 10 no ejecutada: pendiente aprobación de plantillas Meta. Por seguridad, el workflow `Visit Reminders (Spec 041)` quedó **deshabilitado** (`disabled_manually`) y `VISIT_REMINDERS_ENABLED=false` / `VISIT_AUTOCANCEL_ENABLED=false` en Vercel Production hasta la precondición `T10.0`.

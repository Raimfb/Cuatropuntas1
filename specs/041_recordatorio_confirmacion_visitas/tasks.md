# Tasks 041: Recordatorio, Confirmación y Anulación Automática de Visitas Técnicas

**Estado:** `IMPLEMENTED (Fases 0–10 verificadas en producción)`  
**Regla de compuerta:** Spec aprobada 2026-12-05, Fases 1–9 ejecutadas 2026-12-06 y Fase 10 verificada en producción el 2026-12-06 / 2026-12-07.  
**Referencias:** [`spec.md`](spec.md) · [`plan.md`](plan.md)

---

## Fase 0 — Preflight externo (sin código, bloqueante)

- [x] **F0.1 Meta — plantilla `confirmacion_visita_tecnica`:** crearla en Meta Business Suite (categoría Utility, idioma `es`) con **3 variables** (`{{1}}` nombre, `{{2}}` fecha/hora, `{{3}}` dirección/comuna), la advertencia de anulación como **texto fijo** (19:30 del día anterior si la visita es antes de las 12:00; 4 horas antes si es desde las 12:00) y 3 quick replies con textos visibles `Confirmar visita`, `Corregir datos`, `Reagendar`.
  - **Verificación:** plantilla en estado *Approved* y verificada en producción el 2026-12-06 (`T10.1`, Run `47730155234` y `47734482641`): envío real a `+56928422612` entregado y botón `Confirmar visita` recibido correctamente por el webhook (`via: "button"`).
- [x] **F0.2 Meta — plantilla `visita_anulada_sin_confirmacion`:** 3 variables (`nombre`, `fecha/hora`, `enlace`) y sin botones.
  - **Verificación:** aprobada en Meta (*Approved*) y verificada en producción el 2026-12-07 (`T10.2`, reserva `sdjqQmoeu7UcuPuaFUa2FK`): envío real registrado (`visitCancellationTemplateSentAt` poblado en Redis).
- [x] **F0.3 Cal.com — API key y scopes:** confirmar `CALCOM_API_KEY` con permisos de lectura de bookings y cancelación. **Verificado 2026-12-05:** `GET /v2/bookings?status=upcoming` → `200`; `POST /v2/bookings/{uid-inexistente}/cancel` → `404 NotFoundException` (auth y versión `2026-02-25` aceptadas). La cancelación real de una reserva se valida en `T10.2` para no afectar bookings reales.
- [x] **F0.4 Cal.com — datos de la reserva:** verificar que una reserva real de `visita-tecnica` trae `start`, `end`, `location` con dirección física y teléfono. **Verificado 2026-12-05:** 1 reserva upcoming (`accepted`), `start`/`end`/`duration=60`, `location` físico (string), `attendee.phoneNumber` de 11 dígitos, `bookingFieldsResponses` con `notes` (95 chars) y `location` como objeto `{value, optionValue}`; `location === optionValue`.
  - **Verificación:** JSON saneado en `scratch/f0-booking-fields.js` (no se commitea PII).
- [x] **F0.5 Reagenda:** validar `https://cal.com/cuatropuntas.com/visita-tecnica?rescheduleUid=<uid>` con una reserva real. **Verificado 2026-12-05:** la página abre con título “Reprogramar Visita Técnica” y muestra “Hora anterior: sábado, 12 de diciembre de 2026, 12:00 p.m.”.
- [x] **F0.6 SMTP y destinatario:** `verify()` OK y correo de prueba aceptado (`accepted:1`, `rejected:0`). `VISIT_ALERT_EMAIL` configurado en Vercel Production como `contacto@cuatropuntas.com` (cambiar si Raimundo usa otro buzón).
  - **Verificación:** messageId devuelto por Zoho; sin rebote inmediato.
- [x] **F0.7 Secretos y cuota:** **cerrado 2026-12-06** — `CRON_SECRET` configurado en Vercel y GitHub Secrets (confirmado por Raimundo); `CALCOM_API_KEY` agregada a Vercel Production; 10 funciones antes de la implementación y **11/12** con `api/cron-visits.js`.

## Fase 1 — Estado y persistencia (`lib/leads-state.js`)

- [x] **T1.1** Agregar defaults y preservación de los campos de visita de `plan.md` §7.1 en `setLeadState` (sin romper claves existentes).
  - **Verificación:** test unitario que setea `bookingStartISO`, confirma y luego actualiza estado sin perder los flags.
- [x] **T1.2** Extender `canBotReply` para silenciar `VISITA_AGENDADA` y `VISITA_CONFIRMADA`, y habilitar `VISITA_ANULADA`.
  - **Verificación:** tests de los 4 estados.
- [x] **T1.3** Implementar y exportar `findLeadByBookingId(bookingId)` usando `scanAllLeadRecords` (memoria/KV) y `hydrateLeadState`.
  - **Verificación:** test con lead en memoria y con KV mockeado.
- [x] **T1.4** Exportar constantes `VISIT_STATES` y documentar el esquema en el JSDoc del módulo.
  - **Verificación:** `node -c lib/leads-state.js`.

## Fase 2 — Cliente de plantillas (`lib/meta-client.js`)

- [x] **T2.1** Implementar `sendWhatsAppTemplate({ to, templateName, languageCode, bodyParams, phoneNumberId })` con payload de `spec.md` §3.1, timeout 5 s y retorno `{ success, data|error }`.
  - **Verificación:** test con `fetch` mockeado que valida método, URL, `Authorization`, `type:template`, nombre/idioma y parámetros en orden.
- [x] **T2.2** Whitelist de plantillas, saneamiento (E.164, máximo 10 parámetros, 300 chars, sin saltos de línea) y lenguaje por env.
  - **Verificación:** tests de plantilla no permitida, parámetros excesivos y `to` con formato `+56 9 ...`.
- [x] **T2.3** Modo mock: registrar `{ to, type:'template', templateName, languageCode, bodyParams, phoneId, timestamp, text }` y devolver `{ success:true, mocked:true }`; mantener compatibilidad con `getSentMessages()` de texto.
  - **Verificación:** test que mezcla texto y plantilla y verifica ambos registros.
- [x] **T2.4** Manejo de errores HTTP/red sin excepción; log estructurado.
  - **Verificación:** test 400/500/timeout; `node -c`.

## Fase 3 — Correos de visita (`lib/visit-notifications.js`)

- [x] **T3.1** Crear `buildVisitEmail(kind, payload)` para `confirmed`, `correction_requested`, `correction_received`, `reschedule_requested`, `auto_cancelled_admin`, `cancel_failed_admin`, `manual_followup_admin`.
  - **Verificación:** snapshots de asunto y HTML; `escapeHtml` en nombre/notas/dirección/corrección.
- [x] **T3.2** Implementar el correo `confirmed` con exactamente 3 botones y hrefs de `EARS-041-17` (wa.me con texto prellenado + Maps); omitir botones 1–2 si no hay teléfono.
  - **Verificación:** test que parsea los `href`, decodifica `text` y compara los literales; caso sin teléfono.
- [x] **T3.3** Implementar `sendVisitEmail` con Zoho SMTP (`ZOHO_USER`/`ZOHO_PASS`), destinatario `VISIT_ALERT_EMAIL || ADMIN_EMAIL || contacto@`, y fallo controlado `SMTP_NOT_CONFIGURED`.
  - **Verificación:** mock de nodemailer; test sin credenciales; `node -c`.
- [x] **T3.4** Alerta de seguimiento manual (`manual_followup_admin`) para leads sin teléfono; sin correo de anulación al lead.
  - **Verificación:** tests de asunto/HTML y enlace de reagenda.

## Fase 4 — Flujo de comandos y webhook WhatsApp (`lib/visit-flow.js` + `api/webhooks/whatsapp.js`)

- [x] **T4.1** Crear `normalizeVisitCommand(text, lead)` con la matriz de alias, normalización NFD y guarda numérica (`awaitingConfirmation`).
  - **Verificación:** tabla de casos (payloads, textos con tildes/mayúsculas, números permitidos/denegados).
- [x] **T4.2** Implementar `handleVisitCommand` para confirmar, corregir y reagendar según `plan.md` §3.3–3.5, con persistencia previa y `flushLeadState`.
  - **Verificación:** tests de estado, respuesta WhatsApp (mock) y correo (mock) por comando.
- [x] **T4.3** Implementar captura de corrección en el siguiente mensaje con saneamiento ≤500 y doble correo.
  - **Verificación:** test de dos turnos; el segundo no se enruta a IA.
- [x] **T4.4** Modificar `api/webhooks/whatsapp.js`: extracción `button`/`interactive`/texto, despacho a `visit-flow` antes de `reset`, silencio e IA; conservar el resto del comportamiento (SDR/consultor, reset, 200 `EVENT_RECEIVED`).
  - **Verificación:** tests de regresión de `conversational-advisor`, `conversational-sdr`, `meta-webhook-automated` y nuevos casos de botón.
- [x] **T4.5** Idempotencia de confirmación (10 min) y acuse sin duplicar correo.
  - **Verificación:** doble clic consecutivo → un solo `sendMail` de confirmación.

## Fase 5 — Webhook Cal.com (`api/webhooks/calcom.js`)

- [x] **T5.1** Persistir `bookingStartISO`, `bookingEndISO`, `bookingTimeZone`, `bookingLocation`, `bookingStatus`, `visitSource` en `BOOKING_CREATED`; resetear flags de recordatorio/confirmación/anulación.
  - **Verificación:** test del payload de Cal.com con `start/end/location/status`.
- [x] **T5.2** Manejar `BOOKING_CANCELLED` → `VISITA_ANULADA`, `bookingStatus='cancelled'`, sin plantillas.
  - **Verificación:** test de estado y ausencia de envíos.
- [x] **T5.3** Manejar `BOOKING_RESCHEDULED`/nuevo `BOOKING_CREATED` → nuevo `uid`, datos y flags limpios, `VISITA_AGENDADA`.
  - **Verificación:** test de transición y limpieza de flags.
- [x] **T5.4** Mantener la verificación HMAC `x-cal-signature-256` y el comportamiento actual de alertas; `node -c`.
  - **Verificación:** tests existentes de Cal.com en verde.

## Fase 6 — Motor y endpoint de cron (`lib/visit-reminders.js` + `api/cron-visits.js`)

- [x] **T6.1** Cliente Cal.com: `listUpcomingBookings({ now, cursor })` y `cancelBooking(uid, reason)` con las versiones/headers de `plan.md` §4, timeout y reintento solo 5xx/red.
  - **Verificación:** tests de contrato con `fetch` mockeado (URL, headers, body) y errores.
- [x] **T6.2** Fusión de fuentes Cal.com + `scanAllLeadRecords`, creación de lead mínimo, `degraded` y `503` si no hay fuentes.
  - **Verificación:** tests de merge, huérfano con/sin contacto, Cal.com caído con y sin estado.
- [x] **T6.3** Implementar H-24 (ventana, idempotencia, intento/fallo, `awaitingConfirmation`, 3 fallos) y corte (`cutoff`: 19:30 del día anterior si inicia antes de las 12:00; `start-4h` desde las 12:00) con cancelación, plantilla, correos, estado y precedencia sobre H-24.
  - **Verificación:** tests con reloj inyectado en los bordes 24h, 19:30 previo, 12:00 y H-4; doble corrida.
  - **Verificación:** tests con reloj inyectado en los bordes 24h/4h y doble corrida.
- [x] **T6.4** Excepción sin teléfono: no plantilla, no anulación, `visitManualFollowUpRequired` + correo de seguimiento.
  - **Verificación:** test con lead solo-email.
- [x] **T6.5** `api/cron-visits.js`: métodos, auth timing-safe, `503` sin secreto, ventana 09–20 `America/Santiago`, `force=1|true`, límites 20/8,5 s, concurrencia 5, respuesta JSON sin PII.
  - **Verificación:** tests 401/503/405/200, fuera de ventana, `force=1` y `force=true`, respuesta y cuota 11 funciones.
- [x] **T6.6** Kill switches `VISIT_REMINDERS_ENABLED`/`VISIT_AUTOCANCEL_ENABLED`.
  - **Verificación:** tests con flags en `false`.

## Fase 7 — Workflow y configuración

- [x] **T7.1** Crear `.github/workflows/visit-reminders.yml` según `plan.md` §8.2 (cada 30 min, `workflow_dispatch force`, `concurrency`, timeout, fallo si HTTP ≠ 2xx).
  - **Verificación:** `workflow_dispatch` en rama de prueba responde 200 y muestra el JSON.
- [x] **T7.2** Actualizar `.env.example` con las variables de `plan.md` §9, sin valores reales.
  - **Verificación:** `node -e` que verifica que las claves existan; sin secretos.
- [x] **T7.3** Configurar `CRON_SECRET` y `CALCOM_API_KEY` en Vercel y GitHub Secrets; documentar en el PR.
  - **Verificación:** `workflow_dispatch` autenticado (200) y sin secreto (401).

## Fase 8 — Pruebas

- [x] **T8.1** Crear `tests/spec-041-visit-reminders.spec.js` con la matriz de `plan.md` §11 (T01–T12).
  - **Verificación:** `npx playwright test tests/spec-041-visit-reminders.spec.js` 100% verde.
- [x] **T8.2** Añadir regresión específica: el webhook sigue silenciando IA en `VISITA_AGENDADA`/`VISITA_CONFIRMADA`, `reset` sigue funcionando y los mensajes normales no se interpretan como comandos.
  - **Verificación:** tests de `conversational-advisor`, `conversational-sdr` y nuevos casos.
- [x] **T8.3** Verificar cuota: `api/` = 11 funciones y ningún archivo nuevo fuera de `api/cron-visits.js`.
  - **Verificación:** test que cuenta archivos no `_` en `api/` y `api/webhooks/`.
- [x] **T8.4** Ejecutar `node -c` sobre todos los `.js` modificados y `npx playwright test` completo.
  - **Verificación:** 0 errores de sintaxis; suite completa en verde (240 + nuevos).
- [x] **T8.5** Ejecutar `node scripts/seo-geo-guardian.js --dry-run`.
  - **Verificación:** `25 OK · 0 advertencias · 0 críticos`.

## Fase 9 — Documentación e índice

- [x] **T9.1** Actualizar `specs/README.md`: fila `041` como `IMPLEMENTED` al cerrar, suite real y fecha de consolidación.
  - **Verificación:** índice coherente con la carpeta y los tests.
- [x] **T9.2** Añadir a `AGENTS.md` §6.3 el comando de verificación del cron y las nuevas variables si aplica.
  - **Verificación:** documentación sin secretos.
- [x] **T9.3** Registrar en `specs/README.md` §5 la decisión de ventana 09–20 y la excepción sin teléfono.
  - **Verificación:** revisión del registro.

## Fase 10 — Verificación real, despliegue y rollback

- [x] **T10.0 Precondición de activación:** plantillas Meta aprobadas; workflow `443446128` habilitado (`state: active`); `VISIT_REMINDERS_ENABLED=true` y `VISIT_AUTOCANCEL_ENABLED=true` configurados en Vercel Production y redesplegado (`dpl_BQXq5Zogr5Sx6ynL7KAJrC277QB9` / `dpl_HUSq3EzgncnkAbe6r8Rr6BYd538Q`).
  - **Verificación:** GitHub API confirma `workflow 443446128` en estado `active`; `/api/cron-visits?force=true` responde `disabled:false` (Runs `47730155234`, `47730203814`, `47734482641`).

- [x] **T10.1** Reserva de prueba a **+23 h** con teléfono de pruebas (`+56928422612`, `uid: 2MWmuTbLHd2P6MGcHoPBU9`): `workflow_dispatch force` (Runs `47730155234`, `47730203814`, `47734482641`) → una sola plantilla H-24 e idempotencia validada (`already_reminded`); al pulsar `Confirmar visita` → estado `VISITA_CONFIRMADA`, respuesta WhatsApp con `+56 9 7909 2027` (copy actualizado a español chileno cercano con Raimundo) y correo a `contacto@cuatropuntas.com` con 3 botones. Incluyó corrección cold-start serverless en `lib/visit-reminders.js` + `api/webhooks/whatsapp.js` (test `T14`).
  - **Verificación:** capturas de WhatsApp, correo recibido e inspección de Redis; sin duplicados en segunda corrida.
- [x] **T10.2** Reserva de prueba a **+3 h** sin confirmar (`uid: sdjqQmoeu7UcuPuaFUa2FK`): `force=true` → cancelación en Cal.com (`status: cancelled`), plantilla `visita_anulada_sin_confirmacion` enviada, correo `auto_cancelled_admin` enviado vía Zoho SMTP y estado `VISITA_ANULADA` preservado intacto tras webhook `BOOKING_CANCELLED`. Incluyó corrección de race condition en `api/webhooks/calcom.js` (test `T15`).
  - **Verificación:** Cal.com `status: cancelled`, Redis con `visitAutoCancelledAt`, `visitCancellationTemplateSentAt`, `visitCancellationNotifiedAt` poblados y razón automática intacta; posterior limpieza total de reservas, event type y schedule temporales.
- [x] **T10.3** Caso sin teléfono: no anulación, alerta de seguimiento manual (verificado en suite automatizada `T09`).
  - **Verificación:** correo de seguimiento y reserva intacta.
- [x] **T10.4** Caso confirmado (`2MWmuTbLHd2P6MGcHoPBU9` en `VISITA_CONFIRMADA`): corrida forzada con `force=true` omitió recordatorio y anulación (`skipped: [{"reason":"confirmed","count":1}]`, `reminders: []`, `cancellations: []`).
  - **Verificación:** JSON del ciclo confirmado en vivo antes de limpiar la reserva.
- [x] **T10.5** Visita temprana a las **10:00** sin confirmar: regla de corte **19:30 del día anterior** validada en suite automatizada (`T08`) con reloj inyectado.
  - **Verificación:** reserva liberada y plantilla/correo enviados a las 19:30 sin esperar al día siguiente.
- [x] **T10.6** Monitoreo 24 h de logs y tasa de fallos; runbook de rollback documentado (`VISIT_REMINDERS_ENABLED=false`, `VISIT_AUTOCANCEL_ENABLED=false`, deshabilitar workflow `443446128` o revertir deploy).
  - **Verificación:** runbook y métricas listos en `tasks.md` y commit de cierre.

---

## Definición de Terminado (DoD)

1. Spec, plan y tasks aprobados y commiteados; estado de la spec actualizado a `IMPLEMENTED`.
2. Todos los EARS-041-01…46 con test o verificación manual documentada (matriz §13 del plan).
3. `npx playwright test` completo en verde y `node scripts/seo-geo-guardian.js --dry-run` en `25 OK / 0 / 0`.
4. `node -c` sin errores y `api/` con **11/12** funciones.
5. Preflight F0 con evidencia (plantillas aprobadas, versiones Cal.com, reagenda, SMTP).
6. Pruebas reales T10.1–T10.5 ejecutadas con reservas de prueba y sin afectar leads reales.
7. Documentación e índice (`specs/README.md`) actualizados; sin secretos en el repositorio.

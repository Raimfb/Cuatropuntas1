# Spec 041: Recordatorio, Confirmación y Anulación Automática de Visitas Técnicas

**Estado:** `IMPLEMENTED` (Fases 1–9 completadas 2026-12-06; Fase 10 pendiente de plantillas Meta aprobadas)  
**Fecha:** 2026-12-05  
**Última consolidación:** 2026-12-06  
**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Metodología:** Spec-Driven Development (SDD) / EARS  
**Feature ID:** `041_recordatorio_confirmacion_visitas`  
**Número asignado:** `041` — siguiente correlativo libre. El `040` está absorbido por `004` (`REQ-040-03/04`), `030` (`REQ-040-02`) y `037` (`REQ-040-01`), por lo que **no se reutiliza** (ver [`specs/README.md`](../README.md) §2).  
**Specs relacionadas:** `001` (motor/quote), `020` (correos y alertas), `021` (Cal.com), `035` (DOM), `037` (agente/SDR y silencio), `038` (nurturing), `039` (visita técnica/Drive).  
**Specs absorbidas:** Ninguna (spec independiente; el `040` histórico está absorbido por `004`/`030`/`037` y no se reutiliza).  
**Suites de pruebas:** `tests/spec-041-visit-reminders.spec.js` (13 casos T01–T13, implementada).  
**Archivos gobernados (al aprobar):** `lib/meta-client.js`, `lib/leads-state.js`, `lib/visit-flow.js` (nuevo), `lib/visit-notifications.js` (nuevo), `lib/visit-reminders.js` (nuevo), `api/webhooks/whatsapp.js`, `api/webhooks/calcom.js`, `api/cron-visits.js` (nuevo), `.github/workflows/visit-reminders.yml` (nuevo), `.env.example`, `tests/spec-041-visit-reminders.spec.js` (nuevo).  
**Fuera de alcance:** matriz de precios/cotizador, UI pública, creación de plantillas en Meta (manual), cambios al embudo SDR, migración de datos históricos.

---

## 1. Contexto, Diagnóstico y Restricciones

### 1.1. Situación actual verificada

1. `api/webhooks/calcom.js` procesa **solo** `BOOKING_CREATED`: persiste `bookingId`, `bookingTitle`, `bookingDate` (fecha ya formateada `es-CL`), transiciona el lead a `VISITA_AGENDADA` y envía un WhatsApp *free-form* con el número del Director Técnico (`+56 9 7909 2027`) y una alerta interna por WhatsApp. **No** captura `start`/`end` ISO, `location`, `status` ni eventos de cancelación/reagendamiento.
2. `api/webhooks/whatsapp.js` solo lee `message.text.body` y `caption`; descarta `type: "button"` e `interactive`. Además, si el lead está en `VISITA_AGENDADA`, la regla de silencio (`canBotReply`) corta el mensaje **antes** de cualquier interpretación.
3. `lib/meta-client.js` solo envía `type: "text"`; no existe `sendWhatsAppTemplate`, por lo que no se puede escribir fuera de la ventana de 24 horas.
4. `lib/leads-state.js` persiste el lead con TTL de 14 días (memoria + KV/Upstash) y permite campos extra por *spread*, pero no tiene campos de confirmación/recordatorio ni búsqueda por `bookingId`; `canBotReply` solo silencia `VISITA_AGENDADA`.
5. No existe motor H-24/corte, ni endpoint de cron, ni workflow. `vercel.json` ya usa el único cron diario de Hobby (`nurturing-cron`), por lo que el recordatorio periódico debe ejecutarse desde GitHub Actions.
6. Cuota serverless actual: **10 funciones** en `api/` (sin contar `_*.js`). Presupuesto: **máximo 1 función nueva** → **11/12**. Toda la lógica auxiliar vivirá en `lib/`.

### 1.2. Campos de Cal.com y estado: existentes vs. faltantes

| Dato requerido | ¿Existe hoy? | Dónde / observación | Acción propuesta |
| :--- | :--- | :--- | :--- |
| UID de la reserva | ✅ | `payload.uid` → `bookingId` | Reutilizar como clave idempotente |
| Título / motivo | ✅ | `payload.title` → `bookingTitle` | Reutilizar |
| Fecha/hora legible | ✅ | `bookingDate` (string `es-CL`) | Conservar para correos |
| Inicio/fin máquina | ❌ | Solo string formateado | Agregar `bookingStartISO`, `bookingEndISO` |
| Zona horaria | ❌ | Asumir `America/Santiago` | Agregar `bookingTimeZone` |
| Dirección / ubicación | ❌ | `payload.location` no se persiste; Cal.com v2 lo expone como string y como objeto `bookingFieldsResponses.location.{value,optionValue}` | Agregar `bookingLocation` (resolver `location` → `bookingFieldsResponses.location.optionValue` → `.value`) |
| Estado Cal.com | ❌ | No se persiste | Agregar `bookingStatus` (`accepted`, `cancelled`, …) |
| Teléfono del lead | ✅/parcial | `responses.phone`/`telefono`/`attendee.phoneNumber` | Reutilizar; puede faltar (ver §2.7) |
| Email/nombre del lead | ✅ | `attendees[0]` | Reutilizar |
| Proyecto cotizado (tipo, m², materialidad, comuna, UF) | ✅ | Lead `lead:<phone>`/`lead:email:<email>` | Reutilizar en correos |
| Notas del lead | ✅ | `notas` | Reutilizar |
| Estado del lead | ✅/parcial | `estado`: `COTIZADO`, `EN_CONVERSACION`, `VISITA_AGENDADA` | Agregar `VISITA_CONFIRMADA` y `VISITA_ANULADA` |
| Silencio IA | ✅/parcial | `canBotReply` silencia solo `VISITA_AGENDADA` | Silenciar también `VISITA_CONFIRMADA` |
| Búsqueda por reserva | ❌ | Solo teléfono/email | Agregar `findLeadByBookingId` |
| Confirmación | ❌ | — | `visitConfirmedAt`, `visitConfirmedVia`, `visitConfirmationNotifiedAt` |
| Recordatorio H-24 | ❌ | — | `visitReminder24SentAt`, `visitReminder24Template`, `visitReminder24AttemptedAt` |
| Anulación por corte | ❌ | — | `visitAutoCancelledAt`, `visitCancellationReason`, `visitCancellationTemplateSentAt`, `visitCancellationNotifiedAt` |
| Corrección | ❌ | — | `awaitingVisitCorrection`, `visitCorrectionRequestedAt`, `visitCorrectionText`, `visitCorrectionReceivedAt`, `visitCorrectionNotifiedAt` |
| Reagendamiento | ❌ | — | `visitRescheduleRequestedAt`, `visitRescheduleNotifiedAt` |
| Envío de plantillas | ❌ | `lib/meta-client.js` solo `text` | Nuevo `sendWhatsAppTemplate` |
| Lectura de botones | ❌ | Webhook descarta `button`/`interactive` | Nueva extracción de comandos |
| Listado/cancelación Cal.com | ❌ | Solo configuración de event types | Cliente en `lib/visit-reminders.js` |
| Correos de visita | ❌ | `api/quote.js` tiene builders propios | Nuevo `lib/visit-notifications.js` |
| Cron + workflow | ❌ | Solo `nurturing-cron` diario | `api/cron-visits.js` + GH Actions |
| Secretos/config | ❌/parcial | `CAL_WEBHOOK_SECRET` existe; `CALCOM_API_KEY`, `CRON_SECRET`, plantillas no están en `.env.example` | Documentar y configurar |

### 1.3. Restricciones arquitectónicas

- **Vercel Hobby:** máximo 1 función nueva (`api/cron-visits.js`), total 11/12; sin cron horario nativo (Hobby solo diario) → GitHub Actions.
- **Ventana de 24 h de Meta:** fuera de ella solo se puede escribir con plantillas aprobadas (`type: "template"`); dentro de ella, texto libre.
- **Cal.com API v2 versionada:** `GET /v2/bookings` exige `cal-api-version: 2026-05-01`; `POST /v2/bookings/{uid}/cancel` exige `cal-api-version: 2026-02-25` (documentación oficial citada en `plan.md` §4). Las versiones se parametrizan por entorno para absorber cambios del proveedor.
- **Persistencia fail-safe (Constitución IV):** el estado del lead se persiste antes de despachar WhatsApp/correo; los flags de idempotencia se escriben en `lead:<phone>`/`lead:email:<email>`.
- **Zona horaria:** todos los cálculos y formatos usan `America/Santiago`; el cron puede invocarse en UTC sin desfasar H-24/corte (DST incluido).

---

## 2. Requisitos Funcionales (EARS)

### 2.1. Cliente de plantillas (`lib/meta-client.js`)

- **[EARS-041-01] Envío de plantilla:** `THE` módulo `lib/meta-client.js` `SHALL` exportar `sendWhatsAppTemplate({ to, templateName, languageCode, bodyParams, phoneNumberId })` que envíe a Meta Graph API v20.0 un payload `type: "template"` con `template.name`, `template.language.code` y `components:[{ type:"body", parameters:[{type:"text", text}] }]` en el orden recibido.
- **[EARS-041-02] Catálogo cerrado:** `WHEN` `templateName` no pertenezca a `{confirmacion_visita_tecnica, visita_anulada_sin_confirmacion}`, `THE` cliente `SHALL` rechazar el envío sin llamar a Meta y retornar `{ success:false, error:'TEMPLATE_NOT_ALLOWED' }`.
- **[EARS-041-03] Saneamiento y límites:** `THE` cliente `SHALL` normalizar `to` a dígitos E.164, limitar a 10 parámetros, truncar cada parámetro a 300 caracteres, eliminar saltos de línea y usar `languageCode = process.env.WHATSAPP_TEMPLATE_LANG || 'es'` cuando no se especifique.
- **[EARS-041-04] Modo mock y trazabilidad:** `IF` no existe `WHATSAPP_TOKEN` (o es `mock`/`test`), `THE` cliente `SHALL` registrar el envío en `getSentMessages()` con `{ to, type:'template', templateName, languageCode, bodyParams, phoneId, timestamp, text }`, donde `text` es una vista previa legible para pruebas, y retornar `{ success:true, mocked:true }`.
- **[EARS-041-05] Resiliencia:** `IF` Meta responde error o expira (timeout 5 s), `THE` cliente `SHALL` retornar `{ success:false, error }` sin lanzar excepción; el llamador decide reintento/aviso.

### 2.2. Plantillas aprobadas en Meta (contrato externo obligatorio)

- **[EARS-041-06] `confirmacion_visita_tecnica` (Utility, `es`):** cuerpo con **3 parámetros** en este orden: `{{1}}` nombre, `{{2}}` fecha/hora (`es-CL`, `America/Santiago`), `{{3}}` dirección o comuna. La advertencia de anulación es **texto fijo** en el cuerpo (no variable) para maximizar la aprobación como `UTILITY`: *"Si no confirmas, la visita se anulará automáticamente: para visitas antes de las 12:00, el día anterior a las 19:30; para visitas desde las 12:00, 4 horas antes. El bloque quedará liberado."* Debe incluir **3 quick replies** con textos visibles exactos: “Confirmar visita”, “Corregir datos” y “Reagendar”. Los payloads `CONFIRMAR_VISITA`/`CORREGIR_DATOS`/`REAGENDAR` son opcionales (la UI de Meta Business Suite no siempre expone el campo `payload`); `normalizeVisitCommand` acepta tanto el payload como el texto visible.
- **[EARS-041-07] `visita_anulada_sin_confirmacion` (Utility, `es`):** cuerpo con 3 parámetros: `{{1}}` nombre, `{{2}}` fecha/hora, `{{3}}` enlace oficial de reagendamiento. Texto fijo: la visita no se confirmó dentro del plazo (19:30 del día anterior para visitas antes de las 12:00; 4 horas antes para visitas desde las 12:00) y el bloque fue liberado. Sin botones.
- **[EARS-041-08] Nombres configurables:** `THE` sistema `SHALL` leer los nombres desde `WA_TEMPLATE_CONFIRM_24H` y `WA_TEMPLATE_CANCEL_4H` (defaults exactos de EARS-041-06/07) y el idioma desde `WHATSAPP_TEMPLATE_LANG` (default `es`). La creación/aprobación de plantillas en Meta Business Suite es un **preflight manual** (Fase 0 de `tasks.md`), no código.

### 2.3. Recepción de botones y comandos (`api/webhooks/whatsapp.js`)

- **[EARS-041-09] Extracción multicanal:** `THE` webhook `SHALL` extraer el contenido de `messages[]` en este orden: `button.payload` → `button.text`; `interactive.button_reply.id` → `.title`; `interactive.list_reply.id` → `.title`; `text.body`; `caption`. `IF` no hay contenido reconocible, `THE` webhook `SHALL` ignorar el mensaje y responder `200 EVENT_RECEIVED` (comportamiento actual).
- **[EARS-041-10] Normalización:** `THE` sistema `SHALL` normalizar el comando con `NFD`, eliminación de diacríticos, minúsculas, `trim` y colapso de espacios, y mapear los alias de la tabla §3.2 a `CONFIRMAR_VISITA`, `CORREGIR_DATOS` o `REAGENDAR`.
- **[EARS-041-11] Precedencia de comandos de visita:** `WHEN` el lead tenga una reserva activa (`bookingId` + `bookingStartISO`) y el mensaje sea un comando de visita, `THE` webhook `SHALL` atenderlo **antes** del comando `reset`, del silencio IA (`canBotReply`) y del enrutamiento SDR/consultor, y luego `continue` al siguiente mensaje.
- **[EARS-041-12] Guarda de números:** `THE` alias numéricos (`1`, `2`, `3`) `SHALL` aceptarse **solo** si el lead tiene `awaitingConfirmation === true` (plantilla H-24 enviada), para no secuestrar conversaciones normales.
- **[EARS-041-13] Captura de corrección:** `IF` `awaitingVisitCorrection === true` y el mensaje no es un comando de visita, `THE` webhook `SHALL` tratarlo como texto de corrección (máx. 500 caracteres) antes de cualquier respuesta de IA, registrarlo y notificar.

### 2.4. Confirmación (`Confirmar visita`)

- **[EARS-041-14] Estado:** `WHEN` se confirme una visita válida, `THE` sistema `SHALL` persistir `estado = "VISITA_CONFIRMADA"`, `visitConfirmedAt`, `visitConfirmedVia` (`button`/`interactive`/`text`), `awaitingConfirmation=false`, `awaitingVisitCorrection=false` y `visitLastActionAt`, y hacer `flush` al KV antes de despachar mensajes.
- **[EARS-041-15] Respuesta al lead (ventana 24 h abierta):** `THE` sistema `SHALL` responder por WhatsApp texto libre que incluya: confirmación explícita de la visita, fecha/hora, dirección (o comuna si no hay dirección), la presentación cercana de **Raimundo** (quien se encargará de la visita técnica) con el número **`+56 9 7909 2027`** para coordinar la llegada y el acceso al lugar (sin usar "Director Técnico") y la frase *"te avisaremos cuando esté cerca"*.
- **[EARS-041-16] Correo interno a Raimundo:** `THE` sistema `SHALL` enviar un correo HTML inmediato a `VISIT_ALERT_EMAIL || ADMIN_EMAIL || contacto@cuatropuntas.com` con asunto `✅ Visita CONFIRMADA — {nombre} — {fecha corta}` y el detalle: nombre, teléfono, email, comuna, tipo de proyecto, materialidad comercial, m², rango UF, notas, fecha/hora, dirección y UID de reserva.
- **[EARS-041-17] Tres botones obligatorios:** el correo de confirmación `SHALL` incluir exactamente 3 botones con estos destinos:
  1. **Contactar ahora por WhatsApp** → `https://wa.me/{telefonoLead}?text=` + `encodeURIComponent("Hola {nombre}, soy Raimundo de Constructora Cuatropuntas. Te contacto por tu visita técnica del {fecha}. ¿Coordinamos la llegada y el acceso al lugar?")`.
  2. **Avisar que estoy cerca** → `https://wa.me/{telefonoLead}?text=` + `encodeURIComponent("Hola {nombre}, soy Raimundo. Voy en camino a tu propiedad y llegaré en aproximadamente 15 a 20 minutos.")`.
  3. **Abrir dirección en Google Maps** → `https://www.google.com/maps/search/?api=1&query=` + `encodeURIComponent("{dirección}, {comuna}, Chile")`.
  `IF` no existe teléfono del lead, los botones 1 y 2 `SHALL` omitirse y mostrarse la leyenda “Sin teléfono registrado”; el botón de Maps se mantiene.
- **[EARS-041-18] Independencia de canales:** `IF` el correo falla o SMTP no está configurado, la confirmación y la respuesta por WhatsApp `SHALL` completarse igualmente; se registra `visitConfirmationEmailStatus` y se emite log estructurado sin datos personales completos.
- **[EARS-041-19] Idempotencia:** `IF` el lead ya está `VISITA_CONFIRMADA` y vuelve a pulsar confirmar, `THE` sistema `SHALL` responder un acuse breve (“Tu visita ya está confirmada para …”) y **no** reenviar el correo ni duplicar el WhatsApp de confirmación dentro de 10 minutos.

### 2.5. Corrección de datos (`Corregir datos`)

- **[EARS-041-20] Solicitud:** `WHEN` el lead pulse `Corregir datos`, `THE` sistema `SHALL` persistir `awaitingVisitCorrection=true`, `visitCorrectionRequestedAt`, responder pidiendo **un solo mensaje** con el dato a corregir (fecha/hora, dirección o datos de contacto) y enviar correo interno `✏️ Corrección solicitada — {nombre}` con los datos actuales y la reserva.
- **[EARS-041-21] Registro:** `WHEN` llegue el siguiente mensaje con `awaitingVisitCorrection=true`, `THE` sistema `SHALL` guardar `visitCorrectionText` (saneado, máx. 500), `visitCorrectionReceivedAt`, `awaitingVisitCorrection=false`, responder “Recibido… el equipo revisará la corrección” y enviar correo interno `📝 Corrección recibida — {nombre}` con el texto exacto y la reserva. **No** se modifica Cal.com automáticamente: la corrección se aplica por operación humana (decisión §4.3).

### 2.6. Reagendamiento (`Reagendar`)

- **[EARS-041-22] Enlace oficial:** `WHEN` el lead pulse `Reagendar`, `THE` sistema `SHALL` responder con el enlace `CALCOM_BOOKING_URL?rescheduleUid={bookingId}` (default `https://cal.com/cuatropuntas.com/visita-tecnica`), persistir `visitRescheduleRequestedAt` y enviar correo interno `🔁 Reagendamiento solicitado — {nombre}` con el enlace y los datos de la reserva.
- **[EARS-041-23] Sincronización posterior:** `WHEN` Cal.com emita `BOOKING_CREATED`/`BOOKING_RESCHEDULED` con un nuevo `uid`, `THE` webhook de Cal.com `SHALL` reemplazar `bookingId`, `bookingStartISO`, `bookingEndISO`, `bookingLocation`, `bookingStatus`, limpiar todos los flags de recordatorio/confirmación/anulación y volver a `VISITA_AGENDADA`. `WHEN` emita `BOOKING_CANCELLED`, `THE` sistema `SHALL` marcar `VISITA_ANULADA` y `bookingStatus="cancelled"` sin enviar plantillas.

### 2.7. Motor H-24 / corte (`api/cron-visits.js` + `lib/visit-reminders.js`)

- **[EARS-041-24] Una sola función y autenticación:** `THE` endpoint `POST|GET /api/cron-visits` `SHALL` ser la **única** Serverless Function nueva (total 11/12), exigir `Authorization: Bearer ${CRON_SECRET}` con comparación en tiempo constante y responder `401` sin ejecutar efectos si falta o no coincide. `IF` `CRON_SECRET` no está configurado, `SHALL` responder `503` (fail-closed).
- **[EARS-041-25] Ventana de despacho:** `THE` motor `SHALL` operar solo entre **09:00 y 20:00 `America/Santiago`** (todos los días, para cubrir visitas de lunes) y responder `200 { skipped:"outside_window" }` fuera de ella. `?force=1` **o** `?force=true` con secreto válido `SHALL` omitir la ventana para operación manual (paridad con el input booleano de GitHub Actions). El workflow de GitHub Actions se ejecuta **cada 30 minutos** (`*/30 * * * *`) para capturar el corte de 19:30; la ventana exacta vive en el endpoint para ser inmune a DST.
- **[EARS-041-26] Fuente de candidatos:** `THE` motor `SHALL` obtener reservas `upcoming` desde Cal.com (`GET /v2/bookings?status=upcoming&afterStart={now-1h}&beforeEnd={now+26h}&limit=100`, cabecera `cal-api-version` configurable con default `2026-05-01`), paginando hasta 5 páginas, y `SHALL` fusionarlas por `bookingId` con los leads persistidos (`scanAllLeadRecords`) en estados `VISITA_AGENDADA`/`VISITA_CONFIRMADA`. Si Cal.com falla, `SHALL` operar solo con estado persistido y reportar `degraded:true`; si tampoco hay estado, `503`.
- **[EARS-041-27] Lead inexistente:** `IF` una reserva de Cal.com no tiene lead persistido pero trae email o teléfono, `THE` motor `SHALL` crear/actualizar el lead con `estado="VISITA_AGENDADA"`, `visitSource="calcom_api"` y los datos de la reserva **antes** de despachar (Constitución IV). Si no hay email ni teléfono, `SHALL` omitirla y contar `uncontactable`.
- **[EARS-041-28] Recordatorio H-24:** `WHEN` `0 < start - now <= 24h`, aún no se alcanzó el corte de anulación (EARS-041-46), el lead no está confirmado y no existe `visitReminder24SentAt`, `THE` motor `SHALL` enviar `confirmacion_visita_tecnica` con `[nombre, fechaHora, dirección]`, marcar `visitReminder24AttemptedAt` antes del envío y `visitReminder24SentAt`/`visitReminder24Template`/`awaitingConfirmation=true` al confirmar éxito.
- **[EARS-041-29] Idempotencia H-24:** `IF` ya existe `visitReminder24SentAt`, o existe `visitReminder24AttemptedAt` con antigüedad menor a 15 minutos, `THE` motor `SHALL` omitir el envío. Si el envío falla, `SHALL` limpiar el intento y reintentar en la siguiente corrida (máx. 3 intentos registrados en `visitReminder24Failures`).
- **[EARS-041-30] Anulación por corte:** `WHEN` `now >= cutoff(start)` (EARS-041-46), `start > now` y el lead no está confirmado (`visitConfirmedAt` ausente y `estado !== "VISITA_CONFIRMADA"`), `THE` motor `SHALL`: (1) llamar `POST /v2/bookings/{bookingId}/cancel` con `cal-api-version` default `2026-02-25` y `{ cancellationReason: "Anulación automática: visita no confirmada antes del corte (Spec 041)" }`; (2) solo si la cancelación responde éxito, marcar `visitAutoCancelledAt`, `visitCancellationReason`, `estado="VISITA_ANULADA"`, `bookingStatus="cancelled"`; (3) enviar `visita_anulada_sin_confirmacion` con `[nombre, fechaHora, enlaceReagenda]` si hay teléfono; (4) enviar correo interno `⚠️ Visita anulada por falta de confirmación — {nombre}` indicando bloque liberado. No se envía correo al lead: un lead sin teléfono nunca llega a esta rama (EARS-041-32).
- **[EARS-041-31] Precedencia y solapamiento:** `IF` por caída del cron una visita entra simultáneamente en la ventana de recordatorio H-24 y en el corte de anulación, `THE` motor `SHALL` aplicar **solo** la anulación (no enviar recordatorio cuando ya corresponde anular).
- **[EARS-041-32] Sin teléfono:** `IF` el lead no tiene teléfono válido, `THE` motor `SHALL` **no** enviar plantilla, **no** anular automáticamente (ni por H-24 ni por corte) y `SHALL` marcar `visitManualFollowUpRequired=true` + correo interno “Visita sin WhatsApp: llamar al lead”. La anulación automática exige canal WhatsApp (decisión §4.2).
- **[EARS-041-33] Límites de ejecución:** `THE` motor `SHALL` procesar máximo 20 acciones por corrida con concurrencia ≤5, presupuesto interno ≤8,5 s y devolver `{ success, window, scanned, candidates, reminders, cancellations, skipped, errors, degraded, durationMs, hasMore }` sin PII (teléfonos/emails enmascarados).
- **[EARS-041-34] Aislamiento de fallos:** cada reserva se procesa en `try/catch`; un error no aborta el resto. Si Cal.com rechaza la cancelación, `SHALL` no marcar anulada ni enviar plantilla, y `SHALL` alertar por correo `🛠️ Error anulando reserva` (máx. 1 alerta por reserva/hora).
- **[EARS-041-35] Kill switches:** `VISIT_REMINDERS_ENABLED` y `VISIT_AUTOCANCEL_ENABLED` (default `true`) `SHALL` permitir desactivar recordatorios y/o anulación sin desplegar; con `false`, el endpoint reporta `disabled:true` y no ejecuta la acción correspondiente.

### 2.8. Estado, silencio y persistencia (`lib/leads-state.js`)

- **[EARS-041-36] Esquema:** `setLeadState` `SHALL` preservar los nuevos campos de visita entre actualizaciones (patrón actual de campos preservados) y `SHALL` exponer `findLeadByBookingId(bookingId)` que hidrata en KV si es necesario.
- **[EARS-041-37] Silencio IA:** `canBotReply` `SHALL` retornar `false` para `VISITA_AGENDADA` **y** `VISITA_CONFIRMADA`, y `true` para `VISITA_ANULADA`, `COTIZADO` y `EN_CONVERSACION`.
- **[EARS-041-38] TTL:** los flags de visita viven dentro del registro del lead con el TTL actual de 14 días; no se crean claves nuevas por visita (se evita multiplicar registros KV).

### 2.9. Correos y seguridad

- **[EARS-041-39] Escapado:** todo valor dinámico en HTML `SHALL` escaparse con `escapeHtml` (`lib/drive-storage.js`); nombres, notas, direcciones y textos de corrección no pueden inyectar HTML/JS.
- **[EARS-041-40] Remitente y transporte:** `THE` transporte `SHALL` reutilizar Zoho SMTP (`ZOHO_USER`/`ZOHO_PASS`), `from` “Constructora Cuatropuntas”, y `VISIT_ALERT_EMAIL` como destinatario (fallback `ADMIN_EMAIL`, luego `contacto@cuatropuntas.com`). Sin credenciales: log + estado de fallo, nunca excepción no capturada.
- **[EARS-041-41] Privacidad en logs:** `THE` sistema `SHALL` registrar `bookingId`, acción y resultado, pero `SHALL` enmascarar teléfono (`5696***777`) y email (`le***@dominio.cl`) en logs y respuesta HTTP.

### 2.10. Workflow, configuración y pruebas

- **[EARS-041-42] GitHub Actions:** `.github/workflows/visit-reminders.yml` `SHALL` ejecutarse **cada 30 minutos** (`cron: '*/30 * * * *'`) y por `workflow_dispatch` con input `force`, invocar `POST https://www.cuatropuntas.com/api/cron-visits` con `Authorization: Bearer ${{ secrets.CRON_SECRET }}`, `concurrency: visit-reminders`, `timeout-minutes: 5`, y fallar el job si el HTTP no es 2xx.
- **[EARS-041-43] Configuración:** `.env.example` `SHALL` documentar `CALCOM_API_KEY`, `CALCOM_BOOKINGS_API_VERSION` (`2026-05-01`), `CALCOM_CANCEL_API_VERSION` (`2026-02-25`), `CALCOM_BOOKING_URL`, `CRON_SECRET`, `VISIT_ALERT_EMAIL`, `WA_TEMPLATE_CONFIRM_24H`, `WA_TEMPLATE_CANCEL_4H`, `WHATSAPP_TEMPLATE_LANG`, `VISIT_REMINDERS_ENABLED`, `VISIT_AUTOCANCEL_ENABLED`, sin valores reales.
- **[EARS-041-44] Contrato de respuesta:** `api/cron-visits.js` `SHALL` responder JSON con los campos de EARS-041-33, `200` en ejecución normal (incluido `degraded`), `401` sin secreto, `503` por configuración/fuentes no disponibles y `405` para métodos no permitidos.
- **[EARS-041-45] Pruebas obligatorias:** `tests/spec-041-visit-reminders.spec.js` `SHALL` cubrir los escenarios de §5 (plantillas, botones, confirmación, corrección, reagenda, idempotencia, cron H-24/corte, no-teléfono, fallos Cal.com, escapado, regla de corte anticipado, cuota de funciones). La suite completa (`npx playwright test`) y `node scripts/seo-geo-guardian.js --dry-run` `SHALL` seguir en verde.
- **[EARS-041-46] Corte anticipado para visitas antes de las 12:00:** `THE` motor `SHALL` calcular el instante de anulación `cutoff(start)` en `America/Santiago`: `IF` la hora local de inicio es anterior a las 12:00, `cutoff` = **19:30 del día anterior**; `ELSE`, `cutoff` = `start - 4h`. La anulación se ejecuta cuando `now >= cutoff` y `start > now` (EARS-041-30); el recordatorio H-24 no se altera y se omite si el corte ya se alcanzó. El workflow corre cada 30 minutos para capturar el corte de 19:30 (EARS-041-42).

---

## 3. Contratos operativos

### 3.1. Payload de plantilla (Meta Graph API v20.0)

```json
{
  "messaging_product": "whatsapp",
  "recipient_type": "individual",
  "to": "569XXXXXXXX",
  "type": "template",
  "template": {
    "name": "confirmacion_visita_tecnica",
    "language": { "code": "es" },
    "components": [
      {
        "type": "body",
        "parameters": [
          { "type": "text", "text": "María Fernanda Soto" },
          { "type": "text", "text": "martes 8 de diciembre a las 10:00 hrs" },
          { "type": "text", "text": "Av. Los Trapenses 1234, Lo Barnechea" }
        ]
      }
    ]
  }
}
```

### 3.2. Matriz de comandos

| Comando canónico | Payload de botón | Texto aceptado (normalizado) | Numérico (solo `awaitingConfirmation`) |
| :--- | :--- | :--- | :--- |
| `CONFIRMAR_VISITA` | `CONFIRMAR_VISITA` | `confirmar visita`, `confirmar`, `confirmo`, `visita confirmada` | `1` |
| `CORREGIR_DATOS` | `CORREGIR_DATOS` | `corregir datos`, `corregir`, `cambiar datos` | `2` |
| `REAGENDAR` | `REAGENDAR` | `reagendar`, `reagendar visita`, `cambiar fecha` | `3` |

### 3.3. Estados y transiciones

```text
COTIZADO ──► EN_CONVERSACION ──► VISITA_AGENDADA ──► VISITA_CONFIRMADA
                                     │
                                     ├── corte (19:30 previo si <12:00; H-4 si ≥12:00) ──► VISITA_ANULADA
                                     ├── BOOKING_CANCELLED ──► VISITA_ANULADA
                                     └── BOOKING_RESCHEDULED / nuevo uid ──► VISITA_AGENDADA
```

### 3.4. Contrato Cal.com (resumen)

| Operación | Request | Cabecera | Respuesta usada |
| :--- | :--- | :--- | :--- |
| Listar próximas | `GET https://api.cal.com/v2/bookings?status=upcoming&afterStart={ISO-1h}&beforeEnd={ISO+26h}&limit=100` (+`cursor`) | `Authorization: Bearer CALCOM_API_KEY`, `cal-api-version: 2026-05-01` | `data[].uid,start,end,status,location,attendees[].{name,email,phoneNumber},bookingFieldsResponses,title` |
| Cancelar | `POST https://api.cal.com/v2/bookings/{uid}/cancel` body `{ "cancellationReason": "..." }` | `cal-api-version: 2026-02-25` | `status:"success"` |

**Cálculo de `cutoff` (EARS-041-46):** con la hora local de `start` en `America/Santiago`: si `hour < 12`, `cutoff` = día calendario anterior a las 19:30; si `hour >= 12`, `cutoff = start - 4h`. El motor evalúa primero el corte y solo después el recordatorio H-24.

Referencias oficiales: [Get all bookings](https://cal.com/docs/api-reference/v2/bookings/get-all-bookings) y [Cancel a booking](https://cal.com/docs/api-reference/v2/bookings/cancel-a-booking).

---

## 4. Decisiones Aprobadas (2026-12-05)

1. **Ventana de despacho 09:00–20:00 todos los días (incluye fin de semana):** aprobada; necesaria para enviar H-24 de una visita de lunes (domingo) y evitar mensajes nocturnos; el workflow corre **cada 30 minutos** y el endpoint aplica el guard.
2. **Lead sin teléfono:** aprobada; no se envía plantilla y **no se anula automáticamente** (no puede confirmar por WhatsApp); se alerta a Raimundo para llamada manual.
3. **Corrección:** aprobada; se registra y se notifica; **no** se actualiza Cal.com automáticamente (evita mover reservas sin control humano).
4. **Enlace de reagendamiento:** aprobado; se usa el patrón público `CALCOM_BOOKING_URL?rescheduleUid={uid}`; validado en F0.5 con una reserva real.
5. **Versiones Cal.com:** aprobadas; `2026-05-01` (listar) y `2026-02-25` (cancelar) verificadas en F0.3; parametrizadas por env para cambios del proveedor.
6. **Destinatario de correos y botones:** aprobada; `VISIT_ALERT_EMAIL` configurado inicialmente a `contacto@cuatropuntas.com` (cambiar si Raimundo usa otro buzón). Los botones 1 y 2 abren el chat con **el teléfono del lead** y el texto prellenado se presenta como Raimundo; el número real del Director se entrega al lead en la respuesta de WhatsApp de EARS-041-15.

---

## 5. Criterios de Aceptación Verificables

1. `sendWhatsAppTemplate` produce el payload exacto de §3.1, rechaza plantillas no permitidas, soporta mock y timeout; tests unitarios verdes.
2. El webhook procesa `button`, `interactive.button_reply`, `interactive.list_reply` y texto equivalente; los alias numéricos solo operan con `awaitingConfirmation=true`.
3. `Confirmar visita` deja el lead en `VISITA_CONFIRMADA`, responde con fecha, dirección, `+56 9 7909 2027` y “te avisaremos cuando esté cerca”, y envía un único correo con **3 botones** cuyos `href` cumplen EARS-041-17.
4. `Corregir datos` activa la captura, registra el siguiente mensaje y envía ambos correos; no modifica Cal.com.
5. `Reagendar` entrega el enlace con `rescheduleUid={bookingId}` y notifica.
6. Doble clic de confirmación no duplica correo ni WhatsApp en 10 minutos.
7. `GET/POST /api/cron-visits` sin `CRON_SECRET` → `401`; fuera de ventana → `200 { skipped:"outside_window" }`; con `force=1` **o** `force=true` y secreto → ejecuta.
8. H-24: una sola plantilla por reserva; dos corridas seguidas no duplican.
9. Corte sin confirmar: cancela vía Cal.com, envía plantilla de anulación, deja `VISITA_ANULADA` y notifica “bloque liberado”; si Cal.com falla, no marca anulada ni envía plantilla y alerta.
10. Confirmada: ni recordatorio ni anulación.
11. Sin teléfono: no plantilla, no anulación, alerta de seguimiento manual.
12. Cal.com caído: opera con estado persistido y reporta `degraded:true`; sin estado → `503`.
13. Correos escapados (XSS en nombre/notas/dirección) y sin PII completa en logs.
14. `api/` mantiene **11/12** funciones (solo `api/cron-visits.js` nueva).
15. `npx playwright test` (suite completa) y `node scripts/seo-geo-guardian.js --dry-run` en verde; sin regresiones en `Spec 021/035/037/038/039`.
16. Corte anticipado: una visita a las 10:00 sin confirmar se anula a las **19:30 del día anterior**; una visita a las 15:00 se anula a las **11:00** del mismo día (H-4); una visita a las 12:00 usa H-4.

---

## 6. Riesgos y Mitigaciones

| Riesgo | Impacto | Mitigación |
| :--- | :--- | :--- |
| Plantilla Meta no aprobada o con botones distintos | H-24 no envía / botones no llegan | Preflight Fase 0 con captura de pantalla de Meta; validar textos visibles `Confirmar visita`/`Corregir datos`/`Reagendar`; alerta si Meta devuelve error |
| Cambio de versión API Cal.com | Listar/cancelar fallan | Versiones por env, preflight con reserva real, fallback a estado persistido |
| Anulación automática errónea | Pérdida de visita y molestia | Flags de idempotencia, solo si no confirmado, kill switch `VISIT_AUTOCANCEL_ENABLED`, correo de “bloque liberado” |
| Retraso del workflow en el corte 19:30 | La anulación podría ejecutarse después de las 20:00 (fuera de ventana) | Cron cada 30 min, corte a las 19:30 con 30 min de margen, guard de ventana y monitoreo de duración; documentar en runbook |
| Lead sin WhatsApp | Nunca confirma | Excepción §4.2 + alerta manual |
| Cron caído | Recordatorios perdidos | Catch-up en ventana 26h; marcar `visitManualFollowUpRequired` si H-24 ya pasó sin envío |
| Duplicados por reintentos de Meta/GH | Spam al lead | Idempotencia por flags + ventana de 15 min + `concurrency` del workflow |
| Fuga de PII en logs | Privacidad | Enmascarado y respuesta sin datos completos |

---

## 7. Fuera de Alcance

- Cambios de precios, cotizador, PDF o wizard.
- Implementación de UI para reagendar dentro del sitio.
- Recordatorios por email al lead como canal principal (solo WhatsApp; si no hay teléfono se alerta a operación y no se anula).
- Sincronización bidireccional completa con Cal.com (solo creación/cancelación/reagendamiento y lectura de reservas).
- Creación automática de plantillas en Meta (siempre manual).

# Spec 038: Secuencia Automatizada de Nurturing por Email (3 Correos Segmentados en 4 Perfiles)

**Estado:** IMPLEMENTED  
**Última consolidación:** 2026-12-21  
**Fecha original:** 2026-11-17  
**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Suites de pruebas:** `tests/spec-038-email-nurturing.spec.js`, `tests/spec-038-historical-import.spec.js`  
**Archivos gobernados:** `lib/leads-state.js`, `api/_emailNurturing.js`, `api/contact.js`, `api/quote.js`, `api/webhooks/calcom.js`, `vercel.json`, `scripts/import-historical-leads.js`, `scripts/parse-zoho-leads.js`, `scripts/historical-leads.example.json`  

---

## 1. Contexto y Auditoría de Arquitectura Previa (Solo Lectura)

1. **Almacenamiento Actual en Redis/KV (`lib/leads-state.js`):**
   - Los leads del cotizador web (`api/quote.js:1098`) se almacenan bajo `lead:<telefono_e164>` (TTL 14 días = `1.209.600 s`) con `estado: 'COTIZADO'`, `hasQuoted: true`, `tipo`, `areaNum`, `comunaHuman`, `sistemaComercial`, `minUF`, `maxUF` y `permisos`.
   - **Brecha #1 (`permisos` vs `permisosKey` en `api/quote.js:1111`):** `api/quote.js` persiste `permisosData.adminBadge` (ej. `'PROYECTO COMPLETO (Diseño + DOM + Construcción)'`, `'PERMISO DOM APROBADO (Listo para inicio inmediato)'`, `'ARQUITECTO PROPIO (Solo requiere Construcción)'`) en lugar de la clave cruda (`Idea`, `Planos`, `PermisoAprobado`, `ArquitectoPropio`). Se añadirá `permisosKey` preservando `permisos: adminBadge` (exigido por `Spec 035` `T035-D`), y el clasificador soportará ambos formatos.
   - **Brecha #2 (`hasQuoted` y `createdAt` vs `quotedAt`):** Los leads de Guías Técnicas DOM (`api/_leadMagnet.js:165`) viven en `lead:email:<email_normalizado>` sin propiedad `hasQuoted` explícita (`undefined`). A su vez, si un lead frío de WhatsApp (`lead:<phone>` con `hasQuoted: false` creado días antes) luego cotiza en la web, `api/quote.js` no hidrata previamente desde KV ni registra un timestamp independiente `quotedAt`, por lo que usar `createdAt` dispararía el correo Día 3 el mismo día de cotizar, y una re-cotización en frío sobrescribiría `VISITA_AGENDADA` o `conversationHistory`.
   - **Brecha #3 (Doble identidad en `api/webhooks/calcom.js:93-107`):** Cuando un usuario agenda cita en Cal.com, `calcom.js` solo hidrata `clientEmail` si falta `targetPhone`, no respalda `email` en `lead:<phone>`, y si encuentra un registro `lead:email:<email>` sin `.phone`, `updateLeadState(existingLead.phone, ...)` retorna `null` sin persistir `VISITA_AGENDADA`.
   - **Decisión de Descubrimiento KV (`SCAN` + `MGET` sin índice SET secundario):** Dado el TTL estricto de 14 días en `lead:*` y el volumen operativo del negocio (3–4 obras/mes, decenas a pocos cientos de leads activos simultáneos), se utilizará **`SCAN` paginado (`MATCH lead:*`, `COUNT 100`) + `MGET` por lotes vía Upstash REST JSON** (`POST ${kvUrl}`) como ruta única y autolimpiante, evitando dual-writes y deriva entre `lead:<phone>`, `lead:email:<email>` y un `SET` sin TTL.
   - **Aislamiento de Claves de Nurturing y Bajas:** Las bajas voluntarias (`unsub:<email>`, TTL 180 días = `15.552.000 s`) y el estado de envíos (`nurturing:<email>`, TTL 14 días = `1.209.600 s`) se almacenarán **fuera del prefijo `lead:*`**. Esto evita contaminar el `SCAN` de `lead:*`, previene carreras de escritura con `calcom.js`/`quote.js` y no extiende artificialmente el TTL de 14 días de `lead:<phone>`.
2. **Cuota de Funciones Serverless (`vercel.json` / `api/`):**
   - El directorio `api/` contiene actualmente **12 Serverless Functions** activas (límite máximo del plan Vercel Hobby).
   - El motor de nurturing y el manejador de bajas se alojarán en `api/_emailNurturing.js` (prefijo `_` excluido del conteo de funciones) y se enrutarán desde `api/contact.js` antes de la compuerta `if (req.method !== 'POST')` (línea 27), agregando los rewrites y el cron diario en `vercel.json` y manteniendo el total en **12/12 funciones**.

---

## 2. Requisitos Funcionales (Notación EARS)

### 2.1. Segmentación Exclusiva en 4 Perfiles

- **EARS-038-01 (Consolidación por Email Normalizado y Precedencia):**  
  `THE` motor de segmentación en `api/_emailNurturing.js` `SHALL` agrupar todos los registros `lead:*` activos por `normalizeEmail(lead.email)` (descartando registros sin email válido), evaluando si existe bloqueo global: `unsub:<email>`, cualquier registro del mismo email o teléfono cruzado (`VISITA_POR_TELEFONO`) con visita activa (`VISITA_AGENDADA`, `VISITA_CONFIRMADA`, o `bookingId`/`visitConfirmedAt` con `estado !== 'VISITA_ANULADA'` y `bookingStatus !== 'cancelled' | 'rejected'`), o reserva activa verificada en vivo en Cal.com API v2 (`CALCOM_BOOKING_ACTIVO`, *fail-open* si falta `CALCOM_API_KEY` o falla la API). Cuando existan múltiples cotizaciones válidas para un mismo email, prevalecerá la más reciente según `quotedAt || updatedAt || createdAt`. Si no hay bloqueo, asignará exactamente **uno y solo uno** de los 4 perfiles exclusivos.

- **EARS-038-02 (`PERFIL_GUIA_DOM`):**  
  `WHEN` un correo consolidado posea un registro con `estado === 'LEAD_GUIA_DOM'` y ninguno de sus registros cumpla criterio de cotización (`hasQuoted === true || estado === 'COTIZADO' || Number(areaNum) > 0 || Boolean(minUF)`), `THE` clasificador `SHALL` asignarlo a `PERFIL_GUIA_DOM`, diferenciando el contenido según su última guía (`lead.guia`):
  - `permiso-edificacion`: foco en factibilidad previa (CIP, Art. 55 LGUC, SEREMI si aplica), evitar observaciones/rechazos en la DOM y derivar al cotizador (`https://www.cuatropuntas.com/#cotizador`) o diagnóstico en terreno (`https://cal.com/cuatropuntas.com/visita-tecnica`).
  - `recepcion-final`: foco en evitar bloqueos bancarios/tasación y regularizaciones costosas (SEC TE1/TC6, Libro de Obras, Art. 5.2.6 / 5.8.3 OGUC) y la advertencia de exclusión de recepciones parciales sobre obras anexas o preexistencias sin regularizar.

- **EARS-038-03 (`PERFIL_OBRA_MAYOR_INTEGRAL`):**  
  `WHEN` un correo consolidado haya cotizado (`hasQuoted === true` o equivalente) una obra habitacional mayor (`tipo` normalizado incluye `casa` o `segundo` / `amplia`) y su estado de planos corresponda a `Idea`, `Planos` o ausencia de calificación (`!permisos` o distinto a `PermisoAprobado` / `ArquitectoPropio`), `THE` clasificador `SHALL` asignarlo a `PERFIL_OBRA_MAYOR_INTEGRAL`, destacando el contrato a **Suma Alzada**, garantías Art. 18 LGUC (10/5/3 años), la gestión DOM completa hasta el **Certificado de Recepción Final Definitiva** sobre lo ejecutado por Cuatropuntas (derechos `1,5%` MINVU y empalmes aparte al costo real) y la **cláusula taxativa de exclusión** por obras anexas no contratadas o construcciones preexistentes sin regularizar.

- **EARS-038-04 (`PERFIL_OBRA_MAYOR_EJECUCION`):**  
  `WHEN` un correo consolidado haya cotizado una obra habitacional mayor (Casa Nueva o Segundo Piso/Ampliación) cuyo `permisosKey` o `permisos` corresponda a `PermisoAprobado` (`PERMISO DOM APROBADO`) o `ArquitectoPropio` (`ARQUITECTO PROPIO`), `THE` clasificador `SHALL` asignarlo a `PERFIL_OBRA_MAYOR_EJECUCION`, destacando la modalidad de **solo ejecución material de obra** (`-6%` aplicado), apego fiel a planos aprobados, **Libro de Obras** al día (Art. 1.2.9 OGUC), seguridad y faena limpia (Art. 5.8.3 OGUC), informes de calidad y entrega de **certificados SEC (TE1/TC6)** empaquetados en la **Carpeta Técnica del Constructor** para que su arquitecto patrocinante tramite la Recepción Final.

- **EARS-038-05 (`PERFIL_QUINCHO_REMODELACION`):**  
  `WHEN` un correo consolidado haya cotizado un Quincho (`tipo` normalizado incluye `quincho`) o Remodelación (`remodela`), `THE` clasificador `SHALL` asignarlo a `PERFIL_QUINCHO_REMODELACION`, adaptando el bloque técnico a su tipología:
  - Común: protocolos de **faena limpia y ejecución por etapas** en casa habitada (sin prometer habitabilidad ininterrumpida), plazos orientativos realistas y **visita técnica de cubicación en terreno**.
  - Quinchos (`12`/`15` UF/m² +IVA): detalle de alcance base incluido vs. exclusiones taxativas a cubicar (empalmes sanitarios, canalización eléctrica, muebles cerrados bajo mesón, cubiertas de piedra natural).
  - Remodelaciones (`11`–`13` UF/m² +IVA >25 m²; baños `65–95 UF +IVA`; cocinas `90–160 UF +IVA`): inspección de redes preexistentes y protocolo transparente ante vicios ocultos.

### 2.2. Cadencia Temporal, Idempotencia y Reglas de Parada

- **EARS-038-06 (Doble Carril por Intención, Cadencia e Idempotencia):**  
  `THE` secuencia constará de 3 correos totales segmentados en dos carriles según intención real del lead:
  - **Día 0:** Ya enviado de forma transaccional al cotizar (`api/quote.js`) o descargar guía (`api/_leadMagnet.js`). El cron jamás reenvía Día 0.
  - **Origen Temporal (`originTs`):** Para perfiles cotizados se usará `quotedAt || createdAt || updatedAt`; para `PERFIL_GUIA_DOM` se usará `createdAt || Date.parse(timestamp) || updatedAt`.
  - **Carril `EXPLORATORIO` (`solicitaVisita !== true` o `PERFIL_GUIA_DOM`):**
    - **Día 5 (`elapsedMs >= 120h && elapsedMs < 360h`):** Correo educativo cercano con gancho *"Hace unos días vimos que pediste un presupuesto en nuestra página... ¿Sabías que...?"*, 1–2 lecturas reales del blog (`public/blog/posts.json`) afines a su cotización y CTA único hacia `/#cotizador` (sin botón Cal.com). Tras enviar Día 5 con éxito, el sistema `SHALL` ejecutar `refreshLeadTtl(storageKey)` para renovar el TTL de 14 días del registro en Redis y cubrir el envío de Día 15.
    - **Día 15 (`elapsedMs >= 360h && elapsedMs < 504h`, 10 días después):** Seguimiento suave con lectura complementaria, CTA principal a actualizar presupuesto en `/#cotizador` y mención discreta a la primera visita exploratoria (sin presión).
  - **Carril `VISITA_PENDIENTE` (`solicitaVisita === true` sin reserva en Cal.com):**
    - **Día 3 (`elapsedMs >= 72h && elapsedMs < 168h`):** Retoma la solicitud de visita detallando el alcance realista de la primera visita exploratoria + 1 lectura breve del blog.
    - **Día 7 (`elapsedMs >= 168h && elapsedMs < 336h`):** Segundo recordatorio liviano para coordinar la primera visita exploratoria en terreno.
  - Si por indisponibilidad previa no se envió el primer correo antes de cumplirse la ventana del segundo, se enviará únicamente el segundo correo fijando `lastSentDay`.
  - Tras cada envío SMTP exitoso, el sistema `SHALL` persistir de inmediato `nurturing:<email>` (`{ profile, track, lastSentDay, lastSentAt, originTs, failures: 0 }`, `EX = 30 días`) antes de procesar el siguiente lead. Si un registro legacy no posee `track` y tiene `lastSentDay >= 7`, el carril `EXPLORATORIO` lo considera completado (`ALREADY_SENT_FOR_WINDOW`).

- **EARS-038-07 (Reglas de Parada, Transición de Perfil y Baja Segura):**  
  `THE` sistema `SHALL` detener o suprimir envíos en cualquiera de los siguientes escenarios:
  1. **Visita Agendada o Confirmada (`VISITA_AGENDADA` / `VISITA_CONFIRMADA` / Reserva Activa):** Si cualquier registro asociado al email o a un teléfono compartido (`VISITA_POR_TELEFONO`) tiene `estado` en `ACTIVE_VISIT_STATES` (`VISITA_AGENDADA` o `VISITA_CONFIRMADA`) o posee `bookingId`/`visitConfirmedAt` sin cancelación (`estado !== 'VISITA_ANULADA'` y `bookingStatus !== 'cancelled' | 'rejected'`), o si Cal.com API v2 reporta una reserva activa no cancelada ni rechazada para ese email o teléfono (`CALCOM_BOOKING_ACTIVO`, con verificación *fail-open* antes de despachar SMTP), se detiene toda secuencia de nurturing. Asimismo, `lib/visit-flow.js` (`confirmVisit`) y `api/webhooks/calcom.js` (`BOOKING_CREATED` / `BOOKING_RESCHEDULED` / `BOOKING_CANCELLED`) sincronizan ambos `lead:<phone>` y `lead:email:<email>`, y `api/quote.js` preserva cualquier estado de visita activo ante re-cotizaciones.
  2. **Transición de Perfil:** Si un lead en `PERFIL_GUIA_DOM` cotiza posteriormente en la web (`hasQuoted === true`), prevalece el perfil de cotización, reiniciando la ventana de 72h/168h desde `quotedAt` porque `nurturing.profile` difiere del nuevo perfil. Si re-cotiza cambiando de perfil, también reinicia para el nuevo perfil sin duplicar envíos dentro del mismo perfil.
  3. **Baja Voluntaria Segura (`unsubscribe`):** Todo correo Día 3 y Día 7 incluirá enlace HMAC-SHA256 hacia `https://www.cuatropuntas.com/api/unsubscribe?email=...&token=...` firmado con `NURTURING_UNSUB_SECRET || CRON_SECRET` (fail-closed si falta secreto; verificación con digest fijo + `crypto.timingSafeEqual`). Para prevenir bajas accidentales por *pre-fetchers* de seguridad (Outlook SafeLinks, Mimecast), `GET /api/unsubscribe` renderizará página de confirmación HTML escapada sin mutar estado, y `POST /api/unsubscribe` (incluyendo soporte RFC 8058 `List-Unsubscribe-Post: List-Unsubscribe=One-Click`) persistirá `unsub:<email>` (`EX=15552000`, 180 días).
  4. **Modo `dryRun`:** Cuando `dryRun === true` (`?dryRun=true` o `{ dryRun: true }`), el handler calculará elegibles, perfiles, asuntos y contenido sin enviar SMTP ni escribir en Redis/KV.

### 2.3. Resiliencia Serverless, Seguridad SMTP y Cumplimiento SSOT

- **EARS-038-08 (Lock Distribuido, Presupuesto Serverless Hobby y Resiliencia SMTP):**  
  `THE` dispatcher tomará un lock distribuido `SET nurturing:lock <id> NX EX 30` (liberado en `finally`), creará **un único transporter Zoho SMTP reutilizable** (`pool: true`, timeouts `<= 3000 ms`, sin `bcc`) y procesará como máximo `MAX_BATCH = 12` envíos o hasta superar `6000 ms` transcurridos antes del límite de 10 s de Vercel Hobby. Ante error SMTP permanente (`5xx`, ej. `550`), incrementará `failures` en `nurturing:<email>` y suspenderá reintentos al acumular 2 rebotes permanentes; ante errores transitorios o de autenticación (`421`/`454`/`535`), abortará el lote inmediatamente (*circuit breaker*).

- **EARS-038-09 (Autenticación Fail-Closed, Kill-Switch y Cuota de Funciones):**  
  `THE` endpoint `api/contact.js` `SHALL` enrutar `/api/nurturing-cron` (`?action=nurturing-cron`) y `/api/unsubscribe` (`?action=unsubscribe`) hacia `api/_emailNurturing.js` **antes** del bloqueo de método `POST`, manteniendo `<= 12` Serverless Functions en `api/`. El cron exigirá `Authorization: Bearer <CRON_SECRET>` validado con digest SHA-256 + `crypto.timingSafeEqual` (HTTP `401` si falta secreto o no coincide) y respetará `NURTURING_ENABLED === 'false'` como kill-switch inmediato.

- **EARS-038-10 (Cumplimiento Comercial, Escaping HTML, Primera Visita Realista y SSOT):**  
  Todos los correos de nurturing (Día 3/7 y Día 5/15) `SHALL` escapar HTML en datos dinámicos del lead (`nombre`, `comunaHuman`, `espacios_remodelar`, `proyectoResumen`, `email`), cumplir con tarifas netas `+IVA`, prohibición total de mencionar anillos logísticos o porcentajes territoriales (`Spec 031 (incl. ex-036)`), prohibición de sobrepromesas de habitabilidad o aprobaciones garantizadas (Spec 011 / Spec 035), **prohibición de prometer especialistas o estudios invasivos en la primera visita** (sin `capacidad de carga`, `deslindes y pendientes`, `levantar cotas`, `Carta Gantt`, `tablero eléctrico`, `muros portantes`, `verificar descargas` ni `audita`), uso exclusivo del WhatsApp `+56 9 2738 4075` (cero `63482439`, y sin exponer `79092027` antes de agendar en Cal.com) y enlaces canónicos (`https://www.cuatropuntas.com/#cotizador`, `https://cal.com/cuatropuntas.com/visita-tecnica` y slugs verificados de `public/blog/posts.json`).

- **EARS-038-11 (Bloqueo de Dominios Reservados / de Prueba en Producción):**  
  `WHEN` el cron (`handleCronRequest`) o un despacho SMTP real (`!dryRun && !transportFactory`) evalúe candidatos en `api/_emailNurturing.js`, `THE` sistema `SHALL` omitir cualquier correo perteneciente a dominios reservados o de prueba (`ejemplo.cl`, `ejemplo.com`, `example.com`, `example.org`, `example.net`, `test.cl`, `test.com`, `localhost`, `invalid`, o TLDs `.example`, `.test`, `.invalid`, `.localhost`) registrando `reason: 'TEST_DOMAIN_BLOCKED'`.

> **Nota de Convivencia con el Anti-Loop de Día 0 (`Spec 020 (incl. ex-022)`):**  
> Mientras el correo transaccional de **Día 0** (`api/quote.js`) omite el botón de WhatsApp para evitar el bucle hacia el bot SDR en prospectos recién cotizados, los correos de **Día 3 y Día 7** de esta secuencia **sí ofrecen WhatsApp consultivo (`+56 9 2738 4075`)** de forma segura. Esto es posible porque el ecosistema conversacional (`Spec 037`) hidrata el estado desde Redis/KV, reconoce explícitamente `hasQuoted === true` y deriva sin loop al **Agente Asesor Consultivo** con enlace directo a Cal.com (`https://cal.com/cuatropuntas.com/visita-tecnica`).

---

## 3. Anexo Formal: Importación Histórica de Leads (`scripts/import-historical-leads.js` y `scripts/parse-zoho-leads.js`)

### 3.1. Propósito y Protección de Datos
Permitir la incorporación controlada, idempotente y *fail-closed* de leads históricos hacia Upstash Redis respetando el esquema oficial de `lib/leads-state.js` y la segmentación exclusiva en 4 perfiles de `Spec 038`, sin exponer datos reales en Git:
- `.gitignore` bloquea cualquier archivo de datos reales (`scripts/historical-leads*.json`) y preserva únicamente la plantilla de ejemplo (`!scripts/historical-leads.example.json`).

### 3.2. Interfaz CLI y Banderas de `scripts/import-historical-leads.js`
Uso: `node scripts/import-historical-leads.js [--dry-run] [--execute] [--limit N] [--file ruta.json]`
- **`--dry-run` (activo por defecto):** Modo estrictamente de solo lectura. Valida el JSON, ejecuta consulta previa a Upstash sin emitir jamás `SET` ni `DEL`, imprime la tabla de clasificación `Spec 038` y finaliza con `Escritos en Redis: 0`. Si se combinan `--execute` y `--dry-run`, prevalece `--dry-run`.
- **`--execute`:** Persiste en Upstash Redis los registros elegibles (`SET <redisKey> <json> EX <TTL_14_DAYS_SEC>`). Aborta de forma *fail-closed* si faltan credenciales completas (`KV_REST_API_*` o `UPSTASH_REDIS_REST_*`), si falla el pre-chequeo de Redis (ej. HTTP 401/403/500) o si existe cualquier error de validación en el JSON.
- **`--limit <N>` / `--limit=<N>`:** Entero positivo (`>= 1`) que acota cuántos leads nuevos se importan en una ola semanal, aplicándose **después** de descontar los registros saltados por estado en Redis (los excedentes quedan marcados como `SALTAR: Diferido por límite de ola (--limit N)`).
- **`--file <ruta>` / `--file=<ruta>`:** Ruta alternativa al archivo JSON de entrada (por defecto `scripts/historical-leads.json`).
- **`-h` / `--help`:** Muestra ayuda CLI. Cualquier argumento desconocido o valor vacío/inválido lanza error inmediato.

### 3.3. Formato de Entrada JSON y Validaciones Estrictas
- Acepta un arreglo JSON `[]` o un objeto `{ "leads": [] }`, limpiando automáticamente el BOM UTF-8 (`\uFEFF`).
- **Campos comunes:**
  * `email` (obligatorio): normalizado en minúsculas y validado por regex.
  * `nombre` / `name` (opcional): sanitizado eliminando `\r`, `\n`, `\t` (prevención de inyección de cabeceras) con fallback `'Estimado(a)'`.
  * `telefono` / `phone` (opcional): normalizado como móvil chileno `+569XXXXXXXX` / `569XXXXXXXX` (`normalizeChileanMobile`), rechazando formatos inválidos.
  * `origen` (obligatorio): `'COTIZADO'` o `'LEAD_GUIA_DOM'`.
  * `modoInicio` (obligatorio): `'hoy'` (`originTs = nowTs`, Día 3 tras 72h) o `'dia3_manana'` (`originTs = nowTs - 73h`, elegible en la siguiente corrida diaria del cron).
- **Origen `LEAD_GUIA_DOM`:** Exige `guia` válida en `GUIDE_ALIASES` (`'permiso-edificacion'` o `'recepcion-final'`). Se almacena bajo `lead:email:<email>` con `estado: 'LEAD_GUIA_DOM'`, `segmento: 'EMAIL_MARKETING_DOM'`, `hasQuoted: false`, `guiasDescargadas: [canonicalGuia]` e `importedFrom: 'historical-cli'`.
- **Origen `COTIZADO`:** Exige `comuna` (`getComunaLabel`), `tipo` canónico (`'Casa Nueva'`, `'Segundo Piso / Ampliación'`, `'Quincho'`, `'Remodelación'`), `areaNum` en `[3, 5000]`, `minUF`/`maxUF` (`>= 15 UF`, `maxUF >= minUF`, con parseo seguro de separadores chilenos `2.380,50` y US/CSV `2,380`), y `permisosKey` (`'Idea'`, `'Planos'`, `'PermisoAprobado'`, `'ArquitectoPropio'`, rechazando frases negativas como `"Sin planos"` o `"No tengo arquitecto"`). Traduce `sistemaComercial` y `proyectoResumen` vía `resolveCommercialLabels()` (asignando `pisos = 2` por defecto cuando `tipo` indica `segundo`), marca `hasQuoted: true`, `quotedAt: originTs`, `initialEmailSent: true`, `importedFrom: 'historical-cli'` y usa clave `lead:<phoneDigits>` (o `lead:email:<email>` si no tiene teléfono).

### 3.4. Idempotencia, Deduplicación y Protecciones Fail-Closed contra Upstash
1. **Pre-chequeo Solo Lectura Obligatorio:** Ejecuta `PING` + `SCAN lead:* COUNT 100` (hasta `MAX_SCAN_ITERATIONS = 1000`, abortando si no completa el cursor `0`) + `MGET` en lotes de 100 para `lead:*`, `unsub:<email>` y `nurturing:<email>`. Nunca invoca `fetchRemoteKv()` para garantizar cero `DEL` implícitos sobre registros expirados durante `--dry-run`.
2. **Deduplicación Intra-Lote (`deduplicateBatch`):** Consolida emails duplicados en el mismo JSON priorizando `COTIZADO` sobre `LEAD_GUIA_DOM` y reasigna a `lead:email:<email>` si dos emails distintos comparten teléfono.
3. **Reglas de Salto (`SALTAR`) contra Redis:** Se omite el registro si existe `unsub:<email>` activo, visita activa (`VISITA_AGENDADA`, `VISITA_CONFIRMADA` o reserva activa no cancelada vía `hasActiveVisitRecord`, por email o teléfono), cotización reciente (`hasQuoted` dentro de 14 días), cuarentena por bounce previo (`nurturing.failures > 0`), nurturing ya iniciado para el mismo perfil (`lastSentDay > 0`), o `LEAD_GUIA_DOM` ya activo con la misma guía.
4. **Aislamiento Cross-Email y Merge Seguro:** Si `lead:<phone>` pertenece a otro email en Redis, el lead importado se aísla en `lead:email:<email>` sin sobrescribir ni copiar `conversationHistory`. Cuando coincide el mismo lead, preserva nombre real previo, `conversationHistory` (máx. 6 turnos), `guiasDescargadas`, `sourcePage` y `createdAt` original (en `LEAD_GUIA_DOM` con `modoInicio: 'hoy'`).
5. **Control de Olas y Reintentos:** Cada escritura aplica `SET ... EX 1209600` (14 días) con hasta 2 reintentos ante 429/5xx y parada inmediata ante 401/403. Emite avisos operativos si hay más de `12` leads con `dia3_manana` (`CRON_DAILY_BATCH_LIMIT = 12`) o más de `80` leads en una misma corrida (recomendando `--limit 70` por ola semanal).

### 3.5. Extractor Complementario desde Zoho Mail (`scripts/parse-zoho-leads.js`)
- Soporta dos modos mutuamente excluyentes: `--zip <ruta.zip>` (lectura de `.eml` exportados de Zoho Mail) o `--imap` (conexión TLS a `imap.zoho.com:993` con `ZOHO_USER`/`ZOHO_PASS`), más `--out <ruta.json>`, `--modo-inicio <hoy|dia3_manana>` y `--folders <a,b,c>` (excluyendo Spam/Trash/Drafts por defecto).
- Extrae leads `COTIZADO` y `LEAD_GUIA_DOM`, excluye automáticamente correos con reserva confirmada en Cal.com (incluyendo adjuntos `.ics`, respetando reservas posteriormente canceladas), deduplica priorizando `COTIZADO`, ordena descendente por fecha y genera un JSON 100% compatible con `scripts/import-historical-leads.js`.
- **Verificación TDD:** Suite `tests/spec-038-historical-import.spec.js` (`T038H.1` a `T038H.6`).

# Feature Specification: 002 - Modular Quote Wizard (Cotizador Web Modular Polimórfico)

- **Feature ID:** `002_modular_quote_wizard`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-29` (filtrado dinámico `Habitable` en `Casa Nueva` × `AceroGalvanizado`/`SIP`, `#step3CasaHabitableResumen`, anclas `#cotizador` en landings residenciales y Hub Selector en `index.html`)
- **Metodología:** Spec-Driven Development (SDD) — Notación EARS
- **Specs absorbidas:** `016_polymorphic_quote_wizard`, `018_full_funnel_polymorphism`, `024_cotizador_4_categorias` (incl. `024.1`, `024.2`, `024.3`), y piezas UI de `013` (`#espaciosRemodelarContainer`, `#step3RemodelacionResumen`), `014` (`#step3QuinchoResumen`), `017` (guarda de idempotencia `wizardReady` y purga de `data-sistemas`/`SISTEMAS_DEFAULT`), `022` (leyenda `#qTelefono` sin promesa de WhatsApp), `029.1` (labels *"Intervención en..."* en Remodelación y 1º/2º piso en Ampliación), `035` (labels `#qPermisos` con Recepción Final Definitiva)
- **Specs relacionadas (referencia cruzada):** `Spec 001` (motor `/api/quote`), `Spec 009` (enlace `/privacidad`), `Spec 020` (entregables PDF/Email), `Spec 035` (alcance DOM), **`Spec 039`** (controles de Paso 3 para notas libres, selector de visita técnica y carga directa de adjuntos a Drive)
- **Archivos gobernados:** `public/quote-wizard.js` y montaje `<div id="quote-wizard-container">` en 6 vistas HTML (`public/precios.html`, `public/subsidio-minvu-sitio-propio.html`, `public/servicios/casas-nuevas.html`, `public/servicios/segundos-pisos.html`, `public/servicios/remodelaciones.html`, `public/servicios/quinchos.html`), mientras `public/index.html` aloja el Hub Selector (`#quote-hub-selector`) hacia las 5 landings con ancla `#cotizador` (`Spec 007`).
- **Suites de pruebas:** `tests/quote-wizard.spec.js`, `tests/polymorphic-wizard.spec.js`, `tests/full-funnel.spec.js`, `tests/spec-024-segmentacion-4-tipologias.spec.js` (más cobertura UI en `tests/remodeling-scope.spec.js`, `tests/quincho-scope.spec.js`, `tests/spec-035-alcance-dom-recepcion-final.spec.js`, `tests/spec-039-cotizador-drive-visita.spec.js`)

---

## Trazabilidad de Fusión

| Spec Fuente | Alcance Absorbido en Spec 002 | Reglas Obsoletas / Derogadas Purgadas |
| :--- | :--- | :--- |
| **`002` (Base)** | Componente DRY único `public/quote-wizard.js` montado en las 7 páginas HTML, formateo móvil chileno, pre-llenado vía URL, honeypots/token anti-bot, fallback `file:///` y `<noscript>` con `+56 9 2738 4075`. | • Derogado `minArea = 3` global (reemplazado por `minArea` polimórfico `3` en Remodelación / `10` en el resto, `018`).<br>• Purgado el atributo `data-sistemas` y la constante `SISTEMAS_DEFAULT` (`017`). |
| **`016`** | Diccionario central `CONFIG_POR_TIPO` y sincronización polimórfica reactiva del Paso 1 (`syncPolymorphicStep1`). | • Derogado el ocultamiento de `#qSistemaContainer` en Remodelación (revertido por `024.3` y `029.1`).<br>• Derogada la exclusión de Albañilería en Ampliación (habilitada para extensiones en 1º piso y estructura mixta).<br>• Purgados los precios UF entre paréntesis en las opciones de `#qSistema` (`024.2`). |
| **`018`** | Polimorfismo integral del Paso 2 (`syncPolymorphicStep2`), contenedores semánticos (`#qPisosContainer`, `#qTerminacionesContainer`, `#qComunaContainer`, `#qPermisosContainer`) y sincronización de `minArea` (`3` vs `10`) y obligatoriedad de `#espacios-remodelar`. | • Purgada la contradicción del Criterio de Aceptación #3 de `018` que indicaba ocultar `#qPermisos` en Quincho (en producción `Quincho.showPermisos === true` con texto calmante `#qPermisosHelpText`).<br>• Derogado el ocultamiento heredado de `#qSistema` en Remodelación. |
| **`024` (incl. `024.1`, `024.2`, `024.3`)** | Selector visual de 4 tarjetas con iconos SVG arquitectónicos monocromáticos, `.sr-only` en `#qTipoSelectContainer` (Zero-Breakage), 4 chips de selección rápida en Remodelación, eliminación de emojis y precios UF prematuros, `#qSistemaContainer` visible en Remodelación, deep-linking (`data-quote-tipo`, `data-quote-sistema`, `#contacto?tipo=...`) y nota calmante `#qPermisosHelpText` en Quincho. | • Purgados los emojis (`🏠`, `📐`, `🛠️`, `🔥`, `🚿`, `🍳`, `🛋️`) y badges UF/m² de la primera iteración de `024` (reemplazados por `024.1` y `024.2`).<br>• Actualizados los labels de Remodelación de `024.3` a la redacción *"Intervención en..."* (`029.1`). |
| **`013` / `014` (UI)** | `#espaciosRemodelarContainer`, `#step3RemodelacionResumen` (`013`) y `#step3QuinchoResumen` (`014`). | • Lógica backend absorbida en `Spec 001`; entregables en `Spec 020`. |
| **`017` / `022` / `029.1` / `035` (UI)** | Guarda de idempotencia `quoteForm.dataset.wizardReady === 'true'` (`017`); leyenda `#qTelefono` sin promesa de PDF/alertas por WhatsApp (`022`/`039`); labels *"Intervención en..."* y 1º/2º piso (`029.1`); opciones `#qPermisos` con *Recepción Final Definitiva* y *Solo ejecución de obra* (`035`). | • Purgada la leyenda antigua bajo `#qTelefono` que prometía recibir alertas y PDF por WhatsApp. |

---

## 1. Resumen Ejecutivo y Alcance

Esta especificación define la arquitectura DRY, el polimorfismo de 3 pasos, el contrato de identificadores DOM/globales y las validaciones de cliente del cotizador web modular [`public/quote-wizard.js`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/public/quote-wizard.js), montado de forma unificada en las 7 páginas comerciales del sitio.

> **Alcance Delegado a `Spec 039`:** Los controles de Paso 3 correspondientes a observaciones libres (`#qNotasContainer`, `#qNotas`), selector explícito de solicitud de visita técnica (`#solicitaVisitaContainer`, `#qVisitaNo`, `#qVisitaSi`), zona de carga de fotos/planos (`#visitAttachmentsContainer`, `#visitDropzone`, `#visitAttachmentsInput`, `#visitAttachmentsList`, `#visitAttachmentsMetaText`, `#visitAttachmentsError`), subida directa secuencial `Quote-First` a Apps Script/Drive y reintento sin duplicados (`#quoteUploadRetryBox`, `#retryUploadsBtn`, `#continueWithoutUploadsBtn`) se rigen en detalle por **[`Spec 039`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/specs/039_cotizador_adjuntos_drive_visita/spec.md)**.

---

## 2. Matriz Polimórfica Oficial (`CONFIG_POR_TIPO`)

| Parámetro | `Casa Nueva` | `Ampliacion` | `Remodelacion` | `Quincho` |
| :--- | :--- | :--- | :--- | :--- |
| **`showSistema`** | `true` | `true` | `true` | `true` |
| **`sistemaLabel`** | `Sistema Constructivo` | `Sistema Constructivo (Ampliación 1º piso o Sobreelevación 2º piso)` | `Materialidad Actual de los Muros a Intervenir` | `Estructura y Techumbre del Cobertizo` |
| **Opciones `#qSistema`** *(sin precios UF)* | • `AceroGalvanizado`: Acero Galvanizado Estructural (Perfiles de Acero)<br>• `SIP`: Panel SIP (Alta Eficiencia Termoacústica)<br>• `Albanileria`: Albañilería Tradicional / Hormigón | • `AceroGalvanizado`: Acero Galvanizado Estructural (Ideal 1º y 2º Piso)<br>• `SIP`: Panel SIP Termoacústico<br>• `Albanileria`: Albañilería / Estructura Mixta | • `AceroGalvanizado`: Intervención en Tabiquería Liviana (Acero Galvanizado / Yeso-Cartón / Madera)<br>• `Albanileria`: Intervención en Muros Sólidos (Ladrillo / Hormigón)<br>• `SIP`: Intervención en Estructura Mixta / Evaluar en terreno | • `Madera`: Madera (Estructura y Techumbre) — 12 UF/m² +IVA<br>• `AceroGalvanizado`: Acero Galvanizado — 12 UF/m² +IVA<br>• `Albanileria`: Albañilería / Acero Estructural — 15 UF/m² +IVA<br>*(Quinchos: 3 materialidades, 2 tarifas; sin Panel SIP — `Spec 031` `EARS-031-09`)* |
| **`showEspacios`** | `false` | `false` | `true` (con 4 chips rápidos) | `false` |
| **`minArea` (m²)** | `10` | `10` | `3` | `10` |
| **`showPisos`** | `true` (`1 Piso`, `2 o más Pisos`) | `true` (`1`: Primer Piso Extensión, `2`: Segundo Piso Sobreelevación) | `false` (valor interno `'1'`) | `false` (valor interno `'1'`) |
| **`terminacionesOptions`** | `Habitable` *(solo `AceroGalvanizado` / `SIP`, `-4 UF/m²`)*, `Basico` *(pintura blanca; color hab. principal y comedor/sala)*, `Estandar`, `Premium` | `Basico` *(pintura blanca; color hab. principal y comedor/sala)*, `Estandar`, `Premium` (con DVH) | `Estandar`, `Premium` (Interiores) | `Estandar`, `Premium` (Pavimentos y Quincho) |
| **`showPermisos`** | `true` | `true` | `false` (valor interno `'Idea'`) | `true` (+ `#qPermisosHelpText` calmante) |
| **Resumen Paso 3** | Ninguno | Ninguno | `#step3RemodelacionResumen` | `#step3QuinchoResumen` |

---

## 3. Contrato de Identificadores DOM y Globales (`window`)

### 3.1. IDs Contractuales del DOM

- **Montaje y Formulario:** `#quote-wizard-container` (o `[data-quote-wizard]`), `#quoteForm` (con atributo de idempotencia `data-wizard-ready="true"`), `#progressBar`, `#stepIndicatorTitle`, `#stepIndicatorProg`.
- **Paso 1 (`#step1`):** `#tipoCardsContainer`, `.tipo-card[data-tipo-card]`, `#qTipoSelectContainer` (`.sr-only`), `#qTipo`, `#espaciosRemodelarContainer`, `#remodelaChipsContainer`, `[data-remodela-chip]`, `#espacios-remodelar`, `#website_url`, `#_hp_check`, `#qSistemaContainer`, `#qSistemaLabel`, `#qSistema`, `#qAreaContainer`, `#qArea`, `#qAreaHelpText`.
- **Paso 2 (`#step2`):** `#qPisosContainer`, `#qPisosLabel`, `#qPisos`, `#qTerminacionesContainer`, `#qTerminacionesLabel`, `#qTerminaciones`, `#qComunaContainer`, `#qComunaLabel`, `#qComuna`, `#qPermisosContainer`, `#qPermisosLabel`, `#qPermisos`, `#qPermisosHelpText`.
- **Paso 3 (`#step3`) y Éxito (`#stepSuccess`):** `#step3CasaHabitableResumen`, `#step3RemodelacionResumen`, `#step3QuinchoResumen`, `#qNombre`, `#qEmail`, `#qTelefono`, `#quoteSubmitBtn`, `#quoteStatus`, `#calendarCTAContainer`, `#calendarBtnLink`, `#fallbackCTAContainer` *(más IDs de visita técnica y adjuntos documentados en `Spec 039`)*.

### 3.2. API Global en `window`

El script **DEBE** exportar en el objeto global `window`:
- `window.nextStep(step)`
- `window.prevStep(step)`
- `window.calcularCon(tipo, sistema, terminaciones)`
- `window.QuoteWizard = { init, nextStep, prevStep, calcularCon, formatChileanPhone }`

---

## 4. Requisitos Funcionales y No Funcionales (Notación EARS)

### 4.1. Arquitectura DRY, Idempotencia e Higiene SSOT (Ubiquitous)

- **[EARS-002-01] Sintaxis e Inyección Unificada:** `public/quote-wizard.js` **DEBE** parsear limpiamente (`node -c public/quote-wizard.js` sale con código `0`). Las 7 páginas HTML públicas **DEBEN** montar el cotizador exclusivamente mediante `<div id="quote-wizard-container" ...></div>` (soportando `data-default-tipo`, `data-default-sistema`, `data-tipos` y `data-placeholder-area`; prohibido `data-sistemas` y `SISTEMAS_DEFAULT`).
- **[EARS-002-02] Guarda de Idempotencia (`ex-Spec 017`):** `initQuoteWizard()` **DEBE** verificar `quoteForm.dataset.wizardReady === 'true'` y marcarlo inmediatamente tras su primera inicialización para impedir escuchadores duplicados de `change` o `submit`.
- **[EARS-002-03] Higiene Telefónica y `<noscript>`:** Queda terminantemente PROHIBIDO el número purgado `63482439`. Todo bloque `<noscript>` y enlace de respaldo sin JavaScript en las 7 vistas **DEBE** dirigir exclusivamente al canal oficial `+56 9 2738 4075` (`56927384075`).
- **[EARS-002-04] Estética Corporativa Sin Emojis ni Precios Prematuros (`ex-Spec 024.1 / 024.2`):** Las 4 tarjetas visuales de tipología (`#tipoCardsContainer`), las opciones de `#qSistema` y los 4 chips de remodelación (`#remodelaChipsContainer`) **DEBEN** omitir emojis y tarifas en UF, utilizando exclusivamente iconos SVG monocromáticos (`stroke="currentColor"`, `stroke-width="1.75"`) y nombres técnicos descriptivos.

### 4.2. Interacción, Polimorfismo y Preselección (Event-Driven & State-Driven)

- **[EARS-002-05] Selector Visual de 4 Tarjetas y Sincronización Bidireccional (`ex-Spec 024`):**
  - El Paso 1 **DEBE** desplegar 4 botones `role="radio"` (`Casa Nueva`, `Ampliacion`, `Remodelacion`, `Quincho`) con estado visual activo sincronizado (`aria-checked="true"`).
  - `<select id="qTipo">` **DEBE** permanecer en el DOM dentro de `#qTipoSelectContainer` (`.sr-only`) con los 4 valores contractuales exactos.
  - **CUANDO** el usuario pulse una tarjeta, el sistema **DEBE** actualizar `#qTipo.value` y despachar `new Event('change', { bubbles: true })`; **CUANDO** `#qTipo` cambie programáticamente o por evento nativo, `syncPolymorphicStep1` **DEBE** actualizar tarjetas, Paso 1 y Paso 2 en tiempo real.
- **[EARS-002-06] Polimorfismo Reactivo Paso 1 y Paso 2 (`ex-Spec 016 / 018 / 024.3 / 029.1`):**
  - **MIENTRAS** esté activa cada tipología, `syncPolymorphicStep1` y `syncPolymorphicStep2` **DEBEN** aplicar exactamente la tabla `CONFIG_POR_TIPO` (§2): mutando labels, opciones de `#qSistema`, `#qPisos` y `#qTerminaciones`, atributo `min` y placeholder de `#qArea`, visibilidad de `#espaciosRemodelarContainer`, `#qPisosContainer`, `#qPermisosContainer` y `#qPermisosHelpText`, y removiendo `required` sobre controles ocultos mientras asignan sus valores por defecto (`pisos = '1'`, `permisos = 'Idea'`).
  - **MIENTRAS** `tipo === 'Quincho'`, `#qPermisosContainer` **DEBE** permanecer visible con `#qPermisos` obligatorio (`required`) y mostrar `#qPermisosHelpText` con mensaje calmante indicando seleccionar *"Solo tengo la idea"* para evaluarlo en terreno.
- **[EARS-002-07] Chips Rápidos de Remodelación (`ex-Spec 013 / 024`):** **MIENTRAS** `tipo === 'Remodelacion'`, `#espaciosRemodelarContainer` **DEBE** desplegar los 4 chips (`Baño Completo` → `"Baño completo"`, `Cocina Integral` → `"Cocina integral"`, `Baño y Cocina` → `"Baño y Cocina"`, `Living / Dormitorios` → `"Living y dormitorios"`). **CUANDO** el usuario pulse un chip, **DEBE** rellenar `#espacios-remodelar`, disparar `input` y enfocar el campo permitiendo edición libre. **CUANDO** cambie a otra tipología, el contenedor **DEBE** ocultarse y limpiar `#espacios-remodelar`.
- **[EARS-002-08] Opciones DOM con Alcance hasta Recepción Final (`ex-Spec 035`):** `<select id="qPermisos">` **DEBE** presentar exactamente las 4 opciones oficiales:
  1. `Idea`: *"Solo tengo la idea (Diseño, cálculo y DOM hasta Recepción Final Definitiva)"*
  2. `Planos`: *"Tengo planos de arquitectura (Cálculo estructural y DOM hasta Recepción Final)"*
  3. `PermisoAprobado`: *"Tengo Permiso DOM Aprobado (Solo ejecución de obra; Recepción vía patrocinante)"*
  4. `ArquitectoPropio`: *"Tengo arquitecto propio que tramita la DOM (Solo ejecución de obra)"*
- **[EARS-002-09] Pre-llenado URL, Deep-Linking y `calcularCon`:**
  - **CUANDO** la URL incluya query params (`nombre`/`name`, `telefono`/`phone`/`tel`, `email`/`correo`, `tipo`/`project`, `sistema`/`material`, `area`/`m2`, `comuna`, `pisos`, `terminaciones`, `espacios`/`espacios_remodelar`), `prefillFromURL()` **DEBE** pre-poblar y sincronizar los campos (formateando el teléfono con `formatChileanPhone`).
  - **CUANDO** el hash contenga `tipo=...` (`#contacto?tipo=Quincho`) o se haga clic en cualquier elemento `[data-quote-tipo]` o se invoque `window.calcularCon(tipo, sistema)`, el wizard **DEBE** seleccionar la tipología/sistema, ejecutar `syncPolymorphicStep1`, volver al Paso 1 y hacer `scrollIntoView({ behavior: 'smooth', block: 'start' })` hacia `#contacto`.

### 4.3. Validaciones de Navegación, Paso 3 y Despacho

- **[EARS-002-10] Validación de Paso 1 (`nextStep(2)` — ex-Spec 018):**
  - En `Remodelacion`: exigir `#espacios-remodelar` no vacío (alerta *"Por favor, especifica qué espacios deseas remodelar (ej: cocina, baño, living)."* y foco) y `#qArea >= 3`.
  - En `Casa Nueva`, `Ampliacion` y `Quincho`: exigir `#qArea >= 10`.
- **[EARS-002-11] Validación de Paso 2 y Resúmenes de Paso 3 (`nextStep(3)` — ex-Spec 013 / 014 / 018):**
  - Validar únicamente campos activos (sin bloquear por campos ocultos) y exigir `#qComuna` seleccionada.
  - Al entrar al Paso 3: mostrar `#step3RemodelacionResumen` (con recintos ingresados) si `Remodelacion`, o `#step3QuinchoResumen` (partidas incluidas y exclusiones) si `Quincho`, ocultando y limpiando ambos en las demás tipologías.
- **[EARS-002-12] Paso 3 — Formateo Telefónico, Leyenda Anti-Loop y Privacidad (`ex-Spec 022` / `009` / `039`):**
  - `qTelefono` **DEBE** normalizar números chilenos al formato `+56 9 XXXX XXXX` en `blur` y al completar 9 dígitos iniciados en `9` en `input`.
  - La leyenda bajo `#qTelefono` **DEBE** decir `"Ingresa tu número móvil chileno (+56 9) para coordinar tu presupuesto y eventual visita técnica."`, sin prometer envío de PDF ni alertas por WhatsApp.
  - El Paso 3 **DEBE** enlazar a `/privacidad` y alojar los controles de observaciones/visita técnica definidos en `Spec 039`.
- **[EARS-002-13] Envío `POST /api/quote`, Estado de Carga y Éxito (`#stepSuccess`):**
  - **CUANDO** se envíe `#quoteForm`, validar `#qNombre`, `#qEmail` y `#qTelefono`, deshabilitar `#quoteSubmitBtn` con `"Enviando tu solicitud..."`, adjuntar honeypots (`#website_url`, `#_hp_check`), `_ts` (`_renderedAt`) y `_token` (`btoa(Math.floor(_renderedAt / 1000) + "_cuatropuntas_human")`) y enviar JSON a `POST /api/quote`.
  - **CUANDO** responda HTTP `200`, ocultar pasos y barra de progreso, mostrar `#stepSuccess`, asignar `calendarUrl` a `#calendarBtnLink` (añadiendo `?name=...&email=...` solo si `solicitaVisita === true`, según `Spec 039`) y mostrar `#calendarCTAContainer` (o `#fallbackCTAContainer` si no hay URL), reseteando el formulario.

### 4.4. Manejo de Errores y Resiliencia (Unwanted Behavior)

- **[EARS-002-14] Error en Despacho:** **SI** `POST /api/quote` falla por red o retorna HTTP `4xx`/`5xx`, **ENTONCES** reactivar `#quoteSubmitBtn` con `"Obtener Cotización →"` y exhibir el error en `#quoteStatus` (`text-red-600`).
- **[EARS-002-15] Resiliencia Offline `file:///`:** **SI** las páginas se cargan en protocolo `file:///`, los scripts en subcarpetas **DEBEN** resolver fallback relativo (`../quote-wizard.js`) y el manejador `submit` **DEBE** almacenar `window.__lastQuotePayload` y responder con éxito simulado (o lanzar error si el email contiene `"error"`) para pruebas automatizadas locales sin red.

---

## 5. Criterios de Aceptación Verificables

1. **Sintaxis Limpia:** `node -c public/quote-wizard.js` finaliza con código `0`.
2. **Modularización y Contrato Base (`tests/quote-wizard.spec.js`):** Las 7 páginas HTML montan `#quote-wizard-container`; pasan auto-montaje, idempotencia `dataset.wizardReady === 'true'`, navegación de pasos, formateo móvil `+56 9 XXXX XXXX`, `prefillFromURL`, `calcularCon`, manejo de errores y `#stepSuccess`.
3. **Polimorfismo Integral (`tests/polymorphic-wizard.spec.js`, `tests/full-funnel.spec.js`):**
   - `minArea === 3` + `#espacios-remodelar` obligatorio en Remodelación; `minArea === 10` en Casa Nueva, Ampliación y Quincho.
   - `#qSistemaContainer` visible en las 4 tipologías con sus labels contextuales (incl. *"Intervención en..."* en Remodelación y 3 sistemas en Ampliación).
   - `#qPisosContainer` oculto en Quincho y Remodelación; `#qPermisosContainer` oculto en Remodelación y visible con nota calmante en Quincho.
4. **Tarjetas SVG, Chips y Cero Precios Prematuros (`tests/spec-024-segmentacion-4-tipologias.spec.js`):** 4 tarjetas SVG sin emojis ni precios UF, sincronización bidireccional con `#qTipo` (`.sr-only`), 4 chips funcionales en Remodelación y deep-linking desde `index.html`.
5. **Higiene SSOT:** Cero coincidencias de `63482439`, `SISTEMAS_DEFAULT` y `data-sistemas` en `public/`.

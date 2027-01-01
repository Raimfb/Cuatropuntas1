# Instrucciones Operativas para Agentes de IA (AGENTS.md)
**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Única Fuente de Verdad (SSOT):** Este documento consolida las directrices de ingeniería, diseño, desarrollo y negocio. Sustituye y deroga formalmente al antiguo `ai_coding_manifesto.md` (archivado en [`docs/archive/ai_coding_manifesto.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/docs/archive/ai_coding_manifesto.md)).

---

## 1. Constitución y Metodología SDD (Spec-Driven Development)

Toda intervención en este repositorio debe respetar estrictamente la [Constitución del Proyecto](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/docs/constitution.md) y el ciclo de vida de **Spec-Driven Development (SDD)**:

```text
1. Auditoría / Investigación → 2. Spec (EARS) → 3. Plan Técnico → 4. Desglose Tasks → 5. Aprobación → 6. Ejecución Quirúrgica → 7. Verificación Real
```

* **Prohibido Codificar sin Spec:** No se escribirá código productivo (`api/`, `public/`) sin una especificación formal aprobada en `specs/00X_[nombre_feature]/`.
* **Prohibido el Código Roto en Producción:** Todo archivo `.js` debe compilar sin errores de sintaxis (`node -c <archivo>`).
* **Pruebas Sin Mocks Ciegos:** Ninguna prueba debe simular éxito falso sobre endpoints rotos o dependencias no verificadas.

---

## 2. Ecosistema Oficial de Telefonía y Canales (SSOT)

Queda terminantemente prohibido utilizar números de teléfono no autorizados o de pruebas obsoletas en código, documentación o metadatos.

| Canal / Propósito | Número Oficial | Formato Internacional E.164 | Rol Operativo |
| :--- | :--- | :--- | :--- |
| **Captura y Funnel Automatizado** | `+56 9 2738 4075` | `56927384075` | • Botón flotante WhatsApp en la web.<br>• Webhook Meta Cloud API de entrada.<br>• Asistente conversacional de prospección. |
| **Contacto Comercial / Cierre Humano** | `+56 9 7909 2027` | `56979092027` | • Recepción de alertas instantáneas de leads calificados.<br>• Recepción de avisos de reuniones agendadas en Cal.com.<br>• Botón "1-Touch WhatsApp" en correos al administrador. |
| **NÚMERO PURGADO (PROHIBIDO)** | `+56 9 6348 2439` | `56963482439` | ❌ Número obsoleto de pruebas de Meta. Prohibido en código, Markdown, MCP y documentación. |

> Para detalles completos de la calificación de prospectos, bifurcaciones de árbol conversacional y descarte de no-cualificados, consultar la fuente comercial oficial:  
> 🔗 [`whatsapp_meta_funnel.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/whatsapp_meta_funnel.md)

---

## 3. Matriz Oficial de Precios y Parámetros Comerciales

Toda API, cotizador, prompt de IA, catálogo Markdown (`/api/markdown`), servidor MCP (`/api/mcp`) y página web debe sincronizarse con esta matriz exacta (Valores netos +IVA):

1. **Casas Nuevas (1 Piso):**
   - **Llave en Mano:** Acero Galvanizado Estructural desde **19 UF/m²** · Panel SIP desde **21 UF/m²** · Albañilería Armada desde **25 UF/m²**.
   - **Nivel `Básico` Llave en Mano:** Mantiene la tarifa Llave en Mano (`19 / 21 / 25 UF/m²` en 1 piso; `22 / 24 / 27` en 2 pisos/ampliación). Terminaciones completas en **pintura blanca** general; el propietario **solo puede escoger color de pintura para la habitación principal y el comedor/sala** (resto en blanco).
   - **Casa Habitable (`terminaciones: 'Habitable'` — Sin terminaciones finas · solo piso cerámica nacional · `-4 UF/m²` vs. Llave en Mano):**
     - **1 Piso:** Acero Galvanizado desde **15 UF/m²** · Panel SIP desde **17 UF/m²**.
     - **2 o más Pisos:** Acero Galvanizado desde **18 UF/m²** · Panel SIP desde **20 UF/m²**.
     - **Restricción estricta (Whitelist):** Aplica **exclusivamente** a `Casa Nueva` en `AceroGalvanizado` o `SIP`. **NO aplica** a `Albanileria`, `Ampliacion`, `Quincho` ni `Remodelacion` (HTTP 400 en `/api/quote` y rechazo en `/api/mcp`).
     - **Alcance base:** Estructura calculada, fundaciones estándar, techumbre, aislación térmica obligatoria y barrera de humedad, cerramiento exterior, puertas y ventanas estándar, redes interiores de agua/luz/desagüe certificadas, baño habilitado con puerta y artefactos básicos operativos, cocina habilitada en lo básico y **piso de cerámica nacional**.
     - **Exclusiones:** Muebles de cocina, closets, pinturas decorativas y terminaciones finas de detalle.
     - **Normativa DOM / Recepción Final (citas OGUC reservadas a docs técnicos):** Conforme a `Art. 1.1.2`, `Art. 5.2.6`, `Art. 4.3.3` y `Art. 4.1.10` OGUC, es 100% aprobable ante la DOM cuando las Especificaciones Técnicas del Permiso de Edificación declaran ese estándar desde el inicio y se ejecutan los mínimos obligatorios (aislación térmica, rigidización/resistencia al fuego, baño con puerta, cocina ventilada y certificados SEC/sanitarios). Si el permiso se ingresa con terminaciones completas y se entrega sin ellas sin modificar planos, la DOM frena la Recepción Final. Recomendado con recursos propios (bancos hipotecarios o ciertos subsidios pueden exigir terminaciones completas).
   - *Nota de motor (`Spec 001`):* `api/quote.js` conserva una rama interna `Mixto = 23 UF/m²` para esta tipología (no ofrecida en el cotizador web). La matriz pública y los JSON-LD publican **19 / 21 / 25** (Llave en Mano) y **15 / 17** (Casa Habitable).
2. **Segundos Pisos y Ampliaciones:**
   - Acero Galvanizado: desde **22 UF/m²**
   - Panel SIP: desde **24 UF/m²**
   - Albañilería: desde **27 UF/m²**
   - *Nota de motor (`Spec 001`):* rama interna `Mixto = 25 UF/m²` (no ofrecida en el cotizador web). Matriz pública y JSON-LD: **22 / 24 / 27**.
3. **Quinchos y Terrazas de Alto Estándar (2 tarifas, 3 materialidades):**
   - **Madera o Acero Galvanizado: desde 12 UF/m²**
   - **Albañilería / Acero Estructural: desde 15 UF/m²**
   - *Regla de catálogo (decisión comercial 2026-12-04, nomenclatura 2026-12-11):* en Quinchos y Terrazas **no existe** tarifa en Panel SIP ni en paneles alternativos de ninguna marca. El cotizador ofrece 3 opciones (Madera, Acero Galvanizado, Albañilería); motor, MCP y WebMCP operan con `quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15 }` (clave interna `AceroGalvanizado` / `acero_galvanizado`, con compatibilidad silenciosa de entrada para consultas legacy sin emitir marcas registradas en salidas). La materialidad **Madera** solo aplica a Quinchos (`/api/quote` responde 400 y MCP rechaza cualquier combinación de Madera con otra categoría). Las tablas visibles de `/precios` y la landing de quinchos mantienen 2 tramos rotulados con esas etiquetas.
   - **Alcance Base Incluido (Tarifa Paramétrica):** Cobertizo o techumbre estructural (madera o acero según diseño), piso de hormigón / radier afinado, parrilla tradicional en obra revestida en ladrillos refractarios con mecanismo elevable y manivela frontal, campana de hojalatería con ducto de tiraje y mesón de apoyo lateral básico (madera estructural o albañilería afinada).
   - **Exclusiones Taxativas (A cubicar y presupuestar en terreno tras visita técnica):** Redes sanitarias (empalmes de agua potable, grifería, lavacopas y canalización de desagües a cámara de alcantarillado), canalización eléctrica desde tablero general o iluminación decorativa adicional, muebles cerrados bajo mesón (puertas de madera, cajoneras o herrajes), cubiertas en piedra natural (granito, mármol o cuarzo) y spiedos motorizados u otros accesorios.
4. **Remodelaciones Integrales (>25 m²):**
   - Ligera (Acero Galvanizado): desde **11 UF/m²**
   - Sólida (Albañilería): desde **13 UF/m²**
5. **Recintos Húmedos Pequeños (No se cotizan por m² lineal):**
   - **Baño Completo:** **65 a 95 UF** (instalaciones de agua/desagüe, impermeabilización, revestimientos y artefactos).
   - **Cocina Integral:** **90 a 160 UF** (muebles a medida, cubiertas de cuarzo, redes sanitarias y gas).
6. **Agendamiento Oficial:**
   - Visita Técnica en Terreno: `https://cal.com/cuatropuntas.com/visita-tecnica`
7. **Estándar Térmico Obligatorio y Niveles de Confort (Art. 4.1.10 OGUC & Ley 21.305):**
   - **Exigencia Base Zona 3 RM (Santiago):** Todo proyecto habitacional debe cumplir con la transmitancia máxima en techumbre $U \le 0.38\ \text{W/m}^2\text{K}$ ($R_{100} \ge 260$), aislación perimetral en muros, barrera de vapor continua y vanos reglamentarios para aprobación de Recepción Final DOM (Art. 5.1.6).
   - **Nivel Base Normativo (Desde 19 UF/m² +IVA):** Cumple el 100% de la normativa legal de aislación para recepción DOM con ventanas estándar.
   - **Nivel Confort & Eficiencia (22 a 24 UF/m² +IVA):** Incorpora ventanas termopanel DVH en recintos habitables, mayor densidad aislante y sellos herméticos perimetrales (hasta 40% de ahorro energético).
   - **Nivel Premium / EIFS (26 a 29 UF/m² +IVA):** Envolvente térmica exterior continua (EIFS) o SIP de alta densidad, eliminación total de puentes térmicos y apto para Calificación Energética de Viviendas (CEV).
   - **Pauta de Comunicación Comercial (Spec 007 — ex-011):** En páginas de venta (`index.html`, `precios.html`, `servicios/*`), estos estándares se comunican a través de beneficios tangibles de habitabilidad, ahorro energético y carpeta técnica lista para recepción municipal en la DOM, reservando las fórmulas matemáticas y citas a artículos legales numéricos exclusivamente para el blog técnico y expedientes de ingeniería.
8. **Regla Anti-Sobrepromesas y Realismo Comercial:**
   - **REGLA ANTI-SOBREPROMESAS:** En todo copy, cotizador o post de blog, queda prohibido prometer habitabilidad ininterrumpida, aprobaciones municipales como hecho consumado o presupuestos mágicos. La venta debe basarse en método constructivo, contrato a suma alzada, faena limpia y cumplimiento normativo.
   - **Segundos Pisos:** Reemplazar *"sin interrumpir la habitabilidad"* por *"Montaje rápido en seco planificado para minimizar los tiempos de obra e impacto en tu rutina diaria"* y *"Protocolos de faena limpia y coordinación por etapas"*.
   - **Presupuestos:** Enfocar en *"Contrato a suma alzada con itemizado detallado: total transparencia en cada partida sin cobros imprevistos"*.
   - **Gestión Municipal (DOM):** En etapas integrales (`Idea` `+8%` / `Planos` `-3%` para Casas Nuevas y Ampliaciones), enfocar en gestión completa desde el Permiso de Edificación hasta el **Certificado de Recepción Final Definitiva** exclusivamente sobre obras ejecutadas por Cuatropuntas (prohibido prometer aprobaciones garantizadas).
   - **Garantías Legales:** Citar respaldo contractual conforme al **Art. 18 de la LGUC** (hasta 10 años en estructura).
9. **Asistentes Conversacionales como Vendedor Consultivo Informativo y SDR de Embudo (Spec 037 — ex-015):**
   - **Misión Comercial:** Los asistentes en `lib/whatsapp-ai.js` (`api/webhooks/whatsapp.js`) y `api/chat.js` combinan el rol de **vendedor consultivo + orientador web**: responden a fondo las dudas reales con datos SSOT (precios +IVA, inclusiones/exclusiones, plazos, formas de pago, método *in situ*, DOM y logística regional), comparten el enlace exacto de la página/sección donde vive esa información (`/precios`, `#casa-habitable`, `#pedidos-regiones`, `/comparativa-contrato`, `#guias-dom`, blog) y cierran derivando al **formulario específico de su servicio** (`/servicios/<servicio>#cotizador`, `?terminaciones=Habitable#cotizador`, `/subsidio-minvu-sitio-propio#contacto`, o `https://www.cuatropuntas.com/#cotizador` para consultas generales; evaluación directa en WhatsApp para pedidos especiales fuera de la RM).
   - **Regla de 3 Pasos:** Toda respuesta sobre proyectos debe componerse de: 1. Respuesta concreta e informativa (3 a 6 líneas o bullets SSOT + enlace a la sección informativa exacta), 2. Puente comercial (dimensionar m², comuna, sistema, terreno o etapa DOM), 3. CTA con enlace directo al formulario específico correspondiente (sin `cal.com` en leads fríos `!hasQuoted`).
   - **Protocolo de Salida Elegante (*Graceful Pivot*):** Ante mención de emails promocionales, campañas pasadas o consultas fuera de catálogo, prohibido responder "no sé" o inventar condiciones. Responder con el tenor mandatario exacto: *"Para revisar en detalle lo que conversaste o recibiste por correo y aplicar las condiciones exactas a tu proyecto, te invito a generar tu presupuesto preliminar en nuestro cotizador: https://www.cuatropuntas.com/#cotizador. Con esos datos, nuestro equipo técnico y de ventas toma tu requerimiento de inmediato para coordinar la visita a terreno."*
10. **Alcance Municipal DOM hasta Recepción Final Definitiva y Cláusula de Exclusión (Spec 035):**
    - **Ciclo Completo (`Idea` `+8%` / `Planos` `-3%`):** En Casas Nuevas y Ampliaciones / Segundos Pisos, cubre desde el expediente de Permiso de Edificación hasta la obtención del **Certificado de Recepción Final Definitiva** (derechos municipales `1,5%` tabla MINVU y empalmes definitivos aparte al costo real en presupuesto formal).
    - **Solo Ejecución (`PermisoAprobado` / `ArquitectoPropio` `-6%`):** Aplica solo ejecución material de obra con entrega de carpeta técnica del constructor (Libro de Obras, informes de calidad y certificados SEC); la tramitación DOM queda bajo el arquitecto patrocinante externo salvo contratación aparte. En Quinchos y Remodelaciones (`0%`) rige evaluación técnica en terreno.
    - **Cláusula Taxativa de Exclusión:** La tramitación de Recepción Final aplica exclusivamente sobre obras ejecutadas y dirigidas por Cuatropuntas según planos aprobados. Si el mandante o terceros ejecutan obras anexas no contratadas (quinchos, piscinas, ampliaciones adicionales o paisajismo/obras exteriores) o existen construcciones preexistentes sin regularizar en el predio, **Constructora Cuatropuntas no tramitará la Recepción Final**.
11. **Vertical de Recintos Deportivos (Spec 042 · `DEC-01` — Valores Netos +IVA):**
    - **Modalidades y Tarifas Base (`UF/m² + IVA`):** Multicanchas (`300–1200 m²`: Renovación `1,2–2,2` | Obra Nueva `2,8–4,5`), Fútbol 7 / Futsal (`600–2500 m²`: Renovación carpeta `1,5–2,3` | Obra Nueva `2,5–4,0`), Tenis (`500–900 m²`: Renovación `1,3–2,2` | Obra Nueva `3,2–4,8`), Camarines con Baños y Duchas (`30–300 m²`: Habilitación `15–24` | Obra Nueva `22–35`), y Recinto de Gimnasio (`100–1500 m²`: Habilitación galpón `8–15` | Obra Nueva `16–26`). Matriz detallada en [`matriz-precios-deportivos-uf.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Proyectos%20Vyxa%20Core/Cuatropuntas-Secure/.agents/skills/cotizador-deportivo-pricing/references/matriz-precios-deportivos-uf.md) y `lib/sports-quote-engine.js`.
    - **Exclusiones Taxativas y Adicionales:** Recinto de Gimnasio cubre exclusivamente **obra civil y estructura** (sin máquinas ni equipamiento móvil). La modalidad **Renovación / Habilitación** (`factorPermisos = 1.00`, sin recargo DOM `+8%` ni término `"remodelación"`) **excluye reparación estructural de losas fracturadas, hundimientos de sub-base y problemas de drenaje ocultos** sujetos a verificación en visita técnica. Los adicionales (`iluminacionLed` `+50 a +130 UF` + SEC TE1 y `cierreAlto` `+45 a +120 UF`) aplican únicamente en canchas abiertas (`HTTP 400` fuera de canchas).
    - **Cuota API y Canales:** El backend deportivo despacha dentro de `api/quote.js` (`11/12` Serverless Functions, con persistencia previa Fail-Safe y `api/_emailNurturing.js` bloqueado para `vertical: 'deportivo'`) y MCP `cotizar_recinto_deportivo`.
12. **Pedidos Especiales en Regiones y Parcelas Fuera de la RM (`servicios/casas-nuevas` · `Spec 007` — `2027-01-01`):**
    - **Alcance y Base Operativa:** La operación habitual se concentra en la Región Metropolitana (Santiago). Fuera de la RM se evalúan **pedidos especiales** (residencias a medida, viviendas contemporáneas en costa o pendiente y conjuntos de cabañas tipo tiny house) sujetos a factibilidad técnica y programación de obra.
    - **Primera Visita Técnica Pagada Fuera de la RM (Excepción):** Diagnóstico inicial en terreno (regiones cercanas, ej. V y VI Región) desde **`$150.000`** *(sin IVA con boleta de honorarios; `+19% IVA` si requiere factura de la constructora)* cubriendo traslado ida y vuelta desde Santiago, peajes troncales, combustible e inspección presencial. Visita directa con **Ingeniero Civil Calculista** o especialista estructural: referencia **`6 a 8 UF`** *(sin IVA con boleta de honorarios directa del profesional, o `+19% IVA` con factura, ajustable según distancia y región)*. En regiones más alejadas, pasajes/viáticos y estadía de visita se presupuestan previamente por escrito.
    - **Partidas del Presupuesto Fuera de la RM:** Traslados de cuadrilla, peajes troncales, camión para materiales y herramientas, combustible, viáticos y estadía cuando no es viable ida y vuelta diaria *(prohibido mencionar "camión arrendado" o arriendos)*; instalación de faenas y servicios provisorios (bodega, cierre, baño químico, agua y energía provisoria); obras externas de parcela (fosa séptica con resolución sanitaria SEREMI de Salud, empalmes exteriores APR/pozo, movimientos de tierra y fundaciones especiales por pendiente); adecuación climática regional y coordinación DOM local. Prohibido utilizar frases excluyentes explícitas (`"solo proyectos exclusivos"`, `"ticket mínimo"`) o exponer anillos RM.

---

## 4. Principios de Ejecución Técnica (Ex-Manifesto)

### 4.1. Planificación Obligatoria (Think Before Coding)
* **Validación de Premisas:** Prohibido asumir contexto o interpretar ambigüedades en silencio. Si hay incertidumbre técnica o de negocio, formula preguntas antes de escribir código.
* **Gestión de Alternativas:** Si una tarea tiene múltiples rutas de implementación, presenta las opciones clave y sus trade-offs antes de elegir una por defecto.
* **Criterio de Simplicidad:** Si un requerimiento puede resolverse de forma más compacta y mantenible, proponla abiertamente.

### 4.2. Minimalismo Estricto (Simplicity First)
* **Cero Características Extra:** No agregar funcionalidades, librerías, abstracciones o preparaciones para "futuros casos de uso" no solicitados explícitamente en la Spec.
* **Evitar la Sobre-ingeniería:** No crear microservicios, capas abstractas o configuraciones dinámicas innecesarias para lógica de propósito único.
* **Regla de Compactación:** Si una solución supera las ~150-200 líneas de código cuando puede resolverse en 50 líneas legibles y robustas, reescríbela de forma concisa.

### 4.3. Modificaciones Quirúrgicas (Surgical Changes)
* **Aislamiento del Diff:** Intervenir única y exclusivamente las líneas necesarias. No alterar espaciados, indentación ni comentarios de bloques adyacentes sin justificación.
* **Mimetismo de Estilo:** Respetar la arquitectura existente en el repositorio (CommonJS para backend Vercel, ES Modules en cliente si aplica).
* **Gestión de Huérfanos:** Eliminar importaciones, variables y funciones que queden sin uso tras tus propios cambios. No eliminar código preexistente sin autorización.

### 4.4. Ejecución Orientada a Metas (Goal-Driven & Loop)
* **Definición de Éxito:** Traducir los requisitos en criterios de aceptación técnicos y ejecutables (ej. `node -c api/quote.js` sale con código 0; test unitario valida cálculo de 100 m² = 1900 UF).
* **Planificación por Pasos Atómicos:** Dividir tareas complejas en pasos secuenciales con comando o prueba de verificación inmediata.
* **Bucle Autónomo de Verificación:** Ejecutar linters, sintaxis y tests localmente para corregir cualquier anomalía antes de declarar una tarea completada.

---

## 5. Identidad de Despliegue Oficial (SSOT)

* **Hosting / Plataforma:** Vercel
* **Cuenta CLI Autenticada:** `vyxacore`
* **Team / Org ID:** `raimundos-projects-38804fa5` (`team_pmn9ShRKvcKBYeho2wp2DFhC`)
* **Proyecto Vercel:** `cuatropuntas1` (`prj_6N8A2Djz74DVZ9pVtCkE5YKD3zIo`)
* **URL Oficial de Producción:** `https://www.cuatropuntas.com`
* **Repositorio Git (`origin`):** `https://github.com/Raimfb/Cuatropuntas1.git` (rama `main`)
* **Meta WhatsApp Cloud API (Producción):**
  - **Business ID:** `1885604828125767`
  - **WABA ID:** `910870268041946` (`Cuatropuntas SPA`)
  - **Phone Number ID Activo (`+56 9 2738 4075`):** `1243578125508024`

---

## 6. Índice Documental, Anclas Canónicas y Verificación

### 6.1. Índice Canónico de Specs
* **Fuente única de trazabilidad:** [`specs/README.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/specs/README.md) — 22 specs vigentes (incluye `041`), mapa de absorción de las 41 carpetas originales (`010`–`019`, `022`–`025`, `028`, `029`, `032`, `036`, `040`) y suites de prueba asociadas.
* **Regla de Spec Única:** No se crea una spec nueva para una funcionalidad ya gobernada; se **fusiona** en la spec canónica y se deja constancia en su tabla de *Trazabilidad de Fusión*. Toda spec consolidada declara `Estado`, `Última consolidación`, `Specs absorbidas`, `Archivos gobernados` y `Suites de pruebas`.

### 6.2. Anclas Canónicas de Conversión (no intercambiables)
Todas existen en `public/index.html` y en las landings de servicio, y están validadas por pruebas; cada una tiene un uso normativo:
* `https://www.cuatropuntas.com/#cotizador` (y `#contacto` en portada) → Hub Selector de Cotizadores (`#quote-hub-selector`) que deriva a las 5 landings con su propio cotizador preconfigurado; se mantiene como destino histórico de asistentes conversacionales residenciales, cuerpo de artículos del blog, *Graceful Pivot* (`Spec 037`), cintillos del blog, Lead Magnets PDF (`Spec 033`) y superficies agénticas `llms*.txt` / `auth.md` (`Spec 034`, `Spec 006`).
* Landings de campaña directas (cada una expone `#cotizador` y `#contacto` con cotizador embebido):
  - `https://www.cuatropuntas.com/servicios/casas-nuevas#cotizador` (soporta `?terminaciones=Habitable`)
  - `https://www.cuatropuntas.com/servicios/segundos-pisos#cotizador`
  - `https://www.cuatropuntas.com/servicios/quinchos#cotizador`
  - `https://www.cuatropuntas.com/servicios/remodelaciones#cotizador`
  - `https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador` (`Spec 042`)
* Prohibido inventar anclas nuevas (`#cotizar`, `#presupuesto`, `#agenda`) o dejar enlaces sin ancla en CTAs de conversión.

### 6.3. Verificación Obligatoria Antes de Cerrar un Cambio
```bash
node -c api/quote.js          # sintaxis de cada archivo .js intervenido
npx playwright test           # suite completa (253 tests, 37 archivos)
node scripts/seo-geo-guardian.js --dry-run   # 0 errores críticos en producción
```
* **Regla de Sincronización Atómica:** Si un cambio altera precios, teléfonos, plazos, alcance DOM o copy comercial, en el **mismo commit** deben actualizarse: `AGENTS.md`, la spec canónica afectada, `public/llms.txt` (≤ 4500 caracteres), `public/llms-full.txt`, `public/.well-known/agent-skills/*/SKILL.md` **y** su digest `sha256` en `index.json`, las páginas HTML y su JSON-LD, y las suites de prueba que los validan. Los digests se calculan sobre el contenido **LF** que sirve Vercel (`.gitattributes` fuerza `eol=lf` en `public/.well-known/**`); nunca sobre bytes CRLF locales.
* **Mutación de pruebas:** `tests/blog-automation.spec.js` e `tests/blog-image-generation.spec.js` escriben en `public/blog/*` y `public/sitemap.xml`, y restauran al finalizar. Si una corrida se interrumpe, restaurar con `git checkout -- public/blog public/sitemap.xml content/` antes de comitear.

---

## 7. Coherencia Total 1:1 (Oferta ↔ Entregable)

Regla innegociable (Principio VI de la [Constitución](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/docs/constitution.md)). Toda superficie comercial —web, `/precios`, cotizador, correo automático al lead, PDF adjunto, aviso interno al equipo, MCP y agentes IA— **debe** reflejar con fidelidad literal lo que eligió el lead:

* **Categoría:** el tipo de proyecto (Casa Nueva, Ampliación/Segundo Piso, Quincho, Remodelación) se conserva textualmente; prohibido redondearlo o reutilizar el de otra categoría.
* **Materialidad:** la etiqueta comercial debe ser exactamente la de la opción elegida. Para Quinchos: `Madera`, `Acero Galvanizado` (ambas 12 UF/m²) y `Albañilería / Acero Estructural` (15 UF/m²). Una combinación inválida se **rechaza** (400 en `/api/quote`, respuesta de error en MCP); nunca se sustituye en silencio por otra materialidad.
* **Whitelist estricta por categoría (sin fallbacks):** `Quincho` → `Madera`, `Acero Galvanizado` (`AceroGalvanizado`), `Albañilería`. `Casa Nueva`, `Ampliación / Segundo Piso` y `Remodelación` → `Acero Galvanizado` (`AceroGalvanizado`), `Panel SIP`, `Albañilería`. Las entradas legacy se normalizan internamente a `AceroGalvanizado` / `acero_galvanizado` sin emitir marcas registradas en respuestas ni entregables. Cualquier otra combinación —incluidas `Madera` fuera de Quincho, `Panel SIP` en Quincho, `Mixto` o paneles alternativos de marcas retiradas— responde **HTTP 400** con las opciones válidas y **aborta antes de generar PDF o despachar correos**.
* **Whitelist estricta de terminaciones `Habitable` (sin fallbacks):** `terminaciones: 'Habitable'` (Casa Habitable sin terminaciones finas · solo piso cerámica nacional · `-4 UF/m²` vs. Llave en Mano) aplica **únicamente** a `Casa Nueva` × (`AceroGalvanizado` | `SIP`). Cualquier otra combinación (`Habitable` con `Albanileria`, `Ampliacion`, `Quincho` o `Remodelacion`) responde **HTTP 400** en `/api/quote` **antes de generar PDF o despachar correos** y se rechaza en `/api/mcp`. El nivel `Basico` mantiene tarifa Llave en Mano con pintura blanca general (color a elección solo en habitación principal y comedor/sala).
* **Tarifa:** el rango UF y el UF/m² aplicado deben corresponder exactamente a la combinación categoría × materialidad de §3.
* **Exclusiones y observaciones:** cada categoría entrega solo sus notas de alcance; los recintos aplican únicamente a Remodelación; las observaciones del lead se reproducen sin alterar su sentido (en el PDF, con redacción de teléfonos, enlaces y correos y truncado a 2 líneas).
* **Prohibido el texto cruzado:** un Quincho no hereda textos, recintos ni exclusiones de casa/ampliación/remodelación, ni viceversa.
* **Madera solo en Quinchos:** Casa Nueva, Ampliación/Segundo Piso y Remodelación mantienen sus sistemas actuales (Acero Galvanizado, Panel SIP, Albañilería Armada) y no ofrecen ni aceptan `Madera`.

**Verificación obligatoria:** [`tests/coherencia-total-1a1.spec.js`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/tests/coherencia-total-1a1.spec.js) recorre la matriz categoría × materialidad y falla si un entregable cambia la materialidad, la tarifa, el tipo de proyecto o inyecta texto de otra categoría. Complementa a `tests/spec-031-coherencia-precios-global.spec.js` (`T031.6`).

---

## 8. Paleta de Colores Corporativos (SSOT)

Toda interfaz web, correo HTML transaccional/nurturing, PDF generado y tarjeta gráfica debe utilizar exclusivamente estos **4 colores oficiales** (y sus variaciones de opacidad/alpha para bordes sutiles, superficies atenuadas, estados hover o texto secundario):

| Token / Rol | Hex Oficial | Uso Obligatorio y Contraste |
| :--- | :--- | :--- |
| **Black (Base)** | `#05080B` | Fondos oscuros profundos, footer, tipografía oscura de alto contraste (`text-brand-black`), texto sobre botones/badges `#00B4F0`. |
| **Slate (Profundidad)** | `#0E1A24` | Cabeceras, superficies secundarias oscuras, tarjetas técnicas, encabezados de tablas/correos (`primary` / `brand-slate`). |
| **Cyan (Acento Principal)** | `#00B4F0` | Botones CTA primarios, estados activos, acentos de marca, enlaces sobre fondo oscuro (`secondary` / `brand-cyan`). |
| **White** | `#FFFFFF` | Texto principal sobre `#05080B` y `#0E1A24` (`rgba(255,255,255,0.72)` para texto secundario), superficies claras vigentes. |

- **Regla de Contraste Obligatoria:** Sobre botones, badges o fondos `#00B4F0`, utilizar **siempre** texto oscuro `#05080B` (nunca `#FFFFFF` sobre `#00B4F0`). Sobre `#05080B` y `#0E1A24`, usar `#FFFFFF` (y `rgba(255,255,255,0.72)` en texto secundario). En PDFKit, aplicar opacidades únicamente mediante `doc.save().fillOpacity(...) / strokeOpacity(...).restore()`.
- **Sobriedad Visual:** Prohibido añadir glows neón, sombras cian difuminadas o gradientes llamativos estilo "IA". Mantener superficies planas y alto contraste.
- **Estados Semánticos Mínimos:** Conservar rojo/verde únicamente donde una alerta de error o flujo de validación lo requiera explícitamente (`public/privacidad.html`, errores en formularios, errores críticos en Checklist DOM PDF y guardián SEO/GEO, `cancel_failed_admin` en visitas).

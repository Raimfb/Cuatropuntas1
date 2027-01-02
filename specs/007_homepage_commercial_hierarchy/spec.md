# Feature Specification: 007 - Jerarquía Comercial Web, Estándar Térmico OGUC, Copywriting de Ventas y Saneamiento de Landings

**Feature ID:** `007_homepage_commercial_hierarchy`  
**Estado:** IMPLEMENTED  
**Última consolidación:** 2027-01-01 (carruseles interactivos Antes/Después en `#servicios` Tarjetas 2 y 3 + eliminación total de imágenes duplicadas en portada, casos reales y landings)  
**Specs absorbidas:** `007_homepage_commercial_hierarchy`, `010_oguc_thermal_compliance_and_blog`, `011_commercial_copy_simplification`, y alcance web comercial/SEO de `014_quincho_technical_scope` (`EARS-014-01`, `EARS-014-02`, `EARS-014-07`)  
**Suites de pruebas:** `tests/verify.spec.js`, `tests/normative-compliance.spec.js`, `tests/quincho-scope.spec.js` (`T01.5`, capa landing), `tests/spec-007-pedidos-regiones-casas-nuevas.spec.js`, `tests/spec-007-before-after-carousels-no-duplicates.spec.js`  
**Archivos gobernados:** `public/index.html`, `public/precios.html`, `public/servicios/casas-nuevas.html`, `public/servicios/segundos-pisos.html`, `public/servicios/remodelaciones.html`, `public/servicios/quinchos.html`, `public/blog/posts/normativa-aislacion-termica-oguc-santiago-precios.html`, `AGENTS.md` (§3.3, §3.7, §3.8)  
**Metodología:** SDD (Notación EARS — Easy Approach to Requirements Syntax)

---

## Trazabilidad de Fusión y Reglas Derogadas

| Spec Fuente | Estado de Absorción | Requisitos Vigentes Preservados | Reglas Obsoletas Purgadas / Derogadas |
| :--- | :--- | :--- | :--- |
| **`007_homepage_commercial_hierarchy`** | Base consolidada (100%) | Hero limpio de subsidios, eliminación tarjeta azul L450, 4 tarjetas independientes en `#servicios`, pilar `03` en `#garantia`, banner secundario MINVU y preservación SSOT/LCP/CLS (`REQ-UBI-01..04`, `REQ-EVT-01..06`, `REQ-ERR-01..03`). | • **Derogada promesa de `REQ-EVT-04` (Tarjeta 2):** *"manteniendo la habitabilidad continua de la vivienda durante la obra"* → reemplazada por copy anti-sobrepromesas (`AGENTS.md §3.8`): *"Montaje rápido en seco planificado para minimizar los tiempos de obra e impacto en tu rutina diaria, con protocolos de faena limpia y coordinación por etapas"*.<br>• **Derogados trailing slashes `/servicios/*/`:** sustituidos por rutas canónicas limpias (`/servicios/casas-nuevas`, `/servicios/segundos-pisos`, `/servicios/remodelaciones`, `/servicios/quinchos`). |
| **`010_oguc_thermal_compliance_and_blog`** | Absorbida (100%) | Blindaje base `19`/`22 UF/m² +IVA` y 3 Niveles de Confort Térmico (`EARS-010-01`), artículo técnico SEO en el blog (`EARS-010-04`), parámetros térmicos Zona 3 RM en `AGENTS.md §3.7` (`EARS-010-05`) y suite `tests/normative-compliance.spec.js` (`EARS-010-06`). | • **Derogado `EARS-010-02` por `011`:** prohibido mostrar fórmulas matemáticas de laboratorio ($U \le 0.38\ \text{W/m}^2\text{K}$, $R_{100} \ge 260$) en tarjetas de venta de `index.html` y `precios.html`.<br>• **Derogado `EARS-010-03` por `011`:** prohibido citar artículos legales numéricos (`Art. 4.1.10`, `Art. 5.1.6` OGUC) en páginas de venta (`index.html`, `precios.html`, `servicios/casas-nuevas.html`, `servicios/segundos-pisos.html`). Rigor reservado exclusivamente al blog técnico y `AGENTS.md`. |
| **`011_commercial_copy_simplification`** | Absorbida (100%) | Desescalada comercial a beneficios de habitabilidad, ahorro energético y recepción municipal en páginas de venta (`EARS-011-01..03`), preservación intacta del rigor matemático en el blog (`EARS-011-04`), coexistencia en `AGENTS.md §3.7` (`EARS-011-05`) y suite `normative-compliance.spec.js` (`EARS-011-06`). | Ninguna (prevalece integralmente sobre `EARS-010-02` y `EARS-010-03`). |
| **`014_quincho_technical_scope`** *(capa landing comercial/SEO)* | Absorbida parcialmente (capa web/SEO) | Definición pública de Alcance Base vs. Exclusiones Taxativas de Quinchos (`EARS-014-01`, `EARS-014-02`) y saneamiento comercial/SEO de `public/servicios/quinchos.html` (`EARS-014-07`, `T01.5`). *(La lógica del motor `api/quote.js`, PDF y wizard `#step3QuinchoResumen` pertenece al dominio del cotizador).* | • **Purgadas sobrepromesas en `public/servicios/quinchos.html`:** eliminadas menciones en `<meta description>`, Open Graph, JSON-LD y tarjetas que afirmaban que redes sanitarias, eléctricas, de gas o cubiertas de granito/cuarzo vienen incluidas en la tarifa base (`12`/`15 UF/m² +IVA`). |

### Evoluciones Vigentes Complementarias en `public/index.html` (Otras Specs Activas)
* **`2027-01-01` (Pedidos Especiales en Regiones y Parcelas Fuera de la RM en `servicios/casas-nuevas.html`):**
  - Incorpora sección `#pedidos-regiones` con galería 2×2 de 4 renders arquitectónicos referenciales (`region_residencia_miami_1piso`, `region_casa_costa_mirador`, `region_tinyhouse_autor`, `region_cabanas_boutique_tinyhouse`, `1280×720` WebP `< 150 KB` + fallback JPG), transparencia de primera visita técnica pagada fuera de la RM (desde `$150.000` diagnóstico inicial en regiones cercanas o `6 a 8 UF` con Ingeniero Civil Calculista; sin IVA con boleta de honorarios o `+19% IVA` con factura) y partidas logísticas/de parcela sin exponer anillos RM ni lenguaje excluyente explícito.
  - Sincroniza 6ª pregunta en acordeón FAQ y `FAQPage` JSON-LD (sin alterar `Service.offers` ni `<meta description>`), enlace sutil desde el Hero y nota bajo `#contacto`.
* **`2026-12-29` (Hub Comercial + Casa Habitable + Espacios Deportivos):**
  - `#servicios` evoluciona de 4 a **5 tarjetas independientes**, incorporando **Espacios Deportivos y Obra Civil** (`/deportivo_multicancha.webp`, `Desde 1,2 UF/m² +IVA`, enlace a `/servicios/espacios-deportivos` y `/servicios/espacios-deportivos#cotizador`).
  - Nuevo bloque comparativo visual `#casa-habitable` con foto (`/casa_habitable_sin_terminaciones.webp`) contrastando **Casa Llave en Mano (desde 19 UF/m²)** —incluido detalle del **Nivel Básico** (pintura blanca; color solo habitación principal y comedor/sala)— vs. **Casa Habitable sin terminaciones finas (desde 15 UF/m² Acero Galvanizado · 17 UF/m² Panel SIP)** y explicación en español claro de qué exige la DOM. Replicado en `public/servicios/casas-nuevas.html` y `public/precios.html`.
  - La sección `#cotizador` / `#contacto` de `public/index.html` reemplaza el formulario embebido por **`#quote-hub-selector`** (5 tarjetas directas a `/servicios/<servicio>#cotizador`, más acceso rápido `?terminaciones=Habitable`). Las 4 landings residenciales y `precios.html` exponen `<div id="cotizador">` junto a `#contacto`.
* **`Spec 035` (`specs/035_alcance_dom_recepcion_final/spec.md`):** Evoluciona los pilares `01` (*Permiso de Edificación y Recepción Final Definitiva*) y `02` (*Exclusión por Obras Anexas o Preexistencias*) en `#garantia`, precisando el ciclo DOM completo en `Idea`/`Planos`, modalidad solo ejecución (`-6%`) y exclusión por obras no contratadas o preexistencias sin regularizar, preservando el pilar `03` (*Presupuesto Cerrado y Plazos de Entrega*) y respaldo Art. 18 LGUC.
* **`Spec 039` (`specs/039_cotizador_adjuntos_drive_visita/spec.md`):** Incorpora en el subtítulo del Hero (`#inicio`) la diferenciación explícita de construcción **100% *in situ* y a medida (no casas prefabricadas modulares)**, además de bloques FAQ de alcance rural, plazos desglosados y formas de pago/financiamiento 2026.
* **`Spec 031` (`specs/031_coherencia_precios_sitio_global/spec.md`, incluye `ex-036`):** Gobierna la transparencia global de tarifas netas `+IVA`, el ajuste DOM y la reserva interna territorial (cero exposición pública de anillos logísticos).

---

## 1. Resumen Ejecutivo y Alcance

Esta especificación consolidada gobierna la arquitectura comercial, visual, normativa y de copywriting del sitio web de ventas de Constructora Cuatropuntas SpA (`public/index.html`, `public/precios.html` y fichas en `public/servicios/*`) junto con el artículo técnico de autoridad sobre acondicionamiento térmico OGUC en el blog:

1. **Posicionamiento Privado de Alto Valor (`007`):** Posiciona a Cuatropuntas como constructora integral llave en mano con 4 servicios privados independientes en `#servicios`, Hero despejado de menciones a subsidios, pilar `03` contractual en `#garantia` y acreditación MINVU confinada a un banner secundario de precalificación estricta.
2. **Estándar Térmico y 3 Niveles de Confort (`010` + `011`):** Blinda la tarifa base de **19 UF/m² +IVA** como vivienda habitable con aislación reglamentaria lista para recepción municipal DOM, ofreciendo 3 niveles transparentes (`19`, `22 a 24`, `26 a 29 UF/m² +IVA`) comunicados en beneficios humanos en páginas de venta y respaldados con rigor técnico completo (`Art. 4.1.10`, $U \le 0.38$, $R_{100} \ge 260$, `TechArticle`) en el blog y `AGENTS.md §3.7`.
3. **Realismo Comercial y Saneamiento de Quinchos (`007` + `014` + `AGENTS.md §3.8`):** Erradica sobrepromesas (como habitabilidad ininterrumpida en segundos pisos o inclusión de redes sanitarias/eléctricas y granito en tarifa base de quinchos), alineando copys, metadatos y JSON-LD con la realidad contractual.

---

## 2. Requisitos del Sistema (Notación EARS)

### 2.1. Requisitos Generales del Sistema (Ubiquitous Requirements)

* **REQ-UBI-01 [Integridad Sintáctica]:** Todo archivo HTML y JS modificado **DEBE** compilar o validar sin errores sintácticos (`node -c` en scripts asociados y sintaxis HTML5 válida en `public/index.html`, `public/precios.html` y `public/servicios/*`).
* **REQ-UBI-02 [Preservación de SSOT de Precios]:** Todo precio referencial expuesto en la portada y fichas de servicio **DEBE** concordar estrictamente con la matriz oficial neta `+IVA` de [`AGENTS.md`](file:///c:/Users/raimu/Documents/vyxa%20core/Cuatropuntas-Secure/AGENTS.md):
  - Casas Nuevas (1 Piso): desde **19 UF/m² +IVA** (Acero Galvanizado `19`, SIP `21`, Albañilería `25`).
  - Segundos Pisos y Ampliaciones: desde **22 UF/m² +IVA** (Acero Galvanizado `22`, SIP `24`, Albañilería `27`).
  - Quinchos y Terrazas: desde **12 UF/m² +IVA** (Acero Galvanizado `12`, Albañilería `15`).
  - Remodelaciones Integrales (`>25 m²`): desde **11 UF/m² +IVA** (Acero Galvanizado `11`, Albañilería `13`); Baño Completo **65 a 95 UF**, Cocina Integral **90 a 160 UF**.
* **REQ-UBI-03 [Preservación de Telefonía y Canales]:** Queda terminantemente **PROHIBIDO** alterar o reintroducir el número purgado `63482439`. Los CTAs de contacto **DEBEN** preservar el WhatsApp oficial de captura `+56 9 2738 4075` (`56927384075`), el número comercial de cierre/alertas `+56 9 7909 2027` (`56979092027`) donde corresponda y el enlace oficial de agendamiento `https://cal.com/cuatropuntas.com/visita-tecnica`.
* **REQ-UBI-04 [Imágenes y Rendimiento LCP/CLS]:** Todas las imágenes de las tarjetas de servicios **DEBEN** servirse con etiquetas `<picture>` que incluyan formato `.webp` optimizado, dimensiones explícitas (`width`, `height`) y atributo `loading="lazy"` para prevenir desplazamientos de diseño acumulado (CLS).
* **EARS-010-01 / EARS-011-01 [Blindaje Base y 3 Niveles Térmicos]:** El sistema **DEBE** mantener inalterados los valores base oficiales (**19 UF/m² +IVA** Casas Nuevas y **22 UF/m² +IVA** Segundos Pisos) y la estructura de **3 Niveles de Confort y Desempeño Térmico** en `public/index.html` y `public/precios.html`:
  - *Nivel Base Normativo (`Desde 19 UF/m² +IVA`)*: vivienda habitable llave en mano con aislación térmica reglamentaria completa en techumbre y muros lista para recepción municipal DOM.
  - *Confort & Eficiencia (`22 a 24 UF/m² +IVA`)*: incorpora ventanas termopanel (DVH) en recintos habitables, mayor densidad aislante y ahorro de hasta 40% en climatización.
  - *Premium / EIFS (`26 a 29 UF/m² +IVA`)*: envolvente térmica exterior continua (EIFS) o Panel SIP de alta densidad, eliminación de pérdidas de calor y estándar apto para Calificación Energética de Viviendas (CEV).

### 2.2. Jerarquía Comercial de Portada (`public/index.html` — `007`)

* **REQ-EVT-01 [Hero Value Proposition (`#inicio`)]:** **CUANDO** el visitante visualice el Hero Section sobre el pliegue inicial (*above the fold*), la línea de valor destacada (`header#inicio p.text-orange-200`) **DEBE** contener textualmente:
  ```text
  Precios desde 19 UF/m² +IVA · Construcción Llave en Mano · Trámites DOM Incluidos
  ```
  y **NO DEBE** contener `"Trabajamos con subsidios MINVU"` ni `"subsidios MINVU"`. El subtítulo superior coexiste con la diferenciación *100% in situ y a medida (no casas prefabricadas modulares)* definida en `Spec 039`.
* **REQ-EVT-02 [Eliminación de Tarjeta Azul L450]:** **CUANDO** se renderice la sección de autoridad (`"¿Por qué elegirnos?"`), el bloque destacado azul de subsidios (`div.bg-blue-50`) **NO DEBE** existir en el DOM.
* **REQ-EVT-03 [Badge Superior de Autoridad]:** **CUANDO** se rendericen los badges superiores bajo `"¿Por qué elegirnos?"`, el badge secundario **DEBE** exhibir `"Construcción Llave en Mano"` en sustitución de `"Trabajamos con Subsidios MINVU"`.
* **REQ-EVT-04 [Desacoplamiento a 5 Tarjetas Sólidas e Imágenes Únicas (`#servicios` y `#casos-reales`)]:** **CUANDO** se renderice la sección `#servicios`, el contenedor principal **DEBE** exhibir exactamente cinco (5) tarjetas de servicios independientes con encabezados `<h3>` exactos, imágenes `.webp` **únicas y sin duplicación** dentro de la misma página (tampoco repetidas con Hero ni `#casos-reales`), y enlaces canónicos limpios sin trailing slash:
  1. **Tarjeta 1 — `Casas Nuevas Llave en Mano`:** Acero Galvanizado, Panel SIP y Albañilería Armada; desde `19 UF/m² +IVA`; imagen dedicada `/servicio_casa_nueva_rm.webp` (`.jpg` fallback); enlace `/servicios/casas-nuevas`.
  2. **Tarjeta 2 — `Segundos Pisos y Ampliaciones`:** Estructuras ultralivianas (Acero Galvanizado y SIP) sin sobrecargar fundaciones; copy realista conforme a `AGENTS.md §3.8` (*"Montaje rápido en seco planificado para minimizar los tiempos de obra e impacto en tu rutina diaria, con protocolos de faena limpia y coordinación por etapas"* — prohibido prometer habitabilidad continua ininterrumpida); desde `22 UF/m² +IVA`; **carrusel interactivo Antes/Después de 2 fotos coherentes** (`#carousel-segundos-pisos`: `/segundo_piso_antes.webp` y `/segundo_piso_despues.webp`, controles accesibles `Antes`/`Después`, flechas y puntos, etiqueta sobria `"Propuesta arquitectónica referencial"`); enlace `/servicios/segundos-pisos`.
  3. **Tarjeta 3 — `Remodelaciones Integrales`:** Baños completos (`65 a 95 UF`), cocinas a medida (`90 a 160 UF`) y renovaciones integrales (`>25 m²` desde `11 UF/m² +IVA`); **carrusel interactivo Antes/Después de 2 fotos coherentes de casa estrictamente de 1 piso (sin segundo piso)** (`#carousel-remodelaciones`: `/remodelacion_1piso_antes.webp` y `/remodelacion_1piso_despues.webp`, mismos controles accesibles y etiqueta `"Propuesta arquitectónica referencial"`); enlace `/servicios/remodelaciones`.
  4. **Tarjeta 4 — `Quinchos y Terrazas de Alto Estándar`:** Alcance base explícito (cobertizo en madera o acero, radier afinado, parrilla en obra revestida en ladrillos refractarios con mecanismo elevable y manivela frontal, campana con tiraje y mesón básico) y aclaración de que empalmes sanitarios, electricidad, muebles cerrados y cubiertas en piedra se cubican en visita técnica (sin sobreprometer granito, iluminación ni conexiones incluidas en `12 UF/m² +IVA`); imagen `/quincho_premium_chile_1770071485791.webp`; enlace `/servicios/quinchos`.
  5. **Tarjeta 5 — `Espacios Deportivos y Obra Civil`:** Multicanchas, Fútbol 7/Futsal, Tenis, Camarines y Obra Civil de Gimnasios desde `1,2 UF/m² +IVA`; imagen `/deportivo_multicancha.webp`; enlace `/servicios/espacios-deportivos`. En `#casos-reales`, cada caso usa una imagen propia dedicada (`/caso_casa_la_florida.webp`, `/caso_segundo_piso_puente_alto.webp`, `/caso_quincho_maipu.webp`), y ninguna landing de servicio repite imágenes de contenido en la misma página.
* **REQ-EVT-05 [Pilar 03 de Garantía Técnica (`#garantia`)]:** **CUANDO** se renderice el bloque de garantías en `#garantia`, el ítem `03` **DEBE** sustituir `"Subsidios MINVU"` por:
  - Título: `Presupuesto Cerrado y Plazos de Entrega`
  - Descripción: Contrato a suma alzada con cronograma de avance y partidas claramente especificadas, sin cobros imprevistos fuera de contrato.
  *(Los pilares `01` y `02` y el respaldo Art. 18 LGUC se mantienen sincronizados con `Spec 035`.)*
* **REQ-EVT-06 [Banner Secundario de Acreditación MINVU]:** **CUANDO** el visitante recorra la portada previo al cierre/cotizador, **DEBE** presentarse un bloque sobrio de acreditación y filtro de prospección con:
  - Encabezado/Badge: `Sello de Acreditación Técnica` (MINVU).
  - Copy de calificación estricta: `"Acreditados ante el MINVU para Construcción en Sitio Propio (DS1 y DS49)"` y `"Requisito estricto: Terreno propio y subsidio adjudicado en mano"`.
  - Enlace canónico discreto hacia `/subsidio-minvu-sitio-propio`.

### 2.3. Desescalada Comercial Térmica y Rigor Técnico en Blog (`010` + `011`)

* **EARS-011-02 [Lenguaje de Beneficios en Portada y `/precios` — Sustituye `EARS-010-02`]:** **MIENTRAS** el usuario visualiza la sección *"Estándares de Confort y Desempeño Térmico"* en `public/index.html` y `public/precios.html`, el sistema **DEBE** comunicar los 3 niveles (`Nivel Base Normativo`, `Confort & Eficiencia`, `Premium / EIFS`) a través de beneficios tangibles de confort interior, ahorro energético (hasta 40% en climatización) y carpeta lista para recepción municipal DOM, **PROHIBIENDO** citas a decretos numéricos (`Art. 4.1.10`, `Art. 5.1.6`) y fórmulas/unidades de laboratorio (`W/m²K`, `U <= 0.38`, `R100`).
* **EARS-011-03 [Humanización de Fichas de Servicios — Sustituye `EARS-010-03`]:** **MIENTRAS** el usuario consulta `public/servicios/casas-nuevas.html` y `public/servicios/segundos-pisos.html`, el sistema **DEBE** comunicar los atributos técnicos en lenguaje claro orientado al cliente:
  - `casas-nuevas.html`: aislación integral adaptada al *clima de Santiago*, *barrera de vapor/humedad* contra condensaciones y gestión *DOM* hasta *Recepción Final*, sin `Art. 4.1.10` ni `Art. 5.1.6`.
  - `segundos-pisos.html`: montaje liviano en seco sin sobrecargar cimientos, *aislación* y *confort* termoacústico y gestión *DOM*, sin `Art. 4.1.10` ni `Art. 5.1.6`.
* **EARS-010-04 / EARS-011-04 [Preservación de Rigor Técnico en Artículo del Blog]:** El sistema **DEBE** mantener publicado e íntegro el artículo de autoridad `public/blog/posts/normativa-aislacion-termica-oguc-santiago-precios.html` (registrado en `public/blog/posts.json`, `public/blog/index.html` y `public/sitemap.xml`) conservando:
  - Explicaciones técnicas completas del **Art. 4.1.10 OGUC**, transmitancia máxima **$U \le 0.38\ \text{W/m}^2\text{K}$**, resistencia **$R_{100} \ge 260$**, comparativa Acero Galvanizado/SIP/EIFS y rangos `19`, `22–24` y `26–29 UF/m²`.
  - Marcado Schema.org `TechArticle` con entidad `FAQPage`, metadatos Open Graph y Twitter Cards.
  - Contenedor reactivo `#blog-comments-container` con `data-slug="normativa-aislacion-termica-oguc-santiago-precios"`.
  - Enlace al cotizador oficial y WhatsApp oficial `56927384075` (`+56 9 2738 4075`), con ausencia total del número purgado `63482439`.
* **EARS-010-05 / EARS-011-05 [Sincronización del SSOT en `AGENTS.md §3.7`]:** El archivo `AGENTS.md` **DEBE** mantener documentados los parámetros normativos de ingeniería (Zona 3 RM, `Art. 4.1.10 OGUC`, `Ley 21.305`, $U \le 0.38$, $R_{100} \ge 260$, 3 niveles `Base Normativo`, `Confort & Eficiencia`, `Premium / EIFS`) junto con la pauta comercial de desescalada para páginas de venta.

### 2.4. Saneamiento Comercial y SEO de Quinchos (`014`, capa landing)

* **EARS-014-01 / EARS-014-02 [Delimitación Comercial de Quinchos]:** La documentación comercial y `public/servicios/quinchos.html` **DEBEN** reflejar fielmente la matriz oficial (`AGENTS.md §3.3`):
  - *Alcance Base Incluido (`12` Acero Galvanizado / `15 UF/m² +IVA` Albañilería):* cobertizo o techumbre estructural, radier afinado, parrilla en obra con ladrillos refractarios y mecanismo elevable con manivela frontal, campana con ducto de tiraje y mesón de apoyo lateral básico.
  - *Exclusiones Taxativas (a cubicar y presupuestar en terreno tras visita técnica):* redes sanitarias (agua potable, grifería, lavacopas, desagües), canalización eléctrica desde tablero/iluminación decorativa, muebles cerrados bajo mesón, cubiertas en piedra natural (granito, mármol, cuarzo) y spiedos motorizados u otros accesorios.
* **EARS-014-07 [Saneamiento de Metadatos y Copys en `public/servicios/quinchos.html`]:** La landing `public/servicios/quinchos.html` **NO DEBE** afirmar en `<meta description>`, Open Graph, JSON-LD ni tarjetas de equipamiento que instalaciones sanitarias/de gas, conexiones eléctricas o cubiertas de granito/cuarzo vienen incluidas en la tarifa base (`"Incluye parrillas, hornos y conexiones hidráulicas y eléctricas"`, `"barras en granito o hormigón, y redes de agua y luz"`, `"Instalaciones sanitarias y de gas integradas"`). En su lugar **DEBE** explicitar el equipamiento base y las partidas adicionales a presupuestar en visita técnica en terreno.

### 2.5. Pedidos Especiales en Regiones y Parcelas Fuera de la RM (`public/servicios/casas-nuevas.html` — `2027-01-01`)

* **EARS-007-REG-01 [Sección y Descubrimiento]:** `public/servicios/casas-nuevas.html` **DEBE** exponer la sección `#pedidos-regiones` (entre `#casa-habitable` y el bloque FAQ), enlazada de forma sobria desde el Hero y referenciada bajo el subtítulo del cotizador `#contacto`, manteniendo intactos `#quote-wizard-container` y el cotizador RM.
* **EARS-007-REG-02 [Galería Arquitectónica Referencial 2×2]:** `#pedidos-regiones` **DEBE** presentar 4 propuestas arquitectónicas en grilla `2×2` con `<picture>` (`.webp` `1280×720` `< 160 KB` + `.jpg` fallback, `width="1280"`, `height="720"`, `loading="lazy"`) y pie visible `"Propuesta arquitectónica referencial"`: residencia en L estilo Miami, casa mirador de costa/pendiente, refugio tipo tiny house de autor y conjunto de cabañas boutique tipo tiny house. El tono **DEBE** comunicar alto estándar por alcance arquitectónico sin frases excluyentes explícitas (`"solo proyectos exclusivos"`, `"ticket mínimo"`, etc.).
* **EARS-007-REG-03 [Transparencia de Visita Técnica Pagada y Partidas Fuera de la RM]:** `#pedidos-regiones` **DEBE** transparentar que la base operativa está en Santiago (RM), que la primera visita fuera de la RM es pagada (desde `$150.000` diagnóstico inicial en regiones cercanas, o `6 a 8 UF` con Ingeniero Civil Calculista; sin IVA con boleta de honorarios o `+19% IVA` con factura; pasajes/viáticos/estadía cotizados aparte en regiones más lejanas) y las partidas del presupuesto: traslados, peajes, camión, combustible y viáticos/estadía (prohibido `"camión arrendado"`), instalación de faenas/servicios provisorios, obras externas de parcela (fosa séptica SEREMI, empalmes APR/pozo, movimientos de tierra/pendiente), adecuación climática y programación anticipada.
* **EARS-007-REG-04 [Sincronización SEO/GEO y Guardrails]:** La landing **DEBE** incluir una 6ª pregunta coherente en el acordeón FAQ visible y en `FAQPage` JSON-LD sin alterar `Service.offers` (`15–25 UF/m²`), `<meta name="description">` (`120–165` chars), ni introducir `email` en JSON-LD (`Spec 034`), anillos RM/`+22%`/`+18%` (`Spec 036`), jerga térmica (`Art. 4.1.10`, `W/m²K`) ni marcas retiradas (`Metalcom`/`Metalcon`/`Cintac`/`Covintec`).

### 2.6. Comportamientos No Permitidos (Unwanted Behavior Requirements)

* **REQ-ERR-01:** **NO SE DEBE** eliminar `public/subsidio-minvu-sitio-propio.html` ni romper su ruta canónica `/subsidio-minvu-sitio-propio`.
* **REQ-ERR-02:** **NO SE DEBE** alterar el funcionamiento ni los identificadores de campo del cotizador `#quote-wizard-container`.
* **REQ-ERR-03:** **NO SE DEBE** desbalancear la jerarquía visual de la grilla en dispositivos móviles (`viewport < 768px`).
* **REQ-ERR-04:** **NO SE DEBE** reintroducir la frase derogada de habitabilidad continua en segundos pisos ni jerga térmica de laboratorio (`Art. 4.1.10`, `Art. 5.1.6`, `W/m²K`) en páginas de venta.

---

## 3. Criterios de Aceptación Verificables

1. **Suite `tests/verify.spec.js` (Rebalanceo Comercial `Spec 007`):**
   - `header#inicio p.text-orange-200` contiene `Precios desde 19 UF/m² +IVA · Construcción Llave en Mano · Trámites DOM Incluidos` y excluye `subsidios MINVU`.
   - `#servicios h3` cuenta exactamente 4 encabezados: `Casas Nuevas Llave en Mano`, `Segundos Pisos y Ampliaciones`, `Remodelaciones Integrales`, `Quinchos y Terrazas de Alto Estándar`, con enlaces limpios sin trailing slash y sus 4 imágenes `.webp` existentes sin 404.
   - Cero bloques `div.bg-blue-50` en la sección `"¿Por qué elegirnos?"`.
   - En `#garantia`, existe el pilar `03` (`Presupuesto Cerrado y Plazos de Entrega`) y cero ocurrencias de `Subsidios MINVU` como pilar de garantía.
   - Existe el banner `"Sello de Acreditación Técnica"` con el texto estricto de DS1/DS49 + terreno propio/subsidio en mano y enlace `a[href="/subsidio-minvu-sitio-propio"]`.
2. **Suite `tests/normative-compliance.spec.js` (`T01.1–T01.4`, `EARS-010-06` / `EARS-011-06`):**
   - `T01.1`: `index.html` y `precios.html` exhiben `19 UF`, `22 a 24 UF`, `26 a 29 UF`, los 3 niveles (`Base Normativo`, `Confort & Eficiencia`, `Premium / EIFS`), `"Estándares de Confort y Desempeño Térmico"` y `"recepción municipal"`, excluyendo `Art. 4.1.10` y `W/m²K`.
   - `T01.2`: `casas-nuevas.html` y `segundos-pisos.html` comunican clima de Santiago, barrera de vapor/humedad, aislación, confort y DOM/Recepción Final sin `Art. 4.1.10` ni `Art. 5.1.6`.
   - `T01.3`: `public/blog/posts/normativa-aislacion-termica-oguc-santiago-precios.html` existe con `TechArticle`, `#blog-comments-container` + `data-slug`, WhatsApp `56927384075`, ausencia del número purgado `63482439` y rigor térmico (`4.1.10`, `0.38`, `260`).
   - `T01.4`: `AGENTS.md` contiene `4.1.10`, `Zona 3 RM`, `0.38`, `260`, `21.305` y los 3 niveles térmicos.
3. **Suite `tests/quincho-scope.spec.js` (`T01.5`, capa landing):**
   - `public/servicios/quinchos.html` no contiene afirmaciones falsas de redes sanitarias/eléctricas/gas o granito incluidos en tarifa base y explicita equipamiento base vs. partidas adicionales a presupuestar en visita técnica.
4. **Regresión Global:** `npx playwright test` pasa al 100% con 0 fallos.

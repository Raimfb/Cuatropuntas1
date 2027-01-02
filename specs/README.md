# Índice Canónico de Especificaciones (SSOT Documental)

**Proyecto:** Constructora Cuatropuntas SpA (`cuatropuntas-secure`)  
**Última consolidación:** 2027-01-01  
**Metodología:** Spec-Driven Development (SDD) / EARS  
**Fuente de verdad superior:** [`AGENTS.md`](../AGENTS.md) + [`docs/constitution.md`](../docs/constitution.md)

Este índice es la única fuente de trazabilidad de specs del repositorio. Toda spec vigente vive en `specs/00X_nombre/`; las specs absorbidas **no** se recrean como carpetas nuevas ni se referencian como si estuvieran vigentes.

---

## 1. Specs Canónicas (23 canónicas)

| # | Spec canónica | Alcance | Estado | Última consolidación | Specs absorbidas |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 001 | [`core_quote_engine`](001_core_quote_engine/spec.md) | Motor de cotización, matriz UF/m², Casa Habitable (`-4 UF/m²`), tarifado húmedo, factores DOM y reserva territorial interna | IMPLEMENTED | 2026-12-29 | `013` (backend), `014` (backend), `029` + `029.1` + `029.2`, `029.3` (lógica interna) |
| 002 | [`modular_quote_wizard`](002_modular_quote_wizard/spec.md) | Cotizador web polimórfico, filtrado `Habitable` por sistema, anclas `#cotizador` y guardas de idempotencia | IMPLEMENTED | 2026-12-29 | `016`, `018`, `024` (+`024.1`–`024.3`), piezas UI de `013`/`014`, `017`, `022`, `029.1`, `035` |
| 003 | [`blog_automation_engine`](003_blog_automation_engine/spec.md) | Pipeline de compilación y publicación del blog, sitemap, disclaimer de vigencia, aislamiento vertical deportivo, guardrails `400` y filtros | IMPLEMENTED | 2026-12-16 | `032`, `017` (`EARS-017-R01`) |
| 004 | [`weekly_blog_cron_automation`](004_weekly_blog_cron_automation/spec.md) | Piloto semanal, curaduría multi-fuente, alternancia 50/50 + estacionalidad `DEC-05`, vertical deportivo, 5 plantillas WebP `< 100 KB`, auto-reparación, Facebook y modelos Gemini 3.5+ | IMPLEMENTED | 2026-12-16 | `019`, `012`, `040` (`REQ-040-03`, `REQ-040-04`) |
| 005 | [`blog_comments_and_leads`](005_blog_comments_and_leads/spec.md) | Comentarios del blog y captura de leads para email marketing | IMPLEMENTED | 2026-12-03 | — (independiente) |
| 006 | [`agent_auth_discovery`](006_agent_auth_discovery/spec.md) | `auth.md`, `.well-known/*`, RFC 9728, Poppy, Agent Skills + digests SHA-256 | IMPLEMENTED | 2026-12-03 | `025` |
| 007 | [`homepage_commercial_hierarchy`](007_homepage_commercial_hierarchy/spec.md) | Jerarquía comercial (5 verticales + carruseles Antes/Después + imágenes únicas + Espacios Deportivos + Casa Habitable + Pedidos Especiales en Regiones + Hub Selector), estándar térmico OGUC y copywriting | IMPLEMENTED | 2027-01-01 | `010`, `011`, alcance web de `014` |
| 008 | [`hero_video_optimization`](008_hero_video_optimization/spec.md) | Hero video y LCP (< 2.5 MB MP4, < 80 KB póster) | IMPLEMENTED | 2026-12-03 | — (independiente) |
| 009 | [`privacy_and_data_compliance`](009_privacy_and_data_compliance/spec.md) | Política de privacidad, consentimiento y derechos ARCO (Ley 19.628 / 21.719) | IMPLEMENTED | 2026-12-03 | — (independiente) |
| 020 | [`high_ticket_quote_email_optimization`](020_high_ticket_quote_email_optimization/spec.md) | PDF 1 página Letter, correo cliente, correo admin y alerta WhatsApp (incluye `Habitable` y `Basico`) | IMPLEMENTED | 2026-12-29 | `022`, requisitos de salida de `013`/`014`/`029`/`035`/`031`/`039` |
| 021 | [`calcom_booking_limits_automation`](021_calcom_booking_limits_automation/spec.md) | Automatización y blindaje de parámetros operativos en Cal.com API v2 | IMPLEMENTED | 2026-12-04 | — (independiente) |
| 026 | [`seo_geo_search_optimization`](026_seo_geo_search_optimization/spec.md) | SEO técnico, GEO local RM, GEO IA 2026, clean URLs e IndexNow | IMPLEMENTED | 2026-12-03 | `028` |
| 027 | [`facebook_auto_publisher`](027_facebook_auto_publisher/spec.md) | Publicador Facebook con tarjetas visuales (estilo Radio Bío Bío) | IMPLEMENTED | 2026-12-03 | — (independiente) |
| 030 | [`guardian_seo_geo_diario`](030_guardian_seo_geo_diario/spec.md) | Guardián SEO/GEO diario en 3 capas + alertas WhatsApp | IMPLEMENTED | 2026-12-03 | `040` (`REQ-040-02`) |
| 031 | [`coherencia_precios_sitio_global`](031_coherencia_precios_sitio_global/spec.md) | Coherencia global de precios +IVA (incluye Casa Habitable), DOM y reserva territorial privada | IMPLEMENTED | 2026-12-29 | `036` (100 %) |
| 033 | [`lead_magnets_dom_pdf`](033_lead_magnets_dom_pdf/spec.md) | 2 guías DOM + PDF 3 comparativa Suma Alzada vs. Solo Mano de Obra, landing `/comparativa-contrato`, email-gate `/api/lead-magnet` (Brevo Free fail-safe) y modal reutilizable | IMPLEMENTED | 2027-01-01 | — (independiente) |
| 034 | [`canalizacion_buscadores_ia_web`](034_canalizacion_buscadores_ia_web/spec.md) | Canalización de buscadores/IA a la web sin correo en superficies máquina | IMPLEMENTED | 2026-12-04 | — (independiente) |
| 035 | [`alcance_dom_recepcion_final`](035_alcance_dom_recepcion_final/spec.md) | Alcance DOM hasta Recepción Final Definitiva + cláusula de exclusión | IMPLEMENTED | 2026-12-04 | — (independiente) |
| 037 | [`blindaje_agente_concierge_8_capas`](037_blindaje_agente_concierge_8_capas/spec.md) | Ecosistema SDR/consultivo informativo, enrutamiento exacto a página/formulario, Pedidos Especiales Regiones, FSM de leads y blindaje en 8 capas | IMPLEMENTED | 2027-01-01 | `015`, `023`, `040` (`REQ-040-01`), `029` (`EARS-029-08`) |
| 038 | [`nurturing_email_segmentado`](038_nurturing_email_segmentado/spec.md) | Nurturing automatizado en 4 perfiles + exclusión `MANAGED_BY_BREVO` (Spec 033) + importador histórico | IMPLEMENTED | 2027-01-01 | — (independiente) |
| 039 | [`cotizador_adjuntos_drive_visita`](039_cotizador_adjuntos_drive_visita/spec.md) | Cotizador *quote-first*, Drive API v3 con *resumable uploads* (fallback Apps Script), cero pérdida silenciosa y claridad in situ | IMPLEMENTED | 2026-12-18 | — (independiente) |
| 041 | [`recordatorio_confirmacion_visitas`](041_recordatorio_confirmacion_visitas/spec.md) | Recordatorio H-24, confirmación/corrección/reagenda por WhatsApp y anulación por corte (19:30 previo / H-4) con liberación de bloque Cal.com | IMPLEMENTED | 2026-12-06 | — (independiente) |
| 042 | [`recintos_deportivos_y_captacion`](042_recintos_deportivos_y_captacion/spec.md) | Vertical de recintos deportivos (multicanchas, fútbol 7, tenis, camarines, gimnasios obra civil), cotizador UF/m² sin nuevas funciones, SEO/GEO 2026 y playbook de captación | IMPLEMENTED | 2026-12-16 | — (independiente) |

---

## 2. Mapa de Absorción (41 carpetas originales → 23 canónicas)

Ninguna spec del histórico quedó huérfana. Si un documento o commit menciona una spec fuera de esta lista, se refiere a una **spec absorbida** y debe citarse por su canónica.

| Spec histórica | Canónica vigente | Evidencia de absorción |
| :--- | :--- | :--- |
| `010_oguc_thermal_compliance_and_blog` | `007` | Cabecera de `007` (*Specs absorbidas*) |
| `011_commercial_copy_simplification` | `007` | Cabecera de `007` |
| `012_automated_blog_cover_generation` | `004` | Cabecera de `004` |
| `013_remodeling_conditional_scope` | `001` (backend) + `002` (UI) | Cabeceras de `001` y `002` |
| `014_quincho_technical_scope` | `001` (backend) + `007` (web/SEO) | Cabeceras de `001` y `007` |
| `015_conversational_sdr_funnel` | `037` | Cabecera de `037` |
| `016_polymorphic_quote_wizard` | `002` | Cabecera de `002` |
| `017_repo_cleanup_and_tech_debt` | `002` (guardas) + `003` (`EARS-017-R01`) | Cabeceras de `002` y `003` |
| `018_full_funnel_polymorphism` | `002` | Cabecera de `002` |
| `019_blog_multi_source_curator` | `004` | Cabecera de `004` |
| `022_anti_loop_funnel_and_pdf_typography_fix` | `020` | Cabecera de `020` |
| `023_conversational_advisor_agent` | `037` | Cabecera de `037` |
| `024_cotizador_4_categorias` (+`024.1`–`024.3`) | `002` | Cabecera de `002` |
| `025_agent_readiness_precios_blog` | `006` | Cabecera de `006` |
| `028_blindaje_seo_geo_indexnow` | `026` | Cabecera de `026` |
| `029_traduccion_humana_coherencia_comercial` (+`029.1`, `029.2`, `029.3`) | `001` (+ `EARS-029-08` en `037`) | Cabeceras de `001` y `037` |
| `032_disclaimer_vigencia_blog` | `003` | Cabecera de `003` |
| `036_ocultar_anillos_logisticos_publicos` | `031` | Tabla *Trazabilidad de Fusión* de `031` |
| `040_migracion_modelos_gemini_3_5` (`REQ-040-01`…`04`) | `037` (`01`), `030` (`02`), `004` (`03`–`04`) | Tablas de absorción de `037`, `030` y `004` |

---

## 3. Suites de Prueba

| Spec | Suites principales |
| :--- | :--- |
| **Transversal (Constitución VI / `AGENTS.md` §7)** | `coherencia-total-1a1` — matriz categoría × materialidad, fidelidad literal en correo/PDF/aviso interno y aislamiento entre tipologías |
| 001 | `quote-engine`, `remodeling-scope`, `quincho-scope`, `spec-029-traduccion-humana-coherencia-comercial` |
| 002 | `quote-wizard`, `polymorphic-wizard`, `full-funnel`, `spec-024-segmentacion-4-tipologias` |
| 003 | `blog-automation`, `blog-image-generation`, `spec-031-coherencia-precios-global`, `spec-034-canalizacion-buscadores-ia`, `spec-036-ocultar-anillos-publicos`, `seo-geo-optimization`, `verify` |
| 004 | `blog-cron-automation`, `multi-source-curation`, `blog-image-generation`, `blog-automation`, `spec-031-coherencia-precios-global`, `spec-036-ocultar-anillos-publicos`, `facebook-publisher` |
| 005 | `blog-comments` |
| 006 | `agent-readiness` |
| 007 | `verify`, `normative-compliance`, `quincho-scope` (capa landing) |
| 008 | `hero-video` |
| 009 | `privacy-compliance` |
| 020 | `quote-high-ticket-presentation`, `spec-029-traduccion-humana-coherencia-comercial` |
| 021 | `calcom-config` |
| 026 | `seo-geo-optimization` |
| 027 | `facebook-publisher` |
| 030 | `spec-030-guardian-seo-geo` |
| 031 | `spec-031-coherencia-precios-global`, `spec-036-ocultar-anillos-publicos` |
| 033 | `spec-033-lead-magnets-pdf` |
| 034 | `spec-034-canalizacion-buscadores-ia` |
| 035 | `spec-035-alcance-dom-recepcion-final` |
| 037 | `conversational-sdr`, `conversational-advisor`, `spec-037-conversational-concierge-evals`, `meta-webhook-automated` |
| 038 | `spec-038-email-nurturing`, `spec-038-historical-import` |
| 039 | `spec-039-cotizador-drive-visita` |
| 041 | `spec-041-visit-reminders` |
| 042 | `spec-042-recintos-deportivos` + regresión transversal (`coherencia-total-1a1`, `seo-geo-optimization`, `spec-031-coherencia-precios-global`, `spec-034-canalizacion-buscadores-ia`, `spec-037-conversational-concierge-evals`, `spec-041-visit-reminders`) |

---

## 4. Convenciones Obligatorias de Spec

Toda spec canónica debe declarar en su cabecera: `Feature ID`, `Estado`, `Última consolidación` (fecha `YYYY-MM-DD`), `Metodología`, `Specs absorbidas`, `Archivos gobernados`, `Suites de pruebas`. Los `plan.md` y `tasks.md` declaran `Estado` (`IMPLEMENTED` / `COMPLETED`) y no repiten requisitos: apuntan a la spec.

* **Requisitos:** notación EARS (`CUANDO` / `MIENTRAS` / `SI` / **DEBE**), verificables por una prueba concreta.
* **Prohibido:** duplicar una matriz de precios, un teléfono o una cláusula legal dentro de una spec. Se cita `AGENTS.md` §3 y la spec dueña.
* **Cifras de certificación:** las specs no declaran conteos de tests que caducan; se declara "suite completa en verde" con la fecha de consolidación.

---

## 5. Registro de Decisiones y Conflictos Resueltos (2026-12-04)

| Tema | Conflicto detectado | Resolución (fuente más actualizada) |
| :--- | :--- | :--- |
| **Catálogo de sistemas · paneles alternativos** | `api/quote.js`, `api/markdown.js`, `lib/knowledge-retriever.js`, `api/mcp.js` y documentos nombraban un panel alternativo de marca que la empresa no comercializa | **Decisión comercial 2026-12-04:** se retira por completo del catálogo. Los sistemas ofertados son solo **Acero Galvanizado, Panel SIP y Albañilería Armada** (`AGENTS.md` §3, `Spec 001`, `Spec 031` `EARS-031-09`) |
| **Quinchos · materialidades y fidelidad 1:1** | `Spec 031`, `api/quote.js`, `api/mcp.js`, `api/chat.js`, `lib/whatsapp-ai.js`, wizard y tablas operaban con una tarifa intermedia en panel SIP y etiquetas genéricas | **Decisión comercial 2026-12-04:** Quinchos con **2 tarifas y 3 materialidades**: `Madera` (12), `Acero Galvanizado` (12) y `Albañilería / Acero Estructural` (15). El correo, el aviso interno y el PDF conservan la etiqueta literal; `Madera` solo aplica a Quinchos (400 en `/api/quote` y rechazo en MCP); sin Panel SIP |
| **Coherencia Total 1:1 (Oferta ↔ Entregable)** | No existía una regla que impidiera sustituciones de materialidad o texto cruzado entre categorías en los entregables | **Principio VI** en `docs/constitution.md` + `AGENTS.md` §7 + suite transversal `tests/coherencia-total-1a1.spec.js` (matriz, fidelidad, aislamiento y observaciones) |
| **Materialidades fuera de categoría (incidente 2026-12-05)** | `Casa Nueva + Madera` llegó a cotizar y enviar correos porque el handler solo vetaba algunos casos y permitía valores desconocidos (`Covintec`, `Mixto`) sin whitelist | **Whitelist estricta por categoría en `api/quote.js`**: `400` con opciones válidas antes de PDF/correos, normalización de alias y pruebas negativas `T5` (400 + cero `sendMail`) y `T6` (DOM: `Madera` solo en Quincho) |
| **Rama `Mixto` del motor** | `AGENTS.md` agrupaba *Albañilería / Mixto*; `Spec 001` y `api/quote.js` usan `Mixto = 23` (casa nueva) y `25` (segundo piso) | Prevalece `Spec 001`: se documentan las ramas internas y se aclara que no se ofrecen en el cotizador web |
| **Teléfono del funnel Meta** | `whatsapp_meta_funnel.md` atribuía el bot a `+56 9 7909 2027`; `AGENTS.md` §2 y `lib/meta-client.js` usan `+56 9 2738 4075` como captura y `…2027` como cierre humano | Prevalece `AGENTS.md` §2 + código: funnel → `56927384075`; alertas comerciales → `56979092027` |
| **Lead Magnet** | `whatsapp_meta_funnel.md` y `api/notify.js` prometían un "Lead Magnet en Video" en `/video-recurso-educativo` (ruta inexistente) | Prevalece `Spec 033`: Lead Magnets = 2 guías DOM en PDF (`/guias/*.pdf`, ancla `#guias-dom`) |
| **Host canónico** | `agent-card.json`, `ai-catalog.json` y `api-catalog` usaban `https://cuatropuntas.com` (307 → www) mientras el resto de `.well-known/*` usa `www` | Prevalece `AGENTS.md` §5 + `tests/agent-readiness.spec.js`: se normaliza a `https://www.cuatropuntas.com` (los identificadores `did:web` y `poppy_domains` conservan el dominio raíz) |
| **Anclas de conversión** | `#cotizador` vs `#contacto` usadas indistintamente en documentos | Ambas son válidas y normativas por superficie (`AGENTS.md` §6.2): `#cotizador` para agentes/cuerpo de blog; `#contacto` para cintillos, PDFs y `llms*.txt`/`auth.md` |
| **OAuth declarativo (`/api/auth/*`, `jwks.json`)** | `oauth-authorization-server` y `auth.md` publican endpoints de autorización sin función serverless detrás | **Decisión 2026-12-04:** se mantiene documentado como limitación conocida en `Spec 006` §4 **sin implementar**, para preservar los 2 slots libres de Vercel (`10/12`) |
| **Alcance del blog** | Los posts pueden citar precios históricos y sistemas retirados | **Decisión 2026-12-04:** `public/blog/**` se mantiene **excluido** de `Spec 031`; la matriz vigente rige solo superficies comerciales y agénticas. La única referencia técnica a paneles alternativos fuera de alcance es la normalización de datos históricos en `scripts/import-historical-leads.js`, que los convierte a `SIP` |
| **Asignación de spec `041`** | El último correlativo existente es `039` y `040` está absorbido por `004`/`030`/`037`; reutilizarlo rompería la trazabilidad histórica | **Decisión 2026-12-05:** se asigna `041_recordatorio_confirmacion_visitas` como spec nueva independiente (DRAFT). No absorbe specs ni reutiliza IDs |
| **Blog multi-vertical 50/50 y estacionalidad (`Spec 003` + `Spec 004`)** | El apartado de Recintos Deportivos (`Spec 042`) requiere publicación editorial alternada 50/50 con residencial estacional (`DEC-05`), aislamiento de CTAs y guardrails en el motor de blog existente | **Decisión 2026-12-16:** Fusionado en las specs canónicas [`003_blog_automation_engine`](003_blog_automation_engine/spec.md) y [`004_weekly_blog_cron_automation`](004_weekly_blog_cron_automation/spec.md) bajo la Regla de Spec Única (`AGENTS.md` §6.1), sin crear `Spec 043`. Revisión Goldfish resuelta (`/egm:egm-resolve`: 28/28 hallazgos `C-01`–`C-09`, `M-01`–`M-12`, `N-01`–`N-07`), con anclas `#cotizador` (banner CTA y `api/markdown.js`) y `#contacto` (navbar y disclaimer), evaluación *lazy* de feeds + reinicio anual `DEC-05`, 5 plantillas WebP deportivas `< 100 KB`, `plan.md` y `tasks.md` creados y estado **`APPROVED`** (pendiente de implementación en código). |
| **Casa Habitable (`-4 UF/m²`), Nivel Básico Llave en Mano y Hub Comercial de Portada** | Consultas recurrentes por casas sin terminaciones finas (`-4 UF/m²` en `Casa Nueva` × `AceroGalvanizado`/`SIP`), precisión del nivel `Basico` (pintura blanca; color solo hab. principal y comedor/sala) y ausencia de Espacios Deportivos en `public/index.html` | **Decisión 2026-12-29:** Fusionado en las specs canónicas `001`, `002`, `007`, `020` y `031`. Portada evoluciona a Hub Comercial (5 tarjetas + bloque `#casa-habitable` con foto y reglas DOM + `#quote-hub-selector` manteniendo anclas `#cotizador`/`#contacto`), mientras las 4 landings residenciales suman `#cotizador` para campañas directas. |
| **Pedidos Especiales a Regiones y Parcelas fuera de la RM (`servicios/casas-nuevas`)** | Consultas fuera de la RM requieren transparencia real sobre visita técnica pagada y partidas logísticas sin diluir el posicionamiento residencial de alto estándar ni alterar el cotizador RM | **Decisión 2027-01-01:** Fusionado en `Spec 007` (`#pedidos-regiones` en `public/servicios/casas-nuevas.html`). Galería 2×2 de 4 renders referenciales (estilo Miami, casa mirador costera, tiny house de autor y conjunto de cabañas boutique) + costos transparentes (`$150.000` / `6 a 8 UF` visita técnica fuera de la RM y partidas de traslados/peajes/camión/combustible/viáticos/estadía/faenas/obras externas), sin lenguaje excluyente explícito y sin alterar `api/quote.js` ni `public/quote-wizard.js`. |
| **Asistente WhatsApp / Web Chat Consultivo Informativo y Enrutamiento Exacto (`Spec 037`)** | Feedback real: el bot de WhatsApp respondía demasiado breve y solo mandaba al hub `#cotizador` genérico sin informar ni dirigir a la sección web o formulario específico, y rechazaba en seco consultas fuera de la RM | **Decisión 2027-01-01:** Fusionado en `Spec 037` (`EARS-037-09`). Se incorpora `resolveDestinationAndKnowledge` en `lib/knowledge-retriever.js`, saludo inicial informativo en `api/webhooks/whatsapp.js`, prompts consultivos en `lib/whatsapp-ai.js`/`api/chat.js`/`lib/agent-consultor.js` y manejo diferenciado de `isOutsideRM` (Pedidos Especiales `#pedidos-regiones` + evaluación en chat) vs. `hasNoLand` en `lib/intent-router.js`, sin abrir `cal.com` a leads fríos (`!hasQuoted`). |

---

## 6. Verificación

```bash
node -c api/quote.js                          # sintaxis de cada .js intervenido
npx playwright test                           # suite completa en verde
node scripts/seo-geo-guardian.js --dry-run    # 0 críticos sobre producción
```

**Estado de referencia 2026-12-16:** `Spec 042` desplegada y verificada en producción (`11/12` funciones Vercel, Guardián SEO/GEO `0` críticos, IndexNow activo) · `23` artículos publicados en `public/blog/posts.json` (último `2026-12-12`) · ampliaciones `v2` de [`Spec 003`](003_blog_automation_engine/spec.md) y [`Spec 004`](004_weekly_blog_cron_automation/spec.md) en estado **`IMPLEMENTED`** (`280/280` pruebas Playwright y Guardián SEO/GEO `26 OK / 0 críticos` en verde).

**Spec `041` implementada y verificada en producción (2026-12-06):** Fases 0–10 completadas (plantillas Meta aprobadas, flags `VISIT_REMINDERS_ENABLED=true` y `VISIT_AUTOCANCEL_ENABLED=true` en Vercel Production, pruebas reales H-24, confirmación, H-4 e idempotencia verificadas sin afectar reservas reales, copy chileno cercano y workflow `443446128` activo cada 30 min).

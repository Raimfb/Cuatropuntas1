---
summary: Resguardos comerciales, técnicos, visuales, legales y de ingeniería para el apartado de Recintos Deportivos, Multicanchas, Camarines y Gimnasios de Constructora Cuatropuntas SpA (Spec 042).
---

# Reglas de Resguardo: Recintos Deportivos, Multicanchas, Camarines y Gimnasios

Esta regla aplica a toda especificación, copy, activo visual, lógica de cotización, API o prueba vinculada a la línea comercial de **Recintos Deportivos** (`/servicios/espacios-deportivos`, `Spec 042`). Complementa sin derogar a `AGENTS.md` y `docs/constitution.md`.

---

## 1. Aislamiento de Vertical y Arquitectura Web

- **Ruta y separación de marca:** La oferta deportiva vive en un apartado propio (`/servicios/espacios-deportivos`, clean URL sin `.html` ni trailing slash), enlazado desde navegación secundaria/menú de servicios y footer. **Prohibido** invadir el Hero residencial de `/` con ofertas deportivas o mezclar precios de viviendas con canchas.
- **Cobertura geográfica:** Toda la Región Metropolitana de Santiago (colegios, condominios, clubes deportivos, complejos privados, empresas y parcelas), respetando la Reserva Territorial Privada (`Spec 031`, función `getFactorComuna`).
- **Presupuesto Vercel Hobby (`11/12`):** Prohibido crear nuevas Serverless Functions en `api/`. La cotización deportiva se encapsula en `lib/sports-quote-engine.js` y se despacha desde `api/quote.js`.

---

## 2. Límites de Alcance Constructivo y Exclusiones

1. **Catálogo cerrado de 5 tipologías deportivas:**
   - `Multicancha` (hormigón H-30 o asfalto, pintura acrílica/epóxica, demarcación, cierre y equipamiento básico).
   - `Futbol7_Futsal` (pasto sintético ~50 mm, subbase estabilizada, drenaje, caucho/sílice, arcos y cierre base).
   - `Tenis` (carpeta dura acrílica, pasto sintético específico o arcilla, postes/red y cerco perimetral).
   - `Camarines` (obra civil de zona húmeda intensiva: baños, duchas, red sanitaria, impermeabilización, porcelanato antideslizante, divisiones fenólicas/poliuretano, agua caliente, extracción mecánica y tablero SEC).
   - `Recinto_Gimnasio` (obra civil completa: fundaciones, radier afinado/reforzado, estructura de acero/acero galvanizado con altura libre ≥ 6 m, cubierta/cerramiento térmico-acústico y electricidad base).
2. **Exclusión obligatoria en Gimnasios:** Cuatropuntas construye **exclusivamente el recinto y su obra civil**. Las máquinas de musculación, equipamiento deportivo móvil y mobiliario de entrenamiento son provistos por el mandante.
3. **Dos puertas de entrada por proyecto:**
   - **Obra Nueva Llave en Mano:** ejecución completa desde movimiento de tierras/fundaciones.
   - **Renovación / Habilitación Existente:** repavimentación, cambio de carpeta, demarcación, iluminación LED o cierres sobre losa o recinto existente (aplica en canchas y camarines; nunca inventar atajos estructurales sin inspección).

---

## 3. Transparencia Visual (Nano Banana / IA) e Interfaz Limpia

- **Etiquetado referencial obligatorio:** Toda imagen generada mediante IA (Nano Banana / `generate_image`) en `/servicios/espacios-deportivos` o material comercial debe mostrar un pie o etiqueta discreta: *"Propuesta arquitectónica referencial"* o *"Visualización referencial de proyecto"*.
- **Prohibición de engaño:** Prohibido presentar renders generados con IA como fotografías de obras reales entregadas, e igualmente prohibido inventar nombres de colegios, condominios, comunas específicas o testimonios ficticios asociados a un render.
- **Regla UI Limpia (`autonomia-rule` §9):** Prohibido publicar en páginas, tarjetas, modales o FAQs explicaciones internas de la empresa (acuerdos de confidencialidad con mandantes previos, ausencia de fotografías propias o subcontratación externa de arquitectos y proyectistas eléctricos). Todo texto público se redacta orientado al mandante.

---

## 4. Anti-Sobrepromesas, Precios UF y Normativa Chilena

- **Siempre rangos en UF + IVA:** El cotizador y las tablas publicadas muestran **rangos Mínimo–Máximo en UF netos (+IVA)** (y `UF/m² + IVA`), aclarando que el presupuesto definitivo a suma alzada requiere visita técnica de factibilidad en terreno.
- **Prohibido prometer aprobaciones ni plazos cerrados de terceros:** Nunca garantizar plazos fijos de aprobación en **DOM** ni **Seremi de Salud**, ni prometer factibilidad garantizada de empalmes o asambleas de copropietarios.
- **Terminología normativa vigente en Chile:**
  - Municipal / Urbanístico: **CIP** (Certificado de Informaciones Previas), **Permiso de Edificación**, **Recepción Final Definitiva**, **OGUC** y **LGUC** (garantías Art. 18 hasta 10 años en estructura).
  - Eléctrico: Certificación **SEC** (TE1) para torres de iluminación nocturna y tableros en zonas húmedas.
  - Condominios: **Ley N° 21.442** de Copropiedad Inmobiliaria (acuerdo de Asamblea para bienes comunes) y **D.S. N° 146** (emisión de ruidos).
  - Colegios y recintos de uso público: rutas de evacuación, seguridad escolar OGUC, **Ley N° 20.422** (accesibilidad universal) y exigencias sanitarias **Seremi de Salud** en camarines/gimnasios.
  - **Prohibición de marcas registradas:** Usar siempre **Acero Galvanizado** o **Acero Estructural**; prohibido citar marcas comerciales registradas de perfiles metálicos o de paneles retirados (ver `AGENTS.md` §3 y §7).

---

## 5. Coherencia Total 1:1, Persistencia y Canales SSOT

- **Constitución IV (*Persist Before Dispatch*):** Todo envío del cotizador deportivo persiste el lead antes de despachar correos Zoho Mail, PDF o alertas WhatsApp.
- **Constitución VI (*Coherencia Total 1:1*):** Whitelist estricta `tipología × alcance/estándar`; toda combinación inválida responde **HTTP 400** antes de generar PDF o enviar correos. Ningún correo, PDF o respuesta MCP de línea deportiva puede mezclar textos ni exclusiones residenciales (y viceversa).
- **Canales y Paleta SSOT (`AGENTS.md` §2 y §8):** Usar únicamente los canales oficiales vigentes (`+56 9 2738 4075`, `+56 9 7909 2027`, `https://cal.com/cuatropuntas.com/visita-tecnica`), jamás números purgados ni el correo crudo en superficies máquina (`Spec 034`). UI estrictamente en `#05080B`, `#0E1A24`, `#00B4F0` (texto `#05080B` encima) y `#FFFFFF`, sin glows neón ni gradientes llamativos.

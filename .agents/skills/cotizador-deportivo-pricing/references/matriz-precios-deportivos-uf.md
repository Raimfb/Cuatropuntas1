# Matriz de Precios Deportivos — Chile / RM (Valores Netos +IVA)

> **Estado:** Matriz comercial **APPROVED** tras Auditoría EGM Goldfish (`DEC-01` + cierre `T042-01.2`, `2026-12-15`) para segmento **colegios, condominios y recintos privados (sin alta gama)**.  
> **Principio:** Todo cálculo del cotizador entrega **rango Mínimo – Máximo en UF netos (+IVA)** separado explícitamente por modalidad (**Renovación / Habilitación** vs. **Obra Nueva**) y aclara que la suma alzada definitiva se confirma tras visita técnica en terreno.

---

## 1. Matriz Base por Tipología y Modalidad (`tipoDeportivo × alcanceObra`)

| Tipología (`tipoDeportivo`) | Código Interno | Opciones Válidas (`estandarDeportivo`) | Renovación / Habilitación (`UF/m² + IVA`) | Obra Nueva (`UF/m² + IVA`) | Superficie Referencial (m²) | Rango Proyecto Referencial | Alcance Base Incluido |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Multicancha** | `Multicancha` | `Hormigon_Acrilico` (Hormigón H-30 + Pintura Acrílica/Epóxica)<br>`Asfalto_Deportivo` (Carpeta Asfáltica + Sellado Acrílico) | **1,2 – 2,2 UF/m²** | **2,8 – 4,5 UF/m²** *(abierta)* | 500 – 800 m² *(ref. 600 m²)* | Ref. 600 m²:<br>Renov.: **720 – 1.320 UF**<br>Nueva: **1.680 – 2.700 UF** | Renovación: preparación superficial, sellado/pintura acrílica y demarcación.<br>Obra Nueva: subbase estabilizada, radier/asfalto pendiente 0,8%–1%, demarcación, arcos/tableros y cierre básico. |
| **Cancha Fútbol 7 / Futsal** | `Futbol7_Futsal` | `PastoSintetico_50mm` (Pasto Sintético 50 mm + Caucho/Sílice)<br>`Carpeta_Futsal` (Radier Pulido + Revestimiento Acrílico/Modular) | **1,5 – 2,3 UF/m²** *(renovación carpeta)* | **2,5 – 4,0 UF/m²** | 600 – 1.000 m² *(ref. 900 m²)* | Ref. 900 m²:<br>Renov.: **1.350 – 2.070 UF**<br>Nueva: **2.250 – 3.600 UF** | Renovación: recambio o reacondicionamiento de carpeta/pasto sobre base existente.<br>Obra Nueva: subbase drenante compactada, carpeta deportiva, demarcación reglamentaria, arcos y cierre perimetral base. |
| **Cancha de Tenis** | `Tenis` | `Dura_Acrilica` (Radier/Asfalto + Acrílico Multicapa)<br>`Pasto_Sintetico_Tenis` (Sintético Fibrilado/Monofilamento)<br>`Arcilla_Tenis` (Subbase + Ladrillo Molido / Maicillo) | **1,3 – 2,2 UF/m²** | **3,2 – 4,8 UF/m²** | 650 – 700 m² *(ref. 668 m²)* | Ref. 668 m²:<br>Renov.: **868 – 1.470 UF**<br>Nueva: **2.138 – 3.206 UF** | Renovación: reacondicionamiento de superficie, pintura/capa y demarcación.<br>Obra Nueva: base nivelada, drenaje, superficie elegida, postes, red oficial, demarcación y cerco perimetral básico. |
| **Camarines (Baños y Duchas)** | `Camarines` | `Funcional` (Acero Galvanizado / Tabiquería RH / Cerámica estándar)<br>`Comercial` (Albañilería/Hormigón, Porcelanato alto tráfico, Divisiones Fenólicas) | **15 – 24 UF/m²** *(renovación / habilitación)* | **22 – 35 UF/m²** | 30 – 150 m² *(ref. 60 m²)* | Ref. 60 m²:<br>Habilit.: **900 – 1.440 UF**<br>Nueva: **1.320 – 2.100 UF** | Obra civil húmeda, red sanitaria intensiva, impermeabilización integral, artefactos/grifería institucional, agua caliente, extracción forzada y tablero SEC. *(Sin línea alta gama).* |
| **Recinto de Gimnasio (Sin Máquinas)** | `Recinto_Gimnasio` | `Basico_Estructura` (Estructura Acero + Zinc-alum + Radier)<br>`Intermedio_Aislado` (Acero + Panel Sándwich Térmico/Acústico + Radier) | **8 – 15 UF/m²** *(habilitación galpón)* | **16 – 26 UF/m²** | 120 – 600+ m² *(ref. 250 m²)* | Ref. 250 m²:<br>Habilit.: **2.000 – 3.750 UF**<br>Nueva: **4.000 – 6.500 UF** | Habilitación galpón: radier afinado, cerramientos, aislación y electricidad base.<br>Obra Nueva: fundaciones, radier reforzado, estructura metálica altura libre ≥ 6 m bajo NCh 427/2369, cubierta, cerramientos y electricidad base. *(Sin línea alta gama; solo obra civil).* |

### 1.2. Sub-tramos Exactos por `estandarDeportivo` y Límites de Superficie (`[minArea, maxArea]`)

| Tipología (`tipoDeportivo`) | Límites `area` (m²) | `estandarDeportivo` | Renovación / Habilitación (`UF/m² + IVA`) | Obra Nueva (`UF/m² + IVA`) |
| :--- | :--- | :--- | :--- | :--- |
| **`Multicancha`** | `300 – 1200 m²` | `Hormigon_Acrilico` | **1,2 – 1,8** | **2,8 – 3,8** |
| **`Multicancha`** | `300 – 1200 m²` | `Asfalto_Deportivo` | **1,6 – 2,2** | **3,4 – 4,5** |
| **`Futbol7_Futsal`** | `600 – 2500 m²` | `Carpeta_Futsal` | **1,5 – 2,0** | **2,5 – 3,3** |
| **`Futbol7_Futsal`** | `600 – 2500 m²` | `PastoSintetico_50mm` | **1,8 – 2,3** | **3,1 – 4,0** |
| **`Tenis`** | `500 – 900 m²` | `Arcilla_Tenis` | **1,3 – 1,8** | **3,2 – 3,9** |
| **`Tenis`** | `500 – 900 m²` | `Dura_Acrilica` | **1,5 – 2,0** | **3,6 – 4,4** |
| **`Tenis`** | `500 – 900 m²` | `Pasto_Sintetico_Tenis` | **1,7 – 2,2** | **3,9 – 4,8** |
| **`Camarines`** | `30 – 300 m²` | `Funcional` | **15 – 20** | **22 – 28** |
| **`Camarines`** | `30 – 300 m²` | `Comercial` | **19 – 24** | **28 – 35** |
| **`Recinto_Gimnasio`** | `100 – 1500 m²` | `Basico_Estructura` | **8 – 12** | **16 – 21** |
| **`Recinto_Gimnasio`** | `100 – 1500 m²` | `Intermedio_Aislado` | **11 – 15** | **21 – 26** |

---

## 2. Modificadores Paramétricos y Fórmula Algebraica Determinista

1. **Modalidad de Obra (`alcanceObra`):**
   - `RenovacionExistente` (Renovación / Habilitación de losa, carpeta o galpón existente) y `ObraNueva` (construcción completa desde terreno) **toman directamente su sub-tramo `[minUfM2, maxUfM2]` desde la tabla §1.2**, sin aplicar factores multiplicadores genéricos entre sí.
2. **Adicionales Fijos en UF (permitidos únicamente en canchas: `Multicancha`, `Futbol7_Futsal`, `Tenis`):**
   - **Iluminación LED Nocturna + Proyecto SEC (`iluminacionLed`):** suma **`+50` a `+130 UF`** (postes/torres metálicas, proyectores LED deportivos, canalización y certificación TE1 SEC).
   - **Cierre Perimetral Reforzado / Malla Alta (`cierreAlto`):** suma **`+45` a `+120 UF`** (malla de mayor altura para fútbol/tenis o cierres reforzados anti-impacto).
3. **Multiplicadores sobre Obra Base (extremo bajo aplica a `min`, extremo alto aplica a `max`):**
   - **Movimiento de Tierras Complejo / Pendiente (`terrenoComplejo`):** factor interno **`1.12` a `1.20`** (`+12% a +20%`), aplicable **exclusivamente en `ObraNueva`**. *(Regla anti-colisión `TERRITORIAL_LEAK_REGEX`: el extremo superior se fija en `+20%` y los porcentajes internos jamás se emiten en superficies públicas, prompts ni respuestas de agentes).*
   - **Economía de Escala (superficies pequeñas):** si `(tipoDeportivo === 'Camarines' && area < 50)` o `(tipoDeportivo === 'Recinto_Gimnasio' && area < 200)` aplica factor **`1.10` a `1.15`** (`+10% a +15%`); en otros casos **`1.0`**.
4. **Arquitectura, Ingeniería y Gestión de Permisos (`permisos` vía `getSportsPermisosData(permisosKey, tipoDeportivo, alcanceObra)`):**
   - **En `ObraNueva`:**
     - `Idea` (Sin planos: Arquitectura + Cálculo + Expediente DOM + SEC / Seremi si aplica): **`1.08`** (`+8%`).
     - `Planos` (Con arquitectura: Cálculo + Gestión DOM / SEC): **`0.97`** (`-3%`).
     - `PermisoAprobado` / `ArquitectoPropio` (Solo ejecución material de obra con carpeta técnica del constructor): **`0.94`** (`-6%`).
   - **En `RenovacionExistente`:** **`1.00`** para todas las claves (`Idea`, `Planos`, `PermisoAprobado`, `ArquitectoPropio`), sin recargo DOM de `+8%` (evaluación técnica DOM/SEC en terreno; conserva etiqueta informativa según el estado de planos declarado).
   - *Nota transparente obligatoria:* Derechos municipales, empalmes definitivos de agua/alcantarillado/energía de mayor capacidad y aportes externos se cotizan al costo real tras factibilidad en terreno.
5. **Ajuste Territorial RM (`comuna`) y Fórmula Algebraica Exacta:**
   - Usa `factorComuna = getFactorComuna(comuna)` importado desde `lib/quote-shared.js` conforme a `Spec 031` (sin exponer factores internos ni nombres de anillos en UI, PDF, correo o JSON).
   - **Orden exacto de cálculo y redondeo:**
     1. `baseMin = area * subTramo.minUfM2`; `baseMax = area * subTramo.maxUfM2`.
     2. `obraMin = baseMin * factorEscala.min * factorTerreno.min * factorPermisos`; `obraMax = baseMax * factorEscala.max * factorTerreno.max * factorPermisos`.
     3. `adicMin = (iluminacionLed ? 50 : 0) + (cierreAlto ? 45 : 0)`; `adicMax = (iluminacionLed ? 130 : 0) + (cierreAlto ? 120 : 0)`.
     4. `ufMin_raw = Math.round((obraMin + adicMin) * factorComuna)`; `ufMax_raw = Math.round((obraMax + adicMax) * factorComuna)`.
     5. `ufM2Min = Number((ufMin_raw / area).toFixed(2))`; `ufM2Max = Number((ufMax_raw / area).toFixed(2))`.
     6. Formateo `es-CL`: `minUF = formatter.format(ufMin_raw)`, `maxUF = formatter.format(ufMax_raw)`.

---

## 3. Whitelist Estricta, Compatibilidad (`HTTP 400`) y Exclusiones Taxativas

- **Enums cerrados y obligatoriedad:**
  - `alcanceObra`: `'ObraNueva' | 'RenovacionExistente'` (**obligatorio**; omitirlo o enviar otro valor → **HTTP 400**).
  - `permisos`: `'Idea' | 'Planos' | 'PermisoAprobado' | 'ArquitectoPropio'` (opcional; default `'Idea'`; valor distinto → **HTTP 400**).
  - `mandante`: `'Colegio' | 'Condominio' | 'Club_Inversionista' | 'Empresa' | 'Particular'` (opcional; default `'Particular'`; valor distinto → **HTTP 400**).
- **Prohibición de combinaciones cruzadas (`tipoDeportivo × estandarDeportivo` — segmento colegios, condominios y privados; sin alta gama):**
  - `Multicancha` solo acepta `Hormigon_Acrilico` o `Asfalto_Deportivo`.
  - `Futbol7_Futsal` solo acepta `PastoSintetico_50mm` o `Carpeta_Futsal`.
  - `Tenis` solo acepta `Dura_Acrilica`, `Pasto_Sintetico_Tenis` o `Arcilla_Tenis`.
  - `Camarines` solo acepta `Funcional` o `Comercial`.
  - `Recinto_Gimnasio` solo acepta `Basico_Estructura` o `Intermedio_Aislado`.
  - Cualquier combinación inválida o mezcla con materialidades exclusivamente residenciales (`Madera` de quinchos, `SIP` habitacional) responde **HTTP 400** y aborta antes de persistir, generar PDF o despachar correos.
- **Compatibilidad de adicionales y límites de `area` (rechazo obligatorio con `HTTP 400`):**
  - `iluminacionLed === true` o `cierreAlto === true` cuando `tipoDeportivo` sea `Camarines` o `Recinto_Gimnasio` → **HTTP 400**.
  - `terrenoComplejo === true` cuando `alcanceObra === 'RenovacionExistente'` → **HTTP 400**.
  - `area` fuera del rango `[minArea, maxArea]` de su tipología (§1.2) o no numérico → **HTTP 400**.
- **Nomenclatura estricta anti-cruce:** Prohibido incluir la palabra `"remodelación"` en etiquetas, resúmenes o notas deportivas; usar siempre **`"Renovación / Habilitación"`**.
- **Exclusión taxativa obligatoria en toda cotización web, correo y PDF de modalidad Renovación / Habilitación (`RenovacionExistente`):**
  - *"No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno."*
- **Exclusiones obligatorias por tipología en entregables (correo + PDF):**
  - **Canchas (`Multicancha`, `Futbol7_Futsal`, `Tenis`):** no incluyen muros de contención mayores, empalmes eléctricos de media tensión ni obras anexas fuera del perímetro deportivo salvo cubicación en terreno.
  - **Camarines:** ampliación de matriz pública o planta elevadora de alcantarillado se cubican tras visita técnica.
  - **Recinto de Gimnasio:** **Exclusión taxativa** — incluye exclusivamente el recinto y obra civil; **no incluye máquinas de musculación, equipamiento deportivo móvil, sonido ni mobiliario comercial**.

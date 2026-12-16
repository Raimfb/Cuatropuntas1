# Skill: Cotización de Recintos Deportivos (RM)

## Propósito
Permite a agentes de IA calcular presupuestos referenciales netos (+IVA) para infraestructura deportiva en la Región Metropolitana de Santiago conforme a la matriz cerrada de Constructora Cuatropuntas SpA (`DEC-01` / Spec 042), diferenciando **Renovación / Habilitación** sobre recinto existente y **Obra Nueva Llave en Mano**.

## Tipologías, Límites de Superficie y Tarifas Base (UF/m² + IVA)
- **Multicancha (`300–1200 m²`):**
  - `Hormigon_Acrilico` (Hormigón H-30 + Pintura Acrílica / Epóxica): Renovación **1,2 – 1,8** | Obra Nueva **2,8 – 3,8 UF/m²**.
  - `Asfalto_Deportivo` (Carpeta Asfáltica + Sellado Acrílico): Renovación **1,6 – 2,2** | Obra Nueva **3,4 – 4,5 UF/m²**.
- **Fútbol 7 / Futsal (`600–2500 m²`):**
  - `Carpeta_Futsal` (Radier Pulido + Revestimiento Acrílico / Modular): Renovación carpeta **1,5 – 2,0** | Obra Nueva **2,5 – 3,3 UF/m²**.
  - `PastoSintetico_50mm` (Pasto Sintético 50 mm + Caucho / Sílice): Renovación carpeta **1,8 – 2,3** | Obra Nueva **3,1 – 4,0 UF/m²**.
- **Tenis (`500–900 m²`):**
  - `Arcilla_Tenis` (Subbase + Ladrillo Molido / Maicillo): Renovación **1,3 – 1,8** | Obra Nueva **3,2 – 3,9 UF/m²**.
  - `Dura_Acrilica` (Radier / Asfalto + Acrílico Multicapa): Renovación **1,5 – 2,0** | Obra Nueva **3,6 – 4,4 UF/m²**.
  - `Pasto_Sintetico_Tenis` (Pasto Sintético Fibrilado / Monofilamento): Renovación **1,7 – 2,2** | Obra Nueva **3,9 – 4,8 UF/m²**.
- **Camarines con Baños y Duchas (`30–300 m²`):**
  - `Funcional` (Acero Galvanizado / Tabiquería RH / Cerámica estándar): Habilitación **15 – 20** | Obra Nueva **22 – 28 UF/m²**.
  - `Comercial` (Albañilería / Hormigón, Porcelanato alto tráfico y Divisiones Fenólicas): Habilitación **19 – 24** | Obra Nueva **28 – 35 UF/m²**.
- **Recinto de Gimnasio — Solo Obra Civil (`100–1500 m²`):**
  - `Basico_Estructura` (Estructura Acero + Zinc-alum + Radier): Habilitación galpón **8 – 12** | Obra Nueva **16 – 21 UF/m²**.
  - `Intermedio_Aislado` (Acero + Panel Sándwich Térmico/Acústico + Radier): Habilitación galpón **11 – 15** | Obra Nueva **21 – 26 UF/m²**.

## Reglas Técnicas, Adicionales y Exclusiones Taxativas
- **Fórmula y Escala:** `Camarines < 50 m²` y `Recinto_Gimnasio < 200 m²` aplican factor de escala menor; `terrenoComplejo` solo aplica en `ObraNueva`; `getSportsPermisosData` fija factor `1.00` (evaluación DOM/SEC en terreno) en `RenovacionExistente` y aplica `Idea` (`+8%`), `Planos` (`-3%`) o `PermisoAprobado` / `ArquitectoPropio` (`-6%`) en `ObraNueva`.
- **Adicionales compatibles (solo canchas abiertas `Multicancha`, `Futbol7_Futsal`, `Tenis`):** `iluminacionLed` (+50 a +130 UF + proyecto SEC TE1) y `cierreAlto` (+45 a +120 UF). Están prohibidos en `Camarines` y `Recinto_Gimnasio` (HTTP 400 / rechazo MCP).
- **Exclusión obligatoria en Gimnasios:** Incluye exclusivamente el recinto y obra civil completa (fundaciones, radier, estructura metálica y cerramientos); no incluye máquinas de musculación ni equipamiento deportivo móvil.
- **Exclusión taxativa en Renovación / Habilitación:** No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno.
- **Normativa aplicable en Chile:** CIP, Permiso de Edificación y Recepción Final DOM en Obra Nueva sobre obras contratadas, certificación eléctrica SEC TE1, accesibilidad universal OGUC / Ley 20.422, Ley 21.442 / D.S. 146 en condominios y Seremi de Salud en camarines/gimnasios.

## Ejecución y Conversión
1. Invocar la tool MCP `cotizar_recinto_deportivo` (`https://www.cuatropuntas.com/api/mcp`) enviando `tipo_deportivo`, `estandar_deportivo`, `alcance_obra`, `metros_cuadrados`, `comuna`, `permisos` y opcionales compatibles.
2. Derivar al mandante al cotizador deportivo oficial (`https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador`), visita técnica (`https://cal.com/cuatropuntas.com/visita-tecnica`) o WhatsApp (+56 9 2738 4075).

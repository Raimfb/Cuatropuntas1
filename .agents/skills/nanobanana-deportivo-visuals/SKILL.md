---
name: nanobanana-deportivo-visuals
description: >-
  Define el protocolo de generación, control de calidad anti-artefactos y etiquetado referencial para renders arquitectónicos generados con Nano Banana (generate_image) en la vertical de Recintos Deportivos de Cuatropuntas. Usar al generar, revisar o reemplazar imágenes de multicanchas, fútbol 7, tenis, camarines o gimnasios.
---

# Guía Visual Nano Banana: Recintos Deportivos (Spec 042)

Debido a que las obras deportivas previas ejecutadas por la empresa cuentan con restricciones de difusión de marca por parte de sus mandantes, esta skill estandariza el uso ético, realista y arquitectónicamente creíble de visualizaciones referenciales mediante **Nano Banana** (`generate_image`).

---

## 1. Prompts Arquitectónicos de Referencia

- Banco de prompts 16:9 adaptados a Santiago / Región Metropolitana y reglas negativas anti-artefactos: [prompts-recintos-deportivos.md](./references/prompts-recintos-deportivos.md)

---

## 2. Flujo Obligatorio de Generación y QA Visual

1. **Generación 16:9:** Invocar `generate_image` siguiendo los prompts de [prompts-recintos-deportivos.md](./references/prompts-recintos-deportivos.md) para generar las **5 imágenes base de tipología** (`deportivo_multicancha`, `deportivo_futbol7`, `deportivo_tenis`, `deportivo_camarines`, `deportivo_gimnasio`), la imagen dedicada de portada Hero (`deportivo_hero_complejo.webp`, evitando duplicar `deportivo_multicancha.webp` en la misma página) y la versión Open Graph `public/deportivo_og.jpg`.
2. **Inspección Anti-Artefactos (no publicar sin aprobar estos 5 checks):**
   - **Geometría de cancha:** líneas de demarcación rectas, paralelas y sin deformaciones absurdas; arcos, tableros o red con proporción real respecto a la cancha.
   - **Integridad estructural:** postes de cierre y torres LED verticales, cerchas de acero limpias, sin vigas flotantes ni conexiones imposibles.
   - **Cero texto o logos falsos:** rechazar imágenes donde la IA invente carteles ilegibles, escudos de colegios falsos, marcas de ropa o logotipos inventados.
   - **Coherencia en Gimnasios:** en la vista de `Recinto_Gimnasio`, el espacio debe verse como **obra civil terminada lista para equipar (sin máquinas de ejercicio)**, alineado con el alcance real del servicio.
   - **Entorno chileno creíble:** vegetación mediterránea de zona central (Chile) y cordillera de los Andes sutil al fondo cuando corresponda a exteriores.
3. **Optimización de Archivos:** Guardar los 5 renders 16:9 en `public/deportivo_multicancha.webp`, `public/deportivo_futbol7.webp`, `public/deportivo_tenis.webp`, `public/deportivo_camarines.webp` y `public/deportivo_gimnasio.webp` (ideal < 150 KB por tarjeta), más `public/deportivo_og.jpg` (`1200×630` o `16:9` optimizado para `og:image`/`twitter:image`), declarando `width`, `height` y `alt` descriptivo en HTML.
4. **Etiquetado Obligatorio en UI (Transparencia + Regla UI Limpia):**
   - Colocar pie o badge sobrio bajo la imagen: **`Propuesta arquitectónica referencial`**.
   - **Prohibido** presentar la imagen como obra entregada en una comuna ficticia, y **prohibido** explicar en la web por qué no hay fotografías reales.

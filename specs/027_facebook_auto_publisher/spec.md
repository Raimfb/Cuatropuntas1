# Especificación 027: Publicador Automatizado en Facebook con Tarjetas Visuales (Estilo Radio Bío Bío)

- **Feature ID:** `027_facebook_auto_publisher`
- **Estado:** `IMPLEMENTED`
- **Última consolidación:** `2026-12-03`
- **Metodología:** Spec-Driven Development (SDD) / EARS
- **Única Fuente de Verdad:** [`AGENTS.md`](../../AGENTS.md) y [`docs/constitution.md`](../../docs/constitution.md)
- **Specs absorbidas:** Ninguna (spec independiente sincronizada con `Spec 026 (ex-028)` y código en producción)
- **Integraciones transversales:** `Spec 004` (invocación `--mode=friday-new` en `.github/workflows/weekly-blog.yml`), `Spec 026 (ex-028)` (URLs canónicas limpias sin `.html`)
- **Suites de pruebas:** [`tests/facebook-publisher.spec.js`](../../tests/facebook-publisher.spec.js)
- **Archivos gobernados:** [`scripts/generate-facebook-card.py`](../../scripts/generate-facebook-card.py), [`scripts/publish-facebook.js`](../../scripts/publish-facebook.js), [`content/social/facebook-feed-history.json`](../../content/social/facebook-feed-history.json), [`.github/workflows/facebook-backlog.yml`](../../.github/workflows/facebook-backlog.yml), [`.github/workflows/weekly-blog.yml`](../../.github/workflows/weekly-blog.yml)

---

## Trazabilidad de Fusión y Ajustes a Producción

| Origen / Requisito | Disposición | Detalle |
| :--- | :--- | :--- |
| **Spec 027 (Original)** | Mantenida independiente (`Aprobado / En Ejecución` → `IMPLEMENTED`) | Se actualizan los parámetros técnicos para reflejar al 100% la implementación vigente en producción. |
| **Catálogo dinámico (antes "17 artículos")** | Actualizado | Se reemplaza la cifra fija histórica de "17 artículos" por lectura dinámica del catálogo completo en `public/blog/posts.json`. |
  - `REQ-FB-02` (Composición Visual) | Alineado a `scripts/generate-facebook-card.py` | Gradiente oscuro cuadrático/exponencial sobre `#05080B` (`(5, 8, 11)`) con velo `#0E1A24` (`(14, 26, 36, alpha)`) desde `y = 300` hasta `y = 1080` sobre lienzo `1080x1080`, con acento **cian oficial `#00B4F0` (`(0, 180, 240)`)** sobre palabras clave y términos numéricos.
| **`REQ-FB-05` (URL Canónica)** | Corregido según `Spec 026 (ex-028)` | **Derogado:** sufijo `.html` en la URL del blog. Prevalece la URL limpia canónica `https://www.cuatropuntas.com/blog/posts/[slug]` (`scripts/publish-facebook.js:58`). |

---

## 1. Contexto y Objetivos de Negocio

Constructora Cuatropuntas SpA mantiene un catálogo editorial dinámico en `public/blog/posts.json` (alimentado semanalmente por el pipeline autónomo de `Spec 004`). Este sistema distribuye automáticamente dichos artículos en la Página oficial de Facebook (`386393411716633` — *Cuatropuntas, Arquitectura, construcción y Remodelaciones*) siguiendo tres pilares:

1. **Formato visual de alto impacto tipo Radio Bío Bío:** Tarjeta cuadrada `1080x1080` JPEG con fotografía de fondo del artículo, velo oscuro inferior (`#0E1A24`), titular entre comillas con palabras clave resaltadas en cian oficial `#00B4F0` y pie institucional con `public/logo.png` y el dominio `cuatropuntas.com`.
2. **Copy minimalista de intriga técnica:** Titular limpio (sin sufijo `— Cuatropuntas` / `| Cuatropuntas`), gancho de 1 oración, enlace canónico limpio sin `.html` al artículo, WhatsApp oficial `+56 9 2738 4075` (cero menciones al número purgado `63482439`) y hashtags de construcción.
3. **Calendario dual con transición automática a estado estable:**
   - **Martes (`--mode=tuesday-backlog`):** Publica el artículo más antiguo pendiente del catálogo dinámico `public/blog/posts.json` hasta poner el backlog al día.
   - **Viernes (`--mode=friday-new`):** Publica inmediatamente el nuevo artículo recién compilado por `.github/workflows/weekly-blog.yml`.
   - **Estado estable (*Steady State*):** Una vez cubierto todo el catálogo histórico en `public/blog/posts.json`, las ejecuciones de los martes finalizan en reposo con código `0` sin error, continuando perpetuamente con el artículo semanal de los viernes.

---

## 2. Requisitos Funcionales y Técnicos (Notación EARS)

### 2.1. Generación de Tarjetas Visuales (Python Pillow — `scripts/generate-facebook-card.py`)

- **REQ-FB-01 (Formato y Dimensiones):** **Cuando** se procese un artículo para Facebook, el generador **deberá** exportar una imagen cuadrada de exactamente `1080x1080` píxeles en formato JPEG (`RGB`, `quality=92`, `optimize=True`) en `public/blog/social/[slug].jpg` (o ruta `--output`).
- **REQ-FB-02 (Composición Visual Estilo Radio Bío Bío):** La tarjeta generada **deberá** componerse sobre un lienzo RGBA `1080x1080` (`(5, 8, 11, 255)` / `#05080B`) con:
  1. Imagen de fondo del artículo escalada proporcionalmente (`LANCZOS`) y recortada al centro.
  2. Gradiente oscuro inferior (`(14, 26, 36, alpha)` / `#0E1A24`) con curva de opacidad progresiva (`alpha = int(250 * progress**1.35)`) cubriendo desde `y = 300` hasta `y = 1080` (~72% inferior del lienzo).
  3. Titular con *word wrapping* (margen horizontal `70 px`, fuente `46 px`, entre comillas si no comienza con `"` ni `¿`) donde toda palabra en `HIGHLIGHT_KEYWORDS` o que contenga dígitos se resalta en **cian `#00B4F0` (`(0, 180, 240)`)** y el resto en blanco `#ffffff`.
  4. Pie de marca en `y = 995` (`1080 - 85`) con el isotipo oficial [`public/logo.png`](../../public/logo.png) (`54x54`) y el texto `cuatropuntas.com` (`34 px`).
- **REQ-FB-03 (Resolución Multiplataforma de Fuentes):** `resolve_font()` **deberá** buscar secuencialmente `Segoe UI Bold` / `Arial Bold` en Windows y `DejaVuSans-Bold` / `LiberationSans-Bold` / `FreeSansBold` en Linux/GitHub Actions, con fallback seguro a `ImageFont.load_default()`.

### 2.2. Publicador Meta Graph API y Gestión de Cola (`scripts/publish-facebook.js`)

- **REQ-FB-04 (Autenticación Permanente):** **Cuando** el script interactúe con Meta Graph API v21.0, **deberá** autenticarse mediante `process.env.FB_PAGE_ACCESS_TOKEN` (token permanente `expires_at: 0`) dirigido a `process.env.FB_PAGE_ID || '386393411716633'`.
- **REQ-FB-05 (Subida de Tarjeta con Copy Canónico y URL Limpia):** **Cuando** se publique un artículo (fuera de `--dry-run`), `publishToFacebook()` **deberá** enviar un `multipart/form-data` a `POST https://graph.facebook.com/v21.0/{page_id}/photos` (`source`, `caption`, `published=true`, `access_token`) con copy generado por `buildSocialCopy()` conteniendo:
  - Titular limpio (sin sufijo `— Cuatropuntas` ni `| Cuatropuntas`) y gancho de primera oración del `excerpt`.
  - Enlace canónico limpio **sin `.html`**: `https://www.cuatropuntas.com/blog/posts/[slug]` (conforme a `Spec 026 (ex-028)`).
  - Teléfono oficial de WhatsApp `+56 9 2738 4075` (cero apariciones del número purgado `63482439`) y hashtags oficiales (`#ConstruccionSantiago #Cuatropuntas #ArquitecturaChile #PreciosConstruccion`).
- **REQ-FB-06 (Historial Dinámico y Control de Duplicados):** El sistema **deberá** leer el catálogo dinámico desde `public/blog/posts.json` y contrastarlo contra `content/social/facebook-feed-history.json`. Tras cada publicación real exitosa, `recordHistory()` **deberá** registrar `{ slug, title, facebook_photo_id, facebook_post_url, mode, recorded_at }`, impidiendo duplicados tanto en `--mode=tuesday-backlog` como en `--mode=friday-new`.
- **REQ-FB-07 (Tolerancia a Fin de Backlog y Simulación):**
  - **Cuando** se ejecute `--mode=tuesday-backlog` y todos los artículos de `public/blog/posts.json` ya figuren en el historial, el script **deberá** informar que el backlog está al día y terminar limpiamente con código `0`.
  - **Cuando** se ejecute `--mode=friday-new` y `posts[0]` ya esté publicado en el historial, **deberá** terminar con código `0` sin republicar.
  - **Mientras** se incluya `--dry-run`, **deberá** generar la tarjeta e imprimir el copy sin llamar a Meta Graph API ni mutar `facebook-feed-history.json`.

### 2.3. Automatización en GitHub Actions

- **REQ-FB-08 (Flujo Martes Backlog):** `.github/workflows/facebook-backlog.yml` **deberá** ejecutarse los martes a las `14:00 UTC` (`0 14 * * 2`, 11:00 AM Chile Continental) —más `workflow_dispatch` con input opcional `force_slug`—, instalar Node 22, Pillow y `fonts-dejavu-core`, ejecutar `scripts/publish-facebook.js` y commitear/pushear cambios en `content/social/` y `public/blog/social/`.
- **REQ-FB-09 (Flujo Viernes Nuevo Post):** `.github/workflows/weekly-blog.yml` **deberá** invocar `node scripts/publish-facebook.js --mode=friday-new` bajo `if: success()` inmediatamente después de la compuerta de pruebas Playwright, validando la presencia de `FB_PAGE_ACCESS_TOKEN`.

---

## 3. Criterios de Aceptación Técnicos

1. `node -c scripts/publish-facebook.js` finaliza con código `0`.
2. `npx playwright test tests/facebook-publisher.spec.js` pasa al 100%, validando:
   - Generación de tarjeta JPEG `1080x1080` (`> 50 KB`) con `scripts/generate-facebook-card.py`.
   - Copy con titular limpio, URL canónica sin `.html` (`https://www.cuatropuntas.com/blog/posts/[slug]`), teléfono `+56 9 2738 4075`, cero referencias al número purgado `63482439` y hashtags oficiales.
   - Ejecución limpia en `--dry-run` para `--mode=tuesday-backlog` y `--mode=friday-new`.
   - Estructura válida de `content/social/facebook-feed-history.json`.
3. Ambos workflows (`.github/workflows/facebook-backlog.yml` y `.github/workflows/weekly-blog.yml`) están configurados con `FB_PAGE_ID` (`386393411716633`) y secreto `FB_PAGE_ACCESS_TOKEN`.

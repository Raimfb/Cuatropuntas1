# BLUEPRINT DE META WHATSAPP BOT — FUNNEL DE FILTRADO HIGH TICKET CUATROPUNTAS

Este documento define la arquitectura conversacional, reglas de descarte automático y configuración de webhooks para el Bot Oficial de Meta WhatsApp de **Constructora Cuatropuntas SpA** (`+56 9 2738 4075` / `56927384075`).

> **Specs que gobiernan esta implementación:** `Spec 037` (ecosistema SDR/concierge y blindaje en 8 capas), `Spec 038` (nurturing por email), `Spec 033` (Lead Magnets DOM en PDF) y `Spec 039` (cotizador *quote-first* y visita técnica). Ante cualquier divergencia, prevalecen esas specs y [`AGENTS.md`](AGENTS.md) §2–§3.
>
> **Canales (SSOT):** Captura y funnel automatizado `+56 9 2738 4075`; cierre humano y alertas comerciales `+56 9 7909 2027` (solo recepción interna, nunca publicado como canal de captura).

---

## 1. PRINCIPIOS DIRECCIONADORES (Metodología Diego Abreu)
1. **Tolerancia cero al chateo eterno**: El bot no responde dudas vagas de postulación ni genera conversaciones pasivas. Cada interacción exige una respuesta de botón o entrada estructurada.
2. **Repeler proactivamente al no cualificado**: Si el cliente no posee subsidio adjudicado ni terreno propio (o busca que la constructora postule por él), es descartado inmediatamente con un mensaje de cierre respetuoso pero firme.
3. **Conversión rápida a Lead Caliente**: Solo los leads que cumplen factibilidad técnica (Terreno + Comuna RM + Subsidio Vigente o Presupuesto Privado >19 UF/m²) avanzan a captura de datos y reunión técnica humana.

---

## 2. FLUJO CONVERSACIONAL Y NODOS DE DECISIÓN

```mermaid
flowchart TD
    A[Inicio: Mensaje Entrante WhatsApp Meta] --> B[Nodo 1: Mensaje de Bienvenida Corporativo]
    B --> C{Selección Avatar}
    C -->|Botón 1| D[Avatar Subsidio MINVU]
    C -->|Botón 2| E[Avatar Construcción Particular]

    %% Rama Subsidio
    D --> F["¿Cuentas con subsidio DS1 o DS49 adjudicado y vigente?"]
    F -->|Botón No| G[Filtro Descarte Subsidio: Rechazo Cortés]
    F -->|Botón Sí| H[Solicitar Comuna RM y Terreno Propio]
    H --> I{"¿Tiene Terreno Propio?"}
    I -->|No| J[Filtro Descarte Terreno: Rechazo Cortés]
    I -->|Sí| K[Captura Nombre, Email y m² Estimados]

    %% Rama Particular
    E --> L[Solicitar Comuna RM y Terreno Propio]
    L --> M{"¿Tiene Terreno Propio?"}
    M -->|No| J
    M -->|Sí| K

    %% Cierre Calificado
    K --> N[Cálculo Matriz de Precios Base desde 19 UF/m²]
    N --> O[Disparar Webhook POST /api/notify]
    O --> P[Enviar Email Lead Magnet + Alerta a Ejecutivo]
```

---

## 3. MENSAJES Y REGISTRO DE INTERACCIÓN (SCRIPTS EXACTOS)

### NODO 1: Bienvenida e Identificación de Avatar
> **Bot Meta**:
> "Bienvenido a **Constructora Cuatropuntas SpA**. 🏗️
> Para brindarte una atención técnica eficiente y validar la factibilidad de tu obra en la Región Metropolitana, por favor selecciona el tipo de proyecto:"
> 
> **Botones interactivos**:
> - `[1. Construcción con Subsidio MINVU]`
> - `[2. Construcción Particular/Privada]`

---

### RAMA 1: BENEFICIARIOS SUBSIDIO MINVU

#### Paso 1.1: Filtro Estricto de Adjudicación
> **Bot Meta**:
> "Excelente. Para poder asignarte un arquitecto patrocionante y equipo de construcción, requerimos validar el estado de tu beneficio estatal:
> 
> **¿Ya cuentas con tu subsidio DS1 (Tramo 2/3) o DS49 adjudicado y vigente con certificado oficial del MINVU?**"
> 
> **Botones interactivos**:
> - `[Sí, ya lo tengo adjudicado]`
> - `[No, estoy buscando postular]`

#### Paso 1.2A: Descarte Automático (Sin Subsidio Adjudicado)
> **Bot Meta**:
> "Gracias por comunicarte con Cuatropuntas. 
> 
> 🛑 **Información Importante**: En nuestra constructora **NO gestionamos postulaciones iniciales al MINVU** ni entregamos asesoría para obtener el subsidio por primera vez.
> 
> Una vez que postules y cuentes con tu certificado de subsidio adjudicado en mano, estaremos encantados de diseñar y construir tu vivienda en tu sitio propio. ¡Mucho éxito en tu proceso de postulación!"
> 
> *(Estado: Conversación finalizada / Session Closed)*

#### Paso 1.2B: Calificación Técnica (Con Subsidio Adjudicado)
> **Bot Meta**:
> "¡Felicitaciones por la adjudicación de tu subsidio! 🎉
> 
> Para confirmar la factibilidad territorial de la obra, por favor responde:
> 1. **¿En qué comuna de la Región Metropolitana o alrededores se ubica el proyecto?**
> 2. **¿El terreno o sitio propio está a tu nombre o de un familiar directo con dominio inscrito en el CBR?**"
> 
> **Botones interactivos**:
> - `[Sí, tengo terreno propio]`
> - `[No tengo terreno aún]`

---

### RAMA 2: CLIENTES PARTICULARES / PRIVADOS

#### Paso 2.1: Filtro de Terreno y Localización
> **Bot Meta**:
> "Excelente. En Cuatropuntas desarrollamos proyectos de casas nuevas, segundos pisos y remodelaciones desde **19 UF/m² (llave en mano en Acero Galvanizado)**, **21 UF/m² en Panel SIP** y **25 UF/m² en Albañilería**, valores netos +IVA.
> 
> Para evaluar la factibilidad de tu proyecto, indícanos:
> 1. **¿En qué comuna de la RM se construirá la obra?**
> 2. **¿Cuentas con terreno o propiedad habilitada para construir?**"
> 
> **Botones interactivos**:
> - `[Sí, cuento con terreno/propiedad]`
> - `[No tengo terreno/propiedad]`

#### Paso 2.2: Descarte Automático (Sin Terreno Propio)
> **Bot Meta**:
> "Gracias por tu interés en Cuatropuntas.
> 
> 🛑 **Información Importante**: Actualmente requerimos que el cliente posea el terreno o propiedad previamente adquirida e inscrita para ejecutar el proyecto de ingeniería y construcción. 
> 
> Te invitamos a recontactarnos tan pronto dispongas del sitio o propiedad habilitada. ¡Te deseamos el mayor de los éxitos!"
> 
> *(Estado: Conversación finalizada / Session Closed)*

---

### NODO FINAL: CAPTURA DE DATOS Y GATILLO DE WEBHOOK (LEAD CALIENTE)

Cuando el prospecto aprueba los filtros (Subsidio Vigente o Particular + Terreno Propio + Comuna RM):

> **Bot Meta**:
> "¡Perfecto! Tu proyecto cumple con los criterios de factibilidad técnica inicial. 🚀
> 
> Para preparar tu ficha técnica y enviarte nuestra **Guía Exclusiva de Construcción Llave en Mano + Presupuesto Estimado**, por favor escríbenos:
> 1. **Tu Nombre Completo**
> 2. **Tu Correo Electrónico**
> 3. **Metros cuadrados aproximados a construir (ej: 80 m²)**"

---

## 4. INTEGRACIÓN WEBHOOK META WATSAPP (`/api/notify`)

Al recibir los 3 datos, el Bot de Meta despacha una solicitud `POST` al endpoint seguro de Vercel:

```json
{
  "lead_type": "Subsidio DS1/DS49" | "Particular Privado",
  "nombre": "Nombre del Cliente",
  "email": "cliente@correo.com",
  "telefono": "+569XXXXXXXX",
  "comuna": "Comuna RM",
  "terreno_propio": "Sí",
  "subsidio_adjudicado": "Sí",
  "area_estimada": 80,
  "sistema_preferido": "Acero Galvanizado / SIP / Albañilería",
  "lead_magnet_url": "https://www.cuatropuntas.com/#guias-dom"
}
```

El endpoint `/api/notify` (despacho secundario del funnel Meta):
1. Envía un correo automático desde `contacto@cuatropuntas.com` al cliente dándole la bienvenida y entregando las **guías DOM en PDF** (Permiso de Edificación y Checklist de Recepción Final, `Spec 033`) mediante el ancla `#guias-dom`.
2. Envía una alerta de alta prioridad a la bandeja ejecutiva (`ADMIN_EMAIL`) con los datos listos para el agendamiento humano de la visita técnica.

> **Persistencia (Principio IV de la Constitución):** el flujo productivo persiste primero el lead en `lib/leads-state.js` desde `api/webhooks/whatsapp.js` y solo después despacha correos o alertas. `/api/notify` es un despacho secundario para el bot externo de Meta y no reemplaza esa persistencia.
>
> **Lead Magnets vigentes:** Guía Práctica del Permiso de Edificación en la RM y Checklist de Recepción Final DOM (`/guias/guia-permiso-edificacion-rm.pdf` y `/guias/checklist-recepcion-final-dom.pdf`, 2 páginas cada uno). No existe un "lead magnet en video"; cualquier referencia previa quedó derogada por `Spec 033`.

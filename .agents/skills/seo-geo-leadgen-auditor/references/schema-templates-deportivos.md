# Plantillas JSON-LD de Referencia: `/servicios/espacios-deportivos`

> **Reglas obligatorias (`Spec 026`, `Spec 031`, `Spec 034`):**
> - URLs limpias sin `.html` ni trailing slash bajo `https://www.cuatropuntas.com`.
> - Enlazar siempre `"provider": { "@id": "https://www.cuatropuntas.com/#business" }`.
> - Usar `priceCurrency: "CLF"` para tarifas en UF.
> - **PROHIBIDO** incluir correos electrónicos crudos (`contacto@...`) dentro del JSON-LD (`Spec 034`).
> - **PROHIBIDO** exponer anillos logísticos internos o multiplicadores territoriales (`Spec 031`).
> - **RESGUARDO DE REGRESIÓN:** Al implementar `Spec 042`, mantener intactos los `AggregateOffer` residenciales de `/` (`11`–`27`) y `/precios` (`11`–`27`), o coordinar explícitamente cualquier cambio con `tests/spec-031-coherencia-precios-global.spec.js` y `scripts/seo-geo-guardian.js`.

---

## Bloque `@graph` Completo para `public/servicios/espacios-deportivos.html`

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": "https://www.cuatropuntas.com/servicios/espacios-deportivos#webpage",
      "url": "https://www.cuatropuntas.com/servicios/espacios-deportivos",
      "name": "Construcción de Multicanchas, Canchas y Recintos Deportivos en Santiago RM — Cuatropuntas",
      "inLanguage": "es-CL",
      "about": { "@id": "https://www.cuatropuntas.com/servicios/espacios-deportivos#service" },
      "speakable": {
        "@type": "SpeakableSpecification",
        "cssSelector": ["h1", ".geo-summary", ".faq-answer"]
      }
    },
    {
      "@type": "BreadcrumbList",
      "@id": "https://www.cuatropuntas.com/servicios/espacios-deportivos#breadcrumb",
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "Inicio",
          "item": "https://www.cuatropuntas.com/"
        },
        {
          "@type": "ListItem",
          "position": 2,
          "name": "Servicios",
          "item": "https://www.cuatropuntas.com/#servicios"
        },
        {
          "@type": "ListItem",
          "position": 3,
          "name": "Espacios Deportivos y Multicanchas",
          "item": "https://www.cuatropuntas.com/servicios/espacios-deportivos"
        }
      ]
    },
    {
      "@type": "Service",
      "@id": "https://www.cuatropuntas.com/servicios/espacios-deportivos#service",
      "name": "Construcción y Renovación de Multicanchas, Canchas y Recintos Deportivos",
      "serviceType": "Construcción de infraestructura deportiva y obra civil para gimnasios y camarines",
      "category": "Infraestructura Deportiva y Obra Civil",
      "description": "Construcción llave en mano y renovación de multicanchas, canchas de fútbol 7 y futsal, canchas de tenis, camarines con baños y duchas, y recintos de obra civil para gimnasios en toda la Región Metropolitana de Santiago. En gimnasios se ejecuta exclusivamente el recinto y obra civil (sin máquinas).",
      "provider": { "@id": "https://www.cuatropuntas.com/#business" },
      "offers": {
        "@type": "AggregateOffer",
        "lowPrice": "1.2",
        "highPrice": "35",
        "priceCurrency": "CLF",
        "unitText": "UF/m² (+IVA)",
        "offerCount": "5",
        "availability": "https://schema.org/InStock"
      },
      "areaServed": [
        { "@type": "AdministrativeArea", "name": "Región Metropolitana de Santiago" },
        { "@type": "City", "name": "Santiago" },
        { "@type": "City", "name": "Las Condes" },
        { "@type": "City", "name": "Lo Barnechea" },
        { "@type": "City", "name": "Vitacura" },
        { "@type": "City", "name": "Providencia" },
        { "@type": "City", "name": "Ñuñoa" },
        { "@type": "City", "name": "La Reina" },
        { "@type": "City", "name": "Peñalolén" },
        { "@type": "City", "name": "La Florida" },
        { "@type": "City", "name": "Maipú" },
        { "@type": "City", "name": "Puente Alto" },
        { "@type": "City", "name": "Colina" },
        { "@type": "City", "name": "Chicureo" },
        { "@type": "City", "name": "Lampa" },
        { "@type": "City", "name": "Buin" },
        { "@type": "City", "name": "Paine" },
        { "@type": "City", "name": "Pirque" },
        { "@type": "City", "name": "Calera de Tango" },
        { "@type": "City", "name": "Padre Hurtado" }
      ],
      "hasOfferCatalog": {
        "@type": "OfferCatalog",
        "name": "Catálogo de Obra Civil Deportiva (Valores netos por m² +IVA)",
        "itemListElement": [
          {
            "@type": "Offer",
            "itemOffered": {
              "@type": "Service",
              "name": "Multicanchas (Renovación 1,2–2,2 UF/m² · Obra Nueva abierta 2,8–4,5 UF/m²)"
            },
            "priceSpecification": {
              "@type": "UnitPriceSpecification",
              "minPrice": "1.2",
              "maxPrice": "4.5",
              "priceCurrency": "CLF",
              "unitText": "UF/m² (+IVA)"
            }
          },
          {
            "@type": "Offer",
            "itemOffered": {
              "@type": "Service",
              "name": "Canchas de Fútbol 7 y Futsal (Renovación carpeta 1,5–2,3 UF/m² · Obra Nueva 2,5–4,0 UF/m²)"
            },
            "priceSpecification": {
              "@type": "UnitPriceSpecification",
              "minPrice": "1.5",
              "maxPrice": "4.0",
              "priceCurrency": "CLF",
              "unitText": "UF/m² (+IVA)"
            }
          },
          {
            "@type": "Offer",
            "itemOffered": {
              "@type": "Service",
              "name": "Canchas de Tenis (Renovación 1,3–2,2 UF/m² · Obra Nueva 3,2–4,8 UF/m²)"
            },
            "priceSpecification": {
              "@type": "UnitPriceSpecification",
              "minPrice": "1.3",
              "maxPrice": "4.8",
              "priceCurrency": "CLF",
              "unitText": "UF/m² (+IVA)"
            }
          },
          {
            "@type": "Offer",
            "itemOffered": {
              "@type": "Service",
              "name": "Camarines con Baños y Duchas (Habilitación 15–24 UF/m² · Obra Nueva 22–35 UF/m²)"
            },
            "priceSpecification": {
              "@type": "UnitPriceSpecification",
              "minPrice": "15",
              "maxPrice": "35",
              "priceCurrency": "CLF",
              "unitText": "UF/m² (+IVA)"
            }
          },
          {
            "@type": "Offer",
            "itemOffered": {
              "@type": "Service",
              "name": "Recinto de Gimnasio Solo Obra Civil sin Máquinas (Habilitación galpón 8–15 UF/m² · Obra Nueva 16–26 UF/m²)"
            },
            "priceSpecification": {
              "@type": "UnitPriceSpecification",
              "minPrice": "8",
              "maxPrice": "26",
              "priceCurrency": "CLF",
              "unitText": "UF/m² (+IVA)"
            }
          }
        ]
      }
    },
    {
      "@type": "FAQPage",
      "@id": "https://www.cuatropuntas.com/servicios/espacios-deportivos#faq",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "¿Cuánto cuesta construir o renovar una multicancha o cancha de fútbol 7 en Santiago?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "En Santiago, la renovación de una multicancha va desde 1,2 a 2,2 UF/m² + IVA y una obra nueva abierta entre 2,8 y 4,5 UF/m² + IVA. En fútbol 7 o futsal, la renovación de carpeta cuesta entre 1,5 y 2,3 UF/m² + IVA y la obra nueva entre 2,5 y 4,0 UF/m² + IVA, según terreno, cierre perimetral e iluminación LED."
          }
        },
        {
          "@type": "Question",
          "name": "¿La construcción de una multicancha o camarines requiere permiso municipal DOM y trámite SEC?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Sí. Las obras deportivas con cierres perimetrales, postes de iluminación, muros, techumbres o edificación de camarines y gimnasios requieren Certificación de Informaciones Previas (CIP), Permiso de Edificación ante la DOM y certificación eléctrica SEC (TE1). En condominios se exige además acuerdo de Asamblea según la Ley 21.442."
          }
        },
        {
          "@type": "Question",
          "name": "¿En los proyectos de gimnasios incluyen las máquinas y el equipamiento?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "No. Constructora Cuatropuntas ejecuta íntegramente el recinto y la obra civil: fundaciones, radier afinado o reforzado, estructura metálica de acero galvanizado o estructural, cerramientos térmicos/acústicos, camarines y red eléctrica base; las máquinas y equipamiento deportivo son provistos por el mandante."
          }
        },
        {
          "@type": "Question",
          "name": "¿Realizan renovación o reparación de multicanchas existentes en colegios y condominios?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Sí. Además de proyectos llave en mano desde cero, ejecutamos habilitación y renovación sobre losas existentes: nivelación, repavimentación, demarcación epóxica o acrílica, cambio de cierres perimetrales, iluminación LED y mejoramiento de camarines en toda la Región Metropolitana. No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno."
          }
        }
      ]
    }
  ]
}
```

// api/mcp.js - Model Context Protocol HTTP Endpoint
const { getFactorComuna, getPermisosData } = require('./quote');

const TARIFAS_BASE_SSOT = {
  casa_nueva: { acero_galvanizado: 19, sip: 21, albanileria: 25, label: 'Casa Nueva Llave en Mano (1 Piso)' },
  segundo_piso: { acero_galvanizado: 22, sip: 24, albanileria: 27, label: 'Segundo Piso / Ampliación' },
  quincho: { madera: 12, acero_galvanizado: 12, albanileria: 15, label: 'Quincho y Terraza' },
  remodelacion: { acero_galvanizado: 11, sip: 13, albanileria: 13, label: 'Remodelación Integral' }
};


const COTIZAR_INPUT_SCHEMA = {
  type: "object",
  properties: {
    metros_cuadrados: { type: "number", description: "Superficie estimada en m² (obras <40 m² aplican +8% por escala)." },
    materialidad: { type: "string", enum: ["acero_galvanizado", "sip", "albanileria", "madera"], description: "Sistema constructivo (en quinchos: madera, acero_galvanizado o albanileria)." },
    tipo_proyecto: {
      type: "string",
      enum: ["casa_nueva", "segundo_piso", "quincho", "remodelacion"],
      description: "Tipo de obra (por defecto casa_nueva)."
    },
    comuna: {
      type: "string",
      description: "Comuna de la Región Metropolitana donde se ejecutará la obra."
    },
    permisos: {
      type: "string",
      enum: ["Idea", "Planos", "PermisoAprobado", "ArquitectoPropio"],
      description: "Estado de planimetría/DOM: Idea (+8% diseño, cálculo y DOM en casas/ampliaciones), Planos (-3%), PermisoAprobado o ArquitectoPropio (-6%)."
    }
  },
  required: ["metros_cuadrados", "materialidad"]
};

const SUBSIDIO_INPUT_SCHEMA = {
  type: "object",
  properties: {
    tramo: {
      type: "string",
      enum: ["tramo1", "tramo2", "tramo3", "ds49"],
      description: "Tramo del Subsidio DS1 o DS49 Construcción en Sitio Propio ya adjudicado."
    }
  }
};

const SUBSIDIO_INFO_BY_TRAMO = {
  tramo1: "Subsidio DS1 Tramo 1 en Sitio Propio: costo de construcción referencial hasta 950 UF (proyecto habitacional optimizado).",
  tramo2: "Subsidio DS1 Tramo 2 en Sitio Propio: costo de construcción hasta 1.400 UF en terreno propio inscrito en el CBR.",
  tramo3: "Subsidio DS1 Tramo 3 en Sitio Propio: costo de construcción hasta 2.200 UF en terreno propio inscrito en el CBR.",
  ds49: "Subsidio DS49 Construcción en Sitio Propio: dirigido a familias con terreno propio inscrito y beneficio estatal ya adjudicado."
};

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      name: "cuatropuntas-mcp-server",
      version: "1.1.0",
      status: "online",
      description: "Servidor MCP de Constructora Cuatro Puntas para cotizaciones paramétricas SSOT en la Región Metropolitana (valores netos +IVA).",
      tools: [
        {
          name: "cotizar_construccion",
          description: "Calcula presupuesto estimado neto (+IVA) según matriz de precios, características de la obra/comuna RM y etapa de arquitectura/DOM.",
          inputSchema: COTIZAR_INPUT_SCHEMA
        },
        {
          name: "consultar_subsidio_minvu",
          description: "Requisitos y tramos de ejecución para Subsidio DS1 / DS49 en Sitio Propio ya adjudicado (no tramita postulaciones).",
          inputSchema: SUBSIDIO_INPUT_SCHEMA
        }
      ]
    });
  }

  if (req.method === 'POST') {
    const { method, params, id } = req.body || {};

    if (method === 'tools/list') {
      return res.status(200).json({
        jsonrpc: "2.0",
        id: id || 1,
        result: {
          tools: [
            {
              name: "cotizar_construccion",
              description: "Calcula presupuesto estimado neto (+IVA) según matriz de precios, características de la obra/comuna RM y etapa de arquitectura/DOM.",
              inputSchema: COTIZAR_INPUT_SCHEMA
            },
            {
              name: "consultar_subsidio_minvu",
              description: "Requisitos y tramos de ejecución para Subsidio DS1 / DS49 en Sitio Propio ya adjudicado (no tramita postulaciones).",
              inputSchema: SUBSIDIO_INPUT_SCHEMA
            }
          ]
        }
      });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const args = params?.arguments || {};

      if (toolName === 'consultar_subsidio_minvu') {
        const tramoKey = String(args.tramo || '').toLowerCase().trim();
        const tramoDetalle = SUBSIDIO_INFO_BY_TRAMO[tramoKey]
          || "Tramos DS1 en Sitio Propio: Tramo 1 (hasta 950 UF), Tramo 2 (hasta 1.400 UF), Tramo 3 (hasta 2.200 UF) y DS49 Sitio Propio.";

        return res.status(200).json({
          jsonrpc: "2.0",
          id: id || 1,
          result: {
            content: [
              {
                type: "text",
                text: `${tramoDetalle} Requisitos esenciales: (1) Subsidio DS1 o DS49 ya adjudicado y vigente, (2) Terreno propio en la Región Metropolitana inscrito en el CBR a nombre del beneficiario o cónyuge, (3) Factibilidad de servicios básicos y CIP vigente. Importante: Constructora Cuatropuntas NO gestiona postulaciones iniciales ante el Serviu. Información oficial: https://www.cuatropuntas.com/subsidio-minvu-sitio-propio | Cotizador: https://www.cuatropuntas.com/#cotizador | WhatsApp: https://wa.me/56927384075`
              }
            ]
          }
        });
      }

      if (toolName === 'cotizar_construccion') {
        const m2 = Math.max(1, Number(args.metros_cuadrados) || 50);
        const rawMat = String(args.materialidad || 'acero_galvanizado')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();
        const matCompact = rawMat.replace(/[\s_-]+/g, '');
        const matAlias = {
          acerogalvanizado: 'acero_galvanizado',
          acerogalvanizadoestructural: 'acero_galvanizado',
          steelframe: 'acero_galvanizado',
          steelframing: 'acero_galvanizado',
          metalcom: 'acero_galvanizado',
          metalcon: 'acero_galvanizado',
          sip: 'sip',
          panelsip: 'sip',
          albanileria: 'albanileria',
          madera: 'madera'
        };
        const matNorm = matAlias[matCompact] || rawMat;
        const tipoKey = String(args.tipo_proyecto || 'casa_nueva').toLowerCase().trim();
        const tipoConfig = TARIFAS_BASE_SSOT[tipoKey] || TARIFAS_BASE_SSOT.casa_nueva;
        const cotizadorUrl = 'https://www.cuatropuntas.com/#cotizador';

        if (!['acero_galvanizado', 'sip', 'albanileria', 'madera'].includes(matNorm)) {
          return res.status(200).json({
            jsonrpc: "2.0",
            id: id || 1,
            result: {
              content: [{
                type: "text",
                text: `Materialidad no válida. Sistemas vigentes: acero_galvanizado, sip, albanileria o madera.${tipoKey === 'quincho' ? ' Los quinchos y terrazas se cotizan solo en madera (12 UF/m²), acero_galvanizado (12 UF/m²) o albanileria (15 UF/m²) netos (+IVA).' : ' La materialidad madera solo aplica a quinchos y terrazas.'} Cotizador: ${cotizadorUrl}`
              }]
            }
          });
        }

        if (matNorm === 'madera' && tipoKey !== 'quincho') {
          return res.status(200).json({
            jsonrpc: "2.0",
            id: id || 1,
            result: {
              content: [{
                type: "text",
                text: `La materialidad madera solo aplica a quinchos y terrazas. Para ${tipoConfig.label} usa acero_galvanizado, sip o albanileria. Cotizador: ${cotizadorUrl}`
              }]
            }
          });
        }

        if (tipoKey === 'quincho' && matNorm === 'sip') {
          return res.status(200).json({
            jsonrpc: "2.0",
            id: id || 1,
            result: {
              content: [{
                type: "text",
                text: `Los quinchos y terrazas se cotizan únicamente en madera (desde 12 UF/m²), acero_galvanizado (desde 12 UF/m²) o albanileria (desde 15 UF/m²) netos (+IVA); no existe tarifa en panel SIP. Cotizador: ${cotizadorUrl}`
              }]
            }
          });
        }

        const tarifaBase = tipoConfig[matNorm] || tipoConfig.acero_galvanizado;

        const factorEscala = m2 < 40 ? 1.08 : 1.00;
        const factorComuna = getFactorComuna(args.comuna || '');
        const permisosKey = args.permisos || 'Idea';
        const permisosData = getPermisosData(permisosKey, tipoKey);
        const factorPermisos = permisosData.factor;

        const ufM2Final = Number((tarifaBase * factorEscala * factorComuna * factorPermisos).toFixed(2));
        const totalUF = Math.round(tarifaBase * factorEscala * factorComuna * factorPermisos * m2);
        const notaTerritorial = factorComuna > 1 ? ' Nota: Los valores del presupuesto son estimativos y calculados en base al tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago.' : '';

        return res.status(200).json({
          jsonrpc: "2.0",
          id: id || 1,
          result: {
            content: [
              {
                type: "text",
                text: `Cotización preliminar para ${tipoConfig.label} de ${m2} m² en ${matNorm}: ${totalUF} UF netos (+IVA) (~${ufM2Final} UF/m² netos +IVA). Base SSOT: ${tarifaBase} UF/m² | Planimetría/DOM (${permisosKey}): x${factorPermisos.toFixed(2)} — ${permisosData.badgeShort}${factorEscala > 1 ? ' | Escala <40 m² (+8%)' : ''}.${notaTerritorial} Cotizador web: https://www.cuatropuntas.com/#cotizador | WhatsApp: https://wa.me/56927384075`
              }
            ]
          }
        });
      }
    }

    return res.status(200).json({
      jsonrpc: "2.0",
      id: id || 1,
      result: { status: "ready" }
    });
  }

  res.status(405).json({ error: "Method not allowed" });
};

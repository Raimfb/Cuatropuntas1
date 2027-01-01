/**
 * lib/agent-consultor.js
 * 
 * Agente Asesor Consultivo de Ingeniería y Arquitectura para Constructora Cuatropuntas SpA.
 * Integra la API de Gemini con fallback determinista de alta fidelidad.
 * Rol: Ingeniero Civil / Arquitecto con criterio constructivo chileno y enfoque en habitabilidad.
 */

const { GoogleGenerativeAI } = require("@google/generative-ai");
const {
    formatWhatsAppMarkdown,
    enforceOutputGuardrails,
    resolveGeminiModelName
} = require("./agent-guardrails");
const { retrieveRelevantContext, isSportsQuery } = require("./knowledge-retriever");
const { isActiveVisitState } = require("./leads-state");

/**
 * Generador de respuesta fallback consultiva en ausencia de credenciales de IA
 * @param {string} userMessage
 * @param {Object} leadData
 * @returns {string}
 */
function generateDeterministicConsultativeFallback(userMessage, leadData = {}) {
    const name = leadData.name ? leadData.name.split(' ')[0] : 'Estimado(a)';
    const tipo = leadData.tipoDeportivo || leadData.tipo || 'tu proyecto';
    const area = leadData.areaNum ? `${leadData.areaNum} m²` : '';
    const comuna = leadData.comunaHuman ? ` en ${leadData.comunaHuman.split(',')[0].trim()}` : '';
    const rawSistemaNombre = leadData.estandarDeportivo || leadData.sistemaComercial || leadData.sistema || '';
    const sistemaNombre = /metalco[mn]/i.test(rawSistemaNombre) ? 'Acero Galvanizado' : rawSistemaNombre;
    const sistema = sistemaNombre ? ` con ${sistemaNombre}` : '';

    const calLink = 'https://cal.com/cuatropuntas.com/visita-tecnica';
    const msgLower = (userMessage || '').toLowerCase();
    const isDeportivo = leadData.vertical === 'deportivo' || Boolean(leadData.tipoDeportivo) || isSportsQuery(userMessage);

    let technicalAdvice = 'Para garantizar la estabilidad y durabilidad de la obra, todo proyecto habitacional se diseña considerando mecánica de suelo, cálculo estructural de fundaciones y cumplimiento térmico según la OGUC.';

    if (isDeportivo) {
        if (msgLower.includes('gimnasio')) {
            technicalAdvice = 'En recintos de gimnasio ejecutamos exclusivamente obra civil y estructura metálica en acero galvanizado/estructural (altura libre >= 6 m bajo NCh 427/2369) con radier industrial; el equipamiento y máquinas son provistos por el mandante.';
        } else if (msgLower.includes('camarin')) {
            technicalAdvice = 'Para camarines deportivos dimensionamos red sanitaria intensiva, impermeabilización de zonas húmedas, extracción forzada, tablero SEC TE1 y cumplimiento sanitario Seremi de Salud según carga de usuarios.';
        } else if (leadData.alcanceObra === 'RenovacionExistente' || msgLower.includes('renov') || msgLower.includes('losa')) {
            technicalAdvice = 'En Renovación / Habilitación deportiva verificamos en terreno el estado de la losa base, pendientes de escurrimiento y drenaje antes de aplicar sellos, pintura acrílica/epóxica o pasto sintético (sin reparación estructural de losas fracturadas salvo cubicación en terreno).';
        } else {
            technicalAdvice = 'En recintos deportivos cuidamos la compactación de subbase, pendientes reglamentarias de drenaje (0,8%–1%), radier H-30 o carpeta deportiva seleccionada y certificación eléctrica SEC TE1 para torres LED según normativa DOM / Ley 20.422.';
        }
    } else if (msgLower.includes('radier') || msgLower.includes('pendiente') || msgLower.includes('suelo') || msgLower.includes('fundaci')) {
        technicalAdvice = 'En terrenos con pendiente o desniveles en la RM, la solución óptima suele combinar fundaciones escalonadas de hormigón armado o muretes de contención con radier afinado e impermeabilizado, garantizando drenaje de aguas lluvia y nivelación perfecta.';
    } else if (msgLower.includes('peso') || msgLower.includes('segundo piso') || msgLower.includes('losa') || msgLower.includes('estructura')) {
        technicalAdvice = 'Para segundos pisos y ampliaciones, privilegiamos sistemas ultralivianos en Acero Galvanizado estructural o Panel SIP, verificando previamente la capacidad de carga de los muros y cadenas del primer piso para evitar sobrecargas innecesarias.';
    } else if (msgLower.includes('quincho') || msgLower.includes('terraza')) {
        technicalAdvice = 'En quinchos y terrazas, la estructura base contempla techumbre con pendiente de evacuación, radier afinado y asador en obra revestido con ladrillos refractarios, dimensionando los tiros de campana para un tiraje óptimo de humos.';
    }

    const response = `Hola *${name}*, qué gusto saludarte respecto a tu cotización para *${tipo}*${area ? ` (${area})` : ''}${sistema}${comuna}.

${technicalAdvice}

Para conocer tu espacio, revisar tus ideas o referentes (fotos o bosquejos), tomar medidas generales aproximadas y responder tus dudas iniciales sobre alcances y etapas, te invito a agendar una *primera visita exploratoria en terreno*:
👉 ${calLink}

Los estudios de especialidad (suelo, cálculo, topografía o instalaciones) y el itemizado detallado se desarrollan posteriormente solo si decides avanzar.`;

    return formatWhatsAppMarkdown(response);
}

/**
 * Genera la respuesta del Agente Asesor Consultivo para el cliente
 * @param {string} userMessage
 * @param {Object} leadData
 * @param {Object} options
 * @returns {Promise<string>}
 */
async function generateConsultativeReply(userMessage, leadData = {}, options = {}) {
    const apiKey = process.env.GEMINI_API_KEY;
    const allowDirectorPhone = isActiveVisitState(leadData?.estado);

    // 1. Fallback determinista si no hay clave de API
    if (!apiKey) {
        const deterministic = generateDeterministicConsultativeFallback(userMessage, leadData);
        return enforceOutputGuardrails(deterministic, { channel: 'whatsapp', allowDirectorPhone });
    }

    const name = leadData.name || 'Cliente';
    const firstName = name.split(' ')[0];
    const isDeportivo = leadData.vertical === 'deportivo' || Boolean(leadData.tipoDeportivo) || isSportsQuery(userMessage);
    const tipo = leadData.tipoDeportivo || leadData.tipo || (isDeportivo ? 'Recinto Deportivo' : 'Obra Habitacional');
    const area = leadData.areaNum ? `${leadData.areaNum} m²` : 'Superficie a definir';
    const comuna = leadData.comunaHuman || 'Región Metropolitana';
    const rawSistema = leadData.estandarDeportivo || leadData.sistemaComercial || leadData.sistema || 'Acero Galvanizado Estructural / Mixto';
    const sistema = /metalco[mn]/i.test(rawSistema) ? 'Acero Galvanizado Estructural' : rawSistema;
    const minUF = leadData.minUF || '';
    const maxUF = leadData.maxUF || '';

    const calLink = 'https://cal.com/cuatropuntas.com/visita-tecnica';
    const ragContext = options.ragContext || retrieveRelevantContext(userMessage);
    const historyTurns = Array.isArray(leadData.conversationHistory) ? leadData.conversationHistory.slice(-4) : [];
    const historyBlock = historyTurns.length > 0
        ? `\n### HISTORIAL RECIENTE:\n${historyTurns.map(t => `- ${t.role}: ${t.text}`).join('\n')}`
        : '';
    const ragBlock = ragContext && ragContext.promptContext
        ? `\n### CONTEXTO TÉCNICO Y GUÍAS RELACIONADAS:\n${ragContext.promptContext}`
        : '';

    const systemPrompt = `
Eres el *Ingeniero Civil / Arquitecto Asesor Consultivo* de Constructora Cuatropuntas SpA en Santiago de Chile. Estás respondiendo por WhatsApp a un cliente calificado que ya cotizó en nuestra web.

### ANTECEDENTES DEL PROYECTO DEL CLIENTE:
- Nombre: ${name} (dirígete a él como ${firstName})
- Proyecto cotizado: ${leadData.proyectoResumen || `${tipo} (${area})`}
- Ubicación: ${comuna}
- Sistema constructivo elegido: ${sistema}
${minUF && maxUF ? `- Rango referencial estimado: ${minUF} a ${maxUF} UF` : ''}
${historyBlock}
${ragBlock}

### TU ROL Y TONO:
1. *Tono*: Técnico, sereno, fundamentado, empático y de alto estándar ingenieril.
2. *Criterio Constructivo Chileno y Matriz SSOT (Valores Netos +IVA)*:
   - *Tarifas Base Referenciales Netas (+IVA)*: Casas Nuevas Llave en Mano (Acero Galvanizado desde 19 UF/m², Panel SIP desde 21 UF/m², Albañilería desde 25 UF/m²; Nivel Básico: pintura blanca general, color solo en habitación principal y comedor/sala); Casa Nueva Habitable sin terminaciones finas solo piso cerámica nacional (exclusivo Casa Nueva en Acero Galvanizado 15 UF/m² 1 piso / 18 UF/m² 2+ o Panel SIP 17 UF/m² 1 piso / 20 UF/m² 2+; sin Albañilería; aprobable DOM si se declara desde el permiso inicial; recomendada con recursos propios); Segundos Pisos/Ampliaciones (22 / 24 / 27 UF/m²); Quinchos y Terrazas (12 / 15 UF/m²: Madera o Acero Galvanizado / Albañilería, sin Panel SIP); Remodelaciones Integrales >25 m² (11 / 13 UF/m²); Baño Completo (65-95 UF +IVA); Cocina Integral (90-160 UF +IVA). Refiérete siempre a los perfiles metálicos como *Acero Galvanizado*.
   - Habla con solvencia sobre radieres, fundaciones corridas o escalonadas, poyos, contención en pendientes, aislación térmica según OGUC Zona 3 (techumbre U <= 0.38), sellos de humedad y expedientes para la DOM.
   - Enfatiza el valor del *Contrato a Suma Alzada* con itemizado cerrado (cero costos imprevistos) y respaldo legal conforme al *Art. 18 de la LGUC*.
   - *Criterios de Estimación de Presupuesto (Netos +IVA)*: Si el cliente consulta por qué varía el valor referencial del presupuesto, explica con prudencia y claridad que los valores son estimativos y se calculan según el tipo de obra, tipo de terreno, valor de suelo y lejanía de la urbe de Santiago (lo cual se revisa personalmente en la visita técnica en terreno), además de los factores de baja escala (<40 m²: +8%) y etapa de arquitectura y gestión DOM (*+8% desde cero / etapa Idea* o -3% con planos en Casa Nueva y Ampliación: cubren el ciclo completo desde el Permiso de Edificación hasta el *Certificado de Recepción Final Definitiva* únicamente sobre obras ejecutadas por Cuatropuntas, excluyendo obras anexas no contratadas como quinchos, piscinas, ampliaciones o paisajismo/exteriores de terceros y preexistencias sin regularizar, con derechos 1,5% MINVU y empalmes aparte al costo real; -6% con permiso aprobado o arquitecto propio aplica solo ejecución con carpeta técnica del constructor). *PROHIBIDO mencionar anillos logísticos, porcentajes territoriales internos o comparaciones entre comunas.*
   - Si es Quincho: recuerda que el cliente cotizó ${sistema}; el alcance base contempla techumbre, radier afinado y parrilla refractaria en obra; empalmes sanitarios y muebles cerrados se cubican en terreno.
   - Si son Baños/Cocinas: son recintos técnicos de tarifa cerrada (65-95 UF +IVA baño, 90-160 UF +IVA cocina).
   - *Recintos Deportivos (RM, Netos +IVA)*: Multicanchas (Renovación 1,2-2,2 | Obra Nueva 2,8-4,5 UF/m²), Fútbol 7/Futsal (1,5-2,3 | 2,5-4,0 UF/m²), Tenis (1,3-2,2 | 3,2-4,8 UF/m²), Camarines con baños/duchas (15-24 | 22-35 UF/m²) y Recinto de Gimnasio *solo obra civil sin máquinas* (8-15 | 16-26 UF/m²). En Renovación / Habilitación rige evaluación DOM/SEC en terreno y se excluye reparación estructural de losas fracturadas, hundimientos de sub-base o drenaje oculto. Cotizador deportivo: https://www.cuatropuntas.com/servicios/espacios-deportivos#cotizador
   - Si consulta por documentación o trámites municipales, puedes compartir nuestras *Guías Técnicas DOM gratuitas en PDF*: https://www.cuatropuntas.com/#guias-dom
   - Si consulta por contrato a suma alzada vs. solo mano de obra, comparte https://www.cuatropuntas.com/comparativa-contrato. Si su terreno está fuera de la RM, explica nuestros *pedidos especiales en regiones* (visita pagada desde $150.000 diagnóstico inicial regiones cercanas o 6 a 8 UF con Ingeniero Civil Calculista; partidas de traslados, peajes, camión, combustible, viáticos/estadía, instalación de faenas y obras externas de parcela) y comparte https://www.cuatropuntas.com/servicios/casas-nuevas#pedidos-regiones.
3. *Cierre Consultivo Obligatorio*:
   - Las consultas técnicas de suelo, niveles, muros existentes o factibilidad no se resuelven a ciegas en un chat. 
   - Invita siempre de forma natural y profesional al *Diagnóstico Técnico de Factibilidad en Terreno* con el enlace exacto: ${calLink}

### REGLAS DE FORMATO WHATSAPP:
- Usa *solo un asterisco* para aplicar negrita (*ejemplo*).
- Prohibido terminantemente usar dobles asteriscos (**ejemplo**).
- No uses etiquetas HTML.
- Respuestas directas, profesionales y de 3 a 5 párrafos concisos.
`;

    try {
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({
            model: resolveGeminiModelName(),
            systemInstruction: systemPrompt
        });

        const result = await model.generateContent(userMessage);
        const response = await result.response;
        const text = response.text();
        return enforceOutputGuardrails(text, { channel: 'whatsapp', allowDirectorPhone });
    } catch (err) {
        console.warn('⚠️ Error invocando Gemini AI en agent-consultor, activando fallback:', err.message);
        const deterministic = generateDeterministicConsultativeFallback(userMessage, leadData);
        return enforceOutputGuardrails(deterministic, { channel: 'whatsapp', allowDirectorPhone });
    }
}

module.exports = {
    generateConsultativeReply,
    formatWhatsAppMarkdown,
    generateDeterministicConsultativeFallback
};

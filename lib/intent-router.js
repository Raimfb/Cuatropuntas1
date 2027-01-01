/**
 * lib/intent-router.js
 *
 * Capa 7: Router Unificado de Intenciones y Orquestador Conversacional (SDR Setter vs Consultor).
 * - Corrige falsos positivos en clasificación de subsidios y consultas generales.
 * - Mantiene a los leads fríos (!hasQuoted) estrictamente en flujo SDR hacia #cotizador o #guias-dom,
 *   evitando derivar prematuramente a Cal.com aunque el lead esté en estado EN_CONVERSACION.
 * - Integra Mini-RAG local (Capa 2), Tool paramétrica segura (Capa 3), Guardrails & Caché (Capas 5-6)
 *   y Observabilidad JSON (Capa 8).
 */

const {
    GRACEFUL_PIVOT_REPLY,
    validateAgentInput,
    inspectOutputGuardrails,
    getCachedReply,
    setCachedReply
} = require('./agent-guardrails');
const {
    retrieveRelevantContext,
    executeParametricQuoteTool,
    resolveDestinationAndKnowledge,
    isSportsQuery,
    OUTSIDE_RM_REGEX,
    NO_LAND_REGEX,
    GUIAS_PORTAL_URL,
    COTIZADOR_URL,
    PRECIOS_URL,
    SUBSIDIO_URL,
    SUBSIDIO_CONTACTO_URL,
    PEDIDOS_REGIONES_URL,
    COTIZADOR_DEPORTIVO_URL
} = require('./knowledge-retriever');
const { logAgentEvent } = require('./agent-observability');
const { isActiveVisitState } = require('./leads-state');

function normalizeForRouting(text) {
    return String(text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

/**
 * Clasifica la intención del mensaje del usuario de forma determinista y sin falsos positivos.
 * @param {string} userMessage
 * @returns {'RESET_QA'|'GRACEFUL_PIVOT'|'ROUTE_3'|'ROUTE_1'|'FUERA_DE_RM_O_SIN_TERRENO'|'GUIA_DOM_LEAD_MAGNET'|'SALUDO_INICIAL'|'ROUTE_2'}
 */
function classifyIntent(userMessage) {
    const raw = String(userMessage || '').trim();
    const lower = raw.toLowerCase();
    const norm = normalizeForRouting(raw);

    if (!norm) return 'SALUDO_INICIAL';

    // 1. Comando QA / Reset
    if (lower === 'reset' || lower === '#reset') {
        return 'RESET_QA';
    }

    // 2. Graceful Pivot ante correos promocionales o campañas pasadas
    if (
        /(?:recibi|me\s+llego|me\s+enviaron|vi)\s+(?:un\s+)?(?:correo|email|mail)/i.test(norm) ||
        /correo\s+promocional|campana\s+pasada|promocion\s+pasada|descuento\s+(?:que\s+me\s+mandaron|por\s+correo)/i.test(norm)
    ) {
        return 'GRACEFUL_PIVOT';
    }

    // 3. Subsidios: distinguir postulación (ROUTE_3), adjudicado (ROUTE_1) y negación ("no tengo subsidio, particular")
    const isSubsidioKeyword = /\b(subsidio|serviu|minvu|ds1|ds49|libreta|postul)\b/.test(norm);
    const isAskingToApply =
        /(?:como|quiero|ayud\w*|donde|puedo)\s+(?:para\s+)?(?:postular|postulo|ganarme|obtener)\b/.test(norm) ||
        /\bpostulacion\b/.test(norm) ||
        /\bme\s+falta\s+la\s+libreta\b/.test(norm) ||
        /\bcomo\s+postul(?:o|ar)\b/.test(norm) ||
        /\bquiero\s+postular\b/.test(norm) ||
        /\bganarme\s+un\s+subsidio\b/.test(norm) ||
        /\bobtener\s+(?:un\s+)?subsidio\b/.test(norm);

    if (isAskingToApply && (isSubsidioKeyword || /\bcomo\s+postul(?:o|ar)\b/.test(norm))) {
        return 'ROUTE_3';
    }

    const deniesSubsidio =
        /\bno\s+tengo\s+subsidio\b/.test(norm) ||
        /\bsin\s+subsidio\b/.test(norm) ||
        /\bno\s+cuento\s+con\s+subsidio\b/.test(norm) ||
        /\bno\s+postulo\b/.test(norm);

    const hasAdjudicatedKeywords =
        !deniesSubsidio &&
        !isAskingToApply &&
        (/\b(subsidio|ds1|ds49)\b/.test(norm) ||
            /\b(subsidio\s+adjudicado|tengo\s+subsidio|me\s+gane\s+el\s+subsidio|gane\s+(?:un\s+)?subsidio)\b/.test(norm));

    if (hasAdjudicatedKeywords) {
        return 'ROUTE_1';
    }

    // 4. Descarte por ubicación fuera de RM o ausencia de terreno
    const isOutsideRM = OUTSIDE_RM_REGEX.test(norm);
    const hasNoLand = NO_LAND_REGEX.test(norm);

    if (isOutsideRM || hasNoLand) {
        return 'FUERA_DE_RM_O_SIN_TERRENO';
    }

    // 5. Lead Magnets / Guías DOM
    const asksForGuideOrDomDocs =
        (/\b(guia|checklist|requisitos|papeles|documentos|descargar|pdf|tramite|regulariz)\b/.test(norm) &&
            /\b(dom|permiso|edificacion|recepcion|municipal|carpeta)\b/.test(norm)) ||
        /\bguias-dom\b/.test(norm) ||
        /\bguia\s+pdf\b/.test(norm);

    if (asksForGuideOrDomDocs) {
        return 'GUIA_DOM_LEAD_MAGNET';
    }

    // 6. Saludo inicial puro (sin mención de proyecto)
    const hasProjectSignal = /\b(casa|piso|ampli|remodel|quincho|bano|cocina|m2|metros|precio|valor|uf|cotiz|acero|galvanizado|steel|metalco[mn]|sip|albanileria|construir|multicancha|cancha|futbol|futsal|tenis|camarin|gimnasio|deportiv)\b/.test(norm);
    if (!hasProjectSignal && (/^(?:hola|buenas(?:\s+tardes|\s+noches|\s+dias)?|buenos\s+dias|que\s+tal|saludos)[!.,\\\s]*$/i.test(norm) || norm === 'hola\\')) {
        return 'SALUDO_INICIAL';
    }

    // 7. Vertical Recintos Deportivos (evita caer en fallback Casa Nueva / habitacional)
    if (isSportsQuery(norm)) {
        return 'DEPORTIVO';
    }

    // 8. Proyecto Particular / Consulta General de Construcción
    return 'ROUTE_2';
}

/**
 * Construye respuesta SDR determinista (3 pasos) enriquecida con RAG y cálculo paramétrico.
 */
function buildDeterministicSdrReply({
    intent,
    userText,
    firstName = '',
    profileName = '',
    from = '',
    channel = 'whatsapp',
    ragContext = null,
    quoteResult = null
}) {
    const greetingName = firstName ? `, ${firstName}` : '';
    const nameQuery = profileName && from
        ? `?name=${encodeURIComponent(profileName)}&phone=${encodeURIComponent(from)}`
        : (from ? `?phone=${encodeURIComponent(from)}` : '');
    const subsidioLink = `https://www.cuatropuntas.com/subsidio-minvu-sitio-propio${nameQuery}`;

    if (intent === 'GRACEFUL_PIVOT') {
        return GRACEFUL_PIVOT_REPLY;
    }

    if (intent === 'ROUTE_3') {
        return `Comprendo${greetingName}. En Constructora Cuatropuntas *no gestionamos postulaciones iniciales al Serviu* ni actuamos como entidad patrocinante; ejecutamos obras habitacionales con subsidio DS1 o DS49 *ya adjudicado* y terreno propio en la Región Metropolitana.\n\nTe recomendamos revisar las fechas y requisitos vigentes en el portal oficial del MINVU. Si más adelante ya cuentas con tu certificado adjudicado, puedes evaluar tu proyecto aquí: ${COTIZADOR_URL}`;
    }

    if (intent === 'ROUTE_1') {
        const rawSub = `¡Excelente${greetingName}! En Cuatropuntas ejecutamos proyectos de *Construcción en Sitio Propio (DS1 y DS49)* únicamente cuando ya tienes *subsidio adjudicado vigente y terreno propio inscrito en la Región Metropolitana*.\n\nRevisa requisitos y detalles aquí: ${SUBSIDIO_URL}\nY completa tus antecedentes en el formulario correspondiente: ${subsidioLink.includes('?') ? subsidioLink : SUBSIDIO_CONTACTO_URL}`;
        return channel === 'web' ? rawSub.replace(/\*([^*]+)\*/g, '**$1**') : rawSub;
    }

    if (intent === 'FUERA_DE_RM_O_SIN_TERRENO') {
        const normUser = normalizeForRouting(userText);
        const hasNoLand = NO_LAND_REGEX.test(normUser);
        if (hasNoLand) {
            const rawNoLand = `Gracias por escribirnos${greetingName}. Actualmente ejecutamos proyectos para propietarios que ya cuentan con *terreno o vivienda disponible* para construir o intervenir.\n\nMientras defines tu terreno, puedes revisar nuestras referencias de valores y sistemas aquí: ${PRECIOS_URL}\nCuando ya cuentes con el sitio habilitado en la RM, calcula tu presupuesto preliminar en: ${COTIZADOR_URL}`;
            return channel === 'web' ? rawNoLand.replace(/\*([^*]+)\*/g, '**$1**') : rawNoLand;
        }
        const rawRegiones = `Gracias por escribirnos${greetingName}. Nuestra base operativa está en *Santiago (RM)*, pero evaluamos *pedidos especiales en regiones y parcelas fuera de la RM* (residencias a medida, viviendas en costa o pendiente y conjuntos de cabañas tipo tiny house), sujeto a factibilidad técnica y programación de obra.\n\n• *Primera visita técnica fuera de la RM (pagada):* desde *$150.000* diagnóstico inicial en regiones cercanas (ej. V y VI Región) o *6 a 8 UF* con Ingeniero Civil Calculista *(sin IVA con boleta de honorarios; +19% IVA con factura)*.\n• *Partidas logísticas del presupuesto a suma alzada:* traslados, peajes, camión, combustible, viáticos o estadía cuando no es viable ida y vuelta diaria, instalación de faenas y obras externas de parcela (fosa séptica SEREMI, empalmes APR/pozo y pendiente).\n\nRevisa propuestas referenciales y todo el detalle de costos aquí: ${PEDIDOS_REGIONES_URL}\n\nPara evaluar factibilidad directa por aquí, cuéntame: ¿en qué *región/comuna* está el terreno, cuántos *m² o unidades* buscas y si ya cuentas con *planos*?`;
        return channel === 'web' ? rawRegiones.replace(/\*([^*]+)\*/g, '**$1**') : rawRegiones;
    }

    if (intent === 'GUIA_DOM_LEAD_MAGNET') {
        const extraArticle = ragContext?.articles?.[0]
            ? `\n\nArtículo técnico relacionado: ${ragContext.articles[0].title} (${ragContext.articles[0].url})`
            : '';
        const rawDom = `Hola${greetingName}. Disponemos de 2 *Guías Técnicas DOM gratuitas en PDF*:\n• *Guía Práctica del Permiso de Edificación en la RM* (CIP, plazos legales, derechos MINVU y factibilidades en parcelas).\n• *Checklist de Recepción Final Definitiva DOM* (certificados SEC, carpeta de obra y errores que evitan rechazos).\n\nDescárgalas directamente aquí: ${GUIAS_PORTAL_URL}\nY cuando quieras dimensionar costos de diseño, cálculo, gestión DOM completa hasta Recepción Final Definitiva y obra a suma alzada, usa nuestro cotizador oficial: ${COTIZADOR_URL}${extraArticle}`;
        return channel === 'web' ? rawDom.replace(/\*([^*]+)\*/g, '**$1**') : rawDom;
    }

    if (intent === 'SALUDO_INICIAL') {
        const hello = firstName ? `¡Hola ${firstName}!` : '¡Hola!';
        const rawHello = `${hello} Bienvenido(a) a *Constructora Cuatropuntas*.\n\nConstruimos *100% in situ* y bajo contrato a suma alzada en la RM (valores referenciales netos +IVA):\n• *Casas Nuevas:* desde 19 UF/m² llave en mano (y *Casa Habitable* desde 15 UF/m²)\n• *Segundos Pisos y Ampliaciones:* desde 22 UF/m²\n• *Quinchos y Terrazas:* desde 12 UF/m²\n• *Remodelaciones:* desde 11 UF/m² (baños 65–95 UF · cocinas 90–160 UF)\n• *Espacios Deportivos:* desde 1,2 UF/m²\n• *Regiones / parcelas fuera de la RM:* evaluamos pedidos especiales\n\nCuéntame qué proyecto tienes en mente —o pregúntame por precios, materiales, permisos DOM, plazos o formas de pago— y te oriento al instante.\n\nCatálogo informativo: ${PRECIOS_URL}\nCotizador web oficial: ${COTIZADOR_URL}`;
        return channel === 'web' ? rawHello.replace(/\*([^*]+)\*/g, '**$1**') : rawHello;
    }

    if (intent === 'DEPORTIVO') {
        const normText = normalizeForRouting(userText);
        let paso1 = 'En nuestra vertical de *Recintos Deportivos (RM, valores netos +IVA)* ejecutamos *Obra Nueva* y *Renovación / Habilitación*: Multicanchas (1,2–2,2 | 2,8–4,5 UF/m²), Fútbol 7/Futsal (1,5–2,3 | 2,5–4,0 UF/m²), Tenis (1,3–2,2 | 3,2–4,8 UF/m²), Camarines con baños y duchas (15–24 | 22–35 UF/m²) y Recinto de Gimnasio solo obra civil sin máquinas (8–15 | 16–26 UF/m²).';
        if (quoteResult && quoteResult.calculated && quoteResult.vertical === 'deportivo') {
            const extraNote = quoteResult.notasAlcance && quoteResult.notasAlcance.length > 0
                ? ` ${quoteResult.notasAlcance[quoteResult.notasAlcance.length - 1]}`
                : '';
            paso1 = `Para una referencia preliminar deportiva de *${quoteResult.proyectoResumen}* en *${quoteResult.comunaHuman}*, el rango estimado parte entre *${quoteResult.minUF} y ${quoteResult.maxUF} UF netos (+IVA)*. ${quoteResult.notaTerritorial}${extraNote}`;
        } else if (/\bgimnasio\b/.test(normText)) {
            paso1 = 'Para *Recintos de Gimnasio* ejecutamos exclusivamente la obra civil y estructura en acero galvanizado/estructural + radier (Habilitación de galpón 8–15 UF/m² | Obra Nueva 16–26 UF/m² netos +IVA). *No incluye máquinas de musculación ni equipamiento deportivo móvil*, que van por cuenta del mandante.';
        } else if (/\bcamarin|vestuario\b/.test(normText)) {
            paso1 = 'Nuestros *Camarines con Baños y Duchas* se ejecutan como obra civil húmeda con red sanitaria intensiva, impermeabilización, agua caliente y tablero SEC TE1 desde *15–24 UF/m² +IVA* (Habilitación) o *22–35 UF/m² +IVA* (Obra Nueva), en estándar Funcional o Comercial.';
        } else if (/\brenov|repint|demarca|mantenc|cambio\s+de\s+carpeta|losa\s+existente\b/.test(normText)) {
            paso1 = 'En *Renovación / Habilitación* de canchas existentes los valores parten desde 1,2–2,2 UF/m² (Multicancha), 1,5–2,3 UF/m² (Fútbol 7/Futsal) y 1,3–2,2 UF/m² +IVA (Tenis). No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno.';
        }
        const paso2 = 'Para cerrar un presupuesto exacto a suma alzada necesitamos validar la modalidad (Obra Nueva o Renovación / Habilitación), superficie en m², estándar constructivo, comuna en la RM, adicionales compatibles (iluminación LED o malla alta en canchas) y permisos DOM/SEC.';
        const paso3 = `Cotiza directamente tu recinto y recibe la ficha técnica en PDF en nuestro cotizador deportivo oficial: ${COTIZADOR_DEPORTIVO_URL}`;
        const rawDeportivo = `${paso1}\n\n${paso2}\n\n${paso3}`;
        return channel === 'web'
            ? rawDeportivo.replace(/\*([^*]+)\*/g, '**$1**')
            : rawDeportivo;
    }

    // ROUTE_2: Vendedor Consultivo Informativo + Enrutamiento exacto a infoUrl y formulario específico
    const destination = ragContext?.destination || resolveDestinationAndKnowledge(userText);
    const targetQuoteUrl = (quoteResult && quoteResult.calculated && quoteResult.cotizadorUrl)
        ? quoteResult.cotizadorUrl
        : destination.quoteUrl;
    const targetInfoUrl = (quoteResult && quoteResult.calculated && quoteResult.infoUrl)
        ? quoteResult.infoUrl
        : destination.infoUrl;

    let paso1 = destination.factsSummary;
    if (quoteResult && quoteResult.calculated) {
        paso1 = `Para una referencia preliminar de *${quoteResult.proyectoResumen}* en *${quoteResult.comunaHuman}*, el rango estimado parte entre *${quoteResult.minUF} y ${quoteResult.maxUF} UF netos (+IVA)*. ${quoteResult.notaTerritorial}`;
    }

    const infoBlock = targetInfoUrl && targetInfoUrl !== targetQuoteUrl
        ? `\n\nMás información y detalle aquí: ${targetInfoUrl}`
        : '';

    const articleUrl = ragContext?.articles?.[0]?.url;
    const articleHint = articleUrl && articleUrl !== targetInfoUrl && articleUrl !== targetQuoteUrl
        ? `\nRecurso técnico relacionado: ${articleUrl}`
        : '';

    let closing = '';
    if (destination.topicId === 'pedidos_regiones' || !targetQuoteUrl) {
        closing = '\n\nPara evaluar factibilidad directa en regiones, cuéntame: ¿en qué *región/comuna* está el terreno, cuántos *m² o unidades* buscas y si ya cuentas con *planos*?';
    } else {
        const paso2 = 'Para cerrar un presupuesto exacto a suma alzada necesitamos validar metros cuadrados, sistema constructivo, comuna de la RM, condiciones del terreno y etapa de planimetría/DOM.';
        const paso3 = `Cotiza directamente en el formulario de tu proyecto para recibir tu Ficha Técnica en PDF al instante: ${targetQuoteUrl}`;
        closing = `\n\n${paso2}\n\n${paso3}`;
    }

    const raw = `${paso1}${infoBlock}${articleHint}${closing}`;
    return channel === 'web'
        ? raw.replace(/\*([^*]+)\*/g, '**$1**')
        : raw;
}

/**
 * Orquestador completo (Router + RAG + Tool + Caché + LLM + Guardrails + Observabilidad).
 */
async function routeAndGenerateReply({
    channel = 'whatsapp',
    userText = '',
    from = 'anon',
    profileName = '',
    firstName = '',
    leadData = null,
    generateLLM = null
} = {}) {
    const startMs = Date.now();
    const validation = validateAgentInput(userText, from);

    if (!validation.allowed) {
        logAgentEvent({
            channel,
            phoneOrId: from,
            intent: validation.reason,
            leadState: leadData?.estado || 'NEW',
            hasQuoted: Boolean(leadData?.hasQuoted),
            latencyMs: Date.now() - startMs,
            guardrailTriggered: [validation.reason],
            fallbackUsed: true
        });
        return {
            reply: validation.safeFallbackReply || GRACEFUL_PIVOT_REPLY,
            intent: validation.reason,
            blocked: true,
            statusCode: validation.statusCode || 200,
            hasQuoted: Boolean(leadData?.hasQuoted)
        };
    }

    const cleanInput = validation.sanitizedText;
    const intent = classifyIntent(cleanInput);
    const hasQuoted = Boolean(
        leadData && (
            leadData.hasQuoted === true ||
            (leadData.areaNum && Number(leadData.areaNum) > 0) ||
            leadData.minUF ||
            leadData.estado === 'COTIZADO'
        )
    );

    const ragContext = retrieveRelevantContext(cleanInput);
    const quoteResult = (!hasQuoted && (intent === 'ROUTE_2' || intent === 'DEPORTIVO' || intent === 'GUIA_DOM_LEAD_MAGNET'))
        ? executeParametricQuoteTool(cleanInput)
        : { calculated: false };

    let rawReply = '';
    let cacheHit = false;
    let fallbackUsed = false;
    let modelUsed = null;

    // 1. Lead ya cotizado -> Agente Consultor Post-Cotización (cierre Cal.com)
    if (hasQuoted && intent !== 'GRACEFUL_PIVOT' && intent !== 'RESET_QA') {
        const agentConsultor = require('./agent-consultor');
        rawReply = await agentConsultor.generateConsultativeReply(cleanInput, leadData, { ragContext });
        modelUsed = 'agent-consultor';
    } else if (intent === 'GRACEFUL_PIVOT' || intent === 'ROUTE_3' || intent === 'FUERA_DE_RM_O_SIN_TERRENO') {
        // 2. Rutas deterministas de estricto cumplimiento comercial (cero riesgo de alucinación)
        rawReply = buildDeterministicSdrReply({
            intent,
            userText: cleanInput,
            firstName,
            profileName,
            from,
            channel,
            ragContext,
            quoteResult
        });
        fallbackUsed = true;
    } else {
        // 3. Lead frío / Web Chat SDR: revisar caché LRU cuando no depende de personalización o cálculo específico
        const canUseCache = !firstName && !quoteResult.calculated && (!leadData || !leadData.conversationHistory?.length);
        const cached = canUseCache ? getCachedReply(channel, intent, cleanInput) : null;

        if (cached) {
            rawReply = cached;
            cacheHit = true;
        } else if (typeof generateLLM === 'function') {
            try {
                const llmRes = await generateLLM({
                    userText: cleanInput,
                    intent,
                    ragContext,
                    quoteResult,
                    leadData
                });
                if (llmRes && typeof llmRes === 'object') {
                    rawReply = llmRes.text || '';
                    modelUsed = llmRes.model || null;
                } else {
                    rawReply = String(llmRes || '');
                }
            } catch (err) {
                console.warn(`⚠️ [INTENT ROUTER] Falló LLM en canal ${channel}, activando SDR determinista:`, err.message);
            }
        }

        if (!rawReply) {
            rawReply = buildDeterministicSdrReply({
                intent,
                userText: cleanInput,
                firstName,
                profileName,
                from,
                channel,
                ragContext,
                quoteResult
            });
            fallbackUsed = true;
        } else if (canUseCache) {
            setCachedReply(channel, intent, cleanInput, rawReply);
        }
    }

    const guarded = inspectOutputGuardrails(rawReply, {
        channel,
        allowDirectorPhone: isActiveVisitState(leadData?.estado)
    });

    logAgentEvent({
        channel,
        phoneOrId: from,
        intent,
        leadState: leadData?.estado || 'NEW',
        hasQuoted,
        latencyMs: Date.now() - startMs,
        cacheHit,
        ragArticlesUsed: ragContext.articles.length,
        parametricQuoteUsed: Boolean(quoteResult.calculated),
        guardrailTriggered: guarded.triggered,
        fallbackUsed,
        model: modelUsed
    });

    return {
        reply: guarded.text,
        intent,
        blocked: false,
        statusCode: 200,
        hasQuoted,
        cacheHit,
        ragContext,
        quoteResult,
        guardrailTriggered: guarded.triggered
    };
}

module.exports = {
    classifyIntent,
    buildDeterministicSdrReply,
    routeAndGenerateReply,
    normalizeForRouting
};

/**
 * public/sports-quote-wizard.js
 *
 * Spec 042: Cotizador modular dedicado para la vertical de Recintos Deportivos.
 * Aislado del cotizador residencial (public/quote-wizard.js) y sincronizado 1:1
 * con lib/sports-quote-engine.js.
 */
(function (window, document) {
    'use strict';

    const COMUNAS_RM = [
        'Alhué', 'Buin', 'Calera de Tango', 'Cerrillos', 'Cerro Navia', 'Colina (Chicureo)',
        'Conchalí', 'Curacaví', 'El Bosque', 'El Monte', 'Estación Central', 'Huechuraba',
        'Independencia', 'Isla de Maipo', 'La Cisterna', 'La Florida', 'La Granja', 'La Pintana',
        'La Reina', 'Lampa (Batuco)', 'Las Condes', 'Lo Barnechea', 'Lo Espejo', 'Lo Prado',
        'Macul', 'Maipú', 'María Pinto', 'Melipilla', 'Ñuñoa', 'Padre Hurtado', 'Paine',
        'Pedro Aguirre Cerda', 'Peñaflor', 'Peñalolén', 'Pirque', 'Providencia', 'Pudahuel',
        'Puente Alto', 'Quilicura', 'Quinta Normal', 'Recoleta', 'Renca', 'San Bernardo',
        'San Joaquín', 'San José de Maipo', 'San Miguel', 'San Pedro', 'San Ramón',
        'Santiago Centro', 'Talagante', 'Tiltil', 'Vitacura', 'Otra comuna de la RM'
    ];

    const ATTRIBUTION_STORAGE_KEY = 'cuatropuntas_attribution';
    const ATTRIBUTION_KEYS = [
        'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'
    ];

    const SPORTS_CATALOG = {
        Multicancha: {
            label: 'Multicancha',
            minArea: 300,
            maxArea: 1200,
            defaultArea: 600,
            isCancha: true,
            defaultEstandar: 'Hormigon_Acrilico',
            areaHelpText: 'Referencia usual: 300 a 1.200 m² (multicancha escolar tipo ~540–600 m²).',
            estandares: [
                {
                    value: 'Hormigon_Acrilico',
                    label: 'Hormigón H-30 + Pintura Acrílica / Epóxica',
                    hintRenov: '1,2 – 1,8 UF/m² + IVA',
                    hintNueva: '2,8 – 3,8 UF/m² + IVA'
                },
                {
                    value: 'Asfalto_Deportivo',
                    label: 'Carpeta Asfáltica + Sellado Acrílico',
                    hintRenov: '1,6 – 2,2 UF/m² + IVA',
                    hintNueva: '3,4 – 4,5 UF/m² + IVA'
                }
            ]
        },
        Futbol7_Futsal: {
            label: 'Cancha de Fútbol 7 / Futsal',
            minArea: 600,
            maxArea: 2500,
            defaultArea: 900,
            isCancha: true,
            defaultEstandar: 'PastoSintetico_50mm',
            areaHelpText: 'Referencia usual: 600 a 2.500 m² (cancha futsal ~600–800 m², fútbol 7 ~900–1.500 m²).',
            estandares: [
                {
                    value: 'Carpeta_Futsal',
                    label: 'Radier Pulido + Revestimiento Acrílico / Modular',
                    hintRenov: '1,5 – 2,0 UF/m² + IVA',
                    hintNueva: '2,5 – 3,3 UF/m² + IVA'
                },
                {
                    value: 'PastoSintetico_50mm',
                    label: 'Pasto Sintético 50 mm + Caucho / Sílice',
                    hintRenov: '1,8 – 2,3 UF/m² + IVA',
                    hintNueva: '3,1 – 4,0 UF/m² + IVA'
                }
            ]
        },
        Tenis: {
            label: 'Cancha de Tenis',
            minArea: 500,
            maxArea: 900,
            defaultArea: 668,
            isCancha: true,
            defaultEstandar: 'Dura_Acrilica',
            areaHelpText: 'Referencia usual: 500 a 900 m² (medida oficial con sobreancho ~668 m²).',
            estandares: [
                {
                    value: 'Arcilla_Tenis',
                    label: 'Subbase + Ladrillo Molido / Maicillo',
                    hintRenov: '1,3 – 1,8 UF/m² + IVA',
                    hintNueva: '3,2 – 3,9 UF/m² + IVA'
                },
                {
                    value: 'Dura_Acrilica',
                    label: 'Radier / Asfalto + Acrílico Multicapa',
                    hintRenov: '1,5 – 2,0 UF/m² + IVA',
                    hintNueva: '3,6 – 4,4 UF/m² + IVA'
                },
                {
                    value: 'Pasto_Sintetico_Tenis',
                    label: 'Pasto Sintético Fibrilado / Monofilamento',
                    hintRenov: '1,7 – 2,2 UF/m² + IVA',
                    hintNueva: '3,9 – 4,8 UF/m² + IVA'
                }
            ]
        },
        Camarines: {
            label: 'Camarines con Baños y Duchas',
            minArea: 30,
            maxArea: 300,
            defaultArea: 60,
            isCancha: false,
            defaultEstandar: 'Funcional',
            areaHelpText: 'Referencia usual: 30 a 300 m² (módulo mínimo 30 m²).',
            estandares: [
                {
                    value: 'Funcional',
                    label: 'Funcional (Acero Galvanizado / Tabiquería RH / Cerámica estándar)',
                    hintRenov: '15 – 20 UF/m² + IVA',
                    hintNueva: '22 – 28 UF/m² + IVA'
                },
                {
                    value: 'Comercial',
                    label: 'Comercial (Albañilería / Hormigón, Porcelanato alto tráfico y Divisiones Fenólicas)',
                    hintRenov: '19 – 24 UF/m² + IVA',
                    hintNueva: '28 – 35 UF/m² + IVA'
                }
            ]
        },
        Recinto_Gimnasio: {
            label: 'Recinto de Gimnasio (Solo Obra Civil)',
            minArea: 100,
            maxArea: 1500,
            defaultArea: 250,
            isCancha: false,
            defaultEstandar: 'Basico_Estructura',
            areaHelpText: 'Referencia usual: 100 a 1.500 m² (solo edificio y obra civil; sin máquinas ni equipamiento).',
            estandares: [
                {
                    value: 'Basico_Estructura',
                    label: 'Básico Estructura (Estructura Acero + Zinc-alum + Radier)',
                    hintRenov: '8 – 12 UF/m² + IVA',
                    hintNueva: '16 – 21 UF/m² + IVA'
                },
                {
                    value: 'Intermedio_Aislado',
                    label: 'Intermedio Aislado (Acero + Panel Sándwich Térmico/Acústico + Radier)',
                    hintRenov: '11 – 15 UF/m² + IVA',
                    hintNueva: '21 – 26 UF/m² + IVA'
                }
            ]
        }
    };

    const MANDANTE_OPTIONS = [
        { value: 'Colegio', label: 'Colegio / Establecimiento Educacional' },
        { value: 'Condominio', label: 'Condominio / Comunidad (Ley 21.442)' },
        { value: 'Club_Inversionista', label: 'Club Deportivo / Inversionista' },
        { value: 'Empresa', label: 'Empresa / Institución Privada' },
        { value: 'Particular', label: 'Mandante Particular' }
    ];

    let _renderedAt = Date.now();
    let _startedTracked = false;

    function sanitizeAttrValue(val) {
        if (val === undefined || val === null) return '';
        return String(val)
            .replace(/[\r\n\t]+/g, ' ')
            .trim()
            .replace(/^[=+\-@]+/, '')
            .trim()
            .slice(0, 120);
    }

    function captureAttributionParams() {
        const stored = getStoredAttribution();
        try {
            const params = new URLSearchParams(window.location.search || '');
            let changed = false;
            ATTRIBUTION_KEYS.forEach((key) => {
                const raw = params.get(key);
                if (raw !== null && raw.trim() !== '') {
                    const clean = sanitizeAttrValue(raw);
                    if (clean) {
                        stored[key] = clean;
                        changed = true;
                    }
                }
            });
            if (changed || !window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY)) {
                window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(stored));
            }
        } catch (_) {}
        return stored;
    }

    function getStoredAttribution() {
        const result = {};
        try {
            const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
            if (!raw) return result;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                ATTRIBUTION_KEYS.forEach((key) => {
                    if (parsed[key]) {
                        const clean = sanitizeAttrValue(parsed[key]);
                        if (clean) result[key] = clean;
                    }
                });
            }
        } catch (_) {}
        return result;
    }

    function pushSportsDataLayer(eventName, detail = {}) {
        if (typeof window !== 'undefined' && Array.isArray(window.dataLayer)) {
            window.dataLayer.push(Object.assign({ event: eventName }, detail));
        }
    }

    function trackQuoteStartedOnce() {
        if (_startedTracked) return;
        _startedTracked = true;
        pushSportsDataLayer('quote_started', { vertical: 'deportivo' });
    }

    function formatChileanPhone(raw) {
        if (!raw) return '';
        let digits = String(raw).replace(/\D/g, '');
        if (digits.startsWith('569') && digits.length >= 11) {
            digits = digits.slice(2, 11);
        } else if (digits.startsWith('56') && digits.length === 11 && digits[2] === '9') {
            digits = digits.slice(2, 11);
        } else if (digits.length === 8 && !digits.startsWith('9')) {
            digits = '9' + digits;
        }
        if (digits.length === 9 && digits.startsWith('9')) {
            return '+56 9 ' + digits.slice(1, 5) + ' ' + digits.slice(5, 9);
        }
        return raw;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function renderWizardMarkup() {
        const comunasHtml = COMUNAS_RM
            .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
            .join('');
        const mandantesHtml = MANDANTE_OPTIONS
            .map((m) => `<option value="${m.value}">${escapeHtml(m.label)}</option>`)
            .join('');

        return `
            <div class="bg-white rounded-xl border border-brand-slate/[0.18] p-6 sm:p-8 shadow-sm">
                <div id="sqProgressWrap" class="mb-7">
                    <div class="flex items-center justify-between text-xs font-bold text-primary mb-2">
                        <span id="sqStepCounter">Paso 1 de 5 · Tipología y Modalidad</span>
                        <span class="text-brand-slate/[0.72]">Valores referenciales UF + IVA</span>
                    </div>
                    <div class="w-full h-2 bg-brand-slate/[0.10] rounded-full overflow-hidden">
                        <div id="sqProgressBar" class="h-full bg-secondary transition-all duration-300" style="width: 20%;"></div>
                    </div>
                </div>

                <form id="sqForm" novalidate>
                    <!-- Campos anti-bot ocultos -->
                    <div aria-hidden="true" style="position:absolute;left:-9999px;opacity:0;height:0;width:0;overflow:hidden;">
                        <label for="sqWebsiteUrl">Sitio web</label>
                        <input type="text" id="sqWebsiteUrl" name="website_url" tabindex="-1" autocomplete="off" value="">
                        <label for="sqHpCheck">Control</label>
                        <input type="text" id="sqHpCheck" name="_hp_check" tabindex="-1" autocomplete="off" value="">
                    </div>

                    <!-- STEP 1: Tipología y Modalidad -->
                    <div id="sqStep1" class="sq-step space-y-6">
                        <div>
                            <label for="sqTipoDeportivo" class="block text-sm font-bold text-primary mb-2">1. ¿Qué recinto deportivo necesitas construir o renovar?</label>
                            <select id="sqTipoDeportivo" name="tipoDeportivo" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black font-medium focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                                <option value="Multicancha">Multicancha (300–1.200 m²)</option>
                                <option value="Futbol7_Futsal">Cancha de Fútbol 7 / Futsal (600–2.500 m²)</option>
                                <option value="Tenis">Cancha de Tenis (500–900 m²)</option>
                                <option value="Camarines">Camarines con Baños y Duchas (30–300 m²)</option>
                                <option value="Recinto_Gimnasio">Recinto de Gimnasio — Solo Obra Civil (100–1.500 m²)</option>
                            </select>
                        </div>

                        <div>
                            <span class="block text-sm font-bold text-primary mb-2">2. Modalidad de Obra (Dos Caminos)</span>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <label class="sq-alcance-card cursor-pointer flex items-start gap-3 p-4 rounded-lg border-2 border-secondary bg-secondary/[0.12]">
                                    <input type="radio" id="sqAlcanceNueva" name="alcanceObra" value="ObraNueva" class="mt-1 text-secondary focus:ring-secondary" checked>
                                    <span class="text-xs sm:text-sm text-brand-black leading-snug">
                                        <strong class="block font-bold text-primary">Obra Nueva Llave en Mano</strong>
                                        Desde terreno natural: movimiento de tierras, base/fundaciones, estructura y permisos DOM/SEC.
                                    </span>
                                </label>
                                <label class="sq-alcance-card cursor-pointer flex items-start gap-3 p-4 rounded-lg border border-brand-slate/[0.22] bg-white hover:border-secondary">
                                    <input type="radio" id="sqAlcanceRenov" name="alcanceObra" value="RenovacionExistente" class="mt-1 text-secondary focus:ring-secondary">
                                    <span class="text-xs sm:text-sm text-brand-black leading-snug">
                                        <strong class="block font-bold text-primary">Renovación / Habilitación</strong>
                                        Sobre losa, galpón o camarín existente: nueva carpeta, pintura deportiva, demarcación o terminaciones.
                                    </span>
                                </label>
                            </div>
                        </div>

                        <div id="sqGimnasioNotice" class="hidden p-3.5 rounded-md bg-secondary/[0.12] border border-secondary/[0.40] text-xs text-primary leading-relaxed">
                            <strong>Exclusión en Gimnasios:</strong> El presupuesto cubre exclusivamente el recinto y obra civil completa (fundaciones, radier, estructura metálica y cerramientos). Máquinas y equipamiento fitness son provistos por el mandante.
                        </div>

                        <div id="sqRenovNotice" class="hidden p-3.5 rounded-md bg-brand-slate/[0.05] border border-brand-slate/[0.20] text-xs text-primary leading-relaxed">
                            <strong>Alcance en Renovación / Habilitación:</strong> No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno.
                        </div>

                        <div class="flex justify-end pt-2">
                            <button type="button" data-sq-next="2" class="px-6 py-3 bg-secondary text-brand-black font-bold rounded-md hover:bg-secondary/85 transition">
                                Siguiente: Estándar Constructivo &rarr;
                            </button>
                        </div>
                    </div>

                    <!-- STEP 2: Estándar / Superficie -->
                    <div id="sqStep2" class="sq-step hidden space-y-6">
                        <div>
                            <label for="sqEstandar" class="block text-sm font-bold text-primary mb-2">3. Selecciona la superficie o estándar constructivo</label>
                            <select id="sqEstandar" name="estandarDeportivo" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black font-medium focus:border-secondary focus:ring-1 focus:ring-secondary outline-none"></select>
                            <p id="sqEstandarHint" class="mt-2 text-xs font-semibold text-primary bg-brand-slate/[0.04] px-3 py-2 rounded border border-brand-slate/[0.12]"></p>
                        </div>

                        <div class="flex justify-between pt-2">
                            <button type="button" data-sq-prev="1" class="px-5 py-3 border border-brand-slate/[0.25] text-primary font-bold rounded-md hover:bg-brand-slate/[0.04] transition">&larr; Anterior</button>
                            <button type="button" data-sq-next="3" class="px-6 py-3 bg-secondary text-brand-black font-bold rounded-md hover:bg-secondary/85 transition">Siguiente: Superficie y Adicionales &rarr;</button>
                        </div>
                    </div>

                    <!-- STEP 3: Superficie m² + Adicionales compatibles -->
                    <div id="sqStep3" class="sq-step hidden space-y-6">
                        <div>
                            <label for="sqArea" class="block text-sm font-bold text-primary mb-2">4. Superficie estimada del proyecto (m²)</label>
                            <input type="number" id="sqArea" name="area" min="300" max="1200" step="1" placeholder="Ej: 600" required class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black font-semibold focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                            <p id="sqAreaRangeHint" class="mt-2 text-xs text-brand-slate/[0.75]"></p>
                            <p id="sqAreaError" class="hidden mt-2 text-xs font-bold text-red-600"></p>
                        </div>

                        <div id="sqAdicionalesCanchaContainer" class="space-y-3 pt-1">
                            <span class="block text-sm font-bold text-primary">Adicionales compatibles con cancha (opcional)</span>
                            <label class="cursor-pointer flex items-start gap-3 p-3.5 rounded-md border border-brand-slate/[0.18] bg-white hover:border-secondary">
                                <input type="checkbox" id="sqIluminacionLed" name="iluminacionLed" class="mt-1 rounded text-secondary focus:ring-secondary">
                                <span class="text-xs sm:text-sm text-brand-black">
                                    <strong class="block text-primary">Iluminación LED Nocturna + Proyecto Eléctrico SEC TE1</strong>
                                    Postes, proyectores LED deportivos y tablero certificado (+50 a +130 UF según potencia).
                                </span>
                            </label>
                            <label class="cursor-pointer flex items-start gap-3 p-3.5 rounded-md border border-brand-slate/[0.18] bg-white hover:border-secondary">
                                <input type="checkbox" id="sqCierreAlto" name="cierreAlto" class="mt-1 rounded text-secondary focus:ring-secondary">
                                <span class="text-xs sm:text-sm text-brand-black">
                                    <strong class="block text-primary">Cierre Perimetral Reforzado / Malla Alta (4 a 6 m)</strong>
                                    Estructura galvanizada con malla reforzada antipérdida de balones (+45 a +120 UF).
                                </span>
                            </label>
                        </div>

                        <div id="sqTerrenoComplejoContainer" class="space-y-2 pt-1">
                            <span class="block text-sm font-bold text-primary">Condición de terreno en Obra Nueva (opcional)</span>
                            <label class="cursor-pointer flex items-start gap-3 p-3.5 rounded-md border border-brand-slate/[0.18] bg-white hover:border-secondary">
                                <input type="checkbox" id="sqTerrenoComplejo" name="terrenoComplejo" class="mt-1 rounded text-secondary focus:ring-secondary">
                                <span class="text-xs sm:text-sm text-brand-black">
                                    <strong class="block text-primary">Terreno con pendiente o movimiento de tierras complejo</strong>
                                    Requiere excavación mayor, nivelación de plataforma o mejoramiento de sub-base previo.
                                </span>
                            </label>
                        </div>

                        <div class="flex justify-between pt-2">
                            <button type="button" data-sq-prev="2" class="px-5 py-3 border border-brand-slate/[0.25] text-primary font-bold rounded-md hover:bg-brand-slate/[0.04] transition">&larr; Anterior</button>
                            <button type="button" data-sq-next="4" class="px-6 py-3 bg-secondary text-brand-black font-bold rounded-md hover:bg-secondary/85 transition">Siguiente: Comuna y Permisos &rarr;</button>
                        </div>
                    </div>

                    <!-- STEP 4: Comuna RM, Permisos DOM/SEC y Mandante -->
                    <div id="sqStep4" class="sq-step hidden space-y-5">
                        <div>
                            <label for="sqComuna" class="block text-sm font-bold text-primary mb-2">5. Comuna del proyecto (Región Metropolitana)</label>
                            <select id="sqComuna" name="comuna" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                                ${comunasHtml}
                            </select>
                        </div>

                        <div>
                            <label for="sqPermisos" class="block text-sm font-bold text-primary mb-2">6. Estado de arquitectura y permisos DOM / SEC</label>
                            <select id="sqPermisos" name="permisos" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none"></select>
                        </div>

                        <div>
                            <label for="sqMandante" class="block text-sm font-bold text-primary mb-2">7. Tipo de mandante o institución</label>
                            <select id="sqMandante" name="mandante" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                                ${mandantesHtml}
                            </select>
                        </div>

                        <div class="flex justify-between pt-2">
                            <button type="button" data-sq-prev="3" class="px-5 py-3 border border-brand-slate/[0.25] text-primary font-bold rounded-md hover:bg-brand-slate/[0.04] transition">&larr; Anterior</button>
                            <button type="button" data-sq-next="5" class="px-6 py-3 bg-secondary text-brand-black font-bold rounded-md hover:bg-secondary/85 transition">Siguiente: Contacto y Ficha PDF &rarr;</button>
                        </div>
                    </div>

                    <!-- STEP 5: Datos de Contacto y Envío -->
                    <div id="sqStep5" class="sq-step hidden space-y-4">
                        <h3 class="text-lg font-bold text-primary">¿A quién enviamos la cotización referencial en PDF?</h3>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label for="sqNombre" class="block text-sm font-semibold text-primary mb-1">Nombre y Apellido <span class="text-red-600">*</span></label>
                                <input type="text" id="sqNombre" name="nombre" required placeholder="Ej: Carlos Muñoz" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                            </div>
                            <div>
                                <label for="sqInstitucion" class="block text-sm font-semibold text-primary mb-1">Institución / Condominio / Empresa <span class="text-brand-slate/[0.65] font-normal">(opcional)</span></label>
                                <input type="text" id="sqInstitucion" name="institucion" maxlength="120" placeholder="Ej: Colegio o Comunidad Los Robles" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label for="sqEmail" class="block text-sm font-semibold text-primary mb-1">Correo Electrónico <span class="text-red-600">*</span></label>
                                <input type="email" id="sqEmail" name="email" required placeholder="carlos@institucion.cl" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                            </div>
                            <div>
                                <label for="sqTelefono" class="block text-sm font-semibold text-primary mb-1">Teléfono Móvil (+56 9) <span class="text-red-600">*</span></label>
                                <input type="tel" id="sqTelefono" name="telefono" required placeholder="+56 9 1234 5678" class="w-full px-4 py-3 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black focus:border-secondary focus:ring-1 focus:ring-secondary outline-none">
                            </div>
                        </div>

                        <div>
                            <label for="sqNotas" class="block text-sm font-semibold text-primary mb-1">Observaciones técnicas del recinto <span class="text-brand-slate/[0.65] font-normal">(opcional)</span></label>
                            <textarea id="sqNotas" name="notas" rows="2" maxlength="1000" placeholder="Ej: Multicancha 30x18 m en patio central, acceso camión por portón oriente, o estado actual del radier." class="w-full px-4 py-2.5 rounded-md border border-brand-slate/[0.25] bg-white text-brand-black text-sm focus:border-secondary focus:ring-1 focus:ring-secondary outline-none"></textarea>
                        </div>

                        <div>
                            <span class="block text-sm font-semibold text-primary mb-2">¿Deseas coordinar una Visita Técnica en Terreno?</span>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <label class="cursor-pointer flex items-start gap-2.5 p-3 rounded-md border border-brand-slate/[0.20] bg-white">
                                    <input type="radio" id="sqVisitaNo" name="sqSolicitaVisita" value="no" class="mt-1 text-secondary focus:ring-secondary" checked>
                                    <span class="text-xs text-brand-black leading-snug">
                                        <strong class="block text-primary">Solo estimación referencial</strong>
                                        Recibe el PDF con rango y exclusiones en tu correo.
                                    </span>
                                </label>
                                <label class="cursor-pointer flex items-start gap-2.5 p-3 rounded-md border border-brand-slate/[0.20] bg-white">
                                    <input type="radio" id="sqVisitaSi" name="sqSolicitaVisita" value="si" class="mt-1 text-secondary focus:ring-secondary">
                                    <span class="text-xs text-brand-black leading-snug">
                                        <strong class="block text-primary">Sí, quiero Visita Técnica</strong>
                                        Prioriza agenda de evaluación de suelo/losa en RM.
                                    </span>
                                </label>
                            </div>
                        </div>

                        <p class="text-xs text-brand-slate/[0.78] leading-relaxed">
                            Al solicitar tu presupuesto, aceptas el tratamiento de tus datos para coordinar el contacto técnico conforme a nuestra <a href="/privacidad" target="_blank" rel="noopener noreferrer" class="text-primary underline font-semibold hover:text-secondary">Política de Privacidad</a>.
                        </p>

                        <p id="sqStatus" class="hidden text-sm font-bold text-center text-red-600"></p>

                        <div class="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2">
                            <button type="button" data-sq-prev="4" class="w-full sm:w-auto px-5 py-3 border border-brand-slate/[0.25] text-primary font-bold rounded-md hover:bg-brand-slate/[0.04] transition order-2 sm:order-1">&larr; Anterior</button>
                            <button type="submit" id="sqSubmitBtn" class="w-full sm:w-auto px-7 py-3.5 bg-secondary text-brand-black font-bold rounded-md hover:bg-secondary/85 transition shadow-sm order-1 sm:order-2">
                                Calcular y Enviar Cotización &rarr;
                            </button>
                        </div>
                    </div>

                    <!-- STEP SUCCESS: Resultado 1:1 y Agenda Cal.com -->
                    <div id="sqStepSuccess" class="sq-step hidden text-left space-y-5">
                        <div class="bg-primary text-white rounded-lg p-6">
                            <div class="text-xs font-bold uppercase tracking-wider text-secondary mb-1">Estimación Referencial Emitida (Neto + IVA)</div>
                            <div id="sqResultRange" class="text-2xl sm:text-3xl font-bold text-white mb-1">—</div>
                            <div id="sqResultUnit" class="text-xs text-white/[0.72]">—</div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-brand-slate/[0.04] p-4 rounded-lg border border-brand-slate/[0.14]">
                            <div><strong class="text-primary block">Tipología:</strong> <span id="sqSuccessTipo" class="text-brand-black">—</span></div>
                            <div><strong class="text-primary block">Modalidad:</strong> <span id="sqSuccessAlcanceLabel" class="text-brand-black">—</span></div>
                            <div class="sm:col-span-2"><strong class="text-primary block">Estándar seleccionado:</strong> <span id="sqSuccessEstandar" class="text-brand-black">—</span></div>
                        </div>

                        <div class="text-xs space-y-2 leading-relaxed">
                            <p class="text-brand-black"><strong class="text-primary">Alcance base incluido:</strong> <span id="sqSuccessAlcance">—</span></p>
                            <div class="p-3 rounded bg-secondary/[0.10] border border-secondary/[0.35] text-primary">
                                <strong class="block mb-1">Exclusiones y notas del presupuesto:</strong>
                                <ul id="sqSuccessExclusiones" class="list-disc pl-4 space-y-1"></ul>
                                <p id="sqSuccessNotaPermisos" class="mt-2 text-brand-slate/[0.85]"></p>
                            </div>
                        </div>

                        <div class="p-5 rounded-lg bg-brand-black text-white text-center space-y-3">
                            <p class="text-sm font-bold text-white">Revisa tu correo: ya enviamos esta ficha técnica en PDF.</p>
                            <p class="text-xs text-white/[0.72]">Para pasar a presupuesto a suma alzada, agenda tu visita técnica de factibilidad en la RM:</p>
                            <div class="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                                <a id="sqCalendarBtnLink"
                                   href="https://cal.com/cuatropuntas.com/visita-tecnica"
                                   target="_blank"
                                   rel="noopener noreferrer"
                                   data-track-calcom="deportivo"
                                   class="inline-flex items-center justify-center px-6 py-3 bg-secondary text-brand-black font-bold rounded-md hover:bg-secondary/85 transition text-sm">
                                    Agendar Visita Técnica (Cal.com) &rarr;
                                </a>
                                <button type="button" id="sqResetBtn" class="inline-flex items-center justify-center px-5 py-3 bg-primary text-white border border-white/20 font-semibold rounded-md hover:bg-white/10 transition text-sm">
                                    Nueva Cotización
                                </button>
                            </div>
                        </div>
                    </div>
                </form>
            </div>
        `;
    }

    function getSelectedAlcance() {
        const checked = document.querySelector('input[name="alcanceObra"]:checked');
        return checked ? checked.value : 'ObraNueva';
    }

    function setSelectedAlcance(alcanceVal) {
        const nueva = document.getElementById('sqAlcanceNueva');
        const renov = document.getElementById('sqAlcanceRenov');
        if (!nueva || !renov) return;
        if (alcanceVal === 'RenovacionExistente') {
            renov.checked = true;
            nueva.checked = false;
        } else {
            nueva.checked = true;
            renov.checked = false;
        }
        syncAlcanceCardStyles();
    }

    function syncAlcanceCardStyles() {
        const alcance = getSelectedAlcance();
        document.querySelectorAll('.sq-alcance-card').forEach((card) => {
            const input = card.querySelector('input[type="radio"]');
            if (input && input.value === alcance) {
                card.classList.add('border-2', 'border-secondary', 'bg-secondary/[0.12]');
                card.classList.remove('border', 'border-brand-slate/[0.22]', 'bg-white');
            } else {
                card.classList.remove('border-2', 'border-secondary', 'bg-secondary/[0.12]');
                card.classList.add('border', 'border-brand-slate/[0.22]', 'bg-white');
            }
        });
    }

    function syncWizardDynamicFields() {
        const tipoSelect = document.getElementById('sqTipoDeportivo');
        if (!tipoSelect) return;
        const tipo = tipoSelect.value;
        const cfg = SPORTS_CATALOG[tipo] || SPORTS_CATALOG.Multicancha;
        const alcance = getSelectedAlcance();

        const gimNotice = document.getElementById('sqGimnasioNotice');
        if (gimNotice) {
            gimNotice.classList.toggle('hidden', tipo !== 'Recinto_Gimnasio');
        }
        const renovNotice = document.getElementById('sqRenovNotice');
        if (renovNotice) {
            renovNotice.classList.toggle('hidden', alcance !== 'RenovacionExistente');
        }

        const estandarSelect = document.getElementById('sqEstandar');
        if (estandarSelect) {
            const prev = estandarSelect.value;
            estandarSelect.innerHTML = cfg.estandares
                .map((est) => `<option value="${est.value}">${escapeHtml(est.label)}</option>`)
                .join('');
            const stillValid = cfg.estandares.some((e) => e.value === prev);
            estandarSelect.value = stillValid ? prev : cfg.defaultEstandar;
            updateEstandarHint();
        }

        const areaInput = document.getElementById('sqArea');
        const areaHint = document.getElementById('sqAreaRangeHint');
        if (areaInput) {
            areaInput.min = String(cfg.minArea);
            areaInput.max = String(cfg.maxArea);
            areaInput.placeholder = `Ej: ${cfg.defaultArea}`;
            const curArea = Number(areaInput.value);
            if (!areaInput.value || !Number.isFinite(curArea) || curArea < cfg.minArea || curArea > cfg.maxArea) {
                areaInput.value = String(cfg.defaultArea);
            }
        }
        if (areaHint) {
            areaHint.textContent = `Rango permitido para ${cfg.label}: ${cfg.minArea} a ${cfg.maxArea} m². ${cfg.areaHelpText}`;
        }

        const canchasBox = document.getElementById('sqAdicionalesCanchaContainer');
        const ledCheck = document.getElementById('sqIluminacionLed');
        const cierreCheck = document.getElementById('sqCierreAlto');
        if (canchasBox) {
            if (cfg.isCancha) {
                canchasBox.classList.remove('hidden');
            } else {
                canchasBox.classList.add('hidden');
                if (ledCheck) ledCheck.checked = false;
                if (cierreCheck) cierreCheck.checked = false;
            }
        }

        const terrenoBox = document.getElementById('sqTerrenoComplejoContainer');
        const terrenoCheck = document.getElementById('sqTerrenoComplejo');
        if (terrenoBox) {
            if (alcance === 'ObraNueva') {
                terrenoBox.classList.remove('hidden');
            } else {
                terrenoBox.classList.add('hidden');
                if (terrenoCheck) terrenoCheck.checked = false;
            }
        }

        const permisosSelect = document.getElementById('sqPermisos');
        if (permisosSelect) {
            const curPerm = permisosSelect.value || 'Idea';
            const opts = alcance === 'RenovacionExistente'
                ? [
                    { value: 'Idea', label: 'Sin planos / Evaluación técnica DOM y SEC en terreno' },
                    { value: 'Planos', label: 'Planos existentes del recinto' },
                    { value: 'ArquitectoPropio', label: 'Con arquitecto patrocinante propio' },
                    { value: 'PermisoAprobado', label: 'Permiso o carpeta previa disponible' }
                ]
                : [
                    { value: 'Idea', label: 'Proyecto desde cero (Diseño, cálculo y gestión DOM/SEC)' },
                    { value: 'Planos', label: 'Planos listos (Cálculo estructural y gestión DOM/SEC)' },
                    { value: 'ArquitectoPropio', label: 'Arquitecto propio a cargo de la DOM (Solo ejecución)' },
                    { value: 'PermisoAprobado', label: 'Permiso de Edificación DOM aprobado (Solo ejecución)' }
                ];
            permisosSelect.innerHTML = opts
                .map((o) => `<option value="${o.value}">${escapeHtml(o.label)}</option>`)
                .join('');
            permisosSelect.value = opts.some((o) => o.value === curPerm) ? curPerm : 'Idea';
        }
    }

    function updateEstandarHint() {
        const tipo = document.getElementById('sqTipoDeportivo')?.value || 'Multicancha';
        const estVal = document.getElementById('sqEstandar')?.value;
        const cfg = SPORTS_CATALOG[tipo] || SPORTS_CATALOG.Multicancha;
        const estObj = cfg.estandares.find((e) => e.value === estVal) || cfg.estandares[0];
        const alcance = getSelectedAlcance();
        const hintEl = document.getElementById('sqEstandarHint');
        if (hintEl && estObj) {
            const rate = alcance === 'RenovacionExistente' ? estObj.hintRenov : estObj.hintNueva;
            const modText = alcance === 'RenovacionExistente' ? 'Renovación / Habilitación' : 'Obra Nueva Llave en Mano';
            hintEl.textContent = `Tarifa referencial (${modText}): ${rate}`;
        }
    }

    function validateAreaInput() {
        const tipo = document.getElementById('sqTipoDeportivo')?.value || 'Multicancha';
        const cfg = SPORTS_CATALOG[tipo] || SPORTS_CATALOG.Multicancha;
        const areaInput = document.getElementById('sqArea');
        const errEl = document.getElementById('sqAreaError');
        const area = Number(areaInput ? areaInput.value : NaN);
        const valid = Number.isFinite(area) && area >= cfg.minArea && area <= cfg.maxArea;

        if (errEl) {
            if (!valid) {
                errEl.textContent = `Ingresa una superficie válida entre ${cfg.minArea} y ${cfg.maxArea} m² para ${cfg.label}.`;
                errEl.classList.remove('hidden');
            } else {
                errEl.textContent = '';
                errEl.classList.add('hidden');
            }
        }
        return valid;
    }

    function showStep(stepNumber) {
        const stepTitles = {
            1: 'Paso 1 de 5 · Tipología y Modalidad',
            2: 'Paso 2 de 5 · Estándar Constructivo',
            3: 'Paso 3 de 5 · Superficie y Adicionales',
            4: 'Paso 4 de 5 · Comuna y Permisos DOM/SEC',
            5: 'Paso 5 de 5 · Datos de Contacto y Ficha PDF'
        };
        document.querySelectorAll('.sq-step').forEach((el) => el.classList.add('hidden'));
        const target = document.getElementById(`sqStep${stepNumber}`);
        if (target) target.classList.remove('hidden');

        const counter = document.getElementById('sqStepCounter');
        const bar = document.getElementById('sqProgressBar');
        const progressWrap = document.getElementById('sqProgressWrap');

        if (stepNumber === 'Success') {
            if (progressWrap) progressWrap.classList.add('hidden');
        } else {
            if (progressWrap) progressWrap.classList.remove('hidden');
            if (counter && stepTitles[stepNumber]) counter.textContent = stepTitles[stepNumber];
            if (bar) bar.style.width = `${Number(stepNumber) * 20}%`;
        }
    }

    function populateSuccessView(data, payload) {
        const rangeEl = document.getElementById('sqResultRange');
        const unitEl = document.getElementById('sqResultUnit');
        const tipoEl = document.getElementById('sqSuccessTipo');
        const alcLabelEl = document.getElementById('sqSuccessAlcanceLabel');
        const estEl = document.getElementById('sqSuccessEstandar');
        const alcEl = document.getElementById('sqSuccessAlcance');
        const exclEl = document.getElementById('sqSuccessExclusiones');
        const notaEl = document.getElementById('sqSuccessNotaPermisos');
        const calLink = document.getElementById('sqCalendarBtnLink');

        if (rangeEl) rangeEl.textContent = `${data.minUF} a ${data.maxUF} UF netos (+IVA)`;
        if (unitEl) unitEl.textContent = `Referencia equivalente: ${data.ufM2Min} – ${data.ufM2Max} UF/m² (${payload.area} m²)`;
        if (tipoEl) tipoEl.textContent = `${data.tipoComercial} (${payload.area} m²)`;
        if (alcLabelEl) {
            alcLabelEl.textContent = data.alcanceObra === 'RenovacionExistente'
                ? 'Renovación / Habilitación'
                : 'Obra Nueva Llave en Mano';
        }
        if (estEl) estEl.textContent = data.estandarComercial || payload.estandarDeportivo;
        if (alcEl) alcEl.textContent = data.alcanceResumen || '';
        if (exclEl) {
            const exclList = Array.isArray(data.exclusiones) ? data.exclusiones : [];
            exclEl.innerHTML = exclList.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
        }
        if (notaEl) notaEl.textContent = data.notaPermisos || '';

        if (calLink) {
            let href = (data.calendarUrl && String(data.calendarUrl).trim()) || 'https://cal.com/cuatropuntas.com/visita-tecnica';
            if (payload.solicitaVisita) {
                try {
                    const parsed = new URL(href);
                    if (payload.nombre) parsed.searchParams.set('name', payload.nombre);
                    if (payload.email) parsed.searchParams.set('email', payload.email);
                    href = parsed.toString();
                } catch (_) {}
            }
            calLink.href = href;
        }

        showStep('Success');
    }

    async function handleSubmit(e) {
        e.preventDefault();
        const status = document.getElementById('sqStatus');
        const submitBtn = document.getElementById('sqSubmitBtn');

        const nombreEl = document.getElementById('sqNombre');
        const emailEl = document.getElementById('sqEmail');
        const telEl = document.getElementById('sqTelefono');

        const showFormError = (msg, focusEl) => {
            if (status) {
                status.textContent = msg;
                status.classList.remove('hidden');
            }
            if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
        };

        if (!validateAreaInput()) {
            showStep(3);
            showFormError('Revisa la superficie ingresada antes de enviar.', document.getElementById('sqArea'));
            return;
        }

        const nombre = (nombreEl?.value || '').trim();
        const email = (emailEl?.value || '').trim();
        const telefono = (telEl?.value || '').trim();

        if (!nombre || /\d/.test(nombre)) {
            showFormError('Ingresa un nombre y apellido válido de contacto (solo letras).', nombreEl);
            return;
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showFormError('Ingresa un correo electrónico válido.', emailEl);
            return;
        }
        if (!telefono) {
            showFormError('Ingresa un teléfono móvil chileno (+56 9).', telEl);
            return;
        }

        if (status) {
            status.textContent = '';
            status.classList.add('hidden');
        }
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Calculando y enviando...';
        }

        const tipoDeportivo = document.getElementById('sqTipoDeportivo')?.value || 'Multicancha';
        const cfg = SPORTS_CATALOG[tipoDeportivo] || SPORTS_CATALOG.Multicancha;
        const alcanceObra = getSelectedAlcance();

        const payload = Object.assign({
            vertical: 'deportivo',
            tipoDeportivo,
            estandarDeportivo: document.getElementById('sqEstandar')?.value || cfg.defaultEstandar,
            alcanceObra,
            area: parseFloat(document.getElementById('sqArea')?.value || '0'),
            comuna: document.getElementById('sqComuna')?.value || 'Santiago Centro',
            permisos: document.getElementById('sqPermisos')?.value || 'Idea',
            mandante: document.getElementById('sqMandante')?.value || 'Particular',
            iluminacionLed: cfg.isCancha ? Boolean(document.getElementById('sqIluminacionLed')?.checked) : false,
            cierreAlto: cfg.isCancha ? Boolean(document.getElementById('sqCierreAlto')?.checked) : false,
            terrenoComplejo: alcanceObra === 'ObraNueva' ? Boolean(document.getElementById('sqTerrenoComplejo')?.checked) : false,
            nombre,
            institucion: sanitizeAttrValue(document.getElementById('sqInstitucion')?.value || ''),
            email,
            telefono,
            notas: (document.getElementById('sqNotas')?.value || '').trim().slice(0, 1000),
            solicitaVisita: Boolean(document.getElementById('sqVisitaSi')?.checked),
            website_url: document.getElementById('sqWebsiteUrl')?.value || '',
            _hp_check: document.getElementById('sqHpCheck')?.value || '',
            _ts: _renderedAt,
            _token: btoa(Math.floor(_renderedAt / 1000) + '_cuatropuntas_human')
        }, getStoredAttribution());

        try {
            let response;
            try {
                response = await fetch('/api/quote', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            } catch (fetchErr) {
                if (window.location && window.location.protocol === 'file:') {
                    window.__lastSportsQuotePayload = payload;
                    response = {
                        ok: true,
                        json: async () => ({
                            success: true,
                            vertical: 'deportivo',
                            calendarUrl: 'https://cal.com/cuatropuntas.com/visita-tecnica',
                            ufMin: Math.round(payload.area * 2.8),
                            ufMax: Math.round(payload.area * 3.8),
                            minUF: String(Math.round(payload.area * 2.8)),
                            maxUF: String(Math.round(payload.area * 3.8)),
                            ufM2Min: 2.8,
                            ufM2Max: 3.8,
                            alcanceObra: payload.alcanceObra,
                            tipoComercial: cfg.label,
                            estandarComercial: (cfg.estandares.find((x) => x.value === payload.estandarDeportivo) || cfg.estandares[0]).label,
                            alcanceResumen: 'Estimación referencial generada en vista previa local.',
                            exclusiones: payload.alcanceObra === 'RenovacionExistente'
                                ? ['No incluye reparación estructural de losas fracturadas, hundimientos de sub-base ni problemas de drenaje ocultos, sujetos a verificación en visita técnica en terreno.']
                                : ['Derechos municipales y empalmes definitivos de mayor capacidad se cotizan al costo real tras factibilidad en terreno.'],
                            notaPermisos: 'Referencia sujeta a visita técnica en la RM.'
                        })
                    };
                } else {
                    throw fetchErr;
                }
            }

            const data = await response.json();
            if (!response.ok || !data || data.error) {
                throw new Error((data && data.error) || 'No pudimos procesar tu cotización deportiva.');
            }

            pushSportsDataLayer('quote_submitted', {
                vertical: 'deportivo',
                tipo: payload.tipoDeportivo,
                uf_min: data.ufMin || 0,
                uf_max: data.ufMax || 0,
                mandante: payload.mandante
            });

            populateSuccessView(data, payload);
        } catch (err) {
            showFormError(err.message || 'Ocurrió un error al enviar la solicitud.', null);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Calcular y Enviar Cotización \u2192';
            }
        }
    }

    function seleccionarDeportivo(tipoDeportivo, alcanceObra) {
        const tipoSelect = document.getElementById('sqTipoDeportivo');
        if (tipoSelect && SPORTS_CATALOG[tipoDeportivo]) {
            tipoSelect.value = tipoDeportivo;
        }
        if (alcanceObra === 'ObraNueva' || alcanceObra === 'RenovacionExistente') {
            setSelectedAlcance(alcanceObra);
        }
        syncWizardDynamicFields();
        showStep(1);
        trackQuoteStartedOnce();
        const section = document.getElementById('cotizador') || document.getElementById('contacto');
        if (section && typeof section.scrollIntoView === 'function') {
            section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    function bindTrackers() {
        document.addEventListener('click', (ev) => {
            const waLink = ev.target && ev.target.closest ? ev.target.closest('[data-track-wa]') : null;
            if (waLink) {
                pushSportsDataLayer('whatsapp_click', {
                    vertical: waLink.getAttribute('data-track-wa') || 'deportivo',
                    origen_pagina: window.location.pathname || '/servicios/espacios-deportivos'
                });
                return;
            }
            const calLink = ev.target && ev.target.closest ? ev.target.closest('[data-track-calcom]') : null;
            if (calLink) {
                pushSportsDataLayer('calcom_click', {
                    vertical: calLink.getAttribute('data-track-calcom') || 'deportivo'
                });
            }
        });
    }

    function initSportsQuoteWizard() {
        _renderedAt = Date.now();
        captureAttributionParams();
        bindTrackers();

        const container = document.getElementById('sports-quote-wizard-container');
        if (!container) return;

        container.innerHTML = renderWizardMarkup();
        syncAlcanceCardStyles();
        syncWizardDynamicFields();
        showStep(1);

        const form = document.getElementById('sqForm');
        const tipoSelect = document.getElementById('sqTipoDeportivo');
        const estandarSelect = document.getElementById('sqEstandar');
        const areaInput = document.getElementById('sqArea');
        const telInput = document.getElementById('sqTelefono');
        const resetBtn = document.getElementById('sqResetBtn');

        if (tipoSelect) {
            tipoSelect.addEventListener('change', () => {
                trackQuoteStartedOnce();
                syncWizardDynamicFields();
            });
        }
        document.querySelectorAll('input[name="alcanceObra"]').forEach((radio) => {
            radio.addEventListener('change', () => {
                trackQuoteStartedOnce();
                syncAlcanceCardStyles();
                syncWizardDynamicFields();
            });
        });
        if (estandarSelect) {
            estandarSelect.addEventListener('change', updateEstandarHint);
        }
        if (areaInput) {
            areaInput.addEventListener('input', validateAreaInput);
        }
        if (telInput) {
            telInput.addEventListener('blur', function () {
                this.value = formatChileanPhone(this.value);
            });
        }

        container.querySelectorAll('[data-sq-next]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = Number(btn.getAttribute('data-sq-next'));
                trackQuoteStartedOnce();
                if (next === 4 && !validateAreaInput()) {
                    return;
                }
                showStep(next);
            });
        });
        container.querySelectorAll('[data-sq-prev]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const prev = Number(btn.getAttribute('data-sq-prev'));
                showStep(prev);
            });
        });

        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                if (form) form.reset();
                _renderedAt = Date.now();
                syncAlcanceCardStyles();
                syncWizardDynamicFields();
                showStep(1);
            });
        }

        if (form) {
            form.addEventListener('submit', handleSubmit);
        }
    }

    window.seleccionarDeportivo = seleccionarDeportivo;
    window.SportsQuoteWizard = {
        init: initSportsQuoteWizard,
        selectProyecto: seleccionarDeportivo,
        getAttribution: getStoredAttribution,
        SPORTS_CATALOG
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSportsQuoteWizard);
    } else {
        initSportsQuoteWizard();
    }
})(window, document);

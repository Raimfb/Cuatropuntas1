function initializeServicesDropdowns() {
    const menus = document.querySelectorAll('div[role="menu"]');

    if (!menus.length) return;

    const style = document.createElement('style');
    style.textContent = `
        .services-dropdown-menu {
            display: none !important;
            width: 16rem;
        }
        .services-dropdown:hover > .services-dropdown-menu,
        .services-dropdown:focus-within > .services-dropdown-menu {
            display: block !important;
        }
    `;
    document.head.appendChild(style);

    menus.forEach(menu => {
        menu.classList.add('services-dropdown-menu');
        if (menu.parentElement) menu.parentElement.classList.add('services-dropdown');
    });
}

function toggleServicesMenu() {
    const menu = document.getElementById('mobileServicesMenu');
    const button = document.getElementById('mobileServicesToggle');

    if (!menu || !button) return;

    const isOpen = menu.classList.toggle('hidden') === false;
    button.setAttribute('aria-expanded', String(isOpen));
}

function initializeContextualWhatsAppFloat() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const rawPath = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '/';
    if (rawPath.includes('subsidio-minvu-sitio-propio')) return;

    const normalizedPath = rawPath.replace(/\/+$/, '') || '/';
    const routes = [
        {
            match: (p) => p === '/servicios/quinchos' || p.endsWith('/servicios/quinchos.html'),
            message: 'Hola Cuatropuntas, quiero evaluar la construcción de un quincho o terraza en mi patio.'
        },
        {
            match: (p) => p === '/servicios/segundos-pisos' || p.endsWith('/servicios/segundos-pisos.html'),
            message: 'Hola Cuatropuntas, quiero evaluar una ampliación o segundo piso en mi casa.'
        },
        {
            match: (p) => p === '/servicios/remodelaciones' || p.endsWith('/servicios/remodelaciones.html'),
            message: 'Hola Cuatropuntas, quiero evaluar una remodelación en mi casa (baño, cocina o integral).'
        },
        {
            match: (p) => p === '/servicios/casas-nuevas' || p.endsWith('/servicios/casas-nuevas.html'),
            message: 'Hola Cuatropuntas, quiero evaluar la construcción de una casa nueva llave en mano en mi terreno.'
        },
        {
            match: (p) => p === '/servicios/espacios-deportivos' || p.endsWith('/servicios/espacios-deportivos.html'),
            message: 'Hola Cuatropuntas, quiero evaluar un proyecto de recinto deportivo (multicancha, cancha, camarines o gimnasio) en la RM.'
        },
        {
            match: (p) => p === '/' || p === '/index.html' || p.endsWith('/public/index.html'),
            message: 'Hola Cuatropuntas, quiero evaluar un proyecto de construcción en la Región Metropolitana.'
        }
    ];

    const matchedRoute = routes.find((r) => r.match(normalizedPath));
    if (!matchedRoute) return;

    const floatBtn = document.querySelector('a[data-whatsapp-float="true"]') ||
        document.querySelector('a.fixed[href*="wa.me/56927384075"]');
    if (!floatBtn) return;

    floatBtn.setAttribute('href', 'https://wa.me/56927384075?text=' + encodeURIComponent(matchedRoute.message));
    if (!floatBtn.getAttribute('aria-label') || floatBtn.getAttribute('aria-label') === 'Cotizar por WhatsApp') {
        floatBtn.setAttribute('aria-label', 'Evaluar mi proyecto por WhatsApp');
    }

    if (!document.getElementById('cuatropuntas-wa-float-styles')) {
        const style = document.createElement('style');
        style.id = 'cuatropuntas-wa-float-styles';
        style.textContent = `
            .wa-float-btn {
                width: 3.5rem;
                height: 3.5rem;
                padding: 0;
                background-color: #0E1A24;
                color: #00B4F0;
                border: 2px solid #00B4F0;
                border-radius: 9999px;
                text-decoration: none;
            }
            .wa-float-btn:hover {
                background-color: #05080B;
            }
            .wa-float-label {
                display: none;
            }
            @media (min-width: 640px) {
                .wa-float-btn {
                    width: auto !important;
                    height: 3.25rem !important;
                    padding: 0 1.125rem 0 0.875rem !important;
                    gap: 0.625rem !important;
                }
                .wa-float-label {
                    display: inline !important;
                    color: #FFFFFF !important;
                    font-size: 0.8125rem !important;
                    font-weight: 600 !important;
                    line-height: 1 !important;
                    white-space: nowrap !important;
                }
            }
        `;
        document.head.appendChild(style);
    }
}

initializeServicesDropdowns();
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeContextualWhatsAppFloat);
} else {
    initializeContextualWhatsAppFloat();
}

function toggleMobileMenu() {
    const menu = document.getElementById('mobileMenu');
    const hamburger = document.getElementById('hamburgerIcon');
    const close = document.getElementById('closeIcon');

    if (!menu || !hamburger || !close) return;

    const isOpening = menu.classList.contains('hidden');
    menu.classList.toggle('hidden');
    hamburger.classList.toggle('hidden');
    close.classList.toggle('hidden');

    if (!isOpening) {
        const servicesMenu = document.getElementById('mobileServicesMenu');
        const servicesButton = document.getElementById('mobileServicesToggle');

        if (servicesMenu && servicesButton) {
            servicesMenu.classList.add('hidden');
            servicesButton.setAttribute('aria-expanded', 'false');
        }
    }
}

function toggleFaq(button) {
    if (!button) return;
    const content = button.nextElementSibling;
    const arrow = button.querySelector('.faq-arrow');
    const isOpen = content && content.style.maxHeight && content.style.maxHeight !== '0px';

    document.querySelectorAll('.faq-content').forEach(el => {
        el.style.maxHeight = '0px';
    });
    document.querySelectorAll('.faq-arrow').forEach(el => {
        el.style.transform = 'rotate(0deg)';
    });

    if (!isOpen && content) {
        content.style.maxHeight = content.scrollHeight + 'px';
        if (arrow) arrow.style.transform = 'rotate(180deg)';
    }
}


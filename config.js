var getApiUrl = () => {
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'http://localhost:5000';
  }
  return 'https://beautyinbalance.onrender.com';
};

var GLOBAL_API_URL = getApiUrl();
var BASE_URL = GLOBAL_API_URL + '/api';

window.GLOBAL_API_URL = GLOBAL_API_URL;
window.BASE_URL = BASE_URL;

console.log(`[Config v25] API Endpoint: ${BASE_URL}`);

// Mobile Sidebar Tab Logic
function switchMobileTab(tab) {
    const menuTab = document.getElementById('m-tab-menu');
    const catTab = document.getElementById('m-tab-categories');
    const btnMenu = document.getElementById('m-tab-btn-menu');
    const btnCat = document.getElementById('m-tab-btn-categories');
    
    if (tab === 'menu') {
        menuTab.style.display = 'block';
        catTab.style.display = 'none';
        btnMenu.classList.add('active');
        btnCat.classList.remove('active');
    } else {
        menuTab.style.display = 'none';
        catTab.style.display = 'block';
        btnMenu.classList.remove('active');
        btnCat.classList.add('active');
    }
}

function submitMobileSearch() {
    const q = document.getElementById('m-sidebar-search-input').value;
    if (q) {
        window.location.href = 'shop.html?search=' + encodeURIComponent(q);
    }
}

// Dynamic Theme Colors sync with admin settings
(function() {
    function applyBibThemeColors(colors) {
        if (!colors) return;
        if (colors.buttonColor) {
            document.documentElement.style.setProperty('--btn-theme-color', colors.buttonColor);
        }
        if (colors.buttonHoverColor) {
            document.documentElement.style.setProperty('--btn-theme-hover', colors.buttonHoverColor);
        }
        if (colors.badgeColor) {
            document.documentElement.style.setProperty('--badge-theme-color', colors.badgeColor);
        }

        let style = document.getElementById('bib-dynamic-theme-style');
        if (!style) {
            style = document.createElement('style');
            style.id = 'bib-dynamic-theme-style';
            document.head.appendChild(style);
        }
        let css = '';
        if (colors.buttonColor) {
            css += `
                :root { 
                    --btn-theme-color: ${colors.buttonColor} !important; 
                    --gold: ${colors.buttonColor} !important; 
                }
                .hap-card .btn-buy-animated,
                .btn-buy-animated,
                .btn-dark,
                .btn-hero,
                .hap-footer .btn-dark,
                .look-bundle-btn,
                .product-add-to-cart,
                #add-to-cart-btn,
                .buy-now-btn,
                .product-page-buy-btn,
                .lux-add-btn,
                .rec-add-btn,
                .hi-buy-btn,
                .fp-buy-it-now-btn,
                .btn-hero-light,
                .btn-place-order,
                .btn-pay-now,
                #btn-master-submit,
                .btn-checkout,
                .shop-card-btn,
                .offer-add-cart-btn,
                .offer-buy-btn {
                    background: ${colors.buttonColor} !important;
                    border-color: ${colors.buttonColor} !important;
                    color: #fff !important;
                }
            `;
        }
        
        // Hover and Active (Click) states
        const hoverColor = colors.buttonHoverColor || (colors.buttonColor ? colors.buttonColor : null);
        if (hoverColor) {
            css += `
                :root { --btn-theme-hover: ${hoverColor} !important; }
                .hap-card .btn-buy-animated:hover,
                .btn-buy-animated:hover,
                .btn-dark:hover,
                .btn-hero:hover,
                .hap-footer .btn-dark:hover,
                .btn-dark:active,
                .btn-hero:active,
                .lux-add-btn:hover,
                .rec-add-btn:hover,
                .look-bundle-btn:hover,
                .btn-place-order:hover,
                .btn-pay-now:hover,
                #btn-master-submit:hover,
                .product-add-to-cart:hover,
                .buy-now-btn:hover,
                .product-page-buy-btn:hover,
                .product-page-buy-btn:active,
                .hi-buy-btn:hover,
                .fp-buy-it-now-btn:hover,
                .btn-checkout:hover,
                .btn-hero-light:hover,
                .hap-card .btn-buy-animated:active,
                .btn-buy-animated:active,
                .lux-add-btn:active,
                .rec-add-btn:active,
                .look-bundle-btn:active,
                .btn-place-order:active,
                .btn-pay-now:active,
                #btn-master-submit:active,
                .shop-card-btn:hover,
                .shop-card-btn:active,
                .offer-add-cart-btn:hover,
                .offer-buy-btn:hover,
                .offer-add-cart-btn:active,
                .offer-buy-btn:active {
                    background: ${hoverColor} !important;
                    border-color: ${hoverColor} !important;
                    color: #fff !important;
                    opacity: 1 !important;
                }
            `;
        }

        if (colors.badgeColor) {
            css += `
                :root { --badge-theme-color: ${colors.badgeColor} !important; }
                body:not(.bib-xmas-season) .hap-discount-badge,
                body:not(.bib-xmas-season) .fp-discount-badge,
                body:not(.bib-xmas-season) .rec-discount-badge,
                body:not(.bib-xmas-season) .discount-badge,
                body:not(.bib-xmas-season) .offer-badge,
                body:not(.bib-xmas-season) .shop-discount-pill,
                body:not(.bib-xmas-season) .p-price-tag .discount-pill,
                body:not(.bib-xmas-season) .td-deal-triangle::before,
                body:not(.bib-xmas-season) .product-badges .hap-discount-badge,
                body:not(.bib-xmas-season) .product-badges .fp-discount-badge,
                body:not(.bib-xmas-season) .product-badges .rec-discount-badge {
                    background: ${colors.badgeColor} !important;
                    background-image: none !important;
                    color: #ffffff !important;
                    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2) !important;
                }
            `;
        }
        style.innerHTML = css;
    }

    try {
        const cached = localStorage.getItem('bib_theme_colors');
        if (cached) {
            applyBibThemeColors(JSON.parse(cached));
        }
    } catch(e) {}

    const BASE = (typeof BASE_URL !== 'undefined') ? BASE_URL : (window.location.hostname === 'localhost' ? 'http://localhost:5000/api' : 'https://beautyinbalance.onrender.com/api');

    Promise.all([
        fetch(BASE + '/settings/buttonColor?cb=' + Date.now()).then(r => r.json()).catch(() => null),
        fetch(BASE + '/settings/buttonHoverColor?cb=' + Date.now()).then(r => r.json()).catch(() => null),
        fetch(BASE + '/settings/badgeColor?cb=' + Date.now()).then(r => r.json()).catch(() => null)
    ]).then(([d1, d2, d3]) => {
        const colors = {
            buttonColor: (d1 && d1.value) ? d1.value : null,
            buttonHoverColor: (d2 && d2.value) ? d2.value : null,
            badgeColor: (d3 && d3.value) ? d3.value : null
        };
        if (colors.buttonColor || colors.buttonHoverColor || colors.badgeColor) {
            try { localStorage.setItem('bib_theme_colors', JSON.stringify(colors)); } catch(e) {}
            applyBibThemeColors(colors);
        }
    }).catch(() => {});
})();

// Global Flash Sale & Offers Visibility Controller
(function() {
    var FLASH_SALE_CACHE_KEY = 'bib_active_sale';
    var expiryTimer = null;
    var inflightPromise = null;

    function isAdminPage() {
        try {
            return /(?:^|\/)admin(?:\.html)?$/i.test(window.location.pathname || '');
        } catch (e) {
            return false;
        }
    }

    function isOfferHref(href) {
        if (!href) return false;
        var clean = String(href).trim();
        return /(?:^|\/)offers(?:\.html)?(?:[?#]|$)/i.test(clean);
    }

    window.isBibFlashSaleActive = function(sale) {
        if (!sale || typeof sale !== 'object') return false;
        if (sale.enabled === false) return false;
        if (!sale.endDate) return false;
        var endMs = new Date(sale.endDate).getTime();
        if (isNaN(endMs) || Date.now() > endMs) return false;
        return Array.isArray(sale.productIds) && sale.productIds.length > 0;
    };

    window.getBibCachedFlashSale = function() {
        try {
            var raw = localStorage.getItem(FLASH_SALE_CACHE_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (window.isBibFlashSaleActive(parsed)) return parsed;
            localStorage.removeItem(FLASH_SALE_CACHE_KEY);
        } catch (e) {}
        return null;
    };

    function scheduleExpiryCheck(sale) {
        if (expiryTimer) {
            clearTimeout(expiryTimer);
            expiryTimer = null;
        }
        if (!window.isBibFlashSaleActive(sale)) return;
        var remaining = new Date(sale.endDate).getTime() - Date.now();
        if (remaining <= 0) {
            try { localStorage.removeItem(FLASH_SALE_CACHE_KEY); } catch (e) {}
            window.syncBibOffersVisibility(null);
            return;
        }
        var delay = Math.min(remaining + 250, 2147483647);
        expiryTimer = setTimeout(function() {
            if (window.isBibFlashSaleActive(sale)) {
                scheduleExpiryCheck(sale);
            } else {
                try { localStorage.removeItem(FLASH_SALE_CACHE_KEY); } catch (e) {}
                window.syncBibOffersVisibility(null);
            }
        }, delay);
    }

    function applyOfferDomState(isActive) {
        if (!document.body) return;
        var items = document.querySelectorAll('.nav-offer-item');
        items.forEach(function(el) {
            el.style.display = '';
        });

        var anchors = document.querySelectorAll('.nav-main a, .m-sidebar-list a, .footer-col a');
        anchors.forEach(function(a) {
            if (!isOfferHref(a.getAttribute('href'))) return;
            var host = a.closest('li') || a;
            host.style.display = '';
        });

        if (!isActive) {
            var sticky = document.getElementById('sticky-timer-widget');
            if (sticky) sticky.style.display = 'none';
            var modal = document.getElementById('flash-sale-modal-overlay');
            if (modal) modal.style.display = 'none';
        }

        var ctaBtn = document.getElementById('td-cta-btn');
        if (ctaBtn) {
            if (!ctaBtn.dataset.origHref) {
                var currentHref = ctaBtn.getAttribute('href') || '';
                ctaBtn.dataset.origHref = currentHref || 'offers.html';
            }
            ctaBtn.setAttribute('href', ctaBtn.dataset.origHref || 'offers.html');
        }
    }

    window.syncBibOffersVisibility = function(sale) {
        var isActive = window.isBibFlashSaleActive(sale);
        window.activeFlashSale = isActive ? sale : null;

        if (isAdminPage()) {
            return isActive;
        }

        document.documentElement.classList.toggle('bib-offers-active', isActive);
        scheduleExpiryCheck(isActive ? sale : null);
        applyOfferDomState(isActive);

        try {
            window.dispatchEvent(new CustomEvent('bib:flash-sale-updated', {
                detail: { active: isActive, sale: isActive ? sale : null }
            }));
        } catch (e) {}

        return isActive;
    };

    window.fetchBibFlashSale = function(forceRefresh) {
        if (inflightPromise && !forceRefresh) {
            return inflightPromise;
        }

        var req = (async function() {
            try {
                var res = await fetch(BASE_URL + '/settings/flash_sale?t=' + Date.now(), { cache: 'no-store' });
                if (res.ok) {
                    var data = await res.json();
                    var rawSale = (data && data.value) ? data.value : null;
                    if (window.isBibFlashSaleActive(rawSale)) {
                        try { localStorage.setItem(FLASH_SALE_CACHE_KEY, JSON.stringify(rawSale)); } catch (e) {}
                        window.syncBibOffersVisibility(rawSale);
                        return { ok: true, active: true, sale: rawSale, rawSale: rawSale };
                    }
                    try { localStorage.removeItem(FLASH_SALE_CACHE_KEY); } catch (e) {}
                    window.syncBibOffersVisibility(null);
                    return { ok: true, active: false, sale: null, rawSale: rawSale };
                }
            } catch (e) {}

            var cached = window.getBibCachedFlashSale();
            window.syncBibOffersVisibility(cached);
            return { ok: false, active: !!cached, sale: cached, rawSale: null };
        })();

        inflightPromise = req;
        req.finally(function() {
            if (inflightPromise === req) inflightPromise = null;
        });
        return req;
    };

    if (!isAdminPage()) {
        var initialCached = window.getBibCachedFlashSale();
        window.syncBibOffersVisibility(initialCached);
        document.addEventListener('DOMContentLoaded', function() {
            window.syncBibOffersVisibility(window.activeFlashSale || window.getBibCachedFlashSale());
        });
        window.fetchBibFlashSale(false);
    }
})();

// ============================================================================
// ⚡ EARLY LIVE PRICING, DISCOUNT & SHIPPING SYNC (RUNS IN <head>)
// Eliminates stale discount flicker by fetching ~15KB live DB pricing before UI renders
// ============================================================================
(function() {
    var inflightLivePrices = null;

    window.BIB_LIVE_PRICES_READY = false;
    window.__bibLivePricesList = null;
    window.__bibLivePricesById = new Map();
    window.__bibLivePricesByName = new Map();

    // Hide static SSR price/discount tags on homepage until live DB prices sync (~150ms)
    if (!isAdminRoute() && typeof document !== 'undefined' && document.head) {
        var antiFlashStyle = document.createElement('style');
        antiFlashStyle.id = 'bib-live-price-antiflash';
        antiFlashStyle.textContent =
            'html:not(.bib-live-prices-ready) #hap-grid .product-badges,' +
            'html:not(.bib-live-prices-ready) #hap-grid .hap-card-price,' +
            'html:not(.bib-live-prices-ready) #hap-grid .koko-installment,' +
            'html:not(.bib-live-prices-ready) #featured-track .product-badges,' +
            'html:not(.bib-live-prices-ready) #featured-track .fp-price-row,' +
            'html:not(.bib-live-prices-ready) #featured-track .koko-installment {' +
            '  visibility: hidden !important;' +
            '}';
        document.head.appendChild(antiFlashStyle);
        setTimeout(function() {
            if (document.documentElement) document.documentElement.classList.add('bib-live-prices-ready');
        }, 5000);
    }

    function isAdminRoute() {
        try {
            return /(?:^|\/)admin(?:\.html)?$/i.test(window.location.pathname || '');
        } catch (e) {
            return false;
        }
    }

    window.indexBibLivePrices = function(productsList) {
        if (!Array.isArray(productsList)) return;
        var byId = new Map();
        var byName = new Map();
        for (var i = 0; i < productsList.length; i++) {
            var p = productsList[i];
            if (!p) continue;
            var mongoId = String(p._id || '').trim().toLowerCase();
            var customId = String(p.id || '').trim().toLowerCase();
            var prodName = String(p.name || '').trim().toLowerCase();
            if (mongoId) byId.set(mongoId, p);
            if (customId) byId.set(customId, p);
            if (prodName) byName.set(prodName, p);
        }
        window.__bibLivePricesList = productsList;
        window.__bibLivePricesById = byId;
        window.__bibLivePricesByName = byName;
        window.BIB_LIVE_PRICES_READY = true;
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.classList.add('bib-live-prices-ready');
        }
    };

    window.findBibLivePriceRecord = function(item) {
        if (!item || !window.BIB_LIVE_PRICES_READY) return null;
        var byId = window.__bibLivePricesById;
        var byName = window.__bibLivePricesByName;
        if (byId && byId.size > 0) {
            var rawIds = [item.productId, item.id, item._id];
            for (var i = 0; i < rawIds.length; i++) {
                if (!rawIds[i]) continue;
                var s = String(rawIds[i]).trim().toLowerCase();
                if (!s) continue;
                if (byId.has(s)) return byId.get(s);
                if (s.indexOf('__var__') !== -1) {
                    var base = s.split('__var__')[0];
                    if (base && byId.has(base)) return byId.get(base);
                }
            }
        }
        if (byName && byName.size > 0) {
            var baseName = String(item.baseName || '').trim().toLowerCase();
            if (baseName && byName.has(baseName)) return byName.get(baseName);
            var fullName = String(item.name || '').trim().toLowerCase();
            if (fullName && byName.has(fullName)) return byName.get(fullName);
            if (fullName) {
                var stripped = fullName.replace(/\s*\([^)]*\)\s*$/, '').trim();
                if (stripped && byName.has(stripped)) return byName.get(stripped);
            }
        }
        return null;
    };

    window.applyBibLivePricesPayload = function(payload) {
        if (!payload || !Array.isArray(payload.products)) return false;

        window.indexBibLivePrices(payload.products);

        if (payload.shippingFee !== undefined && payload.shippingFee !== null && !isNaN(Number(payload.shippingFee))) {
            window._shippingFee = Number(payload.shippingFee);
        }

        if (payload.flashSale !== undefined) {
            var rawSale = payload.flashSale;
            if (typeof window.isBibFlashSaleActive === 'function' && window.isBibFlashSaleActive(rawSale)) {
                try { localStorage.setItem('bib_active_sale', JSON.stringify(rawSale)); } catch (e) {}
                if (typeof window.syncBibOffersVisibility === 'function') {
                    window.syncBibOffersVisibility(rawSale);
                }
            } else {
                try { localStorage.removeItem('bib_active_sale'); } catch (e) {}
                if (typeof window.syncBibOffersVisibility === 'function') {
                    window.syncBibOffersVisibility(null);
                }
            }
        }

        try {
            window.dispatchEvent(new CustomEvent('bib:live-prices-ready', {
                detail: { count: payload.products.length, ts: payload.ts || Date.now() }
            }));
        } catch (e) {}

        return true;
    };

    window.fetchBibLivePrices = function(forceRefresh) {
        if (inflightLivePrices && !forceRefresh) {
            return inflightLivePrices;
        }

        var req = (async function() {
            var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            var timeoutId = controller ? setTimeout(function() { controller.abort(); }, 8000) : null;
            try {
                var res = await fetch(BASE_URL + '/products/live-prices?cb=' + Date.now(), {
                    cache: 'no-store',
                    signal: controller ? controller.signal : undefined
                });
                if (timeoutId) clearTimeout(timeoutId);
                if (!res.ok) return { ok: false, status: res.status };
                var data = await res.json();
                if (data && Array.isArray(data.products)) {
                    window.applyBibLivePricesPayload(data);
                    return { ok: true, data: data };
                }
                return { ok: false };
            } catch (e) {
                if (timeoutId) clearTimeout(timeoutId);
                return { ok: false, error: e && e.message ? e.message : 'Network error' };
            }
        })();

        inflightLivePrices = req;
        window.__bibLivePricesPromise = req;
        req.finally(function() {
            if (inflightLivePrices === req) inflightLivePrices = null;
        });
        return req;
    };

    window.ensureBibLivePrices = async function(timeoutMs) {
        var waitMs = Number(timeoutMs) > 0 ? Number(timeoutMs) : 5000;
        if (window.BIB_LIVE_PRICES_READY || window.DB_FETCH_COMPLETED) return true;

        var waitWithTimeout = function(promise) {
            return Promise.race([
                promise,
                new Promise(function(resolve) { setTimeout(function() { resolve({ ok: false, timeout: true }); }, waitMs); })
            ]);
        };

        try {
            if (!window.__bibLivePricesPromise) {
                window.fetchBibLivePrices(false);
            }
            var res = await waitWithTimeout(window.__bibLivePricesPromise);
            if (window.BIB_LIVE_PRICES_READY || window.DB_FETCH_COMPLETED) return true;
            if ((!res || !res.ok) && typeof window.fetchDatabaseProducts === 'function') {
                await waitWithTimeout(window.fetchDatabaseProducts());
            }
        } catch (e) {}

        return Boolean(window.BIB_LIVE_PRICES_READY || window.DB_FETCH_COMPLETED);
    };

    if (!isAdminRoute()) {
        window.fetchBibLivePrices(false);
    }
})();

// ============================================================================
// 🎄 CHRISTMAS SEASONAL CONTROLLER (GENTLE SNOWFALL & HANGING BAUBLE DECOR)
// ============================================================================
(function() {
    function isAdminView() {
        try {
            return /(?:^|\/)admin(?:\.html)?$/i.test(window.location.pathname || '');
        } catch (e) {
            return false;
        }
    }
    if (isAdminView()) return;

    // Image 1 Reference SVG: White Beaded-String & Bow Hanging Christmas Baubles
    // (1: Star Bauble, 2: Reindeer Bauble, 3: Swirl Striped Bauble, 4: Snowman Bauble)
    window.getBibHangingBaublesSVG = function(cutoutColor) {
        var c = cutoutColor || '#C8141E';
        function beads(x, y1, y2) {
            var out = '';
            for (var y = y1; y <= y2; y += 6) {
                out += '<circle cx="' + x + '" cy="' + y + '" r="2.1" fill="#FFFFFF"/>';
            }
            return out;
        }
        function bow(cx, cy, scale) {
            var s = scale || 1;
            return (
                '<g transform="translate(' + cx + ',' + cy + ') scale(' + s + ')">' +
                  '<path d="M-2,0 C-10,-9 -22,-8 -21,1 C-20,9 -9,7 -2,2 Z" fill="#FFFFFF"/>' +
                  '<path d="M2,0 C10,-9 22,-8 21,1 C20,9 9,7 2,2 Z" fill="#FFFFFF"/>' +
                  '<path d="M-3,3 L-14,15 L-8,13 L-6,17 L-1,4 Z" fill="#FFFFFF"/>' +
                  '<path d="M3,3 L14,15 L8,13 L6,17 L1,4 Z" fill="#FFFFFF"/>' +
                  '<circle cx="0" cy="1" r="3.4" fill="#FFFFFF"/>' +
                '</g>'
            );
        }
        return (
            '<svg viewBox="0 0 325 235" width="325" height="235" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
              // 1. Star Bauble
              '<g class="xmas-orn-1">' +
                beads(45, 2, 54) +
                bow(45, 24, 0.92) +
                '<circle cx="45" cy="59" r="4.2" stroke="#FFFFFF" stroke-width="2.2" fill="none"/>' +
                '<rect x="38" y="63" width="14" height="6" rx="2" fill="#FFFFFF"/>' +
                '<circle cx="45" cy="103" r="35" fill="#FFFFFF"/>' +
                '<path d="M45 81 L50 93 L63 91 L55 102 L63 113 L50 111 L45 123 L40 111 L27 113 L35 102 L27 91 L40 93 Z" fill="none" stroke="' + c + '" stroke-width="3.2" stroke-linejoin="round"/>' +
                '<path d="M45 86 L48.5 95.5 L58 94 L52 102 L58 110 L48.5 108.5 L45 118 L41.5 108.5 L32 110 L38 102 L32 94 L41.5 95.5 Z" fill="' + c + '"/>' +
              '</g>' +

              // 2. Reindeer Bauble
              '<g class="xmas-orn-2">' +
                beads(125, 2, 96) +
                bow(125, 58, 0.95) +
                '<circle cx="125" cy="101" r="4.4" stroke="#FFFFFF" stroke-width="2.2" fill="none"/>' +
                '<rect x="117.5" y="105" width="15" height="6.5" rx="2" fill="#FFFFFF"/>' +
                '<circle cx="125" cy="148" r="38" fill="#FFFFFF"/>' +
                // Reindeer antlers + face
                '<path d="M115 137 C107 135 102 129 103 122 C104 119 107 120 107 124 C109 121 112 122 111 126 C114 125 116 127 114 131" stroke="' + c + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
                '<path d="M135 137 C143 135 148 129 147 122 C146 119 143 120 143 124 C141 121 138 122 139 126 C136 125 134 127 136 131" stroke="' + c + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
                '<ellipse cx="125" cy="151" rx="14" ry="16" fill="' + c + '"/>' +
                '<circle cx="120.5" cy="143.5" r="3.1" fill="#FFFFFF"/><circle cx="120.5" cy="143.5" r="1.4" fill="' + c + '"/>' +
                '<circle cx="129.5" cy="143.5" r="3.1" fill="#FFFFFF"/><circle cx="129.5" cy="143.5" r="1.4" fill="' + c + '"/>' +
                '<ellipse cx="125" cy="157" rx="10.5" ry="8.5" fill="#FFFFFF"/>' +
                '<circle cx="125" cy="152.5" r="3.8" fill="' + c + '"/>' +
                '<path d="M121 160.5 Q125 164 129 160.5" stroke="' + c + '" stroke-width="2" stroke-linecap="round" fill="none"/>' +
              '</g>' +

              // 3. Striped Candy Bauble
              '<g class="xmas-orn-3">' +
                beads(198, 2, 46) +
                '<circle cx="198" cy="50" r="3.8" stroke="#FFFFFF" stroke-width="2" fill="none"/>' +
                '<rect x="192" y="54" width="12" height="5" rx="1.8" fill="#FFFFFF"/>' +
                '<clipPath id="bibStripeClip"><circle cx="198" cy="84" r="26"/></clipPath>' +
                '<circle cx="198" cy="84" r="26" fill="#FFFFFF"/>' +
                '<g clip-path="url(#bibStripeClip)">' +
                  '<path d="M170 68 Q196 76 226 92" stroke="' + c + '" stroke-width="3.4" fill="none"/>' +
                  '<path d="M168 79 Q196 88 225 104" stroke="' + c + '" stroke-width="2.2" fill="none"/>' +
                  '<path d="M170 91 Q196 100 222 114" stroke="' + c + '" stroke-width="3.4" fill="none"/>' +
                '</g>' +
              '</g>' +

              // 4. Snowman Bauble
              '<g class="xmas-orn-4">' +
                beads(272, 2, 118) +
                bow(272, 44, 0.9) +
                bow(272, 102, 0.92) +
                '<circle cx="272" cy="124" r="4.6" stroke="#FFFFFF" stroke-width="2.2" fill="none"/>' +
                '<rect x="264" y="128" width="16" height="6.5" rx="2" fill="#FFFFFF"/>' +
                '<circle cx="272" cy="176" r="43" fill="#FFFFFF"/>' +
                // Snowman body, hat & scarf
                '<circle cx="272" cy="192" r="16.5" stroke="' + c + '" stroke-width="2.6" fill="#FFFFFF"/>' +
                '<circle cx="272" cy="172" r="11.5" stroke="' + c + '" stroke-width="2.5" fill="#FFFFFF"/>' +
                '<circle cx="272" cy="155" r="8.8" stroke="' + c + '" stroke-width="2.4" fill="#FFFFFF"/>' +
                '<path d="M263 151 Q272 138 281 151 Z" fill="' + c + '"/>' +
                '<circle cx="272" cy="142" r="2.6" fill="' + c + '"/>' +
                '<circle cx="269" cy="153.5" r="1.2" fill="' + c + '"/>' +
                '<circle cx="274.5" cy="153.5" r="1.2" fill="' + c + '"/>' +
                '<path d="M271 156 L265 157.5 L271 158.5 Z" fill="' + c + '"/>' +
                '<path d="M263 162 Q272 166 281 162" stroke="' + c + '" stroke-width="3.6" stroke-linecap="round"/>' +
                '<path d="M277 162 Q287 159 294 152" stroke="' + c + '" stroke-width="3.2" stroke-linecap="round"/>' +
                '<path d="M268 163 L266 175" stroke="' + c + '" stroke-width="3.2" stroke-linecap="round"/>' +
                '<path d="M260 172 L250 166 M253 168 L252 164 M284 172 L294 166 M291 168 L292 164" stroke="' + c + '" stroke-width="1.9" stroke-linecap="round"/>' +
                '<circle cx="272" cy="171" r="1.5" fill="' + c + '"/>' +
                '<circle cx="272" cy="176.5" r="1.5" fill="' + c + '"/>' +
                '<circle cx="272" cy="187" r="1.6" fill="' + c + '"/>' +
              '</g>' +
            '</svg>'
        );
    };

    function initSnowfall() {
        if (document.getElementById('bib-xmas-snow-canvas')) return;

        var canvas = document.createElement('canvas');
        canvas.id = 'bib-xmas-snow-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:100000;display:block;';
        document.body.appendChild(canvas);

        var ctx = canvas.getContext('2d');
        if (!ctx) return;

        var width = 0;
        var height = 0;
        var dpr = 1;
        var flakes = [];
        var rafId = null;
        var tick = 0;

        function getTargetCount() {
            return width <= 768 ? 36 : 48;
        }

        function resize() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            var vv = window.visualViewport;
            width = Math.max(window.innerWidth || document.documentElement.clientWidth || (vv ? vv.width : 0) || 360, 320);
            height = Math.max(window.innerHeight || document.documentElement.clientHeight || (vv ? vv.height : 0) || 640, 400);
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function createFlake(randomY) {
            var isCrystal = Math.random() < 0.36;
            return {
                x: Math.random() * width,
                y: randomY ? (Math.random() * height) : (-12 - Math.random() * 40),
                r: isCrystal ? (4.4 + Math.random() * 3.6) : (1.8 + Math.random() * 2.3),
                vy: isCrystal ? (0.48 + Math.random() * 0.58) : (0.4 + Math.random() * 0.65),
                vx: (Math.random() - 0.5) * 0.32,
                swayAmp: 0.28 + Math.random() * 0.55,
                swaySpeed: 0.008 + Math.random() * 0.014,
                phase: Math.random() * Math.PI * 2,
                alpha: isCrystal ? (0.58 + Math.random() * 0.34) : (0.52 + Math.random() * 0.36),
                crystal: isCrystal,
                rot: Math.random() * Math.PI * 2,
                rotSpeed: (Math.random() - 0.5) * 0.012
            };
        }

        function seedFlakes() {
            var count = getTargetCount();
            flakes = [];
            for (var i = 0; i < count; i++) {
                flakes.push(createFlake(true));
            }
        }

        function drawCrystal(x, y, r, rot, alpha) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.globalAlpha = alpha;
            ctx.lineCap = 'round';

            function strokeCrystal(color, lw) {
                ctx.strokeStyle = color;
                ctx.lineWidth = lw;
                for (var i = 0; i < 6; i++) {
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.lineTo(0, -r);
                    var twigY = -r * 0.58;
                    var twigLen = r * 0.32;
                    ctx.moveTo(0, twigY);
                    ctx.lineTo(-twigLen * 0.7, twigY - twigLen * 0.7);
                    ctx.moveTo(0, twigY);
                    ctx.lineTo(twigLen * 0.7, twigY - twigLen * 0.7);
                    ctx.stroke();
                    ctx.rotate(Math.PI / 3);
                }
            }

            // Soft icy-blue halo so snowflakes remain clearly visible on white mobile pages
            strokeCrystal('rgba(130, 175, 220, 0.55)', 2.1);
            strokeCrystal('#FFFFFF', 1.2);
            ctx.restore();
        }

        function drawMistFlake(x, y, r, alpha) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.shadowColor = 'rgba(105, 148, 198, 0.45)';
            ctx.shadowBlur = 4;
            var grad = ctx.createRadialGradient(x, y, 0, x, y, r * 1.5);
            grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
            grad.addColorStop(0.55, 'rgba(218, 236, 255, 0.84)');
            grad.addColorStop(1, 'rgba(180, 214, 248, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, r * 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        function step() {
            if (document.hidden) {
                rafId = null;
                return;
            }
            tick++;
            ctx.clearRect(0, 0, width, height);

            for (var i = 0; i < flakes.length; i++) {
                var f = flakes[i];
                f.y += f.vy;
                f.x += f.vx + Math.sin(tick * f.swaySpeed + f.phase) * f.swayAmp;
                f.rot += f.rotSpeed;

                if (f.y > height + 14) {
                    flakes[i] = createFlake(false);
                    continue;
                }
                if (f.x > width + 14) f.x = -12;
                else if (f.x < -14) f.x = width + 12;

                if (f.crystal) {
                    drawCrystal(f.x, f.y, f.r, f.rot, f.alpha);
                } else {
                    drawMistFlake(f.x, f.y, f.r, f.alpha);
                }
            }
            rafId = window.requestAnimationFrame(step);
        }

        resize();
        seedFlakes();
        rafId = window.requestAnimationFrame(step);

        function handleResize() {
            resize();
            var target = getTargetCount();
            while (flakes.length < target) flakes.push(createFlake(true));
            if (flakes.length > target) flakes.length = target;
        }

        window.addEventListener('resize', handleResize);
        window.addEventListener('orientationchange', function() {
            setTimeout(handleResize, 120);
        });
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', handleResize);
        }

        document.addEventListener('visibilitychange', function() {
            if (!document.hidden && !rafId) {
                rafId = window.requestAnimationFrame(step);
            }
        });
    }

    function mountChristmasDecor() {
        if (!document.body) return;
        document.body.classList.add('bib-xmas-season');

        initSnowfall();

        // 1. Mount Image-1 Hanging Baubles Banner on Shop Page above Brand Bar
        var shopCol = document.querySelector('.shop-content-col');
        if (shopCol && !document.getElementById('bib-shop-xmas-banner')) {
            var banner = document.createElement('div');
            banner.id = 'bib-shop-xmas-banner';
            banner.className = 'bib-shop-xmas-banner';
            banner.innerHTML =
                '<div class="bib-shop-xmas-copy">' +
                  '<div class="bib-shop-xmas-kicker">❄ Christmas Holiday Edition</div>' +
                  '<h2 class="bib-shop-xmas-title">Season of Glow &amp; Festive Gifting</h2>' +
                  '<p class="bib-shop-xmas-sub">100% authentic UK &amp; CA skincare with special Christmas gift-tag savings across the collection.</p>' +
                '</div>' +
                '<div class="bib-shop-xmas-art bib-xmas-bauble-strip" style="position:relative;top:auto;right:auto;">' +
                  window.getBibHangingBaublesSVG('#B8111A') +
                '</div>';
            shopCol.insertBefore(banner, shopCol.firstChild);
        }

        // 2. Mount subtle Image-1 Hanging Baubles on Site Footer top-right corner
        var footer = document.querySelector('.site-footer');
        if (footer && !footer.querySelector('.bib-footer-baubles')) {
            var fStrip = document.createElement('div');
            fStrip.className = 'bib-xmas-bauble-strip bib-footer-baubles';
            fStrip.style.cssText = 'right: 18px; top: 0; opacity: 0.2; transform: scale(0.82); transform-origin: top right;';
            fStrip.innerHTML = window.getBibHangingBaublesSVG('#5E060C');
            footer.insertBefore(fStrip, footer.firstChild);
        }

        // 3. Mount Image-1 Hanging Baubles accent on Homepage Sale Section top-right
        var dealsSec = document.getElementById('today-deals-section');
        if (dealsSec && !dealsSec.querySelector('.bib-deals-baubles')) {
            var dStrip = document.createElement('div');
            dStrip.className = 'bib-xmas-bauble-strip bib-deals-baubles';
            dStrip.style.cssText = 'right: 14px; top: 0; opacity: 0.24; transform: scale(0.76); transform-origin: top right;';
            dStrip.innerHTML = window.getBibHangingBaublesSVG('#9E0B14');
            dealsSec.insertBefore(dStrip, dealsSec.firstChild);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountChristmasDecor);
    } else {
        mountChristmasDecor();
    }
})();


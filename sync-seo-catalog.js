/**
 * sync-seo-catalog.js
 * Fetches the live Beauty in Balance catalog from Render API and updates:
 *  1. index.html (static fallback product cards in #hap-grid & #featured-track,
 *     ItemList/Product JSON-LD schema, and canonical URL)
 *  2. robots.txt
 *  3. sitemap.xml
 *  4. llms.txt
 *
 * Usage: node sync-seo-catalog.js
 */

const fs = require('fs');
const path = require('path');

const SITE_ORIGIN = 'https://www.beautyinbalance.lk';
const API_BASE = 'https://beautyinbalance.onrender.com/api';
const ROOT_DIR = __dirname;

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getDisplayBrand(cat) {
  const c = String(cat || 'Skincare').trim();
  const low = c.toLowerCase();
  if (low === 'ordinary' || low === 'the' || low === 'the ordinary') return 'The Ordinary';
  if (low === 'cerave') return 'CeraVe';
  if (low === 'la roche-posay') return 'La Roche-Posay';
  if (low === 'beauty of joseon') return 'Beauty of Joseon';
  if (low === 'skin1004') return 'SKIN1004';
  if (low === 'dr. rashel') return 'Dr. Rashel';
  if (low === 'goli nutrition') return 'Goli Nutrition';
  return c;
}

function getEffectiveDiscount(prod) {
  return Math.max(0, Math.min(99, Number(prod.discount || 0)));
}

function getFinalPrice(prod) {
  let base = Number(prod.price || 0);
  if (!base && Array.isArray(prod.variants) && prod.variants.length > 0) {
    const vp = prod.variants.find(v => Number(v.price) > 0);
    if (vp) base = Number(vp.price);
  }
  const disc = getEffectiveDiscount(prod);
  const finalPrice = disc > 0 ? Math.round(base * (1 - disc / 100)) : base;
  return { basePrice: base, discount: disc, finalPrice };
}

function getStockCount(prod) {
  if (prod.stock !== undefined && prod.stock !== null && prod.stock !== '') {
    return Number(prod.stock);
  }
  return prod.inStock === false ? 0 : 1;
}

function getPublicImageUrl(prod) {
  const candidates = [prod.img, ...(Array.isArray(prod.images) ? prod.images : [])];
  for (const c of candidates) {
    if (typeof c === 'string') {
      const s = c.trim();
      if (s.startsWith('https://') || s.startsWith('http://')) {
        return s;
      }
      if (s && !s.startsWith('data:') && !s.includes('placeholder')) {
        return `${SITE_ORIGIN}/${s.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
      }
    }
  }
  return null;
}

function getCardImageSrc(prod) {
  const candidates = [prod.img, ...(Array.isArray(prod.images) ? prod.images : [])];
  for (const c of candidates) {
    if (typeof c === 'string') {
      const s = c.trim();
      if (s.startsWith('https://') || s.startsWith('http://')) {
        return s;
      }
      if (s && !s.startsWith('data:') && !s.includes('placeholder')) {
        return s;
      }
    }
  }
  return 'images/og-preview.jpg';
}

function buildHapCard(prod) {
  const pid = String(prod.id || prod._id || '');
  const brand = getDisplayBrand(prod.cat);
  const name = String(prod.name || 'Skincare Essential').replace(/^Name:\s*/i, '').trim();
  const { basePrice, discount, finalPrice } = getFinalPrice(prod);
  const isOutOfStock = getStockCount(prod) <= 0;

  const discountBadge = discount > 0 ? `<span class="hap-discount-badge">${discount}% OFF</span>` : '';
  const badgesHTML = discountBadge ? `<div class="product-badges">${discountBadge}</div>` : '';

  const priceHTML = discount > 0
    ? `<span class="original-price">Rs. ${basePrice.toLocaleString('en-US')}</span> <span class="discounted-price">Rs. ${finalPrice.toLocaleString('en-US')}</span>`
    : `Rs. ${basePrice.toLocaleString('en-US')}`;

  const effKokoDisc = discount > 12 ? (discount - 12) : 0;
  const kokoItemPrice = effKokoDisc > 0 ? Math.round(basePrice * (1 - effKokoDisc / 100)) : basePrice;
  const kokoAmount = (kokoItemPrice / 3).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const imgSrc = getCardImageSrc(prod);
  const buyButtonHTML = isOutOfStock
    ? `<button class="btn-buy-animated" disabled style="opacity: 0.6; cursor: not-allowed; background: #888 !important; box-shadow: none !important;">SOLD OUT</button>`
    : `<button class="btn-buy-animated" onclick="event.preventDefault(); event.stopPropagation(); addToCart('${escHtml(pid)}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:5px;"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>Add to Cart</button>`;

  return `        <a href="product.html?id=${encodeURIComponent(pid)}" class="hap-card ${isOutOfStock ? 'is-sold-out' : ''}" style="text-decoration: none;">
          <div class="hap-card-img">
            ${badgesHTML}
            <img src="${escHtml(imgSrc)}" alt="${escHtml(name)}" loading="lazy">
            <div class="hap-card-actions">
              <span class="h-icon" onclick="event.preventDefault(); addToCart('${escHtml(pid)}')" aria-label="Add to Cart">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
              </span>
              <span class="h-icon" onclick="event.preventDefault(); shareProduct('${escHtml(pid)}')" aria-label="Share">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              </span>
            </div>
          </div>
          <div class="hap-card-brand">${escHtml(brand.toUpperCase())}</div>
          <div class="hap-card-title" style="font-weight: 700 !important; color: #111111;">${escHtml(name)}</div>
          <div class="hap-card-price">${priceHTML}</div>
          <div class="koko-installment">
            <span class="koko-or">or</span><span class="koko-pay-text">pay in 3 x Rs ${kokoAmount} with</span><span class="koko-logo-wrapper"><img src="koko-logo.png" alt="Koko" class="koko-logo-img"></span>
          </div>
          ${buyButtonHTML}
        </a>`;
}

function buildFeaturedCard(prod) {
  const pid = String(prod.id || prod._id || '');
  const brand = getDisplayBrand(prod.cat);
  const name = String(prod.name || 'Skincare Essential').replace(/^Name:\s*/i, '').trim();
  const { basePrice, discount, finalPrice } = getFinalPrice(prod);
  const isOutOfStock = getStockCount(prod) <= 0;

  const discountBadge = discount > 0 ? `<span class="fp-discount-badge">${discount}% OFF</span>` : '';
  const badgesHTML = discountBadge ? `<div class="product-badges">${discountBadge}</div>` : '';
  const priceHTML = discount > 0
    ? `<span class="original-price">Rs. ${basePrice.toLocaleString('en-US')}</span> <span class="discounted-price">Rs. ${finalPrice.toLocaleString('en-US')}</span>`
    : `Rs. ${basePrice.toLocaleString('en-US')}`;

  const kokoAmount = (finalPrice / 3).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const imgSrc = getCardImageSrc(prod);
  const productUrl = `product.html?id=${encodeURIComponent(pid)}`;

  return `        <div class="fp-item ${isOutOfStock ? 'is-sold-out' : ''}">
          <div class="fp-img-box" style="cursor: pointer;" onclick="location.href='${productUrl}'">
            ${badgesHTML}
            <div class="fp-img-wrap">
              <img src="${escHtml(imgSrc)}" alt="${escHtml(name)}" loading="lazy">
            </div>
            <a href="${productUrl}" class="fp-view-btn" onclick="event.stopPropagation();" style="text-decoration:none;">View Product</a>
          </div>
          <button class="fp-bag-btn" onclick="event.stopPropagation(); addToCart('${escHtml(pid)}')" aria-label="Add to Bag">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4H6z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 01-8 0"></path></svg>
          </button>
          <div class="fp-details">
            <div class="fp-tag-row">
              <span class="fp-tag" style="border-color: #000; color: #000;">Authentic</span>
              <span class="fp-tag">${escHtml(brand)}</span>
            </div>
            <a href="${productUrl}" class="fp-name" style="text-decoration:none; color:inherit; display:block;">${escHtml(name)}</a>
            <div class="fp-price-row">${priceHTML}</div>
            <div class="koko-installment">
              <span class="koko-or">or</span><span class="koko-pay-text">pay in 3 x Rs ${kokoAmount} with</span><span class="koko-logo-wrapper"><img src="koko-logo.png" alt="Koko" class="koko-logo-img"></span>
            </div>
            <button class="fp-buy-it-now-btn" onclick="event.stopPropagation(); buyItNow('${escHtml(pid)}')">BUY IT NOW</button>
          </div>
        </div>`;
}

function buildCatalogSchema(products) {
  const itemListElement = products.map((prod, idx) => {
    const pid = String(prod.id || prod._id || '');
    const brand = getDisplayBrand(prod.cat);
    const name = String(prod.name || '').replace(/^Name:\s*/i, '').trim();
    const { finalPrice } = getFinalPrice(prod);
    const inStock = getStockCount(prod) > 0;
    const publicImg = getPublicImageUrl(prod) || `${SITE_ORIGIN}/images/og-preview.jpg`;
    const desc = String(prod.desc || prod.description || `${name} - 100% authentic ${brand} skincare available in Sri Lanka at Beauty in Balance.`).slice(0, 300);

    return {
      '@type': 'ListItem',
      position: idx + 1,
      item: {
        '@type': 'Product',
        name,
        sku: pid,
        image: publicImg,
        description: desc,
        brand: {
          '@type': 'Brand',
          name: brand
        },
        url: `${SITE_ORIGIN}/product.html?id=${encodeURIComponent(pid)}`,
        offers: {
          '@type': 'Offer',
          url: `${SITE_ORIGIN}/product.html?id=${encodeURIComponent(pid)}`,
          priceCurrency: 'LKR',
          price: finalPrice,
          availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: {
            '@type': 'Organization',
            name: 'Beauty in Balance'
          }
        }
      }
    };
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Beauty in Balance Authentic Skincare & Cosmetics Catalog (Sri Lanka)',
    numberOfItems: itemListElement.length,
    itemListElement
  };
}

function buildRobotsTxt() {
  return `User-agent: *
Allow: /
Disallow: /admin.html
Disallow: /dashboard.html
Disallow: /checkout.html
Disallow: /cart.html
Disallow: /account.html
Disallow: /login.html
Disallow: /register.html
Disallow: /sync_database.html
Disallow: /koko-test.html
Disallow: /maintenance.html

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: GPTBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: Google-Extended
Allow: /

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`;
}

function buildSitemapXml(products) {
  const today = new Date().toISOString().slice(0, 10);
  const staticPages = [
    { loc: `${SITE_ORIGIN}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${SITE_ORIGIN}/shop.html`, priority: '0.9', changefreq: 'daily' },
    { loc: `${SITE_ORIGIN}/offers.html`, priority: '0.8', changefreq: 'daily' },
    { loc: `${SITE_ORIGIN}/about.html`, priority: '0.7', changefreq: 'monthly' },
    { loc: `${SITE_ORIGIN}/contact.html`, priority: '0.7', changefreq: 'monthly' },
    { loc: `${SITE_ORIGIN}/policies.html`, priority: '0.5', changefreq: 'monthly' },
    { loc: `${SITE_ORIGIN}/privacy-policy.html`, priority: '0.4', changefreq: 'yearly' },
    { loc: `${SITE_ORIGIN}/refund-policy.html`, priority: '0.4', changefreq: 'yearly' },
    { loc: `${SITE_ORIGIN}/terms-and-conditions.html`, priority: '0.4', changefreq: 'yearly' }
  ];

  const productUrls = products.map(p => {
    const pid = String(p.id || p._id || '');
    const updated = p.updatedAt ? String(p.updatedAt).slice(0, 10) : today;
    return {
      loc: `${SITE_ORIGIN}/product.html?id=${encodeURIComponent(pid)}`,
      lastmod: updated,
      priority: '0.8',
      changefreq: 'weekly'
    };
  });

  const allUrls = [
    ...staticPages.map(u => ({ ...u, lastmod: today })),
    ...productUrls
  ];

  const urlNodes = allUrls.map(u => `  <url>
    <loc>${escXml(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
}

function buildLlmsTxt(products) {
  const byBrand = new Map();
  for (const p of products) {
    const brand = getDisplayBrand(p.cat);
    if (!byBrand.has(brand)) byBrand.set(brand, []);
    byBrand.get(brand).push(p);
  }

  const lines = [
    '# Beauty in Balance — Authentic Skincare & Cosmetics Sri Lanka',
    '',
    `> Official online store: ${SITE_ORIGIN}/`,
    `> Shop all products: ${SITE_ORIGIN}/shop.html`,
    '',
    'Beauty in Balance is a Colombo-based authentic skincare, cosmetics, and wellness retailer in Sri Lanka.',
    'All products are 100% genuine direct imports from authorized international distributors (UK, USA, South Korea) with verifiable batch codes.',
    '',
    '## Store Details',
    '- **Location:** No. 45, Flower Road, Colombo 07, Sri Lanka',
    '- **Phone / WhatsApp:** +94 76 619 0550',
    '- **Delivery:** 1-2 business days in Colombo & Western Province; 2-4 business days island-wide across all 25 districts in Sri Lanka.',
    '- **Payment Methods:** Cash on Delivery (COD), Card / Bank Transfer, and Koko Buy Now Pay Later (3 interest-free installments).',
    `- **Total Live Products Listed:** ${products.length}`,
    '',
    '## Product Catalog (Live LKR Prices)',
    ''
  ];

  for (const [brand, list] of byBrand.entries()) {
    lines.push(`### ${brand}`);
    for (const p of list) {
      const pid = String(p.id || p._id || '');
      const name = String(p.name || '').replace(/^Name:\s*/i, '').trim();
      const { basePrice, discount, finalPrice } = getFinalPrice(p);
      const stock = getStockCount(p) > 0 ? 'In Stock' : 'Out of Stock';
      const priceText = discount > 0
        ? `Rs. ${finalPrice.toLocaleString('en-US')} (${discount}% off from Rs. ${basePrice.toLocaleString('en-US')})`
        : `Rs. ${finalPrice.toLocaleString('en-US')}`;
      lines.push(`- [${name}](${SITE_ORIGIN}/product.html?id=${encodeURIComponent(pid)}) — ${priceText} | ${stock}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

async function main() {
  console.log('Fetching live catalog from', API_BASE);
  const [products, homeAllRes] = await Promise.all([
    fetch(`${API_BASE}/products`).then(r => {
      if (!r.ok) throw new Error(`Failed /api/products: ${r.status}`);
      return r.json();
    }),
    fetch(`${API_BASE}/settings/home_all_products`).then(r => r.ok ? r.json() : { value: [] }).catch(() => ({ value: [] }))
  ]);

  if (!Array.isArray(products) || products.length === 0) {
    throw new Error('No products returned from API');
  }

  const homeIds = Array.isArray(homeAllRes.value) ? homeAllRes.value.map(String) : [];
  const homeIdSet = new Set(homeIds);

  // Pick up to 12 in-stock curated home_all_products with fast external URLs for instant SSR paint
  const curatedWithUrls = products.filter(p => {
    const idMatch = homeIdSet.has(String(p.id || '')) || homeIdSet.has(String(p._id || ''));
    return idMatch && getPublicImageUrl(p) !== null;
  });
  const hapProducts = curatedWithUrls.length >= 8
    ? curatedWithUrls.slice(0, 12)
    : products.filter(p => getPublicImageUrl(p) !== null).slice(0, 12);

  // Pick 8 diverse in-stock featured products with fast external URLs for #featured-track
  const hapIdSet = new Set(hapProducts.map(p => String(p.id || p._id)));
  const featuredCandidates = products.filter(p =>
    getStockCount(p) > 0 &&
    getPublicImageUrl(p) !== null &&
    !hapIdSet.has(String(p.id || p._id))
  );
  const featuredProducts = (featuredCandidates.length >= 8 ? featuredCandidates : products.filter(p => getStockCount(p) > 0 && getPublicImageUrl(p) !== null)).slice(0, 8);

  const indexPath = path.join(ROOT_DIR, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  // 1. Canonical + consistent www URLs
  html = html.replace(/https:\/\/beautyinbalance\.lk\//g, `${SITE_ORIGIN}/`);
  if (!/<link\s+rel=["']canonical["']/i.test(html)) {
    html = html.replace(
      /(<meta\s+name=["']robots["'][^>]*>)/i,
      `$1\n  <link rel="canonical" href="${SITE_ORIGIN}/" />`
    );
  }

  // 2. Inject/replace Product ItemList JSON-LD schema
  const schemaObj = buildCatalogSchema(products);
  const schemaBlock = `  <!-- Product Catalog Schema for Search Engines & AI Crawlers -->\n  <script type="application/ld+json" id="bib-catalog-schema">\n${JSON.stringify(schemaObj, null, 2)}\n  </script>`;
  if (/<script[^>]+id=["']bib-catalog-schema["'][^>]*>[\s\S]*?<\/script>/i.test(html)) {
    html = html.replace(
      /\s*<!-- Product Catalog Schema[^>]*-->\s*<script[^>]+id=["']bib-catalog-schema["'][^>]*>[\s\S]*?<\/script>/i,
      `\n${schemaBlock}`
    );
  } else {
    html = html.replace(
      /(<link\s+rel=["']preconnect["']\s+href=["']https:\/\/fonts\.googleapis\.com["'])/i,
      `${schemaBlock}\n\n  $1`
    );
  }

  // 3. Inject static #hap-grid product cards
  const hapMarkup = `<!-- SSR_CATALOG_START -->\n${hapProducts.map(buildHapCard).join('\n')}\n        <!-- SSR_CATALOG_END -->`;
  const hapRegex = /(<div class="hap-grid" id="hap-grid">)[\s\S]*?(<\/div>\s*\r?\n\s*<div class="hap-footer">)/;
  if (!hapRegex.test(html)) {
    throw new Error('Could not locate #hap-grid container in index.html');
  }
  html = html.replace(hapRegex, `$1\n        ${hapMarkup}\n      $2`);

  // 4. Inject static #featured-track product cards
  const featuredMarkup = `<!-- SSR_FEATURED_START -->\n${featuredProducts.map(buildFeaturedCard).join('\n')}\n        <!-- SSR_FEATURED_END -->`;
  const featRegex = /(<div class="fg-grid" id="featured-track">)[\s\S]*?(<\/div>\s*\r?\n\s*<\/section>)/;
  if (!featRegex.test(html)) {
    throw new Error('Could not locate #featured-track container in index.html');
  }
  html = html.replace(featRegex, `$1\n        ${featuredMarkup}\n      $2`);

  fs.writeFileSync(indexPath, html, 'utf8');
  fs.writeFileSync(path.join(ROOT_DIR, 'robots.txt'), buildRobotsTxt(), 'utf8');
  fs.writeFileSync(path.join(ROOT_DIR, 'sitemap.xml'), buildSitemapXml(products), 'utf8');
  fs.writeFileSync(path.join(ROOT_DIR, 'llms.txt'), buildLlmsTxt(products), 'utf8');

  console.log(`Synced ${products.length} products into index.html (${hapProducts.length} hap-grid, ${featuredProducts.length} featured-track), robots.txt, sitemap.xml, llms.txt`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

// Shared normalization, label formatting, matching & message helpers for Category/Brand-scoped coupons

const CATEGORY_LABELS = {
    'cleansers': 'Cleansers',
    'serums': 'Serums',
    'moisturizers': 'Moisturizers',
    'sun care': 'Sun Care',
    'acids': 'Exfoliating Acids',
    'retinoids': 'Retinoids',
    'bodycare': 'Body Care',
    'haircare': 'Hair Care',
    'targeted': 'Targeted Treatments',
    'eye-care': 'Eye Care',
    'lip': 'Lip Care',
    'supplement': 'Supplements',
    'skincare': 'Skincare',
    'skincare toner': 'Skincare Toner',
    'face-oils': 'Face Oils',
    'acne care': 'Acne Care',
    'glow': 'Glow & Brightening',
    'dry': 'Dry & Dehydrated',
    'oil': 'Oil Control',
    'sensitive': 'Sensitive Skin',
    'aging': 'Anti-Aging',
    'night': 'Night Care',
    'makeup': 'Makeup'
};

const BRAND_LABELS = {
    'ordinary': 'The Ordinary',
    'cerave': 'CeraVe',
    'cetaphil': 'Cetaphil',
    'dr. rashel': 'Dr. Rashel',
    'cool-vita': 'Cool-Vita',
    'la roche-posay': 'La Roche-Posay',
    'cosrx': 'COSRX',
    'neutrogena': 'Neutrogena',
    'centellian24': 'Centellian24',
    'vaseline': 'Vaseline',
    'manee': 'Manee',
    'celimax': 'Celimax',
    'perfectil': 'Perfectil',
    'joseon': 'Beauty of Joseon',
    'skin1004': 'Skin1004',
    'dr. althea': 'Dr. Althea',
    'vatika': 'Vatika',
    'vitabiotics': 'Vitabiotics'
};

const toTitleCase = (str) => String(str || '')
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

const normalizeCategoryKey = (raw) => {
    if (!raw) return '';
    const lower = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!lower) return '';
    if (lower === 'lip' || lower === 'lips' || lower === 'lip care' || lower === 'lip-care') return 'lip';
    if (lower === 'eye' || lower === 'eye-care' || lower === 'eye care') return 'eye-care';
    if (lower === 'body' || lower === 'bodycare' || lower === 'body care' || lower === 'body-care') return 'bodycare';
    if (lower === 'hair' || lower === 'haircare' || lower === 'hair care' || lower === 'hair-care' || lower === 'hair-lash') return 'haircare';
    if (lower === 'sunscreen' || lower === 'sunscreens' || lower === 'sun care' || lower === 'sun-care') return 'sun care';
    if (lower === 'acids' || lower === 'exfoliants' || lower === 'exfoliating acids') return 'acids';
    if (lower === 'acne' || lower === 'acne care' || lower === 'acne-care') return 'acne care';
    if (lower === 'supplement' || lower === 'supplements' || lower === 'beauty supplements') return 'supplement';
    if (lower === 'cleanser' || lower === 'cleansers' || lower === 'cleansers & washes') return 'cleansers';
    if (lower === 'serum' || lower === 'serums' || lower === 'serums & essences' || lower === 'serums & hydration') return 'serums';
    if (lower === 'moisturizer' || lower === 'moisturizers' || lower === 'moisturizers & creams') return 'moisturizers';
    if (lower === 'retinoid' || lower === 'retinoids' || lower === 'retinoids & anti-aging') return 'retinoids';
    if (lower === 'targeted' || lower === 'targeted care' || lower === 'targeted treatments') return 'targeted';
    if (lower === 'face oil' || lower === 'face oils' || lower === 'face-oils') return 'face-oils';
    return lower;
};

const normalizeBrandKey = (raw) => {
    if (!raw) return '';
    const lower = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!lower) return '';
    if (lower === 'ordinary' || lower === 'the ordinary') return 'ordinary';
    if (lower === 'dr. rashel' || lower === 'dr rashel' || lower === 'dr.rashel') return 'dr. rashel';
    if (lower === 'cool-vita' || lower === 'cool vita' || lower === 'coolvita') return 'cool-vita';
    if (lower === 'nutrogena' || lower === 'neutrogena') return 'neutrogena';
    if (lower === 'vaseline' || lower === 'vaseling') return 'vaseline';
    if (lower === 'la roche-posay' || lower === 'laroche posay' || lower === 'la roche posay') return 'la roche-posay';
    if (lower === 'joseon' || lower.includes('beauty of joseon')) return 'joseon';
    if (lower === 'dr. althea' || lower === 'dr althea' || lower === 'dr.althea') return 'dr. althea';
    return lower;
};

const normalizeCategoryList = (list) => {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
        const k = normalizeCategoryKey(item);
        if (k && !seen.has(k)) {
            seen.add(k);
            out.push(k);
        }
    }
    return out;
};

const normalizeBrandList = (list) => {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
        const k = normalizeBrandKey(item);
        if (k && !seen.has(k)) {
            seen.add(k);
            out.push(k);
        }
    }
    return out;
};

const formatCategoryLabel = (raw) => {
    const k = normalizeCategoryKey(raw);
    if (!k) return 'General';
    return CATEGORY_LABELS[k] || toTitleCase(k);
};

const formatBrandLabel = (raw) => {
    const k = normalizeBrandKey(raw);
    if (!k) return 'Other';
    return BRAND_LABELS[k] || toTitleCase(k);
};

const isProductEligibleForCoupon = (productBrandCat, productSubCategoryFilter, allowedCategories, allowedBrands) => {
    const cats = normalizeCategoryList(allowedCategories);
    const brands = normalizeBrandList(allowedBrands);
    if (cats.length === 0 && brands.length === 0) return true;

    const itemCatKey = normalizeCategoryKey(productSubCategoryFilter);
    const itemBrandKey = normalizeBrandKey(productBrandCat);

    const catMatch = cats.length === 0 || (Boolean(itemCatKey) && cats.includes(itemCatKey));
    const brandMatch = brands.length === 0 || (Boolean(itemBrandKey) && brands.includes(itemBrandKey));

    return catMatch && brandMatch;
};

const buildRestrictionSummary = (allowedCategories, allowedBrands) => {
    const catLabels = normalizeCategoryList(allowedCategories).map(formatCategoryLabel);
    const brandLabels = normalizeBrandList(allowedBrands).map(formatBrandLabel);
    if (catLabels.length > 0 && brandLabels.length > 0) {
        return `${catLabels.join(', ')} (${brandLabels.join(', ')})`;
    }
    if (catLabels.length > 0) return catLabels.join(', ');
    if (brandLabels.length > 0) return brandLabels.join(', ');
    return 'All Products';
};

const buildRestrictionErrorMessage = (allowedCategories, allowedBrands) => {
    const catLabels = normalizeCategoryList(allowedCategories).map(formatCategoryLabel);
    const brandLabels = normalizeBrandList(allowedBrands).map(formatBrandLabel);

    if (catLabels.length > 0 && brandLabels.length > 0) {
        return `This coupon is only valid for ${catLabels.join(', ')} products from ${brandLabels.join(', ')}.`;
    }
    if (catLabels.length === 1) {
        return `This coupon is only valid for the "${catLabels[0]}" category.`;
    }
    if (catLabels.length > 1) {
        return `This coupon is only valid for the following categories: ${catLabels.join(', ')}.`;
    }
    if (brandLabels.length === 1) {
        return `This coupon is only valid for "${brandLabels[0]}" products.`;
    }
    if (brandLabels.length > 1) {
        return `This coupon is only valid for the following brands: ${brandLabels.join(', ')}.`;
    }
    return 'This coupon is not valid for the items in your bag.';
};

const buildPartialNoticeMessage = (allowedCategories, allowedBrands) => {
    const summary = buildRestrictionSummary(allowedCategories, allowedBrands);
    return `Valid only for ${summary} — discount applied only to eligible items in your bag.`;
};

module.exports = {
    CATEGORY_LABELS,
    BRAND_LABELS,
    normalizeCategoryKey,
    normalizeBrandKey,
    normalizeCategoryList,
    normalizeBrandList,
    formatCategoryLabel,
    formatBrandLabel,
    isProductEligibleForCoupon,
    buildRestrictionSummary,
    buildRestrictionErrorMessage,
    buildPartialNoticeMessage
};

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const Product = require('../models/Product');
const { protect, adminOnly } = require('../middleware/auth');
const {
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
} = require('../utils/couponScope');

const setNoCacheHeaders = (res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
};

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeCode = (raw) => String(raw || '').trim().toUpperCase().replace(/\s+/g, '');

const generateRandomCode = (prefix = 'BIB') => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.randomBytes(6);
    let suffix = '';
    for (let i = 0; i < 6; i++) {
        suffix += alphabet[bytes[i] % alphabet.length];
    }
    return `${prefix}-${suffix}`;
};

const computeCouponStatus = (coupon, nowMs = Date.now()) => {
    if (!coupon) return 'invalid';
    if (coupon.isActive === false) return 'cancelled';
    const expMs = coupon.expiresAt ? new Date(coupon.expiresAt).getTime() : 0;
    if (!expMs || isNaN(expMs) || nowMs > expMs) return 'expired';
    if (coupon.maxUses !== null && coupon.maxUses !== undefined && Number(coupon.maxUses) > 0) {
        if (Number(coupon.usedCount || 0) >= Number(coupon.maxUses)) {
            return 'limit_reached';
        }
    }
    return 'active';
};

const computeCouponDiscount = (coupon, subtotal) => {
    const base = Math.max(0, Number(subtotal) || 0);
    if (!coupon || base <= 0) return 0;
    const val = Math.max(0, Number(coupon.discountValue) || 0);
    if (val <= 0) return 0;
    if (coupon.discountType === 'fixed') {
        return Math.min(base, Math.round(val));
    }
    const pct = Math.min(100, val);
    return Math.min(base, Math.round(base * (pct / 100)));
};

const enrichCouponPayload = (coupon, nowMs = Date.now()) => {
    const applicableCategories = normalizeCategoryList(coupon.applicableCategories || []);
    const applicableBrands = normalizeBrandList(coupon.applicableBrands || []);
    const hasRestriction = applicableCategories.length > 0 || applicableBrands.length > 0;
    return {
        ...coupon,
        applicableCategories,
        applicableBrands,
        applicableCategoryLabels: applicableCategories.map(formatCategoryLabel),
        applicableBrandLabels: applicableBrands.map(formatBrandLabel),
        restrictionSummary: buildRestrictionSummary(applicableCategories, applicableBrands),
        restrictionMessage: hasRestriction ? buildRestrictionErrorMessage(applicableCategories, applicableBrands) : '',
        partialNotice: hasRestriction ? buildPartialNoticeMessage(applicableCategories, applicableBrands) : '',
        status: computeCouponStatus(coupon, nowMs)
    };
};

// Resolve authoritative product brand (`cat`) and product category (`filter`) from MongoDB
const resolveCartItemProductMeta = async (item) => {
    if (!item || typeof item !== 'object') {
        return { brandCat: '', categoryFilter: '', dbPrice: 0 };
    }

    // Reuse pre-resolved metadata when called from verifyOrderPricing
    if (item._metaResolved) {
        return {
            brandCat: String(item._resolvedCat || ''),
            categoryFilter: String(item._resolvedFilter || ''),
            dbPrice: Number(item.price || 0)
        };
    }

    const rawProdRef = String(item.product || item.id || item._id || '').trim();
    let baseProdId = rawProdRef;
    if (rawProdRef.includes('__var__')) {
        baseProdId = rawProdRef.split('__var__')[0].trim();
    }

    let dbProduct = null;
    if (mongoose.connection.readyState === 1) {
        if (baseProdId && mongoose.Types.ObjectId.isValid(baseProdId)) {
            dbProduct = await Product.findById(baseProdId, 'name cat filter price').lean();
        }
        if (!dbProduct && baseProdId) {
            dbProduct = await Product.findOne({ id: baseProdId }, 'name cat filter price').lean();
        }
        if (!dbProduct && item.name) {
            const trimmedName = String(item.name).trim();
            dbProduct = await Product.findOne({ name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') }, 'name cat filter price').lean();
            if (!dbProduct) {
                const baseNameOnly = trimmedName.replace(/\s*\([^)]*\)\s*$/, '').trim();
                if (baseNameOnly && baseNameOnly !== trimmedName) {
                    dbProduct = await Product.findOne({ name: new RegExp(`^${escapeRegex(baseNameOnly)}$`, 'i') }, 'name cat filter price').lean();
                }
            }
        }
    }

    if (!dbProduct) {
        try {
            const local = require('../extracted_products');
            if (Array.isArray(local)) {
                const lowerRef = baseProdId.toLowerCase();
                const lowerName = String(item.name || '').trim().toLowerCase();
                const strippedName = lowerName.replace(/\s*\([^)]*\)\s*$/, '').trim();
                dbProduct = local.find(p => {
                    const p1 = String(p._id || '').trim().toLowerCase();
                    const p2 = String(p.id || '').trim().toLowerCase();
                    if (lowerRef && (p1 === lowerRef || p2 === lowerRef)) return true;
                    const pn = String(p.name || '').trim().toLowerCase();
                    return pn && (pn === lowerName || (strippedName && pn === strippedName));
                }) || null;
            }
        } catch (e) {}
    }

    if (dbProduct) {
        return {
            brandCat: String(dbProduct.cat || ''),
            categoryFilter: String(dbProduct.filter || ''),
            dbPrice: Number(dbProduct.price || 0)
        };
    }

    return {
        brandCat: '',
        categoryFilter: '',
        dbPrice: Number(item.price || 0)
    };
};

const evaluateCouponServerSide = async (rawCode, itemsSubtotal, rawCartItems = null) => {
    const code = normalizeCode(rawCode);
    if (!code) {
        return { valid: false, statusCode: 400, message: 'Please enter a coupon code.' };
    }

    if (mongoose.connection.readyState !== 1) {
        return { valid: false, statusCode: 503, message: 'Server database is connecting. Please try again in a moment.' };
    }

    const coupon = await Coupon.findOne({ code }).lean();
    if (!coupon) {
        return { valid: false, statusCode: 404, message: 'Invalid coupon code. Please check and try again.' };
    }

    const status = computeCouponStatus(coupon);
    if (status === 'cancelled') {
        return { valid: false, statusCode: 400, message: 'This coupon code has been cancelled and is no longer valid.' };
    }
    if (status === 'expired') {
        return { valid: false, statusCode: 400, message: 'This coupon code has expired.' };
    }
    if (status === 'limit_reached') {
        return { valid: false, statusCode: 400, message: 'This coupon code has reached its maximum usage limit.' };
    }

    const applicableCategories = normalizeCategoryList(coupon.applicableCategories || []);
    const applicableBrands = normalizeBrandList(coupon.applicableBrands || []);
    const hasRestriction = applicableCategories.length > 0 || applicableBrands.length > 0;
    const restrictionSummary = buildRestrictionSummary(applicableCategories, applicableBrands);
    const restrictionMessage = hasRestriction
        ? buildRestrictionErrorMessage(applicableCategories, applicableBrands)
        : '';
    const partialNotice = hasRestriction
        ? buildPartialNoticeMessage(applicableCategories, applicableBrands)
        : '';

    const subtotalNum = Math.max(0, Number(itemsSubtotal) || 0);
    let eligibleSubtotal = subtotalNum;
    let eligibleItemCount = Array.isArray(rawCartItems) ? rawCartItems.length : 0;
    let ineligibleItemCount = 0;
    const matchedItemIds = [];

    if (hasRestriction) {
        if (!Array.isArray(rawCartItems) || rawCartItems.length === 0) {
            return {
                valid: false,
                statusCode: 400,
                message: restrictionMessage
            };
        }

        const resolvedList = await Promise.all(rawCartItems.map(async (item) => {
            const meta = await resolveCartItemProductMeta(item);
            const qty = Math.max(1, parseInt(item.qty, 10) || 1);
            const unitPrice = Number(item.price) > 0 ? Number(item.price) : Math.max(0, Number(meta.dbPrice) || 0);
            const lineTotal = unitPrice * qty;
            const eligible = isProductEligibleForCoupon(
                meta.brandCat,
                meta.categoryFilter,
                applicableCategories,
                applicableBrands
            );
            return {
                refId: String(item.product || item.id || item._id || ''),
                eligible,
                lineTotal
            };
        }));

        eligibleSubtotal = 0;
        eligibleItemCount = 0;
        ineligibleItemCount = 0;

        for (const entry of resolvedList) {
            if (entry.eligible) {
                eligibleSubtotal += entry.lineTotal;
                eligibleItemCount += 1;
                if (entry.refId) matchedItemIds.push(entry.refId);
            } else {
                ineligibleItemCount += 1;
            }
        }

        if (eligibleItemCount === 0 || eligibleSubtotal <= 0) {
            return {
                valid: false,
                statusCode: 400,
                message: restrictionMessage
            };
        }
    }

    const discountBase = hasRestriction ? eligibleSubtotal : subtotalNum;
    const minOrder = Math.max(0, Number(coupon.minOrderAmount) || 0);
    if (minOrder > 0 && discountBase < minOrder) {
        const minMsg = hasRestriction
            ? `Minimum Rs. ${minOrder.toLocaleString()} in eligible items (${restrictionSummary}) is required to use this coupon.`
            : `Minimum order of Rs. ${minOrder.toLocaleString()} is required to use this coupon.`;
        return {
            valid: false,
            statusCode: 400,
            message: minMsg
        };
    }

    const discountAmount = computeCouponDiscount(coupon, discountBase);
    return {
        valid: true,
        statusCode: 200,
        couponDoc: coupon,
        coupon: {
            _id: coupon._id,
            code: coupon.code,
            discountType: coupon.discountType,
            discountValue: coupon.discountValue,
            expiresAt: coupon.expiresAt,
            minOrderAmount: minOrder,
            applicableCategories,
            applicableBrands,
            applicableCategoryLabels: applicableCategories.map(formatCategoryLabel),
            applicableBrandLabels: applicableBrands.map(formatBrandLabel),
            restrictionSummary,
            restrictionMessage,
            partialNotice,
            note: coupon.note || ''
        },
        discountAmount,
        eligibleSubtotal: discountBase,
        eligibleItemCount,
        ineligibleItemCount,
        matchedItemIds
    };
};

// @route   POST /api/coupons/validate
// @desc    Validate a coupon code for checkout (Public)
router.post('/validate', async (req, res) => {
    setNoCacheHeaders(res);
    try {
        const cartItems = Array.isArray(req.body.items) ? req.body.items : null;
        const result = await evaluateCouponServerSide(req.body.code, req.body.subtotal, cartItems);
        if (!result.valid) {
            return res.status(result.statusCode || 400).json({
                valid: false,
                message: result.message
            });
        }
        return res.json({
            valid: true,
            coupon: result.coupon,
            discountAmount: result.discountAmount,
            eligibleSubtotal: result.eligibleSubtotal,
            eligibleItemCount: result.eligibleItemCount,
            ineligibleItemCount: result.ineligibleItemCount,
            matchedItemIds: result.matchedItemIds
        });
    } catch (err) {
        console.error('Coupon Validate Error:', err.message);
        return res.status(500).json({ valid: false, message: 'Unable to validate coupon right now. Please try again.' });
    }
});

// @route   GET /api/coupons/options
// @desc    Lightweight list of active Product Categories & Brands + product pairs for Admin Coupon selector
router.get('/options', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        let products = [];
        if (mongoose.connection.readyState === 1) {
            products = await Product.find({}, 'cat filter').lean();
        } else {
            try {
                const local = require('../extracted_products');
                if (Array.isArray(local)) products = local;
            } catch (e) {}
        }

        const catCounts = new Map();
        const brandCounts = new Map();
        const pairs = [];

        for (const p of products) {
            const cKey = normalizeCategoryKey(p.filter);
            const bKey = normalizeBrandKey(p.cat);
            if (cKey) catCounts.set(cKey, (catCounts.get(cKey) || 0) + 1);
            if (bKey) brandCounts.set(bKey, (brandCounts.get(bKey) || 0) + 1);
            pairs.push([bKey, cKey]);
        }

        const categories = Array.from(catCounts.entries())
            .map(([key, count]) => ({ key, label: formatCategoryLabel(key), count }))
            .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

        const brands = Array.from(brandCounts.entries())
            .map(([key, count]) => ({ key, label: formatBrandLabel(key), count }))
            .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

        return res.json({
            totalProducts: products.length,
            categories,
            brands,
            pairs
        });
    } catch (err) {
        console.error('GET Coupon Options Error:', err.message);
        return res.status(500).json({ message: 'Failed to load category and brand options.' });
    }
});

// @route   GET /api/coupons
// @desc    List all coupon codes with full details & derived status (Admin Only)
router.get('/', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        const coupons = await Coupon.find({}).sort({ createdAt: -1 }).lean();
        const nowMs = Date.now();
        const enriched = coupons.map(c => enrichCouponPayload(c, nowMs));
        return res.json(enriched);
    } catch (err) {
        console.error('GET Coupons Error:', err.message);
        return res.status(500).json({ message: 'Failed to load coupon codes.' });
    }
});

// @route   POST /api/coupons
// @desc    Create a custom or randomly generated coupon code (Admin Only)
router.post('/', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        const discountType = String(req.body.discountType || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
        const discountValue = Number(req.body.discountValue);

        if (!Number.isFinite(discountValue) || discountValue <= 0) {
            return res.status(400).json({ message: 'Please enter a valid positive discount amount.' });
        }
        if (discountType === 'percent' && discountValue > 100) {
            return res.status(400).json({ message: 'Percentage discount must be between 1% and 100%.' });
        }

        if (!req.body.expiresAt) {
            return res.status(400).json({ message: 'Please select an expiry date for the coupon.' });
        }

        let expiresAtDate;
        const rawExpiry = String(req.body.expiresAt).trim();
        // If YYYY-MM-DD date-only input is sent, expire at end of that day (Sri Lanka UTC+05:30)
        if (/^\d{4}-\d{2}-\d{2}$/.test(rawExpiry)) {
            expiresAtDate = new Date(`${rawExpiry}T23:59:59+05:30`);
        } else {
            expiresAtDate = new Date(rawExpiry);
        }

        if (isNaN(expiresAtDate.getTime())) {
            return res.status(400).json({ message: 'Invalid expiry date format.' });
        }
        if (expiresAtDate.getTime() <= Date.now()) {
            return res.status(400).json({ message: 'Expiry date must be in the future.' });
        }

        let code = normalizeCode(req.body.code);
        if (!code || req.body.generateRandom) {
            let attempts = 0;
            do {
                code = generateRandomCode('BIB');
                const exists = await Coupon.exists({ code });
                if (!exists) break;
                attempts++;
            } while (attempts < 10);
        } else {
            if (code.length < 3 || code.length > 32) {
                return res.status(400).json({ message: 'Coupon code must be between 3 and 32 characters.' });
            }
            if (!/^[A-Z0-9_-]+$/.test(code)) {
                return res.status(400).json({ message: 'Coupon code can only contain letters, numbers, hyphens (-), and underscores (_).' });
            }
            const duplicate = await Coupon.findOne({ code }).lean();
            if (duplicate) {
                return res.status(400).json({ message: `Coupon code "${code}" already exists. Please choose another code.` });
            }
        }

        const minOrderAmount = req.body.minOrderAmount !== undefined && req.body.minOrderAmount !== ''
            ? Math.max(0, Number(req.body.minOrderAmount) || 0)
            : 0;

        let maxUses = null;
        if (req.body.maxUses !== undefined && req.body.maxUses !== null && String(req.body.maxUses).trim() !== '') {
            const parsedMax = parseInt(req.body.maxUses, 10);
            if (!Number.isFinite(parsedMax) || parsedMax < 1) {
                return res.status(400).json({ message: 'Max uses must be a whole number of at least 1 (or leave blank for unlimited).' });
            }
            maxUses = parsedMax;
        }

        const applicableCategories = normalizeCategoryList(req.body.applicableCategories || []);
        const applicableBrands = normalizeBrandList(req.body.applicableBrands || []);

        const coupon = new Coupon({
            code,
            discountType,
            discountValue: Math.round(discountValue * 100) / 100,
            expiresAt: expiresAtDate,
            isActive: true,
            cancelledAt: null,
            minOrderAmount,
            maxUses,
            usedCount: 0,
            applicableCategories,
            applicableBrands,
            note: String(req.body.note || '').trim().slice(0, 120)
        });

        const saved = await coupon.save();
        const plain = saved.toObject();
        return res.status(201).json(enrichCouponPayload(plain));
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(400).json({ message: 'This coupon code already exists. Please use a different code.' });
        }
        console.error('Create Coupon Error:', err.message);
        return res.status(500).json({ message: 'Failed to create coupon code: ' + err.message });
    }
});

// @route   POST /api/coupons/:id/cancel
// @desc    Cancel / deactivate an active coupon code (Admin Only)
router.post('/:id/cancel', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'Invalid coupon ID.' });
        }
        const updated = await Coupon.findByIdAndUpdate(
            req.params.id,
            { $set: { isActive: false, cancelledAt: new Date() } },
            { new: true }
        ).lean();
        if (!updated) {
            return res.status(404).json({ message: 'Coupon not found.' });
        }
        return res.json(enrichCouponPayload(updated));
    } catch (err) {
        console.error('Cancel Coupon Error:', err.message);
        return res.status(500).json({ message: 'Failed to cancel coupon.' });
    }
});

// @route   POST /api/coupons/:id/reactivate
// @desc    Reactivate a cancelled coupon if not expired (Admin Only)
router.post('/:id/reactivate', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'Invalid coupon ID.' });
        }
        const existing = await Coupon.findById(req.params.id).lean();
        if (!existing) {
            return res.status(404).json({ message: 'Coupon not found.' });
        }
        if (new Date(existing.expiresAt).getTime() <= Date.now()) {
            return res.status(400).json({ message: 'Cannot reactivate an expired coupon. Create a new coupon with a future expiry date.' });
        }
        const updated = await Coupon.findByIdAndUpdate(
            req.params.id,
            { $set: { isActive: true, cancelledAt: null } },
            { new: true }
        ).lean();
        return res.json(enrichCouponPayload(updated));
    } catch (err) {
        console.error('Reactivate Coupon Error:', err.message);
        return res.status(500).json({ message: 'Failed to reactivate coupon.' });
    }
});

// @route   DELETE /api/coupons/:id
// @desc    Permanently delete a coupon code (Admin Only)
router.delete('/:id', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'Invalid coupon ID.' });
        }
        const deleted = await Coupon.findByIdAndDelete(req.params.id);
        if (!deleted) {
            return res.status(404).json({ message: 'Coupon not found.' });
        }
        return res.json({ message: `Coupon "${deleted.code}" deleted successfully.` });
    } catch (err) {
        console.error('Delete Coupon Error:', err.message);
        return res.status(500).json({ message: 'Failed to delete coupon.' });
    }
});

router.evaluateCouponServerSide = evaluateCouponServerSide;
router.computeCouponDiscount = computeCouponDiscount;
router.computeCouponStatus = computeCouponStatus;

module.exports = router;

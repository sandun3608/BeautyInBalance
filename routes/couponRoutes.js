const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const { protect, adminOnly } = require('../middleware/auth');

const setNoCacheHeaders = (res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
};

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

const evaluateCouponServerSide = async (rawCode, itemsSubtotal) => {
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

    const subtotalNum = Math.max(0, Number(itemsSubtotal) || 0);
    const minOrder = Math.max(0, Number(coupon.minOrderAmount) || 0);
    if (minOrder > 0 && subtotalNum < minOrder) {
        return {
            valid: false,
            statusCode: 400,
            message: `Minimum order of Rs. ${minOrder.toLocaleString()} is required to use this coupon.`
        };
    }

    const discountAmount = computeCouponDiscount(coupon, subtotalNum);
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
            note: coupon.note || ''
        },
        discountAmount
    };
};

// @route   POST /api/coupons/validate
// @desc    Validate a coupon code for checkout (Public)
router.post('/validate', async (req, res) => {
    setNoCacheHeaders(res);
    try {
        const result = await evaluateCouponServerSide(req.body.code, req.body.subtotal);
        if (!result.valid) {
            return res.status(result.statusCode || 400).json({
                valid: false,
                message: result.message
            });
        }
        return res.json({
            valid: true,
            coupon: result.coupon,
            discountAmount: result.discountAmount
        });
    } catch (err) {
        console.error('Coupon Validate Error:', err.message);
        return res.status(500).json({ valid: false, message: 'Unable to validate coupon right now. Please try again.' });
    }
});

// @route   GET /api/coupons
// @desc    List all coupon codes with full details & derived status (Admin Only)
router.get('/', protect, adminOnly, async (req, res) => {
    setNoCacheHeaders(res);
    try {
        const coupons = await Coupon.find({}).sort({ createdAt: -1 }).lean();
        const nowMs = Date.now();
        const enriched = coupons.map(c => ({
            ...c,
            status: computeCouponStatus(c, nowMs)
        }));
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
            note: String(req.body.note || '').trim().slice(0, 120)
        });

        const saved = await coupon.save();
        const plain = saved.toObject();
        return res.status(201).json({
            ...plain,
            status: computeCouponStatus(plain)
        });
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
        return res.json({ ...updated, status: computeCouponStatus(updated) });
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
        return res.json({ ...updated, status: computeCouponStatus(updated) });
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

const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema({
    code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true,
        index: true
    },
    discountType: {
        type: String,
        enum: ['percent', 'fixed'],
        default: 'percent'
    },
    discountValue: {
        type: Number,
        required: true,
        min: 0
    },
    expiresAt: {
        type: Date,
        required: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    cancelledAt: {
        type: Date,
        default: null
    },
    minOrderAmount: {
        type: Number,
        default: 0,
        min: 0
    },
    maxUses: {
        type: Number,
        default: null
    },
    usedCount: {
        type: Number,
        default: 0,
        min: 0
    },
    applicableCategories: {
        type: [String],
        default: []
    },
    applicableBrands: {
        type: [String],
        default: []
    },
    note: {
        type: String,
        default: '',
        trim: true
    }
}, { timestamps: true });

module.exports = mongoose.model('Coupon', couponSchema);

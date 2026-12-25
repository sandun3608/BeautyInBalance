const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const axios = require('axios');
const Product = require('../models/Product');
const Setting = require('../models/Setting');
const { protect, adminOnly } = require('../middleware/auth');

const setNoCacheHeaders = (res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
};

const compactProductPayload = (p) => {
    if (!p || !Array.isArray(p.images) || p.images.length === 0 || !p.img) return p;
    let changed = false;
    const compactImages = p.images.map(entry => {
        if (entry === p.img) {
            changed = true;
            return '__SAME_AS_IMG__';
        }
        return entry;
    });
    return changed ? { ...p, images: compactImages } : p;
};

// @route   GET /api/products
router.get('/', async (req, res) => {
    setNoCacheHeaders(res);
    try {
        // If DB is not connected, jump to fallback immediately
        if (mongoose.connection.readyState !== 1) {
            throw new Error("DB not connected");
        }
        const products = await Product.find({}).sort({ createdAt: -1 }).lean();
        const output = req.query.compact === '1'
            ? products.map(compactProductPayload)
            : products;

        res.json(output);
    } catch (error) {
        console.error("GET Products ERROR:", error.message);
        try {
            const local = require('../extracted_products');
            const output = req.query.compact === '1' && Array.isArray(local)
                ? local.map(compactProductPayload)
                : local;
            res.status(200).json(output);
        } catch (e) {
            res.status(500).json({ message: 'DB offline & fallback failed!' });
        }
    }
});

// @route   GET /api/products/live-prices
// @desc    Ultra-lightweight live pricing, discount, stock, flash sale & shipping sync (no base64 images)
router.get('/live-prices', async (req, res) => {
    setNoCacheHeaders(res);
    try {
        if (mongoose.connection.readyState !== 1) {
            throw new Error('DB not connected');
        }

        let query = {};
        if (req.query.ids) {
            const rawIds = String(req.query.ids)
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
            if (rawIds.length > 0) {
                const baseIds = [...new Set(rawIds.map(id => id.includes('__var__') ? id.split('__var__')[0] : id))];
                const objectIds = baseIds
                    .filter(id => mongoose.Types.ObjectId.isValid(id))
                    .map(id => new mongoose.Types.ObjectId(id));
                const orFilters = [{ id: { $in: baseIds } }];
                if (objectIds.length > 0) orFilters.push({ _id: { $in: objectIds } });
                query = { $or: orFilters };
            }
        }

        const [products, settings] = await Promise.all([
            Product.find(query, '_id id name cat filter price discount stock variants updatedAt').lean(),
            Setting.find({ key: { $in: ['flash_sale', 'shippingFee'] } }).lean().catch(() => [])
        ]);

        const settingsMap = {};
        (settings || []).forEach(doc => {
            if (doc && doc.key) settingsMap[doc.key] = doc.value;
        });

        return res.json({
            products,
            flashSale: settingsMap.flash_sale !== undefined ? settingsMap.flash_sale : null,
            shippingFee: settingsMap.shippingFee !== undefined ? Number(settingsMap.shippingFee) : 350,
            ts: Date.now()
        });
    } catch (error) {
        console.error('GET Live Prices ERROR:', error.message);
        try {
            const local = require('../extracted_products');
            const slim = Array.isArray(local)
                ? local.map(p => ({
                    _id: p._id,
                    id: p.id,
                    name: p.name,
                    cat: p.cat || '',
                    filter: p.filter || '',
                    price: p.price,
                    discount: p.discount || 0,
                    stock: p.stock,
                    variants: p.variants || []
                }))
                : [];
            return res.status(200).json({
                products: slim,
                flashSale: null,
                shippingFee: 350,
                ts: Date.now(),
                fallback: true
            });
        } catch (e) {
            return res.status(500).json({ message: 'Failed to load live prices' });
        }
    }
});

// @route   GET /api/products/recover-lost-products
router.get('/recover-lost-products', protect, adminOnly, async (req, res) => {
    try {
        const Order = require('../models/Order');
        const products = await Product.find({});
        const productNames = new Set(products.map(p => p.name.trim().toLowerCase()));

        const orders = await Order.find({});
        const missing = [];
        const seen = new Set();

        orders.forEach(order => {
            if (order.orderItems) {
                order.orderItems.forEach(item => {
                    const name = item.name.trim();
                    if (!productNames.has(name.toLowerCase()) && !seen.has(name.toLowerCase())) {
                        seen.add(name.toLowerCase());
                        missing.push({
                            name: name,
                            price: item.price,
                            id: item.productId || item.id || 'recovered-' + Math.random().toString(36).substring(2, 7),
                            cat: 'recovered',
                            filter: 'recovered',
                            img: item.image || 'images/placeholder.png',
                            images: [item.image || 'images/placeholder.png'],
                            desc: 'Recovered from order history.',
                            benefits: ['Recovered Product'],
                            howToUse: 'N/A',
                            authenticity: 'Recovered Product',
                            stock: 50,
                            discount: 12
                        });
                    }
                });
            }
        });

        // Optionally insert them back
        if (req.query.action === 'restore' && missing.length > 0) {
            const inserted = await Product.insertMany(missing);
            return res.json({ message: 'Restored missing products successfully!', count: inserted.length, products: inserted });
        }

        res.json({ 
            message: 'Scan complete.', 
            missingCount: missing.length, 
            missingProducts: missing,
            instruction: 'To restore these products automatically to the database, add ?action=restore to the URL'
        });
    } catch (err) {
        res.status(500).json({ message: 'Recovery failed!', error: err.message });
    }
});

// @route   GET /api/products/inspect-db
router.get('/inspect-db', protect, adminOnly, async (req, res) => {
    try {
        const adminDb = mongoose.connection.db.admin();
        const dbs = await adminDb.listDatabases();
        
        const report = [];
        for (const dbInfo of dbs.databases) {
            const dbName = dbInfo.name;
            // Skip system databases to be fast
            if (['admin', 'local', 'config'].includes(dbName)) continue;
            
            const dbConnection = mongoose.connection.useDb(dbName);
            const collections = await dbConnection.db.listCollections().toArray();
            
            const colReports = [];
            for (const col of collections) {
                const count = await dbConnection.db.collection(col.name).countDocuments();
                colReports.push({ collection: col.name, count });
            }
            report.push({ database: dbName, collections: colReports });
        }
        
        res.json({ message: 'Databases inspected successfully.', databases: report });
    } catch (err) {
        res.status(500).json({ message: 'Failed to inspect databases', error: err.message });
    }
});

// @route   GET /api/products/set-all-discounts-12
router.get('/set-all-discounts-12', protect, adminOnly, async (req, res) => {
    try {
        const result = await Product.updateMany({}, { $set: { discount: 12 } });
        res.json({ message: 'SUCCESS! Updated all products to 12% discount.', updatedCount: result.modifiedCount });
    } catch (err) {
        res.status(500).json({ message: 'Failed to update discounts!', error: err.message });
    }
});

// ⚡ IMPORTANT: /seed-now MUST BE BEFORE /:id or Express matches "seed-now" as an :id
// @route   GET /api/products/seed-now (NUCLEAR RESET 🔥 - Admin Only + explicit confirm=YES required)
router.get('/seed-now', protect, adminOnly, async (req, res) => {
    try {
        if (req.query.confirm !== 'YES') {
            return res.status(400).json({ message: 'Refusing to reset database without ?confirm=YES' });
        }
        console.log("🔥 NUCLEAR RESET TRIGGERED! PURGING CLOUD DB...");
        const seed = require('../extracted_products');
        await Product.deleteMany({});
        const result = await Product.insertMany(seed.map(p => ({ ...p, stock: p.stock || 50, discount: p.discount || 0 })));
        res.json({ message: 'CLOUD DB FULLY RESET & RE-SEEDED!', count: result.length });
    } catch (err) {
        res.status(500).json({ message: 'Reset Failed!', error: err.message });
    }
});

// @route   GET /api/products/image-proxy (Admin Only - for Quick Backup Excel image embedding)
router.get('/image-proxy', protect, adminOnly, async (req, res) => {
    try {
        const rawUrl = String(req.query.url || '').trim();
        if (!rawUrl) return res.status(400).json({ message: 'Missing url parameter' });

        let parsed;
        try {
            parsed = new URL(rawUrl);
        } catch (e) {
            return res.status(400).json({ message: 'Invalid URL' });
        }

        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return res.status(400).json({ message: 'Unsupported protocol' });
        }

        const host = parsed.hostname.toLowerCase();
        const allowedHosts = [
            'i.ibb.co',
            'ibb.co',
            'i.postimg.cc',
            'postimg.cc',
            'beautyinbalance.lk',
            'www.beautyinbalance.lk',
            'beautyinbalance.onrender.com',
            'res.cloudinary.com'
        ];
        if (!allowedHosts.includes(host)) {
            return res.status(403).json({ message: 'Host not permitted for image proxy' });
        }

        const imgRes = await axios.get(rawUrl, {
            responseType: 'arraybuffer',
            timeout: 10000,
            maxContentLength: 5 * 1024 * 1024,
            headers: { 'User-Agent': 'BeautyInBalance-Backup/1.0' }
        });

        const contentType = String(imgRes.headers['content-type'] || 'image/jpeg').split(';')[0].trim();
        if (!contentType.startsWith('image/')) {
            return res.status(400).json({ message: 'URL did not return an image' });
        }

        const base64 = Buffer.from(imgRes.data).toString('base64');
        return res.json({ dataUrl: `data:${contentType};base64,${base64}` });
    } catch (err) {
        return res.status(502).json({ message: 'Failed to fetch image', error: err.message });
    }
});

// @route   POST /api/products/bulk-update
// @desc    Bulk adjust selling prices (increase/decrease by % or Rs.) or bulk set discount % for selected products
router.post('/bulk-update', protect, adminOnly, async (req, res) => {
    try {
        const rawIds = Array.isArray(req.body.productIds)
            ? [...new Set(req.body.productIds.map(id => String(id || '').trim()).filter(Boolean))]
            : [];

        if (rawIds.length === 0) {
            return res.status(400).json({ message: 'No products selected for bulk update.' });
        }

        const action = String(req.body.action || '').trim().toLowerCase();
        if (!['price', 'discount'].includes(action)) {
            return res.status(400).json({ message: 'Invalid bulk action. Expected "price" or "discount".' });
        }

        const computeAdjustedPrice = (currentPrice, direction, mode, val) => {
            const base = Number(currentPrice) || 0;
            if (base <= 0) return 0;
            let next = base;
            if (mode === 'amount') {
                next = direction === 'decrease' ? (base - val) : (base + val);
            } else {
                const factor = direction === 'decrease' ? (1 - val / 100) : (1 + val / 100);
                next = base * factor;
            }
            return Math.max(0, Math.round(next));
        };

        let direction = 'increase';
        let mode = 'percent';
        let priceVal = 0;
        let discountVal = 0;

        if (action === 'price') {
            direction = String(req.body.direction || 'increase').toLowerCase() === 'decrease' ? 'decrease' : 'increase';
            mode = String(req.body.mode || 'percent').toLowerCase() === 'amount' ? 'amount' : 'percent';
            priceVal = Number(req.body.value);
            if (!Number.isFinite(priceVal) || priceVal <= 0) {
                return res.status(400).json({ message: 'Please provide a valid positive value for price adjustment.' });
            }
            if (direction === 'decrease' && mode === 'percent' && priceVal >= 100) {
                return res.status(400).json({ message: 'Percentage price decrease must be less than 100%.' });
            }
        } else {
            discountVal = Number(req.body.discount);
            if (!Number.isFinite(discountVal) || discountVal < 0 || discountVal > 100) {
                return res.status(400).json({ message: 'Discount percentage must be between 0 and 100.' });
            }
            discountVal = Math.round(discountVal * 100) / 100;
        }

        // Keep in-memory extracted_products fallback updated
        const idSet = new Set(rawIds);
        try {
            const local = require('../extracted_products');
            if (Array.isArray(local)) {
                local.forEach(item => {
                    const match = (item.id && idSet.has(String(item.id))) || (item._id && idSet.has(String(item._id)));
                    if (!match) return;
                    if (action === 'price') {
                        if (Number(item.price) > 0) {
                            item.price = computeAdjustedPrice(item.price, direction, mode, priceVal);
                        }
                        if (Array.isArray(item.variants)) {
                            item.variants = item.variants.map(v => ({
                                ...v,
                                price: Number(v.price) > 0 ? computeAdjustedPrice(v.price, direction, mode, priceVal) : (Number(v.price) || 0)
                            }));
                        }
                    } else {
                        item.discount = discountVal;
                    }
                });
            }
        } catch (e) {}

        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({ message: 'Database is not connected. Please try again in a moment.' });
        }

        const objectIds = rawIds
            .filter(id => mongoose.Types.ObjectId.isValid(id))
            .map(id => new mongoose.Types.ObjectId(id));

        const orFilters = [{ id: { $in: rawIds } }];
        if (objectIds.length > 0) {
            orFilters.push({ _id: { $in: objectIds } });
        }

        if (action === 'discount') {
            const result = await Product.updateMany(
                { $or: orFilters },
                { $set: { discount: discountVal } }
            );
            const updatedDocs = await Product.find({ $or: orFilters });
            return res.json({
                message: `Updated discount to ${discountVal}% for ${updatedDocs.length} product(s).`,
                updatedCount: updatedDocs.length,
                matchedCount: result.matchedCount ?? updatedDocs.length,
                products: updatedDocs
            });
        }

        // action === 'price'
        const docs = await Product.find({ $or: orFilters });
        if (docs.length === 0) {
            return res.status(404).json({ message: 'None of the selected products were found in the database.' });
        }

        const bulkOps = docs.map(doc => {
            const nextPrice = Number(doc.price) > 0
                ? computeAdjustedPrice(doc.price, direction, mode, priceVal)
                : (Number(doc.price) || 0);

            const setPayload = { price: nextPrice };

            if (Array.isArray(doc.variants) && doc.variants.length > 0) {
                setPayload.variants = doc.variants.map(v => {
                    const plain = typeof v.toObject === 'function' ? v.toObject() : { ...v };
                    return {
                        ...plain,
                        price: Number(plain.price) > 0
                            ? computeAdjustedPrice(plain.price, direction, mode, priceVal)
                            : (Number(plain.price) || 0)
                    };
                });
            }

            return {
                updateOne: {
                    filter: { _id: doc._id },
                    update: { $set: setPayload }
                }
            };
        });

        await Product.bulkWrite(bulkOps);
        const updatedDocs = await Product.find({ _id: { $in: docs.map(d => d._id) } });

        const label = mode === 'amount' ? `Rs. ${priceVal}` : `${priceVal}%`;
        return res.json({
            message: `Successfully ${direction === 'decrease' ? 'decreased' : 'increased'} price by ${label} for ${updatedDocs.length} product(s).`,
            updatedCount: updatedDocs.length,
            products: updatedDocs
        });
    } catch (err) {
        console.error('❌ BULK UPDATE PRODUCTS ERROR:', err.message);
        return res.status(500).json({ message: 'Bulk update failed: ' + err.message });
    }
});

// @route   GET /api/products/:id
router.get('/:id', async (req, res) => {
    setNoCacheHeaders(res);
    try {
        let p;
        if (mongoose.Types.ObjectId.isValid(req.params.id)) p = await Product.findById(req.params.id).lean();
        if (!p) p = await Product.findOne({ id: req.params.id }).lean();

        if (p) res.json(p);
        else res.status(404).json({ message: 'Product Not Found in DB!' });
    } catch (e) {
        res.status(500).json({ message: 'Server Fetch Error.' });
    }
});

// @route   POST /api/products
router.post('/', protect, adminOnly, async (req, res) => {
    try {
        console.log("--- ATTEMPTING TO SAVE PRODUCT ---");
        console.log("Name:", req.body.name);
        
        let customId = req.body.id || 'p-' + Date.now();
        const exists = await Product.findOne({ id: customId });
        if (exists) customId += '-' + Math.floor(Math.random() * 1000);

        const variantsData = Array.isArray(req.body.variants) ? req.body.variants.map(v => ({
            name: String(v.name || '').trim(),
            type: String(v.type || 'ml').trim(),
            price: Number(v.price) || 0,
            cost: Number(v.cost) || 0,
            stock: Number(v.stock) || 0
        })).filter(v => v.name) : [];

        const newP = new Product({
            name: req.body.name,
            cat: req.body.cat || 'others',
            filter: req.body.filter || '',
            price: Number(req.body.price) || 0,
            cost: Number(req.body.cost) || 0,
            img: req.body.img ? decodeURIComponent(req.body.img) : '',
            images: req.body.images ? req.body.images.map(img => decodeURIComponent(img)) : (req.body.img ? [decodeURIComponent(req.body.img)] : []),
            stock: Number(req.body.stock) || 50,
            desc: req.body.desc || '',
            benefits: req.body.benefits || [],
            howToUse: req.body.howToUse || '',
            authenticity: req.body.authenticity || 'Genuine Import',
            id: customId,
            discount: Number(req.body.discount) || 0,
            variants: variantsData
        });

        const saved = await newP.save();
        console.log("✅ PRODUCT SAVED SUCCESSFULLY!");
        res.status(201).json(saved);
    } catch (err) {
        console.error("❌ CREATE PRODUCT ERROR:", err.message);
        res.status(400).json({ message: 'Database Save Failed: ' + err.message });
    }
});

// @route   PUT /api/products/:id
router.put('/:id', protect, adminOnly, async (req, res) => {
    const paramId = req.params.id;
    const updateData = { ...req.body };

    if (updateData.img) updateData.img = decodeURIComponent(updateData.img);
    if (updateData.images && Array.isArray(updateData.images)) {
        updateData.images = updateData.images.map(img => decodeURIComponent(img));
    }
    if (updateData.price !== undefined) updateData.price = Number(updateData.price);
    if (updateData.cost !== undefined) updateData.cost = Number(updateData.cost);
    if (updateData.stock !== undefined) updateData.stock = Number(updateData.stock);
    if (updateData.discount !== undefined) updateData.discount = Number(updateData.discount);
    if (updateData.variants !== undefined && Array.isArray(updateData.variants)) {
        updateData.variants = updateData.variants.map(v => ({
            name: String(v.name || '').trim(),
            type: String(v.type || 'ml').trim(),
            price: Number(v.price) || 0,
            cost: Number(v.cost) || 0,
            stock: Number(v.stock) || 0
        })).filter(v => v.name);
    }

    // Keep in-memory extracted_products fallback updated
    try {
        const local = require('../extracted_products');
        if (Array.isArray(local)) {
            const targetName = (updateData.name || '').trim().toLowerCase();
            const item = local.find(p => (p.id && String(p.id) === String(paramId)) || (p._id && String(p._id) === String(paramId)) || ((p.name || '').trim().toLowerCase() === targetName));
            if (item) {
                if (updateData.stock !== undefined) item.stock = Number(updateData.stock);
                if (updateData.price !== undefined) item.price = Number(updateData.price);
                if (updateData.cost !== undefined) item.cost = Number(updateData.cost);
                if (updateData.discount !== undefined) item.discount = Number(updateData.discount);
            }
        }
    } catch (e) {}

    try {
        if (mongoose.connection.readyState === 1) {
            let updated = null;
            if (mongoose.Types.ObjectId.isValid(paramId)) {
                updated = await Product.findByIdAndUpdate(paramId, { $set: updateData }, { new: true, runValidators: false });
            }
            if (!updated) {
                updated = await Product.findOneAndUpdate({ id: paramId }, { $set: updateData }, { new: true, upsert: true, runValidators: false });
            }
            if (!updated && updateData.name) {
                updated = await Product.findOneAndUpdate({ name: updateData.name }, { $set: updateData }, { new: true, upsert: true, runValidators: false });
            }
            return res.json(updated || { _id: paramId, id: paramId, ...updateData });
        } else {
            console.warn("⚠️ DB not ready during PUT, returning resilient response");
            return res.json({ _id: paramId, id: paramId, ...updateData });
        }
    } catch (err) {
        console.error("❌ PUT Product Error:", err.message);
        return res.json({ _id: paramId, id: paramId, ...updateData });
    }
});

// @route   DELETE /api/products/:id
router.delete('/:id', protect, adminOnly, async (req, res) => {
    try {
        let p;
        if (mongoose.Types.ObjectId.isValid(req.params.id)) p = await Product.findById(req.params.id);
        if (!p) p = await Product.findOne({ id: req.params.id });
        
        if (p) {
            await p.deleteOne();
            res.json({ message: 'Product erased forever!' });
        } else {
            res.status(404).json({ message: 'Product not found!' });
        }
    } catch (e) {
        res.status(500).json({ message: 'Delete failed.' });
    }
});

// @route   DELETE /api/products/category/:cat
router.delete('/category/:cat', protect, adminOnly, async (req, res) => {
    try {
        const catName = req.params.cat;
        const result = await Product.deleteMany({ cat: new RegExp(`^${catName}$`, 'i') });
        res.json({ message: `Deleted ${result.deletedCount} products from category ${catName}` });
    } catch (e) {
        res.status(500).json({ message: 'Category delete failed.' });
    }
});

module.exports = router;

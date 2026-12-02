// ============================================================================
// Beauty in Balance — Admin Quick Backup Center
// Generates 3 separate formatted Excel (.xlsx) files:
//   1. Inventory Backup with embedded product images
//   2. Orders Backup (Orders Summary + Order Items Detail)
//   3. Revenue & Profit Report (Overview + Payment Methods + Monthly + Daily + Top Products)
// 100% read-only against backend APIs — never modifies database data.
// ============================================================================
(function () {
  'use strict';

  const EXCELJS_CDN = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
  let backupRunning = false;

  function getAuthToken() {
    return (
      localStorage.getItem('userToken') ||
      localStorage.getItem('token') ||
      localStorage.getItem('adminToken') ||
      ''
    );
  }

  function getApiBaseUrl() {
    if (typeof window.getApiBase === 'function') return window.getApiBase();
    if (window.BASE_URL) return window.BASE_URL;
    return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? 'http://localhost:5000/api'
      : 'https://beautyinbalance.onrender.com/api';
  }

  function getDateStamp() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }

  function setProgress(percent, message, tone) {
    const wrap = document.getElementById('qb-progress-wrap');
    const bar = document.getElementById('qb-progress-bar');
    const txt = document.getElementById('qb-status-text');
    if (wrap) wrap.style.display = 'block';
    if (bar) {
      bar.style.width = `${Math.max(0, Math.min(100, Math.round(percent)))}%`;
      bar.style.background =
        tone === 'error'
          ? 'linear-gradient(90deg, #ef4444, #dc2626)'
          : tone === 'success'
            ? 'linear-gradient(90deg, #10b981, #059669)'
            : 'linear-gradient(90deg, #b58646, #d4a76a)';
    }
    if (txt) {
      txt.textContent = message;
      txt.style.color = tone === 'error' ? '#dc2626' : tone === 'success' ? '#059669' : '#374151';
    }
  }

  function setButtonsDisabled(disabled) {
    backupRunning = disabled;
    const ids = ['qb-btn-all', 'qb-btn-inventory', 'qb-btn-orders', 'qb-btn-revenue'];
    ids.forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.disabled = disabled;
        btn.style.opacity = disabled ? '0.6' : '1';
        btn.style.cursor = disabled ? 'not-allowed' : 'pointer';
      }
    });
  }

  function ensureExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${EXCELJS_CDN}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.ExcelJS));
        existing.addEventListener('error', () => reject(new Error('Failed to load ExcelJS library')));
        return;
      }
      const script = document.createElement('script');
      script.src = EXCELJS_CDN;
      script.onload = () => {
        if (window.ExcelJS) resolve(window.ExcelJS);
        else reject(new Error('ExcelJS failed to initialize'));
      };
      script.onerror = () => reject(new Error('Unable to load ExcelJS from CDN. Check internet connection.'));
      document.head.appendChild(script);
    });
  }

  function triggerDownloadBlob(buffer, filename) {
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function fetchLiveData(needProducts, needOrders) {
    const base = getApiBaseUrl();
    const token = getAuthToken();
    const headers = token ? { Authorization: 'Bearer ' + token } : {};

    let products = [];
    let orders = [];

    if (needProducts) {
      const res = await fetch(`${base}/products?cb=${Date.now()}`, { headers, cache: 'no-store' });
      if (!res.ok) throw new Error(`Failed to fetch inventory (${res.status})`);
      const data = await res.json();
      products = Array.isArray(data) ? data : [];
    }

    if (needOrders) {
      const res = await fetch(`${base}/orders?cb=${Date.now()}`, { headers, cache: 'no-store' });
      if (!res.ok) throw new Error(`Failed to fetch orders (${res.status})`);
      const data = await res.json();
      orders = Array.isArray(data) ? data : [];
    }

    return { products, orders };
  }

  // Convert any product image (data:image/webp, jpeg, png, relative path, or external URL)
  // to a crisp 120x120 PNG base64 string for ExcelJS embedding.
  function renderImgElementToPngBase64(imgUrl, useAnonymousCors) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (useAnonymousCors) img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => reject(new Error('Image load timeout')), 9000);

      img.onload = () => {
        clearTimeout(timer);
        try {
          const maxDim = 120;
          const nw = img.naturalWidth || maxDim;
          const nh = img.naturalHeight || maxDim;
          const scale = Math.min(maxDim / nw, maxDim / nh, 1);
          const w = Math.max(1, Math.round(nw * scale));
          const h = Math.max(1, Math.round(nh * scale));

          const canvas = document.createElement('canvas');
          canvas.width = maxDim;
          canvas.height = maxDim;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, maxDim, maxDim);
          const dx = Math.round((maxDim - w) / 2);
          const dy = Math.round((maxDim - h) / 2);
          ctx.drawImage(img, dx, dy, w, h);

          const pngDataUrl = canvas.toDataURL('image/png');
          const b64 = pngDataUrl.split(',')[1];
          if (!b64) return reject(new Error('Empty canvas output'));
          resolve(b64);
        } catch (err) {
          reject(err);
        }
      };

      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Image failed to load'));
      };

      img.src = imgUrl;
    });
  }

  async function resolveImageAsPngBase64(rawSrc) {
    if (!rawSrc || typeof rawSrc !== 'string') return null;
    const src = rawSrc.trim();
    if (!src || src === 'images/placeholder.png') return null;

    // 1. Inline data URL (webp / png / jpeg) -> draw on canvas to normalize to crisp 120x120 PNG
    if (src.startsWith('data:image/')) {
      try {
        return await renderImgElementToPngBase64(src, false);
      } catch (e) {
        return null;
      }
    }

    // 2. Relative local path -> load directly from same origin
    if (!src.startsWith('http://') && !src.startsWith('https://')) {
      try {
        const cleanPath = src
          .replace(/%25/g, '%')
          .replace(/%2B/g, '+')
          .split('/')
          .map((part) => encodeURIComponent(decodeURIComponent(part)))
          .join('/');
        return await renderImgElementToPngBase64(cleanPath, true);
      } catch (e) {
        return null;
      }
    }

    // 3. External http(s) image -> try direct CORS first, then fallback to admin image-proxy
    try {
      return await renderImgElementToPngBase64(src, true);
    } catch (directErr) {
      try {
        const base = getApiBaseUrl();
        const token = getAuthToken();
        const proxyRes = await fetch(`${base}/products/image-proxy?url=${encodeURIComponent(src)}`, {
          headers: token ? { Authorization: 'Bearer ' + token } : {}
        });
        if (!proxyRes.ok) return null;
        const payload = await proxyRes.json();
        if (!payload || !payload.dataUrl) return null;
        return await renderImgElementToPngBase64(payload.dataUrl, false);
      } catch (proxyErr) {
        return null;
      }
    }
  }

  function styleHeaderRow(row, fillArgb) {
    row.height = 28;
    row.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Calibri' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb || 'FF1A1324' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF3A2D4C' } },
        bottom: { style: 'medium', color: { argb: 'FFB58646' } },
        left: { style: 'thin', color: { argb: 'FF3A2D4C' } },
        right: { style: 'thin', color: { argb: 'FF3A2D4C' } }
      };
    });
  }

  function styleDataCell(cell, isEvenRow, horizontal) {
    cell.font = { size: 10.5, name: 'Calibri', color: { argb: 'FF1F2937' } };
    if (isEvenRow) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF8FC' } };
    }
    cell.alignment = { vertical: 'middle', horizontal: horizontal || 'left', wrapText: true };
    cell.border = {
      top: { style: 'hair', color: { argb: 'FFE5E7EB' } },
      bottom: { style: 'hair', color: { argb: 'FFE5E7EB' } },
      left: { style: 'hair', color: { argb: 'FFE5E7EB' } },
      right: { style: 'hair', color: { argb: 'FFE5E7EB' } }
    };
  }

  // Compute order cost/profit cleanly from products list
  function computeOrderCost(order, productsById, productsByName) {
    if (typeof window.calculateOrderFinancials === 'function') {
      try {
        const fin = window.calculateOrderFinancials(order);
        if (fin && typeof fin.totalCost === 'number') {
          return {
            revenue: Number(order.totalPrice || 0),
            cost: Number(fin.totalCost || 0),
            profit: Math.max(0, Number(order.totalPrice || 0) - Number(fin.totalCost || 0))
          };
        }
      } catch (e) {}
    }

    let cost = 0;
    const items = Array.isArray(order.orderItems) ? order.orderItems : [];
    items.forEach((item) => {
      const qty = Math.max(1, Number(item.qty || 1));
      const rawId = String(item.product || '').trim().toLowerCase();
      const baseId = rawId.includes('__var__') ? rawId.split('__var__')[0] : rawId;
      const lowerName = String(item.name || '').trim().toLowerCase();
      const prod = productsById.get(baseId) || productsById.get(rawId) || productsByName.get(lowerName);
      if (prod) {
        let unitCost = 0;
        if (Array.isArray(prod.variants) && prod.variants.length > 0) {
          const mv = prod.variants.find((v) => v && v.name && lowerName.includes(String(v.name).toLowerCase()));
          if (mv && Number(mv.cost) > 0) unitCost = Number(mv.cost);
        }
        if (!unitCost) unitCost = Number(prod.cost || 0);
        cost += unitCost * qty;
      }
    });
    const rev = Number(order.totalPrice || 0);
    return { revenue: rev, cost, profit: Math.max(0, rev - cost) };
  }

  // =========================================================================
  // 1. INVENTORY BACKUP (WITH EMBEDDED PRODUCT IMAGES)
  // =========================================================================
  async function generateInventoryExcel(products, progressStart, progressEnd) {
    const ExcelJS = await ensureExcelJS();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Beauty in Balance Admin';
    workbook.created = new Date();

    const ws = workbook.addWorksheet('Inventory With Images', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });

    ws.columns = [
      { header: 'Image', key: 'image', width: 14 },
      { header: 'Product ID', key: 'id', width: 22 },
      { header: 'Product Name', key: 'name', width: 42 },
      { header: 'Brand / Category', key: 'cat', width: 18 },
      { header: 'Filter / Type', key: 'filter', width: 16 },
      { header: 'Base Price (Rs.)', key: 'price', width: 16 },
      { header: 'Cost Price (Rs.)', key: 'cost', width: 16 },
      { header: 'Discount (%)', key: 'discount', width: 13 },
      { header: 'Final Price (Rs.)', key: 'finalPrice', width: 17 },
      { header: 'Stock', key: 'stock', width: 10 },
      { header: 'Stock Value (Rs.)', key: 'stockValue', width: 18 },
      { header: 'Variants', key: 'variants', width: 30 },
      { header: 'Image Source', key: 'imgSource', width: 34 },
      { header: 'Last Updated', key: 'updatedAt', width: 20 }
    ];

    styleHeaderRow(ws.getRow(1), 'FF1A1324');
    ws.autoFilter = { from: 'B1', to: 'N1' };

    const total = products.length || 1;
    let embeddedCount = 0;
    const pngResults = new Array(products.length).fill(null);

    // Process images in parallel batches of 6 for speed + smooth progress
    const batchSize = 6;
    for (let i = 0; i < products.length; i += batchSize) {
      const batch = products.slice(i, i + batchSize);
      const converted = await Promise.all(
        batch.map((p) => {
          const rawImg = p.img || (Array.isArray(p.images) && p.images[0]) || '';
          return resolveImageAsPngBase64(rawImg);
        })
      );
      converted.forEach((b64, offset) => {
        pngResults[i + offset] = b64;
        if (b64) embeddedCount++;
      });

      const done = Math.min(products.length, i + batch.length);
      const pct = progressStart + ((done / total) * (progressEnd - progressStart) * 0.85);
      setProgress(pct, `Embedding product images (${done}/${products.length})...`);
    }

    products.forEach((p, idx) => {
      const basePrice = Number(p.price || 0);
      const costPrice = Number(p.cost || 0);
      const discount = Number(p.discount || 0);
      const finalPrice = discount > 0 ? Math.round(basePrice * (1 - discount / 100)) : basePrice;
      const stock = Number(p.stock || 0);
      const variantsText =
        Array.isArray(p.variants) && p.variants.length > 0
          ? p.variants
              .map((v) => `${v.name || ''}: Rs.${Number(v.price || basePrice).toLocaleString()} (Stock: ${Number(v.stock || 0)})`)
              .join(' | ')
          : '';
      const rawImg = p.img || (Array.isArray(p.images) && p.images[0]) || '';
      const imgSourceLabel = rawImg.startsWith('data:')
        ? '[Embedded Base64 Image]'
        : rawImg || '[No Image]';

      const row = ws.addRow({
        image: '',
        id: p.id || String(p._id || ''),
        name: p.name || '',
        cat: p.cat || '',
        filter: p.filter || '',
        price: basePrice,
        cost: costPrice,
        discount: discount,
        finalPrice: finalPrice,
        stock: stock,
        stockValue: finalPrice * stock,
        variants: variantsText,
        imgSource: imgSourceLabel,
        updatedAt: formatDateTime(p.updatedAt || p.createdAt)
      });

      const isEven = idx % 2 === 1;
      row.height = 64;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const align =
          colNumber === 1 || colNumber === 8 || colNumber === 10
            ? 'center'
            : colNumber === 6 || colNumber === 7 || colNumber === 9 || colNumber === 11
              ? 'right'
              : 'left';
        styleDataCell(cell, isEven, align);
      });

      ['price', 'cost', 'finalPrice', 'stockValue'].forEach((key) => {
        row.getCell(key).numFmt = '#,##0';
      });
      row.getCell('discount').numFmt = '0"%"';

      if (stock === 0) {
        row.getCell('stock').font = { bold: true, color: { argb: 'FFDC2626' }, size: 10.5, name: 'Calibri' };
      } else if (stock <= 3) {
        row.getCell('stock').font = { bold: true, color: { argb: 'FFD97706' }, size: 10.5, name: 'Calibri' };
      } else {
        row.getCell('stock').font = { bold: true, color: { argb: 'FF059669' }, size: 10.5, name: 'Calibri' };
      }

      const b64 = pngResults[idx];
      if (b64) {
        const imageId = workbook.addImage({
          base64: b64,
          extension: 'png'
        });
        ws.addImage(imageId, {
          tl: { col: 0.15, row: idx + 1 + 0.08 },
          ext: { width: 74, height: 74 }
        });
      }
    });

    setProgress(progressEnd, `Finalizing Inventory Excel (${products.length} products, ${embeddedCount} images)...`);
    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `BeautyInBalance_Inventory_With_Images_${getDateStamp()}.xlsx`;
    triggerDownloadBlob(buffer, filename);
    return { filename, count: products.length, embeddedCount };
  }

  // =========================================================================
  // 2. ORDERS BACKUP (SUMMARY SHEET + LINE-ITEMS SHEET)
  // =========================================================================
  async function generateOrdersExcel(orders, products, progressStart, progressEnd) {
    const ExcelJS = await ensureExcelJS();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Beauty in Balance Admin';
    workbook.created = new Date();

    const productsById = new Map();
    const productsByName = new Map();
    (products || []).forEach((p) => {
      if (p.id) productsById.set(String(p.id).trim().toLowerCase(), p);
      if (p._id) productsById.set(String(p._id).trim().toLowerCase(), p);
      if (p.name) productsByName.set(String(p.name).trim().toLowerCase(), p);
    });

    // Sheet 1: Orders Summary
    const ws = workbook.addWorksheet('Orders Summary', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });

    ws.columns = [
      { header: 'Order #', key: 'shortId', width: 12 },
      { header: 'Full Order ID', key: 'fullId', width: 26 },
      { header: 'Order Date', key: 'date', width: 20 },
      { header: 'Customer Name', key: 'customer', width: 24 },
      { header: 'Phone', key: 'phone', width: 16 },
      { header: 'Email', key: 'email', width: 28 },
      { header: 'Address', key: 'address', width: 34 },
      { header: 'City', key: 'city', width: 16 },
      { header: 'District', key: 'district', width: 16 },
      { header: 'Items Ordered', key: 'items', width: 46 },
      { header: 'Total Qty', key: 'qty', width: 11 },
      { header: 'Payment Method', key: 'paymentMethod', width: 18 },
      { header: 'Payment Status', key: 'paymentStatus', width: 15 },
      { header: 'Transaction ID', key: 'trnId', width: 22 },
      { header: 'Paid At', key: 'paidAt', width: 20 },
      { header: 'Delivery Status', key: 'deliveryStatus', width: 16 },
      { header: 'Shipping (Rs.)', key: 'shipping', width: 15 },
      { header: 'Order Total (Rs.)', key: 'total', width: 17 },
      { header: 'Est. Cost (Rs.)', key: 'cost', width: 16 },
      { header: 'Est. Profit (Rs.)', key: 'profit', width: 16 }
    ];

    styleHeaderRow(ws.getRow(1), 'FF1A1324');
    ws.autoFilter = { from: 'A1', to: 'T1' };

    // Sheet 2: Line Items Breakdown
    const wsItems = workbook.addWorksheet('Order Items Detail', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });

    wsItems.columns = [
      { header: 'Order #', key: 'shortId', width: 12 },
      { header: 'Order Date', key: 'date', width: 20 },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Phone', key: 'phone', width: 16 },
      { header: 'Product ID', key: 'productId', width: 24 },
      { header: 'Product Name', key: 'productName', width: 42 },
      { header: 'Qty', key: 'qty', width: 8 },
      { header: 'Unit Price (Rs.)', key: 'unitPrice', width: 16 },
      { header: 'Line Total (Rs.)', key: 'lineTotal', width: 16 },
      { header: 'Payment Method', key: 'paymentMethod', width: 18 },
      { header: 'Payment Status', key: 'paymentStatus', width: 14 },
      { header: 'Delivery Status', key: 'deliveryStatus', width: 15 }
    ];

    styleHeaderRow(wsItems.getRow(1), 'FF2D143D');
    wsItems.autoFilter = { from: 'A1', to: 'L1' };

    let itemRowIdx = 0;
    orders.forEach((o, idx) => {
      const shortId = '#' + String(o._id || '').slice(-6).toUpperCase();
      const customer = `${o.customerInfo?.firstName || ''} ${o.customerInfo?.lastName || ''}`.trim() || 'Guest';
      const orderItems = Array.isArray(o.orderItems) ? o.orderItems : [];
      const itemsText = orderItems
        .map((i) => `${i.qty || 1}x ${i.name || 'Item'} (Rs.${Number(i.price || 0).toLocaleString()})`)
        .join(' | ');
      const totalQty = orderItems.reduce((sum, i) => sum + Number(i.qty || 1), 0);
      const fin = computeOrderCost(o, productsById, productsByName);
      const payStatus = o.isPaid ? 'PAID' : 'UNPAID';
      const delStatus = o.isDelivered ? 'Delivered' : 'Pending';
      const dateStr = formatDateTime(o.createdAt);

      const row = ws.addRow({
        shortId,
        fullId: String(o._id || ''),
        date: dateStr,
        customer,
        phone: o.customerInfo?.phone || '',
        email: o.customerInfo?.email || '',
        address: o.customerInfo?.address || '',
        city: o.customerInfo?.city || '',
        district: o.customerInfo?.district || '',
        items: itemsText,
        qty: totalQty,
        paymentMethod: o.paymentMethod || 'Cash on Delivery',
        paymentStatus: payStatus,
        trnId: o.paymentResult?.id || '',
        paidAt: formatDateTime(o.paidAt),
        deliveryStatus: delStatus,
        shipping: Number(o.shippingPrice || 0),
        total: Number(o.totalPrice || 0),
        cost: fin.cost,
        profit: fin.profit
      });

      const isEven = idx % 2 === 1;
      row.height = 24;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const align =
          colNumber === 1 || colNumber === 11 || colNumber === 13 || colNumber === 16
            ? 'center'
            : colNumber >= 17
              ? 'right'
              : 'left';
        styleDataCell(cell, isEven, align);
      });
      ['shipping', 'total', 'cost', 'profit'].forEach((k) => {
        row.getCell(k).numFmt = '#,##0';
      });
      row.getCell('paymentStatus').font = {
        bold: true,
        color: { argb: o.isPaid ? 'FF059669' : 'FFD97706' },
        size: 10.5,
        name: 'Calibri'
      };
      row.getCell('deliveryStatus').font = {
        bold: true,
        color: { argb: o.isDelivered ? 'FF059669' : 'FF6B7280' },
        size: 10.5,
        name: 'Calibri'
      };

      orderItems.forEach((item) => {
        const qty = Number(item.qty || 1);
        const price = Number(item.price || 0);
        const iRow = wsItems.addRow({
          shortId,
          date: dateStr,
          customer,
          phone: o.customerInfo?.phone || '',
          productId: String(item.product || ''),
          productName: item.name || '',
          qty,
          unitPrice: price,
          lineTotal: price * qty,
          paymentMethod: o.paymentMethod || 'Cash on Delivery',
          paymentStatus: payStatus,
          deliveryStatus: delStatus
        });
        const iEven = itemRowIdx % 2 === 1;
        iRow.height = 22;
        iRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          const align =
            colNumber === 1 || colNumber === 7 || colNumber === 11 || colNumber === 12
              ? 'center'
              : colNumber === 8 || colNumber === 9
                ? 'right'
                : 'left';
          styleDataCell(cell, iEven, align);
        });
        iRow.getCell('unitPrice').numFmt = '#,##0';
        iRow.getCell('lineTotal').numFmt = '#,##0';
        itemRowIdx++;
      });
    });

    setProgress(progressEnd, `Finalizing Orders Excel (${orders.length} orders)...`);
    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `BeautyInBalance_Orders_${getDateStamp()}.xlsx`;
    triggerDownloadBlob(buffer, filename);
    return { filename, count: orders.length };
  }

  // =========================================================================
  // 3. REVENUE & FINANCIAL REPORT (MULTI-SHEET ANALYTICS)
  // =========================================================================
  async function generateRevenueExcel(orders, products, progressStart, progressEnd) {
    const ExcelJS = await ensureExcelJS();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Beauty in Balance Admin';
    workbook.created = new Date();

    const productsById = new Map();
    const productsByName = new Map();
    let totalInventoryUnits = 0;
    let totalInventoryRetailVal = 0;
    let totalInventoryCostVal = 0;

    (products || []).forEach((p) => {
      if (p.id) productsById.set(String(p.id).trim().toLowerCase(), p);
      if (p._id) productsById.set(String(p._id).trim().toLowerCase(), p);
      if (p.name) productsByName.set(String(p.name).trim().toLowerCase(), p);

      const st = Number(p.stock || 0);
      const bp = Number(p.price || 0);
      const disc = Number(p.discount || 0);
      const fp = disc > 0 ? Math.round(bp * (1 - disc / 100)) : bp;
      totalInventoryUnits += st;
      totalInventoryRetailVal += fp * st;
      totalInventoryCostVal += Number(p.cost || 0) * st;
    });

    let totalRevenue = 0;
    let totalShipping = 0;
    let totalCost = 0;
    let totalProfit = 0;
    let paidRevenue = 0;
    let unpaidRevenue = 0;
    let deliveredOrders = 0;
    let pendingOrders = 0;

    const byPayment = new Map();
    const byDistrict = new Map();
    const byMonth = new Map();
    const byDay = new Map();
    const byProduct = new Map();

    orders.forEach((o) => {
      const rev = Number(o.totalPrice || 0);
      const ship = Number(o.shippingPrice || 0);
      const fin = computeOrderCost(o, productsById, productsByName);

      totalRevenue += rev;
      totalShipping += ship;
      totalCost += fin.cost;
      totalProfit += fin.profit;

      if (o.isPaid) paidRevenue += rev;
      else unpaidRevenue += rev;

      if (o.isDelivered) deliveredOrders++;
      else pendingOrders++;

      // By Payment Method
      const pm = o.paymentMethod || 'Unknown';
      const pmStat = byPayment.get(pm) || { orders: 0, paidOrders: 0, revenue: 0, paidRev: 0, shipping: 0 };
      pmStat.orders++;
      if (o.isPaid) {
        pmStat.paidOrders++;
        pmStat.paidRev += rev;
      }
      pmStat.revenue += rev;
      pmStat.shipping += ship;
      byPayment.set(pm, pmStat);

      // By District
      const dist = (o.customerInfo?.district || 'Unspecified').trim();
      const dStat = byDistrict.get(dist) || { orders: 0, revenue: 0 };
      dStat.orders++;
      dStat.revenue += rev;
      byDistrict.set(dist, dStat);

      // By Month & Day
      const created = o.createdAt ? new Date(o.createdAt) : null;
      if (created && !isNaN(created.getTime())) {
        const monthKey = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
        const mStat = byMonth.get(monthKey) || { orders: 0, productSales: 0, shipping: 0, revenue: 0, cost: 0, profit: 0 };
        mStat.orders++;
        mStat.productSales += Math.max(0, rev - ship);
        mStat.shipping += ship;
        mStat.revenue += rev;
        mStat.cost += fin.cost;
        mStat.profit += fin.profit;
        byMonth.set(monthKey, mStat);

        const dayKey = `${monthKey}-${String(created.getDate()).padStart(2, '0')}`;
        const dayStat = byDay.get(dayKey) || { orders: 0, revenue: 0, profit: 0 };
        dayStat.orders++;
        dayStat.revenue += rev;
        dayStat.profit += fin.profit;
        byDay.set(dayKey, dayStat);
      }

      // By Product
      (o.orderItems || []).forEach((item) => {
        const key = (item.name || 'Unknown Product').trim();
        const qty = Number(item.qty || 1);
        const lineRev = Number(item.price || 0) * qty;
        const pStat = byProduct.get(key) || { name: key, productId: item.product || '', orders: 0, qty: 0, revenue: 0 };
        pStat.orders++;
        pStat.qty += qty;
        pStat.revenue += lineRev;
        byProduct.set(key, pStat);
      });
    });

    const netProductRevenue = Math.max(0, totalRevenue - totalShipping);
    const avgOrderVal = orders.length > 0 ? Math.round(totalRevenue / orders.length) : 0;
    const profitMargin = totalRevenue > 0 ? Number(((totalProfit / totalRevenue) * 100).toFixed(1)) : 0;

    // --- SHEET 1: Revenue Overview ---
    const wsOverview = workbook.addWorksheet('Revenue Overview');
    wsOverview.columns = [
      { key: 'a', width: 34 },
      { key: 'b', width: 22 },
      { key: 'c', width: 20 },
      { key: 'd', width: 20 },
      { key: 'e', width: 20 }
    ];

    const titleRow = wsOverview.addRow(['Beauty in Balance — Revenue & Financial Backup Report']);
    wsOverview.mergeCells('A1:E1');
    titleRow.height = 34;
    titleRow.getCell(1).font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
    titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1324' } };
    titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

    const subRow = wsOverview.addRow([`Generated on: ${formatDateTime(new Date().toISOString())}`]);
    wsOverview.mergeCells('A2:E2');
    subRow.height = 22;
    subRow.getCell(1).font = { italic: true, size: 10, color: { argb: 'FF6B7280' }, name: 'Calibri' };
    subRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

    wsOverview.addRow([]);

    const kpiHeader = wsOverview.addRow(['Key Financial Metric', 'Value', 'Notes']);
    styleHeaderRow(kpiHeader, 'FF2D143D');

    const kpis = [
      ['Total Gross Revenue (Rs.)', totalRevenue, 'All orders including shipping', '#,##0'],
      ['Net Product Sales (Rs.)', netProductRevenue, 'Gross revenue minus shipping fees', '#,##0'],
      ['Total Shipping Collected (Rs.)', totalShipping, 'Delivery fees across all orders', '#,##0'],
      ['Confirmed Paid Revenue (Rs.)', paidRevenue, 'Orders marked as PAID', '#,##0'],
      ['Unpaid / Pending COD Revenue (Rs.)', unpaidRevenue, 'COD / Bank / Pending Koko orders', '#,##0'],
      ['Estimated Cost of Goods (Rs.)', totalCost, 'Based on product cost prices', '#,##0'],
      ['Estimated Net Profit (Rs.)', totalProfit, 'Gross revenue minus estimated cost', '#,##0'],
      ['Estimated Profit Margin (%)', profitMargin, 'Net profit / Gross revenue', '0.0"%"'],
      ['Total Orders', orders.length, `${deliveredOrders} Delivered, ${pendingOrders} Pending`, '#,##0'],
      ['Average Order Value (Rs.)', avgOrderVal, 'Gross revenue / Total orders', '#,##0'],
      ['Total Inventory Stock (Units)', totalInventoryUnits, `${(products || []).length} total products`, '#,##0'],
      ['Inventory Retail Value (Rs.)', totalInventoryRetailVal, 'Current stock × discounted selling price', '#,##0']
    ];

    kpis.forEach((k, i) => {
      const r = wsOverview.addRow([k[0], k[1], k[2]]);
      r.height = 22;
      styleDataCell(r.getCell(1), i % 2 === 1, 'left');
      styleDataCell(r.getCell(2), i % 2 === 1, 'right');
      styleDataCell(r.getCell(3), i % 2 === 1, 'left');
      r.getCell(1).font = { bold: true, size: 10.5, name: 'Calibri', color: { argb: 'FF1F2937' } };
      r.getCell(2).font = { bold: true, size: 11, name: 'Calibri', color: { argb: 'FF1A1324' } };
      r.getCell(2).numFmt = k[3];
    });

    wsOverview.addRow([]);
    const pmHeader = wsOverview.addRow(['Payment Method', 'Total Orders', 'Paid Orders', 'Total Revenue (Rs.)', 'Paid Revenue (Rs.)']);
    styleHeaderRow(pmHeader, 'FF1A1324');

    [...byPayment.entries()]
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .forEach(([method, st], i) => {
        const r = wsOverview.addRow([method, st.orders, st.paidOrders, st.revenue, st.paidRev]);
        r.height = 22;
        [1, 2, 3, 4, 5].forEach((c) => styleDataCell(r.getCell(c), i % 2 === 1, c === 1 ? 'left' : c <= 3 ? 'center' : 'right'));
        r.getCell(4).numFmt = '#,##0';
        r.getCell(5).numFmt = '#,##0';
      });

    wsOverview.addRow([]);
    const distHeader = wsOverview.addRow(['District', 'Orders', 'Total Revenue (Rs.)']);
    styleHeaderRow(distHeader, 'FF2D143D');

    [...byDistrict.entries()]
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .forEach(([dist, st], i) => {
        const r = wsOverview.addRow([dist, st.orders, st.revenue]);
        r.height = 22;
        styleDataCell(r.getCell(1), i % 2 === 1, 'left');
        styleDataCell(r.getCell(2), i % 2 === 1, 'center');
        styleDataCell(r.getCell(3), i % 2 === 1, 'right');
        r.getCell(3).numFmt = '#,##0';
      });

    // --- SHEET 2: Monthly Revenue ---
    const wsMonthly = workbook.addWorksheet('Monthly Revenue', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });
    wsMonthly.columns = [
      { header: 'Month (YYYY-MM)', key: 'month', width: 18 },
      { header: 'Orders', key: 'orders', width: 12 },
      { header: 'Product Sales (Rs.)', key: 'productSales', width: 20 },
      { header: 'Shipping (Rs.)', key: 'shipping', width: 16 },
      { header: 'Total Revenue (Rs.)', key: 'revenue', width: 20 },
      { header: 'Est. Cost (Rs.)', key: 'cost', width: 18 },
      { header: 'Est. Profit (Rs.)', key: 'profit', width: 18 }
    ];
    styleHeaderRow(wsMonthly.getRow(1), 'FF1A1324');

    [...byMonth.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .forEach(([month, st], i) => {
        const r = wsMonthly.addRow({ month, ...st });
        r.height = 22;
        r.eachCell((cell, col) => styleDataCell(cell, i % 2 === 1, col <= 2 ? 'center' : 'right'));
        ['productSales', 'shipping', 'revenue', 'cost', 'profit'].forEach((k) => {
          r.getCell(k).numFmt = '#,##0';
        });
      });

    // --- SHEET 3: Daily Revenue ---
    const wsDaily = workbook.addWorksheet('Daily Revenue', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });
    wsDaily.columns = [
      { header: 'Date (YYYY-MM-DD)', key: 'day', width: 18 },
      { header: 'Orders', key: 'orders', width: 12 },
      { header: 'Total Revenue (Rs.)', key: 'revenue', width: 20 },
      { header: 'Est. Profit (Rs.)', key: 'profit', width: 18 }
    ];
    styleHeaderRow(wsDaily.getRow(1), 'FF2D143D');

    [...byDay.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .forEach(([day, st], i) => {
        const r = wsDaily.addRow({ day, ...st });
        r.height = 22;
        r.eachCell((cell, col) => styleDataCell(cell, i % 2 === 1, col <= 2 ? 'center' : 'right'));
        r.getCell('revenue').numFmt = '#,##0';
        r.getCell('profit').numFmt = '#,##0';
      });

    // --- SHEET 4: Top Selling Products ---
    const wsTop = workbook.addWorksheet('Top Selling Products', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });
    wsTop.columns = [
      { header: 'Rank', key: 'rank', width: 8 },
      { header: 'Product Name', key: 'name', width: 44 },
      { header: 'Product ID', key: 'productId', width: 22 },
      { header: 'Orders Count', key: 'orders', width: 14 },
      { header: 'Total Units Sold', key: 'qty', width: 16 },
      { header: 'Total Revenue (Rs.)', key: 'revenue', width: 20 }
    ];
    styleHeaderRow(wsTop.getRow(1), 'FF1A1324');

    [...byProduct.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .forEach((p, i) => {
        const r = wsTop.addRow({ rank: i + 1, ...p });
        r.height = 22;
        r.eachCell((cell, col) => {
          const align = col === 1 || col === 4 || col === 5 ? 'center' : col === 6 ? 'right' : 'left';
          styleDataCell(cell, i % 2 === 1, align);
        });
        r.getCell('revenue').numFmt = '#,##0';
      });

    setProgress(progressEnd, 'Finalizing Revenue & Financial Report Excel...');
    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `BeautyInBalance_Revenue_${getDateStamp()}.xlsx`;
    triggerDownloadBlob(buffer, filename);
    return { filename, totalRevenue, orderCount: orders.length };
  }

  // =========================================================================
  // MODAL CONTROLS & PUBLIC ACTIONS
  // =========================================================================
  window.openQuickBackupModal = function () {
    const modal = document.getElementById('quick-backup-modal');
    if (!modal) return;
    modal.style.display = 'flex';

    // Close mobile sidebar if open
    const sidebar = document.querySelector('.admin-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar && sidebar.classList.contains('sidebar-open')) {
      sidebar.classList.remove('sidebar-open');
      document.body.classList.remove('sidebar-is-open');
      if (overlay) overlay.style.display = 'none';
    }

    // Update quick counts preview from loaded admin state if available
    const pCountEl = document.getElementById('qb-preview-products');
    const oCountEl = document.getElementById('qb-preview-orders');
    if (pCountEl && Array.isArray(window.productsData) && window.productsData.length > 0) {
      pCountEl.textContent = `${window.productsData.length} products ready`;
    }
    if (oCountEl && Array.isArray(window.allOrders) && window.allOrders.length > 0) {
      oCountEl.textContent = `${window.allOrders.length} orders ready`;
    }
  };

  window.closeQuickBackupModal = function () {
    if (backupRunning) return;
    const modal = document.getElementById('quick-backup-modal');
    if (modal) modal.style.display = 'none';
  };

  window.runQuickBackup = async function (mode) {
    if (backupRunning) return;
    setButtonsDisabled(true);

    try {
      setProgress(5, 'Loading Excel generator & fetching live database...');
      await ensureExcelJS();

      const needProducts = true; // Needed for inventory and also order cost calculation
      const needOrders = mode === 'all' || mode === 'orders' || mode === 'revenue';
      const { products, orders } = await fetchLiveData(needProducts, needOrders);

      const pCountEl = document.getElementById('qb-preview-products');
      const oCountEl = document.getElementById('qb-preview-orders');
      if (pCountEl) pCountEl.textContent = `${products.length} products (live)`;
      if (oCountEl && needOrders) oCountEl.textContent = `${orders.length} orders (live)`;

      if (mode === 'inventory') {
        const inv = await generateInventoryExcel(products, 10, 100);
        setProgress(100, `✅ Downloaded ${inv.filename} (${inv.count} products, ${inv.embeddedCount} images embedded)`, 'success');
      } else if (mode === 'orders') {
        const ord = await generateOrdersExcel(orders, products, 20, 100);
        setProgress(100, `✅ Downloaded ${ord.filename} (${ord.count} orders)`, 'success');
      } else if (mode === 'revenue') {
        const rev = await generateRevenueExcel(orders, products, 20, 100);
        setProgress(100, `✅ Downloaded ${rev.filename} (Total: Rs. ${rev.totalRevenue.toLocaleString()})`, 'success');
      } else {
        // Download all 3 separate Excel files cleanly one by one
        const inv = await generateInventoryExcel(products, 10, 72);
        await delay(650);
        setProgress(78, 'Generating Orders Backup Excel...');
        const ord = await generateOrdersExcel(orders, products, 78, 88);
        await delay(650);
        setProgress(92, 'Generating Revenue & Profit Report Excel...');
        const rev = await generateRevenueExcel(orders, products, 92, 100);
        setProgress(
          100,
          `✅ All 3 separate Excel backups downloaded! (${inv.count} products w/ ${inv.embeddedCount} images, ${ord.count} orders, Revenue Rs. ${rev.totalRevenue.toLocaleString()})`,
          'success'
        );
      }

      if (typeof window.showToast === 'function') {
        window.showToast('✅ Quick Backup Complete', 'Your Excel backup file(s) have been downloaded!', 'success');
      }
    } catch (err) {
      console.error('Quick Backup Error:', err);
      setProgress(100, `❌ Backup failed: ${err.message || 'Unknown error'}`, 'error');
      if (typeof window.showToast === 'function') {
        window.showToast('❌ Backup Failed', err.message || 'Could not generate backup.', 'error');
      }
    } finally {
      setButtonsDisabled(false);
    }
  };
})();

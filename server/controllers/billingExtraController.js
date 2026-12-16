const { VendorPaymentQuote } = require('../models/VendorPaymentQuote');
const { CostComparison } = require('../models/CostComparison');
const { PaymentPendingItem } = require('../models/PaymentPendingItem');

// ==========================================
// VENDOR PAYMENT QUOTES (Accounts Quotation)
// ==========================================

async function getAllVendorPaymentQuotes(req, res) {
    try {
        const records = await VendorPaymentQuote.findAll({
            order: [['quoteDate', 'DESC'], ['id', 'DESC']]
        });
        const data = records.map(r => {
            const json = r.toJSON();
            if (json.itemsJson) {
                try {
                    json.items = JSON.parse(json.itemsJson);
                } catch (e) {
                    json.items = [];
                }
            } else {
                json.items = [];
            }
            return json;
        });
        res.json({ success: true, count: data.length, data });
    } catch (err) {
        console.error('Error fetching vendor payment quotes:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch vendor payment quotes' });
    }
}

async function getVendorPaymentQuoteById(req, res) {
    try {
        const record = await VendorPaymentQuote.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Vendor payment quote not found' });
        }
        const json = record.toJSON();
        if (json.itemsJson) {
            try {
                json.items = JSON.parse(json.itemsJson);
            } catch (e) {
                json.items = [];
            }
        }
        res.json({ success: true, data: json });
    } catch (err) {
        console.error('Error fetching vendor payment quote by ID:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch vendor payment quote' });
    }
}

async function createVendorPaymentQuote(req, res) {
    try {
        const {
            quoteDate,
            title,
            referenceNo,
            items,
            totalAmountToBePaid,
            totalClientPayments,
            preparedBy,
            approvedBy,
            status
        } = req.body;

        const itemsJson = items ? JSON.stringify(items) : '[]';

        const created = await VendorPaymentQuote.create({
            quoteDate: quoteDate || new Date(),
            title: title || 'Vendor Payment Quotation',
            referenceNo: referenceNo || `VPQ-${Date.now().toString().slice(-6)}`,
            itemsJson,
            totalAmountToBePaid: Number(totalAmountToBePaid) || 0.00,
            totalClientPayments: Number(totalClientPayments) || 0.00,
            preparedBy: preparedBy || '',
            approvedBy: approvedBy || '',
            status: status || 'Draft'
        });

        const resObj = created.toJSON();
        resObj.items = items || [];
        res.status(201).json({ success: true, message: 'Vendor payment quote created successfully', data: resObj });
    } catch (err) {
        console.error('Error creating vendor payment quote:', err);
        res.status(500).json({ success: false, message: 'Failed to create vendor payment quote' });
    }
}

async function updateVendorPaymentQuote(req, res) {
    try {
        const record = await VendorPaymentQuote.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Vendor payment quote not found' });
        }

        const {
            quoteDate,
            title,
            referenceNo,
            items,
            totalAmountToBePaid,
            totalClientPayments,
            preparedBy,
            approvedBy,
            status
        } = req.body;

        const updateData = {};
        if (quoteDate !== undefined) updateData.quoteDate = quoteDate;
        if (title !== undefined) updateData.title = title;
        if (referenceNo !== undefined) updateData.referenceNo = referenceNo;
        if (items !== undefined) updateData.itemsJson = JSON.stringify(items);
        if (totalAmountToBePaid !== undefined) updateData.totalAmountToBePaid = Number(totalAmountToBePaid) || 0.00;
        if (totalClientPayments !== undefined) updateData.totalClientPayments = Number(totalClientPayments) || 0.00;
        if (preparedBy !== undefined) updateData.preparedBy = preparedBy;
        if (approvedBy !== undefined) updateData.approvedBy = approvedBy;
        if (status !== undefined) updateData.status = status;

        await record.update(updateData);

        const resObj = record.toJSON();
        if (resObj.itemsJson) {
            try {
                resObj.items = JSON.parse(resObj.itemsJson);
            } catch (e) {
                resObj.items = [];
            }
        }
        res.json({ success: true, message: 'Vendor payment quote updated successfully', data: resObj });
    } catch (err) {
        console.error('Error updating vendor payment quote:', err);
        res.status(500).json({ success: false, message: 'Failed to update vendor payment quote' });
    }
}

async function deleteVendorPaymentQuote(req, res) {
    try {
        const record = await VendorPaymentQuote.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Vendor payment quote not found' });
        }
        await record.destroy();
        res.json({ success: true, message: 'Vendor payment quote deleted successfully' });
    } catch (err) {
        console.error('Error deleting vendor payment quote:', err);
        res.status(500).json({ success: false, message: 'Failed to delete vendor payment quote' });
    }
}

// ==========================================
// COST COMPARISONS
// ==========================================

async function getAllCostComparisons(req, res) {
    try {
        const records = await CostComparison.findAll({
            order: [['comparisonDate', 'DESC'], ['id', 'DESC']]
        });
        const data = records.map(r => {
            const json = r.toJSON();
            try { json.vendors = json.vendorsJson ? JSON.parse(json.vendorsJson) : []; } catch (e) { json.vendors = []; }
            try { json.materials = json.materialsJson ? JSON.parse(json.materialsJson) : []; } catch (e) { json.materials = []; }
            try { json.terms = json.termsJson ? JSON.parse(json.termsJson) : []; } catch (e) { json.terms = []; }
            try { json.clientPayments = json.clientPaymentsJson ? JSON.parse(json.clientPaymentsJson) : []; } catch (e) { json.clientPayments = []; }
            return json;
        });
        res.json({ success: true, count: data.length, data });
    } catch (err) {
        console.error('Error fetching cost comparisons:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch cost comparisons' });
    }
}

async function getCostComparisonById(req, res) {
    try {
        const record = await CostComparison.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Cost comparison not found' });
        }
        const json = record.toJSON();
        try { json.vendors = json.vendorsJson ? JSON.parse(json.vendorsJson) : []; } catch (e) { json.vendors = []; }
        try { json.materials = json.materialsJson ? JSON.parse(json.materialsJson) : []; } catch (e) { json.materials = []; }
        try { json.terms = json.termsJson ? JSON.parse(json.termsJson) : []; } catch (e) { json.terms = []; }
        try { json.clientPayments = json.clientPaymentsJson ? JSON.parse(json.clientPaymentsJson) : []; } catch (e) { json.clientPayments = []; }
        res.json({ success: true, data: json });
    } catch (err) {
        console.error('Error fetching cost comparison by ID:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch cost comparison' });
    }
}

function formatComparisonDate(dStr) {
    if (!dStr) return new Date();
    if (typeof dStr === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(dStr.trim())) {
        const [d, m, y] = dStr.trim().split('/');
        return `${y}-${m}-${d}`;
    }
    return dStr;
}

async function createCostComparison(req, res) {
    try {
        const {
            projectName,
            comparisonDate,
            vendors,
            materials,
            terms,
            clientPayments,
            preparedBy,
            approvedBy,
            commentsDescription,
            status
        } = req.body;

        const created = await CostComparison.create({
            projectName: projectName || 'Residential Sites',
            comparisonDate: formatComparisonDate(comparisonDate),
            vendorsJson: vendors ? JSON.stringify(vendors) : '[]',
            materialsJson: materials ? JSON.stringify(materials) : '[]',
            termsJson: terms ? JSON.stringify(terms) : '[]',
            clientPaymentsJson: clientPayments ? JSON.stringify(clientPayments) : '[]',
            preparedBy: preparedBy || 'DINESH KUMAR',
            approvedBy: approvedBy || 'K KARTHIKEYAN',
            commentsDescription: commentsDescription || '',
            status: status || 'Draft'
        });

        const resObj = created.toJSON();
        resObj.vendors = vendors || [];
        resObj.materials = materials || [];
        resObj.terms = terms || [];
        resObj.clientPayments = clientPayments || [];
        res.status(201).json({ success: true, message: 'Cost comparison created successfully', data: resObj });
    } catch (err) {
        console.error('Error creating cost comparison:', err);
        res.status(500).json({ success: false, message: 'Failed to create cost comparison' });
    }
}

async function updateCostComparison(req, res) {
    try {
        const record = await CostComparison.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Cost comparison not found' });
        }

        const {
            projectName,
            comparisonDate,
            vendors,
            materials,
            terms,
            clientPayments,
            preparedBy,
            approvedBy,
            commentsDescription,
            status
        } = req.body;

        const updateData = {};
        if (projectName !== undefined) updateData.projectName = projectName;
        if (comparisonDate !== undefined) updateData.comparisonDate = formatComparisonDate(comparisonDate);
        if (vendors !== undefined) updateData.vendorsJson = JSON.stringify(vendors);
        if (materials !== undefined) updateData.materialsJson = JSON.stringify(materials);
        if (terms !== undefined) updateData.termsJson = JSON.stringify(terms);
        if (clientPayments !== undefined) updateData.clientPaymentsJson = JSON.stringify(clientPayments);
        if (preparedBy !== undefined) updateData.preparedBy = preparedBy;
        if (approvedBy !== undefined) updateData.approvedBy = approvedBy;
        if (commentsDescription !== undefined) updateData.commentsDescription = commentsDescription;
        if (status !== undefined) updateData.status = status;

        await record.update(updateData);

        const resObj = record.toJSON();
        try { resObj.vendors = resObj.vendorsJson ? JSON.parse(resObj.vendorsJson) : []; } catch (e) { resObj.vendors = []; }
        try { resObj.materials = resObj.materialsJson ? JSON.parse(resObj.materialsJson) : []; } catch (e) { resObj.materials = []; }
        try { resObj.terms = resObj.termsJson ? JSON.parse(resObj.termsJson) : []; } catch (e) { resObj.terms = []; }
        try { resObj.clientPayments = resObj.clientPaymentsJson ? JSON.parse(resObj.clientPaymentsJson) : []; } catch (e) { resObj.clientPayments = []; }
        res.json({ success: true, message: 'Cost comparison updated successfully', data: resObj });
    } catch (err) {
        console.error('Error updating cost comparison:', err);
        res.status(500).json({ success: false, message: 'Failed to update cost comparison' });
    }
}

async function deleteCostComparison(req, res) {
    try {
        const record = await CostComparison.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Cost comparison not found' });
        }
        await record.destroy();
        res.json({ success: true, message: 'Cost comparison deleted successfully' });
    } catch (err) {
        console.error('Error deleting cost comparison:', err);
        res.status(500).json({ success: false, message: 'Failed to delete cost comparison' });
    }
}

// ==========================================
// PAYMENT PENDING LIST (CRUD Reference Sheet)
// ==========================================

async function getAllPaymentPendingItems(req, res) {
    try {
        try {
            const { conDb } = require('../database/database');
            await conDb.query('ALTER TABLE payment_pending_items ADD COLUMN paid_date DATE NULL AFTER is_paid;');
        } catch (e) {}
        const records = await PaymentPendingItem.findAll({
            order: [['id', 'ASC']]
        });
        res.json({ success: true, count: records.length, data: records });
    } catch (err) {
        console.error('Error fetching payment pending items:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch payment pending list' });
    }
}

async function createPaymentPendingItem(req, res) {
    try {
        const { vendorId, vendorName, paymentAmount, isPaid, paidDate, remarks } = req.body;
        const paidBool = Boolean(isPaid);
        const created = await PaymentPendingItem.create({
            vendorId: vendorId ? Number(vendorId) : null,
            vendorName: (vendorName || '').trim(),
            paymentAmount: Number(paymentAmount) || 0,
            isPaid: paidBool,
            paidDate: paidBool ? (paidDate || new Date().toISOString().split('T')[0]) : null,
            remarks: remarks || ''
        });
        res.status(201).json({ success: true, data: created });
    } catch (err) {
        console.error('Error creating payment pending item:', err);
        res.status(500).json({ success: false, message: 'Failed to create payment pending item' });
    }
}

async function updatePaymentPendingItem(req, res) {
    try {
        const record = await PaymentPendingItem.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Payment pending item not found' });
        }
        const { vendorId, vendorName, paymentAmount, isPaid, paidDate, remarks } = req.body;
        const updateData = {};
        if (vendorId !== undefined) updateData.vendorId = vendorId ? Number(vendorId) : null;
        if (vendorName !== undefined) updateData.vendorName = String(vendorName || '').trim();
        if (paymentAmount !== undefined) updateData.paymentAmount = Number(paymentAmount) || 0;
        if (isPaid !== undefined) {
            updateData.isPaid = Boolean(isPaid);
            if (!updateData.isPaid) {
                updateData.paidDate = null;
            } else if (paidDate === undefined && !record.paidDate) {
                updateData.paidDate = new Date().toISOString().split('T')[0];
            }
        }
        if (paidDate !== undefined) updateData.paidDate = paidDate || null;
        if (remarks !== undefined) updateData.remarks = remarks;

        await record.update(updateData);
        res.json({ success: true, data: record });
    } catch (err) {
        console.error('Error updating payment pending item:', err);
        res.status(500).json({ success: false, message: 'Failed to update payment pending item' });
    }
}

async function deletePaymentPendingItem(req, res) {
    try {
        const record = await PaymentPendingItem.findByPk(req.params.id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Payment pending item not found' });
        }
        await record.destroy();
        res.json({ success: true, message: 'Payment pending item deleted successfully' });
    } catch (err) {
        console.error('Error deleting payment pending item:', err);
        res.status(500).json({ success: false, message: 'Failed to delete payment pending item' });
    }
}

module.exports = {
    getAllVendorPaymentQuotes,
    getVendorPaymentQuoteById,
    createVendorPaymentQuote,
    updateVendorPaymentQuote,
    deleteVendorPaymentQuote,
    getAllCostComparisons,
    getCostComparisonById,
    createCostComparison,
    updateCostComparison,
    deleteCostComparison,
    getAllPaymentPendingItems,
    createPaymentPendingItem,
    updatePaymentPendingItem,
    deletePaymentPendingItem
};

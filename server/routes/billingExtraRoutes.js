const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/billingExtraController');

// Vendor Payment Quotes
router.get('/vendor-payments', getAllVendorPaymentQuotes);
router.get('/vendor-payments/:id', getVendorPaymentQuoteById);
router.post('/vendor-payments', createVendorPaymentQuote);
router.put('/vendor-payments/:id', updateVendorPaymentQuote);
router.delete('/vendor-payments/:id', deleteVendorPaymentQuote);

// Cost Comparisons
router.get('/cost-comparisons', getAllCostComparisons);
router.get('/cost-comparisons/:id', getCostComparisonById);
router.post('/cost-comparisons', createCostComparison);
router.put('/cost-comparisons/:id', updateCostComparison);
router.delete('/cost-comparisons/:id', deleteCostComparison);

// Payment Pending List
router.get('/payment-pending', getAllPaymentPendingItems);
router.post('/payment-pending', createPaymentPendingItem);
router.put('/payment-pending/:id', updatePaymentPendingItem);
router.delete('/payment-pending/:id', deletePaymentPendingItem);

module.exports = router;

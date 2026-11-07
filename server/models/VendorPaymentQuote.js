const { DataTypes } = require('sequelize');
const { conDb } = require('../database/database');

const VendorPaymentQuote = conDb.define('VendorPaymentQuote', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    quoteDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'quote_date'
    },
    title: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: 'Vendor Payment Quotation'
    },
    referenceNo: {
        type: DataTypes.STRING(100),
        allowNull: true,
        field: 'reference_no'
    },
    itemsJson: {
        type: DataTypes.TEXT('long'),
        allowNull: false,
        field: 'items_json'
    },
    totalAmountToBePaid: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0.00,
        field: 'total_amount_to_be_paid'
    },
    totalClientPayments: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0.00,
        field: 'total_client_payments'
    },
    preparedBy: {
        type: DataTypes.STRING(100),
        allowNull: true,
        field: 'prepared_by'
    },
    approvedBy: {
        type: DataTypes.STRING(100),
        allowNull: true,
        field: 'approved_by'
    },
    status: {
        type: DataTypes.STRING(50),
        allowNull: true,
        defaultValue: 'Draft'
    }
}, {
    tableName: 'vendor_payment_quotes',
    timestamps: true,
    underscored: true
});

module.exports = { VendorPaymentQuote };

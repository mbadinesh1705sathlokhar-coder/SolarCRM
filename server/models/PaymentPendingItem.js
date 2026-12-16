const { DataTypes } = require('sequelize');
const { conDb } = require('../database/database');

const PaymentPendingItem = conDb.define('PaymentPendingItem', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    vendorId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        field: 'vendor_id'
    },
    vendorName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: '',
        field: 'vendor_name'
    },
    paymentAmount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0.00,
        field: 'payment_amount'
    },
    isPaid: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: 'is_paid'
    },
    paidDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'paid_date'
    },
    remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'remarks'
    }
}, {
    tableName: 'payment_pending_items',
    timestamps: true,
    underscored: true
});

module.exports = { PaymentPendingItem };

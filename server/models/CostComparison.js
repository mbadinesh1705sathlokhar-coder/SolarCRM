const { DataTypes } = require('sequelize');
const { conDb } = require('../database/database');

const CostComparison = conDb.define('CostComparison', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    projectName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: 'Residential Sites',
        field: 'project_name'
    },
    comparisonDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'comparison_date'
    },
    vendorsJson: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
        field: 'vendors_json'
    },
    materialsJson: {
        type: DataTypes.TEXT('long'),
        allowNull: false,
        field: 'materials_json'
    },
    termsJson: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
        field: 'terms_json'
    },
    clientPaymentsJson: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
        field: 'client_payments_json'
    },
    preparedBy: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: 'DINESH KUMAR',
        field: 'prepared_by'
    },
    approvedBy: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: 'K KARTHIKEYAN',
        field: 'approved_by'
    },
    commentsDescription: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'comments_description'
    },
    status: {
        type: DataTypes.STRING(50),
        allowNull: true,
        defaultValue: 'Draft'
    }
}, {
    tableName: 'cost_comparisons',
    timestamps: true,
    underscored: true
});

module.exports = { CostComparison };

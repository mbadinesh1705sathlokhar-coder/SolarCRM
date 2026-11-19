const { Op } = require('sequelize');
const { BomMaterialMaster } = require('../models/BomMaterialMaster');
const { MasterList, MasterListItem } = require('../models/MasterList');

async function getKnownVendorNames() {
    try {
        const vendorNames = new Set();
        const vendorLists = await MasterList.findAll({
            where: {
                title: {
                    [Op.in]: ['Vendors', 'Vendor', 'Vendor Name', 'Vendor_Name', 'Office Vendors']
                }
            }
        });
        if (vendorLists && vendorLists.length > 0) {
            const listIds = vendorLists.map(l => l.id);
            const items = await MasterListItem.findAll({
                where: { listId: { [Op.in]: listIds } }
            });
            items.forEach(it => {
                if (it.itemValue) {
                    vendorNames.add(it.itemValue.trim().toLowerCase());
                }
            });
        }
        return vendorNames;
    } catch (e) {
        console.error('Error fetching known vendor names for BOM guard:', e);
        return new Set();
    }
}

// Initial default seed items for BOM Material Master
const initialBomMaterialsSeed = [
    // Cables
    { groupName: 'Cables', categoryType: 'AC Cable', specification: '4Sqmm', defaultUom: 'Meter', unitRate: 50 },
    { groupName: 'Cables', categoryType: 'AC Cable', specification: '6Sqmm', defaultUom: 'Meter', unitRate: 75 },
    { groupName: 'Cables', categoryType: 'AC Cable', specification: '10Sqmm', defaultUom: 'Meter', unitRate: 120 },
    { groupName: 'Cables', categoryType: 'AC Cable', specification: '16Sqmm', defaultUom: 'Meter', unitRate: 180 },
    { groupName: 'Cables', categoryType: 'AC Cable', specification: '25Sqmm', defaultUom: 'Meter', unitRate: 260 },
    { groupName: 'Cables', categoryType: 'DC Cable', specification: 'XLPO 4Sqmm', defaultUom: 'Meter', unitRate: 45 },
    { groupName: 'Cables', categoryType: 'DC Cable', specification: 'XLPO 6Sqmm', defaultUom: 'Meter', unitRate: 65 },
    { groupName: 'Cables', categoryType: 'DC Cable', specification: '10Sqmm', defaultUom: 'Meter', unitRate: 110 },

    // Panels
    { groupName: 'Panels', categoryType: 'Mono PERC', specification: '540W', defaultUom: 'Nos', unitRate: 12500 },
    { groupName: 'Panels', categoryType: 'Mono PERC', specification: '550W', defaultUom: 'Nos', unitRate: 13000 },
    { groupName: 'Panels', categoryType: 'TOPCon', specification: '580W', defaultUom: 'Nos', unitRate: 14500 },
    { groupName: 'Panels', categoryType: 'Polycrystalline', specification: '335W', defaultUom: 'Nos', unitRate: 7500 },
    { groupName: 'Panels', categoryType: 'Polycrystalline', specification: '340W', defaultUom: 'Nos', unitRate: 7800 },

    // Inverters
    { groupName: 'Inverters', categoryType: 'On Grid', specification: '3kW', defaultUom: 'Nos', unitRate: 28000 },
    { groupName: 'Inverters', categoryType: 'On Grid', specification: '5kW', defaultUom: 'Nos', unitRate: 38000 },
    { groupName: 'Inverters', categoryType: 'On Grid', specification: '10kW', defaultUom: 'Nos', unitRate: 65000 },
    { groupName: 'Inverters', categoryType: 'On Grid', specification: '15kW', defaultUom: 'Nos', unitRate: 85000 },
    { groupName: 'Inverters', categoryType: 'On Grid', specification: '20kW', defaultUom: 'Nos', unitRate: 105000 },
    { groupName: 'Inverters', categoryType: 'Hybrid', specification: '5kW', defaultUom: 'Nos', unitRate: 68000 },
    { groupName: 'Inverters', categoryType: 'Hybrid', specification: '10kW', defaultUom: 'Nos', unitRate: 115000 },
    // Civil & Miscellaneous
    { groupName: 'Civil & Miscellaneous', categoryType: 'Civil', specification: 'General Civil Work', defaultUom: 'Nos', unitRate: 5000, gstPercent: 18 },
    { groupName: 'Civil & Miscellaneous', categoryType: 'Foundation', specification: 'Masonry & Foundation', defaultUom: 'Nos', unitRate: 8000, gstPercent: 18 },

    // Consumables
    { groupName: 'Consumables', categoryType: 'Conduit', specification: 'PVC Conduit Accessories', defaultUom: 'Nos', unitRate: 1500, gstPercent: 18 },
    { groupName: 'Consumables', categoryType: 'Earthing', specification: 'Chemical Earthing Compound', defaultUom: 'Nos', unitRate: 1200, gstPercent: 18 },

    // Earthing Protection & Lightning
    { groupName: 'Earthing Protection', categoryType: 'GI Flat', specification: 'GI Flat Strip 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18 },
    { groupName: 'Earthing Protection', categoryType: 'GI Flat', specification: 'GI Flat 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18 },
    { groupName: 'Earthing Protection', categoryType: 'GI Flat', specification: 'GI Flat Strip 50x6mm', defaultUom: 'Meter', unitRate: 165, gstPercent: 18 },
    { groupName: 'Earthing Protection', categoryType: 'Earthing Rod', specification: 'Copper Bonded Chemical Rod 50mm', defaultUom: 'Sets', unitRate: 3500, gstPercent: 18 },
    { groupName: 'Earthing Protection', categoryType: 'Lightning Arrester', specification: 'ESE Lightning Arrester Kit', defaultUom: 'Sets', unitRate: 8500, gstPercent: 18 },
    { groupName: 'Earthing Protection', categoryType: 'Earth Pit', specification: 'Earthing Pit & Chamber', defaultUom: 'Nos', unitRate: 2500, gstPercent: 18 },

    { groupName: 'Earthing & Lightning', categoryType: 'GI Flat', specification: 'GI Flat Strip 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18 },
    { groupName: 'Earthing & Lightning', categoryType: 'GI Flat', specification: 'GI Flat 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18 },
    { groupName: 'Earthing & Lightning', categoryType: 'GI Flat', specification: 'GI Flat Strip 50x6mm', defaultUom: 'Meter', unitRate: 165, gstPercent: 18 },
    { groupName: 'Earthing & Lightning', categoryType: 'Earthing Rod', specification: 'Copper Bonded Chemical Rod 50mm', defaultUom: 'Sets', unitRate: 3500, gstPercent: 18 },
    { groupName: 'Earthing & Lightning', categoryType: 'Lightning Arrester', specification: 'ESE Lightning Arrester Kit', defaultUom: 'Sets', unitRate: 8500, gstPercent: 18 },
    { groupName: 'Earthing & Lightning', categoryType: 'Earth Pit', specification: 'Earthing Pit & Chamber', defaultUom: 'Nos', unitRate: 2500, gstPercent: 18 },

    // Module Mounting Structures
    { groupName: 'Module Mounting Structures', categoryType: 'Rooftop Structure', specification: 'HDG Rooftop High Structure', defaultUom: 'Kg', unitRate: 110, gstPercent: 18 },
    { groupName: 'Module Mounting Structures', categoryType: 'Rail Profile', specification: 'Aluminium Rail Profile', defaultUom: 'Kg', unitRate: 240, gstPercent: 18 },

    // Tata SPG Package
    { groupName: 'Tata SPG Package', categoryType: '3kW Kit', specification: 'Complete TATA SPG 3kW Kit', defaultUom: 'Nos', unitRate: 180000, gstPercent: 12 },
    { groupName: 'Tata SPG Package', categoryType: '5kW Kit', specification: 'Complete TATA SPG 5kW Kit', defaultUom: 'Nos', unitRate: 280000, gstPercent: 12 },
    { groupName: 'Tata SPG Package', categoryType: '10kW Kit', specification: 'Complete TATA SPG 10kW Kit', defaultUom: 'Nos', unitRate: 550000, gstPercent: 12 },

    // Waree
    { groupName: 'Waree', categoryType: 'Panels', specification: 'Waaree Solar Panels Kit', defaultUom: 'Nos', unitRate: 125000, gstPercent: 12 },
    { groupName: 'Waree', categoryType: 'Inverter', specification: 'Waaree Inverter Package', defaultUom: 'Nos', unitRate: 45000, gstPercent: 18 },

    // Material Expenses (Vehicle transport, Rapido, Porter charges)
    { groupName: 'Material Expenses', categoryType: 'Local Transport', specification: 'Rapido / Porter Charges', defaultUom: 'Trip', unitRate: 350, gstPercent: 18 },
    { groupName: 'Material Expenses', categoryType: 'Local Transport', specification: 'Auto / Local Transport', defaultUom: 'Trip', unitRate: 500, gstPercent: 18 },
    { groupName: 'Material Expenses', categoryType: 'Vehicle Transport', specification: 'Material Delivery Vehicle Charges', defaultUom: 'Trip', unitRate: 1500, gstPercent: 18 }
];

async function seedBomMaterialsIfEmpty() {
    try {
        const count = await BomMaterialMaster.count();
        if (count === 0) {
            console.log('Seeding initial BOM Material Master specifications...');
            await BomMaterialMaster.bulkCreate(initialBomMaterialsSeed);
            console.log('Successfully seeded BOM Material Master specifications!');
        }

        // Ensure TOPCon - DCR 585W exists for Panels
        const topCon585 = await BomMaterialMaster.findOne({
            where: {
                groupName: 'Panels',
                categoryType: 'TOPCon - DCR',
                specification: '585W'
            }
        });
        if (!topCon585) {
            await BomMaterialMaster.create({
                groupName: 'Panels',
                categoryType: 'TOPCon - DCR',
                specification: '585W',
                defaultUom: 'Nos',
                unitRate: 13500,
                gstPercent: 5.0,
                sortOrder: 8
            });
        }

        // Ensure Material Expenses specs exist for site delivery & porter charges
        const matExpRapido = await BomMaterialMaster.findOne({
            where: {
                groupName: 'Material Expenses',
                specification: 'Rapido / Porter Charges'
            }
        });
        if (!matExpRapido) {
            await BomMaterialMaster.bulkCreate([
                { groupName: 'Material Expenses', categoryType: 'Local Transport', specification: 'Rapido / Porter Charges', defaultUom: 'Trip', unitRate: 350, gstPercent: 18, sortOrder: 1 },
                { groupName: 'Material Expenses', categoryType: 'Local Transport', specification: 'Auto / Local Transport', defaultUom: 'Trip', unitRate: 500, gstPercent: 18, sortOrder: 2 },
                { groupName: 'Material Expenses', categoryType: 'Vehicle Transport', specification: 'Material Delivery Vehicle Charges', defaultUom: 'Trip', unitRate: 1500, gstPercent: 18, sortOrder: 3 }
            ]);
        }

        // Ensure GI Flat specs exist for Earthing & Lightning and Earthing Protection
        const giFlatExists = await BomMaterialMaster.findOne({
            where: {
                groupName: 'Earthing & Lightning',
                categoryType: 'GI Flat'
            }
        });
        if (!giFlatExists) {
            await BomMaterialMaster.bulkCreate([
                { groupName: 'Earthing & Lightning', categoryType: 'GI Flat', specification: 'GI Flat Strip 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18, sortOrder: 1 },
                { groupName: 'Earthing & Lightning', categoryType: 'GI Flat', specification: 'GI Flat 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18, sortOrder: 2 },
                { groupName: 'Earthing & Lightning', categoryType: 'GI Flat', specification: 'GI Flat Strip 50x6mm', defaultUom: 'Meter', unitRate: 165, gstPercent: 18, sortOrder: 3 },
                { groupName: 'Earthing & Lightning', categoryType: 'Earthing Rod', specification: 'Copper Bonded Chemical Rod 50mm', defaultUom: 'Sets', unitRate: 3500, gstPercent: 18, sortOrder: 4 },
                { groupName: 'Earthing & Lightning', categoryType: 'Lightning Arrester', specification: 'ESE Lightning Arrester Kit', defaultUom: 'Sets', unitRate: 8500, gstPercent: 18, sortOrder: 5 },
                { groupName: 'Earthing & Lightning', categoryType: 'Earth Pit', specification: 'Earthing Pit & Chamber', defaultUom: 'Nos', unitRate: 2500, gstPercent: 18, sortOrder: 6 },

                { groupName: 'Earthing Protection', categoryType: 'GI Flat', specification: 'GI Flat Strip 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18, sortOrder: 1 },
                { groupName: 'Earthing Protection', categoryType: 'GI Flat', specification: 'GI Flat 25x3mm', defaultUom: 'Meter', unitRate: 85, gstPercent: 18, sortOrder: 2 },
                { groupName: 'Earthing Protection', categoryType: 'GI Flat', specification: 'GI Flat Strip 50x6mm', defaultUom: 'Meter', unitRate: 165, gstPercent: 18, sortOrder: 3 },
                { groupName: 'Earthing Protection', categoryType: 'Earth Pit', specification: 'Earthing Pit & Chamber', defaultUom: 'Nos', unitRate: 2500, gstPercent: 18, sortOrder: 6 }
            ]);
        }
    } catch (err) {
        console.error('Error seeding BOM Material Master:', err);
    }
}

// GET all BOM materials
async function getAllBomMaterials(req, res) {
    try {
        const knownVendors = await getKnownVendorNames();
        const items = await BomMaterialMaster.findAll({
            order: [
                ['groupName', 'ASC'],
                ['categoryType', 'ASC'],
                ['sortOrder', 'ASC'],
                ['id', 'ASC']
            ]
        });

        // Filter out any accidental vendor entries
        const validItems = items.filter(item => {
            const grp = (item.groupName || '').trim().toLowerCase();
            return !knownVendors.has(grp);
        });

        // Group by groupName
        const grouped = {};
        validItems.forEach(item => {
            const grp = item.groupName;
            if (!grouped[grp]) {
                grouped[grp] = [];
            }
            grouped[grp].push({
                id: item.id,
                groupName: item.groupName,
                categoryType: item.categoryType,
                specification: item.specification,
                defaultUom: item.defaultUom,
                unitRate: item.unitRate,
                gstPercent: item.gstPercent !== undefined ? Number(item.gstPercent) : (item.groupName === 'Panels' ? 12 : 18)
            });
        });

        res.json({
            success: true,
            data: validItems,
            grouped: grouped
        });
    } catch (err) {
        console.error('Error fetching BOM materials:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch BOM materials', error: err.message });
    }
}

// BULK SAVE / UPDATE for Material Group Specs (from Add List UI)
async function saveMaterialGroupSpecs(req, res) {
    try {
        const { groupName, items, groupGstPercent, allGroups } = req.body;
        const knownVendors = await getKnownVendorNames();

        if (allGroups && typeof allGroups === 'object' && Object.keys(allGroups).length > 0) {
            for (const [grp, grpItems] of Object.entries(allGroups)) {
                if (!grp) continue;
                if (knownVendors.has(grp.trim().toLowerCase())) {
                    console.warn(`[bomMaterialController] Skipping vendor name "${grp}" from saveMaterialGroupSpecs`);
                    continue;
                }
                await BomMaterialMaster.destroy({ where: { groupName: grp.trim() } });
                if (Array.isArray(grpItems) && grpItems.length > 0) {
                    const defaultGroupUom = grp.trim().toLowerCase() === 'cables' ? 'Meter' : 'Nos';
                    const defaultGst = grp.trim().toLowerCase() === 'panels' ? 5 : 18;
                    const rows = grpItems.map((it, idx) => ({
                        groupName: grp.trim(),
                        categoryType: (it.categoryType || 'Standard').trim(),
                        specification: (it.specification || '').trim(),
                        defaultUom: (it.defaultUom || defaultGroupUom).trim(),
                        unitRate: Number(it.unitRate) || 0,
                        gstPercent: it.gstPercent !== undefined ? Number(it.gstPercent) : defaultGst,
                        sortOrder: idx + 1
                    })).filter(r => r.specification.length > 0);

                    if (rows.length > 0) {
                        await BomMaterialMaster.bulkCreate(rows);
                    }
                }
            }

            const allUpdated = await BomMaterialMaster.findAll({
                order: [['groupName', 'ASC'], ['categoryType', 'ASC'], ['sortOrder', 'ASC'], ['id', 'ASC']]
            });
            const validAllUpdated = allUpdated.filter(item => !knownVendors.has((item.groupName || '').trim().toLowerCase()));

            return res.json({
                success: true,
                message: 'All material group specifications updated successfully.',
                data: validAllUpdated
            });
        }

        if (!groupName) {
            return res.status(400).json({ success: false, message: 'groupName or allGroups is required' });
        }

        if (knownVendors.has(groupName.trim().toLowerCase())) {
            return res.status(400).json({ success: false, message: `"${groupName}" is a vendor and cannot be saved as a BOM material group.` });
        }

        // Delete existing items for this group
        await BomMaterialMaster.destroy({ where: { groupName: groupName.trim() } });

        if (Array.isArray(items) && items.length > 0) {
            const defaultGroupUom = groupName.trim().toLowerCase() === 'cables' ? 'Meter' : 'Nos';
            const defaultGst = groupGstPercent !== undefined ? Number(groupGstPercent) : (groupName.trim().toLowerCase() === 'panels' ? 5 : 18);
            const rows = items.map((it, idx) => ({
                groupName: groupName.trim(),
                categoryType: (it.categoryType || 'Standard').trim(),
                specification: (it.specification || '').trim(),
                defaultUom: (it.defaultUom || defaultGroupUom).trim(),
                unitRate: Number(it.unitRate) || 0,
                gstPercent: it.gstPercent !== undefined ? Number(it.gstPercent) : defaultGst,
                sortOrder: idx + 1
            })).filter(r => r.specification.length > 0);

            if (rows.length > 0) {
                await BomMaterialMaster.bulkCreate(rows);
            }
        }

        const updated = await BomMaterialMaster.findAll({
            where: { groupName: groupName.trim() },
            order: [['sortOrder', 'ASC'], ['id', 'ASC']]
        });

        res.json({
            success: true,
            message: `Updated specifications for "${groupName}" successfully.`,
            data: updated
        });
    } catch (err) {
        console.error('Error saving BOM material group specs:', err);
        res.status(500).json({ success: false, message: 'Failed to save material specs', error: err.message });
    }
}

// CREATE single item
async function createBomMaterialItem(req, res) {
    try {
        const { groupName, categoryType, specification, defaultUom, unitRate, gstPercent } = req.body;
        if (!groupName || !specification) {
            return res.status(400).json({ success: false, message: 'groupName and specification are required' });
        }

        const knownVendors = await getKnownVendorNames();
        if (knownVendors.has(groupName.trim().toLowerCase())) {
            return res.status(400).json({ success: false, message: `"${groupName}" is a vendor and cannot be added as a BOM material group.` });
        }

        const defaultGst = gstPercent !== undefined ? Number(gstPercent) : (groupName.trim() === 'Panels' ? 12 : 18);
        const created = await BomMaterialMaster.create({
            groupName: groupName.trim(),
            categoryType: (categoryType || 'Standard').trim(),
            specification: specification.trim(),
            defaultUom: (defaultUom || 'Meter').trim(),
            unitRate: Number(unitRate) || 0,
            gstPercent: defaultGst
        });

        res.status(201).json({ success: true, data: created });
    } catch (err) {
        console.error('Error creating BOM material item:', err);
        res.status(500).json({ success: false, message: 'Failed to create item', error: err.message });
    }
}

// DELETE single item
async function deleteBomMaterialItem(req, res) {
    try {
        const { id } = req.params;
        const item = await BomMaterialMaster.findByPk(id);
        if (!item) {
            return res.status(404).json({ success: false, message: 'Item not found' });
        }
        await item.destroy();
        res.json({ success: true, message: 'Item deleted successfully' });
    } catch (err) {
        console.error('Error deleting BOM material item:', err);
        res.status(500).json({ success: false, message: 'Failed to delete item', error: err.message });
    }
}

// SYNC MATERIAL GROUPS & DEFAULT UOM (from Material Group modal)
async function syncMaterialGroupsWithUom(req, res) {
    try {
        const { groups } = req.body;
        if (!Array.isArray(groups)) {
            return res.status(400).json({ success: false, message: 'groups must be an array' });
        }

        const knownVendors = await getKnownVendorNames();

        for (const item of groups) {
            const grp = (item.groupName || '').trim();
            const uom = (item.defaultUom || 'Nos').trim();
            if (!grp) continue;
            if (knownVendors.has(grp.toLowerCase())) {
                console.warn(`[bomMaterialController] Skipping vendor name "${grp}" from syncMaterialGroupsWithUom`);
                continue;
            }

            const existing = await BomMaterialMaster.findAll({ where: { groupName: grp } });
            if (existing.length > 0) {
                // Update defaultUom on all specifications of this group
                await BomMaterialMaster.update({ defaultUom: uom }, { where: { groupName: grp } });
            } else {
                // Create a default entry for new group with its chosen UOM
                await BomMaterialMaster.create({
                    groupName: grp,
                    categoryType: 'Standard',
                    specification: `${grp} Standard Spec`,
                    defaultUom: uom,
                    unitRate: 0,
                    gstPercent: grp.toLowerCase() === 'panels' ? 5 : 18,
                    sortOrder: 1
                });
            }
        }

        const items = await BomMaterialMaster.findAll({
            order: [
                ['groupName', 'ASC'],
                ['categoryType', 'ASC'],
                ['sortOrder', 'ASC'],
                ['id', 'ASC']
            ]
        });

        const validItems = items.filter(item => !knownVendors.has((item.groupName || '').trim().toLowerCase()));

        // Group by groupName
        const grouped = {};
        validItems.forEach(item => {
            const grp = item.groupName;
            if (!grouped[grp]) {
                grouped[grp] = [];
            }
            grouped[grp].push({
                id: item.id,
                groupName: item.groupName,
                categoryType: item.categoryType,
                specification: item.specification,
                defaultUom: item.defaultUom,
                unitRate: item.unitRate,
                gstPercent: item.gstPercent !== undefined ? Number(item.gstPercent) : (item.groupName === 'Panels' ? 5 : 18)
            });
        });

        res.json({
            success: true,
            message: 'Material groups and default UOMs synced successfully',
            data: validItems,
            grouped: grouped
        });
    } catch (err) {
        console.error('Error syncing material groups with UOM:', err);
        res.status(500).json({ success: false, message: 'Failed to sync material groups', error: err.message });
    }
}

module.exports = {
    seedBomMaterialsIfEmpty,
    getAllBomMaterials,
    saveMaterialGroupSpecs,
    createBomMaterialItem,
    deleteBomMaterialItem,
    syncMaterialGroupsWithUom
};

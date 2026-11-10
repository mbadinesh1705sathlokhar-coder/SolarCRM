const { Indent, IndentMaterial, WarehouseMaterial, GatePass, GatePassItem, Inward, InwardItem, CartItem, InventoryReturn } = require('../models/Inventory');
const { SiteExpenseLedger } = require('../models/SiteExpenseLedger');
const { ProjectMaster } = require('../models/ProjectMaster');
const { OfficeVendor } = require('../models/OfficeVendor');
const { VendorPoWo } = require('../models/VendorPoWo');
const { Op } = require('sequelize');

// ==========================================
// 1. INDENT CONTROLLER
// ==========================================
async function getAllIndents(req, res) {
    try {
        const indents = await Indent.findAll({
            include: [{ model: IndentMaterial, as: 'materials' }],
            order: [['indentDate', 'DESC'], ['id', 'DESC']]
        });
        res.json({ success: true, data: indents });
    } catch (err) {
        console.error('Error fetching indents:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch indents' });
    }
}

async function getIndentById(req, res) {
    try {
        const { id } = req.params;
        const indent = await Indent.findByPk(id, {
            include: [{ model: IndentMaterial, as: 'materials' }]
        });
        if (!indent) {
            return res.status(404).json({ success: false, message: 'Indent not found' });
        }
        res.json({ success: true, data: indent });
    } catch (err) {
        console.error('Error fetching indent:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch indent' });
    }
}

async function createIndent(req, res) {
    try {
        let { indentDate, indentNo, siteEngineer, clientName, materials } = req.body;
        if (!clientName || !clientName.trim()) {
            return res.status(400).json({ success: false, message: 'Client name is required.' });
        }

        // Auto-generate indentNo if empty
        if (!indentNo || !indentNo.trim()) {
            const last = await Indent.findOne({ order: [['id', 'DESC']] });
            let nextNum = 101;
            if (last && last.indentNo) {
                const match = last.indentNo.match(/(\d+)/);
                if (match) nextNum = parseInt(match[1], 10) + 1;
            }
            indentNo = `IND-${nextNum}`;
        }

        const createdIndent = await Indent.create({
            indentDate: indentDate || new Date().toISOString().substring(0, 10),
            indentNo: indentNo.trim().toUpperCase(),
            siteEngineer: siteEngineer || 'Dinesh Kumar',
            clientName: clientName.trim()
        });

        // Insert nested requested materials
        if (Array.isArray(materials) && materials.length > 0) {
            const matRecords = materials.map(m => {
                const grp = (m.materialGroup || '').trim();
                const cat = (m.categoryType || '').trim();
                const spec = (m.specification || '').trim();
                const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                return {
                    indentId: createdIndent.id,
                    materialName: m.materialName && m.materialName.trim() ? m.materialName.trim() : (autoName || 'Solar Component'),
                    materialGroup: grp || null,
                    categoryType: cat || null,
                    specification: spec || null,
                    quantity: parseFloat(m.quantity) || 1,
                    unit: m.unit || 'Nos',
                    status: m.status || 'Ready to issue',
                    poWo: !!m.poWo
                };
            });
            await IndentMaterial.bulkCreate(matRecords);
        }

        const full = await Indent.findByPk(createdIndent.id, {
            include: [{ model: IndentMaterial, as: 'materials' }]
        });

        res.status(201).json({ success: true, data: full });
    } catch (err) {
        console.error('Error creating indent:', err);
        res.status(500).json({ success: false, message: 'Failed to create indent', error: err.message });
    }
}

async function updateIndent(req, res) {
    try {
        const { id } = req.params;
        const { indentDate, indentNo, siteEngineer, clientName, materials } = req.body;

        const indent = await Indent.findByPk(id);
        if (!indent) {
            return res.status(404).json({ success: false, message: 'Indent not found' });
        }

        await indent.update({
            indentDate: indentDate || indent.indentDate,
            indentNo: indentNo !== undefined ? indentNo.trim() : indent.indentNo,
            siteEngineer: siteEngineer !== undefined ? siteEngineer : indent.siteEngineer,
            clientName: clientName !== undefined ? clientName.trim() : indent.clientName
        });

        // Replace materials if provided
        if (Array.isArray(materials)) {
            await IndentMaterial.destroy({ where: { indentId: id } });
            if (materials.length > 0) {
                const matRecords = materials.map(m => {
                    const grp = (m.materialGroup || '').trim();
                    const cat = (m.categoryType || '').trim();
                    const spec = (m.specification || '').trim();
                    const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                    return {
                        indentId: id,
                        materialName: m.materialName && m.materialName.trim() ? m.materialName.trim() : (autoName || 'Solar Component'),
                        materialGroup: grp || null,
                        categoryType: cat || null,
                        specification: spec || null,
                        quantity: parseFloat(m.quantity) || 1,
                        unit: m.unit || 'Nos',
                        status: m.status || 'Ready to issue',
                        poWo: !!m.poWo
                    };
                });
                await IndentMaterial.bulkCreate(matRecords);
            }
        }

        const full = await Indent.findByPk(id, {
            include: [{ model: IndentMaterial, as: 'materials' }]
        });

        res.json({ success: true, data: full });
    } catch (err) {
        console.error('Error updating indent:', err);
        res.status(500).json({ success: false, message: 'Failed to update indent', error: err.message });
    }
}

async function deleteIndent(req, res) {
    try {
        const { id } = req.params;
        const indent = await Indent.findByPk(id);
        if (!indent) {
            return res.status(404).json({ success: false, message: 'Indent not found' });
        }
        await indent.destroy();
        res.json({ success: true, message: 'Indent deleted successfully' });
    } catch (err) {
        console.error('Error deleting indent:', err);
        res.status(500).json({ success: false, message: 'Failed to delete indent' });
    }
}

// ==========================================
// 2. WAREHOUSE MATERIALS CONTROLLER
// ==========================================
// Helper: Auto-compute Warehouse Stock Status based on material thresholds
function computeWarehouseStockStatus(materialName, unit, inStock) {
    const stock = typeof inStock === 'number' ? inStock : (parseFloat(inStock) || 0);
    if (stock <= 0) {
        return 'Out of Stock';
    }

    const name = (materialName || '').toLowerCase().trim();
    const u = (unit || '').toLowerCase().trim();

    // 1. Cables: if unit is meter or name has cable and unit is meter: <= 100 is Low Stock
    if (u.includes('meter') || u.includes('mtr') || u === 'm') {
        return stock <= 100 ? 'Low Stock' : 'In Stock';
    }
    if (name.includes('cable')) {
        if (u.includes('meter') || u.includes('mtr') || u === 'm' || !u) {
            return stock <= 100 ? 'Low Stock' : 'In Stock';
        }
        return stock <= 5 ? 'Low Stock' : 'In Stock';
    }

    // 2. Lighting Arrestor: below 3 (< 3) is Low Stock
    if (name.includes('arrestor') || name.includes('arrester')) {
        return stock < 3 ? 'Low Stock' : 'In Stock';
    }

    // 3. Inverter: less than 2 (< 2) is Low Stock
    if (name.includes('inverter')) {
        return stock < 2 ? 'Low Stock' : 'In Stock';
    }

    // 4. Chamber: 6 or less (<= 6) is Low Stock
    if (name.includes('chamber')) {
        return stock <= 6 ? 'Low Stock' : 'In Stock';
    }

    // 5. DB Boxes set: less than 2 (< 2) is Low Stock
    if (
        name.includes('db box') ||
        name.includes('db boxes') ||
        name.includes('acdb') ||
        name.includes('dcdb') ||
        name.includes('distribution box')
    ) {
        return stock < 2 ? 'Low Stock' : 'In Stock';
    }

    // 6. Lugs: 10 or less (<= 10) is Low Stock
    if (name.includes('lug')) {
        return stock <= 10 ? 'Low Stock' : 'In Stock';
    }

    // 7. Default for other materials: 5 or less is Low Stock
    return stock <= 5 ? 'Low Stock' : 'In Stock';
}

async function getAllWarehouseMaterials(req, res) {
    try {
        const items = await WarehouseMaterial.findAll({
            order: [['materialName', 'ASC']]
        });
        // Ensure status reflects live automated threshold calculation
        const mapped = items.map(item => {
            const computed = computeWarehouseStockStatus(item.materialName, item.unit, item.inStock);
            if (item.status !== computed) {
                item.status = computed;
                // Asynchronously sync DB if status differed
                item.update({ status: computed }).catch(() => {});
            }
            return item;
        });
        res.json({ success: true, data: mapped });
    } catch (err) {
        console.error('Error fetching warehouse materials:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch warehouse materials' });
    }
}

async function createWarehouseMaterial(req, res) {
    try {
        const { materialName, materialGroup, categoryType, specification, description, unit, inStock } = req.body;
        const grp = (materialGroup || '').trim();
        const cat = (categoryType || '').trim();
        const spec = (specification || '').trim();
        const autoName = [grp, cat && cat !== 'Standard' ? cat : '', spec].filter(Boolean).join(' - ') || spec || grp;
        const finalName = (materialName && materialName.trim()) ? materialName.trim() : autoName;

        if (!finalName && !spec) {
            return res.status(400).json({ success: false, message: 'Material name or specification is required.' });
        }

        const stockNum = parseFloat(inStock) || 0;
        const autoStatus = computeWarehouseStockStatus(finalName || spec, unit, stockNum);

        const created = await WarehouseMaterial.create({
            materialName: finalName || spec,
            materialGroup: grp || null,
            categoryType: cat || null,
            specification: spec || null,
            description: description ? description.trim() : '',
            unit: unit || 'Nos',
            inStock: stockNum,
            status: autoStatus
        });

        res.status(201).json({ success: true, data: created });
    } catch (err) {
        console.error('Error creating warehouse material:', err);
        res.status(500).json({ success: false, message: 'Failed to create warehouse material' });
    }
}

async function updateWarehouseMaterial(req, res) {
    try {
        const { id } = req.params;
        const item = await WarehouseMaterial.findByPk(id);
        if (!item) {
            return res.status(404).json({ success: false, message: 'Material not found' });
        }

        const grp = req.body.materialGroup !== undefined ? (req.body.materialGroup || '').trim() : item.materialGroup;
        const cat = req.body.categoryType !== undefined ? (req.body.categoryType || '').trim() : item.categoryType;
        const spec = req.body.specification !== undefined ? (req.body.specification || '').trim() : item.specification;
        let finalName = req.body.materialName !== undefined ? (req.body.materialName || '').trim() : item.materialName;
        if (!finalName) {
            finalName = [grp, cat && cat !== 'Standard' ? cat : '', spec].filter(Boolean).join(' - ') || spec || item.materialName;
        }

        const unit = req.body.unit !== undefined ? req.body.unit : item.unit;
        const inStock = req.body.inStock !== undefined ? parseFloat(req.body.inStock) || 0 : item.inStock;
        const autoStatus = computeWarehouseStockStatus(finalName, unit, inStock);

        await item.update({
            ...req.body,
            materialName: finalName,
            materialGroup: grp || null,
            categoryType: cat || null,
            specification: spec || null,
            inStock,
            status: autoStatus
        });
        res.json({ success: true, data: item });
    } catch (err) {
        console.error('Error updating warehouse material:', err);
        res.status(500).json({ success: false, message: 'Failed to update warehouse material' });
    }
}

async function deleteWarehouseMaterial(req, res) {
    try {
        const { id } = req.params;
        const item = await WarehouseMaterial.findByPk(id);
        if (!item) {
            return res.status(404).json({ success: false, message: 'Material not found' });
        }

        await item.destroy();
        res.json({ success: true, message: 'Warehouse material deleted' });
    } catch (err) {
        console.error('Error deleting warehouse material:', err);
        res.status(500).json({ success: false, message: 'Failed to delete warehouse material' });
    }
}

// ==========================================
// 2.1 WAREHOUSE MATERIAL RETURN TO STOCK
// ==========================================
async function returnWarehouseMaterial(req, res) {
    try {
        const {
            warehouseMaterialId,
            materialName,
            materialGroup,
            categoryType,
            specification,
            clientName,
            siteId,
            poNo,
            unit,
            quantity,
            returnDate,
            remarks
        } = req.body;

        const returnQty = parseFloat(quantity) || 0;
        if (returnQty <= 0) {
            return res.status(400).json({ success: false, message: 'Return quantity must be greater than zero.' });
        }

        if (!clientName && !siteId) {
            return res.status(400).json({ success: false, message: 'Client name or SP No. is required.' });
        }

        const effectiveDate = returnDate || new Date().toISOString().substring(0, 10);
        const effectiveUnit = (unit || 'Nos').trim();
        const effectiveName = (materialName || specification || 'Material').trim();

        // 1. Update / Add Warehouse Material Stock
        let mat = null;
        if (warehouseMaterialId) {
            mat = await WarehouseMaterial.findByPk(warehouseMaterialId);
        }
        if (!mat) {
            mat = await findMatchingWarehouseMaterial({
                materialName: effectiveName,
                materialGroup: materialGroup || null,
                categoryType: categoryType || null,
                specification: specification || null,
                unit: effectiveUnit
            });
        }

        let updatedStock = returnQty;
        if (mat) {
            const currentStock = parseFloat(mat.inStock) || 0;
            updatedStock = parseFloat((currentStock + returnQty).toFixed(2));
            const autoStatus = computeWarehouseStockStatus(mat.materialName, mat.unit || effectiveUnit, updatedStock);
            await mat.update({
                inStock: updatedStock,
                status: autoStatus
            });
        } else {
            const autoStatus = computeWarehouseStockStatus(effectiveName, effectiveUnit, returnQty);
            mat = await WarehouseMaterial.create({
                materialName: effectiveName,
                materialGroup: materialGroup || null,
                categoryType: categoryType || null,
                specification: specification || null,
                unit: effectiveUnit,
                inStock: returnQty,
                status: autoStatus
            });
        }

        // 2. Find Project and Update BOM (Awarded Sheet)
        let project = null;
        if (siteId) {
            project = await ProjectMaster.findOne({ where: { siteId: siteId } });
        }
        if (!project && clientName) {
            project = await findMatchingProject(clientName);
        }

        let matchedBomItem = null;
        let oldPlannedQty = 0;
        let newPlannedQty = 0;
        let unitRate = 0;

        if (project) {
            let bomItems = [];
            if (project.bomItems) {
                if (typeof project.bomItems === 'string') {
                    try { bomItems = JSON.parse(project.bomItems); } catch(e) { bomItems = []; }
                } else if (Array.isArray(project.bomItems)) {
                    bomItems = [...project.bomItems];
                }
            }

            const itGrp = (materialGroup || '').toLowerCase().trim();
            const itCat = (categoryType || '').toLowerCase().trim();
            const itSpec = (specification || '').toLowerCase().trim();
            const mName = effectiveName.toLowerCase().trim();

            // Tiered matching for BOM item
            if (itGrp && itCat && itSpec) {
                matchedBomItem = bomItems.find(b =>
                    (b.materialGroup || '').toLowerCase().trim() === itGrp &&
                    (b.categoryType || '').toLowerCase().trim() === itCat &&
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matchedBomItem && itCat && itSpec) {
                matchedBomItem = bomItems.find(b =>
                    (b.categoryType || '').toLowerCase().trim() === itCat &&
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matchedBomItem && itCat) {
                matchedBomItem = bomItems.find(b =>
                    (b.categoryType || '').toLowerCase().trim() === itCat ||
                    (b.specification || '').toLowerCase().trim() === itCat
                );
            }
            if (!matchedBomItem && itGrp && itSpec) {
                matchedBomItem = bomItems.find(b =>
                    (b.materialGroup || '').toLowerCase().trim() === itGrp &&
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matchedBomItem && itSpec) {
                matchedBomItem = bomItems.find(b =>
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matchedBomItem && mName) {
                matchedBomItem = bomItems.find(b => {
                    const cat = (b.categoryType || '').toLowerCase().trim();
                    const spec = (b.specification || '').toLowerCase().trim();
                    const grp = (b.materialGroup || '').toLowerCase().trim();
                    if (cat && mName.includes(cat)) return true;
                    if (spec && mName.includes(spec)) return true;
                    if (grp && mName.includes(grp)) return true;
                    return false;
                });
            }
            if (!matchedBomItem && itGrp) {
                matchedBomItem = bomItems.find(b => (b.materialGroup || '').toLowerCase().trim() === itGrp);
            }

            if (matchedBomItem) {
                oldPlannedQty = parseFloat(matchedBomItem.plannedQty) || 0;
                newPlannedQty = Math.max(0, parseFloat((oldPlannedQty - returnQty).toFixed(2)));
                matchedBomItem.plannedQty = newPlannedQty;

                if (matchedBomItem.dispatchedQty !== undefined && matchedBomItem.dispatchedQty !== null) {
                    const currentDisp = parseFloat(matchedBomItem.dispatchedQty) || 0;
                    matchedBomItem.dispatchedQty = Math.max(0, parseFloat((currentDisp - returnQty).toFixed(2)));
                    matchedBomItem.isDispatched = matchedBomItem.dispatchedQty > 0;
                }
                if (matchedBomItem.warehouseUnitsDrawn !== undefined && matchedBomItem.warehouseUnitsDrawn !== null) {
                    const currentDrawn = parseFloat(matchedBomItem.warehouseUnitsDrawn) || 0;
                    matchedBomItem.warehouseUnitsDrawn = Math.max(0, parseFloat((currentDrawn - returnQty).toFixed(2)));
                }

                unitRate = parseFloat(matchedBomItem.unitRate) || 0;
                matchedBomItem.estimatedTotalCost = parseFloat((newPlannedQty * unitRate).toFixed(2));
                const gstRate = parseFloat(matchedBomItem.gstPercent) || 0;
                matchedBomItem.gstAmount = parseFloat(((matchedBomItem.estimatedTotalCost * gstRate) / 100).toFixed(2));
                matchedBomItem.estAmount = parseFloat((matchedBomItem.estimatedTotalCost + matchedBomItem.gstAmount).toFixed(2));

                const retNote = `[Returned ${returnQty} ${matchedBomItem.uom || effectiveUnit} on ${effectiveDate}${poNo ? ' (PO: ' + poNo + ')' : ''}]`;
                matchedBomItem.remarks = matchedBomItem.remarks ? `${matchedBomItem.remarks} ${retNote}` : retNote;

                project.bomItems = JSON.stringify(bomItems);

                // If return has monetary value, reflect in SiteExpenseLedger & project siteExpenses
                const returnVal = parseFloat((returnQty * unitRate).toFixed(2));
                if (returnVal > 0) {
                    try {
                        await SiteExpenseLedger.create({
                            expenseDate: effectiveDate,
                            siteId: project.siteId,
                            clientName: project.clientName,
                            clientSiteName: project.location || project.clientName,
                            mop: 'Warehouse',
                            category: matchedBomItem.materialGroup || materialGroup || 'Warehouse',
                            paymentThrough: 'Return',
                            paidBy: 'Warehouse Return',
                            billVoucher: 'Submitted',
                            invoiceNo: poNo || 'RETURN',
                            referenceNo: poNo || `RET-${Date.now()}`,
                            vendorName: 'Warehouse Return',
                            purpose: `${effectiveName} returned (${returnQty} ${effectiveUnit})`,
                            amount: -returnVal,
                            paymentNote: 'RETURN-STOCK',
                            remarks: retNote,
                            claimStatus: 'Returned'
                        });

                        const totalExp = await SiteExpenseLedger.sum('amount', { where: { siteId: project.siteId } }) || 0;
                        project.siteExpenses = parseFloat(Number(totalExp).toFixed(2));
                        if (project.siteValue) {
                            project.margin = parseFloat(Number(project.siteValue - totalExp).toFixed(2));
                            project.marginPercentage = project.siteValue > 0 ? parseFloat(((project.margin / project.siteValue) * 100).toFixed(1)) : 0;
                        }
                    } catch (e) {
                        console.warn('Could not record expense ledger return credit:', e);
                    }
                }

                await project.save();
            }
        }

        // 3. Record Return in InventoryReturn table
        const returnRecord = await InventoryReturn.create({
            returnDate: effectiveDate,
            clientName: project ? project.clientName : (clientName || 'Client'),
            siteId: project ? project.siteId : (siteId || null),
            poNo: poNo || null,
            materialName: effectiveName,
            materialGroup: materialGroup || (matchedBomItem ? matchedBomItem.materialGroup : null),
            categoryType: categoryType || (matchedBomItem ? matchedBomItem.categoryType : null),
            specification: specification || (matchedBomItem ? matchedBomItem.specification : null),
            unit: effectiveUnit,
            quantity: returnQty,
            warehouseMaterialId: mat ? mat.id : null,
            remarks: remarks || null,
            status: 'Completed'
        });

        // 4. Update SiteExpenseLedger PO remark if poNo exists
        if (poNo && project) {
            try {
                const matchedExpense = await SiteExpenseLedger.findOne({
                    where: {
                        siteId: project.siteId,
                        [Op.or]: [
                            { referenceNo: poNo },
                            { referenceNo: { [Op.like]: `%${poNo}%` } },
                            { invoiceNo: poNo }
                        ]
                    }
                });
                if (matchedExpense) {
                    const poNote = `[Returned ${returnQty} ${effectiveUnit} to Warehouse on ${effectiveDate}]`;
                    const curRem = matchedExpense.remarks || '';
                    await matchedExpense.update({
                        remarks: curRem ? `${curRem} ${poNote}` : poNote
                    });
                }
            } catch (e) {
                console.warn('Could not update PO remarks:', e);
            }
        }

        res.json({
            success: true,
            message: `Successfully returned ${returnQty} ${effectiveUnit} of ${effectiveName} from ${project ? project.clientName : clientName}. Stock updated to ${updatedStock}.` +
                     (matchedBomItem ? ` BOM planned quantity reduced from ${oldPlannedQty} to ${newPlannedQty} ${effectiveUnit}.` : ' (No matching BOM item found in project).'),
            data: {
                warehouseMaterial: mat,
                returnRecord,
                bomReduced: !!matchedBomItem,
                oldPlannedQty,
                newPlannedQty
            }
        });
    } catch (err) {
        console.error('Error in returnWarehouseMaterial:', err);
        res.status(500).json({ success: false, message: 'Failed to process material return.', error: err.message });
    }
}

async function getAllWarehouseReturns(req, res) {
    try {
        const returns = await InventoryReturn.findAll({
            order: [['returnDate', 'DESC'], ['id', 'DESC']]
        });
        res.json({ success: true, data: returns });
    } catch (err) {
        console.error('Error fetching warehouse returns:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch warehouse returns.' });
    }
}


// ==========================================
// 3. GATE PASS CONTROLLER
// ==========================================
async function getAllGatePasses(req, res) {
    try {
        const passes = await GatePass.findAll({
            include: [{ model: GatePassItem, as: 'items' }],
            order: [['gatePassDate', 'DESC'], ['id', 'DESC']]
        });
        res.json({ success: true, data: passes });
    } catch (err) {
        console.error('Error fetching gate passes:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch gate passes' });
    }
}

// --- Gate Pass Helper Functions ---
async function findMatchingProject(clientName) {
    if (!clientName || !clientName.trim()) return null;
    const clean = clientName.trim();

    // 1. Check for SP code like SP427 or SP-427 or SP 427
    const spMatch = clean.match(/SP[-\s]?(\d+)/i);
    if (spMatch) {
        const siteId = `SP${spMatch[1]}`;
        const proj = await ProjectMaster.findOne({
            where: {
                [Op.or]: [
                    { siteId: siteId },
                    { siteId: { [Op.like]: `%${spMatch[1]}%` } },
                    { clientName: { [Op.like]: `%${clean}%` } }
                ]
            }
        });
        if (proj) return proj;
    }

    // 2. Exact or partial match on clientName
    let proj = await ProjectMaster.findOne({
        where: { clientName: clean }
    });
    if (proj) return proj;

    proj = await ProjectMaster.findOne({
        where: {
            [Op.or]: [
                { clientName: { [Op.like]: `%${clean}%` } },
                { siteId: clean }
            ]
        }
    });
    return proj;
}

async function findMatchingWarehouseMaterial(it) {
    const name = (it.materialName || '').trim();
    const grp = (it.materialGroup || '').trim();
    const cat = (it.categoryType || '').trim();
    const spec = (it.specification || '').trim();
    if (!name && !spec && !grp && !cat) return null;

    let mat = null;
    // 0. Match by group, category, and specification
    if (grp && cat && spec) {
        mat = await WarehouseMaterial.findOne({
            where: {
                materialGroup: grp,
                categoryType: cat,
                specification: spec
            }
        });
    }

    // 0b. Match by category and specification (e.g. DC Cable + 4Sqmm)
    if (!mat && cat && spec) {
        mat = await WarehouseMaterial.findOne({
            where: {
                categoryType: cat,
                specification: spec
            }
        });
    }

    // 1. Match by group and specification
    if (!mat && grp && spec) {
        mat = await WarehouseMaterial.findOne({
            where: {
                materialGroup: grp,
                specification: spec
            }
        });
    }

    // 2. Match by exact specification
    if (!mat && spec) {
        mat = await WarehouseMaterial.findOne({
            where: {
                specification: spec
            }
        });
    }

    // 3. Match by exact materialName
    if (!mat && name) {
        mat = await WarehouseMaterial.findOne({
            where: {
                materialName: name
            }
        });
    }

    // 4. Substring match by specification
    if (!mat && spec) {
        mat = await WarehouseMaterial.findOne({
            where: {
                [Op.or]: [
                    { specification: { [Op.like]: `%${spec}%` } },
                    { materialName: { [Op.like]: `%${spec}%` } }
                ]
            }
        });
    }

    // 5. Substring match by materialName
    if (!mat && name) {
        mat = await WarehouseMaterial.findOne({
            where: {
                materialName: { [Op.like]: `%${name}%` }
            }
        });
    }

    // 6. Match by group alone or group substring - ONLY if neither spec nor specific material name is specified!
    if (!mat && grp && !spec && (!name || name.toLowerCase() === grp.toLowerCase())) {
        mat = await WarehouseMaterial.findOne({
            where: {
                [Op.or]: [
                    { materialGroup: grp },
                    { materialName: grp },
                    { materialName: { [Op.like]: `%${grp}%` } }
                ]
            }
        });
    }

    return mat;
}

async function deductWarehouseStock(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    for (const it of items) {
        const qty = parseFloat(it.quantity) || 0;
        if (qty <= 0) continue;

        let mat = await findMatchingWarehouseMaterial(it);
        if (mat) {
            const currentStock = parseFloat(mat.inStock) || 0;
            const newStock = Math.max(0, currentStock - qty);
            const autoStatus = computeWarehouseStockStatus(mat.materialName, mat.unit, newStock);
            await mat.update({
                inStock: newStock,
                status: autoStatus
            });
        } else {
            const name = (it.materialName || '').trim();
            const grp = (it.materialGroup || '').trim();
            const cat = (it.categoryType || '').trim();
            const spec = (it.specification || '').trim();
            const unit = (it.unit || 'Nos').trim();
            const autoName = name || [grp, cat, spec].filter(Boolean).join(' - ') || 'Material';
            await WarehouseMaterial.create({
                materialName: autoName,
                materialGroup: grp || null,
                categoryType: cat || null,
                specification: spec || null,
                unit: unit || 'Nos',
                inStock: 0,
                status: 'Out of Stock'
            });
        }
    }
}

async function restoreWarehouseStock(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    for (const it of items) {
        const qty = parseFloat(it.quantity) || 0;
        if (qty <= 0) continue;

        let mat = await findMatchingWarehouseMaterial(it);
        if (mat) {
            const currentStock = parseFloat(mat.inStock) || 0;
            const newStock = currentStock + qty;
            const autoStatus = computeWarehouseStockStatus(mat.materialName, mat.unit, newStock);
            await mat.update({
                inStock: newStock,
                status: autoStatus
            });
        }
    }
}

async function addWarehouseStock(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    for (const it of items) {
        const name = (it.materialName || '').trim();
        const grp = (it.materialGroup || '').trim();
        const cat = (it.categoryType || '').trim();
        const spec = (it.specification || '').trim();
        const unit = (it.unit || 'Nos').trim();
        const qty = parseFloat(it.quantity) || 0;
        if ((!name && !spec && !grp) || qty <= 0) continue;

        let mat = await findMatchingWarehouseMaterial(it);
        if (mat) {
            const currentStock = parseFloat(mat.inStock) || 0;
            const newStock = currentStock + qty;
            const autoStatus = computeWarehouseStockStatus(mat.materialName, mat.unit || unit, newStock);
            await mat.update({
                inStock: newStock,
                status: autoStatus,
                materialGroup: mat.materialGroup || grp || null,
                categoryType: mat.categoryType || cat || null,
                specification: mat.specification || spec || null
            });
        } else {
            const autoName = name || [grp, cat, spec].filter(Boolean).join(' - ') || 'Material';
            const autoStatus = computeWarehouseStockStatus(autoName, unit, qty);
            await WarehouseMaterial.create({
                materialName: autoName,
                materialGroup: grp || null,
                categoryType: cat || null,
                specification: spec || null,
                unit: unit || 'Nos',
                inStock: qty,
                status: autoStatus
            });
        }
    }
}

async function revertInwardWarehouseStock(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    for (const it of items) {
        const qty = parseFloat(it.quantity) || 0;
        if (qty <= 0) continue;

        let mat = await findMatchingWarehouseMaterial(it);
        if (mat) {
            const currentStock = parseFloat(mat.inStock) || 0;
            const newStock = Math.max(0, currentStock - qty);
            const autoStatus = computeWarehouseStockStatus(mat.materialName, mat.unit, newStock);
            await mat.update({
                inStock: newStock,
                status: autoStatus
            });
        }
    }
}

async function syncGatePassToExpensesAndBom(gatePass, items) {
    try {
        if (!gatePass || !gatePass.clientName) return;
        const project = await findMatchingProject(gatePass.clientName);
        if (!project) return;

        const siteId = project.siteId;
        const gpId = gatePass.id;
        const gpNo = (gatePass.gatePassNo || '').trim() || `GP-${gpId}`;

        // 1. Reset any previously marked PO expenses for this Gate Pass before re-syncing
        const previousDispatchedPos = await SiteExpenseLedger.findAll({
            where: {
                siteId: siteId,
                paymentNote: { [Op.like]: `%[DISPATCHED:GP-${gpId}]%` }
            }
        });
        for (const prevPo of previousDispatchedPos) {
            let rem = prevPo.remarks || '';
            rem = rem.replace(new RegExp(`\\s*\\[Dispatched[^\\]]*GP-${gpId}[^\\]]*\\]`, 'gi'), '').trim();
            const note = (prevPo.paymentNote || '').replace(`[DISPATCHED:GP-${gpId}]`, '').trim();
            await prevPo.update({
                claimStatus: 'Active',
                remarks: rem,
                paymentNote: note || null
            });
        }

        // Remove previous direct warehouse dispatch expense entries for this Gate Pass
        await SiteExpenseLedger.destroy({
            where: {
                siteId: siteId,
                [Op.or]: [
                    { paymentNote: `GATEPASS-${gpId}` },
                    { paymentNote: `GATEPASS-${gpId}-TRANS` },
                    { billVoucher: `GP-${gpId}` },
                    { billVoucher: `GP-${gpId}-TRANS` }
                ]
            }
        });

        // Parse ProjectMaster.bomItems
        let bomItems = [];
        if (project.bomItems) {
            if (typeof project.bomItems === 'string') {
                try { bomItems = JSON.parse(project.bomItems); } catch(e) { bomItems = []; }
            } else if (Array.isArray(project.bomItems)) {
                bomItems = [...project.bomItems];
            }
        }

        // Fetch all client gate passes to calculate accurate movement tracking
        const allClientPasses = await GatePass.findAll({
            where: { clientName: gatePass.clientName },
            include: [{ model: GatePassItem, as: 'items' }]
        });

        // 2. Synchronize each material item
        const validItems = Array.isArray(items) ? items : [];
        for (const it of validItems) {
            const qty = parseFloat(it.quantity) || 0;
            const rate = parseFloat(it.rate) || 0;
            const amt = it.amount !== undefined && it.amount !== null ? (parseFloat(it.amount) || 0) : (qty * rate);

            const itGrp = (it.materialGroup || '').toLowerCase().trim();
            const itCat = (it.categoryType || '').toLowerCase().trim();
            const itSpec = (it.specification || '').toLowerCase().trim();
            const matName = (it.materialName || '').toLowerCase().trim();

            // Find matching BOM item with tiered prioritization
            let matched = null;
            if (itGrp && itCat && itSpec) {
                matched = bomItems.find(b =>
                    (b.materialGroup || '').toLowerCase().trim() === itGrp &&
                    (b.categoryType || '').toLowerCase().trim() === itCat &&
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matched && itCat && itSpec) {
                matched = bomItems.find(b =>
                    (b.categoryType || '').toLowerCase().trim() === itCat &&
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matched && itCat) {
                matched = bomItems.find(b =>
                    (b.categoryType || '').toLowerCase().trim() === itCat ||
                    (b.specification || '').toLowerCase().trim() === itCat
                );
            }
            if (!matched && itGrp && itSpec) {
                matched = bomItems.find(b =>
                    (b.materialGroup || '').toLowerCase().trim() === itGrp &&
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matched && itSpec) {
                matched = bomItems.find(b =>
                    (b.specification || '').toLowerCase().trim() === itSpec
                );
            }
            if (!matched && matName) {
                matched = bomItems.find(b => {
                    const grp = (b.materialGroup || '').toLowerCase().trim();
                    const cat = (b.categoryType || '').toLowerCase().trim();
                    const spec = (b.specification || '').toLowerCase().trim();
                    if (cat && matName.includes(cat)) return true;
                    if (spec && matName.includes(spec)) return true;
                    if (grp && matName.includes(grp)) return true;
                    return false;
                });
            }
            if (!matched && itGrp) {
                matched = bomItems.find(b => (b.materialGroup || '').toLowerCase().trim() === itGrp);
            }

            // Calculate cumulative dispatched for this material across all gate passes for this client
            let cumulativeDispatched = 0;
            for (const gp of allClientPasses) {
                if (gp.id === gpId) {
                    cumulativeDispatched += qty;
                } else if (gp.items && gp.items.length > 0) {
                    for (const gpIt of gp.items) {
                        const gpGrp = (gpIt.materialGroup || '').toLowerCase().trim();
                        const gpSpec = (gpIt.specification || '').toLowerCase().trim();
                        const gpMatName = (gpIt.materialName || '').toLowerCase().trim();
                        if ((itGrp && gpGrp === itGrp && gpSpec === itSpec) || (itSpec && gpSpec === itSpec) || gpMatName === matName) {
                            cumulativeDispatched += (parseFloat(gpIt.quantity) || 0);
                        }
                    }
                }
            }
            if (cumulativeDispatched === 0) cumulativeDispatched = qty;

            const plannedQty = matched ? (parseFloat(matched.plannedQty) || 0) : 0;
            const remaining = plannedQty > 0 ? Math.max(0, plannedQty - cumulativeDispatched) : 0;
            const uom = matched?.uom || it.unit || 'Nos';

            // Construct movement remarks reflecting quantity moved and remaining balance in BOM
            let movementRemarks = '';
            if (plannedQty > 0) {
                if (remaining <= 0) {
                    movementRemarks = `Dispatched ${qty} ${uom} via Gate Pass (Fully Dispatched - 0 ${uom} left of ${plannedQty} ${uom} BOM allocation)`;
                } else {
                    movementRemarks = `Dispatched ${qty} ${uom} via Gate Pass (${remaining} ${uom} to be dispatched of ${plannedQty} ${uom} BOM allocation)`;
                }
            } else {
                movementRemarks = `Dispatched ${qty} ${uom} via Gate Pass (Fully Dispatched)`;
            }
            if (gatePass.remarks && gatePass.remarks.trim()) {
                movementRemarks += ` | Note: ${gatePass.remarks.trim()}`;
            }

            const invNo = (it.invoiceNo || gatePass.invoiceNo || '').trim() || (gatePass.gatePassNo || '').trim() || `GP-${gpId}`;
            const targetPo = (it.poWoNo || gatePass.poWoNo || '').trim();
            const invRef = (it.invoiceNo || gatePass.invoiceNo || '').trim();

            // Check if there is an existing PO for this client or in Central Warehouse
            let matchedPoExpense = null;
            let matchedWarehousePo = null;

            if (targetPo) {
                const isExplicitWhPo = targetPo.toUpperCase().includes('SWH') || targetPo.toUpperCase().includes('WAREHOUSE') || targetPo.toUpperCase().startsWith('SOLAR/SWH');

                // 1. Look in client's own site expenses ONLY if not explicitly a Warehouse PO
                if (!isExplicitWhPo) {
                    matchedPoExpense = await SiteExpenseLedger.findOne({
                        where: {
                            siteId: siteId,
                            [Op.or]: [
                                { referenceNo: targetPo },
                                { referenceNo: { [Op.like]: `%${targetPo}%` } },
                                { invoiceNo: targetPo }
                            ]
                        }
                    });
                }

                // 2. Look in Warehouse POs
                if (!matchedPoExpense) {
                    matchedWarehousePo = await SiteExpenseLedger.findOne({
                        where: {
                            [Op.or]: [
                                { siteId: 'WAREHOUSE' },
                                { siteId: 'SWH' },
                                { siteId: { [Op.like]: '%WAREHOUSE%' } },
                                { siteId: { [Op.like]: '%SWH%' } },
                                { referenceNo: { [Op.like]: '%SWH%' } },
                                { referenceNo: { [Op.like]: '%SOLAR%' } }
                            ],
                            [Op.and]: [
                                {
                                    [Op.or]: [
                                        { referenceNo: targetPo },
                                        { referenceNo: { [Op.like]: `%${targetPo}%` } },
                                        { invoiceNo: targetPo }
                                    ]
                                }
                            ]
                        }
                    });

                    if (!matchedWarehousePo) {
                        try {
                            const vPo = await VendorPoWo.findOne({
                                where: {
                                    [Op.or]: [
                                        { poWoNumber: targetPo },
                                        { poWoNumber: { [Op.like]: `%${targetPo}%` } },
                                        { invoiceNo: targetPo }
                                    ]
                                }
                            });
                            if (vPo) {
                                matchedWarehousePo = {
                                    referenceNo: vPo.poWoNumber,
                                    invoiceNo: vPo.invoiceNo || '',
                                    vendorName: vPo.vendorName || '',
                                    purpose: vPo.materialDescription || 'Material',
                                    category: 'Warehouse'
                                };
                            }
                        } catch (vErr) {}
                    }
                }
            }

            if (!matchedPoExpense && invRef && (invRef.toUpperCase().includes('PO') || invRef.toUpperCase().includes('SOLAR'))) {
                matchedPoExpense = await SiteExpenseLedger.findOne({
                    where: {
                        siteId: siteId,
                        referenceNo: { [Op.like]: `%${invRef}%` }
                    }
                });
            }

            // Fallback match: PO expense for this site matching the material/spec
            if (!matchedPoExpense && !matchedWarehousePo) {
                const candidatePos = await SiteExpenseLedger.findAll({
                    where: {
                        siteId: siteId,
                        paymentThrough: { [Op.in]: ['P.O', 'W.O', 'PO', 'WO', 'p.o', 'w.o', 'po', 'wo'] }
                    }
                });

                for (const cPo of candidatePos) {
                    const purp = (cPo.purpose || '').toLowerCase();
                    const cRem = (cPo.remarks || '').toLowerCase();
                    const isAlreadyDispatched = cPo.claimStatus === 'Dispatched' && !cRem.includes(`gp-${gpId}`);
                    if (isAlreadyDispatched) continue;

                    if (itSpec && purp.includes(itSpec)) { matchedPoExpense = cPo; break; }
                    if (itGrp && purp.includes(itGrp)) { matchedPoExpense = cPo; break; }
                    if (matName && (purp.includes(matName) || matName.includes(purp))) { matchedPoExpense = cPo; break; }
                }
            }

            const isFullyDispatched = plannedQty > 0 ? (cumulativeDispatched >= plannedQty) : (qty > 0);

            if (matchedPoExpense) {
                // Client PO matched: Mark as Dispatched (or Partially Dispatched) in ledger
                let cleanRem = matchedPoExpense.remarks || '';
                cleanRem = cleanRem.replace(new RegExp(`\\s*\\[Dispatched[^\\]]*GP-${gpId}[^\\]]*\\]`, 'gi'), '').trim();

                const dispatchNote = `[Dispatched ${qty} ${uom} via Gate Pass ${gpNo} on ${it.dispatchDate || gatePass.gatePassDate || new Date().toISOString().substring(0, 10)} (${isFullyDispatched ? 'Fully Dispatched' : remaining + ' ' + uom + ' to be dispatched'})]`;
                const finalRemarks = cleanRem ? `${cleanRem} ${dispatchNote}` : dispatchNote;

                const curNote = matchedPoExpense.paymentNote || '';
                const newNote = curNote.includes(`[DISPATCHED:GP-${gpId}]`) ? curNote : `${curNote} [DISPATCHED:GP-${gpId}]`.trim();

                await matchedPoExpense.update({
                    claimStatus: isFullyDispatched ? 'Dispatched' : 'Partially Dispatched',
                    remarks: finalRemarks,
                    paymentNote: newNote,
                    invoiceNo: matchedPoExpense.invoiceNo || it.invoiceNo || gpNo
                });
            } else {
                // Warehouse PO matched or direct Warehouse issue:
                // Annotate the warehouse PO if matched with distributed count and left out remaining stock
                if (matchedWarehousePo) {
                    let whRem = matchedWarehousePo.remarks || '';
                    const whMat = await findMatchingWarehouseMaterial(it);
                    const leftStock = whMat ? parseFloat(whMat.inStock) || 0 : 0;
                    const whNote = `[Distributed ${qty} ${uom} to ${project.clientName} (${siteId}) via Gate Pass ${gpNo} | ${leftStock} ${uom} remaining in Warehouse from PO ${targetPo || matchedWarehousePo.referenceNo}]`;
                    if (!whRem.includes(`GP-${gpId}`)) {
                        await matchedWarehousePo.update({
                            remarks: whRem ? `${whRem} ${whNote}` : whNote
                        });
                    }
                }

                // Use the client's quoted rate from the Awarded Site BOM
                const bomRate = matched ? (parseFloat(matched.unitRate) || parseFloat(matched.rate) || 0) : 0;
                let effectiveAmt = amt;
                if (bomRate > 0 && qty > 0) {
                    effectiveAmt = Math.round(qty * bomRate * 100) / 100;
                } else if (rate > 0 && qty > 0) {
                    effectiveAmt = Math.round(qty * rate * 100) / 100;
                }

                // Create an expense record under the client's expenses ledger for this dispatch
                const vendorVal = (it.vendorName || (matchedWarehousePo ? matchedWarehousePo.vendorName : '') || '').trim();
                const purposeVal = it.materialName || (matchedWarehousePo ? matchedWarehousePo.purpose : 'Material');

                await SiteExpenseLedger.create({
                    expenseDate: it.dispatchDate || gatePass.gatePassDate || new Date().toISOString().substring(0, 10),
                    siteId: siteId,
                    clientName: project.clientName,
                    clientSiteName: project.location || project.clientName,
                    mop: 'Warehouse',
                    category: it.materialGroup || (matchedWarehousePo ? matchedWarehousePo.category : 'Warehouse'),
                    paymentThrough: 'Warehouse',
                    paidBy: gatePass.siteEngineer || 'Warehouse Dispatch',
                    billVoucher: 'Submitted',
                    invoiceNo: (it.invoiceNo || gatePass.invoiceNo || '').trim() || invNo,
                    referenceNo: targetPo || (gatePass.poWoNo ? gatePass.poWoNo.trim() : gpNo),
                    vendorName: vendorVal,
                    purpose: purposeVal,
                    amount: effectiveAmt,
                    paymentNote: `GATEPASS-${gpId}`,
                    remarks: movementRemarks,
                    claimStatus: isFullyDispatched ? 'Dispatched' : 'Partially Dispatched'
                });
            }

            // Update matching BOM item: only show tick mark (isDispatched=true) if 100% material is dispatched
            if (matched) {
                const bomRate = parseFloat(matched.unitRate) || parseFloat(matched.rate) || 0;
                const effectiveAllocAmt = (bomRate > 0 && qty > 0) ? Math.round(qty * bomRate * 100) / 100 : amt;
                matched.isDispatched = isFullyDispatched;
                matched.dispatchedQty = cumulativeDispatched;
                matched.dispatchDate = it.dispatchDate || gatePass.gatePassDate;
                matched.allocatedExpenseAmount = (matched.allocatedExpenseAmount || 0) + effectiveAllocAmt;
                matched.expenseSource = 'Warehouse';
                matched.invoiceRef = (it.invoiceNo || gatePass.invoiceNo || '').trim() || invNo;
                matched.poRef = targetPo || gatePass.poWoNo || '';
                matched.warehouseUnitsDrawn = cumulativeDispatched;
                if (remaining <= 0) {
                    matched.remarks = `Dispatched ${cumulativeDispatched} ${uom} (Fully Dispatched - 0 left of ${plannedQty} ${uom} BOM)`;
                } else {
                    matched.remarks = `Dispatched ${cumulativeDispatched} ${uom} (${remaining} ${uom} to be dispatched of ${plannedQty} ${uom} BOM)`;
                }
            }
        }

        // 3. Create expense entry for transportCost if > 0
        const transportCost = parseFloat(gatePass.transportCost) || 0;
        if (transportCost > 0) {
            await SiteExpenseLedger.create({
                expenseDate: gatePass.gatePassDate || new Date().toISOString().substring(0, 10),
                siteId: siteId,
                clientName: project.clientName,
                clientSiteName: project.location || project.clientName,
                mop: 'Warehouse',
                category: 'Warehouse',
                paymentThrough: 'Warehouse',
                paidBy: gatePass.siteEngineer || 'Warehouse Dispatch',
                billVoucher: 'Submitted',
                invoiceNo: gatePass.invoiceNo || gatePass.gatePassNo || `GP-${gpId}`,
                referenceNo: `GP-${gpId}-TRANS`,
                purpose: `Transport Cost - Gate Pass #${gpId}`,
                amount: transportCost,
                paymentNote: `GATEPASS-${gpId}-TRANS`,
                remarks: gatePass.remarks || 'Site Material Transport'
            });

            let transItem = bomItems.find(b => (b.materialGroup || '').toLowerCase().includes('transport'));
            if (transItem) {
                transItem.isDispatched = true;
                transItem.allocatedExpenseAmount = (transItem.allocatedExpenseAmount || 0) + transportCost;
                transItem.expenseSource = 'Warehouse';
                transItem.invoiceRef = gatePass.gatePassNo || `GP-${gpId}`;
            }
        }

        // 4. Save updated BOM items
        if (bomItems.length > 0) {
            project.bomItems = JSON.stringify(bomItems);
        }

        // 5. Recalculate ProjectMaster.siteExpenses, margin, and marginPercentage
        const totalExp = await SiteExpenseLedger.sum('amount', { where: { siteId: siteId } }) || 0;
        project.siteExpenses = parseFloat(Number(totalExp).toFixed(2));
        if (project.siteValue) {
            project.margin = parseFloat(Number(project.siteValue - totalExp).toFixed(2));
            project.marginPercentage = project.siteValue > 0 ? parseFloat(((project.margin / project.siteValue) * 100).toFixed(1)) : 0;
        }
        await project.save();
    } catch (err) {
        console.error('Error syncing gate pass to expenses and BOM:', err);
    }
}

async function removeGatePassExpensesAndRestoreStock(gatePass) {
    try {
        if (!gatePass) return;
        if (Array.isArray(gatePass.items) && gatePass.items.length > 0) {
            await restoreWarehouseStock(gatePass.items);
        }

        const gpId = gatePass.id;

        // Revert any PO expenses marked as dispatched by this Gate Pass
        const dispatchedPos = await SiteExpenseLedger.findAll({
            where: {
                paymentNote: { [Op.like]: `%[DISPATCHED:GP-${gpId}]%` }
            }
        });
        for (const po of dispatchedPos) {
            let rem = po.remarks || '';
            rem = rem.replace(new RegExp(`\\s*\\[Dispatched[^\\]]*GP-${gpId}[^\\]]*\\]`, 'gi'), '').trim();
            const note = (po.paymentNote || '').replace(`[DISPATCHED:GP-${gpId}]`, '').trim();
            await po.update({
                claimStatus: 'Active',
                remarks: rem,
                paymentNote: note || null
            });
        }

        const project = await findMatchingProject(gatePass.clientName);
        if (project) {
            await SiteExpenseLedger.destroy({
                where: {
                    siteId: project.siteId,
                    [Op.or]: [
                        { paymentNote: `GATEPASS-${gpId}` },
                        { paymentNote: `GATEPASS-${gpId}-TRANS` },
                        { billVoucher: `GP-${gpId}` },
                        { billVoucher: `GP-${gpId}-TRANS` }
                    ]
                }
            });

            // Re-sync BOM dispatched quantities without this deleted pass
            const remainingPasses = await GatePass.findAll({
                where: {
                    clientName: gatePass.clientName,
                    id: { [Op.ne]: gpId }
                },
                include: [{ model: GatePassItem, as: 'items' }]
            });

            let bomItems = [];
            if (project.bomItems) {
                if (typeof project.bomItems === 'string') {
                    try { bomItems = JSON.parse(project.bomItems); } catch(e) { bomItems = []; }
                } else if (Array.isArray(project.bomItems)) {
                    bomItems = [...project.bomItems];
                }
            }

            if (bomItems.length > 0) {
                bomItems.forEach(b => {
                    const grp = (b.materialGroup || '').toLowerCase().trim();
                    const spec = (b.specification || '').toLowerCase().trim();
                    let remainingDisp = 0;
                    for (const rp of remainingPasses) {
                        if (rp.items) {
                            for (const rIt of rp.items) {
                                const rGrp = (rIt.materialGroup || '').toLowerCase().trim();
                                const rSpec = (rIt.specification || '').toLowerCase().trim();
                                if ((grp && rGrp === grp && rSpec === spec) || (spec && rSpec === spec)) {
                                    remainingDisp += (parseFloat(rIt.quantity) || 0);
                                }
                            }
                        }
                    }
                    b.dispatchedQty = remainingDisp;
                    b.warehouseUnitsDrawn = remainingDisp;
                    b.isDispatched = remainingDisp > 0;
                    const planned = parseFloat(b.plannedQty) || 0;
                    const rem = planned > 0 ? Math.max(0, planned - remainingDisp) : 0;
                    b.remarks = remainingDisp > 0 ? (rem > 0 ? `Dispatched ${remainingDisp} ${b.uom || ''} (${rem} ${b.uom || ''} to be dispatched of ${planned})` : `Dispatched ${remainingDisp} ${b.uom || ''} (Fully Dispatched)`) : '';
                });
                project.bomItems = JSON.stringify(bomItems);
            }

            const totalExp = await SiteExpenseLedger.sum('amount', { where: { siteId: project.siteId } }) || 0;
            project.siteExpenses = parseFloat(Number(totalExp).toFixed(2));
            if (project.siteValue) {
                project.margin = parseFloat(Number(project.siteValue - totalExp).toFixed(2));
                project.marginPercentage = project.siteValue > 0 ? parseFloat(((project.margin / project.siteValue) * 100).toFixed(1)) : 0;
            }
            await project.save();
        }
    } catch (err) {
        console.error('Error in removeGatePassExpensesAndRestoreStock:', err);
    }
}

async function createGatePass(req, res) {
    try {
        let { gatePassNo, invoiceNo, gatePassDate, descriptions, unit, quantity, clientName, siteEngineer, remarks, items, transportCost, poWoNo } = req.body;
        if (!clientName || !clientName.trim()) {
            return res.status(400).json({ success: false, message: 'Client name is required.' });
        }

        const parsedTransportCost = transportCost !== undefined ? (parseFloat(transportCost) || 0) : 0;

        // Auto-compute descriptions, total quantity, unit, and totalAmount from multiple items if provided
        let calculatedTotalAmount = 0;
        if (Array.isArray(items) && items.length > 0) {
            descriptions = items.map(m => m.materialName || 'Material').join(', ');
            quantity = items.reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0);
            unit = items.length === 1 ? (items[0].unit || 'Nos') : `${items.length} Items`;
            calculatedTotalAmount = items.reduce((sum, m) => {
                const q = parseFloat(m.quantity) || 0;
                const r = parseFloat(m.rate) || 0;
                const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                return sum + a;
            }, 0);
        } else if (req.body.totalAmount !== undefined) {
            calculatedTotalAmount = parseFloat(req.body.totalAmount) || 0;
        }

        // Add transport cost to total amount
        calculatedTotalAmount += parsedTransportCost;

        if (!descriptions || !descriptions.trim()) {
            return res.status(400).json({ success: false, message: 'Descriptions / Materials are required.' });
        }

        const created = await GatePass.create({
            gatePassNo: gatePassNo ? gatePassNo.trim() : null,
            invoiceNo: invoiceNo ? invoiceNo.trim() : null,
            gatePassDate: gatePassDate || new Date().toISOString().substring(0, 10),
            descriptions: descriptions.trim(),
            unit: unit || 'Nos',
            quantity: parseFloat(quantity) || 1,
            clientName: clientName.trim(),
            siteEngineer: siteEngineer || 'Dinesh Kumar',
            remarks: remarks ? remarks.trim() : '',
            totalAmount: calculatedTotalAmount,
            transportCost: parsedTransportCost,
            poWoNo: poWoNo ? poWoNo.trim() : null
        });

        // Insert nested items if provided
        if (Array.isArray(items) && items.length > 0) {
            const itemRecords = items.map(m => {
                const q = parseFloat(m.quantity) || 0;
                const r = parseFloat(m.rate) || 0;
                const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                const grp = (m.materialGroup || '').trim();
                const cat = (m.categoryType || '').trim();
                const spec = (m.specification || '').trim();
                const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                return {
                    gatePassId: created.id,
                    dispatchDate: m.dispatchDate || gatePassDate || new Date().toISOString().substring(0, 10),
                    invoiceNo: (m.invoiceNo || invoiceNo || '').trim(),
                    poWoNo: (m.poWoNo || poWoNo || '').trim() || null,
                    materialName: m.materialName && m.materialName.trim() ? m.materialName.trim() : (autoName || 'Material'),
                    materialGroup: grp || null,
                    categoryType: cat || null,
                    specification: spec || null,
                    quantity: q,
                    unit: m.unit || 'Nos',
                    rate: r,
                    vendorName: (m.vendorName || '').trim(),
                    amount: a
                };
            });
            await GatePassItem.bulkCreate(itemRecords);
        }

        // 1. Deduct Warehouse Stock
        if (Array.isArray(items) && items.length > 0) {
            await deductWarehouseStock(items);
        }

        // 2. Synchronize to SiteExpenseLedger & Project BOM
        await syncGatePassToExpensesAndBom(created, items);

        const full = await GatePass.findByPk(created.id, {
            include: [{ model: GatePassItem, as: 'items' }]
        });

        res.status(201).json({ success: true, data: full });
    } catch (err) {
        console.error('Error creating gate pass:', err);
        res.status(500).json({ success: false, message: 'Failed to create gate pass', error: err.message });
    }
}

async function updateGatePass(req, res) {
    try {
        const { id } = req.params;
        let { gatePassNo, invoiceNo, gatePassDate, descriptions, unit, quantity, clientName, siteEngineer, remarks, items, totalAmount, transportCost, poWoNo } = req.body;
        const pass = await GatePass.findByPk(id, {
            include: [{ model: GatePassItem, as: 'items' }]
        });
        if (!pass) {
            return res.status(404).json({ success: false, message: 'Gate pass not found' });
        }

        // 1. Restore previous stock before applying updates
        if (pass.items && pass.items.length > 0) {
            await restoreWarehouseStock(pass.items);
        }

        const parsedTransportCost = transportCost !== undefined ? (parseFloat(transportCost) || 0) : (pass.transportCost || 0);

        // Auto-compute descriptions, total quantity, unit, and totalAmount from multiple items if provided
        let calculatedTotalAmount = totalAmount !== undefined ? parseFloat(totalAmount) || 0 : (pass.totalAmount || 0);
        if (Array.isArray(items) && items.length > 0) {
            descriptions = items.map(m => m.materialName || 'Material').join(', ');
            quantity = items.reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0);
            unit = items.length === 1 ? (items[0].unit || 'Nos') : `${items.length} Items`;
            calculatedTotalAmount = items.reduce((sum, m) => {
                const q = parseFloat(m.quantity) || 0;
                const r = parseFloat(m.rate) || 0;
                const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                return sum + a;
            }, 0);
            calculatedTotalAmount += parsedTransportCost;
        }

        await pass.update({
            gatePassNo: gatePassNo !== undefined ? (gatePassNo ? gatePassNo.trim() : null) : pass.gatePassNo,
            invoiceNo: invoiceNo !== undefined ? (invoiceNo ? invoiceNo.trim() : null) : pass.invoiceNo,
            gatePassDate: gatePassDate || pass.gatePassDate,
            descriptions: descriptions !== undefined ? descriptions.trim() : pass.descriptions,
            unit: unit !== undefined ? unit : pass.unit,
            quantity: quantity !== undefined ? parseFloat(quantity) || pass.quantity : pass.quantity,
            clientName: clientName !== undefined ? clientName.trim() : pass.clientName,
            siteEngineer: siteEngineer !== undefined ? siteEngineer : pass.siteEngineer,
            remarks: remarks !== undefined ? (remarks ? remarks.trim() : '') : pass.remarks,
            totalAmount: calculatedTotalAmount,
            transportCost: parsedTransportCost,
            poWoNo: poWoNo !== undefined ? (poWoNo ? poWoNo.trim() : null) : pass.poWoNo
        });

        // Replace nested items if provided
        if (Array.isArray(items)) {
            await GatePassItem.destroy({ where: { gatePassId: id } });
            if (items.length > 0) {
                const itemRecords = items.map(m => {
                    const q = parseFloat(m.quantity) || 0;
                    const r = parseFloat(m.rate) || 0;
                    const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                    const grp = (m.materialGroup || '').trim();
                    const cat = (m.categoryType || '').trim();
                    const spec = (m.specification || '').trim();
                    const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                    return {
                        gatePassId: id,
                        dispatchDate: m.dispatchDate || pass.gatePassDate || new Date().toISOString().substring(0, 10),
                        invoiceNo: (m.invoiceNo || invoiceNo || pass.invoiceNo || '').trim(),
                        poWoNo: (m.poWoNo || poWoNo || pass.poWoNo || '').trim() || null,
                        materialName: m.materialName && m.materialName.trim() ? m.materialName.trim() : (autoName || 'Material'),
                        materialGroup: grp || null,
                        categoryType: cat || null,
                        specification: spec || null,
                        quantity: q,
                        unit: m.unit || 'Nos',
                        rate: r,
                        vendorName: (m.vendorName || '').trim(),
                        amount: a
                    };
                });
                await GatePassItem.bulkCreate(itemRecords);
            }
        }

        // 2. Deduct new stock
        if (Array.isArray(items) && items.length > 0) {
            await deductWarehouseStock(items);
        }

        // 3. Synchronize to SiteExpenseLedger & Project BOM
        await syncGatePassToExpensesAndBom(pass, items);

        const full = await GatePass.findByPk(id, {
            include: [{ model: GatePassItem, as: 'items' }]
        });

        res.json({ success: true, data: full });
    } catch (err) {
        console.error('Error updating gate pass:', err);
        res.status(500).json({ success: false, message: 'Failed to update gate pass', error: err.message });
    }
}

async function deleteGatePass(req, res) {
    try {
        const { id } = req.params;
        const pass = await GatePass.findByPk(id, {
            include: [{ model: GatePassItem, as: 'items' }]
        });
        if (!pass) {
            return res.status(404).json({ success: false, message: 'Gate pass not found' });
        }

        // Restore stock and remove expense entries
        await removeGatePassExpensesAndRestoreStock(pass);

        await pass.destroy();
        res.json({ success: true, message: 'Gate pass deleted' });
    } catch (err) {
        console.error('Error deleting gate pass:', err);
        res.status(500).json({ success: false, message: 'Failed to delete gate pass' });
    }
}

// ==========================================
// 4. INWARD CONTROLLER (Inward Stock Addition)
// ==========================================
async function getAllInwards(req, res) {
    try {
        const inwards = await Inward.findAll({
            include: [{ model: InwardItem, as: 'items' }],
            order: [['inwardDate', 'DESC'], ['id', 'DESC']]
        });
        res.json({ success: true, data: inwards });
    } catch (err) {
        console.error('Error fetching inwards:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch inward entries' });
    }
}

async function createInward(req, res) {
    try {
        let { inwardNo, invoiceNo, inwardDate, descriptions, unit, quantity, supplierName, clientName, receivedBy, siteEngineer, remarks, items, transportCost } = req.body;
        
        const finalSupplier = (supplierName || clientName || '').trim();
        const finalReceiver = (receivedBy || siteEngineer || 'Soundarajan').trim();
        const parsedTransportCost = transportCost !== undefined ? (parseFloat(transportCost) || 0) : 0;
        const finalInvoiceNo = (invoiceNo || inwardNo || '').trim();

        let calculatedTotalAmount = 0;
        if (Array.isArray(items) && items.length > 0) {
            descriptions = items.map(m => m.materialName || 'Material').join(', ');
            quantity = items.reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0);
            unit = items.length === 1 ? (items[0].unit || 'Nos') : `${items.length} Items`;
            calculatedTotalAmount = items.reduce((sum, m) => {
                const q = parseFloat(m.quantity) || 0;
                const r = parseFloat(m.rate) || 0;
                const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                return sum + a;
            }, 0);
        } else if (req.body.totalAmount !== undefined) {
            calculatedTotalAmount = parseFloat(req.body.totalAmount) || 0;
        }

        calculatedTotalAmount += parsedTransportCost;

        if (!descriptions || !descriptions.trim()) {
            descriptions = 'Inward Material';
        }

        const created = await Inward.create({
            inwardNo: inwardNo ? inwardNo.trim() : null,
            invoiceNo: finalInvoiceNo || null,
            inwardDate: inwardDate || new Date().toISOString().substring(0, 10),
            descriptions: descriptions.trim(),
            unit: unit || 'Nos',
            quantity: parseFloat(quantity) || 1,
            supplierName: finalSupplier,
            receivedBy: finalReceiver,
            remarks: remarks ? remarks.trim() : '',
            totalAmount: calculatedTotalAmount,
            transportCost: parsedTransportCost
        });

        if (Array.isArray(items) && items.length > 0) {
            const itemRecords = items.map(m => {
                const q = parseFloat(m.quantity) || 0;
                const r = parseFloat(m.rate) || 0;
                const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                const grp = (m.materialGroup || '').trim();
                const cat = (m.categoryType || '').trim();
                const spec = (m.specification || '').trim();
                const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                return {
                    inwardId: created.id,
                    inwardDate: m.inwardDate || inwardDate || new Date().toISOString().substring(0, 10),
                    invoiceNo: (m.invoiceNo || finalInvoiceNo || '').trim(),
                    materialName: m.materialName && m.materialName.trim() ? m.materialName.trim() : (autoName || 'Material'),
                    materialGroup: grp || null,
                    categoryType: cat || null,
                    specification: spec || null,
                    quantity: q,
                    unit: m.unit || 'Nos',
                    rate: r,
                    vendorName: (m.vendorName || finalSupplier || '').trim(),
                    amount: a
                };
            });
            await InwardItem.bulkCreate(itemRecords);
        }

        // Automatically ADD to Warehouse stock! (+)
        if (Array.isArray(items) && items.length > 0) {
            await addWarehouseStock(items);
        }

        const full = await Inward.findByPk(created.id, {
            include: [{ model: InwardItem, as: 'items' }]
        });

        res.status(201).json({ success: true, data: full });
    } catch (err) {
        console.error('Error creating inward:', err);
        res.status(500).json({ success: false, message: 'Failed to create inward record', error: err.message });
    }
}

async function updateInward(req, res) {
    try {
        const { id } = req.params;
        let { inwardNo, invoiceNo, inwardDate, descriptions, unit, quantity, supplierName, clientName, receivedBy, siteEngineer, remarks, items, totalAmount, transportCost } = req.body;
        
        const existing = await Inward.findByPk(id, {
            include: [{ model: InwardItem, as: 'items' }]
        });
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Inward entry not found' });
        }

        // 1. Revert previous stock (-)
        if (existing.items && existing.items.length > 0) {
            await revertInwardWarehouseStock(existing.items);
        }

        const finalSupplier = supplierName !== undefined ? supplierName.trim() : (clientName !== undefined ? clientName.trim() : existing.supplierName);
        const finalReceiver = receivedBy !== undefined ? receivedBy.trim() : (siteEngineer !== undefined ? siteEngineer.trim() : existing.receivedBy);
        const parsedTransportCost = transportCost !== undefined ? (parseFloat(transportCost) || 0) : (existing.transportCost || 0);
        const finalInvoiceNo = invoiceNo !== undefined ? (invoiceNo ? invoiceNo.trim() : null) : (inwardNo ? inwardNo.trim() : existing.invoiceNo);

        let calculatedTotalAmount = totalAmount !== undefined ? parseFloat(totalAmount) || 0 : (existing.totalAmount || 0);
        if (Array.isArray(items) && items.length > 0) {
            descriptions = items.map(m => m.materialName || 'Material').join(', ');
            quantity = items.reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0);
            unit = items.length === 1 ? (items[0].unit || 'Nos') : `${items.length} Items`;
            calculatedTotalAmount = items.reduce((sum, m) => {
                const q = parseFloat(m.quantity) || 0;
                const r = parseFloat(m.rate) || 0;
                const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                return sum + a;
            }, 0);
            calculatedTotalAmount += parsedTransportCost;
        }

        await existing.update({
            inwardNo: inwardNo !== undefined ? (inwardNo ? inwardNo.trim() : null) : existing.inwardNo,
            invoiceNo: finalInvoiceNo,
            inwardDate: inwardDate || existing.inwardDate,
            descriptions: descriptions !== undefined ? descriptions.trim() : existing.descriptions,
            unit: unit !== undefined ? unit : existing.unit,
            quantity: quantity !== undefined ? parseFloat(quantity) || existing.quantity : existing.quantity,
            supplierName: finalSupplier,
            receivedBy: finalReceiver,
            remarks: remarks !== undefined ? (remarks ? remarks.trim() : '') : existing.remarks,
            totalAmount: calculatedTotalAmount,
            transportCost: parsedTransportCost
        });

        if (Array.isArray(items)) {
            await InwardItem.destroy({ where: { inwardId: id } });
            if (items.length > 0) {
                const itemRecords = items.map(m => {
                    const q = parseFloat(m.quantity) || 0;
                    const r = parseFloat(m.rate) || 0;
                    const a = m.amount !== undefined ? (parseFloat(m.amount) || 0) : (q * r);
                    const grp = (m.materialGroup || '').trim();
                    const cat = (m.categoryType || '').trim();
                    const spec = (m.specification || '').trim();
                    const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                    return {
                        inwardId: id,
                        inwardDate: m.inwardDate || existing.inwardDate || new Date().toISOString().substring(0, 10),
                        invoiceNo: (m.invoiceNo || finalInvoiceNo || '').trim(),
                        materialName: m.materialName && m.materialName.trim() ? m.materialName.trim() : (autoName || 'Material'),
                        materialGroup: grp || null,
                        categoryType: cat || null,
                        specification: spec || null,
                        quantity: q,
                        unit: m.unit || 'Nos',
                        rate: r,
                        vendorName: (m.vendorName || finalSupplier || '').trim(),
                        amount: a
                    };
                });
                await InwardItem.bulkCreate(itemRecords);
            }
        }

        // 2. Add new updated stock (+)
        if (Array.isArray(items) && items.length > 0) {
            await addWarehouseStock(items);
        }

        const full = await Inward.findByPk(id, {
            include: [{ model: InwardItem, as: 'items' }]
        });

        res.json({ success: true, data: full });
    } catch (err) {
        console.error('Error updating inward:', err);
        res.status(500).json({ success: false, message: 'Failed to update inward record', error: err.message });
    }
}

async function deleteInward(req, res) {
    try {
        const { id } = req.params;
        const existing = await Inward.findByPk(id, {
            include: [{ model: InwardItem, as: 'items' }]
        });
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Inward entry not found' });
        }

        // Revert added stock (-)
        if (existing.items && existing.items.length > 0) {
            await revertInwardWarehouseStock(existing.items);
        }

        await existing.destroy();
        res.json({ success: true, message: 'Inward entry deleted successfully' });
    } catch (err) {
        console.error('Error deleting inward:', err);
        res.status(500).json({ success: false, message: 'Failed to delete inward entry' });
    }
}

// ==========================================
// 5. CART ITEMS CONTROLLER (Screenshot 2)
// ==========================================
async function getCartItems(req, res) {
    try {
        const items = await CartItem.findAll({
            order: [['orderDate', 'DESC'], ['id', 'DESC']]
        });

        // Compute summary metrics for the Order Summary card
        const totalItems = items.length;
        const totalQuantity = items.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
        const totalAmount = items.reduce((sum, item) => sum + (parseFloat(item.totalAmount) || 0), 0);
        
        const siteSet = new Set(items.map(i => i.clientLocation).filter(Boolean));
        const vendorSet = new Set(items.map(i => i.vendorName).filter(Boolean));

        const statusCounts = {};
        items.forEach(i => {
            const st = i.procurementStatus || 'Yet to Start';
            statusCounts[st] = (statusCounts[st] || 0) + 1;
        });

        res.json({
            success: true,
            data: items,
            summary: {
                totalItems,
                totalQuantity,
                totalAmount,
                activeSitesCount: siteSet.size,
                assignedVendorsCount: vendorSet.size,
                statusCounts
            }
        });
    } catch (err) {
        console.error('Error fetching cart items:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch cart items' });
    }
}

async function createCartItem(req, res) {
    try {
        const { items, orderDate, vendorName, procurementStatus, material, clientLocation, quantity, unit, totalAmount, materialGroup, categoryType, specification } = req.body;

        // If multiple items are provided (batch creation)
        if (Array.isArray(items) && items.length > 0) {
            const validRows = items.filter(r => (r.material && r.material.trim()) || (r.specification && r.specification.trim()) || (r.materialGroup && r.materialGroup.trim()));
            if (validRows.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one valid material item is required.' });
            }
            const toCreate = validRows.map(r => {
                const grp = (r.materialGroup || '').trim();
                const cat = (r.categoryType || '').trim();
                const spec = (r.specification || '').trim();
                const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
                return {
                    orderDate: r.orderDate || orderDate || new Date().toISOString().substring(0, 10),
                    material: (r.material && r.material.trim()) ? r.material.trim() : (autoName || 'Material'),
                    materialGroup: grp || null,
                    categoryType: cat || null,
                    specification: spec || null,
                    clientLocation: (r.clientLocation || clientLocation || '').trim(),
                    quantity: parseFloat(r.quantity) || 1,
                    unit: r.unit || 'Nos',
                    vendorName: (r.vendorName !== undefined && r.vendorName !== '' ? r.vendorName : (vendorName || '')).trim(),
                    procurementStatus: r.procurementStatus || procurementStatus || 'Yet to Start',
                    totalAmount: parseFloat(r.totalAmount) || 0.00
                };
            });
            const createdItems = await CartItem.bulkCreate(toCreate);
            return res.status(201).json({ success: true, data: createdItems, count: createdItems.length });
        }

        // Single item fallback
        const grp = (materialGroup || '').trim();
        const cat = (categoryType || '').trim();
        const spec = (specification || '').trim();
        const autoName = [grp, cat, spec].filter(Boolean).join(' - ');
        const finalMat = (material && material.trim()) ? material.trim() : autoName;

        if (!finalMat) {
            return res.status(400).json({ success: false, message: 'Material is required.' });
        }

        const created = await CartItem.create({
            orderDate: orderDate || new Date().toISOString().substring(0, 10),
            material: finalMat,
            materialGroup: grp || null,
            categoryType: cat || null,
            specification: spec || null,
            clientLocation: (clientLocation || '').trim(),
            quantity: parseFloat(quantity) || 1,
            unit: unit || 'Nos',
            vendorName: vendorName ? vendorName.trim() : '',
            procurementStatus: procurementStatus || 'Yet to Start',
            totalAmount: parseFloat(totalAmount) || 0.00
        });

        res.status(201).json({ success: true, data: created });
    } catch (err) {
        console.error('Error creating cart item:', err);
        res.status(500).json({ success: false, message: 'Failed to create cart item' });
    }
}

async function updateCartItem(req, res) {
    try {
        const { id } = req.params;
        const item = await CartItem.findByPk(id);
        if (!item) {
            return res.status(404).json({ success: false, message: 'Cart item not found' });
        }

        const grp = (req.body.materialGroup !== undefined ? req.body.materialGroup : item.materialGroup) || '';
        const cat = (req.body.categoryType !== undefined ? req.body.categoryType : item.categoryType) || '';
        const spec = (req.body.specification !== undefined ? req.body.specification : item.specification) || '';
        let finalMat = req.body.material;
        if (!finalMat || !finalMat.trim()) {
            finalMat = [grp, cat, spec].filter(Boolean).join(' - ') || item.material;
        }

        await item.update({
            ...req.body,
            material: finalMat,
            materialGroup: grp ? grp.trim() : null,
            categoryType: cat ? cat.trim() : null,
            specification: spec ? spec.trim() : null
        });
        res.json({ success: true, data: item });
    } catch (err) {
        console.error('Error updating cart item:', err);
        res.status(500).json({ success: false, message: 'Failed to update cart item' });
    }
}

async function deleteCartItem(req, res) {
    try {
        const { id } = req.params;
        const item = await CartItem.findByPk(id);
        if (!item) {
            return res.status(404).json({ success: false, message: 'Cart item not found' });
        }

        await item.destroy();
        res.json({ success: true, message: 'Cart item deleted' });
    } catch (err) {
        console.error('Error deleting cart item:', err);
        res.status(500).json({ success: false, message: 'Failed to delete cart item' });
    }
}

async function deleteAllIndents(req, res) {
    try {
        await IndentMaterial.destroy({ where: {} });
        await Indent.destroy({ where: {} });
        res.json({ success: true, message: 'All indents cleared successfully' });
    } catch (err) {
        console.error('Error clearing indents:', err);
        res.status(500).json({ success: false, message: 'Failed to clear indents' });
    }
}

async function deleteAllWarehouseMaterials(req, res) {
    try {
        await WarehouseMaterial.destroy({ where: {} });
        res.json({ success: true, message: 'All warehouse stock materials cleared successfully' });
    } catch (err) {
        console.error('Error clearing warehouse materials:', err);
        res.status(500).json({ success: false, message: 'Failed to clear warehouse materials' });
    }
}

async function deleteAllGatePasses(req, res) {
    try {
        await GatePassItem.destroy({ where: {} });
        await GatePass.destroy({ where: {} });
        res.json({ success: true, message: 'All gate passes cleared successfully' });
    } catch (err) {
        console.error('Error clearing gate passes:', err);
        res.status(500).json({ success: false, message: 'Failed to clear gate passes' });
    }
}

async function deleteAllInwards(req, res) {
    try {
        await InwardItem.destroy({ where: {} });
        await Inward.destroy({ where: {} });
        res.json({ success: true, message: 'All inward entries cleared successfully' });
    } catch (err) {
        console.error('Error clearing inward records:', err);
        res.status(500).json({ success: false, message: 'Failed to clear inward records' });
    }
}

async function deleteAllCartItems(req, res) {
    try {
        await CartItem.destroy({ where: {} });
        res.json({ success: true, message: 'All cart items cleared successfully' });
    } catch (err) {
        console.error('Error clearing cart items:', err);
        res.status(500).json({ success: false, message: 'Failed to clear cart items' });
    }
}

// ==========================================
// 6. CLIENT POS FOR GATE PASS
// ==========================================
async function getClientPos(req, res) {
    try {
        const { clientName, siteId } = req.query;
        let targetSiteId = siteId;

        if (!targetSiteId && clientName) {
            const project = await findMatchingProject(clientName);
            if (project) {
                targetSiteId = project.siteId;
            } else {
                targetSiteId = clientName;
            }
        }

        const rawClean = targetSiteId ? String(targetSiteId).replace(/:/g, '').trim() : '';
        const spMatch = rawClean ? rawClean.match(/SP[-_\s]*(\d+)/i) : null;
        const cleanSiteId = spMatch ? `SP${spMatch[1]}` : rawClean;

        const siteFilters = [
            { siteId: 'WAREHOUSE' },
            { siteId: 'SWH' },
            { siteId: { [Op.like]: '%WAREHOUSE%' } },
            { siteId: { [Op.like]: '%SWH%' } },
            { referenceNo: { [Op.like]: '%SWH%' } },
            { referenceNo: { [Op.like]: '%SOLAR%' } }
        ];

        if (targetSiteId) {
            siteFilters.push(
                { siteId: targetSiteId },
                { siteId: rawClean }
            );
            if (cleanSiteId) {
                siteFilters.push(
                    { siteId: cleanSiteId },
                    { siteId: { [Op.like]: `${cleanSiteId} %` } }
                );
            }
            if (clientName) {
                siteFilters.push(
                    { clientName: { [Op.like]: `%${clientName}%` } }
                );
            }
        }

        const pos = await SiteExpenseLedger.findAll({
            where: {
                [Op.or]: siteFilters,
                paymentThrough: {
                    [Op.in]: ['P.O', 'W.O', 'PO', 'WO', 'p.o', 'w.o', 'po', 'wo', 'Warehouse', 'WAREHOUSE']
                }
            },
            order: [['expenseDate', 'DESC'], ['id', 'DESC']]
        });

        const seenPoNumbers = new Set();
        const formatted = [];

        for (const p of pos) {
            const rawSite = (p.siteId || '').toUpperCase();
            const rawRef = (p.referenceNo || '').toUpperCase();
            const isWh = rawSite.includes('WAREHOUSE') || rawSite.includes('SWH') || rawRef.includes('/SWH/') || rawRef.startsWith('SOLAR/SWH');
            const poNo = (p.referenceNo || '').trim() || `PO-${p.id}`;
            const key = poNo.toLowerCase();
            if (seenPoNumbers.has(key)) continue;
            seenPoNumbers.add(key);

            formatted.push({
                id: p.id,
                siteId: p.siteId,
                clientName: p.clientName,
                isWarehouse: isWh,
                date: p.expenseDate,
                poWoNo: poNo,
                invoiceNo: p.invoiceNo || '',
                vendorName: p.vendorName || '',
                purpose: p.purpose || '',
                amount: parseFloat(p.amount) || 0,
                remarks: p.remarks || '',
                claimStatus: p.claimStatus || 'Active',
                label: `${poNo} - ${p.purpose || 'Material'} (₹${(parseFloat(p.amount) || 0).toLocaleString('en-IN')}) [${isWh ? 'Warehouse PO' : (p.clientName || p.siteId)}]`
            });
        }

        // Also merge from VendorPoWo if not already listed
        try {
            const vPos = await VendorPoWo.findAll({
                where: {
                    [Op.or]: [
                        { clientName: { [Op.like]: '%Warehouse%' } },
                        { clientName: { [Op.like]: '%SWH%' } },
                        { poWoNumber: { [Op.like]: '%SWH%' } },
                        { poWoNumber: { [Op.like]: '%SOLAR%' } },
                        ...(targetSiteId ? [
                            { clientName: { [Op.like]: `%${targetSiteId}%` } },
                            ...(cleanSiteId ? [{ clientName: { [Op.like]: `%${cleanSiteId}%` } }] : [])
                        ] : []),
                        ...(clientName ? [{ clientName: { [Op.like]: `%${clientName}%` } }] : [])
                    ]
                },
                order: [['date', 'DESC'], ['id', 'DESC']]
            });

            for (const vp of vPos) {
                const poNo = (vp.poWoNumber || '').trim();
                if (!poNo) continue;
                const key = poNo.toLowerCase();
                if (seenPoNumbers.has(key)) continue;
                seenPoNumbers.add(key);

                const cName = (vp.clientName || '').toUpperCase();
                const isWh = cName.includes('WAREHOUSE') || cName.includes('SWH') || poNo.toUpperCase().includes('/SWH/') || poNo.toUpperCase().startsWith('SOLAR/SWH');

                formatted.push({
                    id: vp.id,
                    siteId: isWh ? 'WAREHOUSE' : (targetSiteId || 'UNASSIGNED'),
                    clientName: vp.clientName || 'Central Warehouse (SWH)',
                    isWarehouse: isWh,
                    date: vp.date,
                    poWoNo: poNo,
                    invoiceNo: vp.invoiceNo || '',
                    vendorName: vp.vendorName || '',
                    purpose: vp.materialDescription || '',
                    amount: parseFloat(vp.orderValue) || 0,
                    remarks: vp.remarks || '',
                    claimStatus: vp.billVoucherStatus || 'Active',
                    label: `${poNo} - ${vp.materialDescription || 'Material'} (₹${(parseFloat(vp.orderValue) || 0).toLocaleString('en-IN')}) [${isWh ? 'Warehouse PO' : (vp.clientName || 'PO')}]`
                });
            }
        } catch (vErr) {
            console.warn('Warning querying VendorPoWo in getClientPos:', vErr.message);
        }

        res.json({ success: true, data: formatted });
    } catch (err) {
        console.error('Error fetching client POs:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch client POs', error: err.message });
    }
}

// ==========================================
// 7. CART DISPATCH -> AUTO PO & MOVE TO INWARD
// ==========================================
async function dispatchCartItem(req, res) {
    try {
        const { id } = req.params;
        const { date, invoiceNo, poWoNo } = req.body;

        if (!invoiceNo || !invoiceNo.trim()) {
            return res.status(400).json({ success: false, message: 'Invoice No. is required.' });
        }
        if (!poWoNo || !poWoNo.trim()) {
            return res.status(400).json({ success: false, message: 'PO/WO No. is required.' });
        }

        const cartItem = await CartItem.findByPk(id);
        if (!cartItem) {
            return res.status(404).json({ success: false, message: 'Cart item not found.' });
        }

        const dispatchDate = date || new Date().toISOString().substring(0, 10);
        const finalInvoiceNo = invoiceNo.trim();
        const finalPoWoNo = poWoNo.trim();

        // 1. Update CartItem status to Dispatched and record invoice & PO
        await cartItem.update({
            procurementStatus: 'Dispatched',
            invoiceNo: finalInvoiceNo,
            poWoNo: finalPoWoNo
        });

        // 2. Resolve Site & Client
        const clientLoc = (cartItem.clientLocation || '').trim();
        let siteId = 'WAREHOUSE';
        let clientName = 'Central Warehouse';
        let clientSiteName = 'Central Warehouse (SWH)';
        let targetProject = null;

        if (clientLoc) {
            targetProject = await findMatchingProject(clientLoc);
            if (targetProject) {
                siteId = targetProject.siteId;
                clientName = targetProject.clientName;
                clientSiteName = targetProject.location || targetProject.clientName;
            } else {
                siteId = clientLoc;
                clientName = clientLoc;
                clientSiteName = clientLoc;
            }
        }

        const grp = (cartItem.materialGroup || '').trim();
        const cat = (cartItem.categoryType || '').trim();
        const spec = (cartItem.specification || '').trim();
        const autoName = cartItem.material || [grp, cat !== 'Standard' ? cat : '', spec].filter(Boolean).join(' - ') || spec || grp || 'Material';
        const qty = parseFloat(cartItem.quantity) || 1;
        const amt = parseFloat(cartItem.totalAmount) || 0;
        const rate = qty > 0 ? (amt / qty) : 0;
        const orderType = (finalPoWoNo.toUpperCase().startsWith('WO') || finalPoWoNo.toUpperCase().includes('/WO-')) ? 'W.O' : 'P.O';

        // 3. Register PO in SiteExpenseLedger
        const poExpense = await SiteExpenseLedger.create({
            expenseDate: dispatchDate,
            siteId: siteId,
            clientName: clientName,
            clientSiteName: clientSiteName,
            mop: 'Office',
            category: 'Procurement',
            paymentThrough: orderType,
            paidBy: 'OFFICE',
            billVoucher: 'Submitted',
            invoiceNo: finalInvoiceNo,
            referenceNo: finalPoWoNo,
            vendorName: (cartItem.vendorName || '').trim(),
            purpose: autoName,
            amount: amt,
            remarks: `Procured via Cart - ${qty} ${cartItem.unit} ${autoName} (PO: ${finalPoWoNo})`,
            claimStatus: 'Active'
        });

        // Sync with VendorPoWo
        if (cartItem.vendorName && cartItem.vendorName.trim()) {
            try {
                const vName = cartItem.vendorName.trim();
                const vendor = await OfficeVendor.findOne({
                    where: {
                        [Op.or]: [
                            { vendorName: vName },
                            { vendorName: { [Op.like]: `%${vName}%` } }
                        ]
                    }
                });
                await VendorPoWo.create({
                    vendorId: vendor ? vendor.id : 0,
                    vendorName: vName,
                    date: dispatchDate,
                    poWoNumber: finalPoWoNo,
                    orderValue: amt,
                    materialDescription: `${qty} ${cartItem.unit} - ${autoName}`,
                    clientName: siteId === 'WAREHOUSE' ? 'Central Warehouse (SWH)' : `${clientName} (${siteId})`,
                    orderType: orderType,
                    generatedBy: 'OFFICE',
                    billVoucherStatus: 'Submitted',
                    invoiceNo: finalInvoiceNo,
                    remarks: `Auto-registered from Cart Dispatch (Invoice: ${finalInvoiceNo})`
                });
            } catch (vErr) {
                console.warn('Warning syncing VendorPoWo in dispatchCartItem:', vErr.message);
            }
        }

        // Recalculate project expenses if linked
        if (targetProject) {
            const totalExp = await SiteExpenseLedger.sum('amount', { where: { siteId: targetProject.siteId } }) || 0;
            targetProject.siteExpenses = parseFloat(Number(totalExp).toFixed(2));
            if (targetProject.siteValue) {
                targetProject.margin = parseFloat(Number(targetProject.siteValue - totalExp).toFixed(2));
                targetProject.marginPercentage = targetProject.siteValue > 0 ? parseFloat(((targetProject.margin / targetProject.siteValue) * 100).toFixed(1)) : 0;
            }
            await targetProject.save();
        }

        // 4. Automatically move to Inward
        const inward = await Inward.create({
            inwardNo: `INW-${Date.now().toString().slice(-6)}`,
            invoiceNo: finalInvoiceNo,
            inwardDate: dispatchDate,
            descriptions: autoName,
            unit: cartItem.unit || 'Nos',
            quantity: qty,
            supplierName: (cartItem.vendorName || '').trim(),
            receivedBy: 'Soundarajan',
            remarks: `Auto-inward from Cart (PO: ${finalPoWoNo})`,
            totalAmount: amt,
            transportCost: 0
        });

        await InwardItem.create({
            inwardId: inward.id,
            inwardDate: dispatchDate,
            invoiceNo: finalInvoiceNo,
            materialName: autoName,
            materialGroup: grp || null,
            categoryType: cat || null,
            specification: spec || null,
            quantity: qty,
            unit: cartItem.unit || 'Nos',
            rate: rate,
            vendorName: (cartItem.vendorName || '').trim(),
            amount: amt
        });

        // 5. Automatically ADD to Warehouse Stock (+)
        await addWarehouseStock([{
            materialName: autoName,
            materialGroup: grp,
            categoryType: cat,
            specification: spec,
            quantity: qty,
            unit: cartItem.unit || 'Nos'
        }]);

        res.json({
            success: true,
            message: `Material marked as Dispatched! Registered PO ${finalPoWoNo} and moved to Inward with Invoice ${finalInvoiceNo}.`,
            data: {
                cartItem,
                inwardId: inward.id,
                expenseId: poExpense.id
            }
        });
    } catch (err) {
        console.error('Error dispatching cart item:', err);
        res.status(500).json({ success: false, message: 'Failed to dispatch cart item', error: err.message });
    }
}

// ==========================================
// 8. SEED DATA & SCHEMA GENERATOR
// ==========================================
async function seedInventoryIfEmpty() {
    try {
        const { conDb } = require('../database/database');
        try {
            await conDb.query("ALTER TABLE inventory_gate_passes ADD COLUMN gate_pass_no VARCHAR(100) NULL AFTER id;");
        } catch (e) {
            // Column already exists or table alter not required
        }
        try {
            await conDb.query("ALTER TABLE inventory_gate_pass_items ADD COLUMN invoice_no VARCHAR(100) NULL AFTER dispatch_date;");
        } catch (e) {}
        try {
            await conDb.query("ALTER TABLE inventory_inwards ADD COLUMN invoice_no VARCHAR(100) NULL AFTER inward_no;");
        } catch (e) {}
        try {
            await conDb.query("ALTER TABLE inventory_inward_items ADD COLUMN invoice_no VARCHAR(100) NULL AFTER inward_date;");
        } catch (e) {}
        return;
    } catch (err) {
        console.error('Error seeding Inventory module:', err);
    }
}

module.exports = {
    // Indent
    getAllIndents,
    getIndentById,
    createIndent,
    updateIndent,
    deleteIndent,
    deleteAllIndents,
    // Warehouse
    getAllWarehouseMaterials,
    createWarehouseMaterial,
    updateWarehouseMaterial,
    deleteWarehouseMaterial,
    deleteAllWarehouseMaterials,
    returnWarehouseMaterial,
    getAllWarehouseReturns,
    // Gate Pass
    getAllGatePasses,
    createGatePass,
    updateGatePass,
    deleteGatePass,
    deleteAllGatePasses,
    getClientPos,
    // Inward
    getAllInwards,
    createInward,
    updateInward,
    deleteInward,
    deleteAllInwards,
    // Cart
    getCartItems,
    createCartItem,
    updateCartItem,
    deleteCartItem,
    deleteAllCartItems,
    dispatchCartItem,
    // Stock Helpers
    addWarehouseStock,
    deductWarehouseStock,
    // Seed
    seedInventoryIfEmpty
};

const { MasterList, MasterListItem } = require('../models/MasterList');
const { OfficeVendor } = require('../models/OfficeVendor');

// GET all master lists with items
async function getAllLists(req, res) {
    try {
        const lists = await MasterList.findAll({
            include: [{
                model: MasterListItem,
                as: 'items',
                attributes: ['id', 'itemValue', 'sortOrder']
            }],
            order: [
                ['id', 'ASC'],
                [{ model: MasterListItem, as: 'items' }, 'sortOrder', 'ASC'],
                [{ model: MasterListItem, as: 'items' }, 'id', 'ASC']
            ]
        });

        // Format clean output with items array
        const formatted = lists.map(l => ({
            id: l.id,
            title: l.title,
            category: l.category,
            description: l.description,
            items: (l.items || []).map(it => it.itemValue),
            itemRecords: l.items || [],
            createdAt: l.createdAt,
            updatedAt: l.updatedAt
        }));

        res.json({ success: true, data: formatted });
    } catch (err) {
        console.error('Error fetching master lists:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch configuration lists', error: err.message });
    }
}

// GET single list by ID or Title
async function getListByTitleOrId(req, res) {
    try {
        const { idOrTitle } = req.params;
        let whereClause = {};
        if (/^\d+$/.test(idOrTitle)) {
            whereClause = { id: parseInt(idOrTitle, 10) };
        } else {
            whereClause = { title: decodeURIComponent(idOrTitle) };
        }

        const list = await MasterList.findOne({
            where: whereClause,
            include: [{
                model: MasterListItem,
                as: 'items',
                attributes: ['id', 'itemValue', 'sortOrder']
            }],
            order: [
                [{ model: MasterListItem, as: 'items' }, 'sortOrder', 'ASC'],
                [{ model: MasterListItem, as: 'items' }, 'id', 'ASC']
            ]
        });

        if (!list) {
            return res.status(404).json({ success: false, message: 'List not found' });
        }

        res.json({
            success: true,
            data: {
                id: list.id,
                title: list.title,
                category: list.category,
                description: list.description,
                items: (list.items || []).map(it => it.itemValue),
                itemRecords: list.items || []
            }
        });
    } catch (err) {
        console.error('Error fetching master list:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch list', error: err.message });
    }
}

// CREATE new list
async function createList(req, res) {
    try {
        const { title, category, description, items } = req.body;
        if (!title || !title.trim()) {
            return res.status(400).json({ success: false, message: 'Title is required' });
        }

        const cleanTitle = title.trim();
        const existing = await MasterList.findOne({ where: { title: cleanTitle } });
        if (existing) {
            return res.status(400).json({ success: false, message: `A list named "${cleanTitle}" already exists.` });
        }

        const created = await MasterList.create({
            title: cleanTitle,
            category: category || 'General',
            description: description || ''
        });

        // Insert items if provided
        if (Array.isArray(items) && items.length > 0) {
            const itemRows = items
                .map(it => (typeof it === 'string' ? it.trim() : (it?.itemValue || '').trim()))
                .filter(Boolean)
                .map((val, idx) => ({
                    listId: created.id,
                    itemValue: val,
                    sortOrder: idx + 1
                }));

            if (itemRows.length > 0) {
                await MasterListItem.bulkCreate(itemRows);

                if (cleanTitle.toLowerCase() === 'vendors') {
                    for (const r of itemRows) {
                        try {
                            await OfficeVendor.findOrCreate({
                                where: { vendorName: r.itemValue },
                                defaults: { vendorName: r.itemValue }
                            });
                        } catch (vErr) {
                            // ignore duplicate constraint error
                        }
                    }
                }
            }
        }

        const full = await MasterList.findByPk(created.id, {
            include: [{ model: MasterListItem, as: 'items' }]
        });

        res.status(201).json({
            success: true,
            data: {
                id: full.id,
                title: full.title,
                category: full.category,
                description: full.description,
                items: (full.items || []).map(it => it.itemValue)
            }
        });
    } catch (err) {
        console.error('Error creating master list:', err);
        res.status(500).json({ success: false, message: 'Failed to create list', error: err.message });
    }
}

// UPDATE list
async function updateList(req, res) {
    try {
        const { id } = req.params;
        const { title, category, description, items } = req.body;

        const list = await MasterList.findByPk(id);
        if (!list) {
            return res.status(404).json({ success: false, message: 'List not found' });
        }

        if (title && title.trim()) {
            list.title = title.trim();
        }
        if (category !== undefined) list.category = category;
        if (description !== undefined) list.description = description;
        await list.save();

        // If items array provided, replace child items
        if (Array.isArray(items)) {
            await MasterListItem.destroy({ where: { listId: list.id } });
            const itemRows = items
                .map(it => (typeof it === 'string' ? it.trim() : (it?.itemValue || '').trim()))
                .filter(Boolean)
                .map((val, idx) => ({
                    listId: list.id,
                    itemValue: val,
                    sortOrder: idx + 1
                }));

            if (itemRows.length > 0) {
                await MasterListItem.bulkCreate(itemRows);

                if (list.title.toLowerCase() === 'vendors') {
                    for (const r of itemRows) {
                        try {
                            await OfficeVendor.findOrCreate({
                                where: { vendorName: r.itemValue },
                                defaults: { vendorName: r.itemValue }
                            });
                        } catch (vErr) {
                            // ignore duplicate constraint error
                        }
                    }
                }
            }
        }

        const updated = await MasterList.findByPk(list.id, {
            include: [{ model: MasterListItem, as: 'items' }]
        });

        res.json({
            success: true,
            data: {
                id: updated.id,
                title: updated.title,
                category: updated.category,
                description: updated.description,
                items: (updated.items || []).map(it => it.itemValue)
            }
        });
    } catch (err) {
        console.error('Error updating master list:', err);
        res.status(500).json({ success: false, message: 'Failed to update list', error: err.message });
    }
}

// DELETE list
async function deleteList(req, res) {
    try {
        const { id } = req.params;
        const list = await MasterList.findByPk(id);
        if (!list) {
            return res.status(404).json({ success: false, message: 'List not found' });
        }

        await list.destroy();
        res.json({ success: true, message: `List "${list.title}" deleted successfully.` });
    } catch (err) {
        console.error('Error deleting master list:', err);
        res.status(500).json({ success: false, message: 'Failed to delete list', error: err.message });
    }
}

// SEED INITIAL CONFIGURATION LISTS & ENSURE ESSENTIAL SYSTEM LISTS
async function seedMasterListsIfEmpty() {
    try {
        const defaultHandlers = ['Renuka', 'Daya', 'Sharath', 'K Karthikeyen', 'S Karthikeyen', 'Soundarajan'];

        const essentialLists = [
            {
                title: 'Leads Name',
                category: 'Projects',
                description: 'Sales and marketing leads handlers',
                items: defaultHandlers
            },
            {
                title: 'Engineer',
                category: 'Office',
                description: 'Site Engineers and Project Execution Engineers',
                items: ['K KARTHIKEYAN', 'K SATHISH', 'S KARTHIKEYAN', 'SOUNDARARAJAN M', 'V SHARATH', 'Ramesh']
            },
            {
                title: 'Call Status',
                category: 'Activity',
                description: 'Lifecycle status options for logging and managing sales & client calls',
                items: ['New Lead', 'Offer-Submission', 'Queries', 'Negotiation', 'Others']
            },
            {
                title: 'Meeting Purpose',
                category: 'Activity',
                description: 'Meeting classification and purpose types',
                items: ['Client', 'All', 'Site Plan', 'Site Visit']
            },
            {
                title: 'Meeting Status',
                category: 'Activity',
                description: 'Schedule and execution statuses for team & client meetings',
                items: ['Scheduled', 'Completed', 'Cancelled']
            },
            {
                title: 'Task Priority',
                category: 'Activity',
                description: 'Priority levels for internal team task delegation',
                items: ['High', 'Medium', 'Low']
            },
            {
                title: 'Task Status',
                category: 'Activity',
                description: 'Progress states for tracked tasks',
                items: ['Pending', 'In Progress', 'Completed']
            },
            {
                title: 'Role / Designation',
                category: 'Office',
                description: 'Designation and professional roles for company employees',
                items: [
                    'Business Development Executive',
                    'Junior Business Development Executive',
                    'Junior Engineer',
                    'Senior Engineer',
                    'Asst. Manager',
                    'General Manager',
                    'Project Manager',
                    'Solar Design Engineer'
                ]
            },
            {
                title: 'Employee Responsibility',
                category: 'Office',
                description: 'Functional departments and responsibilities',
                items: ['Engineers', 'Sales', 'Admin', 'Purchase', 'Accounts & HR', 'Inventory & Stores']
            },
            {
                title: 'Site_Category',
                category: 'Projects',
                description: 'Project and opportunity site category classification',
                items: ['TATA SPG', 'Waree', 'Premier', 'Other']
            },
            {
                title: 'Vendors',
                category: 'Office',
                description: 'Approved vendor suppliers and service contractors for Gate Pass, PO/WO and Inventory',
                items: [
                    '4M SOLAR SOLUTIONS PRIVATE LIMITED',
                    'AADHI ENTERPRISES',
                    'AIM EVENTS',
                    'AISWARYA POWER CORPORATION',
                    'ANIKA ELECTRICALS',
                    'CHEMI TECH CONSTRUCTIONS PVT. LTD',
                    'DEEKAY ELECTRICALS',
                    'DEZERVE SOLAR INDIA PRIVATE LIMITED',
                    'DK ELECTRO AND INDUSTRIAL SOLUTIONS LLP',
                    'DVR POWER ENGINEERING',
                    'EXCEL EARTHING PRIVATE LIMITED',
                    'FESTA SOLAR PRIVATE LIMITED',
                    'FINE LINE ENGINEERS',
                    'FOMRA ELECTRICALS',
                    'GEESYS TECHNOLOGIES INDIA',
                    'GEMINI SOLARISS',
                    'GLOW POWER TECHNOLOGIES',
                    'GRAVIN EARTHING & LIGHTNING PROTECTION',
                    'GREEN ENERGY TRADERS',
                    'GREEN FIELD SOLAR SOLUTION PRIVATE LIMITED',
                    'HIMOUNT POWER SUPPORTS',
                    'HIVESOLAR ENERGY',
                    'IDEAL STRCTURES PVT LTD',
                    'INFINITY SOLAR SOLUTION',
                    'INTEGRATED POWER SYSTEMS',
                    'IPOWER ELECTRIC',
                    'JAISOLAR ENERGY MANAGEMENT SYSTEMS',
                    'LOYYAL BATTERY SERVICE',
                    'MASIMA AUTOMATION SYSTEMS',
                    'OPTIMUM ENERGY SOLAR SYSTEM',
                    'ORBIT SOLAR POWER',
                    'POWERPLUS AGENCIES PVT LTD',
                    'R R CONECTICS',
                    'RADIUS SOLAR WORLD',
                    'SARASWATHI ELECTRICAL SOLAR POWER SYSTEMS',
                    'SEYON ENERGY',
                    'SOLAR MOUNTIN SYSTEM SOLUTIONS',
                    'SOLSTROM ENERGY SOLUTION PVT LTD',
                    'SOUNDARARAJAN M',
                    'SP DESIGN & ENGINEERING',
                    'SPAGTECH SOLUTIONS',
                    'SREE SWASTIK ENERGY',
                    'SS POWER SOLUTIONS',
                    'STREAMTECH ENERGY SOLUTIONS',
                    'SUNAP ECOPOWER PRIVATE LIMITED',
                    'SUNDROPINDIA ENERGY SOLUTIONS',
                    'SUNLIT FUTURE',
                    'TATA POWER RENEWABLE ENERGY LIMITED',
                    'TOUCH AND GLOW',
                    'TRANSFIX INDIA LIMITED',
                    'TRIWIN SOLUTIONS',
                    'UDAYAJIT SOLAR PRIVATE LIMITED',
                    'UNO POWER',
                    'V SHARATH',
                    'VAIRAMANI M',
                    'VARDHAMAN SOLAR SOLUTIONS',
                    'VASHI INTEGRATED SOLUTIONS LTD',
                    'VENKATESWARA SUPPLIERS PVT LTD',
                    'VIRIDIS ENGINEERING INDIA PRIVATE LIMITED',
                    'VRM STRUCTURES INDIA PRIVATE LIMITED'
                ]
            },
            {
                title: 'BOM',
                category: 'Inventory',
                description: 'Bill of Materials (BOM) Groups & Specifications (Cables, Panels, Inverters, Civil & Miscellaneous, Consumables, Earthing Protection, Module Mounting Structures, Tata SPG Package, Waree)',
                items: ['Cables', 'Panels', 'Inverters', 'Civil & Miscellaneous', 'Consumables', 'Earthing Protection', 'Module Mounting Structures', 'Tata SPG Package', 'Waree']
            },
            {
                title: 'UOM measurements',
                category: 'Inventory',
                description: 'Units of measurement (UOM) for inventory items, BOM specifications, warehouse materials, and procurement (e.g. Nos, Meter, Sets, Kg, Watts, Pcs, etc.)',
                items: ['Nos', 'Meter', 'Sets', 'Kg', 'Watts', 'Pcs', 'Pair', 'Box', 'Packet', 'Coil', 'Trip', 'Lot', 'Sqft', 'Sqmm', 'Rmtr']
            }
        ];

        const ensureEssentialLists = async () => {
            for (const item of essentialLists) {
                let existing = await MasterList.findOne({ where: { title: item.title } });
                if (!existing) {
                    existing = await MasterList.create({
                        title: item.title,
                        category: item.category,
                        description: item.description
                    });
                    const itemRows = item.items.map((val, idx) => ({
                        listId: existing.id,
                        itemValue: val,
                        sortOrder: idx + 1
                    }));
                    await MasterListItem.bulkCreate(itemRows);
                }
            }
        };

        const count = await MasterList.count();
        if (count > 0) {
            await ensureEssentialLists();
            return;
        }

        console.log('Seeding initial Master Configuration Lists...');

        const initialLists = [
            {
                title: 'Leads Name',
                category: 'Projects',
                description: 'Sales and marketing leads handlers',
                items: defaultHandlers
            },

            {
                title: 'Materials',
                category: 'Inventory',
                description: 'Complete materials and consumable types for Indent, Warehouse, Gate Pass and Cart',
                items: [
                    'Cable Tray Materials',
                    'Cables',
                    'Civil Work Labour',
                    'Consumables',
                    'DB Boxes',
                    'Earthing Materials',
                    'Expo / Event Expenses',
                    'Labour/Manpower',
                    'Lead Acid Batteries',
                    'Lightning Arrestors',
                    'Lithium Batteries',
                    'Material Transport',
                    'Panles Cleaning Liquid',
                    'Petrol Cliam',
                    'Rental Tools',
                    'Solar CEIG Works',
                    'Solar I&C Works',
                    'Solar Inverters',
                    'Solar Meters',
                    'Solar MMS',
                    'Solar Panels',
                    'TATA SPG Package',
                    'Walkway / Hand Rails',
                    'Zero Export Device',
                    'Tools Asset',
                    'Safety Certificates'
                ]
            },
            {
                title: 'Invoice Type',
                category: 'Billing',
                description: 'Project invoice and billing classification',
                items: [
                    'Material Supply',
                    'I&C Works',
                    'CEIG Documentation',
                    'Supply and I&C work'
                ]
            },
            {
                title: 'Sale_Type',
                category: 'Projects',
                description: 'Commercial contract sale channel',
                items: [
                    'B2C',
                    'Direct B2B',
                    'Retailer B2B'
                ]
            },
            {
                title: 'Client_Type',
                category: 'Projects',
                description: 'Client legal and organizational categorization',
                items: [
                    'Assosiation',
                    'Company',
                    'Govt. Org',
                    'Individual',
                    'Institutional'
                ]
            },
            {
                title: 'Sys_Type',
                category: 'Projects',
                description: 'Solar PV system electrical grid topology',
                items: [
                    'Hybrid',
                    'Off Grid',
                    'On Grid',
                    'Solar Pump'
                ]
            },
            {
                title: 'Site_Type',
                category: 'Projects',
                description: 'Site structural classification',
                items: [
                    'Car Port',
                    'Commercial',
                    'Floating',
                    'Ground Mount',
                    'Industrial',
                    'Residential',
                    'Residential Common'
                ]
            },
            {
                title: 'Site Stage',
                category: 'Projects',
                description: 'Project execution stages',
                items: [
                    'EB Work in Process',
                    'Handed Over',
                    'I&C Completed',
                    'Installation Inprocess',
                    'Material Procurement',
                    'Project Awarded',
                    'Site Commissioned'
                ]
            },
            {
                title: 'Site Status',
                category: 'Projects',
                description: 'High-level site milestone status',
                items: [
                    'Not Started',
                    'Materials Supplied',
                    'I&C Completed',
                    'EB Work in Process',
                    'Site Commissioned',
                    'Handed Over'
                ]
            },
            {
                title: 'Invoice Status',
                category: 'Billing',
                description: 'Project invoice payment billing state',
                items: [
                    'Billed',
                    'Partly Billed',
                    'Not Billed'
                ]
            },
            {
                title: 'Payment Through',
                category: 'Finances',
                description: 'Disbursement instrument for site expenses',
                items: [
                    'P.O',
                    'W.O',
                    'Petty Cash',
                    'Accounts'
                ]
            },
            {
                title: 'Bill / Voucher Status',
                category: 'Finances',
                description: 'Expense voucher verification status',
                items: [
                    'Submitted',
                    'Not Submitted'
                ]
            },
            {
                title: 'Payment Mode',
                category: 'Finances',
                description: 'Banking and remittance payment channels',
                items: [
                    'Bank Transfer / NEFT',
                    'Bank Transfer / IMPS',
                    'Cheque / DD',
                    'UPI',
                    'Bank Deposit'
                ]
            },
            {
                title: 'Payment Purpose',
                category: 'Finances',
                description: 'Designated executive or account for expense disbursements',
                items: [
                    'K SATHISH',
                    'K KARTHIKEYAN',
                    'V SHARATH',
                    'S KARTHIKEYAN',
                    'SOUNDARARAJAN M',
                    'RENUKA S',
                    'MANIMARAN N',
                    'VAIRAMANI',
                    'SAKTHI VEL',
                    'OFFICE',
                    'RAHUL'
                ]
            }
        ];

        for (const list of initialLists) {
            const created = await MasterList.create({
                title: list.title,
                category: list.category,
                description: list.description
            });

            const itemRows = list.items.map((val, idx) => ({
                listId: created.id,
                itemValue: val,
                sortOrder: idx + 1
            }));

            await MasterListItem.bulkCreate(itemRows);
        }

        // Ensure BOM master list exists
        let bomListExists = await MasterList.findOne({ where: { title: 'BOM' } });
        if (!bomListExists) {
            const matListExists = await MasterList.findOne({ where: { title: 'Materials_' } });
            if (matListExists) {
                matListExists.title = 'BOM';
                await matListExists.save();
            } else {
                const createdMat = await MasterList.create({
                    title: 'BOM',
                    category: 'Inventory',
                    description: 'Hierarchical Material Groups & Types for BOM Cost Sheet allocation'
                });
                const matItems = ['Cables', 'Panels', 'Inverters', 'MC4 Connector', 'Lugs', 'Bucket', 'Structure', 'Earthing & Lightning', 'Fasteners & Hardware', 'Material Expenses'];
                await MasterListItem.bulkCreate(matItems.map((val, idx) => ({
                    listId: createdMat.id,
                    itemValue: val,
                    sortOrder: idx + 1
                })));
            }
        } else {
            const hasMatExp = await MasterListItem.findOne({
                where: { listId: bomListExists.id, itemValue: 'Material Expenses' }
            });
            if (!hasMatExp) {
                await MasterListItem.create({
                    listId: bomListExists.id,
                    itemValue: 'Material Expenses',
                    sortOrder: 20
                });
            }
        }

        // Ensure Closing Value master list exists
        let closingValListExists = await MasterList.findOne({ where: { title: 'Closing Value' } });
        if (!closingValListExists) {
            const createdClosing = await MasterList.create({
                title: 'Closing Value',
                category: 'Finances',
                description: 'Payment closing tolerance threshold (in ₹) to consider client accounts Fully Paid'
            });
            await MasterListItem.bulkCreate([
                { listId: createdClosing.id, itemValue: '100', sortOrder: 1 },
                { listId: createdClosing.id, itemValue: '10', sortOrder: 2 },
                { listId: createdClosing.id, itemValue: '50', sortOrder: 3 },
                { listId: createdClosing.id, itemValue: '500', sortOrder: 4 }
            ]);
        }

        console.log('Successfully checked/seeded Master Configuration Lists!');
    } catch (err) {
        console.error('Error seeding Master Lists:', err);
    }
}

module.exports = {
    getAllLists,
    getListByTitleOrId,
    createList,
    updateList,
    deleteList,
    seedMasterListsIfEmpty
};

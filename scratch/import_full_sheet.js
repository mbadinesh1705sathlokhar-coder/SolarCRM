const XLSX = require('../client/node_modules/xlsx');
const { conDb } = require('../server/database/database');
const { ClientPaymentLedger } = require('../server/models/ClientPaymentLedger');
const { ProjectMaster } = require('../server/models/ProjectMaster');
const { Op } = require('sequelize');

function parseExcelSerialDate(val) {
  if (!val) return '2026-01-09';
  if (typeof val === 'number') {
    const jsDate = new Date(Math.round((val - 25569) * 86400 * 1000));
    const yyyy = jsDate.getUTCFullYear();
    const mm = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(jsDate.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(str)) {
    const [d, m, y] = str.split(/[-/.]/);
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return '2026-01-09';
}

function deriveMoP(isoDate) {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return 'Jan-26';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
}

async function run() {
  await conDb.authenticate();
  console.log('Connected to MySQL');

  const wb = XLSX.readFile('./test_user_sheet.xlsx');

  // 1. First sync Projects Master Data if present
  const projWs = wb.Sheets['Projects Master Data'];
  if (projWs) {
    const projRows = XLSX.utils.sheet_to_json(projWs, { header: 1, defval: '' });
    console.log(`Processing Projects Master Data (${projRows.length} rows)...`);
    let projHeaderIdx = -1;
    for (let i = 0; i < Math.min(5, projRows.length); i++) {
      const row = projRows[i].map(c => String(c || '').toLowerCase().trim());
      if (row.some(c => c.includes('site id')) && row.some(c => c.includes('site value') || c.includes('site capacity'))) {
        projHeaderIdx = i;
        break;
      }
    }
    if (projHeaderIdx !== -1) {
      const headers = projRows[projHeaderIdx].map(c => String(c || '').toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
      const colSiteId = headers.findIndex(h => h === 'siteid');
      const colClientName = headers.findIndex(h => h === 'clientname');
      const colLocation = headers.findIndex(h => h === 'location');
      const colCapacity = headers.findIndex(h => h.includes('capacity'));
      const colSiteVal = headers.findIndex(h => h === 'sitevalue');
      const colOrderBy = headers.findIndex(h => h === 'orderby');
      const colAddress = headers.findIndex(h => h.includes('adress') || h.includes('address'));

      console.log('Project cols:', { colSiteId, colClientName, colLocation, colCapacity, colSiteVal });

      for (let r = projHeaderIdx + 1; r < projRows.length; r++) {
        const row = projRows[r];
        const rawSid = String(row[colSiteId] || '').trim();
        const spMatch = rawSid.match(/SP[-_\s]*(\d+)/i);
        if (!spMatch) continue;
        const siteId = `SP${spMatch[1]}`;
        const clientName = String(row[colClientName] || '').trim();
        const location = String(row[colLocation] || '').trim();
        const capacityRaw = row[colCapacity];
        const capacity = typeof capacityRaw === 'number' ? `${capacityRaw} kW` : (String(capacityRaw || '').trim() || '3 kW');
        const siteValue = parseFloat(String(row[colSiteVal] || '0').replace(/[^0-9.-]/g, '')) || 0;
        const orderBy = colOrderBy !== -1 ? String(row[colOrderBy] || '').trim() : '';
        const address = colAddress !== -1 ? String(row[colAddress] || '').trim() : '';

        let p = await ProjectMaster.findOne({ where: { siteId } });
        if (!p) {
          await ProjectMaster.create({
            siteId,
            clientName: clientName || `Client ${siteId}`,
            location: location || 'Chennai',
            siteCapacity: capacity,
            siteValue,
            orderBy: orderBy || 'K KARTHIKEYAN',
            address: address || location || 'Chennai',
            received: 0,
            due: siteValue,
            siteExpenses: 0,
            margin: 0,
            marginPercentage: 0,
            siteType: 'Residential',
            systemType: 'Waaree',
            siteCategory: 'Rooftop',
            clientType: 'Individual',
            saleType: 'Direct Sale'
          });
        } else {
          if (siteValue > 0 && (!p.siteValue || p.siteValue === 0)) p.siteValue = siteValue;
          if (clientName && (!p.clientName || p.clientName.startsWith('Client '))) p.clientName = clientName;
          if (location && !p.location) p.location = location;
          if (address && !p.address) p.address = address;
          if (orderBy && !p.orderBy) p.orderBy = orderBy;
          await p.save();
        }
      }
    }
  }

  // 2. Now sync Client Payments Ledger
  const payWs = wb.Sheets['Client Payments Ledger'];
  const payRows = XLSX.utils.sheet_to_json(payWs, { header: 1, defval: '' });
  console.log(`Processing Client Payments Ledger (${payRows.length} rows)...`);
  
  // Wipe payments and re-import freshly
  await ClientPaymentLedger.destroy({ where: {} });

  const paymentsToInsert = [];
  const siteTotals = {};

  for (let r = 1; r < payRows.length; r++) {
    const row = payRows[r];
    if (!row || row.length === 0) continue;
    const joined = row.map(c => String(c || '')).join(' ').toLowerCase();
    if (joined.includes('total :') || joined.startsWith('total ')) continue;

    const rawDate = row[2];
    const clientSiteName = String(row[3] || '').trim();
    let siteId = String(row[4] || '').trim();
    const paymentMode = String(row[5] || '').trim() || 'Bank Transfer / NEFT';
    const remarks = String(row[6] || '').trim() || '1st Advance Payment';
    const amountVal = row[7];
    const amount = typeof amountVal === 'number' ? amountVal : parseFloat(String(amountVal || '').replace(/[^0-9.-]/g, '')) || 0;

    if (amount <= 0) continue;

    const spMatch = siteId.match(/SP[-_\s]*(\d+)/i) || clientSiteName.match(/SP[-_\s]*(\d+)/i);
    if (spMatch) {
      siteId = `SP${spMatch[1]}`;
    } else {
      continue;
    }

    const isoDate = parseExcelSerialDate(rawDate);
    const mop = deriveMoP(isoDate);

    // Extract client name
    let clientName = clientSiteName;
    if (clientSiteName.includes(':')) {
      const parts = clientSiteName.split(':');
      if (parts.length > 1) {
        const sub = parts[1].split(',');
        clientName = sub.length >= 2 ? sub[1].trim() : sub[0].trim();
      }
    }

    paymentsToInsert.push({
      sNo: paymentsToInsert.length + 1,
      mop,
      paymentDate: isoDate,
      clientSiteName,
      siteId,
      clientName: clientName || siteId,
      paymentMode,
      remarks,
      amount
    });

    if (!siteTotals[siteId]) siteTotals[siteId] = 0;
    siteTotals[siteId] += amount;
  }

  console.log(`Inserting ${paymentsToInsert.length} payments...`);
  await ClientPaymentLedger.bulkCreate(paymentsToInsert);

  // Sync received amounts to ProjectMaster
  console.log(`Syncing ${Object.keys(siteTotals).length} sites to ProjectMaster...`);
  let totalRecvAll = 0;
  for (const [sid, recvAmount] of Object.entries(siteTotals)) {
    totalRecvAll += recvAmount;
    let proj = await ProjectMaster.findOne({ where: { siteId: sid } });
    if (!proj) {
      // Find sample info
      const sample = paymentsToInsert.find(p => p.siteId === sid);
      const estValue = Math.max(recvAmount, 250000);
      proj = await ProjectMaster.create({
        siteId: sid,
        clientName: sample ? sample.clientName : sid,
        location: 'Chennai',
        siteCapacity: '5 kW',
        siteValue: estValue,
        received: recvAmount,
        due: Math.max(0, estValue - recvAmount),
        siteExpenses: 0,
        margin: recvAmount,
        marginPercentage: parseFloat(((recvAmount / estValue) * 100).toFixed(2)),
        siteType: 'Residential',
        systemType: 'Waaree',
        siteCategory: 'Rooftop',
        clientType: 'Individual',
        saleType: 'Direct Sale',
        orderBy: 'K KARTHIKEYAN',
        awardedDate: sample ? sample.paymentDate : '2026-01-09'
      });
    } else {
      proj.received = recvAmount;
      const val = parseFloat(proj.siteValue) || 0;
      proj.due = Math.max(0, val - recvAmount);
      const exp = parseFloat(proj.siteExpenses) || 0;
      proj.margin = recvAmount - exp;
      proj.marginPercentage = val > 0 ? parseFloat(((proj.margin / val) * 100).toFixed(2)) : 0;
      await proj.save();
    }
  }

  // Check any projects with 0 payments
  const allProjs = await ProjectMaster.findAll();
  for (const p of allProjs) {
    if (!siteTotals[p.siteId]) {
      p.received = 0.00;
      const sVal = parseFloat(p.siteValue) || 0;
      p.due = sVal;
      await p.save();
    }
  }

  console.log(`Sync completed! Total collections received: ₹ ${totalRecvAll.toLocaleString('en-IN')}`);
  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(1); });

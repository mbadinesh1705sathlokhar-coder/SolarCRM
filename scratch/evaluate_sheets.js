const XLSX = require('../client/node_modules/xlsx');
const wb = XLSX.readFile('./test_user_sheet.xlsx');

function evaluateSheet(sheetName) {
  const ws = wb.Sheets[sheetName];
  if (!ws) return null;
  const rawArrayRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (!rawArrayRows || rawArrayRows.length === 0) return null;

  let headerRowIndex = -1;
  let detectedCols = null;

  for (let i = 0; i < Math.min(15, rawArrayRows.length); i++) {
    const row = rawArrayRows[i] || [];
    const cells = row.map(c => String(c || '').toLowerCase().trim());
    let matchCount = 0;
    if (cells.some(c => c.includes('date'))) matchCount++;
    if (cells.some(c => c.includes('site') || c.includes('client'))) matchCount++;
    if (cells.some(c => c.includes('mode') || c.includes('remarks'))) matchCount++;
    if (cells.some(c => c.includes('received') || c.includes('amount') || c.includes('paid'))) matchCount++;

    if (matchCount >= 2) {
      headerRowIndex = i;
      const headerCells = row.map(c => String(c || '').toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
      const findCol = (kws) => {
        for (const kw of kws) {
          const idx = headerCells.findIndex(h => h === kw);
          if (idx !== -1) return idx;
        }
        for (const kw of kws) {
          const idx = headerCells.findIndex(h => h.includes(kw));
          if (idx !== -1) return idx;
        }
        return -1;
      };

      detectedCols = {
        sNo: findCol(['sno', 'slno', 'serialno']),
        mop: findCol(['mop', 'monthofpayment', 'month']),
        date: findCol(['date', 'paymentdate']),
        clientSiteName: findCol(['clientsitename', 'sitename', 'clientname', 'client']),
        siteId: findCol(['siteid', 'projectid', 'site']),
        paymentMode: findCol(['paymentmode', 'mode', 'type', 'channel', 'paymentthrough']),
        remarks: findCol(['remarks', 'installment', 'notes', 'comments', 'description']),
        amount: findCol(['paymentreceived', 'received', 'amount', 'paid', 'amountreceived'])
      };
      break;
    }
  }

  // If header not found or missing date/amount, try positional fallback
  if (!detectedCols || (detectedCols.date === -1 && detectedCols.amount === -1)) {
    // Check first few rows
    for (let i = 0; i < Math.min(5, rawArrayRows.length); i++) {
      const row = rawArrayRows[i];
      if (row.length >= 6) {
        detectedCols = {
          sNo: -1,
          mop: -1,
          date: 0,
          clientSiteName: 1,
          siteId: 2,
          paymentMode: 3,
          remarks: 4,
          amount: 5
        };
        headerRowIndex = i - 1;
        break;
      }
    }
  }

  if (!detectedCols) return null;

  let validCount = 0;
  const startIdx = headerRowIndex !== -1 ? headerRowIndex + 1 : 0;
  for (let r = startIdx; r < rawArrayRows.length; r++) {
    const row = rawArrayRows[r];
    if (!row || row.length === 0) continue;
    const joined = row.map(c => String(c || '')).join(' ').toLowerCase();
    if (joined.includes('total :') || joined.startsWith('total ')) continue;

    const siteIdVal = detectedCols.siteId !== -1 ? String(row[detectedCols.siteId] || '').trim() : '';
    const clientVal = detectedCols.clientSiteName !== -1 ? String(row[detectedCols.clientSiteName] || '').trim() : '';
    const amountVal = detectedCols.amount !== -1 ? row[detectedCols.amount] : 0;
    const amount = typeof amountVal === 'number' ? amountVal : parseFloat(String(amountVal || '').replace(/[^0-9.-]/g, '')) || 0;

    const hasSite = /SP[-_\s]*\d+/i.test(siteIdVal) || /SP[-_\s]*\d+/i.test(clientVal);
    if (hasSite && amount > 0) {
      validCount++;
    }
  }

  return { sheetName, validCount, headerRowIndex, detectedCols };
}

console.log('Evaluating all sheets:');
for (const name of wb.SheetNames) {
  const res = evaluateSheet(name);
  if (res && res.validCount > 0) {
    console.log(`Sheet "${name}": valid payments count = ${res.validCount}`);
  } else {
    console.log(`Sheet "${name}": not a payment sheet`);
  }
}

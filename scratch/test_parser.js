const XLSX = require('../client/node_modules/xlsx');

const wb = XLSX.readFile('./test_user_sheet.xlsx');

function parseSheet(wsName) {
  const ws = wb.Sheets[wsName];
  const rawArrayRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  console.log(`Checking ${wsName}, rows: ${rawArrayRows.length}`);
  
  let headerRowIndex = -1;
  for (let i = 0; i < Math.min(15, rawArrayRows.length); i++) {
    const cells = (rawArrayRows[i] || []).map(c => String(c || '').toLowerCase().trim());
    let matchCount = 0;
    if (cells.some(c => c.includes('date'))) matchCount++;
    if (cells.some(c => c.includes('site') || c.includes('client'))) matchCount++;
    if (cells.some(c => c.includes('mode') || c.includes('remarks'))) matchCount++;
    if (cells.some(c => c.includes('received') || c.includes('amount') || c.includes('paid'))) matchCount++;
    if (matchCount >= 2) {
      headerRowIndex = i;
      console.log(`Header found at row ${i}:`, JSON.stringify(rawArrayRows[i]));
      break;
    }
  }

  if (headerRowIndex === -1) {
    console.log('No header found in', wsName);
    return [];
  }

  const headerCells = rawArrayRows[headerRowIndex].map(c => String(c || '').toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
  console.log('Cleaned header cells:', headerCells);

  const findColIndex = (keywords) => {
    for (const kw of keywords) {
      const exactIdx = headerCells.findIndex(h => h === kw);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const kw of keywords) {
      const idx = headerCells.findIndex(h => h.includes(kw));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const colIdx = {
    sNo: findColIndex(['sno', 'slno', 'serialno']),
    mop: findColIndex(['mop', 'monthofpayment', 'month']),
    date: findColIndex(['date', 'paymentdate']),
    clientSiteName: findColIndex(['clientsitename', 'sitename', 'clientname', 'client']),
    siteId: findColIndex(['siteid', 'projectid', 'site']),
    paymentMode: findColIndex(['paymentmode', 'mode', 'type', 'channel', 'paymentthrough']),
    remarks: findColIndex(['remarks', 'installment', 'notes', 'comments', 'description']),
    amount: findColIndex(['paymentreceived', 'received', 'amount', 'paid', 'amountreceived'])
  };
  console.log('Column indices:', colIdx);

  const startIdx = headerRowIndex + 1;
  const payments = [];

  for (let r = startIdx; r < rawArrayRows.length; r++) {
    const arrRow = rawArrayRows[r];
    if (!arrRow || arrRow.length === 0 || arrRow.every(c => c === '')) continue;
    
    const rowJoined = arrRow.map(c => String(c || '').trim()).join(' ').toLowerCase();
    if (rowJoined.includes('total :') || rowJoined.startsWith('total ')) continue;

    let rawDate = colIdx.date !== -1 ? arrRow[colIdx.date] : '';
    let clientSiteName = colIdx.clientSiteName !== -1 ? String(arrRow[colIdx.clientSiteName] || '').trim() : '';
    let siteId = colIdx.siteId !== -1 ? String(arrRow[colIdx.siteId] || '').trim() : '';
    let paymentMode = colIdx.paymentMode !== -1 ? String(arrRow[colIdx.paymentMode] || '').trim() : '';
    let remarks = colIdx.remarks !== -1 ? String(arrRow[colIdx.remarks] || '').trim() : '';
    let amountRaw = colIdx.amount !== -1 ? arrRow[colIdx.amount] : 0;

    let amount = typeof amountRaw === 'number' ? amountRaw : parseFloat(String(amountRaw || '').replace(/[^0-9.-]/g, '')) || 0;
    if (amount <= 0) continue;

    const spFromSiteId = siteId.match(/SP[-_\s]*(\d+)/i);
    const spFromClientSite = clientSiteName.match(/SP[-_\s]*(\d+)/i);
    if (spFromSiteId) {
      siteId = `SP${spFromSiteId[1]}`;
    } else if (spFromClientSite) {
      siteId = `SP${spFromClientSite[1]}`;
    }

    if (!siteId && !clientSiteName) continue;

    payments.push({
      date: rawDate,
      clientSiteName,
      siteId,
      paymentMode,
      remarks,
      amount
    });
  }

  console.log(`Parsed ${payments.length} payments from ${wsName}`);
  if (payments.length > 0) {
    console.log('Sample payment 0:', JSON.stringify(payments[0]));
    console.log('Sample payment 1:', JSON.stringify(payments[1]));
    console.log('Sample payment last:', JSON.stringify(payments[payments.length - 1]));
  }
  return payments;
}

parseSheet('Client Payments Ledger');

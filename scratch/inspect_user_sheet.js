const XLSX = require('../client/node_modules/xlsx');

try {
  const wb = XLSX.readFile('./test_user_sheet.xlsx');
  console.log('Sheet Names:', wb.SheetNames);
  
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    console.log(`\n================ Sheet: "${name}" (Rows: ${rows.length}) ================`);
    for (let i = 0; i < Math.min(10, rows.length); i++) {
      if (rows[i] && rows[i].some(c => c !== '')) {
        console.log(`Row ${i}:`, JSON.stringify(rows[i].slice(0, 10)));
      }
    }
  }
} catch (e) {
  console.error('Error:', e);
}

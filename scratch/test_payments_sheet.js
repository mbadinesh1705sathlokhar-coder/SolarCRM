const XLSX = require('../client/node_modules/xlsx');

const wb = XLSX.readFile('./test_user_sheet.xlsx');
const ws = wb.Sheets['Client Payments Ledger'];
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

console.log('Total rows in Client Payments Ledger:', rows.length);
console.log('Headers (Row 0):', JSON.stringify(rows[0]));
console.log('Sample Row 1:', JSON.stringify(rows[1]));
console.log('Sample Row 2:', JSON.stringify(rows[2]));
console.log('Sample Row 3:', JSON.stringify(rows[3]));
console.log('Last 5 rows:');
for (let i = Math.max(0, rows.length - 5); i < rows.length; i++) {
  console.log(`Row ${i}:`, JSON.stringify(rows[i]));
}

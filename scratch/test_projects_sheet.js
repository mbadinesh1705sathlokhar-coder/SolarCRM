const XLSX = require('../client/node_modules/xlsx');

const wb = XLSX.readFile('./test_user_sheet.xlsx');
const ws = wb.Sheets['Projects Master Data'];
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

console.log('Total rows in Projects Master Data:', rows.length);
console.log('Row 0:', JSON.stringify(rows[0]));
console.log('Row 1:', JSON.stringify(rows[1]));
console.log('Row 2:', JSON.stringify(rows[2]));
console.log('Row 3:', JSON.stringify(rows[3]));

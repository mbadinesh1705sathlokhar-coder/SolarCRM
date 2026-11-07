const XLSX = require('../client/node_modules/xlsx');
const wb = XLSX.readFile('./test_user_sheet.xlsx');

const projWs = wb.Sheets['Projects Master Data'];
const projRows = XLSX.utils.sheet_to_json(projWs, { header: 1, defval: '' });
console.log('Projects Master Data header row 1:', projRows[1]);

const payWs = wb.Sheets['Client Payments Ledger'];
const payRows = XLSX.utils.sheet_to_json(payWs, { header: 1, defval: '' });
console.log('Client Payments Ledger header row 0:', payRows[0]);

// Collect siteIds from payments
const paySites = new Set();
for (let i = 1; i < payRows.length; i++) {
  const row = payRows[i];
  const sid = String(row[4] || '').trim().toUpperCase();
  if (sid.startsWith('SP')) paySites.add(sid);
}
console.log(`Unique SP sites in payments: ${paySites.size}`);

// Collect siteIds from projects
const projSites = new Set();
for (let i = 2; i < projRows.length; i++) {
  const row = projRows[i];
  const sid = String(row[1] || '').trim().toUpperCase();
  if (sid.startsWith('SP')) projSites.add(sid);
}
console.log(`Unique SP sites in Projects Master Data: ${projSites.size}`);

// Intersect
let common = 0;
for (const s of paySites) {
  if (projSites.has(s)) common++;
}
console.log(`Common sites between payments and projects: ${common}`);

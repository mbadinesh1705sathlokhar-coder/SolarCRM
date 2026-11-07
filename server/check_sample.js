const { conDb } = require('./database/database');
const { ClientPaymentLedger } = require('./models/ClientPaymentLedger');
const { ProjectMaster } = require('./models/ProjectMaster');

async function check() {
  await conDb.authenticate();
  const payCount = await ClientPaymentLedger.count();
  const paySum = await ClientPaymentLedger.sum('amount');
  const projCount = await ProjectMaster.count();
  const projRecvSum = await ProjectMaster.sum('received');
  console.log('ClientPaymentLedger count:', payCount, 'sum:', paySum);
  console.log('ProjectMaster count:', projCount, 'received sum:', projRecvSum);

  console.log('\nSample payments matching Screenshot 2:');
  const first5 = await ClientPaymentLedger.findAll({ limit: 5, order: [['id', 'ASC']] });
  first5.forEach(p => {
    console.log(`  ${p.paymentDate} | ${p.clientSiteName} | ${p.siteId} | ${p.paymentMode} | ${p.remarks} | ₹ ${Number(p.amount).toLocaleString('en-IN')}`);
  });

  console.log('\nSample projects with payment received:');
  const projs = await ProjectMaster.findAll({
    where: { siteId: ['SP261', 'SP258', 'SP271', 'SP240', 'SP458', 'SP457'] }
  });
  projs.forEach(p => {
    console.log(`  ${p.siteId}: ${p.clientName} | val=${p.siteValue} | received=${p.received} | due=${p.due}`);
  });

  process.exit(0);
}
check().catch(e => { console.error(e); process.exit(1); });

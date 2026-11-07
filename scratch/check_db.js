const { conDb } = require('../server/database/database');
const { ClientPaymentLedger } = require('../server/models/ClientPaymentLedger');
const { ProjectMaster } = require('../server/models/ProjectMaster');

async function check() {
  await conDb.authenticate();
  const payCount = await ClientPaymentLedger.count();
  const paySum = await ClientPaymentLedger.sum('amount');
  const projCount = await ProjectMaster.count();
  const projRecvSum = await ProjectMaster.sum('received');
  console.log('ClientPaymentLedger count:', payCount, 'sum:', paySum);
  console.log('ProjectMaster count:', projCount, 'received sum:', projRecvSum);
  
  // Sample 5 projects
  const sampleProjs = await ProjectMaster.findAll({ limit: 5, order: [['siteId', 'DESC']] });
  console.log('Sample projects:');
  sampleProjs.forEach(p => {
    console.log(`  ${p.siteId}: client="${p.clientName}", val=${p.siteValue}, recv=${p.received}, due=${p.due}`);
  });
  
  // Sample 5 payments
  const samplePays = await ClientPaymentLedger.findAll({ limit: 5, order: [['id', 'DESC']] });
  console.log('Sample payments:');
  samplePays.forEach(p => {
    console.log(`  [${p.id}] ${p.paymentDate} | ${p.siteId} | ${p.clientName} | ${p.amount} | ${p.paymentMode}`);
  });

  process.exit(0);
}

check().catch(e => { console.error(e); process.exit(1); });

const { conDb } = require('../server/database/database');

async function run() {
  await conDb.authenticate();
  const [leadCols] = await conDb.query('DESCRIBE sales_leads');
  if (!leadCols.some(c => c.Field === 'source')) {
    await conDb.query("ALTER TABLE sales_leads ADD COLUMN source VARCHAR(100) DEFAULT 'OTHERS' AFTER client_type");
    console.log('Added source to sales_leads');
  } else {
    console.log('source already in sales_leads');
  }

  const [projCols] = await conDb.query('DESCRIBE project_masters');
  if (!projCols.some(c => c.Field === 'source')) {
    await conDb.query("ALTER TABLE project_masters ADD COLUMN source VARCHAR(100) DEFAULT 'OTHERS' AFTER client_type");
    console.log('Added source to project_masters');
  } else {
    console.log('source already in project_masters');
  }
  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(1); });

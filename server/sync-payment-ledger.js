const { conDb } = require('./database/database');
const { ClientPaymentLedger } = require('./models/ClientPaymentLedger');
const { ProjectMaster } = require('./models/ProjectMaster');

async function syncAll() {
  try {
    await conDb.authenticate();
    console.log('Connected to MySQL...');

    const payments = await ClientPaymentLedger.findAll();
    console.log('Found ' + payments.length + ' payment records in database.');

    const siteTotals = {};
    for (const p of payments) {
      const rawClean = (p.siteId || '').replace(/:/g, '').trim().toUpperCase();
      if (!rawClean) continue;
      const spMatch = rawClean.match(/^SP\d+/i);
      const sid = spMatch ? spMatch[0].toUpperCase() : rawClean;

      if (!siteTotals[sid]) {
        siteTotals[sid] = {
          total: 0,
          clientName: p.clientName,
          clientSiteName: p.clientSiteName,
          firstDate: p.paymentDate
        };
      }
      siteTotals[sid].total += parseFloat(p.amount) || 0;
      if (p.paymentDate && (!siteTotals[sid].firstDate || p.paymentDate < siteTotals[sid].firstDate)) {
        siteTotals[sid].firstDate = p.paymentDate;
      }
    }

    let created = 0;
    let updated = 0;

    for (const [siteId, info] of Object.entries(siteTotals)) {
      let project = await ProjectMaster.findOne({ where: { siteId } });
      if (!project) {
        let capacity = '5';
        let location = 'Chennai';
        let cName = info.clientName || ('Client ' + siteId);

        if (info.clientSiteName) {
          const capMatch = info.clientSiteName.match(/(\d+(\.\d+)?)\s*KW/i);
          if (capMatch) capacity = capMatch[1];
          const commaParts = info.clientSiteName.split(',');
          if (commaParts.length >= 3) {
            location = commaParts.slice(2).join(', ').trim();
          } else if (commaParts.length >= 2) {
            location = commaParts[1].trim();
          }
        }

        const estValue = Math.max(info.total, (parseFloat(capacity) || 5) * 60000 || 200000);

        await ProjectMaster.create({
          awardedDate: info.firstDate || '2026-01-09',
          siteId: siteId,
          clientName: cName,
          location: location,
          contactNo: '',
          emailId: '',
          address: location,
          siteCapacity: capacity + ' kW',
          siteValue: parseFloat(estValue.toFixed(2)),
          siteType: 'Residential',
          systemType: 'Waaree',
          siteCategory: 'Rooftop',
          clientType: 'Individual',
          saleType: 'Direct Sale',
          orderBy: 'K KARTHIKEYAN',
          received: parseFloat(info.total.toFixed(2)),
          due: Math.max(0, parseFloat((estValue - info.total).toFixed(2))),
          siteExpenses: 0.00,
          margin: parseFloat(info.total.toFixed(2)),
          marginPercentage: estValue > 0 ? parseFloat(((info.total / estValue) * 100).toFixed(2)) : 0,
          materialsSupply: true,
          installation: true,
          ebProcess: true,
          documents: true,
          warranty: false,
          handedOver: false
        });
        created++;
      } else {
        project.received = parseFloat(info.total.toFixed(2));
        const sVal = parseFloat(project.siteValue) || 0;
        project.due = Math.max(0, sVal - info.total);
        const exp = parseFloat(project.siteExpenses) || 0;
        project.margin = info.total - exp;
        project.marginPercentage = sVal > 0 ? parseFloat(((project.margin / sVal) * 100).toFixed(2)) : 0;
        await project.save();
        updated++;
      }
    }

    console.log('Created ' + created + ' new projects, updated ' + updated + ' existing projects.');

    const totalRecvSum = await ProjectMaster.sum('received');
    console.log('ProjectMaster total received: Rs. ' + totalRecvSum);
    const paySum = await ClientPaymentLedger.sum('amount');
    console.log('ClientPaymentLedger total amount: Rs. ' + paySum);

    process.exit(0);
  } catch (err) {
    console.error('Sync failed:', err);
    process.exit(1);
  }
}

syncAll();

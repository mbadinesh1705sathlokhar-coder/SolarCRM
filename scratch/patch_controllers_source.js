const fs = require('fs');

// 1. salesController.js
let sContent = fs.readFileSync('server/controllers/salesController.js', 'utf8').replace(/\r\n/g, '\n');

// createLead
sContent = sContent.replace(
  `            saleType,
            clientType
        } = req.body;`,
  `            saleType,
            clientType,
            source
        } = req.body;`
);

sContent = sContent.replace(
  `            saleType: saleType || 'B2C',
            clientType: clientType || 'Individual'
        });`,
  `            saleType: saleType || 'B2C',
            clientType: clientType || 'Individual',
            source: source || 'OTHERS'
        });`
);

// updateLead
sContent = sContent.replace(
  `            siteCategory,
            saleType,
            clientType
        } = req.body;`,
  `            siteCategory,
            saleType,
            clientType,
            source
        } = req.body;`
);

sContent = sContent.replace(
  `            saleType: saleType !== undefined ? saleType : lead.saleType,
            clientType: clientType !== undefined ? clientType : lead.clientType
        });`,
  `            saleType: saleType !== undefined ? saleType : lead.saleType,
            clientType: clientType !== undefined ? clientType : lead.clientType,
            source: source !== undefined ? source : lead.source
        });`
);

fs.writeFileSync('server/controllers/salesController.js', sContent, 'utf8');
console.log('Patched salesController.js');

// 2. projectController.js
let pContent = fs.readFileSync('server/controllers/projectController.js', 'utf8').replace(/\r\n/g, '\n');

pContent = pContent.replace(
  `            clientType,
            saleType,`,
  `            clientType,
            source,
            saleType,`
);

pContent = pContent.replace(
  `            clientType: clientType || 'Individual',
            saleType: saleType || 'B2C',`,
  `            clientType: clientType || 'Individual',
            source: source || 'OTHERS',
            saleType: saleType || 'B2C',`
);

pContent = pContent.replace(
  `                clientType: clientType || project.clientType,
                saleType: saleType || project.saleType,`,
  `                clientType: clientType || project.clientType,
                source: source !== undefined ? source : project.source,
                saleType: saleType || project.saleType,`
);

fs.writeFileSync('server/controllers/projectController.js', pContent, 'utf8');
console.log('Patched projectController.js');

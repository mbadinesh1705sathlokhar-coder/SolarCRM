const fs = require('fs');

// 1. sales.model.ts
let sContent = fs.readFileSync('client/src/app/models/sales.model.ts', 'utf8').replace(/\r\n/g, '\n');
if (!sContent.includes('source?:')) {
  sContent = sContent.replace(
    '  clientType?: string;\n',
    "  clientType?: string;\n  source?: 'Campaigns' | 'OTHERS' | string;\n"
  );
  fs.writeFileSync('client/src/app/models/sales.model.ts', sContent, 'utf8');
  console.log('Updated sales.model.ts');
}

// 2. project.model.ts
let pContent = fs.readFileSync('client/src/app/models/project.model.ts', 'utf8').replace(/\r\n/g, '\n');
if (!pContent.includes('source?:')) {
  pContent = pContent.replace(
    "  clientType: 'Individual' | 'Company' | 'Institutional' | string;\n",
    "  clientType: 'Individual' | 'Company' | 'Institutional' | string;\n  source?: 'Campaigns' | 'OTHERS' | string;\n"
  );
  fs.writeFileSync('client/src/app/models/project.model.ts', pContent, 'utf8');
  console.log('Updated project.model.ts');
}

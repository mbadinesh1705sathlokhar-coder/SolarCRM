const fs = require('fs');

let content = fs.readFileSync('server/models/ProjectMaster.js', 'utf8').replace(/\r\n/g, '\n');
const target = `    clientType: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: 'Individual',
        field: 'client_type'
    },
    saleType: {`;

const replacement = `    clientType: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: 'Individual',
        field: 'client_type'
    },
    source: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: 'OTHERS',
        field: 'source'
    },
    saleType: {`;

if (content.includes(target)) {
  content = content.replace(target, replacement);
  fs.writeFileSync('server/models/ProjectMaster.js', content, 'utf8');
  console.log('Updated ProjectMaster.js with source');
} else {
  console.log('Target not found in ProjectMaster.js');
}

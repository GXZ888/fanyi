const fs = require('fs');
const p = 'D:/github/油猴ai翻译脚本/translator.user.js';
let c = fs.readFileSync(p, 'utf8');
c = c.replace(/\\`/g, '`');
c = c.replace(/\\\$\\\{/g, '${');
fs.writeFileSync(p, c);
console.log('Fixed syntax errors');

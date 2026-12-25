// Lists the test files itself: Node 20 does not expand "test/*.test.js", and neither does the Windows shell.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] === 'data' ? path.join(__dirname, 'optional') : __dirname;
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).map(f => path.join(dir, f));
process.exit(spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1);

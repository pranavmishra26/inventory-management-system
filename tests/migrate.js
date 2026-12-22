const { spawnSync } = require('node:child_process');
require('./database').configure();
const result = spawnSync(process.execPath, [require('node:path').resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;


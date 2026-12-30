import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const tests = readdirSync(new URL('../test/', import.meta.url))
  .filter(name => !name.startsWith('.') && name.endsWith('.test.mjs'))
  .sort()
  .map(name => `test/${name}`);

if (tests.length === 0) {
  throw new Error('No unit tests found matching test/*.test.mjs');
}

const { error, signal, status } = spawnSync(process.execPath, ['--test', ...tests], {
  cwd: root,
  stdio: 'inherit',
});
if (error) throw error;
if (signal) throw new Error(`Unit test process terminated by ${signal}`);
process.exitCode = status;

// Runs every Node engine test in test/engine/ and exits non-zero if any fails.
//
//   npm test                         all engine tests
//   npm test -- warp raw             only files whose name contains "warp" or "raw"
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'engine');
const filters = process.argv.slice(2);
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.test.mjs'))
  .filter((f) => !filters.length || filters.some((s) => f.includes(s)))
  .sort();

if (!files.length) {
  console.error('No engine tests match ' + filters.join(', '));
  process.exit(1);
}

const results = [];
for (const f of files) {
  console.log('\n=== ' + f);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: 'inherit' });
  results.push({ f, ok: r.status === 0, s: ((Date.now() - t0) / 1000).toFixed(1) });
}

console.log('\nEngine tests:');
for (const r of results) console.log('  ' + (r.ok ? 'pass' : 'FAIL') + '  ' + r.f + '  (' + r.s + ' s)');
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? '\n' + failed.length + ' file(s) failed' : '\nAll ' + results.length + ' files passed');
process.exit(failed.length ? 1 : 0);

// Runs the Electron flows one after another, each in a fresh app, and exits non-zero if any fails.
//
//   npm run test:e2e                  every flow in FLOWS
//   npm run test:e2e -- flow1 warps   only flows whose name contains "flow1" or "warps"
//
// On Linux without a display it re-runs itself under `xvfb-run -a`.
// Screenshots go to STRATA_E2E_OUT (default: <os tmp>/strata-e2e). See smoke.cjs for the other settings.
const { spawnSync } = require('child_process');
const path = require('path');

// pk.cjs is not listed: it checks a packaged build and is run by hand (see the file).
const FLOWS = [
  'flow1', 'flow2', 'flow3', 'flow4', 'flow5', 'flow6', 'flow7', 'flow8', 'flow9', 'flow10',
  'cameraraw', 'neural', 'warps', 'genbackends', 'retouchtools', 'promptedit',
];

if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY && !process.env.STRATA_E2E_XVFB) {
  const r = spawnSync('xvfb-run', ['-a', process.execPath, __filename, ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, STRATA_E2E_XVFB: '1' },
  });
  if (r.error) {
    console.error('No display and xvfb-run is not available. Install xvfb or set DISPLAY.');
    process.exit(1);
  }
  process.exit(r.status === null ? 1 : r.status);
}

const filters = process.argv.slice(2);
const flows = FLOWS.filter((f) => !filters.length || filters.some((s) => f.includes(s)));
if (!flows.length) {
  console.error('No flows match ' + filters.join(', '));
  process.exit(1);
}

const results = [];
for (const f of flows) {
  console.log('\n=== ' + f);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, 'smoke.cjs'), path.join(__dirname, f + '.cjs')], {
    stdio: 'inherit',
    timeout: 10 * 60 * 1000,
  });
  results.push({ f, ok: r.status === 0, s: ((Date.now() - t0) / 1000).toFixed(0) });
  reportLeftovers();
}

console.log('\nE2E flows:');
for (const r of results) console.log('  ' + (r.ok ? 'pass' : 'FAIL') + '  ' + r.f + '  (' + r.s + ' s)');
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? '\n' + failed.length + ' flow(s) failed' : '\nAll ' + results.length + ' flows passed');
process.exit(failed.length ? 1 : 0);

// Reports Electron processes still running after a flow. None should be: each flow closes its app.
function reportLeftovers() {
  if (process.platform !== 'win32') return;
  const r = spawnSync('tasklist', ['/FI', 'IMAGENAME eq electron.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
  const rows = (r.stdout || '').split('\n').filter((l) => l.includes('electron.exe'));
  if (rows.length) console.log('leftover electron.exe processes: ' + rows.length);
}

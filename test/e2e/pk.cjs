// Start check for a packaged build (not part of `npm run test:e2e`).
//
//   npm run dist:dir                                   (Windows: builds dist/win-unpacked)
//   node test/e2e/pk.cjs [path-to-executable]
//
// Without an argument it uses $STRATA_EXE, then the usual electron-builder output folder for this platform.
const { _electron: electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { OUT } = require('./lib.cjs');

const root = path.join(__dirname, '..', '..');
const defaults = {
  win32: path.join(root, 'dist', 'win-unpacked', 'Strata.exe'),
  linux: path.join(root, 'dist', 'linux-unpacked', 'strata'),
  darwin: path.join(root, 'dist', 'mac', 'Strata.app', 'Contents', 'MacOS', 'Strata'),
};
const exe = process.argv[2] || process.env.STRATA_EXE || defaults[process.platform];

(async () => {
  if (!exe || !fs.existsSync(exe)) throw new Error('packaged executable not found: ' + exe + ' (build it, or pass its path)');
  fs.mkdirSync(OUT, { recursive: true });
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'strata-pk-profile-'));
  const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox', '--user-data-dir=' + userData] });
  const win = await app.firstWindow();
  const errs = [];
  win.on('console', (m) => errs.push(m.type() + ' ' + m.text()));
  win.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  await win.waitForTimeout(4000);
  const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()));
  const menus = await win.evaluate(() => document.querySelectorAll('#menubar .mi').length);
  console.log('url', win.url(), 'visible', visible, 'title', await win.title(), 'menus', menus);
  console.log(errs.join('\n'));
  await win.screenshot({ path: path.join(OUT, 'pk.png') });
  await Promise.race([app.close(), new Promise((r) => setTimeout(r, 5000))]);
  fs.rmSync(userData, { recursive: true, force: true });
  const ok = visible.some(Boolean) && menus > 0 && !errs.some((e) => e.startsWith('pageerror'));
  console.log(ok ? 'PASSED packaged start' : 'FAILED packaged start');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });

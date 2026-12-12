// Launches Strata from source in Electron through Playwright and runs one flow file against the window.
//
//   node test/e2e/smoke.cjs test/e2e/flow1.cjs
//
// On Linux without a display, wrap it in `xvfb-run -a`, or use `npm run test:e2e`, which does that for you.
//
// A flow is a module exporting `async (win, OUT, errs, electronApp) => {}` (electronApp is the Playwright ElectronApplication, for stubbing main-process handlers). It fails the run when it throws, or when it
// pushes a message starting with "assert:" into `errs` (see `checker` in lib.cjs).
// The run also fails on an uncaught page error, or on a console error that is not an expected offline
// network failure.
//
// Environment:
//   STRATA_E2E_OUT      folder for screenshots (default: <os tmp>/strata-e2e)
//   STRATA_E2E_NETWORK  set to 1 to let the app reach model hosts (huggingface.co); blocked by default so
//                       runs are fast and the same on every machine
//   STRATA_E2E_KEEP     set to 1 to keep the temporary user-data folder for inspection
const { _electron: electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { OUT, NETWORK, MODEL_URL_PATTERNS, OFFLINE_NOISE } = require('./lib.cjs');

const script = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  const appPath = path.join(__dirname, '..', '..');
  // A fresh profile per run: no leftover settings or recent files, and no clash with an installed
  // Strata's single-instance lock.
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'strata-e2e-profile-'));
  let app;
  try {
    // No executablePath: Playwright then starts Electron from node_modules with its loader, which holds
    // the app's 'ready' event until Playwright is attached. Without it the window can open before the
    // debugger connects, and on Windows the launch then hangs.
    app = await electron.launch({
      args: [appPath, '--no-sandbox', '--disable-gpu', '--user-data-dir=' + userData],
      env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
      timeout: 60000,
    });
  } catch (e) {
    printAppLog(userData);
    throw e;
  }
  if (!NETWORK) {
    // Block model downloads in the main process, so every request from the window and its workers is
    // covered. The app fails them as it would offline (net::ERR_BLOCKED_BY_CLIENT).
    await app.evaluate(async ({ app: electronApp, session }, urls) => {
      await electronApp.whenReady();
      session.defaultSession.webRequest.onBeforeRequest({ urls }, (_details, callback) => callback({ cancel: true }));
      return true;
    }, MODEL_URL_PATTERNS);
  }
  const win = await app.firstWindow();
  const errs = [];
  const fatal = [];
  win.on('console', (m) => {
    const type = m.type();
    if (type === 'log') console.log('[page]', m.text());
    if (type === 'error' || type === 'warning') errs.push(type + ': ' + m.text());
    if (type === 'error' && !OFFLINE_NOISE.test(m.text())) fatal.push('console error: ' + m.text());
  });
  win.on('pageerror', (e) => {
    errs.push('pageerror: ' + e.message + '\n' + e.stack);
    fatal.push('pageerror: ' + e.message);
  });
  await win.setViewportSize({ width: 1500, height: 900 }).catch(() => {});
  await win.waitForTimeout(2500);
  await win.screenshot({ path: path.join(OUT, '01-home.png') });

  let thrown = null;
  if (script) {
    const flow = require(path.resolve(script));
    try {
      await flow(win, OUT, errs, app);
    } catch (e) {
      thrown = e;
    }
  }

  console.log('ERRORS:\n' + errs.join('\n'));
  await win.evaluate(() => app.docs.forEach((d) => { d.dirty = false; })).catch(() => {});
  const closed = await Promise.race([app.close().then(() => true), new Promise((r) => setTimeout(() => r(false), 5000))]);
  if (!closed) {
    // The window refused to close (for example a confirmation box is open). Make sure no Electron process
    // outlives this run: on Windows a leftover process stops the next launch from finishing.
    console.log('app did not close within 5 s; killing it');
    killTree(app.process());
  }
  const failed = !!thrown || fatal.length > 0 || errs.some((e) => e.startsWith('assert:'));
  if (failed) printAppLog(userData);
  if (!process.env.STRATA_E2E_KEEP) fs.rmSync(userData, { recursive: true, force: true });

  const failures = [...fatal, ...errs.filter((e) => e.startsWith('assert:'))];
  if (thrown) failures.unshift('flow threw: ' + (thrown.stack || thrown));
  if (failures.length) {
    console.log('\nFAILED ' + (script || 'launch') + ':\n  ' + failures.join('\n  '));
    process.exit(1);
  }
  console.log('\nPASSED ' + (script || 'launch'));
  process.exit(0);
}

// Strata's own log (main.js writes it to the user-data folder), printed when a run fails.
function printAppLog(userData) {
  const file = path.join(userData, 'strata.log');
  if (!fs.existsSync(file)) {
    console.log('(no strata.log in ' + userData + ')');
    return;
  }
  console.log('--- strata.log ---\n' + fs.readFileSync(file, 'utf8').split('\n').slice(-40).join('\n') + '\n--- end of strata.log ---');
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      require('child_process').spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGKILL');
    }
  } catch (e) {
    console.log('could not kill Electron: ' + e.message);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

// Shared settings and helpers for the Electron flows.
const os = require('os');
const path = require('path');
const fs = require('fs');

const OUT = process.env.STRATA_E2E_OUT || process.env.OUT || path.join(os.tmpdir(), 'strata-e2e');
const NETWORK = process.env.STRATA_E2E_NETWORK === '1';
const FIXTURES = path.join(__dirname, '..', 'fixtures', 'images');

// Hosts the AI features download models from (Electron URL patterns). Blocked unless STRATA_E2E_NETWORK=1.
const MODEL_URL_PATTERNS = ['*://huggingface.co/*', '*://*.huggingface.co/*', '*://hf.co/*', '*://*.hf.co/*'];

// Console errors that an offline run produces on purpose. Anything else logged as an error fails the run.
const OFFLINE_NOISE = /Failed to load resource|net::ERR_|Failed to fetch|huggingface|WebGPU Context Provider/;

// A screenshot folder below OUT, created on first use.
function shotsDir(name) {
  const dir = path.join(OUT, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Returns check(condition, message). A failed check is logged and recorded in errs so the run fails.
function checker(errs, tag) {
  const prefix = tag ? '[' + tag + '] ' : '';
  return (cond, msg) => {
    if (cond) {
      console.log(prefix + 'ok', msg);
    } else {
      console.log(prefix + 'FAIL', msg);
      errs.push('assert: ' + prefix + msg);
    }
    return !!cond;
  };
}

module.exports = { OUT, NETWORK, FIXTURES, MODEL_URL_PATTERNS, OFFLINE_NOISE, shotsDir, checker };

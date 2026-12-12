// Copy the browser runtime files the app needs from node_modules into src/vendor
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'src', 'vendor');
const copy = (from, to) => { fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true }); fs.copyFileSync(path.join(root, 'node_modules', from), path.join(out, to)); };
copy('ag-psd/dist/bundle.js', 'ag-psd.js');
for (const f of ['transformers.min.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) copy('@huggingface/transformers/dist/' + f, 'transformers/' + f);
for (const f of ['ort.all.min.mjs', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copy('onnxruntime-web/dist/' + f, 'ort/' + f);
copy('gifenc/dist/gifenc.esm.js', 'gifenc.js');
// polygon-clipping ships a self-contained UMD build; wrap it as an ES module so the engine can import it in the
// renderer, in workers and in Node tests alike.
{
  const umd = fs.readFileSync(path.join(root, 'node_modules', 'polygon-clipping/dist/polygon-clipping.umd.min.js'), 'utf8');
  const esm = '// polygon-clipping (MIT), wrapped as an ES module by scripts/vendor.cjs\nconst module = { exports: {} };\nconst exports = module.exports;\n' + umd + '\nexport default module.exports;\n';
  fs.writeFileSync(path.join(out, 'polygon-clipping.mjs'), esm);
}
console.log('vendor files copied');

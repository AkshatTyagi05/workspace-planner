// Loads the planner's browser scripts into one shared VM context (the way <script> tags share globals).
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
function load(files, extra, root) {
  const ctx = { console, Math, JSON, Date, Set, Map, WeakMap, Uint8Array, Int32Array, Float64Array, Float32Array, Array, Object, Number, String, Boolean, Symbol, Promise,
    Infinity, NaN, isFinite, parseInt, parseFloat, Error, TypeError, RangeError, ...(extra || {}) };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root || ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
/* Minimal DOM stub so UI scripts (app.js / assistant.js / import.js) can be loaded for their pure functions. */
function domStub() {
  const el = () => new Proxy(function () {}, {
    get: (t, k) => k === 'style' || k === 'dataset' || k === 'classList' ? new Proxy({}, { get: () => () => {} }) : k === 'querySelectorAll' ? () => [] : k === 'value' ? '' : k === 'checked' ? true : k === Symbol.toPrimitive ? () => '' : el(),
    set: () => true, apply: () => el()
  });
  const document = { querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), addEventListener() {}, body: el(), head: el(), activeElement: null };
  return { document, $: () => el(), $$: () => [], ResizeObserver: undefined, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, location: { href: '' } };
}
module.exports = { load, domStub, ROOT };

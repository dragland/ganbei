const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
global.self = global;
require('../core.js');
const G = self.Ganbei, ids = G.BARS;
const html = read('index.html'), base = read('base.css');
const assets = vm.runInNewContext(read('sw.js').match(/const ASSETS = (\[[\s\S]*?\]);/)[1], { G });
const tags = re => [...html.matchAll(re)].map(m => m[1]);
// A stylesheet's rules as [selector, body], comments dropped; the styles use no nesting.
const rules = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const defined = css => new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));

test('the bars are exactly the files in bars/, in picker order', () => {
  assert.deepEqual(ids, ['tiki', 'space', 'deco', 'noir']);
  assert.deepEqual(fs.readdirSync(path.join(root, 'bars')).sort(), ids.flatMap(b => [`${b}.css`, `${b}.js`]).sort());
});

test('index.html loads every bar, in order, where the app expects it', () => {
  assert.deepEqual(tags(/<link rel="stylesheet" href="bars\/(\w+)\.css">/g), ids);
  assert.deepEqual(tags(/<script src="bars\/(\w+)\.js"><\/script>/g), ids);
  const at = s => html.indexOf(s);
  assert.ok(at(`bars/${ids.at(-1)}.css`) < at('src="core.js"') && at('src="core.js"') < at('src="theme.js"'), 'theme.js runs after the bar styles and core.js');
  assert.ok(at('src="theme.js"') < at('<body>'), 'theme.js runs before first paint');
  assert.ok(at('src="core.js"') < at(`src="bars/${ids[0]}.js"`) && at(`src="bars/${ids.at(-1)}.js"`) < at('src="app.js"'), 'bars register after core.js, before app.js');
});

test('each bar registers itself with everything the app reads', () => {
  for (const b of ids) {
    const ctx = { Ganbei: { bars: {} }, Path2D: class { addPath() {} } };
    vm.runInNewContext(read(`bars/${b}.js`), ctx);
    assert.deepEqual(Object.keys(ctx.Ganbei.bars), [b], `bars/${b}.js registers ${b} only`);
    const bar = ctx.Ganbei.bars[b];
    for (const k of ['name', 'go', 'done', 'coast', 'zone', 'emblem']) assert.equal(typeof bar[k], 'string', `${b}.${k}`);
    for (const k of ['chill', 'buzzed', 'send']) assert.equal(typeof bar.vibes[k], 'string', `${b}.vibes.${k}`);
    for (const k of ['voice', 'scenery', 'past', 'rider']) assert.equal(typeof bar[k], 'function', `${b}.${k}`);
  }
});

test('each bar styles only itself, and sets every variable the rest reads', () => {
  const needed = [...new Set([...base.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]))];
  for (const b of ids) {
    const css = read(`bars/${b}.css`), own = defined(css), scope = new RegExp(`^(:root|\\.barCard|\\.miniBar)?\\[data-theme=${b}\\]( |$)`);
    for (const [sel] of rules(css)) {
      if (sel === '@font-face') continue;
      for (const s of sel.split(',')) assert.match(s.trim(), scope, `bars/${b}.css: ${s.trim()}`);
    }
    // A card shows its own bar on any page, so a variable its bar leaves unset would come from the page's bar.
    for (const v of needed) assert.ok(own.has(v), `bars/${b}.css sets ${v}, which base.css reads without a fallback`);
    for (const m of read(`bars/${b}.js`).matchAll(/col\.art\('([\w-]+)'\)/g)) assert.ok(own.has(`--art-${m[1]}`), `bars/${b}.css sets --art-${m[1]}`);
  }
});

test('every bar file and every font the styles load is precached, and every precached file exists', () => {
  for (const b of ids) for (const f of [`bars/${b}.css`, `bars/${b}.js`]) assert.ok(assets.includes(f), `${f} is precached`);
  for (const a of assets) if (a !== './') assert.ok(fs.existsSync(path.join(root, a)), `${a} exists`);
  for (const f of ['fonts.css', 'base.css', ...ids.map(b => `bars/${b}.css`)])
    for (const m of read(f).matchAll(/url\(([^)]+\.woff2)\)/g))
      assert.ok(assets.includes(path.posix.join(path.posix.dirname(f), m[1])), `${m[1]} in ${f} is precached`);
});

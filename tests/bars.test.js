const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const app = read('app.js'), sw = read('sw.js'), html = read('index.html');
const block = name => app.slice(app.indexOf(`const ${name} = {`), app.indexOf('\n};\n', app.indexOf(`const ${name} = {`)));
const keys = src => [...src.matchAll(/^  (\w+): \{/gm)].map(m => m[1]);
const bars = keys(block('BARS'));
const assets = eval(sw.match(/const ASSETS = (\[[\s\S]*?\]);/)[1]);

test('every bar is registered everywhere the app looks it up', () => {
  assert.ok(bars.length >= 2);
  assert.deepEqual(keys(block('LOOKS')), bars);
  assert.deepEqual(JSON.parse(read('theme.js').match(/\[[^\]]*\]/)[0].replace(/'/g, '"')), bars.filter(b => b !== 'tiki'));
  for (const b of bars) {
    assert.ok(assets.includes(`${b}.css`), `${b}.css is precached`);
    assert.ok(html.includes(`class="barCard bar${b[0].toUpperCase() + b.slice(1)}" data-theme="${b}"`), `${b} has a picker card`);
    assert.ok(html.includes(`data-theme="${b}"><b></b></button>`), `${b} has a drawer chip`);
  }
});

test('every precached file exists and every font the styles load is precached', () => {
  for (const a of assets) if (a !== './') assert.ok(fs.existsSync(path.join(root, a)), `${a} exists`);
  for (const m of read('fonts.css').matchAll(/url\(([^)]+)\)/g)) assert.ok(assets.includes(m[1]), `${m[1]} is precached`);
});

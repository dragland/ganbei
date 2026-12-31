const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
global.self = global;
require('../core.js');
const app = fs.readFileSync(require.resolve('../app.js'), 'utf8');
const layout = vm.runInNewContext(app.match(/function timelineRows[^]*?\n}/)[0] + '\ntimelineRows', { quarter: Ganbei.quarter });
const width = text => 6 * text.length;

test('ten baijiu pours ten minutes apart keep their positions at phone widths', () => {
  for (const w of [320, 360, 600]) {
    const marks = Array.from({ length: 10 }, (_, i) => ({ x: (20 + 10 * i) * w / 300, type: 'baijiu', n: 1 }));
    const rows = layout(marks, width);
    assert.equal(rows.length, 10);
    rows.forEach(({ m, label, row }, i) => {
      assert.equal(m.x, (20 + 10 * i) * w / 300);
      assert.equal(label, '');
      assert.ok(row >= 0);
    });
  }
});

test('dense marks stay independent and only an individual portion gets a multiplier', () => {
  const marks = [{ x: 10, n: 1.5 }, { x: 11, n: 1 }, { x: 12, n: 1, planned: true }];
  const rows = layout(marks, width);
  assert.equal(rows[0].label, '×1½');
  assert.equal(rows[1].label, '');
  assert.equal(rows[2].row, -1);
  assert.equal(rows[2].m.x, 12);
});

test('coincident overflow ticks have distinct tap positions even at the chart edge', () => {
  const marks = Array.from({ length: 5 }, () => ({ x: 316, n: 1 }));
  const ticks = layout(marks, width, 320).filter(h => h.row < 0);
  assert.equal(ticks.length, 3);
  assert.ok(ticks.every(h => h.x < 320));
  assert.equal(new Set(ticks.map(h => Math.round(h.x))).size, 3);
});

test('a late fractional pin keeps its entire label inside the chart', () => {
  const [pin] = layout([{ x: 312, n: 1.5 }], width, 320);
  assert.ok(pin.labelX + width(pin.label) <= 320);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
global.self = global;
require('../core.js');
const script = fs.readFileSync(require.resolve('../transfer.js'), 'utf8');

function harness() {
  const state = {
    profile: { sex: 'x', freq: 'rare', flush: 'some', age: 29, lb: 155, ft: 5, inch: 11,
      buzzN: 2, farN: 5, feelScale: 0.92, privateNote: 'private' },
    prefs: { theme: 'deco', lastType: 'wine', meal: false, vibe: 'chill',
      zone: { floor: 0.02, ceil: 0.04, privateNote: 'private' }, pendingCheck: 123, nightAt: 456 },
    session: { drinks: [{ id: 1 }] }, history: [{ id: 123 }],
  };
  const buttons = { exportPrefs: {}, importPrefs: {} }, calls = [];
  const app = { state, calls, approve: true };
  const window = { Ganbei: self.Ganbei };
  const document = {
    getElementById: id => buttons[id],
    createElement: tag => ({ click() { app[tag] = this; } }),
  };
  vm.runInNewContext(script, {
    window, document, Blob, URL: { createObjectURL(blob) { app.blob = blob; return 'blob:test'; } },
    setTimeout() {}, alert() { calls.push('alert'); }, confirm() { calls.push('confirm'); return app.approve; },
  });
  window.wireTransfer({
    getState: () => app.state,
    persist: async () => { calls.push('save'); if (app.fail) throw Error('storage'); },
    setTheme: (theme, save) => calls.push([theme, save]),
    fillDrawer: () => calls.push('drawer'), refresh: () => calls.push('refresh'),
  });
  app.export = async () => {
    buttons.exportPrefs.onclick();
    assert.equal(app.a.download, 'ganbei-settings.json');
    return JSON.parse(await app.blob.text());
  };
  app.import = async file => {
    buttons.importPrefs.onclick();
    assert.equal(app.input.type, 'file');
    app.input.files = [file];
    await app.input.onchange();
  };
  return app;
}

test('only settings travel, and an import updates the current state after reload', async () => {
  const app = harness(), data = await app.export();
  assert.deepEqual(Object.keys(data), ['format', 'version', 'profile', 'prefs']);
  assert.deepEqual(data.prefs, { theme: 'deco', lastType: 'wine', meal: false, vibe: 'chill',
    zone: { floor: 0.02, ceil: 0.04 } });
  assert.equal(data.profile.privateNote, undefined);
  app.state = { profile: {}, prefs: { nightAt: 8, pendingCheck: 9 }, session: { id: 8 }, history: [{ id: 9 }] };
  const { session, history } = app.state;
  data.session = null;
  data.history = [];
  data.profile.weightKg = -1;
  data.prefs.pendingCheck = null;
  data.prefs.nightAt = 0;
  data.prefs.constructor = 'unexpected';
  await app.import(new Blob([JSON.stringify(data)]));
  assert.equal(app.state.session, session);
  assert.equal(app.state.history, history);
  assert.equal(app.state.prefs.pendingCheck, 9);
  assert.equal(app.state.prefs.nightAt, 8);
  assert.equal(Object.hasOwn(app.state.prefs, 'constructor'), false);
  assert.equal(app.state.profile.weightKg, 155 * 0.4536);
  assert.equal(app.state.profile.heightCm, 71 * 2.54);
  assert.equal(app.state.profile.feelScale, 0.92);
  assert.deepEqual(app.calls, ['confirm', 'save', ['deco', false], 'drawer', 'refresh']);
});

test('invalid files fail before confirmation or mutation', async () => {
  const app = harness(), original = JSON.stringify(app.state);
  const files = [new Blob(['{']), { size: 65537, text: async () => JSON.stringify(await app.export()) }];
  for (const change of [
    d => d.version++, d => delete d.format, d => delete d.profile, d => d.profile.age = '29',
    d => d.profile.inch = 12, d => d.profile.farN = 2, d => d.profile.feelScale = 2,
    d => d.prefs.theme = '__proto__', d => d.prefs.lastType = 'constructor',
    d => d.prefs.meal = 0, d => d.prefs.zone.ceil = 0.021, d => d.prefs.zone.floor = null,
  ]) {
    const data = await app.export();
    change(data);
    files.push(new Blob([JSON.stringify(data)]));
  }
  for (const file of files) await app.import(file);
  assert.deepEqual(app.calls, files.map(() => 'alert'));
  assert.equal(JSON.stringify(app.state), original);
});

test('cancel and storage failure leave settings and display untouched', async () => {
  const app = harness();
  delete app.state.profile.feelScale;
  delete app.state.prefs.zone;
  const data = await app.export();
  assert.equal(data.profile.feelScale, 1);
  assert.equal(data.prefs.zone, null);
  const { profile, prefs } = app.state;
  app.approve = false;
  await app.import(app.blob);
  app.approve = true;
  app.fail = true;
  await app.import(app.blob);
  assert.deepEqual(app.calls, ['confirm', 'confirm', 'save', 'alert']);
  assert.equal(app.state.profile, profile);
  assert.equal(app.state.prefs, prefs);
});

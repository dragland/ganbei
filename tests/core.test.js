const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
require('../core.js');
const G = self.Ganbei;

const M = 60000, H = 60 * M;
const NOW = Date.UTC(2026, 11, 5, 4, 0);
const profile = () => ({ sex: 'm', weightKg: 68, heightCm: 183, age: 30, freq: 'weekly', flush: 'no', buzzN: 3, farN: 6, ft: 6, inch: 0, lb: 150 });
const fresh = () => ({ profile: profile(), session: null, history: [], prefs: { lastType: 'beer', theme: 'tiki', meal: true, vibe: 'buzzed', pendingCheck: null } });

test('a zone set before the first drink is still the zone after it', () => {
  const st = fresh();
  st.prefs.zone = { floor: 0.02, ceil: 0.035 };
  G.addDrink(st, 'beer', NOW);
  const b = G.analyze(st, NOW + M).band;
  assert.equal(b.floor, 0.02);
  assert.equal(b.ceil, 0.035);
});

test('a forgotten round logged as the first drink keeps the hand-set zone too', () => {
  const st = fresh();
  st.prefs.zone = { floor: 0.02, ceil: 0.035 };
  G.insertDrink(st, 'shot', NOW - 40 * M, NOW);
  assert.equal(G.analyze(st, NOW).band.ceil, 0.035);
});

test('last night is filed, not extended, when tonight starts', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW - 20 * H);
  G.addDrink(st, 'beer', NOW - 19 * H);
  assert.ok(G.rollover(st, NOW));
  G.addDrink(st, 'beer', NOW);
  assert.equal(st.history.length, 1);
  assert.equal(st.history[0].drinks.length, 2);
  assert.equal(st.session.drinks.length, 1);
  assert.equal(st.session.start, NOW);
});

test('an archived night ends when it wound down, not when the app was next opened', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW - 50 * H);
  G.addDrink(st, 'beer', NOW - 49 * H);
  G.rollover(st, NOW);
  const night = st.history[0];
  assert.ok(night.end > NOW - 49 * H && night.end < NOW - 45 * H, `ended ${(NOW - night.end) / H}h ago`);
  assert.ok(night.curve.length < 60, `curve has ${night.curve.length} points`);
});

test('logging a round from three hours ago does not end the night', () => {
  const st = fresh();
  G.insertDrink(st, 'beer', NOW - 3 * H, NOW);
  assert.equal(G.rollover(st, NOW + M), null);
  assert.ok(st.session);
});

test('backfilling a beer five hours ago keeps the recent pour active', () => {
  const st = fresh(), earlier = NOW - 5 * H;
  const recent = G.addDrink(st, 'wine', NOW - 5 * M);
  G.insertDrink(st, 'beer', earlier, NOW);
  assert.equal(G.analyze(st, NOW).active, recent);
  assert.equal(G.rollover(st, NOW + M), null);
});

test('a slow evening stays one night', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW);
  assert.equal(G.rollover(st, NOW + 170 * M), null);
  G.addDrink(st, 'wine', NOW + 170 * M);
  assert.equal(st.history.length, 0);
  assert.equal(st.session.drinks.length, 2);
});

test('the morning check-in counts once, however many times it is answered', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW - 20 * H);
  const night = G.rollover(st, NOW);
  G.checkIn(st, night.id, 5, 3);
  G.checkIn(st, night.id, 5, 3);
  assert.equal(st.profile.feelScale, 0.95);
});

test('zones stay a real window', () => {
  for (const z of [{ floor: 0.03, ceil: 0.02 }, { floor: -0.01, ceil: 0.001 }, { floor: 0.1, ceil: 0.4 }]) {
    const c = G.clampZone(z);
    assert.ok(c.floor >= 0.005, JSON.stringify(c));
    assert.ok(c.ceil - c.floor >= 0.008 - 1e-9, JSON.stringify(c));
    assert.ok(c.ceil <= 0.30, JSON.stringify(c));
  }
});

test('a round pinned earlier than the plan holds until it arrives, then says go', () => {
  const st = fresh();
  G.addDrink(st, 'shot', NOW - 30 * M);
  G.addDrink(st, 'shot', NOW - 15 * M);
  G.addDrink(st, 'shot', NOW);
  const pin = NOW + 20 * M;
  st.session.next = { at: pin, portion: 1 };
  assert.equal(G.analyze(st, NOW + 19.6 * M).tNext, pin);
  assert.equal(G.analyze(st, pin + M).state === 'go' || G.analyze(st, pin + M).state === 'ease', true);
});

test('a late pin and its preview agree beyond both default windows', () => {
  const st = fresh(), at = NOW + 8 * H;
  G.addDrink(st, 'beer', NOW);
  const before = G.analyze(st, NOW);
  const preview = before.whatIf(at, 'wine', 0.75);
  G.placeNext(st, 'wine', at, 0.75, NOW);
  const after = G.analyze(st, NOW);
  assert.equal(after.tNext, at);
  assert.equal(after.med, before.med);
  assert.ok(after.pl50[8 * 60 + 30] > after.pl50[8 * 60]);
  assert.deepEqual(after.pl50, preview.curve);
  assert.ok(preview.tPeak > at);
});

test('residual curve continues past six hours and matches a later replay', () => {
  const st = fresh();
  st.prefs.meal = false;
  st.prefs.noPlan = true;
  for (let i = 0; i < 10; i++) G.addDrink(st, 'beer', NOW - (10 - i) * 15 * M);
  const a = G.analyze(st, NOW);
  assert.ok(a.p90.length > a.kNow + 360);
  assert.ok(a.p90.at(-1) < 0.002);
  assert.ok(a.pl90.at(-1) < 0.002);
  assert.equal(a.p50[a.kNow + 419], G.analyze(st, NOW + 7 * H).med);
  assert.equal(a.p50[a.kNow + 419], a.pl50[419]);
});

test('the equivalent-drink scale interpolates past its old lookup table', () => {
  const p = profile();
  const x = G.drinksDeep(p, 1);
  assert.ok(x > 30 && Number.isFinite(x));
  assert.ok(G.drinksDeep(p, 1.01) > x);
  assert.equal(G.drinksDeep(p, 0), 0);
});

test('five beers over two hours after dinner peak in a plausible range for a 150 lb man', () => {
  const st = fresh();
  for (let k = 0; k < 5; k++) { const d = G.addDrink(st, 'beer', NOW - 150 * M + k * 30 * M); d.end = d.start + 25 * M; }
  const an = G.analyze(st, NOW);
  assert.ok(an.peak > 0.045 && an.peak < 0.075, `peak ${an.peak}`);
});

test('a meal before the night softens the early drinks, not the ones hours later', () => {
  const night = meal => {
    const st = fresh(); st.prefs.meal = meal;
    for (let k = 0; k < 6; k++) { const d = G.addDrink(st, 'beer', NOW - 6 * H + k * H); d.end = d.start + 30 * M; }
    const an = G.analyze(st, NOW), at = h => an.p50[Math.floor((NOW - 6 * H + h * H - an.t0) / M)];
    return { early: at(1.5), late: at(5.9) };
  };
  const fed = night(true), empty = night(false);
  assert.ok(fed.early < 0.75 * empty.early, `early fed ${fed.early} vs empty ${empty.early}`);
  assert.ok(fed.late > 0.85 * empty.late, `late fed ${fed.late} vs empty ${empty.late}`);
});

test('full sail gets a heavy drinker into their zone and keeps them there', () => {
  const st = fresh();
  st.profile = { sex: 'm', weightKg: 110, heightCm: 190, age: 35, freq: 'often', flush: 'no', buzzN: 8, farN: 18 };
  st.prefs.vibe = 'send';
  const an = G.analyze(st, NOW), { floor, ceil } = an.band;
  const first = Array.from(an.pl50).findIndex(v => v >= floor);
  assert.ok(first > 0 && first < 180, `reached the zone after ${first} min`);
  for (let k = first; k < 180; k++) assert.ok(an.pl50[k] <= ceil, `over the ceiling at minute ${k}`);
});

test('a bottle of soju is sipped until the next glass, and heavy drinkers can plan by the bottle', () => {
  const st = fresh();
  G.addDrink(st, 'soju', NOW);
  G.addDrink(st, 'beer', NOW + 25 * M);
  assert.equal(st.session.drinks[0].end, NOW + 25 * M);
  const heavy = fresh();
  heavy.profile = { sex: 'm', weightKg: 110, heightCm: 190, age: 35, freq: 'often', flush: 'no', buzzN: 8, farN: 18 };
  heavy.prefs.lastType = 'soju';
  const an = G.analyze(heavy, NOW);
  assert.ok(an.plan.length >= 3, `${an.plan.length} bottles planned`);
  assert.ok(Math.max(...an.pl50) >= an.band.floor && Math.max(...an.pl50) <= an.band.ceil);
});

test('in the zone with no room for a whole bottle more says coast, not ease off', () => {
  const st = fresh();
  st.profile = { sex: 'f', weightKg: 57, heightCm: 163, age: 28, freq: 'rare', flush: 'some', buzzN: 2, farN: 4 };
  st.prefs.vibe = 'send';
  const d = G.addDrink(st, 'soju', NOW - 75 * M); d.end = NOW - 15 * M;
  const an = G.analyze(st, NOW);
  assert.ok(an.med >= an.band.floor, `at ${an.med}, zone from ${an.band.floor}`);
  assert.equal(an.state, 'coast');
});

// Pours whenever the app says go, for four hours, and returns minutes in and over the zone.
function follow(st, from) {
  let inZone = 0, over = 0;
  for (let t = from; t < from + 6 * H; t += 2 * M) {
    const an = G.analyze(st, t), { floor, ceil } = an.band;
    if (an.med >= floor && an.med <= ceil) inZone += 2;
    if (an.med > ceil) over += 2;
    if ((t === from || an.state === 'go') && t < from + 4 * H) G.pour(st, st.prefs.lastType, t);
  }
  return { inZone, over };
}

test('following the app on full sail gets a heavy beer drinker into the zone, and never over it', () => {
  const st = fresh();
  st.profile = { sex: 'm', weightKg: 110, heightCm: 190, age: 35, freq: 'often', flush: 'no', buzzN: 8, farN: 18 };
  st.prefs.vibe = 'send';
  const r = follow(st, NOW);
  assert.ok(r.inZone >= 120, `${r.inZone} min in the zone`);
  assert.equal(r.over, 0);
});

test('following a soju plan never goes over the ceiling', () => {
  const st = fresh();
  st.prefs = { ...st.prefs, lastType: 'soju', vibe: 'send', meal: false };
  const r = follow(st, NOW);
  assert.ok(r.inZone >= 120, `${r.inZone} min in the zone`);
  assert.equal(r.over, 0);
});

test('removing the glass that closed another leaves only the newest open', () => {
  const st = fresh();
  G.addDrink(st, 'soju', NOW - 30 * M);
  const mid = G.addDrink(st, 'beer', NOW - 25 * M);
  const last = G.addDrink(st, 'beer', NOW - 5 * M);
  G.removeDrink(st, mid.id, NOW);
  assert.equal(G.analyze(st, NOW).active.id, last.id);
  assert.equal(st.session.drinks.filter(d => d.end == null).length, 1);
});

test('moving an old glass in next to an open one leaves one open', () => {
  const st = fresh();
  const old = G.addDrink(st, 'beer', NOW - 3 * H);
  G.addDrink(st, 'soju', NOW - 20 * M);
  G.moveDrink(st, old.id, NOW - 5 * M, NOW);
  assert.equal(G.analyze(st, NOW).active.id, old.id);
  assert.equal(st.session.drinks.filter(d => d.end == null).length, 1);
});

test('under the zone with no room for a whole bottle says go smaller, not that you are set', () => {
  const st = fresh();
  st.profile = { sex: 'f', weightKg: 50, heightCm: 157, age: 25, freq: 'rare', flush: 'some', buzzN: 2, farN: 4 };
  st.prefs.vibe = 'chill';
  G.addDrink(st, 'beer', NOW - 2 * H);
  st.prefs.lastType = 'soju';
  const an = G.analyze(st, NOW);
  assert.ok(an.med < an.band.floor);
  assert.equal(an.state, 'smaller');
});

test('dragging a different glass into the future previews the plan that dropping it commits', () => {
  const st = fresh();
  st.profile = { ...profile(), weightKg: 100 };
  G.addDrink(st, 'soju', NOW - 90 * M);
  const t = NOW + 20 * M, preview = G.analyze(st, NOW).whatIf(t, 'beer').plan;
  st.prefs.lastType = 'beer'; st.session.next = { at: t, portion: 1 };
  assert.deepEqual(G.analyze(st, NOW).plan.slice(1), preview);
});

test('a night started with no drink stays open for 8 hours', () => {
  const st = fresh();
  G.beginNight(st, NOW);
  assert.equal(G.nightOpen(st, NOW + 8 * H - 1), true);
  assert.equal(G.nightOpen(st, NOW + 8 * H), false);
});

test('a night with drinks is open however long ago it was started', () => {
  const st = fresh();
  G.beginNight(st, NOW - 10 * H);
  G.addDrink(st, 'beer', NOW);
  assert.equal(G.nightOpen(st, NOW + M), true);
});

test('ending a night closes it, with or without drinks', () => {
  const empty = fresh();
  G.beginNight(empty, NOW);
  assert.equal(G.endNight(empty, null), null);
  assert.equal(G.nightOpen(empty, NOW + M), false);

  const st = fresh();
  G.beginNight(st, NOW);
  G.addDrink(st, 'beer', NOW + M);
  assert.ok(G.endNight(st, G.analyze(st, NOW + H)));
  assert.equal(G.nightOpen(st, NOW + H), false);
  assert.equal(st.history.length, 1);
});

test('a night the app files on its own is closed too', () => {
  const st = fresh();
  G.beginNight(st, NOW);
  G.addDrink(st, 'beer', NOW);
  assert.ok(G.rollover(st, NOW + 6 * H));
  assert.equal(G.nightOpen(st, NOW + 6 * H), false);
});

test('last night is checked in before a new night is offered, once it is 3 hours over', () => {
  const st = fresh();
  st.profile = null;
  assert.equal(G.due(st, NOW), 'setup');
  st.profile = profile();
  G.addDrink(st, 'beer', NOW);
  assert.equal(G.due(st, NOW + M), null);
  const h = G.endNight(st, G.analyze(st, NOW + H));
  assert.equal(G.due(st, h.end + M), 'night');
  assert.equal(G.due(st, h.end + 3 * H), 'checkin');
  G.checkIn(st, h.id, 1, 5);
  assert.equal(G.due(st, h.end + 3 * H), 'night');
});

test('a night started before any drink holds off last night’s check-in', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW);
  const h = G.archive(st, G.analyze(st, NOW + H));
  G.beginNight(st, h.end + 4 * H);
  assert.equal(G.due(st, h.end + 5 * H), null);
});

test('a check-in for a night that is gone offers a new night', () => {
  const st = fresh();
  st.prefs.pendingCheck = 12345;
  assert.equal(G.due(st, NOW), 'night');
});

test('deleting a night leaves the others and their check-in alone', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW - 30 * H);
  const a = G.archive(st, G.analyze(st, NOW - 26 * H));
  G.addDrink(st, 'wine', NOW);
  const b = G.archive(st, G.analyze(st, NOW + 4 * H));
  G.removeNight(st, a.id);
  assert.deepEqual(st.history.map(h => h.id), [b.id]);
  assert.equal(st.prefs.pendingCheck, b.id);
  G.removeNight(st, b.id);
  assert.equal(st.prefs.pendingCheck, null);
});

function phoneReg(kind) {
  const shown = [];
  return {
    shown, closed: 0,
    async getNotifications() {
      await null;
      const reg = this;
      return shown.map(n => ({ ...n, close() {
        if (kind === 'ios' && Date.now() - n.born < 30000) return;
        if (shown.includes(n)) { shown.splice(shown.indexOf(n), 1); reg.closed++; }
      } }));
    },
    async showNotification(title, opts) {
      await null;
      const n = { title, ...opts, born: Date.now() }, same = shown.findIndex(o => o.tag === n.tag);
      if (kind === 'android' && n.tag && same >= 0) shown[same] = n; else shown.push(n);
    },
  };
}
function nightOn() {
  global.Notification = { permission: 'granted' };
  const st = fresh();
  G.beginNight(st, NOW);
  G.addDrink(st, 'beer', NOW);
  return st;
}

for (const kind of ['ios', 'android']) test(`quick updates leave one notification, the latest, on ${kind}`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW });
    const st = nightOn(), reg = phoneReg(kind);
    await G.notify(reg, st, NOW);
    t.mock.timers.tick(40000);
    G.notify(reg, st, NOW + 40000); G.notify(reg, st, NOW + 80000);
    await G.notify(reg, st, NOW + 120000);
    t.mock.timers.tick(31000);
    await new Promise(setImmediate);
    assert.deepEqual(reg.shown.map(n => n.timestamp), [NOW + 120000]);
});

test('a notification iOS will not close yet is closed once it is old enough', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW });
  const st = nightOn(), reg = phoneReg('ios');
  await G.notify(reg, st, NOW);
  t.mock.timers.tick(20000);
  await G.notify(reg, st, NOW + 20000);
  assert.equal(reg.shown.length, 2);
  t.mock.timers.tick(31000);
  await new Promise(setImmediate);
  assert.deepEqual(reg.shown.map(n => n.timestamp), [NOW + 20000]);
});

test('ending the night clears the notification', async () => {
  const st = nightOn(), reg = phoneReg('android');
  await G.notify(reg, st, NOW);
  st.session = null;
  await G.notify(reg, st, NOW + M);
  assert.equal(reg.shown.length, 0);
});

test('a failed update leaves the last notification up, and the next one replaces it', async () => {
  const st = nightOn(), reg = phoneReg('android'), show = reg.showNotification;
  await G.notify(reg, st, NOW);
  reg.showNotification = async () => { reg.showNotification = show; throw new Error('boom'); };
  const warn = console.warn; console.warn = () => {};
  try { await G.notify(reg, st, NOW + M); } finally { console.warn = warn; }
  assert.deepEqual(reg.shown.map(n => n.timestamp), [NOW]);
  await G.notify(reg, st, NOW + 2 * M);
  assert.deepEqual(reg.shown.map(n => n.timestamp), [NOW + 2 * M]);
});

test('an update that lands late never covers a newer one', async () => {
  const st = nightOn(), reg = phoneReg('android'), show = reg.showNotification;
  let release;
  reg.showNotification = (...a) => { reg.showNotification = show; return new Promise(r => release = r).then(() => show(...a)); };
  const first = G.notify(reg, st, NOW), later = G.notify(reg, st, NOW + M);
  await new Promise(setImmediate);
  release();
  await Promise.all([first, later]);
  assert.deepEqual(reg.shown.map(n => n.timestamp), [NOW + M]);
});

test('on Android an update replaces the notification without it ever leaving the shade', async () => {
  const st = nightOn(), reg = phoneReg('android');
  await G.notify(reg, st, NOW);
  await G.notify(reg, st, NOW + M);
  await G.notify(reg, st, NOW + 2 * M);
  assert.equal(reg.closed, 0);
  assert.deepEqual(reg.shown.map(n => n.timestamp), [NOW + 2 * M]);
});

test('portions scale intake, survive moves and archiving, and default to full', () => {
  const st = fresh();
  const d = G.insertDrink(st, 'beer', NOW - 40 * M, NOW);
  assert.equal(G.grams(d), 14);
  assert.equal(G.portion({ type: 'beer' }), 1);
  const full = G.analyze(st, NOW).peak;
  for (const value of [0.25, 0.5, 0.75, 3, 1.5]) {
    G.setPortion(st, d.id, value);
    const peak = G.analyze(st, NOW).peak;
    assert.ok(value < 1 ? peak < full : peak > full);
  }
  G.moveDrink(st, d.id, NOW - 45 * M, NOW);
  assert.equal(G.portion(st.session.drinks[0]), 1.5);
  G.archive(st, G.analyze(st, NOW));
  assert.equal(st.history[0].log[0].portion, 1.5);
  assert.deepEqual(st.history[0].drinks, ['beer']);
});

test('in just one, only a placed round shows, and never the ones after it', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW);
  st.prefs.noPlan = true;
  const t = NOW + 45 * M;
  assert.equal(G.analyze(st, t).state, 'track');
  const pin = t + 30 * M, preview = G.analyze(st, t).whatIf(pin, 'beer');
  st.session.next = { at: pin, portion: 1 };
  const an = G.analyze(st, t);
  assert.deepEqual([an.plan, an.state], [[pin], 'wait']);
  assert.deepEqual([...preview.curve], [...an.pl50]);
  assert.equal(G.analyze(st, pin).state, 'go');
  assert.equal(G.analyze(st, pin + 11 * M).state, 'track');
  G.beginNight(st, t);
  assert.equal(st.prefs.noPlan, undefined);
});

test('12-hour wine backfill leaves the recent meal and current BAC distribution intact', () => {
  for (const meal of [true, false]) {
    const st = fresh();
    st.prefs.meal = meal;
    G.addDrink(st, 'beer', NOW - H);
    G.addDrink(st, 'beer', NOW - 30 * M);
    const before = G.analyze(st, NOW);
    G.insertDrink(st, 'wine', NOW - 12 * H, NOW);
    const after = G.analyze(st, NOW);
    assert.equal(after.fed, before.fed);
    assert.equal(after.feel, before.feel);
    assert.ok(after.p50[60] > 0);
    for (const q of ['p10', 'p50', 'p90']) {
      assert.ok(Math.abs(after[q][after.kNow - 1] - before[q][before.kNow - 1]) < 0.0001);
    }
  }
});

test('an old glass alone rounds to zero now, and a meal counts where it is logged', () => {
  const st = fresh();
  G.insertDrink(st, 'wine', NOW - 12 * H, NOW);
  const old = G.analyze(st, NOW);
  assert.equal(G.bac(old.p90[old.kNow - 1]), '.000');
  G.insertDrink(st, 'beer', NOW - H, NOW);
  assert.equal(G.analyze(st, NOW).fed, false);
  G.moveMeal(st, st.session.meals[0].id, NOW - 90 * M, NOW);
  assert.equal(G.analyze(st, NOW).fed, true);
});

test('a gap never discards residual alcohol or invents a second meal mid-session', () => {
  const st = fresh();
  G.addDrink(st, 'soju', NOW - 5 * H);
  G.addDrink(st, 'soju', NOW - 4.5 * H);
  G.addDrink(st, 'beer', NOW - 5 * M);
  const a = G.analyze(st, NOW);
  assert.equal(a.fed, false);
  assert.ok(a.med > 0.005);
});

test('BAC bands stay ordered and finite through absorption and clearance', () => {
  for (const meal of [false, true]) for (const weightKg of [50, 75, 110]) {
    const st = fresh();
    st.profile.weightKg = weightKg;
    st.prefs.meal = meal;
    const d = G.insertDrink(st, 'wine', NOW - 90 * M, NOW);
    G.setPortion(st, d.id, 1.5);
    const a = G.analyze(st, NOW);
    for (const [low, mid, high] of [[a.p10, a.p50, a.p90], [a.pl10, a.pl50, a.pl90]]) {
      for (let i = 0; i < mid.length; i++)
        assert.ok(0 <= low[i] && low[i] <= mid[i] && mid[i] <= high[i] && Number.isFinite(high[i]));
    }
    assert.ok(a.peak > 0 && a.peak <= G.grams(d) / (14 / G.personal(st.profile, false).perDrink) * 1.2);
  }
});

test('a late meal lowers what comes after it, and only after it', () => {
  const peakAfter = withMeal => {
    const st = fresh();
    st.prefs.meal = false;
    G.addDrink(st, 'beer', NOW - 2 * H);
    if (withMeal) G.addMeal(st, NOW - 10 * M, NOW);
    G.addDrink(st, 'cocktail', NOW);
    const a = G.analyze(st, NOW);
    return { now: a.med, before: a.p50[a.kNow - 30], peak: Math.max(...a.pl50) };
  };
  const fasted = peakAfter(false), fed = peakAfter(true);
  assert.equal(fed.before, fasted.before);
  assert.ok(fed.peak < fasted.peak - 0.003);
});

test('Ate places one meal at the first glass; No food sets every meal aside and Ate brings them back', () => {
  const st = fresh();
  G.insertDrink(st, 'beer', NOW - H, NOW);
  assert.deepEqual(st.session.meals.map(m => m.start), [NOW - H]);
  G.insertDrink(st, 'wine', NOW - 3 * H, NOW);
  assert.deepEqual(st.session.meals.map(m => m.start), [NOW - H]);
  G.addMeal(st, NOW - 10 * M, NOW);
  G.setAte(st, false, NOW);
  assert.equal(st.session.meals.length, 0);
  assert.equal(G.tonight(st).meal, false);
  G.setAte(st, true, NOW);
  assert.deepEqual(st.session.meals.map(m => m.start), [NOW - H, NOW - 10 * M]);
});

test('a meal logged before the first drink joins the night', () => {
  const st = fresh();
  st.prefs.meal = false;
  G.beginNight(st, NOW - H);
  G.addMeal(st, NOW - 40 * M, NOW);
  assert.equal(G.analyze(st, NOW).fed, true);
  G.addDrink(st, 'beer', NOW);
  assert.deepEqual(st.session.meals.map(m => m.start), [NOW - 40 * M]);
  assert.equal(st.prefs.meals, undefined);
  G.archive(st, G.analyze(st, NOW + 5 * H));
  assert.deepEqual(st.history[0].meals, [NOW - 40 * M]);
});

const mealsOf = st => G.mealList(st).map(m => m.start);

test('the guessed meal follows its glass, but stays put once the user moves it', () => {
  const st = fresh();
  const d = G.addDrink(st, 'beer', NOW);
  G.moveDrink(st, d.id, NOW - 2 * H, NOW);
  assert.deepEqual(mealsOf(st), [NOW - 2 * H]);
  G.moveMeal(st, st.session.meals[0].id, NOW - H, NOW);
  G.moveDrink(st, d.id, NOW - H, NOW);
  G.moveDrink(st, d.id, NOW - 3 * H, NOW);
  assert.deepEqual(mealsOf(st), [NOW - H]);
});

test('moving the first glass past the second leaves the guessed meal at whichever is now first', () => {
  const st = fresh();
  const d = G.addDrink(st, 'beer', NOW - 2 * H);
  G.addDrink(st, 'beer', NOW - H);
  G.moveDrink(st, d.id, NOW - 10 * M, NOW);
  assert.deepEqual(mealsOf(st), [NOW - H]);
});

test('a meal the user logged replaces the guess, wherever the first glass lands', () => {
  const st = fresh();
  G.addMeal(st, NOW, NOW);
  G.insertDrink(st, 'beer', NOW - 30 * M, NOW);
  assert.deepEqual(mealsOf(st), [NOW]);
});

test('removing the only glass keeps logged meals and drops the guess', () => {
  const st = fresh();
  G.removeDrink(st, G.addDrink(st, 'beer', NOW).id, NOW);
  assert.deepEqual(mealsOf(st), []);
  G.addMeal(st, NOW - H, NOW);
  G.removeDrink(st, G.addDrink(st, 'beer', NOW).id, NOW);
  assert.deepEqual(mealsOf(st), [NOW - H]);
  G.addDrink(st, 'beer', NOW + 5 * M);
  assert.deepEqual(mealsOf(st), [NOW - H]);
});

test('logging a meal keeps the night open, and a closed night’s meals never join the next', () => {
  const st = fresh();
  G.beginNight(st, NOW - 9 * H);
  assert.equal(G.nightOpen(st, NOW), false);
  G.addMeal(st, NOW, NOW);
  assert.equal(G.nightOpen(st, NOW), true);
  G.addDrink(st, 'beer', NOW + 24 * H);
  assert.deepEqual(mealsOf(st), [NOW + 24 * H]);
});

test('Ate before the first drink counts as fed now', () => {
  assert.equal(G.analyze(fresh(), NOW).fed, true);
});

test('a planned half shows half the rise it previews, and lasts until the first pour', () => {
  const st = fresh(), at = NOW + H;
  st.prefs.noPlan = true;
  const preview = G.analyze(st, NOW).whatIf(at, 'wine', 0.5), whole = G.analyze(st, NOW).whatIf(at, 'wine');
  assert.ok(preview.peak < whole.peak * 0.7);
  G.placeNext(st, 'wine', at, 0.5, NOW);
  const an = G.analyze(st, NOW);
  assert.deepEqual([an.state, an.plan, [...an.pl50]], ['wait', [at], [...preview.curve]]);
  assert.equal(G.nightOpen(st, NOW), true);
  G.addDrink(st, 'beer', NOW);
  assert.ok(!G.analyze(st, NOW).pin);
});

test('a placed round outlives edits further back, and the next glass takes it', () => {
  const st = fresh(), at = NOW + H;
  G.addDrink(st, 'beer', NOW - H);
  G.placeNext(st, 'beer', at, 2, NOW);
  const shot = G.insertDrink(st, 'shot', NOW - 2 * H, NOW);
  G.moveDrink(st, shot.id, NOW - 3 * H, NOW);
  G.removeDrink(st, shot.id, NOW);
  assert.deepEqual([G.analyze(st, NOW).pin, st.prefs.lastType], [{ at, portion: 2 }, 'beer']);
  G.removeDrink(st, st.session.drinks[0].id, NOW);
  assert.deepEqual([G.analyze(st, NOW).tNext, G.nightOpen(st, NOW)], [at, true]);
  G.addDrink(st, 'beer', NOW);
  assert.ok(!G.analyze(st, NOW).pin);
});

test('Ate always puts a meal back, and removing the last meal answers No food', () => {
  const st = fresh();
  G.addDrink(st, 'beer', NOW);
  const ate = () => [G.tonight(st).meal, G.analyze(st, NOW).fed];
  G.setAte(st, false, NOW); G.setAte(st, true, NOW);
  G.removeMeal(st, st.session.meals[0].id, NOW);
  assert.deepEqual(ate(), [false, false]);
  G.setAte(st, true, NOW);
  assert.deepEqual(ate(), [true, true]);
  const before = fresh();
  G.removeMeal(before, undefined, NOW);
  assert.equal(G.tonight(before).meal, false);
});

test('a night that lapses without a drink takes its meals and its placed round with it', () => {
  const st = fresh();
  G.addMeal(st, NOW, NOW);
  G.placeNext(st, 'beer', NOW + H, 1, NOW);
  G.rollover(st, NOW + 7 * H);
  assert.deepEqual(mealsOf(st), [NOW]);
  G.rollover(st, NOW + 24 * H);
  G.addMeal(st, NOW + 24 * H, NOW + 24 * H);
  assert.deepEqual(mealsOf(st), [NOW + 24 * H]);
});

test('a round placed before the first drink is notified, and an empty night is not', async () => {
  const st = fresh(), reg = phoneReg('android');
  await G.notify(reg, st, NOW);
  assert.equal(reg.shown.length, 0);
  G.placeNext(st, 'beer', NOW + H, 1, NOW);
  await G.notify(reg, st, NOW);
  assert.match(reg.shown[0].body, /^Next round at/);
});

test('the notification repeats the confirmed size for the same drink', async () => {
  const placed = () => { const st = nightOn(); G.placeNext(st, 'shot', NOW + 10 * M, 2.5, NOW); return st; };
  const st = placed(), reg = phoneReg('android');
  await G.notify(reg, st, NOW);
  assert.ok(reg.shown[0].actions.some(a => a.title === '+2½ Shot'));
  assert.equal(G.portion(G.pour(st, 'shot', NOW)), 2.5);
  assert.equal(G.portion(G.pour(st, 'shot', NOW + M)), 2.5);
  assert.equal(G.portion(G.pour(placed(), 'beer', NOW)), 1);
});

test('portions follow the most recent glass of each kind this night only', () => {
  const st = fresh();
  const first = G.pour(st, 'cocktail', NOW, 2);
  const beer = G.pour(st, 'beer', NOW + H);
  assert.equal(G.portion(beer), 1);
  assert.equal(G.nextPortion(st, 'cocktail', NOW + H), 2);
  const last = G.pour(st, 'cocktail', NOW + 2 * H);
  assert.equal(G.portion(last), 2);
  G.setPortion(st, first.id, 0.75);
  assert.equal(G.nextPortion(st, 'cocktail', NOW + 2 * H), 2);
  G.setPortion(st, last.id, 1);
  assert.equal(G.nextPortion(st, 'cocktail', NOW + 2 * H), 1);
  G.removeDrink(st, last.id, NOW + 2 * H);
  assert.equal(G.nextPortion(st, 'cocktail', NOW + 2 * H), 0.75);
  G.endNight(st, G.analyze(st, NOW + 2 * H));
  assert.equal(G.nextPortion(st, 'cocktail', NOW + 2 * H), 1);
});

test('the automatic forecast repeats the portion without adding anything to the log', async () => {
  const st = nightOn(), reg = phoneReg('android');
  const now = NOW + 3 * H;
  G.pour(st, 'cocktail', now - 2 * H, 0.5);
  const an = G.analyze(st, now);
  assert.equal(an.planPortion, 0.5);
  assert.ok(an.plan.length > 1);
  await G.notify(reg, st, now, an);
  assert.ok(reg.shown[0].actions.some(a => a.title === '+½ Cocktail'));
  assert.equal(reg.shown[0].data.portion, 0.5);
  const preview = an.whatIf(now + 15 * M, 'cocktail');
  G.placeNext(st, 'cocktail', now + 15 * M, 0.5, now);
  const pin = G.analyze(st, now);
  assert.deepEqual(pin.pl50, preview.curve);
  assert.deepEqual(pin.plan.slice(1), preview.plan);
  assert.equal(st.session.drinks.length, 2);
  assert.equal(G.portion(G.pour(st, 'cocktail', now + 15 * M, 1)), 1);
  assert.equal(G.nextPortion(st, 'cocktail', now + 15 * M), 1);
});

test('a double cocktail is modeled as twice the grams for all future servings', () => {
  const st = fresh();
  st.profile.buzzN = 6;
  st.profile.farN = 10;
  G.pour(st, 'cocktail', NOW - 3 * H, 2);
  const an = G.analyze(st, NOW);
  assert.equal(an.planPortion, 2);
  assert.ok(an.plan.length >= 2);
  const replay = structuredClone(st);
  replay.prefs.noPlan = true;
  for (const at of an.plan) G.pour(replay, 'cocktail', at, 2);
  const end = NOW + 4 * H;
  const logged = G.analyze(replay, end);
  assert.deepEqual(an.pl50.slice(0, 240), logged.p50.slice(logged.kNow - 240, logged.kNow));
});

test('an empty night survives until its late pin expires', () => {
  const st = fresh(), at = NOW + 9 * H;
  G.placeNext(st, 'wine', at, 2, NOW);
  G.rollover(st, NOW + 8 * H);
  assert.equal(G.analyze(st, at + M).pin?.at, at);
  G.rollover(st, at + 11 * M);
  assert.equal(G.due(st, at + 11 * M), 'night');
});

test('half beers replay at the forecast times even across long gaps', () => {
  const st = fresh();
  G.pour(st, 'beer', NOW - 31 * M, 0.5);
  const an = G.analyze(st, NOW);
  assert.ok(an.plan.length > 1);
  for (const at of an.plan) G.pour(st, 'beer', at);
  const logged = G.analyze(st, NOW + 6 * H);
  assert.deepEqual(an.pl50.slice(0, 360), logged.p50.slice(logged.kNow - 360, logged.kNow));
});

test('notification clicks honor the displayed size, including older pinned notifications', async () => {
  const handlers = {}, st = fresh(), now = Date.now();
  const self = { addEventListener: (name, fn) => { handlers[name] = fn; },
    Ganbei: { ...G, load: async () => st, save() {}, notify() {} } };
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../sw.js'), 'utf8'),
    { self, importScripts() {}, URL, location: 'https://example.org/' });
  async function press(data) {
    let done;
    handlers.notificationclick({ action: 'drink', notification: { data }, waitUntil(p) { done = p; } });
    await done;
    return st.session.drinks.at(-1);
  }
  G.placeNext(st, 'shot', now + 10 * M, 2.5, now);
  assert.equal(G.portion(await press({ at: now })), 2.5);
  st.session.drinks[0].start -= M;
  const d = await press({ at: now, type: 'wine', portion: 1.5 });
  assert.deepEqual([d.type, G.portion(d)], ['wine', 1.5]);
});

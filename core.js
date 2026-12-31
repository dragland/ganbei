// The page and the service worker (importScripts) both load this file, so it has no DOM and no modules.
(function (root) {
'use strict';

const MIN = 60000, HOUR = 60 * MIN;

// g is grams of ethanol (ml × ABV × 0.789); dur and slowest are minutes to finish one.
const DRINKS = {
  shot:     { label: 'Shot',     g: 13.9, dur: 1 },                 // 1.5 oz at 40%
  soju:     { label: 'Soju',     g: 35,   dur: 60, slowest: 180 },  // a 360 ml bottle of flavored soju at ~12.5%
  baijiu:   { label: 'Baijiu',   g: 8.2,  dur: 1 },                 // a 20 ml cup at 52%
  cocktail: { label: 'Cocktail', g: 19,   dur: 20 },                // ~2 oz of spirit
  beer:     { label: 'Beer',     g: 14,   dur: 30 },                // 12 oz at 5%
  wine:     { label: 'Wine',     g: 14.2, dur: 30 },                // 5 oz at 12%
};
const ORDER = ['beer', 'wine', 'cocktail', 'shot', 'baijiu', 'soju'];
// The bars in picker order; the first is the default.
const BARS = ['tiki', 'space', 'deco', 'noir'], bars = {};
const N_PARTICLES = 160;
const KM = 0.01;           // Michaelis-Menten constant, g/dL
const BASE_FORECAST = 6 * 60;
const PLAN_MIN = 3 * 60;   // minutes ahead the plan schedules rounds
const SOON = 20000;        // ms
const FED_MIN = 3 * 60;    // minutes after a meal that its effect is half gone

const DB = {
  open() {
    return this._p || (this._p = new Promise((res, rej) => {
      const r = indexedDB.open('ganbei', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  },
  async get(k) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const q = db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  },
  async setAll(entries) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite'), store = tx.objectStore('kv');
      for (const [k, v] of entries) store.put(v, k);
      tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error);
    });
  },
};

async function load() {
  const [profile, session, history, prefs] = await Promise.all(
    ['profile', 'session', 'history', 'prefs'].map(k => DB.get(k)));
  const st = {
    profile: profile || null,
    session: session || null,
    history: history || [],
    prefs: Object.assign({ lastType: 'beer', theme: BARS[0], meal: true, vibe: 'buzzed', pendingCheck: null }, prefs || {}),
  };
  // Another version may have stored a drink kind this one doesn't know.
  if (!DRINKS[st.prefs.lastType]) st.prefs.lastType = 'beer';
  if (st.session) { st.session.drinks = st.session.drinks.filter(d => DRINKS[d.type]); if (!st.session.drinks.length) st.session = null; }
  // Sessions stored before `meals` carry a `meal` flag: one meal, at the start.
  if (st.session && !st.session.meals) { const se = st.session; se.meals = se.meal ? [guess(se.start)] : []; delete se.meal; }
  // Sessions stored before `next` carry the placed round's time in `nextAt`.
  if (st.session?.nextAt) { st.session.next = { at: st.session.nextAt, portion: 1 }; delete st.session.nextAt; }
  return st;
}
let chan;
const channel = () => chan !== undefined ? chan : (chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ganbei') : null);
async function save(st) {
  await DB.setAll([['profile', st.profile], ['session', st.session], ['history', st.history], ['prefs', st.prefs]]);
  if (channel()) chan.postMessage('saved');
}
function onSaved(cb) { if (channel()) chan.onmessage = cb; }

function tbw(p) { // Watson et al. 1980, litres
  const m = 2.447 - 0.09516 * p.age + 0.1074 * p.heightCm + 0.3362 * p.weightKg;
  const f = -2.097 + 0.1069 * p.heightCm + 0.2466 * p.weightKg;
  return p.sex === 'f' ? f : p.sex === 'm' ? m : (m + f) / 2;
}

function baseParams(p, meal) {
  const beta = ({ rare: 0.015, weekly: 0.017, often: 0.020 }[p.freq] || 0.017) * (meal ? 1.2 : 1);
  return {
    vd: tbw(p) / 0.8 * 10,      // distribution volume in dL (blood is ~80% water)
    beta,                       // elimination, g/dL per hour
    ka: meal ? 1.8 : 5.0,       // absorption rate, per hour
    F: meal ? 0.88 : 0.95,      // fraction reaching blood
  };
}

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function particle(p, gv = 0, gb = 0, gk = 0, gf = 0) {
  const rates = b => ({
    ea: 1 - Math.exp(-b.ka * Math.exp(0.40 * gk) / 60),
    vmax: b.beta * Math.exp(0.20 * gb) * (1 + KM / 0.08),
    F: Math.min(1, Math.max(0.6, b.F + 0.05 * gf)),
  });
  const fast = baseParams(p, false);
  return { vd: fast.vd * Math.exp(0.10 * gv), fast: rates(fast), fed: rates(baseParams(p, true)) };
}

function particles(p, seed) {
  const rnd = mulberry32(seed), out = [particle(p)];
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  for (let i = 1; i < N_PARTICLES; i++) out.push(particle(p, g(), g(), g(), g()));
  return out;
}

// w is how fed the stomach is, from 0 (empty) to 1.
function rates(pt, w) {
  if (!(w > 0)) return pt.fast;
  if (w >= 1) return pt.fed;
  const a = pt.fed, b = pt.fast;
  return { ea: b.ea + w * (a.ea - b.ea), vmax: b.vmax + w * (a.vmax - b.vmax), F: b.F + w * (a.F - b.F) };
}

// How fed each minute from t0 is: 1 from a meal until 2½ h after, easing to 0 at 3½ h.
function fedWeights(meals, t0, n) {
  const fw = new Float32Array(n);
  for (const at of meals) {
    const m = (at - t0) / MIN, end = m + FED_MIN + 30;
    for (let i = Math.max(0, Math.floor(m)); i < Math.min(n, end); i++) fw[i] = Math.max(fw[i], Math.min(1, (end - i) / 60));
  }
  return fw;
}

// One minute of one particle swallowing g grams. s.S is grams in the gut, s.C is BAC.
function step(pt, r, s, g) {
  s.S += g;
  const ab = s.S * r.ea; s.S -= ab;
  s.C += r.F * ab / pt.vd;
  s.C = Math.max(0, s.C - r.vmax * s.C / (KM + s.C) / 60);
}

// inArr[i] is the grams swallowed during minute i, fw[i + off] how fed. run calls rec(i, C) after each minute.
function run(pt, inArr, from, to, S, C, rec, fw, off = 0) {
  const s = { S, C };
  for (let i = from; i < to; i++) { step(pt, rates(pt, fw[i + off]), s, inArr[i]); if (rec) rec(i, s.C); }
  return s;
}

const sipped = d => DRINKS[d.type].dur > 1;
const sipEnd = d => d.start + (d.dur || DRINKS[d.type].dur) * MIN;

const portion = d => d.portion || 1;
const grams = d => DRINKS[d.type].g * portion(d);

function placed(st, now) {
  const next = (st.session || st.prefs).next;
  return next && next.at > now - 10 * MIN ? next : null;
}

function nextPortion(st, type, now) {
  const next = placed(st, now);
  if (type === st.prefs.lastType && next) return portion(next);
  return st.session?.drinks.findLast(d => d.type === type)?.portion || 1;
}

function setPortion(st, id, value) {
  const d = st.session?.drinks.find(x => x.id === id);
  if (!d) return;
  if (value === 1) delete d.portion;
  else d.portion = value;
}

function drinkSpan(d) {
  const s = d.start;
  let e = d.end != null ? d.end : sipEnd(d);
  if (e - s < MIN) e = s + MIN;
  return { s, e, g: grams(d) };
}

function addGrams(arr, t0, s, e, g) {
  const a = Math.max(0, Math.floor((s - t0) / MIN)), b = Math.min(arr.length - 1, Math.floor((e - t0) / MIN));
  for (let i = a; i <= b; i++) {
    const ts = t0 + i * MIN, o = Math.min(ts + MIN, e) - Math.max(ts, s);
    if (o > 0) arr[i] += g * o / (e - s);
  }
}

function quantile(sorted, q) { return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]; }
// Insertion sort from the previous minute's order: neighbouring minutes barely reorder, so each costs about one pass.
// Array.sort per minute made dragging the plan drop frames on a phone.
function columnQuantiles(rows, len, qs) {
  const m = rows.length, ord = new Int32Array(m).map((_, j) => j), v = new Float64Array(m), out = qs.map(() => new Float32Array(len));
  for (let i = 0; i < len; i++) {
    for (let a = 0; a < m; a++) v[a] = rows[ord[a]][i];
    for (let a = 1; a < m; a++) {
      const x = v[a], o = ord[a]; let b = a - 1;
      while (b >= 0 && v[b] > x) { v[b + 1] = v[b]; ord[b + 1] = ord[b]; b--; }
      v[b + 1] = x; ord[b + 1] = o;
    }
    for (let k = 0; k < qs.length; k++) out[k][i] = quantile(v, qs[k]);
  }
  return out;
}

// Peak BAC from n standard drinks spaced over 2 hours after a meal, with average parameters.
function anchorPeak(p, n) {
  const pt = particle(p), len = 10 * 60, arr = new Float64Array(len);
  for (let k = 0; k < n; k++) {
    const s = n === 1 ? 0 : k * 120 / (n - 1) * MIN;
    addGrams(arr, 0, s, s + 15 * MIN, 14);
  }
  let peak = 0;
  run(pt, arr, 0, len, 0, 0, (i, C) => { if (C > peak) peak = C; }, new Float32Array(len).fill(1));
  return peak;
}

// BAC added by one standard drink, and standard drinks cleared per hour.
function personal(p, meal) {
  const b = baseParams(p, meal);
  return { perDrink: 14 * b.F / b.vd, clearPerHour: b.beta * b.vd / (14 * b.F) };
}

const deepCache = new Map();
function drinksDeep(p, bac) {
  const key = [p.sex, p.weightKg, p.heightCm, p.age, p.freq].join();
  let peaks = deepCache.get(key);
  if (!peaks) { peaks = [0]; deepCache.set(key, peaks); }
  if (!Number.isFinite(bac)) return NaN;
  if (bac <= 0) return 0;
  for (let n = 1; ; n++) {
    if (n === peaks.length) {
      const peak = anchorPeak(p, n);
      if (!Number.isFinite(peak) || peak <= peaks[n - 1]) return NaN;
      peaks.push(peak);
    }
    if (peaks[n] >= bac) return n - 1 + (bac - peaks[n - 1]) / (peaks[n] - peaks[n - 1]);
  }
}

function clampZone(z, top = 0.30) {
  const ceil = Math.min(top, Math.max(z.ceil, 0.013));
  const floor = Math.max(0.005, Math.min(z.floor, ceil - 0.008));
  return { floor, ceil };
}

function band(p, vibe) {
  const fs = p.feelScale || 1;
  const buzz = anchorPeak(p, p.buzzN) * fs;
  const far = Math.max(anchorPeak(p, p.farN) * fs, buzz + 0.015);
  const s = far - buzz;
  const [lo, hi] = { chill: [0, 0.22], buzzed: [0, 0.5], send: [0.3, 0.88] }[vibe] || [0, 0.5];
  const { floor, ceil } = clampZone({ floor: Math.max(0.008, vibe === 'chill' ? buzz * 0.8 : buzz + lo * s), ceil: buzz + hi * s }, Infinity);
  return { buzz, far, target: (floor + ceil) / 2, floor, ceil };
}

// Acute tolerance: a rising BAC feels stronger than a falling one, and the same BAC weaker as the night goes on.
function feelLevel(med, slope, hours, b) {
  const eff = med / (1 + 0.06 * hours) + 0.25 * Math.max(0, slope);
  const s = b.far - b.buzz;
  if (eff < 0.3 * b.buzz) return 'sober';
  if (eff < 0.8 * b.buzz) return 'warming up';
  if (eff < b.buzz + 0.45 * s) return 'buzzed';
  if (eff < b.far) return 'loose';
  return 'too far';
}

function activeDrink(se, now) {
  return (se && se.drinks.find(d => sipped(d) && d.end == null && now < sipEnd(d))) || null;
}

function startNight(st, start, now) {
  const z = st.prefs.zone;
  const meals = nightOpen(st, now) ? mealList(st) : [];
  if (st.prefs.meal && !meals.length) meals.push(guess(start));
  delete st.prefs.meals; delete st.prefs.uneaten; delete st.prefs.next;
  st.session = { id: now, seed: now % 2147483647, start, touched: now, meals, vibe: st.prefs.vibe,
    zone: z ? { floor: z.floor, ceil: z.ceil } : null, drinks: [], feels: [] };
}

function tidy(st, now) {
  const se = st.session;
  if (!se.drinks.length) {
    st.session = null;
    st.prefs.meals = se.meals.filter(m => !m.guess);
    if (se.next) st.prefs.next = se.next;
    if (se.next || st.prefs.meals.length) st.prefs.nightAt = now;
    return;
  }
  se.drinks.sort((a, b) => a.start - b.start);
  se.drinks.forEach((x, i) => {
    const nx = se.drinks[i + 1];
    if (nx && sipped(x) && (x.end == null || x.end > nx.start)) x.end = Math.min(nx.start, sipEnd(x));
  });
  se.start = se.drinks[0].start;
  se.touched = now;
}

function log(st, d, now) {
  const se = st.session;
  se.drinks.push(d);
  tidy(st, now);
  if (se.drinks.at(-1) === d) { delete se.next; st.prefs.lastType = d.type; }
  return d;
}

// dur, when given, is the minutes this glass is nursed instead of its usual time.
function addDrink(st, type, now, dur) {
  if (!st.session) startNight(st, now, now);
  finishActive(st, now);
  const d = { id: now + Math.random(), type, start: now };
  if (dur) d.dur = dur;
  return log(st, d, now);
}

function insertDrink(st, type, t, now) {
  if (!st.session) startNight(st, t, now);
  const d = { id: now + Math.random(), type, start: t };
  if (sipped(d) && sipEnd(d) <= now) d.end = sipEnd(d);
  return log(st, d, now);
}

function reopenBehind(se, d) { se.drinks.forEach(x => { if (x !== d && x.end === d.start) x.end = null; }); }

function moveDrink(st, id, t, now) {
  const se = st.session, d = se && se.drinks.find(x => x.id === id);
  if (!d) return null; // gone already, from another tab
  reopenBehind(se, d);
  if (d.end != null) { d.end += t - d.start; if (d.end > now) d.end = null; }
  const meal = se.meals.find(m => m.guess && m.start === d.start);
  if (meal) meal.start = Math.min(t, ...se.drinks.filter(x => x !== d && x.start >= d.start).map(x => x.start));
  d.start = t;
  tidy(st, now);
  return d;
}

function removeDrink(st, id, now) {
  const se = st.session, d = se && se.drinks.find(x => x.id === id);
  if (!d) return null;
  reopenBehind(se, d);
  se.drinks = se.drinks.filter(x => x !== d);
  tidy(st, now);
  return d;
}

function placeNext(st, type, at, portion, now) {
  (st.session || st.prefs).next = { at, portion };
  st.prefs.lastType = type;
  if (!st.session) st.prefs.nightAt = now;
}
const unplace = st => { delete (st.session || st.prefs).next; };

function finishActive(st, now) {
  const a = activeDrink(st.session, now);
  if (a) a.end = now;
  return a;
}

// A bottle the plan stretched out to fit is nursed for as long as the plan assumed.
function pour(st, type, now, size = nextPortion(st, type, now)) {
  const planned = DRINKS[type].slowest && type === st.prefs.lastType && size === nextPortion(st, type, now);
  const d = addDrink(st, type, now, planned && analyze(st, now).pourDur);
  setPortion(st, d.id, size);
  return d;
}

function tonight(st) {
  const se = st.session;
  return { meal: meals(st, 0).length > 0, vibe: se ? se.vibe : st.prefs.vibe, zone: se ? se.zone : st.prefs.zone };
}

const guess = start => ({ id: start, type: 'meal', start, guess: true });
const mealList = st => (st.session || st.prefs).meals ||= [];
// Before the first drink the guess isn't stored, so it has no id.
function meals(st, now) {
  const list = mealList(st);
  return !st.session && st.prefs.meal && !list.length ? [{ type: 'meal', start: now, guess: true }] : list;
}

function addMeal(st, t, now) {
  const m = { id: now + Math.random(), type: 'meal', start: t };
  mealList(st).push(m);
  if (st.session) st.session.touched = now; else st.prefs.nightAt = now;
  return m;
}

function moveMeal(st, id, t, now) {
  const m = mealList(st).find(x => x.id === id);
  if (!m) return null;
  m.start = t;
  delete m.guess;
  if (st.session) st.session.touched = now;
  return m;
}

function removeMeal(st, id, now) {
  const list = mealList(st), i = list.findIndex(x => x.id === id);
  if (i >= 0) list.splice(i, 1);
  if (!list.length) st.prefs.meal = false;
  if (st.session) st.session.touched = now;
}

function setAte(st, ate, now) {
  st.prefs.meal = ate;
  const se = st.session, home = se || st.prefs, list = mealList(st);
  if (se) se.touched = now;
  if (!ate && list.length) { home.uneaten = list; home.meals = []; }
  if (ate && !list.length) { home.meals = home.uneaten || (se ? [guess(se.start)] : []); delete home.uneaten; }
}

// Minutes between rounds so one drink of D raises BAC by at most .10 an hour (.08 with some flush, .065 with a lot).
function spacing(p, D) {
  const rise = p.flush === 'yes' ? 0.065 : p.flush === 'some' ? 0.08 : 0.10, b = baseParams(p, false);
  return Math.max(5, Math.round(D.g * b.F / b.vd / rise * 60));
}

function analyze(st, now) {
  const p = st.profile, se = st.session;
  const drinks = se ? se.drinks : [];
  const { vibe, zone: z } = tonight(st);
  const b = band(p, vibe);
  if (z) { Object.assign(b, clampZone(z)); b.target = (b.floor + b.ceil) / 2; }
  const empty = !drinks.length;

  const pts = particles(p, se ? se.seed : 1);
  const spans = drinks.map(drinkSpan);
  const t0 = Math.floor((empty ? now : Math.min(...spans.map(x => x.s))) / MIN) * MIN - 10 * MIN;
  const kNow = Math.max(1, Math.floor((now - t0) / MIN));
  const pin = placed(st, now);
  const forecastMinutes = at => Math.max(BASE_FORECAST, Math.ceil((at - now) / MIN) + PLAN_MIN);
  const horizon = forecastMinutes(pin?.at ?? now);
  const n = kNow + horizon;
  const fw = fedWeights(meals(st, now).map(m => m.start), t0, n);
  let settle = n; while (settle > kNow && !fw[settle - 1]) settle--;
  settle -= kNow; // minutes from now until no meal is slowing absorption
  const arr = new Float64Array(n);
  for (const x of spans) addGrams(arr, t0, x.s, x.e, x.g);

  const traj = pts.map(() => new Float32Array(n));
  const ends = [];
  const atNow = pts.map((pt, j) => {
    const record = (i, C) => { traj[j][i] = C; };
    const r = run(pt, arr, 0, kNow, 0, 0, record, fw);
    ends.push(run(pt, arr, kNow, n, r.S, r.C, record, fw));
    return r;
  });
  function forecast(rows, states, qs) {
    const parts = [columnQuantiles(rows, rows[0].length, qs)];
    const tail = pts.length - 1 - Math.round(0.9 * (pts.length - 1));
    while (states.filter((x, j) => x.C + x.S / pts[j].vd >= 0.002).length > tail) {
      const block = pts.map((pt, j) => {
        const a = new Float32Array(60);
        for (let i = 0; i < a.length; i++) {
          step(pt, pt.fast, states[j], 0);
          a[i] = states[j].C;
        }
        return a;
      });
      parts.push(columnQuantiles(block, 60, qs));
    }
    if (parts.length === 1) return parts[0];
    return qs.map((_, k) => {
      const out = new Float32Array(rows[0].length + 60 * (parts.length - 1));
      let offset = 0;
      for (const part of parts) { out.set(part[k], offset); offset += part[k].length; }
      return out;
    });
  }
  const [p10, p50, p90] = forecast(traj, ends, [0.1, 0.5, 0.9]);
  const med = p50[kNow - 1];
  const slope = (p50[kNow - 1] - p50[Math.max(0, kNow - 11)]) / (Math.min(10, kNow - 1) || 1) * 60;
  const hoursAt = i => { let k = i; while (k > 0 && p50[k - 1] >= 0.002) k--; return (i - k) / 60; };
  const hours = hoursAt(kNow);

  const fut = arr.slice(kNow); // grams per minute from now on
  const type = st.prefs.lastType, D = DRINKS[type];
  const active = activeDrink(se, now);

  function curves(inp, qs, extend = true) {
    const states = [];
    const tr = pts.map((pt, j) => {
      const a = new Float32Array(inp.length);
      states.push(run(pt, inp, 0, inp.length, atNow[j].S, atNow[j].C, (i, C) => { a[i] = C; }, fw, kNow));
      return a;
    });
    return extend ? forecast(tr, states, qs) : columnQuantiles(tr, inp.length, qs);
  }
  // Whether the 75th-percentile peak from minute fromMin on stays at or under lim, i.e. at most 40 of 160 particles
  // cross it. A particle that stops rising after the last pour, with its rates settled, has peaked.
  const allow = pts.length - 1 - Math.round(0.75 * (pts.length - 1));
  // Every particle's state before each minute up to until, valid for any input that matches inp before then.
  function prefix(inp, until) {
    const L = until + 1, S = new Float64Array(pts.length * L), Cs = new Float64Array(pts.length * L);
    for (let j = 0; j < pts.length; j++) {
      const pt = pts[j], x = { S: atNow[j].S, C: atNow[j].C };
      for (let i = 0; i < L; i++) {
        S[j * L + i] = x.S; Cs[j * L + i] = x.C;
        if (i === L - 1) break;
        step(pt, rates(pt, fw[kNow + i]), x, inp[i]);
      }
    }
    return { S, C: Cs, L };
  }
  function fitsUnder(inp, fromMin, lim, pre) {
    let last = inp.length - 1; while (last >= 0 && inp[last] === 0) last--;
    last = Math.max(last, Math.min(inp.length, settle));
    let over = 0;
    const i0 = pre && fromMin < pre.L ? fromMin : 0;
    for (let j = 0; j < pts.length; j++) {
      const pt = pts[j];
      const x = i0 ? { S: pre.S[j * pre.L + i0], C: pre.C[j * pre.L + i0] } : { S: atNow[j].S, C: atNow[j].C };
      let prev = i0 ? x.C : Infinity;
      for (let i = i0; i < inp.length; i++) {
        step(pt, rates(pt, fw[kNow + i]), x, inp[i]);
        if (i >= fromMin) {
          if (x.C > lim) { if (++over > allow) return false; break; }
          if (i > last && x.C <= prev) break;
        }
        prev = x.C;
      }
    }
    return true;
  }
  const withDrink = (inp, c, Dx, dur = Dx.dur) => { const o = inp.slice(); addGrams(o, now, now + c * MIN, now + (c + Math.max(1, dur)) * MIN, Dx.g); return o; };
  // The rest of the open glass by minute, and closeOpen: the input with it finished by minute c.
  const open = active && (() => {
    const sp = drinkSpan(active), own = new Float64Array(horizon); addGrams(own, now, sp.s, sp.e, sp.g);
    return { sp, own, left: own.reduce((a, g) => a + g, 0) };
  })();
  function closeOpen(inp, c) {
    const o = inp.map((g, i) => Math.max(0, g - open.own[i]));
    addGrams(o, now, now, now + Math.max(1, c) * MIN, open.left);
    return o;
  }
  function reaches(inp) {
    const [m] = curves(inp.subarray(0, PLAN_MIN), [0.5], false);
    for (let i = 0; i < PLAN_MIN; i++) if (m[i] >= b.target) return true;
    return false;
  }
  // Rounds of Dx. Unhurried, each waits for the last to be finished, and a drink with a slowest pace may be nursed longer
  // to fit. Hurried, rounds come as fast as spacing allows and each pour finishes the glass before it. pace hurries only
  // when unhurried never brings the median to the middle of the zone.
  function planner(Dx) {
    const quick = spacing(p, Dx), slow = Math.max(quick, Dx.dur);
    const paces = Dx.slowest ? [Dx.dur, (Dx.dur + Dx.slowest) / 2, Dx.slowest] : [Dx.dur];
    function earliestPour(inp, from, until, hurried, closes, previous) {
      const pre = from <= until && !closes && !previous ? prefix(inp, Math.min(until, horizon - 1)) : null;
      for (let c = from; c <= until; c += 2) {
        const cuts = previous && c < previous.c + Dx.dur;
        const base = cuts ? withDrink(previous.base, previous.c, Dx, c - previous.c)
          : closes && c < sipLeft ? closeOpen(inp, c) : inp;
        const ok = hurried ? [Dx.dur] : paces.filter(d => d === Dx.dur || c + d <= horizon - 60);
        if (ok.length > 1 && !fitsUnder(withDrink(base, c, Dx, ok[ok.length - 1]), c, b.ceil, pre)) continue;
        for (const dur of ok) {
          const o = withDrink(base, c, Dx, dur);
          if (fitsUnder(o, cuts ? previous.c : c, b.ceil, pre)) return { c, inp: o, dur, base };
        }
      }
      return null;
    }
    function plan(inp, from, firstUntil, hurried, closes = false, previous = null) {
      const times = []; let cur = inp, c = from, dur0 = null;
      while (c <= PLAN_MIN) {
        const r = earliestPour(cur, c, times.length ? PLAN_MIN : Math.max(PLAN_MIN, firstUntil), hurried, hurried && closes && !times.length, previous);
        if (!r) break;
        if (hurried && quick < Dx.dur) previous = r;
        if (!times.length) dur0 = r.dur;
        times.push(now + r.c * MIN); cur = r.inp; c = r.c + (hurried ? quick : Math.max(slow, r.dur));
      }
      return { times, inp: cur, dur0 };
    }
    const pace = make => {
      const easy = make(false);
      if (slow === quick || reaches(easy.inp)) return easy;
      const fast = make(true);
      return fast.times.length ? fast : easy;
    };
    return { quick, slow, plan, pace };
  }

  const planPortion = nextPortion(st, type, now);
  const sized = (drink, size) => ({ ...drink, g: drink.g * size });
  const round = sized(D, planPortion);
  const P = planner(round);
  let start = 0;
  if (!empty) { const lastD = drinks[drinks.length - 1]; start = Math.max(0, Math.ceil((lastD.start + spacing(p, { g: grams(lastD) }) * MIN - now) / MIN)); }
  const sipLeft = open ? Math.ceil((open.sp.e - now) / MIN) : 0;
  let plan;
  const noPlan = !!st.prefs.noPlan;
  function follow(Dx, base, c) {
    const inp = withDrink(base, c, Dx);
    if (noPlan) return { times: [], inp };
    const Q = planner(Dx);
    return Q.pace(h => Q.plan(inp, c + (h ? Q.quick : Q.slow), 0, h, false, h ? { base, c } : null));
  }
  if (pin) {
    const c = Math.max(0, Math.round((pin.at - now) / MIN)), rest = follow(round, fut, c);
    plan = { times: [pin.at, ...rest.times], inp: rest.inp, dur0: null };
  } else if (noPlan) plan = { times: [], inp: fut };
  else plan = P.pace(h => P.plan(fut, h ? start : Math.max(start, sipLeft), 4 * 60, h, true));
  const tNext = plan.times.length ? plan.times[0] : null;
  const [pl10, pl50, pl90] = curves(plan.inp, [0.1, 0.5, 0.9]);

  function whatIf(tPour, t = type, size = nextPortion(st, t, now)) {
    const Dx = sized(DRINKS[t] || D, size);
    const c = Math.max(0, Math.round((tPour - now) / MIN));
    const base = new Float64Array(forecastMinutes(tPour));
    base.set(fut.subarray(0, base.length));
    const one = withDrink(base, c, Dx);
    const [m1, h1] = curves(one, [0.5, 0.75]);
    let peak = 0, kPk = c, hi = 0, dip = Infinity;
    for (let i = 0; i < m1.length; i++) {
      if (i >= c) { if (m1[i] > peak) { peak = m1[i]; kPk = i; } hi = Math.max(hi, h1[i]); }
      else dip = Math.min(dip, m1[i]);
    }
    const re = follow(Dx, base, c);
    const [lo, curve, hi2] = curves(re.inp, [0.1, 0.5, 0.9]);
    return { curve, lo, hi: hi2, plan: re.times, peak, tPeak: now + kPk * MIN, peakHi: hi, dipBefore: dip };
  }

  let sip = null;
  if (open) {
    let finish = null;
    for (let x = 1; x <= 3 * 60; x += 2) {
      if (fitsUnder(closeOpen(fut, x), 0, b.ceil)) { finish = now + x * MIN; break; }
    }
    sip = { drink: active, defaultEnd: open.sp.e, finish, onPace: finish != null && finish <= open.sp.e + MIN };
  }

  let kPeak = kNow - 1;
  for (let i = kNow; i < p50.length; i++) if (p50[i] > p50[kPeak]) kPeak = i;
  let kLast = kNow - 1;
  while (kLast > 0 && p50[kLast] < 0.002) kLast--;

  let zoneMin = 0, overMin = 0, peak = 0;
  for (let i = 0; i < kNow; i++) {
    if (p50[i] >= b.floor && p50[i] <= b.ceil) zoneMin++;
    if (p50[i] > b.ceil) overMin++;
    if (p50[i] > peak) peak = p50[i];
  }

  const lastEnd = empty ? 0 : Math.max(...spans.map(x => x.e));
  const due = tNext != null && tNext <= now + SOON;
  let state;
  if (empty && !pin) state = 'ready';
  else if (!pin && med < 0.002 && now - lastEnd > 60 * MIN) state = 'done';
  else if (med > b.ceil) state = 'ease';
  else if (active && !due) state = 'sip';
  else if (p50[kPeak] > b.ceil + 0.002) state = 'ease';
  else if (noPlan && tNext == null) state = 'track';
  else if (tNext == null) state = p50[kPeak] >= b.floor ? 'coast' : 'smaller';
  else state = due ? 'go' : 'wait';

  return {
    empty, pin, planPortion, band: b, state, t0, kNow, p10, p50, p90, pl10, pl50, pl90, plan: plan.times, whatIf, med, slope,
    hoursAt, fed: fw[kNow] >= 0.5, feel: feelLevel(med, slope, hours, b), nightEnd: Math.min(now, Math.max(lastEnd, t0 + (kLast + 1) * MIN)),
    tNext, sip, active, zoneMin, overMin, peak, pourDur: plan.dur0 > D.dur ? plan.dur0 : null,
  };
}

function clampScale(p) { p.feelScale = Math.min(1.6, Math.max(0.6, p.feelScale || 1)); }

function recordFeel(st, kind, an, now) {
  const se = st.session;
  if (!se) return;
  se.feels.push({ t: now, kind, bac: an && an.med });
  if (se.zone) {
    const z = se.zone, w = (z.ceil - z.floor) / 2;
    const mid = kind === 'perfect' ? an.med : (z.floor + z.ceil) / 2 + (kind === 'meh' ? 0.003 : kind === 'too much' ? -0.003 : 0);
    se.zone = clampZone({ floor: +(mid - w).toFixed(3), ceil: +(mid + w).toFixed(3) });
    st.prefs.zone = { ...se.zone };
    return;
  }
  const p = st.profile, fs = p.feelScale || 1;
  if (kind === 'too much') p.feelScale = fs * 0.92;
  if (kind === 'meh') p.feelScale = fs * 1.06;
  if (kind === 'perfect' && an && an.med > 0.005) p.feelScale = fs * Math.min(1.1, Math.max(0.9, Math.sqrt(an.med / an.band.target)));
  clampScale(p);
}

function archive(st, an) {
  const se = st.session, end = an.nightEnd, kEnd = Math.min(an.kNow, Math.ceil((end - an.t0) / MIN));
  const sum = {
    id: se.id, start: se.start, end, meal: se.meals.length > 0, meals: se.meals.map(m => m.start), vibe: se.vibe,
    drinks: se.drinks.map(d => d.type), log: se.drinks.map(d => ({ type: d.type, start: d.start, portion: portion(d) })),
    bar: st.prefs.theme,
    curve: Array.from({ length: Math.ceil(kEnd / 5) }, (_, k) => +an.p50[k * 5].toFixed(4)),
    zoneBand: [an.band.floor, an.band.ceil],
    zoneMin: an.zoneMin, overMin: an.overMin, peak: an.peak,
    feels: se.feels, hangover: null, rating: null,
  };
  st.history.push(sum);
  st.prefs.pendingCheck = sum.id;
  resetTonight(st, null);
  st.session = null;
  return sum;
}

function removeNight(st, id) {
  st.history = st.history.filter(h => h.id !== id);
  if (st.prefs.pendingCheck === id) st.prefs.pendingCheck = null;
}

function nightOpen(st, now) {
  return !!st.session || !!placed(st, now) || (st.prefs.nightAt != null && now - st.prefs.nightAt < 8 * HOUR);
}

function resetTonight(st, nightAt) { delete st.prefs.noPlan; delete st.prefs.meals; delete st.prefs.uneaten; delete st.prefs.next; st.prefs.nightAt = nightAt; }
function beginNight(st, now) { resetTonight(st, now); }

function endNight(st, an) {
  if (st.session) return archive(st, an);
  resetTonight(st, null);
  return null;
}

// Returns what the app shows before the main screen: 'setup', 'checkin', 'night' or null.
function due(st, now) {
  if (!st.profile) return 'setup';
  if (nightOpen(st, now)) return null;
  const h = st.prefs.pendingCheck && st.history.find(x => x.id === st.prefs.pendingCheck);
  if (h && now - h.end >= 3 * HOUR) return 'checkin';
  return 'night';
}

function rollover(st, now) {
  const se = st.session;
  if (!se) {
    if (!nightOpen(st, now)) resetTonight(st, null);
    return null;
  }
  const touched = se.touched || Math.max(...se.drinks.map(d => d.start));
  if (now - touched < 3 * HOUR) return null;
  const an = analyze(st, now);
  return an.state === 'done' ? archive(st, an) : null;
}

function checkIn(st, id, hangover, rating) {
  const h = st.history.find(x => x.id === id);
  st.prefs.pendingCheck = null;
  if (!h || h.rating != null) return;
  h.hangover = hangover; h.rating = rating;
  if (hangover >= 4) { st.profile.feelScale = (st.profile.feelScale || 1) * 0.95; clampScale(st.profile); }
}

function hm(t) {
  const d = new Date(t);
  let h = d.getHours(); const m = d.getMinutes(), ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')}${ap}`;
}
const quarter = n => { const q = Math.round(n * 4) / 4, w = Math.floor(q); return `${w || (q % 1 ? '' : '0')}${['', '¼', '½', '¾'][(q - w) * 4]}`; };
function bac(x) { return x.toFixed(3).replace(/^0/, ''); }

function notifText(an) {
  const arrow = an.slope > 0.004 ? '↗' : an.slope < -0.004 ? '↘' : '→';
  const body = (() => {
    switch (an.state) {
    case 'wait': return `Next round at ${hm(an.tNext)}`;
    case 'go': return 'Next round: pour whenever · 干杯';
    case 'sip': return an.sip.onPace
      ? (an.tNext ? `Sipping · next round ${hm(an.tNext)}` : `Sipping · finish by ${hm(an.sip.defaultEnd)}`)
      : (an.sip.finish ? `Easy · make it last till ${hm(an.sip.finish)}` : 'Set it down for a bit');
    case 'ease': return an.tNext ? `Water till ${hm(an.tNext)}` : 'Ease off · water for a while';
    case 'coast': return 'You’re set for now';
    case 'smaller': return 'Next round: a smaller glass';
    case 'track': return 'No round placed';
  } })();
  // Android's collapsed shade and lock screen show the body, so the next round goes there.
  return body ? { title: `${an.feel} · BAC ~${bac(an.med)} ${arrow}`, body } : null;
}

// iOS ignores `tag` (https://bugs.webkit.org/show_bug.cgi?id=258922), so older notifications are closed by hand.
// WebKit refuses close() on one under 30 s old (https://github.com/WebKit/WebKit/pull/65495), so those are swept again after.
const CLOSE_AFTER = 31000;
let notifying = Promise.resolve(), lastAt = 0;
function notify(reg, st, now, an) {
  return notifying = notifying.then(() => showNotif(reg, st, now, an)).catch(e => console.warn('notify', e));
}
async function showNotif(reg, st, now, an) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const at = lastAt = Math.max(Date.now(), lastAt + 1);
  an = st.profile && (an || analyze(st, now));
  const txt = an && notifText(an);
  if (txt) {
    const actions = [];
    if (an.active) actions.push({ action: 'done', title: `Done with ${DRINKS[an.active.type].label.toLowerCase()}` });
    actions.push({ action: 'drink', title: `+${quarter(an.planPortion)} ${DRINKS[st.prefs.lastType].label}` });
    await reg.showNotification(txt.title, {
      body: txt.body, tag: 'ganbei', renotify: false, silent: true,
      icon: 'icon-192.png', badge: 'badge-96.png', actions, timestamp: now, data: { at, type: st.prefs.lastType, portion: an.planPortion },
    });
  }
  if (await closeOlder(reg, at)) setTimeout(() => closeOlder(reg, at).catch(e => console.warn('notify', e)), CLOSE_AFTER);
}
async function closeOlder(reg, at) {
  const older = (await reg.getNotifications()).filter(n => !(n.data && n.data.at >= at));
  older.forEach(n => n.close());
  return older.length > 0;
}

root.Ganbei = {
  MIN, SOON, DRINKS, ORDER, BARS, bars, PLAN_MIN, load, save, onSaved, analyze, tonight, portion, grams, setPortion, mealList, meals, addMeal, moveMeal, removeMeal, setAte, FED_MIN, pour, nextPortion, placed, addDrink, insertDrink, moveDrink, removeDrink, placeNext, unplace, finishActive,
  recordFeel, archive, removeNight, nightOpen, beginNight, endNight, due, rollover, checkIn, notify, notifText, band, clampZone, hm, bac, quarter, feelLevel, personal, drinksDeep,
};
})(typeof self !== 'undefined' ? self : this);

(function () {
'use strict';
const G = window.Ganbei, { MIN, DRINKS, ORDER } = G;
const $ = id => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const buzz = ms => navigator.vibrate && navigator.vibrate(ms);

// Stroked glyphs on a 24x24 grid with their feet at y=20. The strip draws them as SVG, the chart as Path2D.
const GLYPH = {
  beer: 'M7 5h8.5v15H7z M7 8.5h8.5 M15.5 9.2h1.6a1.8 1.8 0 0 1 1.8 1.8v3.2a1.8 1.8 0 0 1-1.8 1.8h-1.6',
  wine: 'M7 3h10c.4 5.6-1.8 9-5 9S6.6 8.6 7 3z M7.3 6.5h9.4 M12 12v8 M8.5 20h7',
  soju: 'M10.2 3h3.6v3l2.2 3.2V20H8V9.2L10.2 6V3z M8 12.5h8v4H8z',
  cocktail: 'M4.5 5h15L12 12.5 4.5 5z M7.5 8h9 M12 12.5V20 M8.5 20h7',
  shot: 'M7 6h10l-1.3 14H8.3L7 6z M7.7 12.5h8.6',
  baijiu: 'M7.5 10h9c0 3.6-2 6-4.5 6s-4.5-2.4-4.5-6z M10.2 16l-.5 4h4.6l-.5-4 M8 12.2h8',
  meal: 'M4 12h16c0 4.4-3.6 8-8 8s-8-3.6-8-8z M9.5 9c-.8-1.2.8-2.3 0-3.5 M14.5 9c-.8-1.2.8-2.3 0-3.5',
};
const svg = d => `<svg class="glyph" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const P2D = {}; for (const k in GLYPH) P2D[k] = new Path2D(GLYPH[k]);
const PAST = 2 * 60 * MIN, BACKFILL = 24 * 60 * MIN;

let st, an = null, reg = null, lastNotif = '', hits = [];
let explore = null, geo = null, dragging = false, exploreTimer = null, zoneDrag = null;
let place = null;
let note = null, feelTap = false, sheetAt = 0;
const SCROLL_H = 48; // Full touch target, including the space around the track.
let view = 0, pan = null, panAt = 0; // view: ms scrolled back from live
let cap = null, capLast = 0;
const CAP = { text: 'how’s it feel?', type: 60, hold: 7000, fade: 700, every: 10 * MIN };
const theme = () => st.prefs.theme;
// A bar file fills Ganbei.bars[id] with:
//   name, and the words go, done, coast, zone, vibes, and pre (optional, shown before a countdown);
//   emblem, the picker card's art inside an 80x56 SVG;
//   scenery(c, W, plotT, plotB, Y, band, col), drawn behind everything;
//   past(c, xn, plotT, plotB, fadeX, col), drawn under the drunk curve and clipped to it; fadeX already fades toward now;
//   rider(c, ghost, col, slope), the mark at the curve's tip, with the canvas already translated there;
//   voice(t, s, col), the canvas font for the chart's words, and voiceDy, which nudges the spoken prompt's baseline.
// col holds the bar's colours and fonts from its CSS, alpha(colour, a), and art(name) for its --art-<name> colours.
const BAR = () => G.bars[theme()] || G.bars[G.BARS[0]];
const persist = () => G.save(st);
const meals = () => st.session ? st.session.meals : st.prefs.meals || [];
const unpin = () => { if (st.session) st.session.nextAt = null; };
const pad = n => String(n).padStart(2, '0');
const whole = n => String(Math.round(n));
// Standard drinks to the nearest quarter: "2¾".
const quarter = n => { const q = Math.round(n * 4) / 4, w = Math.floor(q); return `${w || (q % 1 ? '' : '0')}${['', '¼', '½', '¾'][(q - w) * 4]}`; };
const tally = h => quarter((h.log || h.drinks.map(type => ({ type }))).reduce((s, d) => s + G.grams(d) / 14, 0));
const drinks = r => r === '1' ? 'drink' : 'drinks';
const range = (lo, hi, p = st.profile) => { const a = whole(G.drinksDeep(p, lo)), b = whole(G.drinksDeep(p, hi)); return a === b ? a : `${a}–${b}`; };

async function boot() {
  buildBars();
  st = await G.load();
  setTheme(st.prefs.theme, false);
  if ('serviceWorker' in navigator) {
    try {
      reg = await navigator.serviceWorker.register('sw.js');
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); // IndexedDB is evictable by default, and it holds the only copy
    } catch (e) { console.warn('sw', e); }
  }
  buildStrip();
  wire();
  window.wireTransfer({ getState: () => st, persist, setTheme, fillDrawer, refresh });
  $('restorePrefs').onclick = () => $('importPrefs').click();
  refresh();
  gate(true);
  setInterval(tick, 1000);
  setInterval(refresh, 20000);
  G.onSaved(async () => { await reload(); refresh(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    if (ob && ob.steps === NIGHT && ob.i === 0 && !$('onboard').hidden) $('onboard').hidden = true;
    await reload(); capLast = 0;
    if (reg && !(await reg.getNotifications()).length) lastNotif = '';
    refresh(); gate(true);
  });
  window.addEventListener('resize', () => { fitName(); draw(); });
  document.fonts.addEventListener('loadingdone', () => { fitName(); draw(); });
}

// An open flow keeps its unsaved answers in st until Start saves them, so nothing saves or reloads st while it is open.
async function reload() {
  if (!$('onboard').hidden) return;
  st = await G.load();
  if (st.prefs.theme !== document.documentElement.dataset.theme) setTheme(st.prefs.theme, false);
}

function refresh() {
  if (!st.profile) return;
  const now = Date.now();
  if (place || dragging || zoneDrag || pan) return;
  if (view && now - panAt > 30000) view = 0;
  if (G.rollover(st, now)) persist();
  an = G.analyze(st, now);
  explore = null;
  gate(false);
  render();
  draw();
  pushNotif(now);
}

function pushNotif(now) {
  if (!reg || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (!st.session) {
    if (lastNotif !== 'none') { lastNotif = 'none'; G.notify(reg, st, now, an); }
    return;
  }
  const t = G.notifText(an);
  const key = t ? t.title + t.body + st.prefs.lastType + (an.active ? 1 : 0) : 'none';
  if (key === lastNotif) return;
  lastNotif = key;
  G.notify(reg, st, now, an);
}

// The bar name shows whole or not at all. Reading a width forces a layout, so this measures only when an input to the fit has changed.
let fitKey = '';
function fitName() {
  const bn = $('barName'), key = [innerWidth, bn.textContent, $('tonightChip').textContent, document.documentElement.dataset.theme, document.fonts.size, document.fonts.status].join('|');
  if (key === fitKey) return;
  fitKey = key; bn.hidden = false;
  const text = document.createRange(); text.selectNodeContents(bn);
  bn.hidden = text.getBoundingClientRect().width > bn.getBoundingClientRect().width;
}

function render() {
  const bar = BAR(), t = G.tonight(st), zr = t.zone && range(t.zone.floor, t.zone.ceil);

  $('barName').textContent = bar.name;
  $$('.seg[data-name=vibe] button').forEach(b => {
    if (b.dataset.v === 'mine') { b.innerHTML = zr ? `${zr}<small>${drinks(zr)}</small>` : ''; return; }
    const vb = G.band(st.profile, b.dataset.v);
    b.innerHTML = `${bar.vibes[b.dataset.v]}<small>${range(vb.floor, vb.ceil)}</small>`;
  });
  $$('.seg[data-name=vibe] .mine').forEach(b => b.hidden = !t.zone);
  $$('.seg[data-name=meal]').forEach(s => markSeg(s, t.meal ? '1' : '0'));
  $$('.seg[data-name=vibe]').forEach(s => markSeg(s, t.zone ? 'mine' : t.vibe));

  $('tonightChip').textContent = G.nightOpen(st, Date.now()) ? `${t.meal ? 'Ate' : 'No food'} · ${zr ? `${zr} ${drinks(zr)}` : bar.vibes[t.vibe]}` : 'Start a night';
  $('forecastSummary').textContent = an.planned
    ? `${G.serving(an.planned)} · ${G.hm(an.tNext)}`
    : an.mode === 'none' ? 'None' : 'Auto';
  $('glassBtn').hidden = !an.active;
  fitName();

  $$('.drinkStrip button').forEach(b => b.classList.toggle('on', b.dataset.type === st.prefs.lastType));
  if (!$('drawer').hidden) fillDrawer();
  hero();
}

function feelDue() {
  const se = st.session; if (!se || !se.drinks.length) return false;
  const now = Date.now(), last = se.feels.length ? se.feels[se.feels.length - 1].t : 0;
  return now - se.drinks[0].start > 40 * MIN && now - last > 60 * MIN && an.med > 0.01;
}

const clock = t => G.hm(t).replace(/(am|pm)$/, '<small>$1</small>');
function countdown(ms) {
  const pre = BAR().pre || '';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 120) return `${pre}${Math.floor(s / 60)}:${pad(s % 60)}`;
  const m = Math.round(s / 60);
  if (m < 100) return `${pre}${m}<small>min</small>`;
  return `${pre}${Math.floor(m / 60)}<small>h</small> ${pad(m % 60)}<small>m</small>`;
}
const ago = t => { const m = Math.round((Date.now() - t) / MIN); return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)}h ${pad(m % 60)}m ago`; };

function hero() {
  if (!an) return;
  const now = Date.now(), bar = BAR(), b = an.band, s = an.state;
  let eyebrow = '', big = '', sub = '', tone = '';
  if (place && place.mode === 'plan' && explore) {
    eyebrow = 'Next round'; big = clock(place.t); sub = explore.text;
  } else if (place && place.on) {
    big = place.mode === 'now' ? 'Now' : clock(place.t);
    sub = place.an ? `${place.mode === 'now' ? '' : ago(place.t) + ' · '}puts you at ${G.bac(place.an.med)}` : '';
  } else if (place && place.moved) {
    big = 'When?';
  } else if (zoneDrag) {
    eyebrow = 'Your zone';
    big = `${range(b.floor, b.ceil)}<small> drinks deep</small>`;
    sub = b.ceil > b.far ? '<span class="bad">past your “too far”</span>' : `BAC ${G.bac(b.floor)}–${G.bac(b.ceil)}`;
  } else if (explore && explore.past) {
    eyebrow = 'Earlier'; big = clock(explore.t); sub = explore.text;
  } else if (explore) {
    eyebrow = 'Next round'; big = clock(explore.t); sub = explore.text;
  } else if (an.planned && s !== 'ease') {
    eyebrow = 'Planned'; big = clock(an.tNext); sub = G.serving(an.planned);
  } else if (s === 'ready') {
    eyebrow = 'Welcome to'; big = bar.name;
  } else if (s === 'wait') {
    eyebrow = 'Next round in'; big = countdown(an.tNext - now); sub = `at ${G.hm(an.tNext)}`;
  } else if (s === 'go') {
    eyebrow = 'Next round'; big = bar.go;
  } else if (s === 'sip') {
    if (an.sip.onPace) {
      eyebrow = an.tNext ? 'Sipping · next round' : 'Sipping · finish by';
      big = an.tNext ? countdown(an.tNext - now) : clock(an.sip.defaultEnd);
      if (an.tNext) sub = `at ${G.hm(an.tNext)}`;
    } else if (an.sip.finish) {
      eyebrow = 'Easy · make it last till'; big = clock(an.sip.finish);
    } else {
      eyebrow = 'Easy'; big = 'Set it down';
    }
  } else if (s === 'ease') {
    tone = 'bad';
    eyebrow = an.tNext ? 'Water till' : 'Ease off';
    big = an.tNext ? clock(an.tNext) : 'Water';
    sub = an.med > b.ceil ? 'you’re over your zone' : 'you’re heading over';
  } else if (s === 'coast') {
    big = bar.coast; sub = 'you’re set for now';
  } else if (s === 'smaller') {
    const t = st.prefs.lastType;
    eyebrow = 'Next round'; big = 'Smaller'; sub = `a whole ${t === 'soju' ? 'bottle' : DRINKS[t].label.toLowerCase()} would tip you over`;
  } else if (s === 'track') {
    eyebrow = 'Right now'; big = an.feel; sub = `about ${G.bac(an.med)}`;
  } else if (s === 'done') big = bar.done;
  if (note && now < note.until && !place && !explore && !zoneDrag && s !== 'ready') sub = note.text;
  document.body.dataset.state = place && place.moved ? 'placing' : an.state;
  $('stateEyebrow').textContent = eyebrow;
  $('stateEyebrow').className = 'eyebrow ' + tone;
  $('stateBig').innerHTML = big;
  $('stateBig').classList.toggle('word', !/\d/.test(big));
  $('stateSub').innerHTML = sub;
}
function tick() { if (an && !zoneDrag && !dragging && !place) { hero(); if (!cap && feelDue()) { if (Date.now() - capLast > CAP.every) ask(); else draw(); } } }

function speak(c, xr, yr, W, plotT, col) {
  const text = cap.text, el = Date.now() - cap.t, n = Math.min(text.length, Math.floor(el / CAP.type)), typing = n < text.length;
  const out = text.length * CAP.type + CAP.hold, a = el > out ? Math.max(0, 1 - (el - out) / CAP.fade) : 1;
  c.font = col.voice('600 15px', '500 12px');
  const full = c.measureText(text).width, tw = c.measureText(text.slice(0, n)).width;
  const x = Math.max(8, Math.min(xr - full / 2, W - 8 - full));
  let y = yr - 40;
  if (y < plotT + 10) y = yr + 30;
  y += BAR().voiceDy || 0;
  c.globalAlpha = a; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.strokeStyle = alpha(col.bg, 0.85); c.lineWidth = 4; c.strokeText(text.slice(0, n), x, y);
  c.fillStyle = col.ink; c.fillText(text.slice(0, n), x, y);
  if (typing || Math.floor(el / 500) % 2 === 0) c.fillRect(x + tw + 2, y - 6, 1.2, 12);
  c.textBaseline = 'alphabetic'; c.globalAlpha = 1;
  geo.caption = { x0: x - 12, x1: x + full + 12, y0: y - 18, y1: y + 18 };
}

function ask(text = CAP.text, still = feelDue) {
  if (explore || document.hidden) return;
  const mine = cap = { t: Date.now(), text, feel: text === CAP.text };
  if (mine.feel) capLast = mine.t;
  const end = text.length * CAP.type + CAP.hold + CAP.fade;
  const f = () => {
    if (cap !== mine) return;
    if (place || zoneDrag || dragging || explore || !still() || Date.now() - mine.t > end) { cap = null; draw(); return; }
    draw(); requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

function cssVar(n) { return getComputedStyle(document.body).getPropertyValue(n).trim(); }
function rgb(c) { const n = parseInt(c.length === 4 ? c.slice(1).replace(/./g, '$&$&') : c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function alpha(c, a) { return c.startsWith('#') ? `rgba(${rgb(c)},${a})` : c; }
function mix(a, b, t) {
  if (!a.startsWith('#') || !b.startsWith('#')) return a;
  const y = rgb(b);
  return `rgb(${rgb(a).map((v, i) => Math.round(v + (y[i] - v) * t))})`;
}


function draw() {
  const cv = $('chart'), dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight;
  hits = [];
  if (!W || !H || !an) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const col = {
    ink: cssVar('--ink'), muted: cssVar('--muted'), accent: cssVar('--accent'), zone: cssVar('--zone'),
    band: cssVar('--band'), ceil: cssVar('--ceil'), font: cssVar('--chart-font') || 'sans-serif', display: cssVar('--display-font'),
    bg: cssVar('--card-solid') || cssVar('--bg-solid') || '#000', r: Math.min(6, parseFloat(cssVar('--radius')) || 3),
    art: n => cssVar('--art-' + n), alpha,
  };
  col.zoneBg = mix(col.bg, col.zone, 0.13);
  const now = Date.now(), b = an.band;
  col.voice = (t, s) => BAR().voice(t, s, col);
  let x0 = now - PAST;
  const lastPlan = an.plan.length ? an.plan[an.plan.length - 1] : now;
  let x1 = Math.min(now + 4.5 * 60 * MIN, Math.max(now + 3 * 60 * MIN, lastPlan + 45 * MIN));
  const drunk = st.session ? st.session.drinks : [];
  const tS = drunk.length ? Math.min(...drunk.map(d => d.start)) - 15 * MIN : x0;
  if (x0 - tS <= 20 * MIN) x0 = Math.min(x0, tS);
  const back = Math.max(0, x0 - tS);
  view = Math.min(view, back);
  const scroll = back > 0 ? { tS, back, live0: x0, L: x1 - x0, total: x1 - tS } : null;
  x0 -= view; x1 -= view;
  const plotT = scroll ? SCROLL_H + 6 : 14, plotB = H - 44;
  const idx = t => Math.floor((t - an.t0) / MIN);
  let need = Math.max(b.ceil, b.far * 0.9);
  for (let t = x0; t <= x1; t += 5 * MIN) {
    const i = idx(t);
    if (i >= 0 && i < an.kNow) need = Math.max(need, an.p50[i]);
    else if (i >= an.kNow && i - an.kNow < an.pl90.length) need = Math.max(need, an.pl90[i - an.kNow]);
  }
  let ymax = [0.10, 0.15, 0.20, 0.30, 0.40].find(s => need * 1.08 <= s) || Math.ceil(need * 10.8) / 10;
  if (zoneDrag) ymax = zoneDrag.ymax;
  if (place && place.frame) ({ x0, x1, ymax } = place.frame);
  const X = t => (t - x0) / (x1 - x0) * W;
  const Y = v => plotT + (1 - v / ymax) * (plotB - plotT);
  const tx = i => an.t0 + (i + 1) * MIN;
  const iA = Math.max(0, idx(x0)), iB = Math.min(an.p50.length - 1, idx(x1)), iN = an.kNow - 1;
  const plates = { ceil: { x: W - 52, y: Y(b.ceil) - 9 }, floor: { x: W - 52, y: Y(b.floor) - 9 } };
  geo = { x0, x1, W, H, plotB, plotT, ymax, X, Y, idx, plates, scroll };

  BAR().scenery(c, W, plotT, plotB, Y, b, col);

  const yc = Y(b.ceil);
  c.fillStyle = alpha(col.zone, 0.13); c.fillRect(0, yc, W, Y(b.floor) - yc);
  c.strokeStyle = alpha(col.zone, 0.5); c.lineWidth = 1;
  [b.floor, b.ceil].forEach(v => { c.beginPath(); c.moveTo(0, Math.round(Y(v)) + .5); c.lineTo(W, Math.round(Y(v)) + .5); c.stroke(); });
  const zoneFont = cssVar('--zone-label') || '11px sans-serif', zoneLabel = `${BAR().zone} · ${range(b.floor, b.ceil)} drinks`;
  c.font = zoneFont;
  const labelBox = { x0: 6, x1: 14 + c.measureText(zoneLabel).width, y0: yc + 2, y1: yc + 20 };

  const fut = explore && !explore.past;
  const ahead = fut ? explore.res.curve : an.pl50;
  const lo = fut ? explore.res.lo : an.pl10, hi = fut ? explore.res.hi : an.pl90;
  const over = an.state === 'done' && !an.planned, next = over ? null : an.tNext;
  const rounds = fut ? [explore.t, ...explore.res.plan] : over ? [] : an.plan;
  {
    const had = st.session ? st.session.drinks.reduce((s, d) => s + G.grams(d) / 14, 0) : 0;
    const perDrinkMin = Math.round(60 / G.personal(st.profile, an.fed).clearPerHour / 5) * 5;
    const hold = `hold: a drink every ~${perDrinkMin >= 60 ? `${Math.floor(perDrinkMin / 60)}h${perDrinkMin % 60 ? ' ' + pad(perDrinkMin % 60) + 'm' : ''}` : perDrinkMin + ' min'}`;
    c.textAlign = 'left';
    let x = 10;
    if (view > 0 && !place) {
      const day = new Date(x0).toDateString() === new Date().toDateString() ? '' : new Date(x0).toLocaleDateString(undefined, { weekday: 'short' }) + ' ';
      c.fillStyle = col.ink; c.font = col.voice('600 16px', '600 12px');
      c.fillText(`${day}${G.hm(x0)}–${G.hm(x1)}`, x, plotT + 7);
      c.textAlign = 'right'; c.fillStyle = alpha(col.muted, 0.9); c.font = col.voice('500 14px', '500 11px');
      c.fillText(`now ${G.bac(an.med)}`, W - 6, plotT + 7);
    } else if (had) {
      c.fillStyle = col.ink; c.font = col.voice('600 16px', '600 12px');
      const s1 = `${quarter(had)} so far`; c.fillText(s1, x, plotT + 7); x += c.measureText(s1).width + 10;
    }
    if (!view && ['wait', 'go', 'sip', 'coast', 'smaller', 'track'].includes(an.state)) {
      c.fillStyle = alpha(col.muted, 0.9); c.font = col.voice('500 14px', '500 11px');
      c.fillText(hold, x, plotT + 7);
    }
  }
  const tA = k => an.t0 + (an.kNow + k + 1) * MIN;
  const kEnd = over && !fut ? -1 : Math.min(ahead.length - 1, Math.floor((x1 - an.t0) / MIN) - an.kNow);
  {
    c.save(); c.beginPath(); c.rect(0, plotT, W, plotB - plotT); c.clip();
    const dim = fut || place ? 0.55 : 1, xn0 = X(now);
    const hz = c.createLinearGradient(xn0, 0, xn0 + 28, 0);
    hz.addColorStop(0, alpha(col.band, 0)); hz.addColorStop(1, alpha(col.band, 0.035 * dim));
    c.fillStyle = hz; c.beginPath();
    for (let k = 0; k <= kEnd; k++) c.lineTo(X(tA(k)), Y(hi[k]));
    for (let k = kEnd; k >= 0; k--) c.lineTo(X(tA(k)), Y(lo[k]));
    c.closePath(); c.fill();
    const hl = c.createLinearGradient(xn0, 0, xn0 + 28, 0); hl.addColorStop(0, alpha(col.band, 0)); hl.addColorStop(1, alpha(col.band, 0.16 * dim));
    c.strokeStyle = hl; c.lineWidth = 0.6;
    [hi, lo].forEach(q => { c.beginPath(); for (let k = 0; k <= kEnd; k++) c.lineTo(X(tA(k)), Y(q[k])); c.stroke(); });
    c.restore();
  }

  if (iN > iA) {
    const xn = X(now);
    c.save();
    c.beginPath(); c.moveTo(X(tx(iA)), plotB);
    for (let i = iA; i <= iN; i++) c.lineTo(X(tx(i)), Y(an.p50[i]));
    c.lineTo(X(tx(iN)), plotB); c.closePath(); c.clip();
    const fadeX = c.createLinearGradient(xn - 36, 0, xn, 0);
    BAR().past(c, xn, plotT, plotB, fadeX, col);
    c.restore();
  }

  if (!an.empty && rounds.length) {
    c.strokeStyle = alpha(col.muted, 0.22); c.lineWidth = 1; c.setLineDash([2, 5]);
    c.beginPath();
    for (let i = iN; i <= iB; i++) { const ly = Y(an.p50[i]); c.lineTo(X(tx(i)), ly); if (ly > plotB - 2) break; }
    c.stroke(); c.setLineDash([]);
  }

  const markT = fut ? explore.t : (next && next > now + G.SOON ? next : null);
  if (markT) {
    c.strokeStyle = alpha(col.accent, fut ? 0.7 : 0.4); c.setLineDash(fut ? [] : [2, 3]); c.lineWidth = 1;
    c.beginPath(); c.moveTo(Math.round(X(markT)) + .5, plotT + 16); c.lineTo(Math.round(X(markT)) + .5, plotB); c.stroke(); c.setLineDash([]);
  }

  c.strokeStyle = col.ink; c.lineWidth = 2; c.lineJoin = 'round'; c.lineCap = 'round';
  c.beginPath(); for (let i = iA; i <= iN; i++) c.lineTo(X(tx(i)), Y(an.p50[i])); c.stroke();
  c.strokeStyle = fut ? col.accent : alpha(col.ink, 0.75); c.lineWidth = fut ? 1.75 : 1.5; c.setLineDash([0.5, 5]);
  c.beginPath();
  for (let k = 0; k <= kEnd; k++) if (X(tA(k)) >= X(now) + 16) c.lineTo(X(tA(k)), Y(ahead[k]));
  c.stroke(); c.setLineDash([]); c.lineCap = 'butt';

  c.font = zoneFont; c.textAlign = 'left'; c.lineJoin = 'round';
  c.strokeStyle = col.zoneBg; c.lineWidth = 4; c.strokeText(zoneLabel, 10, yc + 15);
  c.fillStyle = alpha(col.zone, 0.9); c.fillText(zoneLabel, 10, yc + 15);

  [['ceil', b.ceil], ['floor', b.floor]].forEach(([edge, v]) => {
    const p = plates[edge], on = zoneDrag && zoneDrag.edge === edge;
    c.fillStyle = on ? col.zone : (cssVar('--sheet-bg') || col.bg);
    c.strokeStyle = alpha(col.zone, 0.85); c.lineWidth = 1;
    c.beginPath(); c.roundRect(p.x + .5, p.y + .5, 40, 18, col.r); c.fill(); c.stroke();
    c.fillStyle = on ? col.bg : col.zone; c.font = `600 11px ${col.font}`; c.textAlign = 'center';
    c.fillText(G.bac(v), p.x + 20.5, p.y + 13);
  });

  c.strokeStyle = alpha(col.muted, 0.3); c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, plotB + .5); c.lineTo(W, plotB + .5); c.stroke();
  const marks = [];
  c.strokeStyle = alpha(col.muted, 0.4); c.lineWidth = 3; c.lineCap = 'round';
  meals().forEach(m => {
    const a = Math.max(x0, m.at), z = Math.min(x1, m.at + G.FED_MIN * MIN);
    if (a < z) { c.beginPath(); c.moveTo(X(a), plotB - 2); c.lineTo(X(z), plotB - 2); c.stroke(); }
    if (m.at >= x0 && m.at <= x1) marks.push({ x: X(m.at), type: 'meal', meal: m });
  });
  c.lineCap = 'butt';
  (st.session ? st.session.drinks : []).forEach(d => { if (d.start >= x0) marks.push({ x: X(d.start), type: d.type, d }); });
  rounds.forEach(t => { if (t <= x1) marks.push({ x: X(t), type: fut ? explore.type : (an.planned?.type || st.prefs.lastType), planned: true }); });
  const groups = [];
  marks.sort((a, z) => a.x - z.x).forEach(m => {
    const g = groups[groups.length - 1], placing = (m.d || m.meal)?.placing;
    if (g && !placing && !g.placing && g.planned === !!m.planned && g.type === m.type && m.x - g.items[g.items.length - 1].x < 18) { g.items.push(m); return; }
    if (g) m.x = Math.max(m.x, g.x + 18 + (g.items.length > 1 ? 14 : 0));
    groups.push({ x: m.x, planned: !!m.planned, type: m.type, placing, items: [m] });
  });
  groups.forEach(g => {
    const m = g.items[g.items.length - 1];
    c.save(); c.translate(g.x - 9, plotB + 5); c.scale(0.78, 0.78);
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = g.planned ? alpha(col.accent, 0.6) : g.placing ? col.accent : m.meal ? col.muted : col.ink; c.lineWidth = g.planned ? 1.4 : 1.5;
    c.fillStyle = col.bg; if (!g.planned) c.fill(P2D[m.type]); c.stroke(P2D[m.type]);
    c.restore();
    if (g.items.length > 1) { c.fillStyle = g.planned ? alpha(col.accent, 0.7) : col.muted; c.font = `10px ${col.font}`; c.textAlign = 'left'; c.fillText(`×${g.items.length}`, g.x + 7, plotB + 13); }
    // A stack's glyph opens its first item and its ×N count the later ones.
    g.items.forEach((it, k) => { if (it.d || it.meal) hits.push({ x: g.x + Math.min(k, 1) * 14 + Math.max(0, k - 1) * 6, y: plotB + 14, d: it.d, meal: it.meal }); });
  });
  c.fillStyle = col.muted; c.font = `11px ${col.font}`; c.textAlign = 'center';
  const h0 = new Date(x0); h0.setMinutes(0, 0, 0);
  for (let t = h0.getTime() + 60 * MIN; t < x1; t += 60 * MIN) {
    const x = X(t); if (x < 18 || x > W - 18) continue;
    c.fillText(G.hm(t).replace(':00', ''), x, H - 7);
  }
  if (place && place.on && place.t) {
    const xp = Math.round(X(place.t)) + .5, yp = Y(an.p50[Math.max(0, Math.min(an.p50.length - 1, idx(place.t)))]);
    c.strokeStyle = alpha(col.accent, 0.75); c.lineWidth = 1;
    c.beginPath(); c.moveTo(xp, yp); c.lineTo(xp, plotB); c.stroke();
    c.fillStyle = col.accent; c.beginPath(); c.arc(xp, yp, 3, 0, Math.PI * 2); c.fill();
  }
  const gAt = fut ? explore.t : next;
  if (gAt && gAt > now + G.SOON && Math.abs(X(gAt) - X(now)) > 28) {
    const gk = Math.max(0, Math.min(ahead.length - 1, Math.floor((gAt - an.t0) / MIN) - an.kNow));
    c.save(); c.translate(X(gAt), Y(ahead[gk])); BAR().rider(c, true, col, an.slope); c.restore();
  }
  const xr = X(now), yr = Y(an.med);
  geo.rider = { x: xr, y: yr - 8 };
  const ring = feelDue() && !place && !explore && !zoneDrag;
  if (ring) {
    const pulse = 0.25 + 0.2 * Math.sin(Date.now() / 450);
    c.strokeStyle = alpha(col.accent, pulse); c.lineWidth = 1.5;
    c.beginPath(); c.arc(xr, yr - 8, 22, 0, Math.PI * 2); c.stroke();
  }
  c.save(); c.translate(xr, yr); BAR().rider(c, false, col, an.slope); c.restore();
  geo.caption = null;
  const riderOn = xr <= W + 4;
  if (!an.empty && riderOn) {
    const tag = `${an.feel} · ${G.bac(an.med)}`;
    c.font = col.voice('600 15px', '500 12px');
    const gx = gAt && gAt > now + G.SOON ? X(gAt) : -1e9;
    const w = c.measureText(tag).width, gap = ring ? 28 : 16;
    let tx0 = xr + gap, ty = Math.max(plotT + 10, yr - 14);
    if (xr + gap + w + 14 > W - 58 || (gx > xr && gx - xr < w + 40)) {
      tx0 = xr - gap - w - 12;
      if (tx0 < 6) { tx0 = Math.max(6, Math.min(xr - w / 2, W - 64 - w)); ty = yr + 34; }
    }
    if (tx0 - 4 < labelBox.x1 && tx0 + w + 16 > labelBox.x0 && ty - 11 < labelBox.y1 && ty + 5 > labelBox.y0) ty = yr + 26;
    const paper = ty - 4 > Y(b.ceil) && ty - 4 < Y(b.floor) ? col.zoneBg : col.bg;
    c.textAlign = 'left'; c.lineJoin = 'round'; c.strokeStyle = paper; c.lineWidth = 4; c.strokeText(tag, tx0, ty);
    c.fillStyle = col.ink; c.fillText(tag, tx0, ty);
    const ax = tx0 + w + 8, ay = ty - 4, dir = an.slope > 0.004 ? -1 : an.slope < -0.004 ? 1 : 0;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(ax - 3, ay - dir * 3); c.lineTo(ax + 3, ay + dir * 3);
    c.moveTo(ax + 3, ay + dir * 3); c.lineTo(ax + 3 - (dir ? 0 : 2.5), ay + dir * 3 - (dir ? dir * 3 : 2.5));
    c.moveTo(ax + 3, ay + dir * 3); c.lineTo(ax + (dir ? 0 : 0.5), ay + dir * 3 + (dir ? 0 : 2.5));
    c.strokeStyle = paper; c.lineWidth = 4.5; c.stroke(); c.strokeStyle = col.ink; c.lineWidth = 1.1; c.stroke(); c.lineCap = 'butt';
  }
  if (cap && (!an.empty || !cap.feel) && riderOn) speak(c, xr, yr, W, plotT, col);
  if (explore && explore.past) {
    const i = Math.max(0, Math.min(an.p50.length - 1, idx(explore.t)));
    c.strokeStyle = alpha(col.ink, 0.45); c.lineWidth = 1;
    c.beginPath(); c.moveTo(Math.round(X(explore.t)) + .5, plotT); c.lineTo(Math.round(X(explore.t)) + .5, plotB); c.stroke();
    c.fillStyle = col.ink; c.beginPath(); c.arc(X(explore.t), Y(an.p50[i]), 3.5, 0, Math.PI * 2); c.fill();
  }
  if (scroll) {
    const y = SCROLL_H / 2, h = pan ? 6 : 3;
    const left = (scroll.back - view) / scroll.total * W;
    const width = scroll.L / scroll.total * W;
    c.clearRect(0, 0, W, SCROLL_H);
    c.fillStyle = alpha(col.muted, 0.25);
    c.beginPath(); c.roundRect(0, y - 0.5, W, 1, 0.5); c.fill();
    c.fillStyle = pan ? col.ink : alpha(col.muted, 0.85);
    c.beginPath(); c.roundRect(left, y - h / 2, width, h, h / 2); c.fill();
  }
}

function exploreAt(x, type) {
  if (!geo || !an) return;
  const now = Date.now(), b = an.band;
  let t = geo.x0 + Math.max(0, Math.min(1, x / geo.W)) * (geo.x1 - geo.x0);
  t = Math.round(t / MIN) * MIN;
  if (t <= now) {
    const i = Math.max(0, Math.min(an.p50.length - 1, geo.idx(t)));
    const v = an.p50[i], slope = (an.p50[i] - an.p50[Math.max(0, i - 10)]) * 6;
    const feel = G.feelLevel(v, slope, an.hoursAt(i), b);
    explore = { t, past: true, text: `${feel} · ${G.bac(v)}` };
  } else {
    t = Math.min(t, now + (G.PLAN_MIN - 1) * MIN);
    const res = an.whatIf(t, type || st.prefs.lastType, !!type || an.mode !== 'auto');
    let verdict;
    if (res.peak > b.ceil) verdict = '<span class="bad">goes over your zone</span>';
    else if (res.peakHi > b.ceil) verdict = '<span class="bad">might tip over</span>';
    else if (an.med >= b.floor && res.dipBefore < b.floor) verdict = '<span class="meh">you’d dip below first</span>';
    else if (res.peak < b.floor) verdict = '<span class="meh">won’t reach the zone</span>';
    else verdict = '<span class="good">rides the zone</span>';
    explore = { t, past: false, res, type: type || st.prefs.lastType, text: `${verdict} · peaks ${G.hm(res.tPeak)}` };
  }
}

function dragZone(y) {
  const g = geo, b = an.band;
  const v = g.ymax * (1 - (y - g.plotT) / (g.plotB - g.plotT));
  let z = { floor: b.floor, ceil: b.ceil };
  if (zoneDrag.edge === 'ceil') z.ceil = Math.max(z.floor + 0.008, v); else z.floor = Math.min(z.ceil - 0.008, v);
  z = G.clampZone({ floor: Math.round(z.floor * 1000) / 1000, ceil: Math.round(z.ceil * 1000) / 1000 });
  if (z.floor === b.floor && z.ceil === b.ceil) return;
  if (st.session) st.session.zone = z;
  st.prefs.zone = z;
  an = G.analyze(st, Date.now());
  render(); draw(); buzz(3);
}

function beginPlace(p) {
  clearTimeout(exploreTimer);
  place = Object.assign({ on: false, moved: false, t: null, an: null, frame: null, mode: null }, p);
}

function placeMove(cx, cy) {
  if (!place) return;
  const logged = place.drink || place.meal, meal = place.type === 'meal';
  // The first 10px decide: sideways scrolls the timeline for the rest of the gesture, upward lifts the glass.
  if (!logged && !place.moved) {
    const dx = cx - place.sx, up = place.sy - cy;
    if (!place.swipe && Math.hypot(dx, up) >= 10 && up <= Math.abs(dx)) place.swipe = true;
    if (place.swipe) {
      const s = geo.scroll;
      if (s) {
        view = Math.max(0, Math.min(s.back, place.view0 + dx / geo.W * s.L));
        panAt = Date.now(); draw();
      }
      return;
    }
  }
  const now = Date.now(), r = $('chart').getBoundingClientRect();
  if (!place.moved) {
    const lifted = logged ? Math.abs(cx - place.sx) >= 12 : place.sy - cy >= 14;
    if (!lifted) return;
    place.moved = true; buzz(10);
    place.frame = { x0: geo.x0, x1: geo.x1, ymax: geo.ymax };
    if (!logged) {
      const el = document.createElement('div'); el.className = 'dragGlyph'; el.innerHTML = svg(GLYPH[place.type]);
      document.body.appendChild(el); place.el = el;
      if (place.btn) place.btn.classList.add('lifted');
      $$('.drinkStrip button').forEach(b => b.classList.toggle('on', b.dataset.type === place.type));
    }
  }
  if (place.el) { place.el.style.left = `${Math.max(26, Math.min(innerWidth - 26, cx))}px`; place.el.style.top = `${cy}px`; }
  const f = place.frame;
  if (cx < r.left + 12 && f.x0 > now - BACKFILL) f.x0 -= 4 * MIN;
  if (cx > r.right - 12 && f.x1 < now + 5 * 60 * MIN) f.x1 += 4 * MIN;
  const toX = t => r.left + (t - f.x0) / (f.x1 - f.x0) * r.width;
  let t = f.x0 + Math.max(0, Math.min(1, (cx - r.left) / r.width)) * (f.x1 - f.x0);
  const back = !logged && (cy > r.bottom || cy < r.top + (geo.scroll ? SCROLL_H : 0) || cx < r.left || cx > r.right);
  let mode;
  if (back) mode = 'cancel';
  else if (Math.abs(cx - toX(now)) < 10 || ((logged || meal) && t > now)) { t = now; mode = 'now'; }
  else if (t > now) { mode = 'plan'; t = Math.min(now + (G.PLAN_MIN - 1) * MIN, Math.round(t / (5 * MIN)) * 5 * MIN); }
  else { mode = 'past'; t = Math.max(now - BACKFILL, Math.round(t / (5 * MIN)) * 5 * MIN); }
  if (place.el) place.el.classList.toggle('cancel', mode === 'cancel');
  if (mode === 'cancel') { place.on = false; place.mode = 'cancel'; place.t = null; place.an = null; explore = null; hero(); draw(); return; }
  if (t === place.t && mode === place.mode) return;
  if (mode !== place.mode) buzz(6);
  place.mode = mode; place.t = t;
  if (mode === 'plan') {
    place.on = false; place.an = null;
    exploreAt((t - geo.x0) / (geo.x1 - geo.x0) * geo.W, place.type);
    hero(); draw(); return;
  }
  explore = null; place.on = true;
  const copy = x => x && JSON.parse(JSON.stringify(x));
  const trial = { ...st, prefs: { ...st.prefs, meals: copy(st.prefs.meals), lastType: logged || meal ? st.prefs.lastType : place.type }, session: copy(st.session) };
  const it = place.drink ? G.moveDrink(trial, place.drink.id, t, now) : place.meal ? G.moveMeal(trial, place.meal.id, t, now)
    : meal ? G.addMeal(trial, t, now) : G.insertDrink(trial, place.type, t, now);
  if (it) it.placing = true;
  place.st = trial; place.an = G.analyze(trial, now);
  hero(); drawPreview();
}

function drawPreview() {
  const keepSt = st, keepAn = an;
  if (place && place.an) { st = place.st; an = place.an; }
  try { draw(); } finally { st = keepSt; an = keepAn; }
}

async function placeEnd(cancel) {
  const p = place; place = null;
  if (!p) return;
  if (p.el) p.el.remove();
  if (p.btn) p.btn.classList.remove('lifted');
  explore = null;
  const now = Date.now();
  const meal = p.type === 'meal';
  if (!p.moved && !cancel) {
    openDrinkSheet(p.meal ? { meal: true, id: p.meal.id, start: p.meal.at } : p.drink || { type: p.type, meal });
    refresh(); return;
  }
  if (cancel || p.t == null || p.mode === 'cancel') { refresh(); return; }
  if (p.mode === 'plan') {
    refresh(); openDrinkSheet({ planning: true, type: p.type, at: p.t }); return;
  }
  if (p.drink || meal) {
    if (p.drink) G.moveDrink(st, p.drink.id, p.t, now);
    else if (p.meal) G.moveMeal(st, p.meal.id, p.t, now);
    else G.addMeal(st, p.t, now);
    await persist(); refresh(); buzz(20); return;
  }
  openDrinkSheet({ type: p.type, start: p.mode === 'past' ? p.t : null });
}

function wireChart() {
  const cv = $('chart');
  const local = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  let px = null, py = null;
  const frame = () => {
    const x = px, y = py; px = py = null;
    if (zoneDrag) { if (y != null) dragZone(y); return; }
    if (x != null) { exploreAt(x); hero(); draw(); }
  };
  cv.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || place?.btn) return;
    // A touch can end without its pointerup reaching the canvas, so each one clears what the last left.
    feelTap = false; zoneDrag = null; dragging = false; pan = null; px = py = null;
    if (place) { if (place.el) place.el.remove(); if (place.btn) place.btn.classList.remove('lifted'); place = null; }
    const { x, y } = local(e);
    if (!geo) return;
    if (geo.scroll && y < SCROLL_H) {
      clearTimeout(exploreTimer);
      if (explore) { explore = null; hero(); }
      const s = geo.scroll, u = x / geo.W, at = s.live0 - view;
      if (u < (at - s.tS) / s.total || u > (at + s.L - s.tS) / s.total) view = Math.max(0, Math.min(s.back, s.live0 - (s.tS + u * s.total - s.L / 2)));
      pan = { x, view0: view }; cv.setPointerCapture(e.pointerId); buzz(6); draw(); return;
    }
    if (y > geo.plotB) {
      let best = null, bd = 24;
      hits.forEach(h => { const dd = Math.hypot(h.x - x, h.y - y); if (dd < bd) { bd = dd; best = h; } });
      if (best) { cv.setPointerCapture(e.pointerId); beginPlace({ type: best.d ? best.d.type : 'meal', drink: best.d, meal: best.meal, sx: e.clientX, sy: e.clientY }); return; }
    }
    const onCap = cap && cap.feel && geo.caption && x > geo.caption.x0 && x < geo.caption.x1 && y > geo.caption.y0 && y < geo.caption.y1;
    if (onCap || (geo.rider && !an.empty && Math.hypot(x - geo.rider.x, y - geo.rider.y) < 28)) { cv.setPointerCapture(e.pointerId); feelTap = { x: e.clientX, y: e.clientY }; return; } // opens on release, so this tap's click can't land on the sheet
    cv.setPointerCapture(e.pointerId);
    clearTimeout(exploreTimer);
    for (const edge of ['ceil', 'floor']) {
      const p = geo.plates[edge];
      if (x > p.x - 12 && y > p.y - 12 && y < p.y + 30) {
        zoneDrag = { edge, ymax: geo.ymax };
        buzz(8); hero(); draw(); return;
      }
    }
    dragging = true;
    buzz(6); px = x; requestAnimationFrame(frame);
  });
  cv.addEventListener('pointermove', e => {
    if (!e.isPrimary || place?.btn) return;
    if (feelTap) {
      if (Math.hypot(e.clientX - feelTap.x, e.clientY - feelTap.y) <= 12) return;
      feelTap = false; dragging = true;
    }
    if (place) { placeMove(e.clientX, e.clientY); return; }
    const p = local(e);
    if (pan) { const s = geo.scroll; view = Math.max(0, Math.min(s.back, pan.view0 - (p.x - pan.x) / geo.W * s.total)); draw(); return; }
    if (zoneDrag) { const first = py == null; py = p.y; if (first) requestAnimationFrame(frame); return; }
    if (!dragging) return;
    const first = px == null; px = p.x;
    if (first) requestAnimationFrame(frame);
  });
  const end = async e => {
    if (!e.isPrimary || place?.btn) return;
    if (pan) { pan = null; panAt = Date.now(); draw(); return; }
    if (feelTap) { feelTap = false; setTimeout(() => openSheet('feelSheet'), 30); return; }
    if (place) {
      const r = cv.getBoundingClientRect();
      await placeEnd(!!((place.drink || place.meal) && e && e.clientY < r.bottom - 46 - 60)); return;
    }
    if (zoneDrag) { zoneDrag = null; unpin(); await persist(); refresh(); return; }
    if (!dragging) return;
    dragging = false;
    exploreTimer = setTimeout(() => { if (!place) { explore = null; hero(); draw(); } }, 1200);
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', async e => { if (!e.isPrimary || place?.btn) return; feelTap = false; pan = null; if (place) return placeEnd(true); dragging = false; zoneDrag = null; refresh(); });
  cv.addEventListener('lostpointercapture', () => { feelTap = false; if (pan) { pan = null; panAt = Date.now(); draw(); } });
}

function askNotif() {
  if (typeof Notification !== 'undefined' && Notification.permission === 'default')
    Notification.requestPermission().then(() => { lastNotif = ''; refresh(); });
}

const SHEETS = ['drinkSheet', 'feelSheet', 'info', 'drawer'];
function openSheet(id) {
  closeSheets(); sheetAt = Date.now(); $('scrim').hidden = false; $(id).hidden = false;
  if (id === 'drawer') { fillDrawer(); requestAnimationFrame(() => $('drawer').classList.add('open')); }
}
function closeSheets() { $('scrim').hidden = true; SHEETS.forEach(i => $(i).hidden = true); $('drawer').classList.remove('open'); confirmEnd = false; showAll = false; armed = null; }

function buildStrip() {
  $('drinkStrip').innerHTML = [...ORDER.map(k => [k, DRINKS[k].label]), ['meal', 'Meal']].map(([k, label]) =>
    `<button data-type="${k}" aria-label="${label}">${svg(GLYPH[k])}<span>${label}</span></button>`).join('');
}

let sheetDrink = null, pressed = null;
function showDrinkTime(start, minutes) {
  sheetDrink.start = start;
  const when = new Date(start || Date.now());
  const today = when.toDateString() === new Date().toDateString();
  $('drinkClock').value = `${pad(when.getHours())}:${pad(when.getMinutes())}`;
  const date = when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  $('drinkDay').textContent = `${today ? 'Today' : 'Yesterday'} · ${date}`;
  $$('#timePresets button').forEach(b => b.classList.toggle('on', +b.dataset.ago === minutes));
  const { meal, type } = sheetDrink;
  $('drinkSheetTitle').textContent = `${meal ? 'Meal' : DRINKS[type].label} · ${start ? G.hm(start) : 'now'}`;
}

function showWhen(open) {
  $('drinkWhen').hidden = !open;
  $('earlier').hidden = open || !!sheetDrink.planning;
  $('earlier').textContent = sheetDrink.start || sheetDrink.id ? 'Change time' : 'Earlier';
}

// The draft is a copy, so the saved glass or meal changes only on Save or a portion tap.
function openDrinkSheet(d) {
  sheetDrink = { ...d }; pressed = null;
  showWhen(!!d.meal);
  if (d.planning) $('drinkSheetTitle').textContent = 'Future drinks';
  else showDrinkTime(d.start, d.start ? null : 0);
  $('forecastOptions').hidden = !d.planning;
  $('removeDrink').hidden = !d.id;
  if (!d.meal) {
    $('forecastType').value = d.type;
    $('forecastDelay').value = d.at ? Math.max(1, Math.round((d.at - Date.now()) / MIN)) : 30;
    markSeg($('forecastMode'), d.at ? 'one' : an.mode);
    $('portionScale').value = G.portion(d);
  }
  syncPortion();
  openSheet('drinkSheet');
}

function syncPortion() {
  const d = sheetDrink, mode = $('forecastMode').dataset.value;
  const timeOk = $('drinkClock').validity.valid;
  if (d.meal) {
    $('portionControls').hidden = true;
    $('saveDrink').disabled = !timeOk;
    $('saveDrink').textContent = d.id ? 'Save changes' : 'Add meal';
    return;
  }
  const custom = d.planning && mode === 'one';
  const type = d.planning ? $('forecastType').value : d.type;
  const size = Math.round($('portionScale').valueAsNumber * 100) / 100, valid = G.validPortion(size);
  const delay = $('forecastDelay').valueAsNumber;
  const timed = Number.isInteger(delay) && delay >= 1 && delay <= G.PLAN_MIN;
  $('forecastFields').hidden = !custom;
  $('portionControls').hidden = d.planning && !custom;
  $('forecastHint').textContent = {
    auto: `Rounds of ${DRINKS[st.prefs.lastType].label.toLowerCase()}, timed to keep you in your zone.`,
    one: 'One drink at a set time. Back to Auto once it comes due or you pour.',
    none: 'Only what you’ve logged. No rounds or countdowns.'
  }[mode];
  $('forecastTime').textContent = timed ? G.hm(Date.now() + delay * MIN) : '1–180 min';
  $$('#drinkSheet [data-portion]').forEach(b => b.classList.toggle('on', +b.dataset.portion === size));
  const n = quarter(size * DRINKS[type].g / 14);
  $('portionNote').textContent = `${G.serving({ type, portion: size })} · ${n} standard ${drinks(n)}`;
  $('saveDrink').disabled = d.planning ? custom && (!valid || !timed) : !valid || !timeOk;
  $('saveDrink').textContent = d.planning ? 'Save plan' : d.id ? 'Save changes' : 'Add drink';
}

function setTheme(t, save = true) {
  t = G.BARS.includes(t) ? t : G.BARS[0];
  st.prefs.theme = t;
  try { localStorage.setItem('ganbei-theme', t); } catch (e) {}
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = cssVar('--bg-solid');
  $$('.barCard, .miniBar').forEach(b => b.classList.toggle('on', b.dataset.theme === t));
  if (save) persist();
  fitKey = ''; if (an) { render(); draw(); }
}

function buildBars() {
  $('bars').innerHTML = G.BARS.map(t => `<button class="barCard" data-theme="${t}"><svg class="barArt" viewBox="0 0 80 56">${G.bars[t].emblem}</svg><b>${G.bars[t].name}</b></button>`).join('');
  $('miniBars').innerHTML = G.BARS.map(t => `<button class="miniBar" data-theme="${t}"><b>${G.bars[t].name}</b></button>`).join('');
}

function markSeg(seg, v) {
  seg.dataset.value = v;
  $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.v === String(v)));
}

async function setTonight(key, v) {
  if (key === 'vibe' && v === 'mine') return;
  unpin();
  if (key === 'meal') G.setAte(st, v === '1', Date.now());
  else {
    if (st.session) { st.session.zone = null; st.session.vibe = v; }
    st.prefs.zone = null; st.prefs.vibe = v;
  }
  if ($('onboard').hidden) await persist();
  refresh();
}

let confirmEnd = false, showAll = false, armed = null;
function fillDrawer() {
  $$('.miniBar').forEach(b => b.classList.toggle('on', b.dataset.theme === theme()));
  const eb = $('endNight');
  eb.textContent = confirmEnd ? 'Tap again to end' : 'End tonight';
  eb.hidden = !G.nightOpen(st, Date.now());

  const all = st.history.slice().reverse(), nights = showAll ? all : all.slice(0, 3);
  $('history').innerHTML = (all.length ? nights.map(h => {
    const d = new Date(h.start), day = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const pts = h.curve && h.curve.length > 1 ? h.curve : null, mx = pts ? Math.max(...pts, h.zoneBand ? h.zoneBand[1] : 0.05) : 1;
    const spark = pts ? `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none">${h.zoneBand ? `<rect x="0" y="${28 - h.zoneBand[1] / mx * 26}" width="100" height="${(h.zoneBand[1] - h.zoneBand[0]) / mx * 26}"/>` : ''}<polyline points="${pts.map((v, i) => `${(i / (pts.length - 1) * 100).toFixed(1)},${(28 - v / mx * 26).toFixed(1)}`).join(' ')}"/></svg>` : '<span class="spark"></span>';
    const hrs = Math.floor(h.zoneMin / 60), mins = h.zoneMin % 60;
    const rate = h.rating ? ['', 'meh', '', 'fine', '', 'great'][h.rating] : '';
    return `<div class="night" data-id="${h.id}"><div><b>${day}</b><small>${G.bars[h.bar] ? G.bars[h.bar].name : ''}</small></div>${spark}${armed === h.id ? '<button class="del">Delete</button>' : `<div class="nums"><b>${tally(h)}</b><small>${hrs ? hrs + 'h ' : ''}${mins}m in zone${rate ? ' · ' + rate : ''}</small></div>`}</div>`;
  }).join('') : '<p class="fine">None yet.</p>') + (all.length > 3 ? `<button class="more rowBtn">${showAll ? 'Fewer' : `All ${all.length} nights`}</button>` : '');

  const p = st.profile;
  markSeg($('drawer').querySelector('[data-name=p-sex]'), p.sex);
  markSeg($('drawer').querySelector('[data-name=p-freq]'), p.freq);
  markSeg($('drawer').querySelector('[data-name=p-flush]'), p.flush);
  const inches = p.ft * 12 + p.inch;
  const show = { inches: `${Math.floor(inches / 12)}′${inches % 12}″`, lb: `${p.lb} lb`, age: p.age, buzzN: p.buzzN, farN: p.farN };
  $$('#drawer .stepRow').forEach(r => r.querySelector('b').textContent = show[r.dataset.k]);

  const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  $('notifBtn').textContent = perm === 'granted' ? 'On' : perm === 'denied' ? 'Blocked' : 'Turn on';
  $('notifBtn').disabled = perm !== 'default';
  $('notifNote').textContent = perm === 'denied' ? 'Blocked. On Android: long-press the 干杯 icon › App info › Notifications.'
    : perm === 'unsupported' ? 'Not supported in this browser.' : 'Your next round, with a +1 button.';
}

async function editProfile(k, d) {
  const p = st.profile;
  if (k === 'inches') { const i = Math.max(54, Math.min(84, p.ft * 12 + p.inch + d)); p.ft = Math.floor(i / 12); p.inch = i % 12; p.heightCm = i * 2.54; }
  if (k === 'lb') { p.lb = Math.max(90, Math.min(350, p.lb + d)); p.weightKg = p.lb * 0.4536; }
  if (k === 'age') p.age = Math.max(21, Math.min(90, p.age + d));
  if (k === 'buzzN') { p.buzzN = Math.max(1, Math.min(29, p.buzzN + d)); if (p.farN <= p.buzzN) p.farN = p.buzzN + 1; }
  if (k === 'farN') { p.farN = Math.max(p.buzzN + 1, Math.min(30, p.farN + d)); }
  buzz(6); await persist(); refresh(); fillDrawer();
}

function fillInfo() {
  const me = G.personal(st.profile, an ? an.fed : G.tonight(st).meal), b = an ? an.band : G.band(st.profile, G.tonight(st).vibe);
  $('youDrink').textContent = `+${G.bac(me.perDrink)}`;
  $('youClear').textContent = me.clearPerHour.toFixed(1);
  $('youZone').textContent = range(b.floor, b.ceil);
}

function wire() {
  const strip = $('drinkStrip');
  strip.addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b || !e.isPrimary || e.button !== 0 || place || !geo) return;
    strip.setPointerCapture(e.pointerId);
    beginPlace({ pointer: e.pointerId, view0: view, type: b.dataset.type, sx: e.clientX, sy: e.clientY, btn: b });
  });
  const owns = e => place && place.pointer === e.pointerId;
  strip.addEventListener('pointermove', e => { if (owns(e)) placeMove(e.clientX, e.clientY); });
  strip.addEventListener('pointerup', e => {
    if (!owns(e)) return;
    placeMove(e.clientX, e.clientY);
    const tap = Math.hypot(e.clientX - place.sx, e.clientY - place.sy) < 10;
    placeEnd(place.swipe || (!place.moved && !tap));
  });
  for (const ev of ['pointercancel', 'lostpointercapture'])
    strip.addEventListener(ev, e => { if (owns(e)) placeEnd(true); });
  $('glassBtn').onclick = async () => { G.finishActive(st, Date.now()); buzz(15); await persist(); refresh(); };
  wireChart();

  $('scrim').onclick = () => { if (Date.now() - sheetAt > 400) closeSheets(); }; // the opening tap's click arrives after the sheet
  $('logoBtn').onclick = () => openSheet('drawer');
  $('tonightChip').onclick = () => G.nightOpen(st, Date.now()) ? openSheet('drawer') : startOnboard(NIGHT);
  $('infoBtn').onclick = () => { fillInfo(); openSheet('info'); };

  $$('.seg[data-name=meal], .seg[data-name=vibe]').forEach(seg => seg.addEventListener('click', e => {
    const v = e.target.closest('button')?.dataset.v; if (v == null) return;
    buzz(8); setTonight(seg.dataset.name, v);
  }));
  $$('.miniBar').forEach(b => b.onclick = () => { setTheme(b.dataset.theme); buzz(10); fillDrawer(); });
  $('endNight').onclick = async () => {
    if (!G.nightOpen(st, Date.now())) return;
    if (!confirmEnd) { confirmEnd = true; buzz(10); fillDrawer(); return; }
    confirmEnd = false;
    note = null; G.endNight(st, an); await persist(); closeSheets(); refresh();
  };
  $('history').addEventListener('click', async e => {
    if (e.target.closest('.more')) { showAll = !showAll; armed = null; fillDrawer(); return; }
    const row = e.target.closest('.night'); if (!row) return;
    const id = +row.dataset.id;
    if (e.target.closest('.del')) { G.removeNight(st, id); armed = null; buzz(12); await persist(); fillDrawer(); return; }
    armed = armed === id ? null : id; buzz(6); fillDrawer();
  });
  $$('#drawer .seg[data-name^=p-]').forEach(seg => seg.addEventListener('click', async e => {
    const v = e.target.closest('button')?.dataset.v; if (v == null) return;
    st.profile[seg.dataset.name.slice(2)] = v; buzz(6); await persist(); refresh(); fillDrawer();
  }));
  $$('#drawer .stepRow').forEach(r => r.addEventListener('click', e => {
    const d = +(e.target.closest('button')?.dataset.d || 0); if (d) editProfile(r.dataset.k, d);
  }));
  $('notifBtn').onclick = () => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
    Notification.requestPermission().then(() => { lastNotif = ''; refresh(); fillDrawer(); });
  };

  $('forecastType').innerHTML = ORDER.map(k => `<option value="${k}">${DRINKS[k].label}</option>`).join('');
  $('forecastBtn').onclick = () => openDrinkSheet({ planning: true, type: st.prefs.lastType, ...an.planned });
  $('portionScale').oninput = syncPortion;
  for (const id of ['forecastType', 'forecastDelay']) $(id).oninput = syncPortion;

  $('drinkClock').oninput = e => {
    if (!e.target.validity.valid) {
      $('drinkDay').textContent = 'Choose a time';
    } else {
      // Up to 15 min ahead is a clock read early, so now; any later is yesterday.
      const now = Date.now(), when = new Date(now);
      const [hour, minute] = e.target.value.split(':').map(Number);
      when.setHours(hour, minute, 0, 0);
      if (+when > now + 15 * MIN) when.setDate(when.getDate() - 1);
      showDrinkTime(Math.abs(+when - now) < 2 * MIN || +when > now ? null : +when, null);
    }
    syncPortion();
  };

  // Android can retarget the opening tap's synthetic click to a newly visible portion.
  $('drinkSheet').onpointerdown = e => { pressed = e.target; };
  $('drinkSheet').onpointercancel = () => { pressed = null; };
  $('drinkSheet').addEventListener('click', async e => {
    const intentional = !e.detail || pressed === e.target;
    pressed = null;
    if (!intentional || !sheetDrink) return;
    const se = st.session, d = sheetDrink, now = Date.now();
    if (e.target.id === 'earlier') {
      showWhen(true);
      if (!d.start) showDrinkTime(null, 0);
      return;
    }
    if (e.target.dataset.ago != null) {
      const minutes = +e.target.dataset.ago;
      showDrinkTime(minutes ? now - minutes * MIN : null, minutes);
      syncPortion(); return;
    }
    if (e.target.dataset.v) {
      markSeg($('forecastMode'), e.target.dataset.v); syncPortion(); return;
    }
    if (e.target.dataset.portion) {
      $('portionScale').value = e.target.dataset.portion;
      syncPortion();
      if (d.planning) return;
    }
    if (e.target.dataset.act === 'remove') {
      if (!d.id) return;
      const gone = d.meal ? G.removeMeal(st, d.id, now) : se && G.removeDrink(st, d.id, now);
      sheetDrink = null; closeSheets(); await persist(); refresh();
      if (gone && gone.type === 'soju') ask('glasses of soju? 3 = 1 shot', () => true);
      return;
    }
    if (e.target.id !== 'saveDrink' && !e.target.dataset.portion) return;
    if ($('saveDrink').disabled) return;
    const size = Math.round($('portionScale').valueAsNumber * 100) / 100;
    const { id, type, start } = d;
    sheetDrink = null;
    if (d.planning) {
      const mode = $('forecastMode').dataset.value;
      unpin();
      st.prefs.forecast = mode === 'one' ? {
        mode, type: $('forecastType').value, portion: size,
        at: now + $('forecastDelay').valueAsNumber * MIN,
      } : { mode };
      view = 0; explore = null;
    } else if (d.meal) {
      if (id) G.moveMeal(st, id, start || now, now); else G.addMeal(st, start || now, now);
    } else {
      let target = id;
      if (!id) {
        // A bottle stretched to fit the plan is a whole one, so a part pour is poured as it is.
        target = (start ? G.insertDrink(st, type, start, now) : size === 1 ? G.pour(st, type, now) : G.addDrink(st, type, now)).id;
        if (!start || st.session.drinks.at(-1).id === target) st.prefs.lastType = type;
        askNotif();
      } else if (se?.drinks.find(x => x.id === id)?.start !== start) {
        G.moveDrink(st, id, start || now, now);
      }
      G.setPortion(st, target, size);
    }
    if (!d.planning) { view = start ? Math.max(0, now - start - PAST + 30 * MIN) : 0; panAt = now; }
    buzz(15); await persist(); closeSheets(); refresh();
  });

  $('feelSheet').addEventListener('click', async e => {
    const k = e.target.closest('button')?.dataset.feel; if (!k) return;
    const before = an.band;
    G.recordFeel(st, k, an, Date.now());
    unpin(); closeSheets(); buzz(12); await persist();
    an = G.analyze(st, Date.now());
    const moved = an.band.target - before.target;
    const what = Math.abs(moved) < 0.0005 ? 'Zone held' : moved < 0 ? 'Zone lowered' : 'Zone raised';
    note = { text: `${what}${an.tNext ? ` · next round ${G.hm(an.tNext)}` : ''}`, until: Date.now() + 8000 };
    refresh();
  });

  $$('#checkin .seg').forEach(seg => seg.addEventListener('click', async e => {
    const v = e.target.closest('button')?.dataset.v; if (v == null) return;
    markSeg(seg, v); buzz(8);
    const val = n => +$('checkin').querySelector(`[data-name=${n}]`).dataset.value || null;
    if (val('rating') && val('hangover') && st.prefs.pendingCheck) {
      G.checkIn(st, st.prefs.pendingCheck, val('hangover'), val('rating'));
      await persist();
      setTimeout(() => { $('checkin').hidden = true; refresh(); gate(true); }, 350);
    }
  }));
  $('ciSkip').onclick = async () => { st.prefs.pendingCheck = null; $('checkin').hidden = true; await persist(); refresh(); gate(true); };

  wireOnboard();
}

const ITEM_H = 44;
function wheel(host, labels, index) {
  host.innerHTML = '';
  const list = document.createElement('div'); list.className = 'wheelList';
  labels.forEach((t, i) => {
    const d = document.createElement('div'); d.className = 'wheelItem'; d.textContent = t;
    d.onclick = () => list.scrollTo({ top: i * ITEM_H, behavior: 'smooth' });
    list.appendChild(d);
  });
  host.appendChild(list);
  let cur = -1;
  const mark = () => {
    const i = Math.max(0, Math.min(labels.length - 1, Math.round(list.scrollTop / ITEM_H)));
    if (i !== cur) { if (cur >= 0) buzz(4); cur = i; [...list.children].forEach((c, j) => c.classList.toggle('sel', j === i)); }
  };
  list.addEventListener('scroll', mark, { passive: true });
  list.scrollTop = index * ITEM_H; mark();
  return { get value() { return cur; } };
}

const HEIGHTS = []; for (let i = 54; i <= 84; i++) HEIGHTS.push(i); // inches
const WEIGHTS = []; for (let w = 90; w <= 350; w += 5) WEIGHTS.push(w);
const AGES = []; for (let a = 21; a <= 90; a++) AGES.push(a);
const BUILD = { m: { inches: 72, lb: 150, age: 30 }, f: { inches: 64, lb: 140, age: 30 }, x: { inches: 68, lb: 145, age: 30 } };
const FIRST = ['welcome', 'usual', 'body', 'done', 'tonight'], NIGHT = ['welcome', 'tonight'];
let ob = null, wheels = null;

function gate(resumed) {
  if (!$('onboard').hidden || !$('checkin').hidden) return;
  const d = G.due(st, Date.now());
  if (d === 'setup') startOnboard(FIRST);
  else if (d === 'checkin') showCheckIn();
  else if (d === 'night' && resumed) startOnboard(NIGHT);
}

function startOnboard(steps) {
  $('restorePrefs').hidden = steps !== FIRST;
  const p = st.profile || {};
  ob = {
    steps, i: 0, bar: steps === FIRST ? null : theme(),
    sex: p.sex, freq: p.freq || 'weekly', flush: p.flush || 'no',
    inches: p.ft != null ? p.ft * 12 + p.inch : 68,
    lb: p.lb || 145, age: p.age || 30, builtByHand: p.ft != null, buzzN: p.buzzN || 3, farN: p.farN || 6,
  };
  closeSheets();
  $('onboard').hidden = false;
  wheels = null;
  showStep();
}

function showStep() {
  const name = ob.steps[ob.i], step = $('onboard').querySelector(`[data-step=${name}]`);
  $$('#onboard .step').forEach(s => s.classList.toggle('on', s === step));
  const first = ob.steps === FIRST, close = !first && ob.i === 0;
  $('obProgress').style.width = `${ob.i / ob.steps.length * 100}%`;
  $('obBack').style.visibility = ob.i > 0 || close ? 'visible' : 'hidden';
  $('obBack').textContent = close ? '×' : '‹';
  $('obBack').setAttribute('aria-label', close ? 'Close' : 'Back');
  $('onboard').querySelector('.progress').style.visibility = ob.i > 0 ? 'visible' : 'hidden';
  if (name === 'welcome') {
    $('barQ').textContent = first ? 'Pick your bar' : 'Tonight’s bar';
    step.querySelector('.gh').hidden = !first;
    $$('.barCard').forEach(b => b.classList.toggle('on', b.dataset.theme === ob.bar));
    const nx = step.querySelector('.next');
    nx.disabled = !ob.bar; nx.textContent = ob.bar ? `Into ${G.bars[ob.bar].name}` : 'Pick a bar';
  }
  if (name === 'body') {
    markSeg(step.querySelector('[data-name=sex]'), ob.sex);
    step.querySelector('.next').disabled = !ob.sex;
    step.querySelector('.wheels').hidden = !ob.sex;
    if (!wheels && ob.sex) wheels = {
      h: wheel($('wHeight'), HEIGHTS.map(i => `${Math.floor(i / 12)}′${i % 12}″`), Math.max(0, HEIGHTS.indexOf(ob.inches))),
      w: wheel($('wWeight'), WEIGHTS.map(String), Math.max(0, WEIGHTS.indexOf(Math.round(ob.lb / 5) * 5))),
      a: wheel($('wAge'), AGES.map(String), Math.max(0, AGES.indexOf(ob.age))),
    };
  }
  if (name === 'usual') { ['freq', 'flush'].forEach(k => markSeg(step.querySelector(`.seg[data-name=${k}]`), ob[k])); renderCounters(); }
  if (name === 'done') renderZone();
  if (name === 'tonight') {
    if (first) st.profile = Object.assign(st.profile || {}, draftProfile());
    refresh();
  }
}

function readWheels() {
  if (!wheels) return;
  ob.inches = HEIGHTS[wheels.h.value]; ob.lb = WEIGHTS[wheels.w.value]; ob.age = AGES[wheels.a.value];
}

function go(d) {
  if (ob.steps[ob.i] === 'body') readWheels();
  ob.i = Math.max(0, Math.min(ob.steps.length - 1, ob.i + d));
  showStep();
}

function renderCounters() {
  $$('#onboard .counter').forEach(c => c.querySelector('b').textContent = ob[c.dataset.name]);
  const glasses = n => Array.from({ length: n }, () => svg(GLYPH.shot)).join('');
  $('buzzGlasses').innerHTML = glasses(ob.buzzN);
  $('farGlasses').innerHTML = glasses(ob.farN);
}

function draftProfile() {
  return {
    sex: ob.sex, freq: ob.freq, flush: ob.flush, age: ob.age,
    weightKg: ob.lb * 0.4536, heightCm: ob.inches * 2.54,
    lb: ob.lb, ft: Math.floor(ob.inches / 12), inch: ob.inches % 12,
    buzzN: ob.buzzN, farN: ob.farN,
  };
}

function renderZone() {
  const p = Object.assign({}, st.profile || {}, draftProfile());
  const b = G.band(p, 'buzzed');
  $('zoneSummary').textContent = `${range(b.floor, b.ceil, p)} drinks deep`;
  $('zoneText').textContent = `BAC ${G.bac(b.floor)}–${G.bac(b.ceil)}`;
  $('flushNote').hidden = ob.flush === 'no';
}

function wireOnboard() {
  $('obBack').onclick = async () => {
    if (ob.i > 0) return go(-1);
    $('onboard').hidden = true;
    await reload(); refresh();
  };
  $$('.barCard').forEach(b => b.addEventListener('click', () => {
    ob.bar = b.dataset.theme; setTheme(ob.bar, false); buzz(10); showStep();
  }));
  $$('#onboard .next').forEach(b => b.onclick = () => go(1));
  $$('#onboard .seg:not([data-name=meal]):not([data-name=vibe])').forEach(seg => seg.addEventListener('click', e => {
    const v = e.target.closest('button')?.dataset.v; if (v == null) return;
    ob[seg.dataset.name] = v; markSeg(seg, v); buzz(8);
    if (seg.dataset.name === 'sex') {
      if (!ob.builtByHand) { Object.assign(ob, BUILD[v]); wheels = null; }
      showStep();
    }
  }));
  ['pointerdown', 'wheel'].forEach(ev => $$('#onboard .wheels').forEach(w => w.addEventListener(ev, () => { ob.builtByHand = true; })));
  $$('#onboard .counter').forEach(c => c.addEventListener('click', e => {
    const d = +(e.target.closest('button')?.dataset.d || 0); if (!d) return;
    const k = c.dataset.name;
    ob[k] = Math.max(1, Math.min(k === 'farN' ? 30 : 29, ob[k] + d));
    if (ob.farN <= ob.buzzN) ob.farN = ob.buzzN + 1;
    buzz(8); renderCounters();
  }));
  $$('#onboard .finish').forEach(b => b.onclick = async () => {
    if (ob.steps === FIRST) st.profile = Object.assign(st.profile || {}, draftProfile());
    setTheme(ob.bar, false);
    G.beginNight(st, Date.now());
    $('onboard').hidden = true;
    buzz(15); await persist(); refresh();
  });
}

function dur(min) { const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h ${pad(m)}m` : `${m}m`; }
function showCheckIn() {
  const h = st.history.find(x => x.id === st.prefs.pendingCheck);
  const n = tally(h);
  $('ciSummary').innerHTML = `${n} drink${n === '1' ? '' : 's'} · peak ${G.bac(h.peak)}<br>${dur(h.zoneMin)} in the zone`;
  $$('#checkin .seg').forEach(s => { s.dataset.value = ''; $$('button', s).forEach(b => b.classList.remove('on')); });
  $('checkin').hidden = false;
}

boot();
})();

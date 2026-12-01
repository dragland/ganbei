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
};
const svg = d => `<svg class="glyph" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const P2D = {}; for (const k in GLYPH) P2D[k] = new Path2D(GLYPH[k]);
const ROCKET_HULL = new Path2D('M0 -17c4.5 3.6 6.4 9.6 5.4 16.5H-5.4C-6.4 -7.4 -4.5 -13.4 0 -17z M-5 -4l-4.5 6.5H-5 M5 -4l4.5 6.5H5');
const ROCKET = new Path2D(ROCKET_HULL); ROCKET.addPath(new Path2D('M0 -10.8a2.3 2.3 0 1 0 .01 0z'));
const SKULL = 'M0 -23C5.2 -23 8.4 -19.3 8.4 -14.2C8.4 -11.6 7.8 -9.8 7.1 -8.3L6.9 -5.9Q4.6 -5 3.9 -3.5L3.5 .5H-3.5L-3.9 -3.5Q-4.6 -5 -6.9 -5.9L-7.1 -8.3C-7.8 -9.8 -8.4 -11.6 -8.4 -14.2C-8.4 -19.3 -5.2 -23 0 -23z', SKULL_HEAD = new Path2D(SKULL), SKULL_FACE = new Path2D(SKULL + 'M1.3 -11.4Q1.4 -14.2 4 -14.4Q6.6 -14.3 6.6 -11.6Q6.5 -8.6 4.1 -8.6Q1.4 -8.8 1.3 -11.4zM-1.3 -11.4Q-1.4 -14.2 -4 -14.4Q-6.6 -14.3 -6.6 -11.6Q-6.5 -8.6 -4.1 -8.6Q-1.4 -8.8 -1.3 -11.4zM0 -8.6L1 -5.6Q0 -5.1 -1 -5.6z'), SKULL_TEETH = new Path2D('M-1.75 -2.7V.5M0 -3V.5M1.75 -2.7V.5');
const OUTRIGGER = new Path2D('M-14 5.5q14 5 28 0 M0 4.5V-20 M0 -20Q12.5 -9 11 2H0z M-13 11h10');
const DAISY = new Path2D('M-4.3 2.6L-11 3.2L-14.3 -0.6L-9.4 -1.8zM-2.6 .4L-8.4 -3.1L-8.8 -8.1L-4.2 -6.2zM0 -.5L-2.6 -6.7L0 -11L2.6 -6.7zM2.6 .4L4.2 -6.2L8.8 -8.1L8.4 -3.1zM4.3 2.6L9.4 -1.8L14.3 -.6L11 3.2zM-3 4a3 3 0 0 1 6 0zM0 4v8');
const FANPALM = new Path2D('M0 12L19.7 -3.4L13.9 -3.7L13 -9.4L7.5 -7.6L4.5 -12.6L0 -9L-4.5 -12.6L-7.5 -7.6L-13 -9.4L-13.9 -3.7L-19.7 -3.4zM2.5 5.5L7.5 -7.6M0 5L0 -9M-2.5 5.5L-7.5 -7.6M0 12v5');

const BARS = {
  tiki: { name: 'Night Orchid', go: 'Ganbei!', done: 'Ashore', coast: 'Drift', zone: 'the zone',
    vibes: { chill: 'Calm seas', buzzed: 'Trade winds', send: 'Full sail' } },
  space: { name: 'Saturn Lounge', pre: 'T−', go: 'Go', done: 'Landed', coast: 'Coast', zone: 'zone',
    vibes: { chill: 'Low orbit', buzzed: 'Transit', send: 'Full burn' } },
  deco: { name: 'Emerald Daisy', go: 'Chin-chin', done: 'Goodnight', coast: 'Interlude', zone: 'the zone',
    vibes: { chill: 'Waltz', buzzed: 'Foxtrot', send: 'Charleston' } },
  noir: { name: 'Café L’Inferno', go: 'Encore', done: 'Daybreak', coast: 'Linger', zone: 'the zone',
    vibes: { chill: 'Nightcap', buzzed: 'After dark', send: 'Till dawn' } },
};
const THEMES = Object.keys(BARS);
const PAST = 2 * 60 * MIN;

let st, an = null, reg = null, lastNotif = '', hits = [];
let explore = null, geo = null, dragging = false, exploreTimer = null, zoneDrag = null;
let place = null;
let note = null, feelTap = false, sheetAt = 0;
let view = 0, pan = null, panAt = 0; // view: ms scrolled back from live
let cap = null, capLast = 0;
const CAP = { text: 'how’s it feel?', type: 60, hold: 7000, fade: 700, every: 10 * MIN };
const theme = () => st.prefs.theme;
const BAR = () => BARS[theme()] || BARS.tiki;
const LOOK = () => LOOKS[theme()] || LOOKS.tiki;
const persist = () => G.save(st);
const unpin = () => { if (st.session) st.session.nextAt = null; };
const pad = n => String(n).padStart(2, '0');
const whole = n => String(Math.round(n));
const half = n => { const r = Math.round(n * 2) / 2; return r % 1 ? `${Math.floor(r) || ''}½` : String(r); };
const std = type => DRINKS[type].g / 14;
const tally = types => half(types.reduce((s, t) => s + std(t), 0));
const drinks = r => r === '1' ? '1 drink' : `${r} drinks`;
const range = (lo, hi, p = st.profile) => { const a = whole(G.drinksDeep(p, lo)), b = whole(G.drinksDeep(p, hi)); return a === b ? a : `${a}–${b}`; };

async function boot() {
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
  if (!st.profile) startOnboard();
  else if (!st.prefs.barChosen) startOnboard(true);
  else maybeCheckIn();
  refresh();
  setInterval(tick, 1000);
  setInterval(refresh, 20000);
  const reload = async () => { st = await G.load(); if (st.prefs.theme !== document.body.dataset.theme) setTheme(st.prefs.theme, false); };
  G.onSaved(async () => { await reload(); refresh(); });
  document.addEventListener('visibilitychange', async () => {
    if (!document.hidden) { await reload(); lastNotif = ''; capLast = 0; refresh(); }
  });
  window.addEventListener('resize', () => { fitName(); draw(); });
  document.fonts.addEventListener('loadingdone', () => { fitName(); draw(); });
}

function refresh() {
  if (!st.profile) return;
  const now = Date.now();
  if (place || dragging || zoneDrag || pan) return;
  if (view && now - panAt > 30000) view = 0;
  if (G.rollover(st, now)) persist();
  an = G.analyze(st, now);
  explore = null;
  maybeCheckIn();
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

// The bar name shows whole or not at all. Measuring forces layout, so it runs only when the inputs could have changed it.
let fitKey = '';
function fitName() {
  const bn = $('barName'), key = [innerWidth, bn.textContent, $('tonightChip').textContent, $('tonightChip').hidden, document.body.dataset.theme, document.fonts.size, document.fonts.status].join('|');
  if (key === fitKey) return;
  fitKey = key; bn.hidden = false;
  const text = document.createRange(); text.selectNodeContents(bn);
  bn.hidden = text.getBoundingClientRect().width > bn.getBoundingClientRect().width;
}

function render() {
  const se = st.session, bar = BAR(), t = G.tonight(st);
  const live = !!(se && se.drinks.length);
  document.body.classList.toggle('live', live);

  $('barName').textContent = bar.name;
  $$('.seg[data-name=vibe] button').forEach(b => {
    if (b.dataset.v === 'mine') { const r = t.zone && range(t.zone.floor, t.zone.ceil); b.innerHTML = r ? `${r}<small>${r === '1' ? 'drink' : 'drinks'}</small>` : ''; return; }
    const vb = G.band(st.profile, b.dataset.v);
    b.innerHTML = `${bar.vibes[b.dataset.v]}<small>${range(vb.floor, vb.ceil)}</small>`;
  });
  $$('.seg[data-name=vibe] .mine').forEach(b => b.hidden = !t.zone);
  $$('.seg[data-name=meal]').forEach(s => markSeg(s, t.meal ? '1' : '0'));
  $$('.seg[data-name=vibe]').forEach(s => markSeg(s, t.zone ? 'mine' : t.vibe));

  $('tonightCard').hidden = live;
  $('tonightChip').hidden = !live;
  $('tonightChip').textContent = `${t.meal ? 'Ate' : 'No food'} · ${t.zone ? drinks(range(t.zone.floor, t.zone.ceil)) : bar.vibes[t.vibe]}`;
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
  y += LOOK().voiceDy || 0;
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
// a tinted toward b by t, opaque: the paper under a wash, for halos that must not show through.
function mix(a, b, t) {
  if (!a.startsWith('#') || !b.startsWith('#')) return a;
  const y = rgb(b);
  return `rgb(${rgb(a).map((v, i) => Math.round(v + (y[i] - v) * t))})`;
}

// Each bar's hand on the chart. scenery: behind everything; past: texture under the drunk curve, clipped to it,
// fadeX already fades toward now; rider: the mark at the curve's tip, already translated there;
// voice: the canvas font for the chart's words (tally, hold line, rider tag, spoken prompt); voiceDy: the prompt's baseline nudge.
const LOOKS = {
  tiki: {
    voice: (t, s, col) => `italic ${t} ${cssVar('--display-font')}`, voiceDy: 1,
    scenery(c, W, plotT, plotB, Y, b, col) {
      const r = 34, cx = W - 74, cy = plotB;
      c.save(); c.beginPath(); c.rect(0, 0, W, plotB); c.clip();
      c.fillStyle = 'rgba(230,191,198,.15)'; c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.fill();
      c.globalCompositeOperation = 'destination-out';
      [[8, 2], [15, 1.5]].forEach(([dy, h]) => c.fillRect(cx - r, cy - dy, 2 * r, h));
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = alpha(col.accent, 0.32); c.lineWidth = 0.75; c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.stroke();
      c.restore();
    },
    past(c, xn, plotT, plotB, fadeX, col) {
      fadeX.addColorStop(0, alpha(col.zone, 0.24)); fadeX.addColorStop(1, alpha(col.zone, 0));
      c.strokeStyle = fadeX; c.lineWidth = 0.75;
      for (let y = plotB - 5, s = 15; y > plotT; y -= s, s = Math.max(5, s * .86)) { c.beginPath(); c.moveTo(0, Math.round(y) + .5); c.lineTo(xn, Math.round(y) + .5); c.stroke(); }
    },
    rider(c, ghost, col) {
      c.strokeStyle = alpha(col.accent, ghost ? 0.5 : 1); c.lineWidth = ghost ? 1 : 1.75; c.lineJoin = 'round'; c.lineCap = 'round';
      c.translate(0, -8); c.stroke(OUTRIGGER);
    },
  },
  space: {
    voice: (t, s, col) => `${s} ${col.font}`,
    scenery(c, W, plotT, plotB, Y, b, col) {
      c.strokeStyle = alpha(col.ink, 0.05); c.lineWidth = 1;
      for (let v = 0.01; Y(v) > plotT; v += 0.01) { c.beginPath(); c.moveTo(0, Math.round(Y(v)) + .5); c.lineTo(W, Math.round(Y(v)) + .5); c.stroke(); }
      const r = 17, rx = r * 2.15, ry = r * 0.57;
      c.save(); c.translate(W - 74, plotB - 30); c.rotate(-0.24);
      c.strokeStyle = alpha(col.ink, 0.17); c.fillStyle = col.bg;
      c.beginPath(); c.ellipse(0, 0, rx, ry, 0, Math.PI, 2 * Math.PI); c.stroke();
      c.beginPath(); c.arc(0, 0, r, 0, 2 * Math.PI); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI); c.stroke();
      c.restore();
    },
    past(c, xn, plotT, plotB, fadeX, col) {
      fadeX.addColorStop(0, alpha(col.ink, 0.13)); fadeX.addColorStop(1, alpha(col.ink, 0));
      c.strokeStyle = fadeX; c.lineWidth = 0.75; const h = plotB - plotT;
      for (let x = -h; x < xn; x += 7) { c.beginPath(); c.moveTo(x, plotB); c.lineTo(x + h, plotT); c.stroke(); }
    },
    rider(c, ghost, col) {
      c.strokeStyle = alpha(col.accent, ghost ? 0.5 : 1); c.lineWidth = ghost ? 1 : 1.4; c.lineJoin = 'round'; c.lineCap = 'round';
      c.rotate(ghost ? 0 : Math.max(-0.5, Math.min(0.5, -Math.atan(an.slope * 14)))); c.translate(0, -4);
      c.stroke(ghost ? ROCKET_HULL : ROCKET);
    },
  },
  deco: {
    voice: (t, s, col) => `${t.replace(/^\d+/, '400')} ${col.font}`,
    scenery(c, W, plotT, plotB, Y, b, col) {
      const k = 2;
      c.save(); c.translate(W - 74, plotB - 17 * k); c.scale(k, k);
      c.strokeStyle = alpha(col.accent, 0.14); c.lineWidth = 1 / k; c.lineJoin = 'round'; c.lineCap = 'round';
      c.stroke(FANPALM); c.restore();
    },
    past(c, xn, plotT, plotB, fadeX, col) {
      fadeX.addColorStop(0, alpha(col.zone, 0.22)); fadeX.addColorStop(1, alpha(col.zone, 0));
      c.strokeStyle = fadeX; c.lineWidth = 0.75;
      for (let x = 4.5; x < xn; x += 9) { c.beginPath(); c.moveTo(x, plotT); c.lineTo(x, plotB); c.stroke(); }
    },
    rider(c, ghost, col) {
      c.strokeStyle = alpha(col.accent, ghost ? 0.5 : 1); c.lineWidth = ghost ? 1 : 1.3; c.lineJoin = 'round'; c.lineCap = 'round';
      c.translate(0, -9); if (!ghost) { c.fillStyle = col.bg; c.fill(DAISY); } c.stroke(DAISY);
    },
  },
  noir: {
    voice: (t, s, col) => `italic ${t} ${cssVar('--display-font')}`, voiceDy: 1,
    scenery(c, W, plotT, plotB, Y, b, col) {
      const cx = W - 82, top = plotB - 46;
      c.save(); c.beginPath(); c.rect(0, 0, W, plotB); c.clip();
      const glow = c.createRadialGradient(cx, top - 8, 0, cx, top - 8, 150);
      glow.addColorStop(0, 'rgba(236,178,120,.16)'); glow.addColorStop(0.35, 'rgba(200,110,80,.06)'); glow.addColorStop(1, 'rgba(200,110,80,0)');
      c.fillStyle = glow; c.fillRect(0, 0, W, plotB);
      c.strokeStyle = alpha(col.ink, 0.22); c.fillStyle = 'rgba(236,178,120,.5)'; c.lineWidth = 1; c.lineJoin = 'round'; c.lineCap = 'round';
      [[cx, top], [cx + 17, top + 18]].forEach(([x, y]) => {
        c.beginPath(); c.moveTo(x - 3.5, plotB); c.lineTo(x - 3.5, y); c.lineTo(x + 3.5, y); c.lineTo(x + 3.5, plotB);
        c.moveTo(x, y); c.lineTo(x, y - 3); c.stroke();
        c.beginPath(); c.moveTo(x, y - 13); c.bezierCurveTo(x + 4.5, y - 7, x + 2.6, y - 3.2, x, y - 3.2); c.bezierCurveTo(x - 2.6, y - 3.2, x - 4.5, y - 7, x, y - 13);
        c.fill();
      });
      c.restore();
    },
    past(c, xn, plotT, plotB, fadeX, col) {
      fadeX.addColorStop(0, 'rgba(150,30,50,.2)'); fadeX.addColorStop(1, 'rgba(150,30,50,0)');
      c.fillStyle = fadeX; c.fillRect(0, plotT, xn, plotB - plotT);
      const ln = c.createLinearGradient(xn - 36, 0, xn, 0); ln.addColorStop(0, alpha(col.accent, 0.3)); ln.addColorStop(1, alpha(col.accent, 0));
      c.strokeStyle = ln; c.lineWidth = 0.75; const h = plotB - plotT;
      for (let x = -h; x < xn; x += 7) { c.beginPath(); c.moveTo(x, plotT); c.lineTo(x + h, plotB); c.stroke(); }
    },
    rider(c, ghost, col) {
      c.translate(0, -6); c.lineJoin = 'round'; c.lineCap = 'round';
      c.strokeStyle = alpha(col.accent, ghost ? 0.5 : 1); c.fillStyle = ghost ? alpha(col.accent, 0.1) : '#7d1727'; c.lineWidth = ghost ? 1 : 1.1;
      c.fill(SKULL_FACE, 'evenodd'); c.stroke(SKULL_HEAD);
      if (!ghost) { c.strokeStyle = col.bg; c.lineWidth = 0.8; c.lineCap = 'butt'; c.stroke(SKULL_TEETH); }
    },
  },
};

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
    band: cssVar('--band'), ceil: cssVar('--ceil'), font: cssVar('--chart-font') || 'sans-serif', bg: cssVar('--card-solid') || cssVar('--bg-solid') || '#000',
    r: Math.min(6, parseFloat(cssVar('--radius')) || 3),
  };
  col.zoneBg = mix(col.bg, col.zone, 0.13);
  const now = Date.now(), b = an.band;
  col.voice = (t, s) => LOOK().voice(t, s, col);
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
  const plotT = 14, axisH = scroll ? 54 : 44, plotB = H - axisH;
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

  LOOK().scenery(c, W, plotT, plotB, Y, b, col);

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
  const over = an.state === 'done', next = over ? null : an.tNext;
  const rounds = fut ? [explore.t, ...explore.res.plan] : over ? [] : an.plan;
  {
    const had = st.session ? st.session.drinks.reduce((s, d) => s + std(d.type), 0) : 0;
    const perDrinkMin = Math.round(60 / G.personal(st.profile, an.fed).clearPerHour / 5) * 5;
    const hold = `hold: a drink every ~${perDrinkMin >= 60 ? `${Math.floor(perDrinkMin / 60)}h${perDrinkMin % 60 ? ' ' + pad(perDrinkMin % 60) + 'm' : ''}` : perDrinkMin + ' min'}`;
    c.textAlign = 'left';
    let x = 10;
    if (had) {
      c.fillStyle = col.ink; c.font = col.voice('600 16px', '600 12px');
      const s1 = `${half(had)} so far`; c.fillText(s1, x, plotT + 7); x += c.measureText(s1).width + 10;
    }
    if (['wait', 'go', 'sip', 'coast', 'smaller'].includes(an.state)) {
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
    LOOK().past(c, xn, plotT, plotB, fadeX, col);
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
  (st.session ? st.session.drinks : []).forEach(d => { if (d.start >= x0) marks.push({ x: X(d.start), type: d.type, d }); });
  rounds.forEach(t => { if (t <= x1) marks.push({ x: X(t), type: st.prefs.lastType, planned: true }); });
  const groups = [];
  marks.sort((a, z) => a.x - z.x).forEach(m => {
    const g = groups[groups.length - 1], placing = m.d && m.d.placing;
    if (g && !placing && !g.placing && g.planned === !!m.planned && g.type === m.type && m.x - g.items[g.items.length - 1].x < 18) { g.items.push(m); return; }
    if (g) m.x = Math.max(m.x, g.x + 18 + (g.items.length > 1 ? 14 : 0));
    groups.push({ x: m.x, planned: !!m.planned, type: m.type, placing, items: [m] });
  });
  groups.forEach(g => {
    const m = g.items[g.items.length - 1];
    c.save(); c.translate(g.x - 9, plotB + 5); c.scale(0.78, 0.78);
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = g.planned ? alpha(col.accent, 0.6) : g.placing ? col.accent : col.ink; c.lineWidth = g.planned ? 1.4 : 1.5;
    c.fillStyle = col.bg; if (!g.planned) c.fill(P2D[m.type]); c.stroke(P2D[m.type]);
    c.restore();
    if (g.items.length > 1) { c.fillStyle = g.planned ? alpha(col.accent, 0.7) : col.muted; c.font = `10px ${col.font}`; c.textAlign = 'left'; c.fillText(`×${g.items.length}`, g.x + 7, plotB + 13); }
    g.items.forEach(it => { if (it.d) hits.push({ x: it.x, y: plotB + 14, d: it.d }); });
  });
  c.fillStyle = col.muted; c.font = `11px ${col.font}`; c.textAlign = 'center';
  const h0 = new Date(x0); h0.setMinutes(0, 0, 0);
  for (let t = h0.getTime() + 60 * MIN; t < x1; t += 60 * MIN) {
    const x = X(t); if (x < 18 || x > W - 18) continue;
    c.fillText(G.hm(t).replace(':00', ''), x, H - (scroll ? 17 : 7));
  }
  if (scroll) {
    const f = t => (t - scroll.tS) / scroll.total * W;
    c.fillStyle = alpha(col.muted, 0.3); c.fillRect(0, H - 4, W, 1);
    c.fillStyle = view ? col.ink : alpha(col.muted, 0.85); c.fillRect(f(x0), H - 5, Math.max(18, f(x1) - f(x0)), 3);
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
    c.save(); c.translate(X(gAt), Y(ahead[gk])); LOOK().rider(c, true, col); c.restore();
  }
  const xr = X(now), yr = Y(an.med);
  geo.rider = { x: xr, y: yr - 8 };
  const ring = feelDue() && !place && !explore && !zoneDrag;
  if (ring) {
    const pulse = 0.25 + 0.2 * Math.sin(Date.now() / 450);
    c.strokeStyle = alpha(col.accent, pulse); c.lineWidth = 1.5;
    c.beginPath(); c.arc(xr, yr - 8, 22, 0, Math.PI * 2); c.stroke();
  }
  c.save(); c.translate(xr, yr); LOOK().rider(c, false, col); c.restore();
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
}

function exploreAt(x, type) {
  if (!geo || !an) return;
  const now = Date.now(), b = an.band;
  let t = geo.x0 + Math.max(0, Math.min(1, x / geo.W)) * (geo.x1 - geo.x0);
  t = Math.round(t / MIN) * MIN;
  if (t <= now) {
    const i = Math.max(0, Math.min(an.p50.length - 1, geo.idx(t)));
    const v = an.p50[i], slope = (an.p50[i] - an.p50[Math.max(0, i - 10)]) * 6;
    const feel = G.feelLevel(v, slope, st.session ? (t - st.session.start) / 3600000 : 0, b);
    explore = { t, past: true, text: `${feel} · ${G.bac(v)}` };
  } else {
    t = Math.min(t, now + (G.PLAN_MIN - 1) * MIN);
    const res = an.whatIf(t, type || st.prefs.lastType);
    let verdict;
    if (res.peak > b.ceil) verdict = '<span class="bad">goes over your zone</span>';
    else if (res.peakHi > b.ceil) verdict = '<span class="bad">might tip over</span>';
    else if (an.med >= b.floor && res.dipBefore < b.floor) verdict = '<span class="meh">you’d dip below first</span>';
    else if (res.peak < b.floor) verdict = '<span class="meh">won’t reach the zone</span>';
    else verdict = '<span class="good">rides the zone</span>';
    explore = { t, past: false, res, text: `${verdict} · peaks ${G.hm(res.tPeak)}` };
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
  const now = Date.now(), r = $('chart').getBoundingClientRect();
  if (!place.moved) {
    const lifted = place.drink ? Math.abs(cx - place.sx) >= 12 : place.sy - cy >= 14;
    if (!lifted) return;
    place.moved = true; buzz(10);
    place.frame = { x0: geo.x0, x1: geo.x1, ymax: geo.ymax };
    if (!place.drink) {
      const el = document.createElement('div'); el.className = 'dragGlyph'; el.innerHTML = svg(GLYPH[place.type]);
      document.body.appendChild(el); place.el = el;
      if (place.btn) place.btn.classList.add('lifted');
    }
  }
  if (place.el) { place.el.style.left = `${Math.max(26, Math.min(innerWidth - 26, cx))}px`; place.el.style.top = `${cy}px`; }
  const f = place.frame;
  if (cx < r.left + 12 && f.x0 > now - 8 * 60 * MIN) f.x0 -= 4 * MIN;
  if (cx > r.right - 12 && f.x1 < now + 5 * 60 * MIN) f.x1 += 4 * MIN;
  const toX = t => r.left + (t - f.x0) / (f.x1 - f.x0) * r.width;
  let t = f.x0 + Math.max(0, Math.min(1, (cx - r.left) / r.width)) * (f.x1 - f.x0);
  const back = !place.drink && cy > $('drinkStrip').getBoundingClientRect().top - 6;
  let mode;
  if (back) mode = 'cancel';
  else if (Math.abs(cx - toX(now)) < 10 || (place.drink && t > now)) { t = now; mode = 'now'; }
  else if (t > now) { mode = 'plan'; t = Math.min(now + (G.PLAN_MIN - 1) * MIN, Math.round(t / (5 * MIN)) * 5 * MIN); }
  else { mode = 'past'; t = Math.max(now - 8 * 60 * MIN, Math.round(t / (5 * MIN)) * 5 * MIN); }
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
  const trial = { ...st, prefs: { ...st.prefs }, session: st.session && JSON.parse(JSON.stringify(st.session)) };
  if (place.drink) {
    const d = G.moveDrink(trial, place.drink.id, t, now); if (d) d.placing = true;
  } else {
    G.insertDrink(trial, place.type, t, now).placing = true;
  }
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
  const se = st.session, now = Date.now();
  if (!p.moved && !cancel) {
    if (p.drink) openDrinkSheet(p.drink); else await logDrink(p.type);
    refresh(); return;
  }
  if (cancel || p.t == null || p.mode === 'cancel') { refresh(); return; }
  if (p.mode === 'plan') {
    st.prefs.lastType = p.type;
    if (se && se.drinks.length) se.nextAt = p.t;
    await persist(); refresh(); buzz(20); return;
  }
  if (p.drink) {
    G.moveDrink(st, p.drink.id, p.t, now);
    await persist(); refresh(); buzz(20); return;
  }
  if (p.mode === 'now') { await logDrink(p.type); return; }
  G.insertDrink(st, p.type, p.t, now);
  st.prefs.lastType = p.type;
  await persist(); askNotif(); refresh(); buzz(30);
}

function wireChart() {
  const cv = $('chart');
  const local = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  let px = null, py = null, downX = 0, movedFar = false;
  const frame = () => {
    const x = px, y = py; px = py = null;
    if (zoneDrag) { if (y != null) dragZone(y); return; }
    if (x != null) { exploreAt(x); hero(); draw(); }
  };
  cv.addEventListener('pointerdown', e => {
    // A touch can end without its pointerup reaching the canvas, so each one clears what the last left.
    feelTap = false; zoneDrag = null; dragging = false; pan = null; px = py = null;
    if (place) { if (place.el) place.el.remove(); if (place.btn) place.btn.classList.remove('lifted'); place = null; }
    const { x, y } = local(e);
    if (!geo) return;
    if (geo.scroll && y > geo.H - 28) {
      const s = geo.scroll, u = x / geo.W, at = s.live0 - view;
      if (u < (at - s.tS) / s.total || u > (at + s.L - s.tS) / s.total) view = Math.max(0, Math.min(s.back, s.live0 - (s.tS + u * s.total - s.L / 2)));
      pan = { x, view0: view }; cv.setPointerCapture(e.pointerId); buzz(6); draw(); return;
    }
    if (y > geo.plotB) {
      let best = null, bd = 24;
      hits.forEach(h => { const dd = Math.hypot(h.x - x, h.y - y); if (dd < bd) { bd = dd; best = h; } });
      if (best) { cv.setPointerCapture(e.pointerId); beginPlace({ type: best.d.type, drink: best.d, sx: e.clientX, sy: e.clientY }); return; }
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
    dragging = true; downX = x; movedFar = false;
    buzz(6); px = x; requestAnimationFrame(frame);
  });
  cv.addEventListener('pointermove', e => {
    if (feelTap) {
      if (Math.hypot(e.clientX - feelTap.x, e.clientY - feelTap.y) <= 12) return;
      const r = cv.getBoundingClientRect();
      downX = feelTap.x - r.left; feelTap = false; dragging = true; movedFar = false;
    }
    if (place) { placeMove(e.clientX, e.clientY); return; }
    const p = local(e);
    if (pan) { const s = geo.scroll; view = Math.max(0, Math.min(s.back, pan.view0 - (p.x - pan.x) / geo.W * s.total)); draw(); return; }
    if (zoneDrag) { const first = py == null; py = p.y; if (first) requestAnimationFrame(frame); return; }
    if (!dragging) return;
    if (Math.abs(p.x - downX) > 10) movedFar = true;
    const first = px == null; px = p.x;
    if (first) requestAnimationFrame(frame);
  });
  const end = async e => {
    if (pan) { pan = null; panAt = Date.now(); draw(); return; }
    if (feelTap) { feelTap = false; setTimeout(() => openSheet('feelSheet'), 30); return; }
    if (place) {
      const r = cv.getBoundingClientRect();
      await placeEnd(!!(place.drink && e && e.clientY < r.bottom - 46 - 60)); return;
    }
    if (zoneDrag) { zoneDrag = null; unpin(); await persist(); refresh(); return; }
    if (!dragging) return;
    dragging = false;
    const se = st.session;
    if (movedFar && explore && !explore.past && se && se.drinks.length) {
      const rec = an.pinned ? null : an.tNext;
      se.nextAt = rec && Math.abs(explore.t - rec) < 3 * MIN ? null : explore.t;
      explore = null; await persist(); refresh(); buzz(15);
      return;
    }
    exploreTimer = setTimeout(() => { if (!place) { explore = null; hero(); draw(); } }, 1200);
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', async () => { feelTap = false; pan = null; if (place) return placeEnd(true); dragging = false; zoneDrag = null; refresh(); });
  cv.addEventListener('lostpointercapture', () => { feelTap = false; if (pan) { pan = null; panAt = Date.now(); } });
}

async function logDrink(type) {
  G.pour(st, type, Date.now()); view = 0;
  buzz(30);
  await persist();
  askNotif();
  refresh();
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
function closeSheets() { $('scrim').hidden = true; SHEETS.forEach(i => $(i).hidden = true); $('drawer').classList.remove('open'); confirmEnd = false; }

function buildStrip() {
  $('drinkStrip').innerHTML = ORDER.map(k =>
    `<button data-type="${k}" aria-label="${DRINKS[k].label}">${svg(GLYPH[k])}<span>${DRINKS[k].label}</span></button>`).join('');
}

let sheetDrink = null;
function openDrinkSheet(d) {
  sheetDrink = d;
  $('drinkSheetTitle').textContent = `${DRINKS[d.type].label} · ${G.hm(d.start)}`;
  openSheet('drinkSheet');
}

function setTheme(t, save = true) {
  t = THEMES.includes(t) ? t : 'tiki';
  st.prefs.theme = t;
  const css = $('themeCss'), href = t + '.css';
  try { localStorage.setItem('ganbei-theme', t); } catch (e) {}
  document.body.dataset.theme = t;
  $$('.barCard, .miniBar').forEach(b => b.classList.toggle('on', b.dataset.theme === t));
  if (save) persist();
  const settle = () => {
    document.querySelector('meta[name=theme-color]').content = cssVar('--bg-solid') || '#1a110c';
    fitKey = ''; if (an) { render(); draw(); }
  };
  if (css.getAttribute('href') === href) return settle();
  css.onload = css.onerror = settle; css.href = href;
}

function markSeg(seg, v) {
  seg.dataset.value = v;
  $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.v === String(v)));
}

async function setTonight(key, v) {
  if (key === 'vibe' && v === 'mine') return;
  if (key === 'meal') v = v === '1';
  if (key === 'vibe') { if (st.session) st.session.zone = null; st.prefs.zone = null; }
  unpin();
  if (st.session) st.session[key] = v;
  st.prefs[key] = v;
  await persist(); refresh();
}

let confirmEnd = false;
function fillDrawer() {
  $$('.miniBar').forEach(b => { b.querySelector('b').textContent = BARS[b.dataset.theme].name; b.classList.toggle('on', b.dataset.theme === theme()); });
  const live = !!(st.session && st.session.drinks.length);
  const eb = $('endNight');
  eb.textContent = confirmEnd ? 'Tap again to end' : 'End tonight';
  eb.hidden = !live;

  const nights = st.history.slice().reverse();
  $('history').innerHTML = nights.length ? nights.map(h => {
    const d = new Date(h.start), day = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const pts = h.curve && h.curve.length > 1 ? h.curve : null, mx = pts ? Math.max(...pts, h.zoneBand ? h.zoneBand[1] : 0.05) : 1;
    const spark = pts ? `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none">${h.zoneBand ? `<rect x="0" y="${28 - h.zoneBand[1] / mx * 26}" width="100" height="${(h.zoneBand[1] - h.zoneBand[0]) / mx * 26}"/>` : ''}<polyline points="${pts.map((v, i) => `${(i / (pts.length - 1) * 100).toFixed(1)},${(28 - v / mx * 26).toFixed(1)}`).join(' ')}"/></svg>` : '<span class="spark"></span>';
    const hrs = Math.floor(h.zoneMin / 60), mins = h.zoneMin % 60;
    const rate = h.rating ? ['', 'meh', '', 'fine', '', 'great'][h.rating] : '';
    return `<div class="night"><div><b>${day}</b><small>${BARS[h.bar] ? BARS[h.bar].name : ''}</small></div>${spark}<div class="nums"><b>${tally(h.drinks)}</b><small>${hrs ? hrs + 'h ' : ''}${mins}m in zone${rate ? ' · ' + rate : ''}</small></div></div>`;
  }).join('') : '<p class="fine">None yet.</p>';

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
    const b = e.target.closest('button'); if (!b) return;
    strip.setPointerCapture(e.pointerId);
    beginPlace({ type: b.dataset.type, sx: e.clientX, sy: e.clientY, btn: b });
  });
  strip.addEventListener('pointermove', e => { if (place && !place.drink) placeMove(e.clientX, e.clientY); });
  strip.addEventListener('pointerup', () => { if (place && !place.drink) placeEnd(); });
  strip.addEventListener('pointercancel', () => placeEnd(true));
  $('glassBtn').onclick = async () => { G.finishActive(st, Date.now()); buzz(15); await persist(); refresh(); };
  wireChart();

  $('scrim').onclick = () => { if (Date.now() - sheetAt > 400) closeSheets(); }; // the opening tap's click arrives after the sheet
  $('logoBtn').onclick = () => openSheet('drawer');
  $('tonightChip').onclick = () => openSheet('drawer');
  $('infoBtn').onclick = () => { fillInfo(); openSheet('info'); };

  $$('.seg[data-name=meal], .seg[data-name=vibe]').forEach(seg => seg.addEventListener('click', e => {
    const v = e.target.closest('button')?.dataset.v; if (v == null) return;
    buzz(8); setTonight(seg.dataset.name, v);
  }));
  $$('.miniBar').forEach(b => b.onclick = () => { setTheme(b.dataset.theme); st.prefs.barChosen = true; persist(); buzz(10); fillDrawer(); });
  $('endNight').onclick = async () => {
    if (!st.session) return;
    if (!confirmEnd) { confirmEnd = true; buzz(10); fillDrawer(); return; }
    confirmEnd = false;
    note = null; G.archive(st, an); await persist(); closeSheets(); refresh();
  };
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

  $('drinkSheet').addEventListener('click', async e => {
    const se = st.session;
    if (e.target.dataset.act !== 'remove' || !sheetDrink || !se) { closeSheets(); return; }
    const gone = G.removeDrink(st, sheetDrink.id, Date.now());
    closeSheets(); await persist(); refresh();
    if (gone && gone.type === 'soju') ask('glasses of soju? 3 = 1 shot', () => true);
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
      setTimeout(() => { $('checkin').hidden = true; refresh(); }, 350);
    }
  }));
  $('ciSkip').onclick = async () => { st.prefs.pendingCheck = null; $('checkin').hidden = true; await persist(); };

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
const STEPS = ['welcome', 'sex', 'build', 'quirks', 'tolerance', 'done'];
let ob = null, wheels = null;

function startOnboard(barOnly = false) {
  const p = st.profile || {};
  ob = {
    barOnly, i: 0,
    sex: p.sex, freq: p.freq || 'weekly', flush: p.flush || 'no',
    inches: p.ft != null ? p.ft * 12 + p.inch : 68,
    lb: p.lb || 145, age: p.age || 30, builtByHand: p.ft != null, buzzN: p.buzzN || 3, farN: p.farN || 6,
  };
  $('onboard').hidden = false;
  wheels = null;
  showStep();
}

function showStep() {
  const name = STEPS[ob.i];
  $$('#onboard .step').forEach(s => s.classList.toggle('on', s.dataset.step === name));
  $('obProgress').style.width = `${ob.i / (STEPS.length - 1) * 100}%`;
  $('obBack').style.visibility = ob.i > 0 ? 'visible' : 'hidden';
  $('onboard').querySelector('.progress').style.visibility = ob.i > 0 ? 'visible' : 'hidden';
  $$('#onboard .choices').forEach(c => $$('button', c).forEach(b => b.classList.toggle('on', b.dataset.v === ob[c.dataset.name])));
  if (name === 'welcome') $$('.barCard').forEach(b => b.classList.remove('on'));
  if (name === 'build' && !wheels) {
    wheels = {
      h: wheel($('wHeight'), HEIGHTS.map(i => `${Math.floor(i / 12)}′${i % 12}″`), Math.max(0, HEIGHTS.indexOf(ob.inches))),
      w: wheel($('wWeight'), WEIGHTS.map(String), Math.max(0, WEIGHTS.indexOf(Math.round(ob.lb / 5) * 5))),
      a: wheel($('wAge'), AGES.map(String), Math.max(0, AGES.indexOf(ob.age))),
    };
  }
  if (name === 'quirks') ['freq', 'flush'].forEach(k => markSeg($('onboard').querySelector(`.seg[data-name=${k}]`), ob[k]));
  if (name === 'tolerance') renderCounters();
  if (name === 'done') renderZone();
}

function readWheels() {
  if (!wheels) return;
  ob.builtByHand = true;
  ob.inches = HEIGHTS[wheels.h.value]; ob.lb = WEIGHTS[wheels.w.value]; ob.age = AGES[wheels.a.value];
}

function go(d) {
  if (ob.barOnly && d > 0) { $('onboard').hidden = true; refresh(); maybeCheckIn(); return; }
  if (STEPS[ob.i] === 'build') readWheels();
  ob.i = Math.max(0, Math.min(STEPS.length - 1, ob.i + d));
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
  $('obBack').onclick = () => go(-1);
  $$('.barCard').forEach(b => b.addEventListener('click', () => {
    setTheme(b.dataset.theme); st.prefs.barChosen = true; persist(); buzz(10);
    $$('.barCard').forEach(x => x.classList.toggle('on', x === b));
    setTimeout(() => go(1), 380);
  }));
  $$('#onboard .next').forEach(b => b.onclick = () => go(1));
  $$('#onboard .choices').forEach(c => c.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    ob[c.dataset.name] = b.dataset.v; buzz(10);
    if (c.dataset.name === 'sex' && !ob.builtByHand) {
      Object.assign(ob, BUILD[b.dataset.v]); wheels = null;
    }
    $$('button', c).forEach(x => x.classList.toggle('on', x === b));
    setTimeout(() => go(1), 220);
  }));
  $$('#onboard .seg').forEach(seg => seg.addEventListener('click', e => {
    const v = e.target.closest('button')?.dataset.v; if (v == null) return;
    ob[seg.dataset.name] = v; markSeg(seg, v); buzz(8);
  }));
  $$('#onboard .counter').forEach(c => c.addEventListener('click', e => {
    const d = +(e.target.closest('button')?.dataset.d || 0); if (!d) return;
    const k = c.dataset.name;
    ob[k] = Math.max(1, Math.min(k === 'farN' ? 30 : 29, ob[k] + d));
    if (ob.farN <= ob.buzzN) ob.farN = ob.buzzN + 1;
    buzz(8); renderCounters();
  }));
  $$('#onboard .finish').forEach(b => b.onclick = async () => {
    st.profile = Object.assign(st.profile || {}, draftProfile());
    $('onboard').hidden = true;
    await persist(); refresh();
  });
}

function dur(min) { const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h ${pad(m)}m` : `${m}m`; }
function maybeCheckIn() {
  const id = st.prefs.pendingCheck; if (!id || st.session || !$('checkin').hidden || !$('onboard').hidden) return;
  const h = st.history.find(x => x.id === id); if (!h) return;
  if (Date.now() - h.end < 3 * 60 * MIN) return;
  const n = tally(h.drinks);
  $('ciSummary').innerHTML = `${n} drink${n === '1' ? '' : 's'} · peak ${G.bac(h.peak)}<br>${dur(h.zoneMin)} in the zone`;
  $$('#checkin .seg').forEach(s => { s.dataset.value = ''; $$('button', s).forEach(b => b.classList.remove('on')); });
  $('checkin').hidden = false;
}

boot();
})();

{
const PETALS = 'M-4.3 2.6L-11 3.2L-14.3 -0.6L-9.4 -1.8zM-2.6 .4L-8.4 -3.1L-8.8 -8.1L-4.2 -6.2zM0 -.5L-2.6 -6.7L0 -11L2.6 -6.7zM2.6 .4L4.2 -6.2L8.8 -8.1L8.4 -3.1zM4.3 2.6L9.4 -1.8L14.3 -.6L11 3.2zM-3 4a3 3 0 0 1 6 0z';
const DAISY = new Path2D(PETALS + 'M0 4v8');
const FANPALM = new Path2D('M0 12L19.7 -3.4L13.9 -3.7L13 -9.4L7.5 -7.6L4.5 -12.6L0 -9L-4.5 -12.6L-7.5 -7.6L-13 -9.4L-13.9 -3.7L-19.7 -3.4zM2.5 5.5L7.5 -7.6M0 5L0 -9M-2.5 5.5L-7.5 -7.6M0 12v5');
Ganbei.bars.deco = {
  name: 'Emerald Daisy', go: 'Chin-chin', done: 'Goodnight', coast: 'Interlude', zone: 'the zone',
  vibes: { chill: 'Waltz', buzzed: 'Foxtrot', send: 'Charleston' },
  emblem: `<g transform="translate(40 30) scale(2.4)"><path class="daisy" d="${PETALS}M0 4v5"/></g><path class="plinth" d="M31 53h18M34 55.5h12"/>`,
  voice: (t, s, col) => `${t.replace(/^\d+/, '400')} ${col.font}`,
  scenery(c, W, plotT, plotB, Y, b, col) {
    const k = 2;
    c.save(); c.translate(W - 74, plotB - 17 * k); c.scale(k, k);
    c.strokeStyle = col.alpha(col.accent, 0.14); c.lineWidth = 1 / k; c.lineJoin = 'round'; c.lineCap = 'round';
    c.stroke(FANPALM); c.restore();
  },
  past(c, xn, plotT, plotB, fadeX, col) {
    fadeX.addColorStop(0, col.alpha(col.zone, 0.22)); fadeX.addColorStop(1, col.alpha(col.zone, 0));
    c.strokeStyle = fadeX; c.lineWidth = 0.75;
    for (let x = 4.5; x < xn; x += 9) { c.beginPath(); c.moveTo(x, plotT); c.lineTo(x, plotB); c.stroke(); }
  },
  rider(c, ghost, col) {
    c.strokeStyle = col.alpha(col.accent, ghost ? 0.5 : 1); c.lineWidth = ghost ? 1 : 1.3; c.lineJoin = 'round'; c.lineCap = 'round';
    c.translate(0, -9); if (!ghost) { c.fillStyle = col.bg; c.fill(DAISY); } c.stroke(DAISY);
  },
};
}

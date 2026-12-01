{
const OUTRIGGER = new Path2D('M-14 5.5q14 5 28 0 M0 4.5V-20 M0 -20Q12.5 -9 11 2H0z M-13 11h10');
Ganbei.bars.tiki = {
  name: 'Night Orchid', go: 'Ganbei!', done: 'Ashore', coast: 'Drift', zone: 'the zone',
  vibes: { chill: 'Calm seas', buzzed: 'Trade winds', send: 'Full sail' },
  emblem: '<path class="moon" d="M22 40.5a18 18 0 0 1 36 0z"/><path class="cut" d="M24.5 33h31M23 36.5h34"/><path class="sea" d="M4 40.5h72M26 45h28M31 49h18M35 53h10"/>',
  voice: (t, s, col) => `italic ${t} ${col.display}`, voiceDy: 1,
  scenery(c, W, plotT, plotB, Y, b, col) {
    const r = 34, cx = W - 74, cy = plotB;
    c.save(); c.beginPath(); c.rect(0, 0, W, plotB); c.clip();
    c.fillStyle = col.alpha(col.art('moon'), 0.15); c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.fill();
    c.globalCompositeOperation = 'destination-out';
    [[8, 2], [15, 1.5]].forEach(([dy, h]) => c.fillRect(cx - r, cy - dy, 2 * r, h));
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = col.alpha(col.accent, 0.32); c.lineWidth = 0.75; c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.stroke();
    c.restore();
  },
  past(c, xn, plotT, plotB, fadeX, col) {
    fadeX.addColorStop(0, col.alpha(col.zone, 0.24)); fadeX.addColorStop(1, col.alpha(col.zone, 0));
    c.strokeStyle = fadeX; c.lineWidth = 0.75;
    for (let y = plotB - 5, s = 15; y > plotT; y -= s, s = Math.max(5, s * .86)) { c.beginPath(); c.moveTo(0, Math.round(y) + .5); c.lineTo(xn, Math.round(y) + .5); c.stroke(); }
  },
  rider(c, ghost, col) {
    c.strokeStyle = col.alpha(col.accent, ghost ? 0.5 : 1); c.lineWidth = ghost ? 1 : 1.75; c.lineJoin = 'round'; c.lineCap = 'round';
    c.translate(0, -8); c.stroke(OUTRIGGER);
  },
};
}

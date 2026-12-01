{
const HULL = new Path2D('M0 -17c4.5 3.6 6.4 9.6 5.4 16.5H-5.4C-6.4 -7.4 -4.5 -13.4 0 -17z M-5 -4l-4.5 6.5H-5 M5 -4l4.5 6.5H5');
const ROCKET = new Path2D(HULL); ROCKET.addPath(new Path2D('M0 -10.8a2.3 2.3 0 1 0 .01 0z'));
Ganbei.bars.space = {
  name: 'Saturn Lounge', pre: 'T−', go: 'Go', done: 'Landed', coast: 'Coast', zone: 'zone',
  vibes: { chill: 'Low orbit', buzzed: 'Transit', send: 'Full burn' },
  emblem: '<g transform="rotate(-14 40 28)"><ellipse class="ring" cx="40" cy="28" rx="30" ry="8"/><circle class="planet" cx="40" cy="28" r="14"/><path class="ring" d="M10 28A30 8 0 0 0 70 28"/></g><circle class="dot" cx="68" cy="11" r="1.8"/>',
  voice: (t, s, col) => `${s} ${col.font}`,
  scenery(c, W, plotT, plotB, Y, b, col) {
    c.strokeStyle = col.alpha(col.ink, 0.05); c.lineWidth = 1;
    for (let v = 0.01; Y(v) > plotT; v += 0.01) { c.beginPath(); c.moveTo(0, Math.round(Y(v)) + .5); c.lineTo(W, Math.round(Y(v)) + .5); c.stroke(); }
    const r = 17, rx = r * 2.15, ry = r * 0.57;
    c.save(); c.translate(W - 74, plotB - 30); c.rotate(-0.24);
    c.strokeStyle = col.alpha(col.ink, 0.17); c.fillStyle = col.bg;
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, Math.PI, 2 * Math.PI); c.stroke();
    c.beginPath(); c.arc(0, 0, r, 0, 2 * Math.PI); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI); c.stroke();
    c.restore();
  },
  past(c, xn, plotT, plotB, fadeX, col) {
    fadeX.addColorStop(0, col.alpha(col.ink, 0.13)); fadeX.addColorStop(1, col.alpha(col.ink, 0));
    c.strokeStyle = fadeX; c.lineWidth = 0.75; const h = plotB - plotT;
    for (let x = -h; x < xn; x += 7) { c.beginPath(); c.moveTo(x, plotB); c.lineTo(x + h, plotT); c.stroke(); }
  },
  rider(c, ghost, col, slope) {
    c.strokeStyle = col.alpha(col.accent, ghost ? 0.5 : 1); c.lineWidth = ghost ? 1 : 1.4; c.lineJoin = 'round'; c.lineCap = 'round';
    c.rotate(ghost ? 0 : Math.max(-0.5, Math.min(0.5, -Math.atan(slope * 14)))); c.translate(0, -4);
    c.stroke(ghost ? HULL : ROCKET);
  },
};
}

{
const SKULL = 'M0 -23C5.2 -23 8.4 -19.3 8.4 -14.2C8.4 -11.6 7.8 -9.8 7.1 -8.3L6.9 -5.9Q4.6 -5 3.9 -3.5L3.5 .5H-3.5L-3.9 -3.5Q-4.6 -5 -6.9 -5.9L-7.1 -8.3C-7.8 -9.8 -8.4 -11.6 -8.4 -14.2C-8.4 -19.3 -5.2 -23 0 -23z';
const EYES = 'M1.3 -11.4Q1.4 -14.2 4 -14.4Q6.6 -14.3 6.6 -11.6Q6.5 -8.6 4.1 -8.6Q1.4 -8.8 1.3 -11.4zM-1.3 -11.4Q-1.4 -14.2 -4 -14.4Q-6.6 -14.3 -6.6 -11.6Q-6.5 -8.6 -4.1 -8.6Q-1.4 -8.8 -1.3 -11.4zM0 -8.6L1 -5.6Q0 -5.1 -1 -5.6z';
const TEETH = 'M-1.75 -2.7V.5M0 -3V.5M1.75 -2.7V.5';
const HEAD = new Path2D(SKULL), FACE = new Path2D(SKULL + EYES), JAW = new Path2D(TEETH);
Ganbei.bars.noir = {
  name: 'Café L’Inferno', go: 'Encore', done: 'Daybreak', coast: 'Linger', zone: 'the zone',
  vibes: { chill: 'Nightcap', buzzed: 'After dark', send: 'Till dawn' },
  emblem: `<g transform="translate(40 49) scale(1.92)"><path class="skull" d="${SKULL + EYES}"/><path class="teeth" d="${TEETH}"/></g>`,
  voice: (t, s, col) => `italic ${t} ${col.display}`, voiceDy: 1,
  scenery(c, W, plotT, plotB, Y, b, col) {
    const cx = W - 82, top = plotB - 46, candle = col.art('candle'), ember = col.art('ember');
    c.save(); c.beginPath(); c.rect(0, 0, W, plotB); c.clip();
    const glow = c.createRadialGradient(cx, top - 8, 0, cx, top - 8, 150);
    glow.addColorStop(0, col.alpha(candle, 0.16)); glow.addColorStop(0.35, col.alpha(ember, 0.06)); glow.addColorStop(1, col.alpha(ember, 0));
    c.fillStyle = glow; c.fillRect(0, 0, W, plotB);
    c.strokeStyle = col.alpha(col.ink, 0.22); c.fillStyle = col.alpha(candle, 0.5); c.lineWidth = 1; c.lineJoin = 'round'; c.lineCap = 'round';
    [[cx, top], [cx + 17, top + 18]].forEach(([x, y]) => {
      c.beginPath(); c.moveTo(x - 3.5, plotB); c.lineTo(x - 3.5, y); c.lineTo(x + 3.5, y); c.lineTo(x + 3.5, plotB);
      c.moveTo(x, y); c.lineTo(x, y - 3); c.stroke();
      c.beginPath(); c.moveTo(x, y - 13); c.bezierCurveTo(x + 4.5, y - 7, x + 2.6, y - 3.2, x, y - 3.2); c.bezierCurveTo(x - 2.6, y - 3.2, x - 4.5, y - 7, x, y - 13);
      c.fill();
    });
    c.restore();
  },
  past(c, xn, plotT, plotB, fadeX, col) {
    const wine = col.art('wine');
    fadeX.addColorStop(0, col.alpha(wine, 0.2)); fadeX.addColorStop(1, col.alpha(wine, 0));
    c.fillStyle = fadeX; c.fillRect(0, plotT, xn, plotB - plotT);
    const ln = c.createLinearGradient(xn - 36, 0, xn, 0); ln.addColorStop(0, col.alpha(col.accent, 0.3)); ln.addColorStop(1, col.alpha(col.accent, 0));
    c.strokeStyle = ln; c.lineWidth = 0.75; const h = plotB - plotT;
    for (let x = -h; x < xn; x += 7) { c.beginPath(); c.moveTo(x, plotT); c.lineTo(x + h, plotB); c.stroke(); }
  },
  rider(c, ghost, col) {
    c.translate(0, -6); c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = col.alpha(col.accent, ghost ? 0.5 : 1); c.fillStyle = ghost ? col.alpha(col.accent, 0.1) : col.art('skull'); c.lineWidth = ghost ? 1 : 1.1;
    c.fill(FACE, 'evenodd'); c.stroke(HEAD);
    if (!ghost) { c.strokeStyle = col.bg; c.lineWidth = 0.8; c.lineCap = 'butt'; c.stroke(JAW); }
  },
};
}

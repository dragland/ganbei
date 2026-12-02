// Runs before first paint, so the page never shows another bar's colours first.
{
let t; try { t = localStorage.getItem('ganbei-theme'); } catch (e) {}
const r = document.documentElement;
r.dataset.theme = Ganbei.BARS.includes(t) ? t : Ganbei.BARS[0];
document.querySelector('meta[name=theme-color]').content = getComputedStyle(r).getPropertyValue('--bg-solid').trim();
}

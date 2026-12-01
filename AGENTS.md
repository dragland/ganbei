# ganbei: agent notes

A static PWA with no build step and no backend. State lives in IndexedDB on the phone.

## Layout

- `core.js`: the model, storage, cross-tab sync, notification text and `BARS`, the bar ids in picker order. Loaded by both the page and the service worker (`importScripts`), so no DOM and no modules.
- `theme.js`: puts the saved bar on `<html data-theme>` and its colour on `theme-color` before first paint.
- `app.js`: the screen, the chart and every drag; it builds the picker cards and drawer chips from the bars.
- `sw.js`: offline cache and the notification's buttons.
- `base.css`: layout, styled from the bar's variables. `fonts.css`: the fonts more than one bar uses.
- `bars/<id>.css`: a bar's fonts and variables on `[data-theme=<id>]`, its overrides under `:root[data-theme=<id>]`, and its card and chip under `.barCard[data-theme=<id>]` and `.miniBar[data-theme=<id>]`. All bars load at once; cards and chips carry their own `data-theme`.
- `bars/<id>.js`: fills `Ganbei.bars[<id>]` with the bar's name, words, card emblem and chart drawing; the contract is above `BAR` in `app.js`.
- `tests/`: model tests, and a check that every bar is loaded, registered, scoped and precached.
- `docs/`: the README's GIFs and stills.

## Rules

- A new file the app loads goes into `ASSETS` in `sw.js`, and `CACHE` gets bumped; one missing asset fails the whole install.
- A new state needs words in `hero()` and `notifText()`, and in every `bars/<id>.js` if it is bar-specific.
- A new bar is `bars/<id>.css` and `bars/<id>.js` plus its id in `BARS` in `core.js`, and its `<link>` and `<script>` in `index.html`; `ASSETS` follows `BARS`. Its colours, art colours included (`--art-<name>`), live in its CSS, so it sets every variable `base.css` reads.
- A new font's notice goes in `fonts/OFL.txt`; a subset of a font with a Reserved Font Name gets renamed (`Ganbei Josefin`, `Ganbei Marcellus`).
- Drinks change only through `core.js` (`addDrink`, `insertDrink`, `moveDrink`, `removeDrink`), which keeps at most one glass open.
- Keys and certificates never go in the repo; `.gitignore` blocks them.
- `node --test tests/` passes before a change lands.

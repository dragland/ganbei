# ganbei: agent notes

A static PWA with no build step and no backend. State lives in IndexedDB on the phone.

## Layout

- `core.js`: the model, storage, cross-tab sync and notification text. Loaded by both the page and the service worker (`importScripts`), so no DOM and no modules.
- `app.js`: the screen, the chart and every drag. Each bar's words are in `BARS`.
- `sw.js`: offline cache and the notification's buttons.
- `base.css` is layout, plus every bar's picker card and drawer chip, since all of them show at once; `tiki.css`, `space.css`, `deco.css` and `noir.css` are the four bars. Each bar's chart drawing is its `LOOKS` entry in `app.js`.
- `tests/`: model tests, and a check that every bar is registered everywhere.
- `docs/`: the README's GIFs.

## Rules

- A new file the app loads goes into `ASSETS` in `sw.js`, and `CACHE` gets bumped; one missing asset fails the whole install.
- A new state needs words in `hero()` and `notifText()`, and in every `BARS` entry if it is bar-specific.
- A new bar is a `BARS` and `LOOKS` entry, `<id>.css`, its card and chip in `index.html` and `base.css`, the list in `theme.js` (it runs before `app.js`, so it keeps its own), and `ASSETS`.
- A new font's notice goes in `fonts/OFL.txt`; a subset of a font with a Reserved Font Name gets renamed (`Ganbei Josefin`, `Ganbei Marcellus`).
- Drinks change only through `core.js` (`addDrink`, `insertDrink`, `moveDrink`, `removeDrink`), which keeps at most one glass open.
- Keys and certificates never go in the repo; `.gitignore` blocks them.
- `node --test tests/` passes before a change lands.

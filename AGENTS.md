# ganbei: agent notes

A static PWA with no build step and no backend. State lives in IndexedDB on the phone.

## Layout

- `core.js`: the model, storage, cross-tab sync and notification text. Loaded by both the page and the service worker (`importScripts`), so no DOM and no modules.
- `app.js`: the screen, the chart and every drag. Each bar's words are in `BARS`.
- `sw.js`: offline cache and the notification's buttons.
- `base.css` is layout; `tiki.css`, `space.css`, `deco.css` and `noir.css` are the four bars. Each bar's chart drawing is its `LOOKS` entry in `app.js`.
- `tests/`: model tests.
- `docs/`: the README's GIFs.

## Rules

- A new file the app loads goes into `ASSETS` in `sw.js`, and `CACHE` gets bumped; one missing asset fails the whole install.
- A new state needs words in `hero()` and `notifText()`, and in both `BARS` if it is bar-specific.
- Drinks change only through `core.js` (`addDrink`, `insertDrink`, `moveDrink`, `removeDrink`), which keeps at most one glass open.
- Keys and certificates never go in the repo; `.gitignore` blocks them.
- `node --test tests/` passes before a change to `core.js` lands.

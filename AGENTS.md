# ganbei: agent notes

A static PWA with no build step and no backend. State lives in IndexedDB on the phone.

## Layout

- `core.js`: the model, storage, cross-tab sync and notification text. The service worker loads it too (`importScripts`), so it has no DOM and no modules.
- `app.js`: the screen, the chart and every drag.
- `sw.js`: offline cache and the notification's buttons.
- `bars/<id>.css` and `bars/<id>.js`: one bar each. The contract for `bars/<id>.js` sits above `BAR` in `app.js`.
- `docs/`: the README's GIFs and stills.

## Rules

- A new file the app loads goes into `ASSETS` in `sw.js`, and `CACHE` gets bumped. One missing asset fails the whole install.
- A new state needs words in `hero()` and `notifText()`, and in every `bars/<id>.js` if it is bar-specific.
- A new bar is its two files, its id in `BARS` in `core.js`, its `<link>` and `<script>` in `index.html`, and a `CACHE` bump. `ASSETS` takes the bar files from `BARS`, so don't list them; a duplicate entry fails the install.
- Every bar's stylesheet loads at once. A bar puts its variables on `[data-theme=<id>]`, its page overrides under `:root[data-theme=<id>]`, and its card and chip under `.barCard[data-theme=<id>]` and `.miniBar[data-theme=<id>]`.
- A card or chip shows its own bar under any page, so each bar sets every variable `base.css` reads without a fallback. Its colours, art included (`--art-<name>`, read with `col.art`), live in its CSS.
- `tests/bars.test.js` checks the registration, load order, scoping, variables and precaching.
- A bar changes only the skin. The layout, where each control sits, and the header's right side stay the same in every bar.
- A new font's notice goes in `fonts/OFL.txt`. A subset of a font with a Reserved Font Name gets a new name (`Ganbei Josefin`, `Ganbei Marcellus`).
- Change drinks only through `core.js` (`addDrink`, `insertDrink`, `moveDrink`, `removeDrink`, `setPortion`). Keep at most one glass open. A missing `portion` means one glass.
- `nextPortion` defaults to tonight's last size for that drink type, or one. A live placement overrides it for `prefs.lastType`. The notification button calls `pour` with the displayed size.
- Meals change only through `core.js` (`addMeal`, `moveMeal`, `removeMeal`, `setAte`). The model reads meal times, never the first drink. Before the first drink they wait in `prefs.meals`. If none is logged by then, `prefs.meal` (Ate) puts a `guess` at the first glass. The guess counts alongside meals logged later. It moves with its glass, not with a backfill, until the user moves it.
- `next` (in the session, or in prefs before the first drink) is the round the user placed. A new latest glass clears it; an edit further back does not. `prefs.noPlan` hides the suggested rounds, so only a placed one shows.
- `resetTonight` clears what lasts one night. A new way to start or end a night goes through it.
- A night starts and ends only through `core.js` (`beginNight`, `endNight`). `due` decides what shows before the main screen.
- The app offers a new night only when it opens or comes back to the front, never from the timed refresh, or it covers a check-in that comes due.
- Keys and certificates never go in the repo; `.gitignore` blocks them.
- `node --test tests/` passes before a change lands.
- `#drinkStrip` and `#chart` act on pointer events and cancel `touchend`, so a control that needs a click can't go inside them.

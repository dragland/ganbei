# 干杯

Paces a night out. You log drinks, and it shows where you are against your zone and when the next round lands. It is an estimate, never a guide to driving. Everything stays on the phone (IndexedDB); there is no backend.

## Run it

Any static HTTPS host works; a service worker needs a secure origin, and `localhost` counts as one. For a phone on your LAN, `./serve.py <lan-ip> <cert-dir>` serves HTTPS on port 53317 with `cert.pem` and `key.pem` from `<cert-dir>`, signed by a CA the phone trusts (mkcert's root, for example). On the phone, open the URL and add it to the home screen. The lock-screen notification and its buttons need Android Chrome.

## Layout

- `core.js`: the model, storage, cross-tab sync and notification text. Loaded by both the page and the service worker (`importScripts`), so no DOM and no modules.
- `app.js`: the screen, the chart and every drag. Each bar's words are in `BARS`.
- `sw.js`: offline cache and the notification's buttons.
- `base.css` is layout; `tiki.css` and `space.css` are the two bars.
- `tests/`: model tests.

## Rules

- A new file the app loads goes into `ASSETS` in `sw.js`, and `CACHE` gets bumped; one missing asset fails the whole install.
- A new state needs words in `hero()` and `notifText()`, and in both `BARS` if it is bar-specific.
- Drinks change only through `core.js` (`addDrink`, `insertDrink`, `moveDrink`, `removeDrink`), which keeps at most one glass open.
- Keys and certificates never go in the repo; `.gitignore` blocks them.
- `node --test tests/` passes before a change to `core.js` lands.

## License

Code: MIT, see `LICENSE`. Fonts in `fonts/` are under the SIL Open Font License; see `fonts/OFL.txt`.

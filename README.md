# 🥂 干杯 Ganbei
[![Live Demo](https://img.shields.io/badge/Live%20Demo-Cheers-4CAF50?style=for-the-badge&logoColor=white)](https://ganbei.davy.computer)

Paces a night out: log your drinks, watch the curve, know when the next round lands.

<div align="center">
  <img src="docs/orchid.gif" width="23%" />
  <img src="docs/backfill.gif" width="23%" />
  <img src="docs/deco.png" width="23%" />
  <img src="docs/noir.png" width="23%" />
</div>

## How It Works

- Your zone is what you call buzzed to what you call too far, in drinks, turned into a blood alcohol band for your build
- Tap a glass when you pour; the curve is your estimated BAC, the haze its uncertainty
- It counts down to the next round, timed to keep you in the zone without tipping over
- Drag a glass into the past for the round you forgot, or into the future to see where it would land
- Tell it how you feel and the zone moves to match
- Four bars to drink in: Night Orchid, Saturn Lounge, Emerald Daisy and Café L’Inferno

An estimate, never a guide to driving.

## Run It

Any static HTTPS host works; a service worker needs a secure origin, and `localhost` counts as one. For a phone on your LAN, `./serve.py <lan-ip> <cert-dir>` serves HTTPS on port 53317 with `cert.pem` and `key.pem` from `<cert-dir>`, signed by a CA the phone trusts (mkcert's root, for example). On the phone, open the URL and add it to the home screen. The lock-screen notification's buttons need Android Chrome; iOS shows it without them.

## License

Code: MIT, see `LICENSE`. Fonts in `fonts/` are under the SIL Open Font License; see `fonts/OFL.txt`.

## Portions and settings

Swipe sideways across the drink buttons to scroll a long timeline. Tap a glass or drop it on a past time, then choose ¼, ½, ¾ or Full. Tap a logged glass to change its portion. Each portion scales the alcohol in that serving. Future plans and the lock-screen +1 button still mean a full serving.

Settings are saved in this browser on this site. In the menu, Export downloads a private JSON file containing your profile, calibration and preferences. Use Import on another installation, including during setup. Neither drinks nor history travel with this file. Changes after import stay local.

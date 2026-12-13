'use strict';
// Both directions use the same allowlist. Never serialize the whole IndexedDB state.
window.wireTransfer = function ({ getState, persist, setTheme, fillDrawer, refresh }) {
  const G = window.Ganbei;
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

  function settings({ profile, prefs }) {
    const { sex, freq, flush, age, lb, ft, inch, buzzN, farN, feelScale = 1 } = profile;
    if (!['m', 'f', 'x'].includes(sex) || !['rare', 'weekly', 'often'].includes(freq) ||
        !['no', 'some', 'yes'].includes(flush) || !integer(age, 21, 90) || !integer(lb, 90, 350) ||
        !integer(ft, 4, 7) || !integer(inch, 0, 11) || !integer(ft * 12 + inch, 54, 84) ||
        !integer(buzzN, 1, 29) || !integer(farN, buzzN + 1, 30) ||
        !Number.isFinite(feelScale) || feelScale < 0.6 || feelScale > 1.6) throw Error('Invalid profile');

    const { theme, lastType, meal, vibe, zone = null } = prefs;
    if (!G.BARS.includes(theme) || !G.ORDER.includes(lastType) || typeof meal !== 'boolean' ||
        !['chill', 'buzzed', 'send'].includes(vibe)) throw Error('Invalid preferences');
    let band = null;
    if (zone !== null) {
      const { floor, ceil } = zone;
      if (!Number.isFinite(floor) || !Number.isFinite(ceil)) throw Error('Invalid zone');
      band = G.clampZone({ floor, ceil });
      if (band.floor !== floor || band.ceil !== ceil) throw Error('Invalid zone');
    }
    return {
      format: 'ganbei-settings', version: 1,
      profile: { sex, freq, flush, age, lb, ft, inch, buzzN, farN, feelScale },
      prefs: { theme, lastType, meal, vibe, zone: band },
    };
  }

  document.getElementById('exportPrefs').onclick = () => {
    try {
      const json = JSON.stringify(settings(getState()), null, 2);
      const link = document.createElement('a');
      link.download = 'ganbei-settings.json';
      link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      link.click();
    } catch {
      alert('Could not export settings. Check your profile and try again.');
    }
  };

  document.getElementById('importPrefs').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      let next;
      try {
        if (file.size > 65536) throw Error('Too large');
        const data = JSON.parse(await file.text());
        if (data.format !== 'ganbei-settings' || data.version !== 1) throw Error('Unsupported file');
        next = settings(data);
      } catch {
        alert('Choose a valid Ganbei settings export. Nothing changed.');
        return;
      }
      if (!confirm('Replace your profile, calibration and preferences? Estimates may change. Your drinks and history will stay here.')) return;
      const st = getState(), { profile, prefs } = st;
      const p = next.profile;
      st.profile = { ...p, weightKg: p.lb * 0.4536, heightCm: (p.ft * 12 + p.inch) * 2.54 };
      st.prefs = { ...prefs, ...next.prefs };
      try {
        await persist();
      } catch {
        st.profile = profile;
        st.prefs = prefs;
        alert('Could not save settings. Try again.');
        return;
      }
      if (document.getElementById('onboard')?.hidden === false) { window.location.reload(); return; }
      setTheme(getState().prefs.theme, false);
      fillDrawer();
      refresh();
    };
    input.click();
  };
};

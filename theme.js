try { const t = localStorage.getItem('ganbei-theme'); if (['space', 'deco', 'noir'].includes(t)) document.getElementById('themeCss').href = t + '.css'; } catch (e) {}

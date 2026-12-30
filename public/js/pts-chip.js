/* pts-chip.js — гишүүний дашбоардын дээд мөрөнд «★ 120 оноо · Идэвхтэн» товч (дарвал /me-ийн «Миний оноо» руу). */
(function () {
  'use strict';
  const a = document.getElementById('ub-pts');
  if (!a) return;
  document.addEventListener('ub:role', (e) => {
    if (!e.detail || e.detail.role !== 'member') return;
    fetch('/api/me?points=1', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d || !d.storage || !d.me) return;
      const me = d.me;
      const star = document.createElement('span'); star.className = 'ub-pts-ic'; star.setAttribute('aria-hidden', 'true');
      star.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';
      const b = document.createElement('b'); b.textContent = `${Number(me.pts).toLocaleString('en-US')} оноо`;
      const s = document.createElement('span'); s.className = 'ub-pts-lv'; s.textContent = me.rank ? `${me.level.name} · ${me.rank}-р байр` : me.level.name;
      a.replaceChildren(star, b, s);
      a.setAttribute('aria-label', `Миний оноо: ${me.pts}, түвшин ${me.level.name}${me.rank ? `, ${me.rank}-р байр` : ''}. Дэлгэрэнгүйг харах`);
      a.hidden = false;
    }).catch(() => {});
  });
})();

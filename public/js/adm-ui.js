/*
 * adm-ui.js — админ хэсгийн (/admin) жижиг UI туслахууд: дүрс (SVG), KPI карт, төлөвийн шошго, огнооны хавтан.
 * window.UBAdmUI = { ICON, icon(name), el, kpi(opts), kpis(container, list), pill(text, tone), dateTile(iso), int }
 */
(function () {
  'use strict';
  const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    grid: P('<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>'),
    network: P('<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-2h12v2"/>'),
    users: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5"/><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .8 3.2 2.6 3.5 5.2"/>'),
    school: P('<path d="M12 4 2.5 9 12 14l9.5-5L12 4Z"/><path d="M6 11v5c1.6 1.6 3.7 2.5 6 2.5s4.4-.9 6-2.5v-5"/>'),
    building: P('<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h1.5M13.5 7H15M9 11h1.5M13.5 11H15M9 15h1.5M13.5 15H15M10 21v-3h4v3"/>'),
    calendar: P('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>'),
    clipboard: P('<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3.5h6v1M8.5 13l2.5 2.5 4.5-5"/>'),
    megaphone: P('<path d="M3.5 10.5v3a1 1 0 0 0 1 1H7l7 4.5v-14L7 9.5H4.5a1 1 0 0 0-1 1Z"/><path d="M7 14.5 8.5 20M18 9a4 4 0 0 1 0 6"/>'),
    bars: P('<path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>'),
    star: P('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'),
    crown: P('<path d="M4 8l4 4 4-7 4 7 4-4-2 11H6L4 8Z"/><path d="M6 19h12"/>'),
    trophy: P('<path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20.5h7M9.5 17h5v3.5h-5z"/>'),
    download: P('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>'),
    settings: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
    search: P('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
    bell: P('<path d="M6 10a6 6 0 1 1 12 0c0 4.5 1.8 6.2 2.5 7H3.5c.7-.8 2.5-2.5 2.5-7Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>'),
    chevron: P('<path d="m6 9 6 6 6-6"/>'),
    right: P('<path d="m9 6 6 6-6 6"/>'),
    plus: P('<path d="M12 5v14M5 12h14"/>'),
    menu: P('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    close: P('<path d="M6 6l12 12M18 6 6 18"/>'),
    logout: P('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>'),
    home: P('<path d="M4 11 12 4l8 7v9h-5v-5h-6v5H4v-9Z"/>'),
    userplus: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M19 8v6M16 11h6"/>'),
    key: P('<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M14 9l2 2"/>'),
    camera: P('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    tree: P('<path d="M3 12h4c4 0 4-6 8-6h6M7 12c4 0 4 6 8 6h6M7 12h14"/>'),
    flag: P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8.1v3h2.5V21h2.9Z"/></svg>',
    map: P('<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z"/><path d="M9 4v14M15 6v14"/>'),
    survey: P('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 10h1M11.5 10h4M8.5 14h1M11.5 14h4M8.5 18h1M11.5 18h2"/>'),
    up: P('<path d="m6 15 6-6 6 6"/>'),
    down: P('<path d="m6 9 6 6 6-6"/>'),
    copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    trash: P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    link: P('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    check: P('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    calcheck: P('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4"/>'),
    doc: P('<path d="M7 3.5h7l4.5 4.5v12.5H7z"/><path d="M14 3.5V8h4.5M9.5 12.5h6M9.5 15.5h6M9.5 18.5h4"/>'),
    sheet: P('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 14.5h16M10 4v16"/>'),
    chart: P('<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx=".6"/><rect x="10.5" y="6.5" width="3" height="11" rx=".6"/><rect x="15.5" y="13" width="3" height="4.5" rx=".6"/>'),
    history: P('<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6"/><path d="M4 4v4.6h4.6M12 8v4.4l3 1.8"/>'),
    check: P('<path d="m5 12.5 4.2 4.2L19 7"/>'),
    edit: P('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),
    sparkle: P('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name, cls) => { const s = el('span', cls || 'adm-ic'); s.innerHTML = ICON[name] || ''; return s; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const TONES = ['blue', 'violet', 'green', 'amber', 'rose'];

  /* KPI карт: { icon, label, value, unit, sub, tone, brand } */
  function kpi(o) {
    const k = el('div', `adk${o.brand ? ' is-brand' : ''}`);
    const head = el('div', 'adk-h');
    head.append(icon(o.icon || 'grid', `adk-ic is-${o.tone || 'blue'}`), el('span', 'adk-l', o.label));
    const v = el('div', 'adk-vrow');
    v.append(el('b', 'adk-v', typeof o.value === 'number' ? int(o.value) : String(o.value)));
    if (o.unit) v.append(el('span', 'adk-u', o.unit));
    k.append(head, v);
    if (o.sub) k.append(el('span', 'adk-s', o.sub));
    if (o.brand) { const deco = el('span', 'adk-deco'); deco.setAttribute('aria-hidden', 'true'); k.append(deco); }
    return k;
  }
  const kpis = (box, list) => box.replaceChildren(...list.map((o, i) => kpi({ tone: TONES[i % TONES.length], ...o })));
  const pill = (text, tone) => el('span', `adm-pill is-${tone || 'blue'}`, text);
  function dateTile(iso) {
    const t = el('div', 'adm-dtile');
    if (!iso) { t.classList.add('is-empty'); t.append(icon('megaphone')); return t; }
    const [, m, d] = iso.split('-').map(Number);
    t.append(el('b', null, String(d)), el('span', null, `${m} сар`));
    return t;
  }
  window.UBAdmUI = { ICON, icon, el, kpi, kpis, pill, dateTile, int };
})();

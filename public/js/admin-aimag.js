/*
 * admin-aimag.js — админ хуудасны «21 аймаг» таб: «SDS 1000 ахлагчийн нэгдсэн бүртгэл».
 *   • Excel оруулах: хөтөч дээр уншиж (xlsx-read.js) цэвэрлээд (leaders-clean.js) урьдчилан харуулж, баталгаажуулбал /api/leaders-д хадгална.
 *   • Үзүүлэлт, хавтан газрын зураг (21 аймаг + УБ), аймгийн эрэмбэ, хүйс/нас/хөдөлгөөн/сошиал, аймгийн хүснэгт, ахлагчдын жагсаалт, Excel.
 * window.UBAimag.mount()
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const TARGET = 1000;
  const PAGE = 200;
  const AIM = () => window.UBLeaders.AIMAGS;
  const st = { data: null, loaded: false, loading: false, sel: '', q: '', gender: '', limit: PAGE, pending: null };

  /* ---------- Тооцоо ---------- */
  function scope() { const rows = (st.data && st.data.rows) || []; return st.sel ? rows.filter((r) => (st.sel === '?' ? !r.aimag : r.aimag === st.sel)) : rows; }
  function summarize(rows) {
    const f = rows.filter((r) => r.gender === 'Эмэгтэй').length, m = rows.filter((r) => r.gender === 'Эрэгтэй').length;
    const ages = rows.map((r) => r.age).filter((a) => a != null);
    const ank = rows.filter((r) => r.anket != null);
    return { n: rows.length, f, m, g0: rows.length - f - m, avgAge: ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null, ages: ages.length,
      phone: rows.filter((r) => r.phone).length, fb: rows.filter((r) => r.fb).length, fbName: rows.filter((r) => !r.fb && r.fbName).length,
      ig: rows.filter((r) => r.ig).length, ank: ank.length, ankFull: ank.filter((r) => r.anket >= 100).length };
  }
  function byAimag() {
    const rows = (st.data && st.data.rows) || [];
    const m = new Map(AIM().map((a) => [a.name, []]));
    rows.forEach((r) => { if (m.has(r.aimag)) m.get(r.aimag).push(r); });
    return m;
  }

  /* ---------- Tooltip ---------- */
  let tip = null;
  function showTip(e, lines) {
    if (!tip) { tip = el('div', 'ag-tip'); tip.setAttribute('role', 'tooltip'); document.body.append(tip); }
    tip.replaceChildren(...lines.map((l, i) => el(i ? 'div' : 'b', null, l)));
    tip.hidden = false;
    const x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14), y = Math.min(window.innerHeight - tip.offsetHeight - 8, e.clientY + 14);
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  const hideTip = () => { if (tip) tip.hidden = true; };
  function hover(node, lines) {
    node.addEventListener('mousemove', (e) => showTip(e, lines()));
    node.addEventListener('mouseleave', hideTip);
    node.addEventListener('focus', () => { const r = node.getBoundingClientRect(); showTip({ clientX: r.right, clientY: r.top }, lines()); });
    node.addEventListener('blur', hideTip);
  }

  /* ---------- Хэсгүүд ---------- */
  function card(title, sub, cls) {
    const c = el('section', `ub-card ag-card${cls ? ` ${cls}` : ''}`);
    const h = el('div', 'ag-cardhead'); h.append(el('h3', 'ag-h3', title)); if (sub) h.append(el('p', 'ag-sub', sub));
    c.append(h); return c;
  }

  function kpis() {
    const all = st.data.rows, s = summarize(all);
    const covered = AIM().filter((a) => a.name !== 'Улаанбаатар' && all.some((r) => r.aimag === a.name)).length;
    const ub = all.filter((r) => r.aimag === 'Улаанбаатар').length;
    const box = el('div', 'adm-kpis ag-kpis');
    const k = (label, value, unit, note, brand, bar) => {
      const d = el('div', `adm-kpi${brand ? ' is-brand' : ''}`);
      d.append(el('span', 'adm-kpi-l', label), el('b', 'adm-kpi-v', value), el('span', 'adm-kpi-u', unit));
      if (bar != null) { const t = el('span', 'ag-prog'); const i = el('i'); i.style.width = `${Math.min(100, bar)}%`; t.append(i); d.append(t); }
      if (note) d.append(el('span', 'ag-kpi-note', note));
      return d;
    };
    box.append(
      k('Бүртгэгдсэн ахлагч', int(s.n), `/ ${int(TARGET)}`, `Зорилтын ${pct(s.n, TARGET)}%`, true, pct(s.n, TARGET)),
      k('Хамарсан аймаг', `${covered}`, '/ 21', `Улаанбаатар: ${int(ub)} ахлагч`),
      k('Эмэгтэй', `${pct(s.f, s.f + s.m)}%`, '', `${int(s.f)} эмэгтэй · ${int(s.m)} эрэгтэй`),
      k('Дундаж нас', s.avgAge == null ? '—' : s.avgAge.toFixed(1), 'нас', `${int(s.ages)} хүний насаар`),
      k('Facebook холбоостой', `${pct(s.fb, s.n)}%`, '', `${int(s.fb)} холбоос · ${int(s.ig)} Instagram`),
      k('Утасны дугаартай', `${pct(s.phone, s.n)}%`, '', `${int(s.n - s.phone)} хүнд утас алга`),
    );
    return box;
  }

  /* Хавтан газрын зураг — 21 аймаг + УБ, ахлагчийн тоогоор (нэг өнгөний эрчим) */
  function tileMap(groups) {
    const c = card('Аймгаар — газрын зураг', 'Схемчилсэн байрлал. Аймаг дээр дарж шүүнэ.', 'ag-mapcard');
    const max = Math.max(1, ...[...groups.values()].map((v) => v.length));
    const grid = el('div', 'ag-tiles'); grid.setAttribute('role', 'list');
    AIM().forEach((a) => {
      const n = groups.get(a.name).length;
      const t = el('button', `ag-tile${n ? '' : ' is-zero'}${st.sel === a.name ? ' is-sel' : ''}${a.name === 'Улаанбаатар' ? ' is-ub' : ''}`);
      t.type = 'button'; t.setAttribute('role', 'listitem');
      t.style.gridColumn = String(a.col + 1); t.style.gridRow = String(a.row + 1);
      if (n) { const x = 14 + Math.round(86 * Math.sqrt(n / max)); t.style.setProperty('--ag-fill', `${x}%`); if (x >= 58) t.classList.add('is-dark'); }
      t.append(el('span', 'ag-tile-n', a.short), el('b', 'ag-tile-v', n ? int(n) : '—'));
      t.setAttribute('aria-label', `${a.name}: ${n} ахлагч`);
      t.setAttribute('aria-pressed', String(st.sel === a.name));
      hover(t, () => { const s = summarize(groups.get(a.name)); return [a.name, `${int(n)} ахлагч · ${pct(n, st.data.rows.length)}%`, n ? `Эмэгтэй ${pct(s.f, s.f + s.m)}% · дундаж нас ${s.avgAge == null ? '—' : s.avgAge.toFixed(1)}` : 'Бүртгэл алга']; });
      t.addEventListener('click', () => select(st.sel === a.name ? '' : a.name));
      grid.append(t);
    });
    const leg = el('div', 'ag-legend');
    leg.append(el('span', null, '0'), Object.assign(el('i', 'ag-ramp'), { title: 'Ахлагчийн тоо' }), el('span', null, int(max)), el('span', 'ag-legend-z', 'Бүртгэлгүй аймаг — саарал'));
    c.append(grid, leg);
    return c;
  }

  /* Аймгийн эрэмбэ — хэвтээ бар */
  function ranking(groups) {
    const c = card('Аймгийн эрэмбэ', 'Ахлагчийн тоогоор');
    const arr = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'mn'));
    const none = st.data.rows.filter((r) => !r.aimag).length;
    if (none) arr.push(['?', st.data.rows.filter((r) => !r.aimag)]);
    const max = Math.max(1, ...arr.map(([, v]) => v.length));
    const list = el('ol', 'ag-rank');
    arr.forEach(([name, v], i) => {
      const li = el('li', `${st.sel === name ? 'is-sel' : ''}${v.length ? '' : ' is-zero'}`);
      const b = el('button', 'ag-rank-b'); b.type = 'button'; b.setAttribute('aria-pressed', String(st.sel === name));
      const bar = el('span', 'ag-bar'); const fill = el('i'); fill.style.width = `${(v.length / max) * 100}%`; bar.append(fill);
      b.append(el('span', 'ag-rank-i', String(i + 1)), el('span', 'ag-rank-n', name === '?' ? 'Аймаг тодорхойгүй' : name), bar, el('b', 'ag-rank-v', int(v.length)), el('span', 'ag-rank-p', `${pct(v.length, st.data.rows.length)}%`));
      b.addEventListener('click', () => select(st.sel === name ? '' : name));
      li.append(b); list.append(li);
    });
    c.append(list);
    return c;
  }

  function hbars(title, sub, items, total) {
    const c = card(title, sub, 'ag-mini');
    const max = Math.max(1, ...items.map((x) => x[1]));
    const ul = el('ul', 'ag-hb');
    items.forEach(([label, v, color]) => {
      const li = el('li'); const bar = el('span', 'ag-bar'); const f = el('i'); f.style.width = `${(v / max) * 100}%`; if (color) f.style.background = color; bar.append(f);
      li.append(el('span', 'ag-hb-l', label), bar, el('b', null, int(v)), el('span', 'ag-hb-p', `${pct(v, total)}%`));
      hover(li, () => [label, `${int(v)} хүн · ${pct(v, total)}%`]);
      ul.append(li);
    });
    c.append(ul);
    return c;
  }

  function demographics() {
    const rows = scope(), s = summarize(rows);
    const where = st.sel ? (st.sel === '?' ? 'Аймаг тодорхойгүй' : st.sel) : 'Бүх аймаг';
    const wrap = el('div', 'ag-demo');
    // Хүйс — нэг баганат 100% бар
    const g = card('Хүйс', `${where} · ${int(s.n)} ахлагч`, 'ag-mini');
    const tot = s.f + s.m;
    const seg = el('div', 'ag-split');
    [['Эрэгтэй', s.m, 'var(--series-1)'], ['Эмэгтэй', s.f, 'var(--series-2)']].forEach(([l, v, col]) => {
      if (!v) return; const i = el('i'); i.style.flexGrow = String(v); i.style.background = col; hover(i, () => [l, `${int(v)} · ${pct(v, tot)}%`]); seg.append(i);
    });
    const lg = el('div', 'ag-split-lg');
    [['Эрэгтэй', s.m, 'var(--series-1)'], ['Эмэгтэй', s.f, 'var(--series-2)']].forEach(([l, v, col]) => {
      const d = el('div'); const sw = el('i'); sw.style.background = col; d.append(sw, el('span', null, l), el('b', null, `${pct(v, tot)}%`), el('small', null, `${int(v)} хүн`)); lg.append(d);
    });
    g.append(seg, lg);
    if (s.g0) g.append(el('p', 'ag-foot', `${int(s.g0)} хүний хүйс тодорхойгүй`));
    // Нас
    const B = [['≤17', (a) => a <= 17], ['18', (a) => a === 18], ['19', (a) => a === 19], ['20', (a) => a === 20], ['21', (a) => a === 21], ['22', (a) => a === 22], ['23–25', (a) => a >= 23 && a <= 25], ['26+', (a) => a >= 26]];
    const ages = rows.map((r) => r.age).filter((a) => a != null);
    const ageCard = hbars('Нас', `${int(ages.length)} хүний насаар${rows.some((r) => r.ageSrc === 'reg') ? ' (зарим нь РД-ээс)' : ''}`, B.map(([l, f]) => [l, ages.filter(f).length]), ages.length);
    // Хөдөлгөөн
    const mv = new Map(); rows.forEach((r) => { const k = r.move || 'Тодорхойгүй'; mv.set(k, (mv.get(k) || 0) + 1); });
    const mvCard = hbars('Хөдөлгөөний төрөл', where, [...mv.entries()].sort((a, b) => (a[0] === 'Тодорхойгүй') - (b[0] === 'Тодорхойгүй') || b[1] - a[1]).slice(0, 8), rows.length);
    // Сошиал, утас
    const soc = hbars('Холбоо барих', where, [['Утасны дугаар', s.phone], ['Facebook холбоос', s.fb], ['Facebook нэр (холбоосгүй)', s.fbName], ['Instagram', s.ig], ['Анкет 100%', s.ankFull]], rows.length);
    wrap.append(g, ageCard, mvCard, soc);
    return wrap;
  }

  /* Аймгийн хүснэгт (график бүрийн хүснэгтэн хувилбар) */
  function table(groups) {
    const c = card('Аймгийн хүснэгт', 'Мөр дээр дарж шүүнэ');
    const wrap = el('div', 'ub-tablewrap adm-wrap'); const t = el('table', 'ub-table adm-table ag-table');
    const tr = el('tr');
    [['Аймаг'], ['Ахлагч', 'n'], ['Хувь', 'n'], ['Эмэгтэй', 'n'], ['Дундаж нас', 'n'], ['Утастай', 'n'], ['Facebook', 'n'], ['Instagram', 'n'], ['Анкет 100%', 'n']]
      .forEach(([h, cls]) => { const th = el('th', cls || null, h); th.scope = 'col'; tr.append(th); });
    const th = el('thead'); th.append(tr); const tb = el('tbody');
    const total = st.data.rows.length;
    const rowFor = (name, rows, cls) => {
      const s = summarize(rows); const r = el('tr', cls || (st.sel === name ? 'is-sel' : ''));
      const nm = el('td', 'adm-name', name === '?' ? 'Аймаг тодорхойгүй' : name);
      r.append(nm, el('td', 'n', int(s.n)), el('td', 'n', `${pct(s.n, total)}%`), el('td', 'n', s.n ? `${pct(s.f, s.f + s.m)}%` : '—'),
        el('td', 'n', s.avgAge == null ? '—' : s.avgAge.toFixed(1)), el('td', 'n', s.n ? `${pct(s.phone, s.n)}%` : '—'), el('td', 'n', s.n ? `${pct(s.fb, s.n)}%` : '—'),
        el('td', 'n', s.n ? `${pct(s.ig, s.n)}%` : '—'), el('td', 'n', s.ank ? `${pct(s.ankFull, s.ank)}%` : '—'));
      if (name && !cls) { r.tabIndex = 0; r.addEventListener('click', () => select(st.sel === name ? '' : name)); r.addEventListener('keydown', (e) => { if (e.key === 'Enter') select(st.sel === name ? '' : name); }); }
      return r;
    };
    [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'mn')).forEach(([n, v]) => tb.append(rowFor(n, v)));
    const none = st.data.rows.filter((r) => !r.aimag); if (none.length) tb.append(rowFor('?', none));
    const tf = el('tfoot'); tf.append(rowFor('Нийт', st.data.rows, 'ag-total'));
    t.append(th, tb, tf); wrap.append(t); c.append(wrap);
    return c;
  }

  function people() {
    const rows = scope();
    const where = st.sel ? (st.sel === '?' ? 'Аймаг тодорхойгүй' : st.sel) : 'Бүх аймаг';
    const c = card(`Ахлагчид — ${where}`, null, 'ag-people');
    const bar = el('div', 'adm-bar');
    const ql = el('label', 'ub-field'); ql.append(el('span', null, 'Хайх')); const q = el('input', 'ub-names-q adm-q'); q.type = 'search'; q.placeholder = 'Нэр, утас, сум, баг'; q.value = st.q; ql.append(q);
    const gl = el('label', 'ub-field'); gl.append(el('span', null, 'Хүйс')); const gs = el('select', 'dash-select');
    [['', 'Бүгд'], ['Эмэгтэй', 'Эмэгтэй'], ['Эрэгтэй', 'Эрэгтэй']].forEach(([v, l]) => gs.append(new Option(l, v))); gs.value = st.gender; gl.append(gs);
    bar.append(ql, gl);
    if (st.sel) { const clr = el('button', 'ub-reset', `✕ ${where}`); clr.type = 'button'; clr.addEventListener('click', () => select('')); bar.append(clr); }
    const sum = el('p', 'adm-sum'); const body = el('div');
    c.append(bar, sum, body);
    const draw = () => {
      const qq = st.q.trim().toLowerCase();
      const list = rows.filter((r) => (!st.gender || r.gender === st.gender) && (!qq || `${r.last} ${r.first} ${r.phone} ${r.soum} ${r.bag} ${r.aimag}`.toLowerCase().includes(qq)));
      sum.textContent = `${int(list.length)} ахлагч${list.length !== rows.length ? ` (${int(rows.length)}-аас)` : ''}`;
      $('ag-xl').disabled = !list.length; $('ag-xl').onclick = () => exportXl(list, where);
      if (!list.length) { body.replaceChildren(el('p', 'adm-empty', 'Тохирох ахлагч алга.')); return; }
      const wrap = el('div', 'ub-tablewrap adm-wrap'); const t = el('table', 'ub-table adm-table ag-ppl');
      const tr = el('tr');
      [['№', 'n'], ['Овог нэр'], ['Нас', 'n'], ['Хүйс'], ['Аймаг'], ['Сум/дүүрэг'], ['Баг/хороо'], ['Утас'], ['Сошиал'], ['Төлөв'], ['Хөдөлгөөн'], ['Анкет', 'n']]
        .forEach(([h, cls]) => { const th = el('th', cls || null, h); th.scope = 'col'; tr.append(th); });
      const thead = el('thead'); thead.append(tr); const tb = el('tbody');
      list.slice(0, st.limit).forEach((r, i) => {
        const row = el('tr');
        const ph = el('td'); if (r.phone) { const a = el('a', null, r.phone); a.href = `tel:${r.phone}`; ph.append(a); } else ph.append(el('span', 'adm-muted', '—'));
        const so = el('td', 'ag-soc');
        if (r.fb) { const a = el('a', 'adm-fb', 'f'); a.href = r.fb; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = `Facebook: ${r.fb}`; so.append(a); }
        else if (r.fbName) so.append(el('span', 'ag-soc-t', `FB: ${r.fbName}`));
        if (r.ig) { const a = el('a', 'ag-ig', 'ig'); a.href = r.ig; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = `Instagram: ${r.ig}`; so.append(a); }
        const age = el('td', 'n', r.age == null ? '—' : String(r.age)); if (r.ageSrc === 'reg') { age.title = 'Регистрийн дугаараас тооцсон'; age.classList.add('ag-derived'); }
        const gen = el('td', null, r.gender || '—'); if (r.genderSrc === 'reg') { gen.title = 'Регистрийн дугаараас тооцсон'; gen.classList.add('ag-derived'); }
        row.append(el('td', 'n', String(i + 1)), el('td', 'adm-name', `${r.last} ${r.first}`.trim()), age, gen, el('td', null, r.aimag || '—'),
          el('td', null, r.soum || '—'), el('td', null, r.bag || '—'), ph, so, el('td', null, r.status || '—'), el('td', null, r.move || '—'), el('td', 'n', r.anket == null ? '—' : `${r.anket}%`));
        tb.append(row);
      });
      t.append(thead, tb); wrap.append(t);
      const out = [wrap];
      if (list.length > st.limit) { const more = el('button', 'ann-all', `Дахиад харуулах (${int(list.length - st.limit)} үлдсэн)`); more.type = 'button'; more.addEventListener('click', () => { st.limit += PAGE; draw(); }); out.push(more); }
      body.replaceChildren(...out);
    };
    let qt = 0;
    q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { st.q = q.value; st.limit = PAGE; draw(); }, 120); });
    gs.addEventListener('change', () => { st.gender = gs.value; st.limit = PAGE; draw(); });
    draw();
    return c;
  }

  function quality() {
    const m = st.data.meta || {}, s = m.stats || {};
    const items = [
      [s.empty, 'хоосон мөр (зөвхөн дугаартай) — тоолоогүй'], [s.dupes, 'давхардсан регистр — нэгийг нь үлдээв'], [s.noAimag, 'хүний аймаг тодорхойгүй'],
      [s.noPhone, 'хүнд хүчинтэй утас алга'], [s.ageFromReg, 'хүний насыг регистрээс тооцов'], [s.genderFromReg, 'хүний хүйсийг регистрээс тооцов'], [s.regInvalid, 'регистр буруу хэлбэртэй'],
    ].filter(([v]) => v);
    if (!items.length) return null;
    const c = card('Өгөгдлийн чанар', 'Excel оруулахад илэрсэн. Эх файлдаа засаад дахин оруулбал шинэчлэгдэнэ.', 'ag-quality');
    const ul = el('ul', 'ag-q'); items.forEach(([v, t]) => { const li = el('li'); li.append(el('b', null, int(v)), document.createTextNode(` ${t}`)); ul.append(li); });
    c.append(ul);
    if (s.dupeNames && s.dupeNames.length) { const d = el('details', 'ag-dupes'); d.append(el('summary', null, 'Давхардсан хүмүүс'), el('p', null, s.dupeNames.join(', '))); c.append(d); }
    return c;
  }

  function render() {
    const body = $('ag-body');
    const meta = st.data && st.data.meta;
    $('ag-meta').textContent = meta ? `Сүүлд шинэчилсэн: ${stamp(meta.t)} · ${meta.by || ''}${meta.file ? ` · ${meta.file}` : ''}` : 'Бүртгэл оруулаагүй байна. «Excel оруулах» товчоор «SDS 1000 ахлагчийн нэгдсэн бүртгэл» файлаа сонгоно уу.';
    if (!st.data || !st.data.rows.length) { body.replaceChildren(); $('ag-xl').disabled = true; return; }
    const groups = byAimag();
    const top = el('div', 'ag-row ag-row-map'); top.append(tileMap(groups), ranking(groups));
    const q = quality();
    body.replaceChildren(...[kpis(), top, demographics(), table(groups), people(), q].filter(Boolean));
  }
  function select(name) { st.sel = name; st.limit = PAGE; hideTip(); const y = window.scrollY; render(); window.scrollTo(0, y); }

  function exportXl(list, where) {
    if (!window.UBXlsx) { alert('Хуудсыг Ctrl+F5-аар шинэчилнэ үү.'); return; }
    const HEAD = ['№', 'Овог', 'Нэр', 'Нас', 'Хүйс', 'Аймаг/нийслэл', 'Сум/дүүрэг', 'Баг/хороо', 'Үүр', 'Утас', 'Төлөв', 'Хөдөлгөөн', 'Хөдөлгөөний он', 'Анкет %', 'Facebook', 'Instagram'];
    const W = [5, 16, 16, 6, 10, 14, 16, 20, 10, 11, 12, 20, 10, 8, 40, 36];
    window.UBXlsx.download(`akhlagch_${where === 'Бүх аймаг' ? 'buh' : where}_${new Date().toISOString().slice(0, 10)}.xlsx`, 'Ахлагчид', HEAD,
      list.map((r, i) => [i + 1, r.last, r.first, r.age, r.gender || '', r.aimag, r.soum, r.bag, r.cell, r.phone, r.status, r.move, r.year, r.anket, r.fb || r.fbName || '', r.ig || r.igName || '']), W);
  }

  /* ---------- Ачаалах, Excel оруулах ---------- */
  function load(force) {
    if (st.loading || (st.loaded && !force)) return;
    st.loading = true;
    fetch('/api/leaders', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      st.loading = false;
      if (status === 401) { location.assign('/admin-login?next=/admin%23aimag'); return; }
      if (status === 503) { $('ag-meta').textContent = 'Хадгалах сан (Upstash Redis) холбогдоогүй байна.'; return; }
      if (status !== 200) { $('ag-meta').textContent = 'Ачаалж чадсангүй. Дахин оролдоно уу.'; return; }
      st.loaded = true; st.data = d && d.rows ? d : { meta: null, rows: [] }; render();
    }).catch(() => { st.loading = false; $('ag-meta').textContent = 'Сервертэй холбогдож чадсангүй.'; });
  }

  function preview(file, parsed) {
    const box = $('ag-preview'); const { rows, stats } = parsed;
    const cnt = new Map(); rows.forEach((r) => cnt.set(r.aimag || '?', (cnt.get(r.aimag || '?') || 0) + 1));
    const covered = AIM().filter((a) => a.name !== 'Улаанбаатар' && cnt.get(a.name)).length;
    box.replaceChildren();
    box.append(el('b', null, `«${file.name}» — ${int(rows.length)} ахлагч уншигдлаа`),
      el('p', null, `${covered}/21 аймаг, Улаанбаатар ${int(cnt.get('Улаанбаатар') || 0)} · хоосон мөр ${int(stats.empty)} · давхардсан регистр ${int(stats.dupes)} (хасав) · аймаг тодорхойгүй ${int(stats.noAimag)}`),
      el('p', 'ag-preview-note', 'Хадгалбал одоогийн бүртгэлийг бүрэн солино. Регистрийн дугаар серверт хадгалагдахгүй.'));
    const row = el('div', 'ag-preview-btns');
    const save = el('button', 'ub-mdlg-btn is-brand', 'Хадгалах'); save.type = 'button';
    const cancel = el('button', 'ub-mdlg-btn', 'Болих'); cancel.type = 'button';
    const msg = el('span', 'ann-msg');
    cancel.addEventListener('click', () => { box.hidden = true; st.pending = null; });
    save.addEventListener('click', async () => {
      save.disabled = true; msg.textContent = 'Хадгалж байна…'; msg.className = 'ann-msg';
      try {
        const r = await fetch('/api/leaders', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'replace', rows, meta: { file: file.name, sheet: parsed.sheet, stats } }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error === 'storage_not_configured' ? 'Хадгалах сан холбогдоогүй байна.' : d.error === 'too_many' ? 'Мөр хэт олон байна (5000-аас их).' : 'Хадгалж чадсангүй.');
        box.hidden = true; st.pending = null; st.sel = ''; st.q = ''; st.gender = '';
        load(true);
      } catch (e) { msg.textContent = e.message; msg.className = 'ann-msg is-err'; save.disabled = false; }
    });
    row.append(msg, cancel, save); box.append(row); box.hidden = false;
  }

  function mount() {
    if (!mount.wired) {
      mount.wired = true;
      $('ag-file').addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0]; e.target.value = '';
        if (!f) return;
        const box = $('ag-preview'); box.hidden = false; box.replaceChildren(el('p', null, `«${f.name}» уншиж байна…`));
        try {
          if (!('DecompressionStream' in window)) throw new Error('Энэ хөтөч Excel уншиж чадахгүй. Chrome, Edge, Safari-ийн шинэ хувилбарыг ашиглана уу.');
          if (f.size > 15 * 1024 * 1024) throw new Error('Файл хэт том байна (15 МБ-аас их).');
          const { sheet, rows } = await window.UBXlsxRead.read(await f.arrayBuffer());
          const parsed = window.UBLeaders.clean(rows); parsed.sheet = sheet;
          if (!parsed.rows.length) throw new Error('Файлаас ахлагч олдсонгүй. «Овог нэр», «Аймаг/нийслэл» гэсэн баганатай эсэхийг шалгана уу.');
          preview(f, parsed);
        } catch (err) { box.replaceChildren(el('p', 'ann-msg is-err', err && err.message && !/^[a-z_]+$/.test(err.message) ? err.message : 'Файлыг уншиж чадсангүй. .xlsx файл эсэхийг шалгана уу.')); }
      });
    }
    load(false);
  }

  window.UBAimag = { mount };
})();

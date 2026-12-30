/*
 * ann.js — үйл ажиллагааны зарлалыг харуулах (дашбоардын «Гишүүний мэдээлэл» цонх, гишүүний /me хуудас).
 * window.UBAnn = { load(force) → Promise<{items, storage}|null>, section(data, opts) → HTMLElement, feed(data, opts) → HTMLElement, mountFeed(box), invalidate() }
 * feed — нүүр хуудасны хамгийн дээд «Зар мэдээлэл»: хамгийн сүүлд нийтэлсэн зарлал том, дараагийн 2 нь жижиг.
 *   Дашбоардын #ub-news (зөвхөн гишүүнд), /me-ийн #me-news-д автоматаар суурилагдаж 2 минут тутам шинэчлэгдэнэ.
 */
(function () {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const MONTH = ['1-р сар', '2-р сар', '3-р сар', '4-р сар', '5-р сар', '6-р сар', '7-р сар', '8-р сар', '9-р сар', '10-р сар', '11-р сар', '12-р сар'];
  const SHOW = 3;          // эхэндээ харуулах тоо
  const LONG = 220;        // үүнээс урт агуулгыг хураана
  const NEW_DAYS = 3;      // «Шинэ» тэмдэг
  let cached = null, at = 0;

  function load(force) {
    if (!force && cached && Date.now() - at < 60000) return cached;
    at = Date.now();
    cached = fetch('/api/announcements', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d) => { if (!d) cached = null; return d; });
    return cached;
  }
  const invalidate = () => { cached = null; };

  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  function card(a) {
    const past = a.date && a.date < today();
    const li = el('li', `ann-item${past ? ' is-past' : ''}`);
    const badge = el('div', 'ann-date');
    if (a.date) {
      const [, m, d] = a.date.split('-').map(Number);
      badge.append(el('b', null, String(d)), el('span', null, MONTH[m - 1]));
    } else {
      badge.classList.add('is-icon');
      badge.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Zm12-3a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14"/></svg>';
    }
    const main = el('div', 'ann-main');
    const tr = el('div', 'ann-titlerow');
    tr.append(el('h4', 'ann-title', a.title));
    if (past) tr.append(el('span', 'ann-tag is-past', 'Болж өнгөрсөн'));
    else if (a.t && Date.now() - Date.parse(a.t) < NEW_DAYS * 86400000) tr.append(el('span', 'ann-tag', 'Шинэ'));
    main.append(tr);
    const meta = [a.date, a.time, a.place].filter(Boolean);
    if (meta.length) main.append(el('p', 'ann-meta', meta.join(' · ')));
    const body = el('p', 'ann-body', a.body);
    main.append(body);
    if (a.body && a.body.length > LONG) {
      body.classList.add('is-clamped');
      const more = el('button', 'ann-more', 'Дэлгэрэнгүй'); more.type = 'button';
      more.addEventListener('click', () => { const c = body.classList.toggle('is-clamped'); more.textContent = c ? 'Дэлгэрэнгүй' : 'Хураах'; });
      main.append(more);
    }
    li.append(badge, main);
    return li;
  }

  /* opts: { cls: нэмэлт класс, heading: гарчиг, empty: хоосон үеийн текст (null бол хэсгийг нуух) } */
  function section(data, opts) {
    const o = opts || {};
    const items = (data && data.items) || [];
    const sec = el('section', `ann${o.cls ? ` ${o.cls}` : ''}`);
    const head = el('div', 'ann-head');
    head.append(el('h3', 'ann-h', o.heading || 'Үйл ажиллагааны зарлал'));
    if (items.length) head.append(el('span', 'ann-count', String(items.length)));
    sec.append(head);
    if (!data) { sec.append(el('p', 'ann-empty', 'Зарлалыг ачаалж чадсангүй.')); return sec; }
    if (!items.length) {
      if (o.empty === null) { sec.hidden = true; return sec; }
      sec.append(el('p', 'ann-empty', o.empty || 'Одоогоор зарлал алга.'));
      return sec;
    }
    const ul = el('ul', 'ann-list');
    items.forEach((a, i) => { const li = card(a); if (i >= SHOW) li.hidden = true; ul.append(li); });
    sec.append(ul);
    if (items.length > SHOW) {
      const all = el('button', 'ann-all', `Бүгдийг харах (${items.length})`); all.type = 'button';
      all.addEventListener('click', () => {
        const open = all.dataset.open !== '1';
        ul.querySelectorAll('.ann-item').forEach((li, i) => { li.hidden = !open && i >= SHOW; });
        all.dataset.open = open ? '1' : '0';
        all.textContent = open ? 'Цөөнийг харуулах' : `Бүгдийг харах (${items.length})`;
      });
      sec.append(all);
    }
    return sec;
  }

  /* ---------- Нүүрний «Зар мэдээлэл» ---------- */
  const MEGA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Zm12-3a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14"/></svg>';
  const FOLD_KEY = 'ub.annFold.v1'; // хураасан үеийн хамгийн сүүлийн зарлалын хугацаа — шинэ зарлал ирвэл дахин дэлгэгдэнэ
  const isNew = (a) => a.t && Date.now() - Date.parse(a.t) < NEW_DAYS * 86400000;
  function featured(a) {
    const past = a.date && a.date < today();
    const art = el('article', `ann-feat${past ? ' is-past' : ''}`);
    const top = el('div', 'ann-feat-top');
    const lab = el('span', 'ann-feat-lab', isNew(a) && !past ? 'Шинэ зарлал' : past ? 'Болж өнгөрсөн' : 'Сүүлийн зарлал');
    top.append(lab);
    if (a.t) { const tm = el('time', 'ann-feat-t', String(a.t).slice(0, 10)); tm.dateTime = a.t; top.append(tm); }
    const h = el('h3', 'ann-feat-h', a.title);
    art.append(top, h);
    const meta = [];
    if (a.date) { const [, m, d] = a.date.split('-').map(Number); meta.push(`${MONTH[m - 1]}ын ${d}`); }
    if (a.time) meta.push(a.time); if (a.place) meta.push(a.place);
    if (meta.length) art.append(el('p', 'ann-feat-meta', meta.join(' · ')));
    const body = el('p', 'ann-feat-body', a.body); art.append(body);
    if (a.body && a.body.length > 320) {
      body.classList.add('is-clamped');
      const more = el('button', 'ann-more', 'Дэлгэрэнгүй'); more.type = 'button';
      more.addEventListener('click', () => { const c = body.classList.toggle('is-clamped'); more.textContent = c ? 'Дэлгэрэнгүй' : 'Хураах'; });
      art.append(more);
    }
    return art;
  }
  function feed(data, opts) {
    const o = opts || {};
    const items = (data && data.items) || [];
    const sec = el('section', `ann-feed${o.cls ? ` ${o.cls}` : ''}`);
    sec.setAttribute('aria-label', 'Зар мэдээлэл');
    if (!items.length) { sec.hidden = true; return sec; }
    const head = el('div', 'ann-feed-head');
    const ic = el('span', 'ann-feed-ic'); ic.innerHTML = MEGA;
    const tx = el('div', 'ann-feed-tx'); tx.append(el('h2', 'ann-feed-h', 'Зар мэдээлэл'));
    const fresh = items.filter((a) => isNew(a) && !(a.date && a.date < today())).length;
    tx.append(el('p', 'ann-feed-sub', fresh ? `${fresh} шинэ зарлал` : `Нийт ${items.length} зарлал`));
    const fold = el('button', 'ann-fold'); fold.type = 'button';
    head.append(ic, tx, fold);
    const bodyBox = el('div', 'ann-feed-body');
    bodyBox.id = `ann-feed-${Math.random().toString(36).slice(2, 8)}`;
    fold.setAttribute('aria-controls', bodyBox.id);
    bodyBox.append(featured(items[0]));
    const rest = items.slice(1);
    if (rest.length) {
      const ul = el('ul', 'ann-list ann-feed-list');
      rest.forEach((a, i) => { const li = card(a); if (i >= 2) li.hidden = true; ul.append(li); });
      bodyBox.append(ul);
      if (rest.length > 2) {
        const all = el('button', 'ann-all', `Бүх зарлал (${items.length})`); all.type = 'button';
        all.addEventListener('click', () => {
          const open = all.dataset.open !== '1';
          ul.querySelectorAll('.ann-item').forEach((li, i) => { li.hidden = !open && i >= 2; });
          all.dataset.open = open ? '1' : '0';
          all.textContent = open ? 'Цөөнийг харуулах' : `Бүх зарлал (${items.length})`;
        });
        bodyBox.append(all);
      }
    }
    const latest = String(items[0].t || '');
    let folded = false;
    try { folded = localStorage.getItem(FOLD_KEY) === latest && !!latest; } catch (e) { /* */ }
    const paint = () => { bodyBox.hidden = folded; sec.classList.toggle('is-folded', folded); fold.textContent = folded ? 'Дэлгэх' : 'Хураах'; fold.setAttribute('aria-expanded', String(!folded)); };
    fold.addEventListener('click', () => { folded = !folded; try { if (folded) localStorage.setItem(FOLD_KEY, latest); else localStorage.removeItem(FOLD_KEY); } catch (e) { /* */ } paint(); });
    paint();
    sec.append(head, bodyBox);
    return sec;
  }
  /* box-д суулгаж, 2 минут тутам (хуудас нээлттэй үед) шинэ зарлал байвал дахин зурна */
  function mountFeed(box, opts) {
    if (!box || box.dataset.mounted) return;
    box.dataset.mounted = '1';
    let sig = '';
    const draw = (force) => load(force).then((d) => {
      if (!d) return;
      const s = (d.items || []).map((a) => `${a.id}:${a.u || a.t}`).join('|');
      if (s === sig) return; sig = s;
      const f = feed(d, opts);
      box.replaceChildren(...(f.hidden ? [] : [f]));
      box.hidden = f.hidden;
    });
    draw(false);
    setInterval(() => { if (document.visibilityState === 'visible') draw(true); }, 120000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - at > 60000) draw(true); });
  }
  // Дашбоард: зөвхөн нэвтэрсэн гишүүнд (session.js → ub:role)
  const dash = document.getElementById('ub-news');
  if (dash) document.addEventListener('ub:role', (e) => { if (e.detail && e.detail.role === 'member') mountFeed(dash); });

  window.UBAnn = { load, section, invalidate, card, feed, mountFeed };
})();

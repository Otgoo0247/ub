/*
 * admin-shell.js — админ хэсгийн (/admin) бүтэц: хажуугийн цэс, дээд мөр (хайлт Ctrl K, мэдэгдэл, хэрэглэгч),
 * хуудас хоорондын шилжилт (#samb, #salbar, #gishuun[/erh], #arga, #irts[/<арга хэмжээ>], #zarlal, #soshial, #erembe, #tailan, #tokhirgoo …)
 * ба шинэ хуудсууд: Хяналтын самбар, Арга хэмжээ, Эрэмбэ, Сошиал хяналт, Тайлан.
 * Өгөгдөл: admin.js (window.UBAdmin — бүртгэл, ирц, эрх), ann.js (зарлал), /api/leaders (ахлагчдын тоо), /api/settings.
 * Шинэ өгөгдөл үүсгэхгүй — бүгд одоо байгаа API-аас.
 */
(function () {
  'use strict';
  const UI = window.UBAdmUI, A = () => window.UBAdmin;
  if (!UI) return;
  const { el, icon, int, pill, dateTile } = UI;
  const $ = (id) => document.getElementById(id);
  const byMn = (a, b) => String(a).localeCompare(String(b), 'mn');
  const p2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const today = () => ymd(new Date());
  const norm = (c) => String(c || '').toUpperCase().replace(/[\s-]/g, '');
  const rel = (iso) => {
    const t = Date.parse(iso); if (Number.isNaN(t)) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'дөнгөж сая'; if (m < 60) return `${m} мин өмнө`;
    const h = Math.round(m / 60); if (h < 24) return `${h} цагийн өмнө`;
    const d = Math.round(h / 24); if (d === 1) return 'өчигдөр'; if (d < 7) return `${d} өдрийн өмнө`;
    return String(iso).slice(0, 10);
  };
  const xl = (...a) => { if (!window.UBXlsx) { alert('Хуудсыг Ctrl+F5-аар шинэчилнэ үү.'); return; } window.UBXlsx.download(...a); };

  /* Дүрсүүдийг байршуулах */
  const paintIcons = (root) => (root || document).querySelectorAll('.adm-ic[data-ic]').forEach((s) => { if (!s.firstChild) s.innerHTML = UI.ICON[s.dataset.ic] || ''; });
  paintIcons();

  /* ---------- Өгөгдлийн эх ---------- */
  const D = { rows: null, ann: null, att: null, leaders: null, cfg: null };
  const waiters = [];
  const changed = () => { waiters.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); };
  document.addEventListener('adm:rows', (e) => { D.rows = e.detail; changed(); });
  document.addEventListener('adm:att', (e) => { D.att = e.detail; changed(); });
  document.addEventListener('adm:ann', (e) => { D.ann = e.detail; changed(); });
  document.addEventListener('adm:tasks', (e) => { D.tasks = e.detail; changed(); });
  document.addEventListener('adm:surveys', (e) => { D.surveys = e.detail; badges(); });
  if (A() && A().rows()) D.rows = A().rows();
  let annP = null, attP = null, leadP = null, cfgP = null;
  const needAnn = () => annP || (annP = (window.UBAnn ? window.UBAnn.load(true) : Promise.resolve(null)).then((d) => { if (d) { D.ann = d; changed(); } return d; }));
  const needAtt = () => attP || (attP = (A() ? A().loadAtt() : Promise.resolve(null)) || Promise.resolve(null));
  const needLeaders = () => leadP || (leadP = fetch('/api/leaders', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => { D.leaders = d ? { n: (d.rows || []).length, t: d.meta && d.meta.t } : { n: null }; changed(); return D.leaders; }));
  const needCfg = () => cfgP || (cfgP = fetch('/api/settings', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => { D.cfg = d; changed(); return d; }));

  /* Арга хэмжээ = огноотой зарлал; ирцийг зарлалын id-гаар тоолно */
  function events() {
    const items = (D.ann && D.ann.items) || [];
    const cnt = new Map();
    (D.att || []).forEach((r) => { if (r.event && r.event !== 'general') { cnt.set(r.event, (cnt.get(r.event) || 0) + 1); } });
    const t = today();
    return items.filter((a) => a.date).map((a) => {
      const status = a.date > t ? 'plan' : a.date === t ? 'today' : 'done';
      return { ...a, status, n: cnt.get(a.id) || 0 };
    }).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  }
  const STATUS = { plan: ['Төлөвлөсөн', 'blue'], today: ['Өнөөдөр', 'amber'], done: ['Зохион байгуулсан', 'green'] };

  /* ---------- Хуудаснууд, шилжилт ---------- */
  let homePts = null; // нүүрний онооны жагсаалт: null — ачаалаагүй, 'err' — эрхгүй/алдаа, эсвэл /api/points хариу
  const PAGES = {
    samb: 'Хяналтын самбар', hunam: 'Хүн ам, гишүүнчлэл', salbar: 'Салбарын сүлжээ', gishuun: 'Гишүүнчлэл', surguuli: 'Сургууль, ЕБС', dotuur: 'Дотуур байр',
    arga: 'Арга хэмжээ', irts: 'Ирц бүртгэл', zarlal: 'Зар мэдээлэл', khuanli: 'Хуанли', sudalgaa: 'Судалгаа', soshial: 'Сошиал хяналт', onoo: 'Оноо', erembe: 'Эрэмбэ', tailan: 'Тайлан', tokhirgoo: 'Тохиргоо',
  };
  const ALIAS = { urisan: 'gishuun', erh: 'gishuun/erh', aimag: 'salbar' };
  let cur = '';
  function parse() {
    let h = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (ALIAS[h]) h = ALIAS[h];
    const [page, ...rest] = h.split('/');
    return PAGES[page] ? { page, arg: rest.join('/') } : { page: 'samb', arg: '' };
  }
  function go(hash) { if (location.hash === `#${hash}`) route(); else location.hash = hash; }

  function route() {
    const { page, arg } = parse();
    document.querySelectorAll('.adm-page').forEach((s) => { s.hidden = s.dataset.page !== page; });
    document.querySelectorAll('.adm-nav-a[data-nav]').forEach((a) => {
      const on = a.dataset.nav === page; a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = `${PAGES[page]} · Админ`;
    if (page !== cur) window.scrollTo(0, 0);
    cur = page;
    closeSide();
    const api = A();
    if (page === 'samb') { needAnn(); needAtt(); needLeaders(); renderHome(); }
    if (page === 'hunam' && window.dash) requestAnimationFrame(() => { window.dash.refresh(); window.dispatchEvent(new Event('resize')); });
    if (page === 'salbar' && api) api.mountAimag();
    if (page === 'gishuun') subnav(arg === 'erh' || arg === 'nam' ? arg : 'urisan');
    if (page === 'arga') { needAnn(); needAtt(); renderEvents(); }
    if (page === 'irts' && api) { Promise.resolve(needAtt()).then(() => api.setAttEvent(arg || '')); }
    if (page === 'zarlal' && api) { const p = api.mountAnn(); if (arg && p) p.then(() => (arg === 'new' ? window.UBAnnAdmin.focusNew() : arg.startsWith('new:') ? window.UBAnnAdmin.focusNew(arg.slice(4)) : window.UBAnnAdmin.edit(arg))); }
    if (page === 'khuanli' && window.UBCal) window.UBCal.show(arg);
    if (page === 'sudalgaa' && window.UBSurvey) window.UBSurvey.show(arg);
    if (page === 'soshial') { needCfg(); renderSoc(); }
    if (page === 'erembe') rerank();
    if (page === 'onoo' && window.UBPoints) window.UBPoints.show(arg);
    if (page === 'tailan') { needAnn(); needAtt(); renderReports(); if (window.UBReport) window.UBReport.mount(); }
    if (page === 'tokhirgoo') { if (api) api.loadCfg(); loadSec(); }
  }
  window.addEventListener('hashchange', route);

  /* Гишүүнчлэлийн дэд хэсэг */
  function subnav(which) {
    document.querySelectorAll('.adm-subnav [data-sub]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sub === which)));
    $('adm-people').hidden = which !== 'urisan';
    $('adm-cred').hidden = which !== 'erh';
    $('adm-mem').hidden = which !== 'nam';
    $('adm-xl').hidden = which !== 'urisan'; $('adm-alltree').hidden = which !== 'urisan';
    if (which === 'erh' && A()) A().loadCred();
    if (which === 'nam' && window.UBAdmMembers) window.UBAdmMembers.show();
  }
  document.querySelectorAll('.adm-subnav [data-sub]').forEach((b) => b.addEventListener('click', () => {
    history.replaceState(null, '', b.dataset.sub === 'urisan' ? '#gishuun' : `#gishuun/${b.dataset.sub}`); subnav(b.dataset.sub);
  }));

  /* ---------- Хажуугийн цэс (гар утсанд гулсдаг) ---------- */
  const side = $('adm-side'), scrim = $('adm-scrim'), burger = $('adm-burger');
  function openSide() { side.classList.add('is-open'); scrim.hidden = false; burger.setAttribute('aria-expanded', 'true'); }
  function closeSide() { side.classList.remove('is-open'); scrim.hidden = true; burger.setAttribute('aria-expanded', 'false'); }
  burger.addEventListener('click', () => (side.classList.contains('is-open') ? closeSide() : openSide()));
  scrim.addEventListener('click', closeSide);

  /* ---------- Цонхнууд: мэдэгдэл, хэрэглэгч ---------- */
  function popup(btn, box, onOpen) {
    const close = () => { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = box.hidden;
      document.querySelectorAll('.adm-pop').forEach((p) => { if (p !== box) p.hidden = true; });
      box.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      if (open && onOpen) onOpen();
    });
    document.addEventListener('click', (e) => { if (!box.hidden && !box.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { close(); btn.focus(); } });
    box.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  }
  popup($('adm-userbtn'), $('adm-umenu'));

  const SEEN = 'ubadm.seen';
  const seenAt = () => { try { return localStorage.getItem(SEEN) || new Date(Date.now() - 86400000).toISOString(); } catch (e) { return new Date(Date.now() - 86400000).toISOString(); } };
  function notes() {
    const since = Date.parse(seenAt());
    const fresh = (D.rows || []).filter((r) => Date.parse(r.t) > since).sort((a, b) => String(b.t).localeCompare(String(a.t)));
    const td = events().filter((e) => e.status === 'today');
    const t = today(), tk = D.tasks || [];
    const late = tk.filter((x) => x.status !== 'done' && x.date < t), dueToday = tk.filter((x) => x.status !== 'done' && x.date === t);
    const pend = homePts && typeof homePts === 'object' ? homePts.pending || 0 : 0;
    return { fresh, td, late, dueToday, pend };
  }
  function paintBell() {
    const { fresh, td, late, dueToday, pend } = notes();
    $('adm-bell-dot').hidden = !(fresh.length || td.length || late.length || dueToday.length || pend);
    $('adm-bell').setAttribute('aria-label', `Мэдэгдэл${fresh.length ? ` — ${fresh.length} шинэ бүртгэл` : ''}`);
  }
  function renderNotes() {
    const { fresh, td, late, dueToday, pend } = notes();
    const box = $('adm-notes');
    const head = el('div', 'adm-pop-h'); head.append(el('b', null, 'Мэдэгдэл'));
    const mark = el('button', 'adm-linkbtn', 'Уншсан болгох'); mark.type = 'button';
    mark.addEventListener('click', () => { try { localStorage.setItem(SEEN, new Date().toISOString()); } catch (e) { /* хувийн горим */ } paintBell(); renderNotes(); });
    if (fresh.length) head.append(mark);
    const list = el('div', 'adm-notes-l');
    td.forEach((e) => {
      const a = el('a', 'adm-note-i'); a.href = `#irts/${e.id}`;
      a.append(icon('calendar', 'adm-note-ic is-amber'));
      const tx = el('span'); tx.append(el('b', null, `Өнөөдөр: ${e.title}`), el('small', null, [e.time, e.place, `${int(e.n)} ирц`].filter(Boolean).join(' · ')));
      a.append(tx); list.append(a);
    });
    if (late.length || dueToday.length) {
      const a = el('a', 'adm-note-i'); a.href = `#khuanli/${today()}`;
      a.append(icon('calcheck', `adm-note-ic${late.length ? ' is-rose' : ''}`));
      const tx = el('span'); tx.append(el('b', null, late.length ? `${late.length} ажил хугацаа хэтэрсэн` : `Өнөөдөр ${dueToday.length} ажил`), el('small', null, [late.length && dueToday.length ? `өнөөдөр ${dueToday.length} ажил` : null, 'Хуанлиас харах'].filter(Boolean).join(' · ')));
      a.append(tx); list.append(a);
    }
    if (pend) {
      const a = el('a', 'adm-note-i'); a.href = '#onoo/claims';
      a.append(icon('megaphone', 'adm-note-ic is-amber'));
      const tx = el('span'); tx.append(el('b', null, `${int(pend)} share шалгах`), el('small', null, 'Батлахад гишүүдэд оноо орно · Оноо хуудас'));
      a.append(tx); list.append(a);
    }
    fresh.slice(0, 6).forEach((r) => {
      const a = el('a', 'adm-note-i'); a.href = '#gishuun';
      a.addEventListener('click', () => { if (A()) A().setPeopleQuery(r.phone || r.name); });
      a.append(icon('userplus', 'adm-note-ic'));
      const tx = el('span'); tx.append(el('b', null, `${r.name} бүртгүүллээ`), el('small', null, [r.inv && r.inv.name ? `урьсан: ${r.inv.name}` : null, rel(r.t)].filter(Boolean).join(' · ')));
      a.append(tx); list.append(a);
    });
    if (fresh.length > 6) { const a = el('a', 'adm-note-more', `+${int(fresh.length - 6)} шинэ бүртгэл — бүгдийг харах`); a.href = '#gishuun'; list.append(a); }
    if (!td.length && !fresh.length && !late.length && !dueToday.length && !pend) list.append(el('p', 'adm-pop-empty', 'Шинэ мэдэгдэл алга.'));
    box.replaceChildren(head, list);
  }
  popup($('adm-bell'), $('adm-notes'), renderNotes);

  /* Хэрэглэгчийн нэр, товчлол */
  document.addEventListener('ub:role', (e) => {
    const u = e.detail && e.detail.session && e.detail.session.admin ? e.detail.session.admin.user : '';
    if (u) $('adm-avatar').textContent = u.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || 'А';
  });

  /* ---------- Хайлт (Ctrl K) ---------- */
  const pal = $('adm-palette'), palQ = $('adm-pal-q'), palL = $('adm-pal-list');
  let palItems = [], palIdx = 0;
  const NAVICON = { samb: 'grid', hunam: 'map', salbar: 'network', gishuun: 'users', surguuli: 'school', dotuur: 'building', arga: 'calendar', irts: 'clipboard', zarlal: 'megaphone', khuanli: 'calcheck', sudalgaa: 'survey', soshial: 'bars', onoo: 'star', erembe: 'trophy', tailan: 'download', tokhirgoo: 'settings' };
  function palBuild() {
    const q = palQ.value.trim().toLowerCase();
    const out = [];
    Object.entries(PAGES).filter(([, t]) => !q || t.toLowerCase().includes(q)).forEach(([k, t]) => out.push({ g: 'Хуудас', ic: NAVICON[k], t, s: '', go: () => go(k) }));
    if (q.length >= 2) {
      (D.rows || []).filter((r) => r.hay.includes(q)).slice(0, 6).forEach((r) => out.push({ g: 'Бүртгүүлэгч', ic: 'userplus', t: r.name, s: [r.where, r.phone].filter(Boolean).join(' · '),
        go: () => { go('gishuun'); A().setPeopleQuery(r.phone || r.name); } }));
      (D.tasks || []).filter((x) => `${x.title} ${x.owner || ''}`.toLowerCase().includes(q)).slice(0, 5).forEach((x) => out.push({ g: 'Ажил', ic: 'calcheck', t: x.title, s: [x.date, x.owner, `${x.progress}%`].filter(Boolean).join(' · '),
        go: () => go(`khuanli/${x.date}`) }));
      events().filter((e) => `${e.title} ${e.place || ''}`.toLowerCase().includes(q)).slice(0, 5).forEach((e) => out.push({ g: 'Арга хэмжээ', ic: 'calendar', t: e.title, s: [e.date, e.place].filter(Boolean).join(' · '),
        go: () => { go('arga'); $('ev-q').value = e.title; ev.q = e.title; renderEvents(); } }));
    }
    palItems = out; palIdx = 0; palPaint();
  }
  function palPaint() {
    let g = '';
    const nodes = [];
    palItems.forEach((it, i) => {
      if (it.g !== g) { g = it.g; nodes.push(el('p', 'adm-pal-g', g)); }
      const b = el('button', `adm-pal-i${i === palIdx ? ' is-on' : ''}`); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === palIdx));
      b.append(icon(it.ic), el('span', 'adm-pal-t', it.t)); if (it.s) b.append(el('small', null, it.s));
      b.addEventListener('click', () => { pal.close(); it.go(); });
      b.addEventListener('mousemove', () => { if (palIdx !== i) { palIdx = i; palPaint(); } });
      nodes.push(b);
    });
    if (!palItems.length) nodes.push(el('p', 'adm-pop-empty', 'Илэрц олдсонгүй.'));
    palL.replaceChildren(...nodes);
    const on = palL.querySelector('.is-on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function palOpen() { palQ.value = ''; palBuild(); pal.showModal(); palQ.focus(); }
  $('adm-search-open').addEventListener('click', palOpen);
  palQ.addEventListener('input', palBuild);
  palQ.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); palPaint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); palPaint(); }
    else if (e.key === 'Enter' && palItems[palIdx]) { e.preventDefault(); const it = palItems[palIdx]; pal.close(); it.go(); }
    else if (e.key === 'Escape') { e.preventDefault(); pal.close(); }
  });
  pal.addEventListener('click', (e) => { if (e.target === pal) pal.close(); });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (pal.open) pal.close(); else palOpen(); } });
  if (/Mac|iPhone|iPad/.test(navigator.platform || '')) document.querySelectorAll('.adm-searchbtn kbd').forEach((k) => { k.textContent = '⌘ K'; });

  /* ---------- Хүснэгтийн туслах ---------- */
  function table(cols, rowsArr, cls) {
    const wrap = el('div', 'adm-twrap');
    const t = el('table', `adm-t${cls ? ` ${cls}` : ''}`);
    const tr = el('tr'); cols.forEach(([h, c]) => { const th = el('th', c || null, h); th.scope = 'col'; tr.append(th); });
    const th = el('thead'); th.append(tr);
    const tb = el('tbody'); rowsArr.forEach((r) => tb.append(r));
    t.append(th, tb); wrap.append(t); return wrap;
  }
  const td = (cls, ...kids) => { const c = el('td', cls || null); kids.forEach((k) => c.append(typeof k === 'string' ? document.createTextNode(k) : k)); return c; };
  const two = (a, b, cls) => { const d = el('div', `adm-two${cls ? ` ${cls}` : ''}`); d.append(el('b', null, a)); if (b) d.append(el('small', null, b)); return d; };
  const cardHead = (title, sub, link) => {
    const h = el('div', 'adm-ch'); const tx = el('div'); tx.append(el('h2', 'adm-h2', title)); if (sub) tx.append(el('p', 'adm-note', sub)); h.append(tx);
    if (link) { const a = el('a', 'adm-more'); a.href = link[1]; a.append(document.createTextNode(link[0]), icon('right')); h.append(a); }
    return h;
  };
  const kindBadge = (k) => (k === 'member' ? pill('Намын гишүүн', 'blue') : k === 'reg' ? pill('Бүртгүүлэгч', 'violet') : pill('Тодорхойгүй', 'gray'));
  const loading = (box, text) => box.replaceChildren(el('p', 'adm-empty', text || 'Ачаалж байна…'));

  /* ---------- Хяналтын самбар ---------- */
  function renderHome() {
    if (cur !== 'samb') return;
    const rows = D.rows, evs = events(), att = D.att || [];
    const t = today(), wk = Date.now() - 7 * 86400000;
    const plan = evs.filter((e) => e.status !== 'done');
    const L = D.leaders;
    $('home-sub').textContent = rows ? `${int(rows.length)} бүртгүүлэгч, ${p2(new Date().getHours())}:${p2(new Date().getMinutes())} цагийн байдлаар` : 'Өгөгдөл ачаалж байна…';
    UI.kpis($('home-kpis'), [
      { icon: 'users', label: 'Нийт бүртгүүлэгч', value: rows ? rows.length : '…', sub: rows ? `сүүлийн 7 хоногт +${int(rows.filter((r) => Date.parse(r.t) >= wk).length)}` : '', brand: true },
      { icon: 'calendar', label: 'Арга хэмжээ', value: D.ann ? evs.length : '…', sub: D.ann ? `${int(plan.length)} төлөвлөсөн · ${int(evs.length - plan.length)} зохион байгуулсан` : '' },
      { icon: 'clipboard', label: 'Нийт ирц', value: D.att ? att.length : '…', sub: D.att ? `өнөөдөр ${int(att.filter((r) => r.date === t).length)} · ${int(new Set(att.map((r) => r.code)).size)} гишүүн` : '' },
      { icon: 'network', label: '21 аймгийн ахлагч', value: L ? (L.n == null ? '—' : L.n) : '…', sub: L && L.n != null ? `1,000 зорилтын ${Math.round((L.n / 1000) * 100)}%` : L ? 'бүртгэл оруулаагүй' : '' }]);
    homeTrend(); homeEvents(evs); homeRecent(); homeTop();
  }

  /* Сүүлийн 30 хоногийн бүртгэл — өдрөөр (нэг цуваа баганан график, hover-оор утга) */
  function homeTrend() {
    const box = $('home-trend');
    const N = 30, days = [];
    for (let i = N - 1; i >= 0; i -= 1) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(ymd(d)); }
    const cnt = new Map(days.map((d) => [d, 0]));
    (D.rows || []).forEach((r) => { const d = ymd(new Date(r.t)); if (cnt.has(d)) cnt.set(d, cnt.get(d) + 1); });
    const vals = days.map((d) => cnt.get(d)), total = vals.reduce((a, b) => a + b, 0), max = Math.max(1, ...vals);
    const head = cardHead('Бүртгэлийн явц', 'Сүүлийн 30 хоног · өдөр бүрийн шинэ бүртгүүлэгч', ['Гишүүнчлэл', '#gishuun']);
    const big = el('div', 'adm-trend-sum'); big.append(el('b', null, D.rows ? `+${int(total)}` : '…'), el('span', null, '30 хоногт'));
    head.insertBefore(big, head.lastChild);
    const W = 720, H = 190, padL = 28, padB = 24, padT = 10, bw = (W - padL) / N;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'adm-trend'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Сүүлийн 30 хоногт ${total} бүртгэл, өдрийн дээд тал ${max}`);
    const step = max <= 4 ? 1 : Math.ceil(max / 4);
    for (let v = 0; v <= max; v += step) {
      const y = H - padB - ((H - padB - padT) * v) / max;
      const ln = document.createElementNS(ns, 'line'); ln.setAttribute('x1', padL); ln.setAttribute('x2', W); ln.setAttribute('y1', y); ln.setAttribute('y2', y); ln.setAttribute('class', v ? 'g' : 'g0'); svg.append(ln);
      const tx = document.createElementNS(ns, 'text'); tx.setAttribute('x', padL - 6); tx.setAttribute('y', y + 4); tx.setAttribute('text-anchor', 'end'); tx.textContent = v; svg.append(tx);
    }
    const tip = el('div', 'adm-tip'); tip.hidden = true;
    vals.forEach((v, i) => {
      const h = ((H - padB - padT) * v) / max, x = padL + i * bw;
      const g = document.createElementNS(ns, 'g');
      const hit = document.createElementNS(ns, 'rect'); hit.setAttribute('x', x); hit.setAttribute('y', padT); hit.setAttribute('width', bw); hit.setAttribute('height', H - padB - padT); hit.setAttribute('class', 'hit');
      const r = document.createElementNS(ns, 'rect'); r.setAttribute('x', x + bw * 0.18); r.setAttribute('width', bw * 0.64);
      r.setAttribute('y', H - padB - Math.max(v ? 3 : 0, h)); r.setAttribute('height', Math.max(v ? 3 : 0, h)); r.setAttribute('rx', Math.min(4, bw * 0.3)); r.setAttribute('class', `b${days[i] === today() ? ' is-today' : ''}`);
      g.append(hit, r);
      if (i % 5 === 4 || i === N - 1) {
        const tx = document.createElementNS(ns, 'text'); tx.setAttribute('x', i === N - 1 ? x + bw : x + bw / 2); tx.setAttribute('y', H - 6); tx.setAttribute('text-anchor', i === N - 1 ? 'end' : 'middle'); tx.textContent = days[i].slice(5).replace('-', '.'); g.append(tx);
      }
      g.addEventListener('mouseenter', () => { tip.hidden = false; tip.replaceChildren(el('b', null, `${int(v)} бүртгэл`), el('span', null, days[i])); r.classList.add('is-hover');
        const bx = svg.getBoundingClientRect(), wr = box.getBoundingClientRect(), px = bx.left - wr.left + ((x + bw / 2) / W) * bx.width;
        tip.style.left = `${px}px`; tip.style.top = `${bx.top - wr.top + ((H - padB - h) / H) * bx.height - 8}px`; });
      g.addEventListener('mouseleave', () => { tip.hidden = true; r.classList.remove('is-hover'); });
      svg.append(g);
    });
    const wrap = el('div', 'adm-trend-w'); wrap.append(svg, tip);
    box.replaceChildren(head, D.rows ? wrap : el('p', 'adm-empty', 'Ачаалж байна…'));
  }

  function evRow(e, compact) {
    const a = el('a', 'adm-evi'); a.href = e.status === 'plan' ? `#zarlal/${e.id}` : `#irts/${e.id}`;
    const tx = el('div', 'adm-evi-tx'); tx.append(el('b', null, e.title), el('small', null, [e.time, e.place].filter(Boolean).join(' · ') || e.date));
    const [lab, tone] = STATUS[e.status];
    const r = el('div', 'adm-evi-r'); r.append(pill(lab, tone)); if (!compact && e.status !== 'plan') r.append(el('small', null, `${int(e.n)} ирц`));
    tx.append(r); a.append(dateTile(e.date), tx); return a;
  }
  function homeEvents(evs) {
    const box = $('home-events');
    const head = cardHead('Ойрын арга хэмжээ', 'Огноотой зарлалууд', ['Бүгд', '#arga']);
    if (!D.ann) { box.replaceChildren(head, el('p', 'adm-empty', 'Ачаалж байна…')); return; }
    let list = evs.filter((e) => e.status !== 'done').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))).slice(0, 4);
    let note = null;
    if (!list.length) { list = evs.slice(0, 3); if (list.length) note = el('p', 'adm-note adm-mt', 'Төлөвлөсөн арга хэмжээ алга — сүүлд болсон:'); }
    const ul = el('div', 'adm-evlist'); list.forEach((e) => ul.append(evRow(e)));
    const add = el('a', 'adm-btn adm-btn-block'); add.href = '#zarlal/new'; add.append(icon('plus'), el('span', null, 'Арга хэмжээ нэмэх'));
    box.replaceChildren(head, ...(note ? [note] : []), list.length ? ul : el('p', 'adm-empty', 'Огноотой зарлал оруулаагүй байна.'), add);
  }
  function homeRecent() {
    const box = $('home-recent');
    const head = cardHead('Сүүлийн бүртгэл', 'Урилгаар шинээр бүртгүүлсэн хүмүүс', ['Бүгдийг харах', '#gishuun']);
    head.classList.add('adm-ch-pad');
    if (!D.rows) { box.replaceChildren(head, el('p', 'adm-empty adm-pad', 'Ачаалж байна…')); return; }
    const list = D.rows.slice().sort((a, b) => String(b.t).localeCompare(String(a.t))).slice(0, 6);
    if (!list.length) { box.replaceChildren(head, el('p', 'adm-empty adm-pad', 'Одоогоор бүртгэл алга.')); return; }
    const trs = list.map((r) => { const tr = el('tr'); tr.append(td('', two(r.name, r.phone)), td('', two(r.where || '—', r.gender || '')), td('', two(r.inv.name || '—', r.inv.kind === 'member' ? 'Намын гишүүн' : r.inv.kind === 'reg' ? 'Бүртгүүлэгч' : '')), td('adm-muted adm-nowrap', rel(r.t))); return tr; });
    box.replaceChildren(head, table([['Нэр'], ['Байршил'], ['Урьсан хүн'], ['Бүртгүүлсэн']], trs, 'is-compact'));
  }
  /* Нүүрний шилдэг 5: оноогоор (эрхтэй бол), эс бөгөөс урилгаар */
  function homeTop() {
    const box = $('home-top');
    if (window.UBPoints && homePts === null) {
      homePts = 'loading';
      window.UBPoints.people().then((d) => { homePts = d; homeTop(); paintBell(); }).catch(() => { homePts = 'err'; homeTop(); });
    }
    const usePts = homePts && typeof homePts === 'object';
    const head = usePts ? cardHead('Онооны тэргүүлэгчид', 'Урилга, ирц, share, судалгаагаар цуглуулсан оноо', ['Эрэмбэ', '#erembe'])
      : cardHead('Шилдэг урьсан хүмүүс', 'Шууд урьсан хүний тоогоор', ['Эрэмбэ', '#erembe']);
    if (homePts === 'loading' || (!usePts && !D.rows)) { box.replaceChildren(head, el('p', 'adm-empty', 'Ачаалж байна…')); return; }
    const top = usePts ? homePts.people.slice(0, 5).map((x) => ({ name: x.name, place: x.place, kind: x.kind === 'registrant' ? 'reg' : x.kind, direct: x.pts })) : ranking().slice(0, 5);
    const parts = [head];
    if (usePts && homePts.pending) {
      const a = el('a', 'adm-hpend'); a.href = '#onoo/claims';
      a.append(icon('megaphone'), el('span', null, `${int(homePts.pending)} share шалгалт хүлээж байна`), icon('right'));
      parts.push(a);
    }
    if (!top.length) { box.replaceChildren(...parts, el('p', 'adm-empty', usePts ? 'Одоогоор оноо алга.' : 'Одоогоор урилга алга.')); return; }
    const max = Math.max(1, top[0].direct);
    const ol = el('ol', 'adm-toplist');
    top.forEach((x, i) => {
      const li = el('li'); li.append(el('span', `adm-rank is-${i + 1}`, String(i + 1)));
      const tx = el('div', 'adm-top-tx'); tx.append(el('b', null, x.name), el('small', null, x.place || (x.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч')));
      const bar = el('span', 'adm-bar'); const f = el('i'); f.style.width = `${Math.max(4, (x.direct / max) * 100)}%`; bar.append(f); tx.append(bar);
      const n = el('b', 'adm-top-n', int(x.direct)); if (usePts) n.append(el('small', null, ' оноо'));
      li.append(tx, n); ol.append(li);
    });
    parts.push(ol);
    box.replaceChildren(...parts);
  }
  $('home-add').addEventListener('click', () => go('zarlal/new'));
  $('home-xl').addEventListener('click', () => go('tailan'));

  /* ---------- Арга хэмжээ ---------- */
  const ev = { tab: '', q: '', place: '', month: '' };
  function evFiltered(list) {
    const q = ev.q.trim().toLowerCase();
    return list.filter((e) => (!ev.tab || (ev.tab === 'plan' ? e.status !== 'done' : e.status === 'done'))
      && (!q || `${e.title} ${e.place || ''} ${e.body || ''}`.toLowerCase().includes(q))
      && (!ev.place || (e.place || '') === ev.place) && (!ev.month || e.date.slice(0, 7) === ev.month));
  }
  function renderEvents() {
    if (cur !== 'arga') return;
    const body = $('ev-body');
    if (!D.ann) { loading(body); return; }
    if (D.ann.storage === false) { body.replaceChildren(el('p', 'adm-empty adm-pad', 'Хадгалах сан (Upstash Redis) холбогдоогүй байна.')); return; }
    const all = events(), done = all.filter((e) => e.status === 'done'), plan = all.filter((e) => e.status !== 'done');
    const att = D.att || [], evAtt = att.filter((r) => r.event && r.event !== 'general');
    const next = plan.slice().sort((a, b) => a.date.localeCompare(b.date))[0];
    $('arga-sub').textContent = `${int(all.length)} арга хэмжээ, үүнээс ${int(plan.length)} нь төлөвлөгдсөн`;
    UI.kpis($('ev-kpis'), [
      { icon: 'calendar', label: 'Нийт арга хэмжээ', value: all.length, sub: `${int(done.length)} зохион байгуулсан`, brand: true },
      { icon: 'clipboard', label: 'Төлөвлөсөн', value: plan.length, sub: next ? `ойрын: ${next.date.slice(5).replace('-', '.')} · ${next.title}` : 'ойрын арга хэмжээ алга' },
      { icon: 'users', label: 'Оролцсон', value: D.att ? new Set(evAtt.map((r) => r.code)).size : '…', sub: D.att ? `${int(evAtt.length)} ирцийн бүртгэл` : '' },
      { icon: 'bars', label: 'Дундаж ирц', value: D.att && done.length ? Math.round(done.reduce((s, e) => s + e.n, 0) / done.length) : '—', unit: 'хүн', sub: 'зохион байгуулсан арга хэмжээ тутамд' }]);
    $('ev-c-all').textContent = int(all.length); $('ev-c-done').textContent = int(done.length); $('ev-c-plan').textContent = int(plan.length);
    // шүүлтүүрийн сонголт
    const ps = [...new Set(all.map((e) => e.place).filter(Boolean))].sort(byMn);
    $('ev-place').replaceChildren(new Option('Бүх байршил', ''), ...ps.map((p) => new Option(p, p))); $('ev-place').value = ps.includes(ev.place) ? ev.place : (ev.place = '');
    const ms = [...new Set(all.map((e) => e.date.slice(0, 7)))].sort().reverse();
    $('ev-month').replaceChildren(new Option('Бүх сар', ''), ...ms.map((m) => new Option(`${m.slice(0, 4)} оны ${Number(m.slice(5))}-р сар`, m))); $('ev-month').value = ms.includes(ev.month) ? ev.month : (ev.month = '');
    $('ev-reset').hidden = !(ev.q || ev.place || ev.month);
    const list = evFiltered(all);
    if (!list.length) { body.replaceChildren(el('p', 'adm-empty adm-pad', all.length ? 'Шүүлтэд тохирох арга хэмжээ алга.' : 'Огноотой зарлал оруулаагүй байна. «Арга хэмжээ нэмэх» товчоор эхлүүлнэ үү.')); return; }
    const maxN = Math.max(1, ...list.map((e) => e.n));
    const trs = list.map((e) => {
      const tr = el('tr');
      const c1 = el('div', 'adm-evcell'); c1.append(dateTile(e.date), two(e.title, [e.date.slice(0, 4), e.time].filter(Boolean).join(' · ')));
      const n = el('div', 'adm-attn');
      if (e.status === 'plan') n.append(el('span', 'adm-muted', '—'));
      else { n.append(el('b', null, int(e.n))); const bar = el('span', 'adm-bar is-green'); const f = el('i'); f.style.width = `${(e.n / maxN) * 100}%`; bar.append(f); n.append(bar); }
      const [lab, tone] = STATUS[e.status];
      const go1 = el('a', 'adm-rowbtn'); go1.href = e.status === 'plan' ? `#zarlal/${e.id}` : `#irts/${e.id}`;
      go1.append(document.createTextNode(e.status === 'plan' ? 'Засах' : 'Ирц'), icon('right'));
      tr.append(td('', c1), td('', two(e.place || '—', e.body ? e.body.slice(0, 60) + (e.body.length > 60 ? '…' : '') : '', 'is-muted2')), td('n', n), td('', pill(lab, tone)), td('r', go1));
      return tr;
    });
    body.replaceChildren(table([['Арга хэмжээ'], ['Байршил, тайлбар'], ['Ирц', 'n'], ['Төлөв'], ['Дэлгэрэнгүй', 'r']], trs, 'is-events'));
  }
  document.querySelectorAll('[data-evtab]').forEach((b) => b.addEventListener('click', () => {
    ev.tab = b.dataset.evtab; document.querySelectorAll('[data-evtab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderEvents();
  }));
  let evT = 0;
  $('ev-q').addEventListener('input', (e) => { clearTimeout(evT); evT = setTimeout(() => { ev.q = e.target.value; renderEvents(); }, 120); });
  $('ev-place').addEventListener('change', (e) => { ev.place = e.target.value; renderEvents(); });
  $('ev-month').addEventListener('change', (e) => { ev.month = e.target.value; renderEvents(); });
  $('ev-reset').addEventListener('click', () => { ev.q = ev.place = ev.month = ''; $('ev-q').value = ''; renderEvents(); });
  $('ev-add').addEventListener('click', () => go('zarlal/new'));
  function exportEvents() {
    const list = events().slice().sort((a, b) => a.date.localeCompare(b.date));
    xl(`arga_khemjee_${today()}.xlsx`, 'Арга хэмжээ', ['№', 'Огноо', 'Цаг', 'Арга хэмжээ', 'Байршил', 'Төлөв', 'Ирц (хүн)', 'Агуулга'],
      list.map((e, i) => [i + 1, e.date, e.time || '', e.title, e.place || '', STATUS[e.status][0], e.n, e.body || '']), [5, 12, 8, 36, 26, 18, 10, 60]);
  }
  $('ev-xl').addEventListener('click', () => Promise.all([needAnn(), needAtt()]).then(exportEvents));

  /* ---------- Эрэмбэ ---------- */
  /* since — ISO огноо: тэр хугацаанаас хойш урьсныг тоолно (бүх үеийн тоо үргэлж бүх хугацаагаар) */
  function ranking(since) {
    const rows = D.rows || [];
    const kids = new Map(), inP = new Map();
    rows.forEach((r) => { if (!kids.has(r.invCode)) kids.set(r.invCode, []); kids.get(r.invCode).push(r); if (!since || String(r.t) >= since) inP.set(r.invCode, (inP.get(r.invCode) || 0) + 1); });
    const memo = new Map();
    const total = (code, seen) => {
      if (memo.has(code)) return memo.get(code);
      let n = 0;
      (kids.get(code) || []).forEach((r) => { n += 1; const own = norm(r.own); if (own && !seen.has(own)) { seen.add(own); n += total(own, seen); } });
      memo.set(code, n); return n;
    };
    return [...kids.entries()].filter(([code]) => inP.get(code)).map(([code, list]) => {
      const inv = list[0].inv;
      return { code, name: inv.name || `Тодорхойгүй (${A().fmtCode(code)})`, kind: inv.kind, place: inv.place, direct: inP.get(code) || 0, directAll: list.length,
        total: total(code, new Set([code])), last: list.reduce((m, r) => (String(r.t) > m ? String(r.t) : m), '') };
    }).sort((a, b) => b.direct - a.direct || b.total - a.total || byMn(a.name, b.name));
  }
  /* Тэнцүү тоотой бол ижил байр (1, 2, 2, 4 …) */
  const withRanks = (list) => { let prev = null, rank = 0; return list.map((x, i) => { if (!prev || x.direct !== prev.direct || x.total !== prev.total) rank = i + 1; prev = x; return { ...x, rank }; }); };
  const RK_PERIODS = [['all', 'Бүх хугацаа'], ['month', 'Энэ сар'], ['d30', '30 хоног'], ['d7', '7 хоног']];
  function rkSince(p) {
    const d = new Date();
    if (p === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
    if (p === 'd30') return new Date(Date.now() - 30 * 86400000).toISOString();
    if (p === 'd7') return new Date(Date.now() - 7 * 86400000).toISOString();
    return null;
  }
  /* Эрэмбэ хоёр горимтой: «Оноогоор» (/api/points, анхдагч) ба «Урилгаар» (урилгын тоо, D.rows-аас) */
  const rk = { tab: '', q: '', period: 'all', mode: 'pts' };
  const RK_MODES = [['pts', 'Оноогоор'], ['inv', 'Урилгаар']];
  const rkPts = {}; // period → 'loading' | 'err' | хариу
  const isPts = () => rk.mode === 'pts' && !!window.UBPoints;
  const PT_GROUPS = [['inv', 'Урилга', ['invite', 'invite2']], ['att', 'Ирц', ['event', 'daily']], ['sh', 'Share', ['share', 'opinion']], ['sv', 'Судалгаа', ['survey', 'surveyRef']], ['ot', 'Бусад', ['profile', 'bonus', 'penalty']]];
  const grp = (by, keys) => keys.reduce((s, k) => s + ((by || {})[k] || 0), 0);
  const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).filter(Boolean).slice(-2).join('').toUpperCase();
  const openTree = (x) => { if (window.UBTree) window.UBTree.open({ name: x.name, sub: 'Урилгаар бүртгүүлсэн хүмүүс, тэдний урьсан хүмүүс', children: A().treeOf(x.code) }); };
  const openMore = (x) => (isPts() ? window.UBPoints.detail(x.code, x.name) : openTree(x));
  function segCtl(label, opts, val, onPick) {
    const seg = el('div', 'rk-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', label);
    opts.forEach(([k, lab]) => { const b = el('button', null, lab); b.type = 'button'; b.setAttribute('aria-pressed', String(val === k)); b.addEventListener('click', () => onPick(k)); seg.append(b); });
    return seg;
  }
  function podium(list) {
    const box = $('rk-top'); if (!box) return;
    const P = isPts(), unit = P ? 'оноо' : 'хүн урьсан', by = P ? 'оноогоор' : 'хүнээр';
    const head = el('div', 'rk-top-h');
    const tx = el('div'); const h = el('h2', 'adm-h2', 'Шилдэг 5'); h.id = 'rk-top-t';
    const per = RK_PERIODS.find((x) => x[0] === rk.period)[1];
    tx.append(h, el('p', 'adm-note', `${per === 'Бүх хугацаа' ? 'Бүх хугацаанд' : `${per}т`} хамгийн ${P ? 'олон оноо цуглуулсан' : 'олон хүн урьсан'}${rk.tab === 'member' ? ' намын гишүүд' : rk.tab === 'reg' ? ' бүртгүүлэгчид' : ''}`));
    const ctl = el('div', 'rk-ctl');
    if (window.UBPoints) ctl.append(segCtl('Юугаар эрэмбэлэх', RK_MODES, rk.mode, (k) => { rk.mode = k; renderRank(); }));
    ctl.append(segCtl('Хугацаа', RK_PERIODS, rk.period, (k) => { rk.period = k; renderRank(); }));
    head.append(tx, ctl);
    if (list === null) { box.replaceChildren(head, el('p', 'adm-empty', 'Ачаалж байна…')); return; }
    const top = list.slice(0, 5), lead = top[0] ? top[0].direct : 0;
    const MEDAL = { 1: 'Алт', 2: 'Мөнгө', 3: 'Хүрэл' };
    const card = (x, place) => {
      const c = el('article', `rk-p is-${place}${x ? '' : ' is-empty'}`);
      c.setAttribute('aria-label', x ? `${x.rank}-р байр: ${x.name}, ${int(x.direct)} ${unit}` : `${place}-р байр сул`);
      const medal = el('div', 'rk-medal'); medal.append(el('span', null, String(x ? x.rank : place)));
      if (place === 1) { const cr = icon('crown', 'rk-crown'); medal.append(cr); }
      if (!x) { c.append(medal, el('p', 'rk-empty', 'Сул байр'), el('small', 'adm-muted', P ? 'Оноо цуглуулахад энд гарна' : 'Урилгаар нэг хүн бүртгүүлэхэд энд гарна')); return c; }
      const av = el('div', 'rk-av', initials(x.name));
      const nm = el('h3', 'rk-name', x.name);
      const meta = el('p', 'rk-meta'); meta.append(kindBadge(x.kind)); if (x.place) meta.append(el('span', null, x.place));
      const num = el('div', 'rk-num'); num.append(el('b', null, int(x.direct)), el('span', null, unit));
      const bar = el('div', 'rk-bar'); const f = el('i'); f.style.width = `${lead ? Math.max(6, (x.direct / lead) * 100) : 0}%`; bar.append(f);
      const sub = el('p', 'rk-sub', x.rank === 1 ? (!top[1] ? 'Тэргүүлж байна' : top[1].rank === 1 ? 'Тэнцүү тэргүүлж байна' : top[1].direct === x.direct ? 'Бүх үеийн тоогоор тэргүүлж байна' : `2-р байрнаас ${int(x.direct - top[1].direct)} ${by} илүү`) : x.direct === lead ? 'Тэргүүлэгчтэй тэнцүү' : `1-р байрнаас ${int(lead - x.direct)} ${by} дутуу`);
      const foot = el('div', 'rk-foot');
      if (P) PT_GROUPS.map(([, lab, keys]) => [lab, grp(x.by, keys)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([lab, v]) => foot.append(el('span', null, `${lab} ${int(v)}`)));
      else foot.append(el('span', null, `Бүх үеэр ${int(x.total)}`), el('span', null, `Сүүлд ${rel(x.last)}`));
      const tb = el('button', 'rk-tree'); tb.type = 'button'; tb.append(document.createTextNode(P ? 'Дэлгэрэнгүй' : 'Мод харах'), icon('right'));
      tb.addEventListener('click', () => openMore(x));
      if (MEDAL[x.rank]) c.dataset.medal = MEDAL[x.rank];
      c.append(medal, av, nm, meta, num, bar, sub, foot, tb);
      return c;
    };
    const grid = el('div', 'rk-podium');
    // Дэлгэцэн дээрх дараалал: 4, 2, 1, 3, 5 (гол нь 1-р байр); дэлгэц уншигч, утсанд 1→5 (CSS order)
    [1, 2, 3, 4, 5].forEach((pl) => grid.append(card(top[pl - 1], pl)));
    box.replaceChildren(head, grid);
  }
  /* Онооны жагсаалтыг эрэмбийн мөрийн хэлбэрт: direct = (хугацааны) оноо, total = бүх үеийн оноо */
  function ptsRows() {
    const key = rk.period, v = rkPts[key];
    if (v === undefined) {
      rkPts[key] = 'loading';
      window.UBPoints.people(rkSince(rk.period)).then((d) => { rkPts[key] = d; renderRank(); }).catch(() => { rkPts[key] = 'err'; renderRank(); });
      return 'loading';
    }
    if (v === 'loading' || v === 'err') return v;
    return v.people.map((x) => ({ code: x.code, name: x.name, kind: x.kind === 'registrant' ? 'reg' : x.kind, place: x.place, direct: x.pts, total: x.all, last: x.last, by: x.by, n: x.n, level: x.level }));
  }
  function renderRank() {
    if (cur !== 'erembe') return;
    const body = $('rk-body');
    const P = isPts();
    $('erembe-sub').textContent = P ? 'Хамгийн олон оноо цуглуулсан гишүүд, бүртгүүлэгчид' : 'Хамгийн олон хүн урьсан гишүүд, бүртгүүлэгчид';
    let raw;
    if (P) {
      raw = ptsRows();
      if (raw === 'loading') { loading(body); podium(null); return; }
      if (raw === 'err') { podium([]); body.replaceChildren(el('p', 'adm-empty adm-pad', 'Онооны мэдээллийг ачаалж чадсангүй. «Урилгаар» горимоор харж болно.')); return; }
    } else {
      if (!D.rows) { loading(body); return; }
      raw = ranking(rkSince(rk.period));
    }
    const all = withRanks(raw);
    $('rk-c-all').textContent = int(all.length); $('rk-c-member').textContent = int(all.filter((x) => x.kind === 'member').length); $('rk-c-reg').textContent = int(all.filter((x) => x.kind === 'reg').length);
    const per = RK_PERIODS.find((x) => x[0] === rk.period)[1];
    const sum = all.reduce((s, x) => s + x.direct, 0);
    const scoped = withRanks(all.filter((x) => !rk.tab || x.kind === rk.tab));
    const top = scoped[0];
    UI.kpis($('rk-kpis'), P ? [
      { icon: 'trophy', label: 'Тэргүүлэгч', value: top ? top.direct : 0, unit: 'оноо', sub: top ? top.name : '—', brand: true },
      { icon: 'users', label: 'Оноотой хүн', value: all.length, sub: rk.period === 'all' ? 'дор хаяж 1 оноо авсан' : `${per.toLowerCase()} оноо авсан` },
      { icon: 'sparkle', label: 'Нийт оноо', value: sum, sub: rk.period === 'all' ? 'бүх хугацаанд' : per.toLowerCase() },
      { icon: 'bars', label: 'Дундаж', value: all.length ? Math.round(sum / all.length) : 0, unit: 'оноо', sub: 'нэг хүнд ногдох' }] : [
      { icon: 'trophy', label: 'Тэргүүлэгч', value: top ? top.direct : 0, unit: 'хүн', sub: top ? top.name : '—', brand: true },
      { icon: 'userplus', label: 'Урьсан хүн', value: all.length, sub: rk.period === 'all' ? 'дор хаяж 1 хүн урьсан' : `${per.toLowerCase()} урьсан` },
      { icon: 'bars', label: 'Дундаж', value: all.length ? (sum / all.length).toFixed(1) : '0', unit: 'хүн', sub: 'нэг урьсан хүнд ногдох' },
      { icon: 'tree', label: '5+ хүн урьсан', value: all.filter((x) => x.direct >= 5).length, sub: 'идэвхтэй урьсан хүн' }]);
    podium(scoped);
    const q = rk.q.trim().toLowerCase();
    const list = scoped.filter((x) => !q || `${x.name} ${x.place || ''}`.toLowerCase().includes(q));
    if (!list.length) { body.replaceChildren(el('p', 'adm-empty adm-pad', scoped.length ? 'Шүүлтэд тохирох хүн алга.' : rk.period === 'all' ? (P ? 'Одоогоор оноо алга.' : 'Одоогоор урилга алга.') : `${per}т ${P ? 'оноо' : 'урилга'} алга. Хугацаагаа өргөтгөөд үзнэ үү.`)); return; }
    const max = Math.max(1, ...list.map((x) => x.direct));
    const LV = (window.UBPoints && rkPts.all && rkPts.all.levelNames) || (rkPts[rk.period] && rkPts[rk.period].levelNames) || [];
    const trs = list.slice(0, 300).map((x) => {
      const tr = el('tr');
      if (x.rank <= 5) tr.className = 'rk-row-top';
      const who = el('div', 'adm-evcell'); who.append(el('span', `adm-rank is-${Math.min(x.rank, 4)}`, String(x.rank)), two(x.name, x.place || ''));
      const n = el('div', 'adm-attn'); n.append(el('b', null, int(x.direct))); const bar = el('span', 'adm-bar'); const f = el('i'); f.style.width = `${(Math.max(0, x.direct) / max) * 100}%`; bar.append(f); n.append(bar);
      const tb = el('button', 'adm-rowbtn'); tb.type = 'button'; tb.append(document.createTextNode(P ? 'Дэлгэрэнгүй' : 'Мод'), icon('right'));
      tb.addEventListener('click', () => openMore(x));
      if (P) {
        tr.append(td('', who), td('', kindBadge(x.kind)), td('n', n), ...PT_GROUPS.slice(0, 4).map(([, , keys]) => { const v = grp(x.by, keys); return td(`n${v ? '' : ' adm-muted'}`, v ? int(v) : '—'); }),
          td('', LV[x.level] ? UI.pill(LV[x.level], x.level >= 3 ? 'amber' : x.level >= 1 ? 'green' : 'gray') : ''), td('r', tb));
      } else tr.append(td('', who), td('', kindBadge(x.kind)), td('n', n), td('n adm-strong', int(x.total)), td('adm-muted adm-nowrap', rel(x.last)), td('r', tb));
      return tr;
    });
    body.replaceChildren(P
      ? table([['Хүн'], ['Төрөл'], [rk.period === 'all' ? 'Оноо' : `Оноо (${per.toLowerCase()})`, 'n'], ['Урилга', 'n'], ['Ирц', 'n'], ['Share', 'n'], ['Судалгаа', 'n'], ['Түвшин'], ['', 'r']], trs, 'is-rank')
      : table([['Урьсан хүн'], ['Төрөл'], [rk.period === 'all' ? 'Шууд урьсан' : `Урьсан (${per.toLowerCase()})`, 'n'], ['Бүх үеэр', 'n'], ['Сүүлд урьсан'], ['', 'r']], trs, 'is-rank'));
  }
  document.querySelectorAll('[data-rktab]').forEach((b) => b.addEventListener('click', () => {
    rk.tab = b.dataset.rktab; document.querySelectorAll('[data-rktab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderRank();
  }));
  $('rk-q').addEventListener('input', (e) => { rk.q = e.target.value; renderRank(); });
  const rerank = () => { Object.keys(rkPts).forEach((k) => delete rkPts[k]); renderRank(); };
  async function exportRank() {
    const per = RK_PERIODS.find((x) => x[0] === rk.period)[1];
    if (isPts()) {
      let d; try { d = await window.UBPoints.people(rkSince(rk.period)); } catch (e) { return; }
      const cats = d.cats.map((c) => c[0]);
      const rows = withRanks(d.people.map((x) => ({ ...x, direct: x.pts, total: x.all })));
      xl(`onoo_${rk.period}_${today()}.xlsx`, `Оноо — ${per}`, ['Байр', 'Нэр', 'Төрөл', 'Байршил', 'Урилгын код', rk.period === 'all' ? 'Оноо' : `Оноо (${per})`, ...d.cats.map((c) => c[1]), 'Бүх үеийн оноо', 'Түвшин'],
        rows.map((x) => [x.rank, x.name, x.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч', x.place || '', x.code, x.pts, ...cats.map((k) => x.by[k] || 0), x.all, d.levelNames[x.level] || '']), [5, 28, 14, 28, 14, 10, ...cats.map(() => 11), 12, 12]);
      return;
    }
    if (!D.rows) return;
    xl(`erembe_${rk.period}_${today()}.xlsx`, `Эрэмбэ — ${per}`, ['Байр', 'Урьсан хүн', 'Төрөл', 'Байршил', 'Урилгын код', rk.period === 'all' ? 'Шууд урьсан' : `Урьсан (${per})`, 'Бүх үеэр', 'Сүүлд урьсан'],
      withRanks(ranking(rkSince(rk.period))).map((x) => [x.rank, x.name, x.kind === 'member' ? 'Намын гишүүн' : x.kind === 'reg' ? 'Бүртгүүлэгч' : '', x.place || '', A().fmtCode(x.code), x.direct, x.total, A().stamp(x.last)]), [5, 28, 14, 28, 14, 12, 10, 17]);
  }
  $('rk-xl').addEventListener('click', exportRank);

  /* ---------- Сошиал хяналт ---------- */
  const soc = { q: '' };
  function renderSoc() {
    if (cur !== 'soshial') return;
    const body = $('soc-body');
    if (!D.rows) { loading(body); return; }
    const rows = D.rows, fb = rows.filter((r) => r.fb), wk = Date.now() - 7 * 86400000;
    const grp = D.cfg ? !!D.cfg.fbUrl : null;
    UI.kpis($('soc-kpis'), [
      { icon: 'facebook', label: 'Facebook профайлтай', value: fb.length, sub: rows.length ? `бүртгүүлэгчдийн ${Math.round((fb.length / rows.length) * 100)}%` : '—', brand: true },
      { icon: 'users', label: 'Профайлгүй', value: rows.length - fb.length, sub: '/me хуудаснаасаа нэмж болно' },
      { icon: 'sparkle', label: 'Сүүлийн 7 хоногт', value: fb.filter((r) => Date.parse(r.t) >= wk).length, sub: 'шинээр профайлтай бүртгүүлсэн' },
      { icon: 'megaphone', label: 'Facebook групп', value: grp == null ? '…' : grp ? 'Идэвхтэй' : 'Тохируулаагүй', sub: grp ? 'бүртгүүлэгчдэд холбоос харагдана' : 'Тохиргоо хэсгээс нэмнэ' }]);
    const q = soc.q.trim().toLowerCase();
    const list = fb.filter((r) => !q || `${r.name} ${r.where} ${r.inv.name}`.toLowerCase().includes(q)).sort((a, b) => String(b.t).localeCompare(String(a.t)));
    if (!list.length) { body.replaceChildren(el('p', 'adm-empty adm-pad', fb.length ? 'Шүүлтэд тохирох хүн алга.' : 'Facebook профайлаа үлдээсэн бүртгүүлэгч алга.')); return; }
    const trs = list.slice(0, 300).map((r) => {
      const tr = el('tr');
      const a = el('a', 'adm-fbl'); a.href = r.fb; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.append(icon('facebook'), el('span', null, r.fb.replace(/^https:\/\/(www\.)?/, '')));
      tr.append(td('', two(r.name, r.phone)), td('', a), td('', two(r.where || '—', '')), td('', two(r.inv.name || '—', '')), td('adm-muted adm-nowrap', rel(r.t)));
      return tr;
    });
    body.replaceChildren(table([['Нэр'], ['Facebook профайл'], ['Байршил'], ['Урьсан хүн'], ['Бүртгүүлсэн']], trs));
  }
  $('soc-q').addEventListener('input', (e) => { soc.q = e.target.value; renderSoc(); });
  function exportSoc() {
    if (!D.rows) return;
    const list = D.rows.filter((r) => r.fb).sort((a, b) => String(a.t).localeCompare(String(b.t)));
    xl(`facebook_${today()}.xlsx`, 'Facebook', ['№', 'Нэр', 'Утас', 'Facebook профайл', 'Байршил', 'Урьсан хүн', 'Бүртгүүлсэн'],
      list.map((r, i) => [i + 1, r.name, r.phone, r.fb, r.where, r.inv.name, A().stamp(r.t)]), [5, 28, 12, 46, 30, 26, 17]);
  }
  $('soc-xl').addEventListener('click', exportSoc);

  /* ---------- Тайлан ---------- */
  function renderReports() {
    if (cur !== 'tailan') return;
    const api = A(), rows = D.rows, evs = D.ann ? events() : null;
    const R = [
      { ic: 'userplus', tone: 'blue', t: 'Урьсан хүмүүс', d: 'Бүх бүртгүүлэгч: хаяг, утас, Facebook, урьсан хүн, урилгын код.', n: rows ? `${int(rows.length)} мөр` : '…', run: () => api.exportPeople(true) },
      { ic: 'calendar', tone: 'violet', t: 'Арга хэмжээ', d: 'Огноотой зарлал бүр, төлөв, ирцийн тоо.', n: evs ? `${int(evs.length)} мөр` : '…', run: () => Promise.all([needAnn(), needAtt()]).then(exportEvents) },
      { ic: 'calcheck', tone: 'amber', t: 'Ажлын хуанли', d: 'Тэмдэглэсэн ажил бүрийн огноо, хариуцагч, төлөв, биелэлтийн хувь.', n: D.tasks ? `${int(D.tasks.length)} мөр` : '…', run: () => Promise.resolve(window.UBCal && (window.UBCal.items() || window.UBCal.load())).then(() => window.UBCal && window.UBCal.exportXlsx()) },
      { ic: 'clipboard', tone: 'green', t: 'Ирц', d: 'Зургаар баталгаажуулсан ирцийн бүртгэл (зураггүйгээр).', n: D.att ? `${int(D.att.length)} мөр` : '…', run: () => Promise.resolve(needAtt()).then(() => api.exportAtt(true)) },
      { ic: 'trophy', tone: 'amber', t: 'Урилгын эрэмбэ', d: 'Урьсан хүн бүрийн шууд ба бүх үеийн урилгын тоо.', n: rows ? `${int(new Set(rows.map((r) => r.invCode)).size)} мөр` : '…', run: exportRank },
      { ic: 'facebook', tone: 'blue', t: 'Facebook профайл', d: 'Профайлаа үлдээсэн бүртгүүлэгчид.', n: rows ? `${int(rows.filter((r) => r.fb).length)} мөр` : '…', run: exportSoc },
      { ic: 'key', tone: 'rose', t: 'Нэвтрэх эрх', d: 'Намын гишүүдийн нэвтрэх нэр, нууц үг. Хадгалахдаа болгоомжтой.', n: api.credItems() ? `${int(api.credItems().filter((x) => x.username).length)} мөр` : 'татахад ачаална', run: () => Promise.resolve(api.loadCred()).then(() => api.exportCred(true)) },
      { ic: 'survey', tone: 'green', t: 'Судалгааны хариулт', d: 'Судалгаа бүрийн хариултыг «Судалгаа» → үр дүн хуудаснаас Excel-ээр татна.', n: D.surveys ? `${int(D.surveys.length)} судалгаа` : 'судалгаа тус бүрээр', link: '#sudalgaa' },
      { ic: 'network', tone: 'violet', t: '21 аймгийн ахлагчид', d: 'Бүс, аймаг, сумаар шүүж «Салбарын сүлжээ» хуудаснаас татна.', n: 'шүүлттэй', link: '#salbar' },
    ];
    $('rep-grid').replaceChildren(...R.map((x) => {
      const c = el('article', 'adm-card adm-rep');
      const h = el('div', 'adm-rep-h'); h.append(icon(x.ic, `adk-ic is-${x.tone}`), el('span', 'adm-rep-n', x.n));
      c.append(h, el('h3', 'adm-rep-t', x.t), el('p', 'adm-note', x.d));
      let b;
      if (x.link) { b = el('a', 'adm-btn'); b.href = x.link; b.append(el('span', null, 'Хуудас руу'), icon('right')); }
      else { b = el('button', 'adm-btn'); b.type = 'button'; b.append(icon('download'), el('span', null, 'Excel татах')); b.addEventListener('click', () => { const r = x.run(); if (r && r.then) { b.disabled = true; r.finally(() => { b.disabled = false; }); } }); }
      c.append(b); return c;
    }));
  }

  /* ---------- Удахгүй нэмэгдэх хуудсууд ---------- */
  const SOON = {
    school: { ic: 'school', t: 'Сургууль, ЕБС-ийн хэсэг бэлтгэгдэж байна', d: 'Их, дээд сургууль, ЕБС тус бүрийн оюутан, сурагч, гишүүдийн хамрах хүрээг энд харуулна. Одоогоор их, дээд сургуулийн оюутны тоо «Хүн ам, гишүүнчлэл» хуудсанд (газрын зургийн «Их, дээд сургууль» давхарга) байгаа.', link: ['«Хүн ам, гишүүнчлэл» дахь оюутны хэсэг', '#hunam'] },
    dorm: { ic: 'building', t: 'Дотуур байрны хэсэг бэлтгэгдэж байна', d: 'Дотуур байр тус бүрийн багтаамж, оршин суугч, гишүүдийн хамрах хүрээг энд харуулна. Өгөгдлөө илгээвэл нэмнэ.' },
  };
  document.querySelectorAll('[data-soon]').forEach((box) => {
    const s = SOON[box.dataset.soon];
    const ic = icon(s.ic, 'adm-soon-ic');
    box.append(ic, pill('Удахгүй', 'amber'), el('h2', 'adm-h2', s.t), el('p', 'adm-note', s.d));
    if (s.link) { const a = el('a', 'adm-btn'); a.href = s.link[1]; a.append(el('span', null, s.link[0]), icon('right')); box.append(a); }
  });

  /* ---------- Аюулгүй байдал (Тохиргоо) ---------- */
  const ACT = {
    login: ['Нэвтэрсэн', 'green'], login_fail: ['Буруу нэр/нууц үг', 'rose'], login_fail_otp: ['Буруу 2FA код', 'rose'], login_blocked: ['Түр хаагдсан', 'amber'],
    revoke_all: ['Бүх төхөөрөмжөөс гаргасан', 'violet'], logout_idle: ['Идэвхгүй тул гарсан', 'gray'], cred_view: ['Нууц үгийн жагсаалт нээсэн', 'amber'],
    cred_generate: ['Нэвтрэх эрх үүсгэсэн', 'blue'], cred_reset: ['Нууц үг шинэчилсэн', 'amber'], ann_create: ['Зарлал нийтэлсэн', 'blue'], ann_update: ['Зарлал зассан', 'blue'],
    ann_delete: ['Зарлал устгасан', 'rose'], attendance_delete: ['Ирц устгасан', 'rose'], leaders_replace: ['Ахлагчдын Excel шинэчилсэн', 'blue'], leaders_clear: ['Ахлагчдын бүртгэл устгасан', 'rose'],
    settings_fb: ['FB группын холбоос', 'blue'], task_create: ['Ажил нэмсэн', 'blue'], task_update: ['Ажил зассан', 'blue'], task_done: ['Ажил дууссан', 'green'], task_delete: ['Ажил устгасан', 'rose'], survey_create: ['Судалгаа үүсгэсэн', 'blue'], survey_update: ['Судалгаа зассан', 'blue'], survey_open: ['Судалгаа нийтэлсэн', 'green'], survey_closed: ['Судалгаа хаасан', 'gray'], survey_draft: ['Судалгаа ноорог болгосон', 'gray'], survey_delete: ['Судалгаа устгасан', 'rose'], reg_edit: ['Бүртгүүлэгч зассан', 'blue'], reg_delete: ['Бүртгүүлэгч устгасан', 'rose'], reg_edit_inv: ['Урьсан хүн мэдээлэл зассан', 'blue'], member_edit: ['Гишүүн зассан', 'blue'], member_delete: ['Гишүүн устгасан', 'rose'], member_restore: ['Гишүүн сэргээсэн', 'green'],
  };
  const fmt = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${ymd(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const device = (ua) => { const u = String(ua || ''); const os = /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : '';
    const br = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : ''; return [br, os].filter(Boolean).join(' · ') || '—'; };
  function loadSec() {
    fetch('/api/settings?audit=1', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      if (status === 401) { location.assign('/admin-login?next=/admin%23tokhirgoo'); return; }
      if (status !== 200) { $('sec-msg').textContent = status === 503 ? 'Хадгалах сан холбогдоогүй тул аюулгүй байдлын бүртгэл хөтлөгдөхгүй байна.' : 'Ачаалж чадсангүй.'; return; }
      const items = d.items || [], dayAgo = Date.now() - 86400000;
      const fails = items.filter((x) => /^login_(fail|blocked)/.test(x.a) && Date.parse(x.t) > dayAgo).length;
      const lastOk = items.filter((x) => x.a === 'login')[1];
      const st = [
        ['2 шатлалт нэвтрэлт', d.totp ? 'Идэвхтэй' : 'Идэвхгүй', d.totp ? 'green' : 'amber', d.totp ? 'Google Authenticator-ын кодоор' : 'Vercel-д AUTH_TOTP_SECRET нэмбэл идэвхжинэ (README)'],
        ['Энэ сешн дуусах', d.session ? fmt(new Date(d.session.exp * 1000).toISOString()) : '—', 'blue', d.session ? `нэвтэрсэн: ${fmt(new Date(d.session.iat * 1000).toISOString())}` : ''],
        ['Сүүлийн 24 цагт буруу оролдлого', String(fails), fails ? 'rose' : 'green', fails ? 'доорх жагсаалтаас IP-г шалгана уу' : 'сэжигтэй оролдлого алга'],
        ['Өмнөх нэвтрэлт', lastOk ? fmt(lastOk.t) : '—', 'gray', lastOk ? `${lastOk.ip || ''} · ${device(lastOk.ua)}` : ''],
      ];
      $('sec-status').replaceChildren(...st.map(([l, v, tone, s]) => { const c = el('div', 'adm-secbox'); c.append(el('span', 'adm-secl', l), pill(v, tone)); if (s) c.append(el('small', null, s)); return c; }));
      if (!items.length) { $('sec-log').replaceChildren(el('p', 'adm-empty', 'Бүртгэл хоосон байна.')); return; }
      const trs = items.slice(0, 100).map((x) => { const [lab, tone] = ACT[x.a] || [x.a, 'gray']; const tr = el('tr');
        tr.append(td('adm-nowrap adm-muted', fmt(x.t)), td('', pill(lab, tone)), td('', x.d || '—'), td('adm-nowrap', x.ip || '—'), td('adm-nowrap adm-muted', device(x.ua))); return tr; });
      $('sec-log').replaceChildren(table([['Хугацаа'], ['Үйлдэл'], ['Дэлгэрэнгүй'], ['IP хаяг'], ['Төхөөрөмж']], trs, 'is-compact is-log'));
    }).catch(() => { $('sec-msg').textContent = 'Сервертэй холбогдож чадсангүй.'; });
  }
  $('sec-revoke').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!b.classList.contains('is-confirm')) { b.classList.add('is-confirm'); b.textContent = 'Итгэлтэй байна уу? Дахин дарна уу'; setTimeout(() => { b.classList.remove('is-confirm'); b.textContent = 'Бусад бүх төхөөрөмжөөс гарах'; }, 4000); return; }
    b.disabled = true;
    try {
      const r = await fetch('/api/auth', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'revoke_all' }) });
      $('sec-msg').textContent = r.ok ? 'Бусад бүх төхөөрөмж дээрх админы сешн хүчингүй боллоо. Энэ төхөөрөмж нэвтэрсэн хэвээр.' : 'Гүйцэтгэж чадсангүй.';
      if (r.ok) loadSec();
    } catch (err) { $('sec-msg').textContent = 'Сервертэй холбогдож чадсангүй.'; }
    b.disabled = false; b.classList.remove('is-confirm'); b.textContent = 'Бусад бүх төхөөрөмжөөс гарах';
  });

  /* ---------- Идэвхгүй бол автоматаар гарах (30 мин; бүх таб хамтдаа) ---------- */
  const IDLE = 30 * 60000, WARN = 2 * 60000, ACTK = 'ubadm.act';
  let lastAct = Date.now(), warnBox = null;
  const touch = () => { const n = Date.now(); if (n - lastAct > 10000) { lastAct = n; try { localStorage.setItem(ACTK, String(n)); } catch (e) { /* */ } } if (warnBox) { warnBox.remove(); warnBox = null; } };
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((ev2) => window.addEventListener(ev2, touch, { passive: true }));
  window.addEventListener('storage', (e) => { if (e.key === ACTK) lastAct = Number(e.newValue) || lastAct; });
  setInterval(async () => {
    let shared = 0; try { shared = Number(localStorage.getItem(ACTK)) || 0; } catch (e) { /* */ }
    const idle = Date.now() - Math.max(lastAct, shared);
    if (idle >= IDLE) {
      try { await fetch('/api/auth', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout', scope: 'admin', reason: 'idle' }) }); } catch (e) { /* */ }
      location.replace('/admin-login?next=/admin&idle=1'); return;
    }
    if (idle >= IDLE - WARN && !warnBox) {
      warnBox = el('div', 'adm-idle'); warnBox.setAttribute('role', 'alert');
      const b2 = el('button', 'adm-btn is-primary', 'Үргэлжлүүлэх'); b2.type = 'button'; b2.addEventListener('click', () => { lastAct = 0; touch(); });
      warnBox.append(el('span', null, 'Идэвхгүй байгаа тул 2 минутын дараа аюулгүй байдлын үүднээс админ хэсгээс гарна.'), b2);
      document.body.append(warnBox);
    }
  }, 15000);

  /* ---------- Хажуугийн цэсний тоо ---------- */
  function badges() {
    const set = (k, v) => { const b = document.querySelector(`[data-badge="${k}"]`); if (!b) return; b.hidden = !v; b.textContent = v > 999 ? '999+' : String(v); };
    set('gishuun', D.rows ? D.rows.length : 0);
    set('arga', D.ann ? events().filter((e) => e.status !== 'done').length : 0);
    set('irts', D.att ? D.att.filter((r) => r.date === today()).length : 0);
    set('sudalgaa', D.surveys ? D.surveys.filter((x) => x.status === 'open').length : 0);
    set('khuanli', D.tasks ? D.tasks.filter((x) => x.status !== 'done' && x.date <= today()).length : 0);
  }

  waiters.push(badges, paintBell, () => { if (cur === 'khuanli' && window.UBCal) window.UBCal.show(''); if (cur === 'samb') renderHome(); else if (cur === 'arga') renderEvents(); else if (cur === 'erembe') renderRank(); else if (cur === 'soshial') renderSoc(); else if (cur === 'tailan') renderReports(); });
  window.UBAdminShell = { events, needAnn: () => needAnn(), needAtt: () => needAtt(), data: () => D, STATUS, rerank: () => { if (window.UBPoints) window.UBPoints.refresh(); homePts = null; rerank(); if (cur === 'samb') homeTop(); paintBell(); } };
  route();
  needAnn(); // мэдэгдэл, цэсний тоонд
  if (window.UBCal) window.UBCal.load(); // хуанлийн сануулга (хонх, цэсний тоо)
  if (window.UBSurvey) window.UBSurvey.load();
})();

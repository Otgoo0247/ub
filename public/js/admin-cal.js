/*
 * admin-cal.js — админы «Хуанли» (#khuanli[/YYYY-MM-DD]):
 *   • сарын хуанли: ажил (төлөв, биелэлтийн хувьтай) + огноотой зарлал (арга хэмжээ)
 *   • сонгосон өдрийн жагсаалт, ажил нэмэх / засах / дууссан болгох
 *   • биелэлтийн явц: сүүлийн 6 сар, хугацаа хэтэрсэн ажлууд
 * Өгөгдөл: /api/tasks (зөвхөн админ), арга хэмжээ — window.UBAdminShell.events().
 * window.UBCal = { show(arg), load(force), items(), exportXlsx(), openNew(date) }
 */
(function () {
  'use strict';
  const UI = window.UBAdmUI;
  if (!UI || !document.getElementById('cal-grid')) return;
  const { el, icon, int, pill } = UI;
  const $ = (id) => document.getElementById(id);
  const p2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const today = () => ymd(new Date());
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const WD = ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'];
  const WDL = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
  const ST = { plan: ['Төлөвлөсөн', 'blue'], doing: ['Хийгдэж буй', 'amber'], done: ['Дууссан', 'green'], late: ['Хугацаа хэтэрсэн', 'rose'] };
  const t0 = new Date();
  const S = { items: null, storage: true, y: t0.getFullYear(), m: t0.getMonth(), sel: today(), loading: null };

  const stateOf = (t) => (t.status !== 'done' && t.date < today() ? 'late' : t.status);
  const events = () => (window.UBAdminShell ? window.UBAdminShell.events() : []);
  const visible = () => { const s = document.querySelector('.adm-page[data-page="khuanli"]'); return s && !s.hidden; };

  /* ---------- Өгөгдөл ---------- */
  function load(force) {
    if (S.loading && !force) return S.loading;
    S.loading = fetch('/api/tasks', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      if (status === 401) { location.assign('/admin-login?next=/admin%23khuanli'); return null; }
      if (status !== 200) { S.items = S.items || []; msg(status === 502 ? 'Хадгалах сантай холбогдоход алдаа гарлаа.' : 'Ажлын жагсаалтыг ачаалж чадсангүй.'); return null; }
      S.items = d.items || []; S.storage = d.storage !== false;
      document.dispatchEvent(new CustomEvent('adm:tasks', { detail: S.items }));
      render();
      return S.items;
    }).catch(() => { S.items = S.items || []; msg('Сервертэй холбогдож чадсангүй.'); return null; });
    return S.loading;
  }
  async function save(body) {
    const r = await fetch('/api/tasks', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || String(r.status));
    await load(true);
    return d;
  }
  const msg = (t) => { const m = $('cal-msg'); if (m) { m.textContent = t || ''; m.hidden = !t; } };

  /* ---------- Зурах ---------- */
  function render() {
    if (!visible()) return;
    if (!S.items) { $('cal-grid').replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж байна…')); return; }
    if (!S.storage) msg('Хадгалах сан (Upstash Redis) холбогдоогүй тул ажил хадгалах боломжгүй байна.');
    kpis(); grid(); day(); progress();
  }

  function kpis() {
    const t = today(), its = S.items;
    const mkey = `${S.y}-${p2(S.m + 1)}`;
    const inMonth = its.filter((x) => x.date.startsWith(mkey));
    const due = its.filter((x) => x.date <= t);
    const pct = due.length ? Math.round((due.filter((x) => x.status === 'done').length / due.length) * 100) : null;
    const late = its.filter((x) => stateOf(x) === 'late').length;
    const week = its.filter((x) => x.status !== 'done' && x.date >= t && x.date <= addDays(t, 7)).length;
    UI.kpis($('cal-kpis'), [
      { icon: 'calcheck', label: `${S.m + 1}-р сарын ажил`, value: inMonth.length, sub: `${int(inMonth.filter((x) => x.status === 'done').length)} нь дууссан`, brand: true },
      { icon: 'bars', label: 'Биелэлт', value: pct == null ? '—' : `${pct}%`, sub: 'хугацаа нь болсон ажлаас дууссан нь' },
      { icon: 'flag', label: 'Хугацаа хэтэрсэн', value: late, sub: late ? 'доорх жагсаалтаас шийдвэрлэнэ үү' : 'хоцорсон ажил алга', tone: 'rose' },
      { icon: 'calendar', label: 'Ойрын 7 хоногт', value: week, sub: 'дуусаагүй ажил' }]);
  }

  function itemsOn(date) {
    const ts = S.items.filter((x) => x.date === date).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    const es = events().filter((e) => e.date === date);
    return { ts, es };
  }

  function grid() {
    const first = new Date(S.y, S.m, 1);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7)); // Даваа гарагаас
    $('cal-title').textContent = `${S.y} оны ${S.m + 1}-р сар`;
    const t = today();
    const head = WD.map((w, i) => el('div', `cal-wd${i >= 5 ? ' is-we' : ''}`, w));
    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = ymd(d), out = d.getMonth() !== S.m;
      if (i === 35 && out) break; // 6 дахь долоо хоног бүхэлдээ дараа сард бол харуулахгүй
      const { ts, es } = itemsOn(key);
      const c = el('button', `cal-cell${out ? ' is-out' : ''}${key === t ? ' is-today' : ''}${key === S.sel ? ' is-sel' : ''}${(i % 7) >= 5 ? ' is-we' : ''}`);
      c.type = 'button'; c.dataset.date = key;
      c.setAttribute('aria-label', `${d.getMonth() + 1}-р сарын ${d.getDate()}: ${ts.length} ажил, ${es.length} арга хэмжээ`);
      if (key === S.sel) c.setAttribute('aria-pressed', 'true');
      const num = el('span', 'cal-num', String(d.getDate()));
      c.append(num);
      const chips = [...es.map((e) => ({ k: 'event', t: e.title })), ...ts.map((x) => ({ k: stateOf(x), t: x.title, p: x.progress }))];
      const box = el('span', 'cal-chips');
      chips.slice(0, 3).forEach((ch) => { const s = el('span', `cal-chip is-${ch.k}`); if (ch.k === 'event') s.append(icon('megaphone')); s.append(el('span', null, ch.t)); box.append(s); });
      if (chips.length > 3) box.append(el('span', 'cal-more', `+${chips.length - 3}`));
      c.append(box);
      if (ts.length) { // өдрийн биелэлт — нимгэн зураас
        const done = ts.filter((x) => x.status === 'done').length;
        const bar = el('span', 'cal-daybar'); const f = el('i'); f.style.width = `${(done / ts.length) * 100}%`; bar.append(f); c.append(bar);
      }
      cells.push(c);
    }
    $('cal-grid').replaceChildren(...head, ...cells);
  }

  function taskRow(x) {
    const st = stateOf(x);
    const li = el('li', `cal-task is-${st}`);
    const top = el('div', 'cal-task-top');
    const tx = el('div', 'cal-task-tx');
    tx.append(el('b', null, x.title));
    const meta = [x.time, x.owner ? `Хариуцагч: ${x.owner}` : ''].filter(Boolean).join(' · ');
    if (meta) tx.append(el('small', null, meta));
    top.append(tx, pill(ST[st][0], ST[st][1]));
    const prog = el('div', 'cal-prog');
    const bar = el('span', `adm-bar is-${st === 'done' ? 'green' : st === 'late' ? 'rose' : 'acc'}`); const f = el('i'); f.style.width = `${x.progress}%`; bar.append(f);
    prog.append(bar, el('span', 'cal-prog-n', `${x.progress}%`));
    li.append(top, prog);
    if (x.note) li.append(el('p', 'cal-note', x.note));
    const acts = el('div', 'cal-acts');
    const e = el('button', 'adm-rowbtn', 'Засах'); e.type = 'button'; e.addEventListener('click', () => openDlg(x));
    acts.append(e);
    if (x.status !== 'done') {
      const dn = el('button', 'adm-rowbtn is-green'); dn.type = 'button'; dn.append(icon('check'), el('span', null, 'Дууссан'));
      dn.addEventListener('click', async () => { dn.disabled = true; try { await save({ action: 'update', id: x.id, ...pick(x), status: 'done', progress: 100 }); } catch (er) { dn.disabled = false; msg('Хадгалж чадсангүй.'); } });
      acts.append(dn);
    }
    li.append(acts);
    return li;
  }
  const pick = (x) => ({ title: x.title, date: x.date, time: x.time, owner: x.owner, note: x.note, status: x.status, progress: x.progress });

  function day() {
    const d = parse(S.sel), t = today();
    const { ts, es } = itemsOn(S.sel);
    const h = el('div', 'adm-ch');
    const tx = el('div');
    tx.append(el('h2', 'adm-h2', `${d.getMonth() + 1}-р сарын ${d.getDate()}, ${WDL[d.getDay()]}`));
    const rel = S.sel === t ? 'Өнөөдөр' : S.sel === addDays(t, 1) ? 'Маргааш' : S.sel === addDays(t, -1) ? 'Өчигдөр' : `${S.sel.slice(0, 4)} он`;
    tx.append(el('p', 'adm-note', `${rel} · ${ts.length} ажил${es.length ? `, ${es.length} арга хэмжээ` : ''}`));
    const add = el('button', 'adm-btn is-primary'); add.type = 'button'; add.append(icon('plus'), el('span', null, 'Ажил нэмэх'));
    add.addEventListener('click', () => openDlg(null, S.sel));
    h.append(tx, add);
    const list = el('ul', 'cal-list');
    es.forEach((e) => {
      const li = el('li', 'cal-ev'); const a = el('a'); a.href = e.status === 'plan' ? `#zarlal/${e.id}` : `#irts/${e.id}`;
      a.append(icon('megaphone'), el('span', null, e.title), el('small', null, [e.time, e.place].filter(Boolean).join(' · ') || 'Арга хэмжээ'));
      li.append(a); list.append(li);
    });
    ts.forEach((x) => list.append(taskRow(x)));
    const box = $('cal-day');
    if (!ts.length && !es.length) box.replaceChildren(h, el('p', 'adm-empty cal-empty', 'Энэ өдөр тэмдэглэсэн ажил алга. «Ажил нэмэх» товчоор шинээр тэмдэглэнэ үү.'));
    else box.replaceChildren(h, list);
  }

  /* Биелэлтийн явц — сүүлийн 6 сар (сар бүрийн дууссан ажлын хувь) + хугацаа хэтэрсэн ажлууд */
  function progress() {
    const t = today(), its = S.items;
    const rows = [];
    for (let k = 5; k >= 0; k -= 1) {
      const d = new Date(t0.getFullYear(), t0.getMonth() - k, 1);
      const key = `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
      const m = its.filter((x) => x.date.startsWith(key));
      rows.push({ key, label: `${d.getFullYear()}.${p2(d.getMonth() + 1)}`, n: m.length, done: m.filter((x) => x.status === 'done').length, late: m.filter((x) => stateOf(x) === 'late').length, avg: m.length ? Math.round(m.reduce((s, x) => s + x.progress, 0) / m.length) : 0 });
    }
    const box = $('cal-progress');
    const h = el('div', 'adm-ch'); const tx = el('div');
    tx.append(el('h2', 'adm-h2', 'Биелэлтийн явц'), el('p', 'adm-note', 'Сүүлийн 6 сар: сар бүрийн ажлаас дууссан, хоцорсон нь'));
    h.append(tx);
    const ul = el('ul', 'cal-months');
    rows.forEach((r) => {
      const li = el('li'); li.title = `${r.label}: ${r.n} ажил, ${r.done} дууссан, ${r.late} хугацаа хэтэрсэн, дундаж биелэлт ${r.avg}%`;
      const lab = el('button', 'cal-mlab', r.label); lab.type = 'button';
      lab.addEventListener('click', () => { const [y, m] = r.key.split('-').map(Number); S.y = y; S.m = m - 1; render(); document.getElementById('cal-gridcard').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      const bar = el('span', 'cal-mbar');
      if (r.n) {
        const a = el('i', 'is-done'); a.style.width = `${(r.done / r.n) * 100}%`;
        const b = el('i', 'is-late'); b.style.width = `${(r.late / r.n) * 100}%`;
        bar.append(a, b);
      }
      const pct = r.n ? Math.round((r.done / r.n) * 100) : null;
      const num = el('span', 'cal-mnum'); num.append(el('b', null, pct == null ? '—' : `${pct}%`), el('small', null, r.n ? `${r.done}/${r.n}` : 'ажилгүй'));
      li.append(lab, bar, num); ul.append(li);
    });
    const legend = el('div', 'cal-legend');
    [['done', 'Дууссан'], ['late', 'Хугацаа хэтэрсэн'], ['rest', 'Үлдсэн']].forEach(([k, l]) => { const s = el('span', `cal-lg is-${k}`); s.append(el('i'), document.createTextNode(l)); legend.append(s); });
    const late = its.filter((x) => stateOf(x) === 'late').sort((a, b) => a.date.localeCompare(b.date));
    const lateBox = el('div', 'cal-late');
    lateBox.append(el('h3', 'adm-sub', `Хугацаа хэтэрсэн ажлууд${late.length ? ` (${late.length})` : ''}`));
    if (!late.length) lateBox.append(el('p', 'adm-empty', 'Хугацаа хэтэрсэн ажил алга.'));
    else {
      const l = el('ul', 'cal-list');
      late.slice(0, 8).forEach((x) => {
        const li = taskRow(x);
        const days = Math.round((parse(t) - parse(x.date)) / 86400000);
        li.querySelector('.cal-task-tx small') ? li.querySelector('.cal-task-tx small').prepend(document.createTextNode(`${x.date} · `)) : li.querySelector('.cal-task-tx').append(el('small', null, x.date));
        li.querySelector('.adm-pill').textContent = `${days} хоног хэтэрсэн`;
        l.append(li);
      });
      lateBox.append(l);
      if (late.length > 8) lateBox.append(el('p', 'adm-note', `Бусад ${late.length - 8} ажлыг хуанлиас харна уу.`));
    }
    box.replaceChildren(h, ul, legend, lateBox);
  }

  /* ---------- Хуанлийн удирдлага ---------- */
  $('cal-grid').addEventListener('click', (e) => {
    const c = e.target.closest('.cal-cell'); if (!c) return;
    S.sel = c.dataset.date;
    const d = parse(S.sel); if (d.getMonth() !== S.m || d.getFullYear() !== S.y) { S.y = d.getFullYear(); S.m = d.getMonth(); }
    history.replaceState(null, '', `#khuanli/${S.sel}`);
    render();
    if (window.matchMedia('(max-width:1100px)').matches) $('cal-day').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('cal-grid').addEventListener('dblclick', (e) => { const c = e.target.closest('.cal-cell'); if (c) openDlg(null, c.dataset.date); });
  $('cal-grid').addEventListener('keydown', (e) => {
    const map = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(e.key in map)) return;
    e.preventDefault();
    S.sel = addDays(S.sel, map[e.key]); const d = parse(S.sel); S.y = d.getFullYear(); S.m = d.getMonth();
    render(); const c = $('cal-grid').querySelector(`[data-date="${S.sel}"]`); if (c) c.focus();
  });
  const shift = (n) => { const d = new Date(S.y, S.m + n, 1); S.y = d.getFullYear(); S.m = d.getMonth(); render(); };
  $('cal-prev').addEventListener('click', () => shift(-1));
  $('cal-next').addEventListener('click', () => shift(1));
  $('cal-today').addEventListener('click', () => { S.sel = today(); S.y = t0.getFullYear(); S.m = t0.getMonth(); history.replaceState(null, '', '#khuanli'); render(); });
  $('cal-add').addEventListener('click', () => openDlg(null, S.sel));
  $('cal-xl').addEventListener('click', () => Promise.resolve(S.items || load()).then(exportXlsx));

  /* ---------- Ажил нэмэх / засах цонх ---------- */
  const dlg = $('cal-dlg'), form = $('cal-form');
  let editing = null;
  function openDlg(x, date) {
    editing = x || null;
    form.reset();
    $('cal-dlg-t').textContent = x ? 'Ажил засах' : 'Шинэ ажил';
    const f = form.elements;
    f.title.value = x ? x.title : ''; f.date.value = x ? x.date : (date || S.sel); f.time.value = x ? (x.time || '') : '';
    f.owner.value = x ? (x.owner || '') : ''; f.note.value = x ? (x.note || '') : '';
    setStatus(x ? x.status : 'plan', x ? x.progress : 0);
    $('cal-del').hidden = !x; $('cal-del').classList.remove('is-confirm'); $('cal-del').textContent = 'Устгах';
    $('cal-ferr').textContent = '';
    dlg.showModal(); f.title.focus();
  }
  function setStatus(st, pr) {
    form.querySelectorAll('[name="status"]').forEach((r) => { r.checked = r.value === st; });
    form.elements.progress.value = String(pr); $('cal-pval').textContent = `${pr}%`;
  }
  form.elements.progress.addEventListener('input', (e) => {
    const v = Number(e.target.value); $('cal-pval').textContent = `${v}%`;
    const st = v === 100 ? 'done' : v > 0 ? 'doing' : form.querySelector('[name="status"]:checked').value === 'done' ? 'plan' : form.querySelector('[name="status"]:checked').value;
    form.querySelectorAll('[name="status"]').forEach((r) => { r.checked = r.value === st; });
  });
  form.querySelectorAll('[name="status"]').forEach((r) => r.addEventListener('change', () => {
    const p = Number(form.elements.progress.value);
    if (r.value === 'done') setStatus('done', 100); else if (r.value === 'plan' && p === 100) setStatus('plan', 0); else if (r.value === 'doing' && (p === 0 || p === 100)) setStatus('doing', 50);
  }));
  $('cal-cancel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    if (!f.title.value.trim()) { $('cal-ferr').textContent = 'Ажлын нэрийг бичнэ үү.'; f.title.focus(); return; }
    if (!f.date.value) { $('cal-ferr').textContent = 'Огноог сонгоно уу.'; f.date.focus(); return; }
    const body = { action: editing ? 'update' : 'create', id: editing ? editing.id : undefined, title: f.title.value, date: f.date.value, time: f.time.value, owner: f.owner.value, note: f.note.value,
      status: form.querySelector('[name="status"]:checked').value, progress: Number(f.progress.value) };
    const btn = $('cal-save'); btn.disabled = true; $('cal-ferr').textContent = '';
    try {
      await save(body);
      S.sel = body.date; const d = parse(body.date); S.y = d.getFullYear(); S.m = d.getMonth();
      dlg.close(); render();
    } catch (er) {
      $('cal-ferr').textContent = er.message === 'storage_not_configured' ? 'Хадгалах сан холбогдоогүй байна.' : er.message === 'too_many' ? 'Ажлын тоо дээд хязгаарт хүрсэн.' : 'Хадгалж чадсангүй. Дахин оролдоно уу.';
    }
    btn.disabled = false;
  });
  $('cal-del').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!editing) return;
    if (!b.classList.contains('is-confirm')) { b.classList.add('is-confirm'); b.textContent = 'Дахин дарж устгана'; return; }
    b.disabled = true;
    try { await save({ action: 'delete', id: editing.id }); dlg.close(); render(); } catch (er) { $('cal-ferr').textContent = 'Устгаж чадсангүй.'; }
    b.disabled = false;
  });

  function exportXlsx() {
    if (!window.UBXlsx) { alert('Хуудсыг Ctrl+F5-аар шинэчилнэ үү.'); return; }
    const list = (S.items || []).slice().sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    window.UBXlsx.download(`ajlyn_khuanli_${today()}.xlsx`, 'Ажлын хуанли', ['№', 'Огноо', 'Цаг', 'Ажил', 'Хариуцагч', 'Төлөв', 'Биелэлт (%)', 'Тэмдэглэл', 'Дууссан'],
      list.map((x, i) => [i + 1, x.date, x.time || '', x.title, x.owner || '', ST[stateOf(x)][0], x.progress, x.note || '', x.doneAt ? x.doneAt.slice(0, 10) : '']), [5, 12, 8, 40, 20, 18, 12, 50, 12]);
  }

  document.addEventListener('adm:ann', () => { if (S.items) render(); });

  window.UBCal = {
    show(arg) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(arg || '')) { S.sel = arg; const d = parse(arg); S.y = d.getFullYear(); S.m = d.getMonth(); }
      if (window.UBAdminShell) window.UBAdminShell.needAnn();
      if (!S.items) load(); render();
    },
    load, items: () => S.items, exportXlsx, stateOf,
    openNew: (date) => openDlg(null, date || today()),
  };
})();

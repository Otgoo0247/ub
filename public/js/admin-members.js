/*
 * admin-members.js — «Гишүүнчлэл → Намын гишүүд» (#gishuun/nam): намын гишүүдийн жагсаалт, засах, устгах, сэргээх.
 * Өгөгдөл: /api/members?deleted=1 (зөвхөн админ). Засвар нь members.enc-ийг өөрчлөхгүй, Upstash-ийн давхаргад хадгалагдана.
 * window.UBAdmMembers = { show(), load(force) }
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const ICON = () => (window.UBAdmUI ? window.UBAdmUI.ICON : {});
  const S = { items: null, deleted: [], tab: 'live', q: '', dist: '', limit: 200, loading: null, sel: new Set() };
  const p2 = (n) => String(n).padStart(2, '0');
  const fmt = (iso) => { const d = new Date(iso); return iso && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}` : '—'; };
  const norm = (c) => String(c || '').toUpperCase().replace(/[\s-]/g, '');

  function load(force) {
    if (S.loading && !force) return S.loading;
    S.loading = fetch('/api/members?deleted=1', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      if (status === 401) { location.assign('/admin-login?next=/admin%23gishuun/nam'); return null; }
      if (status !== 200) { $('mem-sum').textContent = status === 503 ? 'Гишүүдийн файл (MEMBERS_KEY) тохируулагдаагүй байна.' : 'Гишүүдийн жагсаалтыг ачаалж чадсангүй.'; S.items = []; return null; }
      S.items = d.members || []; S.deleted = d.deleted || []; S.generated = d.generated;
      const ds = [...new Set(S.items.map((m) => m.dist).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'mn'));
      const sel = $('mem-dist'); const v = sel.value;
      sel.replaceChildren(new Option('Бүх дүүрэг', ''), ...ds.map((x) => new Option(`${x} дүүрэг`, x))); sel.value = ds.includes(v) ? v : '';
      render(); return S.items;
    }).catch(() => { $('mem-sum').textContent = 'Сервертэй холбогдож чадсангүй.'; return null; }).finally(() => { S.loading = null; });
    return S.loading;
  }

  async function post(body) {
    const r = await fetch('/api/members', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { location.assign('/admin-login?next=/admin%23gishuun/nam'); return { error: 'login_required' }; }
    return r.ok ? { ok: true, ...d } : d;
  }
  function ib(ic, label, cls) { const b = el('button', `pf-ib${cls ? ` ${cls}` : ''}`); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = ICON()[ic] || ''; return b; }

  function edit(m) {
    window.UBPersonForm.member({ title: 'Гишүүний мэдээлэл засах', sub: `${[m.dist && `${m.dist} дүүрэг`, m.kh].filter(Boolean).join(', ')} · урилгын код ${m.i}`, m,
      submit: async (fields) => { const r = await post({ action: 'update', code: m.i, fields }); if (r.ok) { load(true); refreshPeople(); } return r; } });
  }
  async function del(m, btn) {
    const yes = await window.UBPersonForm.confirm({ title: 'Гишүүнийг устгах уу?', text: `«${m.n}» нэрсийн жагсаалтаас хасагдаж, урилгын код болон нэвтрэх эрх нь хүчингүй болно.`,
      extra: 'Түүний урилгаар бүртгүүлсэн хүмүүс хэвээр үлдэнэ. «Устгасан» хэсгээс дахин сэргээж болно.', ok: 'Устгах', danger: true });
    if (!yes) return;
    btn.disabled = true;
    const r = await post({ action: 'delete', code: m.i });
    if (!r.ok) { btn.disabled = false; alert('Устгаж чадсангүй. Дахин оролдоно уу.'); }
    load(true); refreshPeople();
  }
  async function restore(m, btn) {
    btn.disabled = true;
    const r = await post({ action: 'restore', code: m.i });
    if (!r.ok) { btn.disabled = false; alert('Сэргээж чадсангүй. Дахин оролдоно уу.'); }
    load(true); refreshPeople();
  }
  // Урьсан хүний нэр «Урьсан хүмүүс» хүснэгтэд гарах тул тэрийг ч шинэчилнэ
  function refreshPeople() { if (window.UBAdmin && window.UBAdmin.loadRows) window.UBAdmin.loadRows(); }

  function render() {
    if (!S.items) return;
    $('mem-c-live').textContent = int(S.items.length); $('mem-c-del').textContent = int(S.deleted.length);
    document.querySelectorAll('[data-memtab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.memtab === S.tab)));
    const src = S.tab === 'del' ? S.deleted : S.items, q = S.q.trim().toLowerCase(), qc = norm(S.q);
    const list = src.filter((m) => (!S.dist || m.dist === S.dist) && (!q || m.n.toLowerCase().includes(q) || (qc.length >= 3 && norm(m.i).includes(qc)) || String(m.u || '').toLowerCase().includes(q)));
    $('mem-sum').textContent = S.tab === 'del'
      ? `${int(list.length)} устгасан гишүүн${S.deleted.length ? ' · «Сэргээх» дарахад жагсаалтад буцаж орно' : ''}`
      : `${int(list.length)} гишүүн${list.length !== S.items.length ? ` (нийт ${int(S.items.length)})` : ''}${S.generated ? ` · анхны жагсаалт ${S.generated}` : ''} · засвар нь Excel-ийн файлыг өөрчлөхгүй`;
    const body = $('mem-body');
    if (!list.length) { body.replaceChildren(el('p', 'adm-empty adm-pad', S.tab === 'del' ? 'Устгасан гишүүн алга.' : 'Шүүлтэд тохирох гишүүн алга.')); return; }
    const wrap = el('div', 'ub-tablewrap adm-wrap'), t = el('table', 'ub-table adm-table');
    const hr = el('tr');
    const live = S.tab !== 'del', vis = list.slice(0, S.limit).filter((m) => m.i);
    if (live) {
      const all = el('input'); all.type = 'checkbox'; all.className = 'adm-chk'; all.setAttribute('aria-label', 'Харагдаж буй бүгдийг сонгох');
      all.checked = vis.length > 0 && vis.every((m) => S.sel.has(m.i));
      all.addEventListener('change', () => { vis.forEach((m) => (all.checked ? S.sel.add(m.i) : S.sel.delete(m.i))); render(); });
      const th0 = el('th', 'adm-chkc'); th0.scope = 'col'; th0.append(all); hr.append(th0);
    }
    [['№', 'n'], ['Нэр'], ['Хүйс'], ['Нас', 'n'], ['Дүүрэг, хороо'], ['Үүр'], ['Төлөв'], ['Урилгын код'], [S.tab === 'del' ? 'Устгасан' : 'Зассан'], ['Үйлдэл', 'r pf-actc']]
      .forEach(([h, c]) => { const th = el('th', c || null, h); th.scope = 'col'; hr.append(th); });
    const thead = el('thead'); thead.append(hr);
    const tb = el('tbody');
    list.slice(0, S.limit).forEach((m, i) => {
      const tr = el('tr');
      const when = S.tab === 'del' ? m.deletedAt : m.edited;
      const act = el('td', 'r pf-actc'), w = el('span', 'pf-acts');
      if (S.tab === 'del') { const b = el('button', 'adm-rowbtn', 'Сэргээх'); b.type = 'button'; b.addEventListener('click', () => restore(m, b)); w.append(b); }
      else if (m.i) {
        const h = ib('history', `${m.n} — засварын түүх`); h.addEventListener('click', () => window.UBAdmin.showHistory('member', m.i, m.n));
        const e = ib('edit', `${m.n} — засах`); e.addEventListener('click', () => edit(m)); const d = ib('trash', `${m.n} — устгах`, 'is-del'); d.addEventListener('click', () => del(m, d)); w.append(h, e, d);
      }
      act.append(w);
      if (live) { const c0 = el('td', 'adm-chkc'); if (m.i) { const cb = el('input'); cb.type = 'checkbox'; cb.className = 'adm-chk'; cb.checked = S.sel.has(m.i); cb.setAttribute('aria-label', `${m.n} — сонгох`); cb.addEventListener('change', () => { if (cb.checked) S.sel.add(m.i); else S.sel.delete(m.i); render(); }); c0.append(cb); } tr.append(c0); }
      tr.append(el('td', 'n', String(i + 1)), el('td', 'adm-name', m.n), el('td', null, m.g || '—'), el('td', 'n', m.a == null ? '—' : String(m.a)),
        el('td', null, [m.dist, m.kh].filter(Boolean).join(', ') || '—'), el('td', null, m.u || '—'), el('td', null, m.s || '—'),
        el('td', 'adm-mono', m.i || '—'), el('td', 'adm-date', fmt(when)), act);
      tb.append(tr);
    });
    t.append(thead, tb); wrap.append(t);
    const out = [wrap];
    if (live && S.sel.size) out.unshift(bulkBar());
    if (list.length > S.limit) { const more = el('button', 'ann-all', `Дахиад харуулах (${int(list.length - S.limit)} үлдсэн)`); more.type = 'button'; more.addEventListener('click', () => { S.limit += 200; render(); }); out.push(more); }
    body.replaceChildren(...out);
  }

  function bulkBar() {
    const n = S.sel.size, bar = el('div', 'adm-bulk'); bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Сонгосон гишүүд');
    bar.append(el('b', null, `${int(n)} сонгосон`));
    const set = (key, label) => {
      const b = el('button', 'adm-btn', `${label} өөрчлөх`); b.type = 'button';
      b.addEventListener('click', async () => {
        const inp = el('input'); inp.type = 'text'; inp.maxLength = 40; inp.autocomplete = 'off';
        const f = el('label', 'pf-field is-wide'); f.append(el('span', null, `Шинэ ${label.toLowerCase()} (хоосон бол арилгана)`), inp);
        const ok = await window.UBAdminPro.dialog({ title: `${int(n)} гишүүний ${label.toLowerCase()} өөрчлөх`, body: [f], ok: 'Хадгалах',
          submit: async () => { const r = await post({ action: 'bulk_update', codes: [...S.sel], fields: { [key]: inp.value } }); return r.ok ? r : { error: 'Хадгалж чадсангүй.' }; } });
        if (ok) { S.sel.clear(); load(true); }
      });
      return b;
    };
    const del2 = el('button', 'adm-btn pro-btn-danger', 'Устгах'); del2.type = 'button';
    del2.addEventListener('click', async () => {
      if (!(await window.UBPersonForm.confirm({ title: `${int(n)} гишүүнийг устгах уу?`, text: 'Урилгын код, нэвтрэх эрх нь хүчингүй болно. «Устгасан» хэсгээс сэргээж болно.', ok: 'Устгах', danger: true }))) return;
      del2.disabled = true; const r = await post({ action: 'bulk_delete', codes: [...S.sel] });
      if (r.ok) { S.sel.clear(); load(true); refreshPeople(); } else { del2.disabled = false; alert('Устгаж чадсангүй.'); }
    });
    const cl = el('button', 'adm-ghostbtn', 'Сонголтыг цуцлах'); cl.type = 'button'; cl.addEventListener('click', () => { S.sel.clear(); render(); });
    bar.append(set('s', 'Төлөв'), set('u', 'Үүр'), del2, cl);
    return bar;
  }

  let qt = 0;
  document.addEventListener('DOMContentLoaded', () => {
    if (!$('adm-mem')) return;
    $('mem-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value; S.limit = 200; render(); }, 120); });
    $('mem-dist').addEventListener('change', (e) => { S.dist = e.target.value; S.limit = 200; render(); });
    document.querySelectorAll('[data-memtab]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.memtab; S.limit = 200; render(); }));
  });
  window.UBAdmMembers = { show() { if (!S.items) load(); else render(); }, load };
})();

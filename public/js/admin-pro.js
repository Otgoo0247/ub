/*
 * admin-pro.js — админ хэсгийн нэмэлт удирдлага:
 *   • эрхийн түвшингээр (owner / admin / events / viewer) цэс, товч нуух (эрхийг ҮРГЭЛЖ сервер шалгана)
 *   • Тохиргоо → «Админ хэрэглэгчид» (зөвхөн эзэмшигч), «Нөөц хуулбар ба өгөгдөл», «Ирцийн зураг хадгалах хугацаа»
 * Бусад модуль ашиглах: window.UBAdminPro = { role(), can(write), dialog(opts) }
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ICON = () => (window.UBAdmUI ? window.UBAdmUI.ICON : {});
  const p2 = (n) => String(n).padStart(2, '0');
  const ago = (iso) => { const t = Date.parse(iso); if (!iso || Number.isNaN(t)) return '—'; const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'дөнгөж сая'; if (m < 60) return `${m} мин өмнө`; const h = Math.round(m / 60); if (h < 24) return `${h} цагийн өмнө`; const d = Math.round(h / 24); return d === 1 ? 'өчигдөр' : d < 30 ? `${d} өдрийн өмнө` : fmt(iso).slice(0, 10); };
  const fmt = (iso) => { const d = new Date(iso); return iso && !Number.isNaN(+d) ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}` : '—'; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const S = { role: null, me: null, mounted: false };
  const NAV = {
    events: new Set(['samb', 'arga', 'irts', 'zarlal', 'khuanli', 'sudalgaa', 'tailan', 'tokhirgoo']),
    region: new Set(['samb', 'salbar', 'gishuun', 'arga', 'irts', 'zarlal', 'khuanli', 'sudalgaa', 'soshial', 'onoo', 'erembe', 'tailan', 'tokhirgoo']),
  };
  const UB = 'R07';
  const can = (write) => S.role === 'owner' || S.role === 'admin' || (!write && !!S.role);

  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) location.assign(`/admin-login?next=${encodeURIComponent(location.pathname + location.hash)}`);
    return { ok: r.ok, status: r.status, d };
  }
  function save(blob, name) { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }

  /* ---------- Ерөнхий цонх (person-form.css-ийн хэв маяг) ---------- */
  function dialog(o) {
    return new Promise((resolve) => {
      const d = el('dialog', 'pf-dlg'); const f = el('form', 'pf-form'); f.noValidate = true;
      const head = el('div', 'pf-head'); head.append(el('h2', 'pf-title', o.title)); if (o.sub) head.append(el('p', 'pf-sub', o.sub));
      const x = el('button', 'pf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Хаах'); head.append(x);
      const body = el('div', 'pf-body'); (o.body || []).forEach((n) => body.append(n));
      const msg = el('p', 'pf-msg'); msg.setAttribute('role', 'alert');
      const foot = el('div', 'pf-foot');
      if (o.cancel !== false) { const c = el('button', 'pf-btn', o.cancel || 'Болих'); c.type = 'button'; c.addEventListener('click', () => d.close()); foot.append(c); }
      const ok = el('button', `pf-btn ${o.danger ? 'is-danger' : 'is-primary'}`, o.ok || 'Хадгалах'); ok.type = 'submit'; foot.append(ok);
      f.append(head, body, msg, foot); d.append(f); document.body.append(d);
      let val = null;
      x.addEventListener('click', () => d.close());
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); msg.textContent = '';
        if (!o.submit) { val = true; d.close(); return; }
        ok.disabled = true; const r = await o.submit(msg).catch(() => ({ error: 'Сервертэй холбогдож чадсангүй.' })); ok.disabled = false;
        if (r && r.error) { msg.textContent = r.error; return; }
        val = r || true; d.close();
      });
      d.addEventListener('close', () => { setTimeout(() => d.remove(), 0); resolve(val); });
      d.showModal(); const first = body.querySelector('input,select'); if (first) first.focus(); else ok.focus();
    });
  }
  const field = (label, input, wide, hint) => { const l = el('label', `pf-field${wide ? ' is-wide' : ''}`); l.append(el('span', null, label), input); if (hint) l.append(el('small', 'pf-hint', hint)); return l; };
  const inp = (type, attrs = {}) => { const i = el('input'); i.type = type; Object.entries(attrs).forEach(([k, v]) => i.setAttribute(k, v)); return i; };
  const sel = (opts, v) => { const s = el('select'); opts.forEach(([a, b]) => { const o = el('option', null, b); o.value = a; s.append(o); }); if (v != null) s.value = v; return s; };
  function secretBox(pw, label) {
    const w = el('div', 'pro-secret is-wide'); w.append(el('span', null, label || 'Нууц үг'), el('code', null, pw));
    const b = el('button', 'pf-btn', 'Хуулах'); b.type = 'button';
    b.addEventListener('click', () => { if (navigator.clipboard) navigator.clipboard.writeText(pw).then(() => { b.textContent = '✓ Хуулсан'; }, () => {}); });
    w.append(b); return w;
  }
  function totpBox(otpauth, secret) {
    const w = el('div', 'pro-totp is-wide');
    if (window.UBQR) w.append(window.UBQR.svg(otpauth, { label: '2 шатлалтын QR код' }));
    const t = el('div'); t.append(el('b', null, 'Google Authenticator-оор уншуулна'), el('p', 'pf-note', 'Апп → «+» → «QR код уншуулах». Уншуулж чадахгүй бол доорх түлхүүрийг гараар оруулна.'), el('code', null, secret.replace(/(.{4})/g, '$1 ').trim()));
    w.append(t); return w;
  }

  /* ---------- Эрхээр нуух ---------- */
  function applyRole() {
    const root = document.documentElement;
    root.dataset.arole = S.role;
    if (S.role === 'region') {
      root.dataset.aregion = S.me.region || '';
      if (S.me.region === UB) NAV.region.add('hunam');
      // Бусад бүсийн админд намын гишүүд (УБ-ын хороод), нэвтрэх эрх хамаарахгүй
      document.querySelectorAll('.adm-subnav [data-sub="nam"], .adm-subnav [data-sub="erh"]').forEach((b) => { b.hidden = S.me.region !== UB; });
      let chip = $('pro-scope');
      if (!chip) { chip = el('span', 'pro-scope'); chip.id = 'pro-scope'; const top = document.querySelector('.adm-userbtn'); if (top) top.closest('.adm-pop-wrap').before(chip); }
      chip.textContent = S.me.regionName || 'Бүс'; chip.title = `Та зөвхөн ${S.me.regionName || 'өөрийн бүс'}-ийн мэдээллийг харж, засна`;
    }
    const allow = NAV[S.role];
    document.querySelectorAll('.adm-nav-a[data-nav]').forEach((a) => { a.hidden = !!allow && !allow.has(a.dataset.nav); });
    // Бүлгийн гарчиг: доорх бүх цэс нуугдсан бол гарчгийг ч нууна
    let head = null, any = false;
    const flush = () => { if (head) head.hidden = !any; };
    document.querySelectorAll('.adm-nav > *').forEach((n) => { if (n.classList.contains('adm-nav-h')) { flush(); head = n; any = false; } else if (n.matches('.adm-nav-a') && !n.hidden) any = true; });
    flush();
    const small = document.querySelector('.adm-user-tx small'); if (small) small.textContent = S.role === 'region' ? `${S.me.regionName || 'Бүсийн админ'}` : S.me.roleName || 'Админ';
    const nm = $('ub-user'); if (nm && S.me.name && S.role !== 'owner') nm.textContent = S.me.name;
    guardPage();
  }
  function guardPage() {
    const allow = NAV[S.role]; if (!allow) return;
    const [page, sub] = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    if (page && !allow.has(page) && page !== 'samb') location.replace('#samb');
    else if (S.role === 'region' && S.me.region !== UB && page === 'gishuun' && (sub === 'nam' || sub === 'erh')) location.replace('#gishuun');
  }
  window.addEventListener('hashchange', () => { if (S.role) { guardPage(); if (location.hash.startsWith('#tokhirgoo')) mountSettings(); } });

  /* ---------- Тохиргоо: картууд ---------- */
  function mountSettings() {
    const page = document.querySelector('.adm-page[data-page="tokhirgoo"]'); if (!page || !S.role) return;
    let box = $('pro-cards');
    if (!box) { box = el('div', 'pro-cards'); box.id = 'pro-cards'; page.querySelector('.adm-pagehead').after(box); }
    const cards = [];
    if (S.role === 'owner') cards.push(adminsCard());
    if (S.role === 'owner' || S.role === 'admin') cards.push(backupCard());
    cards.push(locCard());
    cards.push(photoCard());
    box.replaceChildren(...cards);
  }

  /* Админ хэрэглэгчид */
  function adminsCard() {
    const c = el('div', 'adm-card pro-card'); c.id = 'pro-admins';
    const h = el('div', 'adm-cardhead adm-cardhead-0'); const tx = el('div');
    tx.append(el('h2', 'adm-h2', 'Админ хэрэглэгчид'), el('p', 'adm-note', 'Эзэмшигч (Vercel-ийн AUTH_USERNAME) бүх эрхтэй. Бусад хүнд тусдаа нэвтрэх нэр, эрхийн түвшин өгнө. Нууц үгийг буцааж тайлах боломжгүй хэлбэрээр хадгална.'));
    const add = el('button', 'adm-btn is-primary', 'Админ нэмэх'); add.type = 'button'; add.addEventListener('click', () => createAdmin(c));
    h.append(tx, add);
    const body = el('div', 'pro-body', 'Ачаалж байна…');
    c.append(h, body); loadAdmins(c); return c;
  }
  async function loadAdmins(c) {
    const body = c.querySelector('.pro-body');
    const r = await api('GET', '/api/admins');
    if (!r.ok) { body.textContent = r.status === 503 ? 'Хадгалах сан холбогдоогүй байна.' : 'Ачаалж чадсангүй.'; return; }
    const roles = r.d.roles || {};
    const wrap = el('div', 'ub-tablewrap adm-wrap'), t = el('table', 'ub-table adm-table is-compact');
    const hr = el('tr'); ['Нэвтрэх нэр', 'Нэр', 'Эрх', '2 шатлалт', 'Төлөв', 'Сүүлд орсон', ''].forEach((x, i) => { const th = el('th', i === 6 ? 'r pf-actc' : null, x); th.scope = 'col'; hr.append(th); });
    const thead = el('thead'); thead.append(hr); const tb = el('tbody');
    const owner = el('tr'); owner.append(el('td', 'adm-mono', r.d.owner || '—'), el('td', null, 'Эзэмшигч'), el('td', null, roles.owner || 'Эзэмшигч'), el('td', 'adm-muted', 'Vercel-ээр'), el('td', null, 'Идэвхтэй'), el('td', 'adm-muted', '—'), el('td', 'r pf-actc'));
    tb.append(owner);
    (r.d.items || []).forEach((a) => {
      const tr = el('tr');
      const regs = r.d.regions || [];
      const rs = sel([['admin', roles.admin], ['events', roles.events], ['viewer', roles.viewer], ...regs.map((g) => [`region:${g.id}`, `Бүсийн админ — ${g.name}`])], a.role === 'region' ? `region:${a.region}` : a.role);
      rs.setAttribute('aria-label', `${a.u} — эрх`); rs.className = 'dash-select pro-sel';
      rs.addEventListener('change', async () => {
        const [role, region] = rs.value.split(':');
        rs.disabled = true; const x = await api('POST', '/api/admins', { action: 'update', u: a.u, role, region: region || null }); rs.disabled = false;
        if (!x.ok) { alert(x.d.error === 'region_taken' ? `${x.d.regionName}-д идэвхтэй админ (${x.d.by}) байна. Нэг бүсэд нэг админ.` : 'Өөрчилж чадсангүй.'); loadAdmins(c); } else loadAdmins(c);
      });
      const tf = el('button', `pro-tog${a.totp ? ' is-on' : ''}`, a.totp ? 'Асаалттай' : 'Унтраалттай'); tf.type = 'button'; tf.title = a.totp ? 'Дарж унтраана' : 'Дарж асаана'; tf.setAttribute('aria-pressed', String(!!a.totp));
      tf.addEventListener('click', async () => {
        if (a.totp && !(await window.UBPersonForm.confirm({ title: '2 шатлалтыг унтраах уу?', text: `${a.u} зөвхөн нууц үгээр нэвтэрнэ.`, ok: 'Унтраах' }))) return;
        const x = await api('POST', '/api/admins', { action: 'totp', u: a.u, on: !a.totp });
        if (!x.ok) { alert('Өөрчилж чадсангүй.'); return; }
        if (x.d.otpauth) await dialog({ title: '2 шатлалт асаалаа', sub: `${a.u}-д дамжуулна. Энэ кодыг дахин харуулахгүй.`, body: [totpBox(x.d.otpauth, x.d.secret)], ok: 'Ойлголоо', cancel: false });
        loadAdmins(c);
      });
      const st = el('button', `pro-tog${a.disabled ? '' : ' is-on'}`, a.disabled ? 'Хаасан' : 'Идэвхтэй'); st.type = 'button'; st.title = a.disabled ? 'Дарж нээнэ' : 'Дарж хаана (нэвтрэх боломжгүй болно)'; st.setAttribute('aria-pressed', String(!a.disabled));
      st.addEventListener('click', async () => { const x = await api('POST', '/api/admins', { action: 'update', u: a.u, disabled: !a.disabled }); if (x.ok) loadAdmins(c); else alert('Өөрчилж чадсангүй.'); });
      const act = el('td', 'r pf-actc'); const w = el('span', 'pf-acts');
      const pw = el('button', 'adm-rowbtn', 'Нууц үг'); pw.type = 'button'; pw.title = 'Нууц үг шинэчлэх';
      pw.addEventListener('click', async () => {
        if (!(await window.UBPersonForm.confirm({ title: 'Нууц үг шинэчлэх үү?', text: `${a.u}-ийн хуучин нууц үг ажиллахаа больж, нээлттэй сешнүүд нь хаагдана.`, ok: 'Шинэчлэх' }))) return;
        const x = await api('POST', '/api/admins', { action: 'reset_password', u: a.u });
        if (x.ok) await dialog({ title: 'Шинэ нууц үг', sub: `${a.u}-д дамжуулна. Дахин харуулахгүй.`, body: [secretBox(x.d.password)], ok: 'Ойлголоо', cancel: false });
        else alert('Шинэчилж чадсангүй.');
      });
      const del = el('button', 'pf-ib is-del'); del.type = 'button'; del.innerHTML = ICON().trash || '×'; del.setAttribute('aria-label', `${a.u} — устгах`); del.title = 'Устгах';
      del.addEventListener('click', async () => { if (await window.UBPersonForm.confirm({ title: 'Админыг устгах уу?', text: `${a.u} (${a.name}) нэвтрэх боломжгүй болно.`, ok: 'Устгах', danger: true })) { const x = await api('POST', '/api/admins', { action: 'delete', u: a.u }); if (x.ok) loadAdmins(c); } });
      w.append(pw, del); act.append(w);
      const rtd = el('td'); rtd.append(rs); const ttd = el('td'); ttd.append(tf); const std = el('td'); std.append(st);
      tr.append(el('td', 'adm-mono', a.u), el('td', null, a.name), rtd, ttd, std, (() => { const c = el('td', 'adm-date pro-last', ago(a.last)); if (a.last) c.title = fmt(a.last); return c; })(), act);
      tb.append(tr);
    });
    t.append(thead, tb); wrap.append(t);
    const cov = el('div', 'pro-regions');
    (r.d.regions || []).forEach((g) => { const a = (r.d.items || []).find((x) => x.role === 'region' && x.region === g.id && !x.disabled); const ch = el('span', `pro-reg${a ? ' is-set' : ''}`); ch.append(el('b', null, g.name), el('small', null, a ? `${a.name} (${a.u})` : 'админгүй')); cov.append(ch); });
    const legend = el('p', 'adm-note pro-legend', 'Бүсийн админ — зөвхөн өөрийн бүсийн бүртгүүлэгч, ахлагч, ирц, судалгааны хариултыг харах, засах (Улаанбаатарын бүс бол намын гишүүд, нэвтрэх эрх ч); нийтлэг зарлал, хуанли, судалгааг зөвхөн харна. Бүрэн эрх — бүх өгөгдлийг харах, засах (админ удирдах, нөөцөөс сэргээхээс бусад). Арга хэмжээ, ирц — зөвхөн арга хэмжээ, ирц, зарлал, хуанли, судалгаа. Зөвхөн харах — юуг ч өөрчлөхгүй. Эрх, төлөв өөрчлөхөд тухайн хүний нээлттэй сешн хаагдана.');
    body.replaceChildren(cov, wrap, legend);
  }
  async function createAdmin(c) {
    const u = inp('text', { maxlength: '32', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'жишээ: bat.erdene' });
    const n = inp('text', { maxlength: '60', autocomplete: 'off', placeholder: 'Овог нэр' });
    const REG = [['R01', 'Хангайн бүс'], ['R02', 'Баруун бүс'], ['R03', 'Хойд бүс'], ['R04', 'Төвийн бүс'], ['R05', 'Зүүн бүс'], ['R06', 'Говийн бүс'], ['R07', 'Улаанбаатарын бүс']];
    const r = sel([['region', 'Бүсийн админ'], ['admin', 'Бүрэн эрх'], ['events', 'Арга хэмжээ, ирц'], ['viewer', 'Зөвхөн харах']], 'region');
    const rg = sel([['', 'Бүс сонгох…'], ...REG], '');
    const rgF = field('Бүс', rg, true, 'Бүсийн админ зөвхөн тухайн бүсийн бүртгүүлэгч, ахлагч, ирцийг харж, засна. Бүс бүрт нэг админ.');
    r.addEventListener('change', () => { rgF.hidden = r.value !== 'region'; });
    const pw = inp('text', { maxlength: '128', autocomplete: 'off', placeholder: 'Хоосон бол автоматаар үүснэ' });
    const tw = el('label', 'pf-field is-wide pro-check'); const tc = inp('checkbox'); tw.append(tc, el('span', null, '2 шатлалт нэвтрэлт (Google Authenticator) асаах'));
    let out = null;
    const ok = await dialog({ title: 'Админ нэмэх', body: [field('Нэвтрэх нэр', u, false, 'Латин жижиг үсэг, тоо, . _ -'), field('Нэр', n), field('Эрх', r, true), rgF, field('Нууц үг', pw, true, '12-оос дээш тэмдэгт. Хоосон орхивол хүчтэй нууц үг үүсгэнэ.'), tw],
      ok: 'Нэмэх', submit: async () => {
        const x = await api('POST', '/api/admins', { action: 'create', u: u.value.trim(), name: n.value.trim(), role: r.value, region: r.value === 'region' ? rg.value : undefined, password: pw.value || undefined, totp: tc.checked });
        if (x.ok) { out = x.d; return true; }
        const F = { u: 'нэвтрэх нэр (3–32, латин жижиг үсэг, тоо)', name: 'нэр', role: 'эрх', region: 'бүс', password: 'нууц үг (12-оос дээш тэмдэгт)' };
        return { error: x.d.error === 'exists' ? 'Ийм нэвтрэх нэр бүртгэлтэй байна.' : x.d.error === 'region_taken' ? `${x.d.regionName}-д идэвхтэй админ (${x.d.by}) аль хэдийн байна. Нэг бүсэд нэг админ.` : x.d.error === 'owner_name' ? 'Эзэмшигчийн нэртэй ижил байж болохгүй.' : x.d.fields ? `Шалгана уу: ${x.d.fields.map((k) => F[k] || k).join(', ')}.` : 'Нэмж чадсангүй.' };
      } });
    if (!ok || !out) return;
    const body = [el('p', 'pf-note is-wide', `${out.item.u} (${out.item.name}) нэмэгдлээ. Нэвтрэх хаяг: ${location.origin}/admin-login`)];
    if (out.password) body.push(secretBox(out.password));
    if (out.otpauth) body.push(totpBox(out.otpauth, out.secret));
    body.push(el('p', 'pf-note is-wide', 'Эдгээрийг дахин харуулахгүй — одоо хуулж аваад тухайн хүнд аюулгүй замаар дамжуулна уу.'));
    await dialog({ title: 'Админ нэмэгдлээ', body, ok: 'Ойлголоо', cancel: false });
    loadAdmins(c);
  }

  /* Нөөц хуулбар */
  const LAST = 'ub.lastBackup.v1';
  const lastBackup = () => { try { return localStorage.getItem(LAST); } catch (e) { return null; } };
  async function downloadBackup(msgEl) {
    if (msgEl) msgEl.textContent = 'Нөөц бэлдэж байна…';
    const r = await fetch('/api/backup', { credentials: 'same-origin' });
    if (!r.ok) { if (msgEl) msgEl.textContent = r.status === 403 ? 'Эрх хүрэлцэхгүй.' : 'Нөөц бэлдэж чадсангүй.'; return false; }
    const blob = await r.blob();
    const name = (/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '') || [])[1] || 'ub-backup.ubbak';
    save(blob, name);
    try { localStorage.setItem(LAST, new Date().toISOString()); } catch (e) { /* */ }
    if (msgEl) msgEl.textContent = `«${name}» татагдлаа (${Math.max(1, Math.round(blob.size / 1024))} КБ). Аюулгүй газар (USB, хувийн диск) хадгална уу.`;
    return true;
  }
  function backupCard() {
    const c = el('div', 'adm-card pro-card'); c.id = 'pro-backup';
    const h = el('div', 'adm-cardhead adm-cardhead-0'); const tx = el('div');
    tx.append(el('h2', 'adm-h2', 'Нөөц хуулбар ба өгөгдөл'), el('p', 'adm-note', 'Бүх бүртгэл, ирц, зарлал, хуанли, судалгаа, тохиргоог нэг шифрлэгдсэн файлаар (.ubbak) татна. Файлыг зөвхөн энэ сайтын MEMBERS_KEY-ээр нээж сэргээнэ. Ирцийн зураг нөөцөд орохгүй.'));
    const btns = el('div', 'adm-cardhead-btns');
    const dl = el('button', 'adm-btn is-primary', 'Нөөц татах'); dl.type = 'button';
    btns.append(dl); h.append(tx, btns);
    const lb = lastBackup(), days = lb ? Math.floor((Date.now() - Date.parse(lb)) / 86400000) : null;
    const status = el('p', `pro-status${days == null || days > 7 ? ' is-warn' : ''}`, lb ? `Энэ төхөөрөмжөөс сүүлд татсан: ${fmt(lb)} (${days ? `${days} хоногийн өмнө` : 'өнөөдөр'})${days > 7 ? ' — 7 хоног тутамд татахыг зөвлөж байна' : ''}` : 'Энэ төхөөрөмжөөс нөөц татаагүй байна. 7 хоног тутамд татахыг зөвлөж байна.');
    const msg = el('p', 'adm-sum adm-sum-0'); msg.setAttribute('role', 'status');
    dl.addEventListener('click', async () => { dl.disabled = true; await downloadBackup(msg); dl.disabled = false; });
    const info = el('div', 'pro-groups');
    const ib = el('button', 'adm-ghostbtn', 'Бүлэг бүрийн хэмжээг харах'); ib.type = 'button';
    ib.addEventListener('click', async () => {
      ib.disabled = true; ib.textContent = 'Тоолж байна…';
      const r = await api('GET', '/api/backup?info=1');
      if (!r.ok) { ib.textContent = 'Ачаалж чадсангүй'; return; }
      const ul = el('ul', 'pro-glist'); (r.d.groups || []).forEach((g) => { const li = el('li'); li.append(el('span', null, g.name), el('b', null, int(g.items))); ul.append(li); });
      info.replaceChildren(ul);
    });
    info.append(ib);
    c.append(h, status, msg, info);
    if (S.role === 'owner') {
      const danger = el('div', 'pro-danger');
      danger.append(el('h3', 'adm-sub', 'Эрсдэлтэй үйлдэл (зөвхөн эзэмшигч)'));
      const rw = el('div', 'pro-row');
      const file = inp('file', { accept: '.ubbak,text/plain' }); file.hidden = true;
      const rb = el('button', 'adm-btn', 'Нөөцөөс сэргээх…'); rb.type = 'button'; rb.addEventListener('click', () => file.click());
      const cb = el('button', 'adm-btn pro-btn-danger', 'Өгөгдөл цэвэрлэх…'); cb.type = 'button';
      rw.append(rb, cb, file);
      danger.append(rw, el('p', 'adm-note', 'Сэргээхэд файлд байгаа өгөгдлөөр ОДООГИЙН өгөгдлийг бүрэн солино. Цэвэрлэх нь туршилтын үеийн бүртгэлийг устгахад зориулагдсан. Аль алинд нь эхлээд одоогийн өгөгдлийн нөөцийг автоматаар татна.'));
      file.addEventListener('change', async () => { const f = file.files[0]; file.value = ''; if (f) await restoreFlow(f, msg); });
      cb.addEventListener('click', () => clearFlow(msg));
      c.append(danger);
    }
    return c;
  }
  async function restoreFlow(f, msg) {
    if (f.size > 4.3 * 1024 * 1024) { alert('Файл хэт том байна (4 МБ-аас их).'); return; }
    const text = (await f.text()).trim();
    if (!text.startsWith('r1.')) { alert('Энэ нь сайтын нөөц файл (.ubbak) биш байна.'); return; }
    const conf = inp('text', { autocomplete: 'off', placeholder: 'СЭРГЭЭХ' });
    const pre = inp('checkbox'); pre.checked = true; const pw = el('label', 'pf-field is-wide pro-check'); pw.append(pre, el('span', null, 'Эхлээд одоогийн өгөгдлийн нөөцийг татах (зөвлөмж)'));
    const ok = await dialog({ title: 'Нөөцөөс сэргээх үү?', sub: f.name, danger: true, ok: 'Сэргээх',
      body: [el('p', 'pf-note is-wide', 'Файлд байгаа бүх бүлгийн (бүртгэл, ирц, зарлал, хуанли, судалгаа, нэвтрэх эрх, тохиргоо, админууд…) одоогийн өгөгдөл устаж, файлынхаар солигдоно. Ирцийн зураг хөндөгдөхгүй.'), pw, field('Баталгаажуулахын тулд СЭРГЭЭХ гэж бичнэ үү', conf, true)],
      submit: async () => {
        if (conf.value.trim() !== 'СЭРГЭЭХ') return { error: 'СЭРГЭЭХ гэж яг бичнэ үү.' };
        if (pre.checked && !(await downloadBackup(msg))) return { error: 'Одоогийн нөөцийг татаж чадсангүй — сэргээлтийг зогсоолоо.' };
        const x = await api('POST', '/api/backup', { action: 'restore', data: text, confirm: 'СЭРГЭЭХ' });
        if (!x.ok) return { error: x.d.error === 'bad_file' ? 'Файлыг нээж чадсангүй (өөр сайтын, эвдэрсэн эсвэл MEMBERS_KEY өөр).' : 'Сэргээж чадсангүй.' };
        return x.d;
      } });
    if (ok && ok.ok) { msg.textContent = `${fmt(ok.from)}-ны нөөцөөс ${ok.restored.length} бүлэг сэргээлээ. Хуудсыг шинэчилж байна…`; setTimeout(() => location.reload(), 1800); }
  }
  async function clearFlow(msg) {
    const r = await api('GET', '/api/backup?info=1');
    const groups = r.ok ? (r.d.groups || []).filter((g) => g.clear) : [];
    const boxes = groups.map((g) => { const l = el('label', 'pf-field is-wide pro-check'); const c = inp('checkbox'); c.value = g.id; l.append(c, el('span', null, `${g.name} (${int(g.items)})`)); return l; });
    const conf = inp('text', { autocomplete: 'off', placeholder: 'УСТГАХ' });
    const ok = await dialog({ title: 'Өгөгдөл цэвэрлэх', sub: 'Тохиргоо, админ, аюулгүй байдлын бүртгэл хөндөгдөхгүй.', danger: true, ok: 'Устгах',
      body: [...boxes, field('Баталгаажуулахын тулд УСТГАХ гэж бичнэ үү', conf, true), el('p', 'pf-note is-wide', 'Эхлээд одоогийн өгөгдлийн нөөцийг автоматаар татна. Буруу устгавал тэр файлаас сэргээнэ.')],
      submit: async () => {
        const ids = boxes.map((l) => l.querySelector('input')).filter((c) => c.checked).map((c) => c.value);
        if (!ids.length) return { error: 'Устгах бүлгээ сонгоно уу.' };
        if (conf.value.trim() !== 'УСТГАХ') return { error: 'УСТГАХ гэж яг бичнэ үү.' };
        if (!(await downloadBackup(msg))) return { error: 'Нөөц татаж чадсангүй — устгалыг зогсоолоо.' };
        const x = await api('POST', '/api/backup', { action: 'clear', groups: ids, confirm: 'УСТГАХ' });
        return x.ok ? x.d : { error: 'Устгаж чадсангүй.' };
      } });
    if (ok && ok.ok) { msg.textContent = `${ok.cleared.length} бүлгийн өгөгдлийг устгалаа. Хуудсыг шинэчилж байна…`; setTimeout(() => location.reload(), 1800); }
  }

  /* Ирцийн байршил: горим + ерөнхий ирцийн газар */
  function locCard() {
    const c = el('div', 'adm-card pro-card'); c.id = 'pro-loc';
    c.append(el('h2', 'adm-h2', 'Ирцийн байршил'), el('p', 'adm-note', 'Гишүүд ирц бүртгүүлэхдээ утасныхаа байршлыг илгээнэ. Зарлалд байршил оруулсан арга хэмжээнд тухайн газрын ойролцоо байж л бүртгүүлнэ. Байршлыг зөвхөн админ харна.'));
    const mode = sel([['ask', 'Асууна, өгөхгүй байж болно (зөвлөмж)'], ['require', 'Заавал байршилтай'], ['off', 'Байршил асуухгүй']], 'ask');
    mode.className = 'dash-select'; mode.disabled = true;
    const geo = el('input'); geo.type = 'text'; geo.className = 'pro-inp'; geo.placeholder = 'Ж: 47.9184, 106.9177 (хоосон бол хязгааргүй)'; geo.disabled = true;
    const rad = sel([['100', '100 м'], ['200', '200 м'], ['500', '500 м'], ['1000', '1 км'], ['3000', '3 км']], '200'); rad.className = 'dash-select'; rad.disabled = true;
    const save = el('button', 'adm-btn is-primary', 'Хадгалах'); save.type = 'button'; save.disabled = true;
    const m = el('span', 'ann-msg'); m.setAttribute('role', 'status');
    const f1 = el('label', 'pro-fld'); f1.append(el('span', null, 'Горим'), mode);
    const f2 = el('label', 'pro-fld is-grow'); f2.append(el('span', null, '«Ерөнхий ирц»-ийн газар (жишээ нь намын байр)'), geo);
    const f3 = el('label', 'pro-fld'); f3.append(el('span', null, 'Зай'), rad);
    const row = el('div', 'pro-row pro-locrow'); row.append(f1, f2, f3);
    const row2 = el('div', 'pro-row'); row2.append(save, m);
    c.append(row, row2);
    api('GET', '/api/settings').then((r) => {
      if (!r.ok) return;
      mode.value = r.d.locMode || 'ask';
      if (r.d.attGeo) { geo.value = `${r.d.attGeo.lat}, ${r.d.attGeo.lng}`; rad.value = String(r.d.attGeo.r); }
      const w = can(true); mode.disabled = !w; geo.disabled = !w; rad.disabled = !w; save.disabled = !w;
    });
    save.addEventListener('click', async () => {
      let g = null; const v = geo.value.trim();
      if (v) {
        const mm = /(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)/.exec(v);
        if (!mm) { m.textContent = 'Координат буруу. Ж: 47.9184, 106.9177'; return; }
        g = { lat: Number(mm[1]), lng: Number(mm[2]), r: Number(rad.value) };
      }
      save.disabled = true;
      const x = await api('POST', '/api/settings', { action: 'att_loc', mode: mode.value, geo: g });
      save.disabled = false;
      m.textContent = x.ok ? 'Хадгаллаа.' : x.d && x.d.error === 'geo' ? 'Координат буруу байна.' : 'Хадгалж чадсангүй.';
    });
    return c;
  }

  /* Ирцийн зураг хадгалах хугацаа */
  function photoCard() {
    const c = el('div', 'adm-card pro-card'); c.id = 'pro-photo';
    c.append(el('h2', 'adm-h2', 'Ирцийн зураг хадгалах хугацаа'), el('p', 'adm-note', 'Хугацаа хэтэрсэн зургийг автоматаар устгана (ирцийн бичлэг үлдэнэ). Хувийн мэдээллийг шаардлагагүй удаан хадгалахгүй байх нь зүйтэй.'));
    const s = sel([['30', '30 хоног'], ['60', '60 хоног'], ['90', '90 хоног (зөвлөмж)'], ['180', '180 хоног'], ['365', '1 жил'], ['0', 'Хугацаагүй хадгалах']], '90');
    s.disabled = true; s.className = 'dash-select';
    const m = el('span', 'ann-msg'); m.setAttribute('role', 'status');
    const row = el('div', 'pro-row'); row.append(s, m); c.append(row);
    api('GET', '/api/settings').then((r) => { if (r.ok) { s.value = String(r.d.photoDays == null ? 90 : r.d.photoDays); s.disabled = !can(true); } });
    s.addEventListener('change', async () => { s.disabled = true; const x = await api('POST', '/api/settings', { action: 'photo_days', days: Number(s.value) }); s.disabled = false; m.textContent = x.ok ? 'Хадгаллаа. Дараагийн удаа ирцийн жагсаалт нээхэд хуучин зургууд устна.' : 'Хадгалж чадсангүй.'; });
    return c;
  }

  function init(s) {
    if (!s || !s.admin || S.role) return;
    S.role = s.admin.role || 'owner'; S.me = s.admin;
    applyRole();
    if (location.hash.startsWith('#tokhirgoo')) mountSettings();
  }
  document.addEventListener('ub:role', (e) => init(e.detail && e.detail.session));
  document.addEventListener('DOMContentLoaded', () => {
    if (window.UBSession) init(window.UBSession);
    document.querySelectorAll('.adm-nav-a[data-nav="tokhirgoo"], .adm-umenu [data-nav="tokhirgoo"]').forEach((a) => a.addEventListener('click', () => setTimeout(mountSettings, 0)));
  });
  /* Эрх хүрэхгүй үйлдлийг ойлгомжтой мэдэгдэнэ (сервер 403 forbidden буцаасан үед) */
  let toastT = 0;
  function toast(text) {
    let t = $('pro-toast'); if (!t) { t = el('div', 'pro-toast'); t.id = 'pro-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = text; t.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 4200);
  }
  const ofetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const r = await ofetch(...args);
    if (r.status === 403 && String(args[0] || '').startsWith('/api/')) {
      r.clone().json().then((d) => { if (d && d.error === 'forbidden') toast(`Таны эрх («${(S.me && S.me.roleName) || 'хязгаарлагдмал'}») энэ үйлдэлд хүрэлцэхгүй байна.`); }).catch(() => {});
    }
    return r;
  };
  window.UBAdminPro = { role: () => S.role, can, dialog, downloadBackup, toast };
})();

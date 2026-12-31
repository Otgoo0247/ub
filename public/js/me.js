/* me.js — гишүүний өөрийн хуудас: мэдээлэл, урилгын код/холбоос, өөрийн урилгаар бүртгүүлсэн хүмүүс (/api/me). */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const status = $('me-status');
  const inviteUrl = (code) => `${location.origin}/invite?c=${encodeURIComponent(code)}`;

  function copy(text, btn) {
    const label = btn.textContent;
    const done = () => { btn.textContent = 'Хуулагдлаа ✓'; btn.classList.add('is-done'); setTimeout(() => { btn.textContent = label; btn.classList.remove('is-done'); }, 1600); };
    const fallback = () => { const t = el('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) { /* */ } t.remove(); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  }
  const addrText = (a) => (!a ? '—' : a.type === 'city' ? `${a.city || 'Улаанбаатар'}, ${a.district}, ${a.khoroo}` : `${a.aimag} аймаг, ${a.soum} сум`);
  const day = (iso) => String(iso || '').slice(0, 10);

  fetch('/api/me', { credentials: 'same-origin' })
    .then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) }))
    .then(({ status: st, d }) => {
      if (st === 401 || (st === 200 && !d.authenticated)) { location.replace('/login'); return; }
      if (st !== 200) { status.textContent = 'Мэдээллийг ачаалж чадсангүй. Түр хүлээгээд дахин оролдоно уу.'; return; }
      status.hidden = true;
      render(d);
    })
    .catch(() => { status.textContent = 'Сервертэй холбогдож чадсангүй.'; });

  /* Бүртгүүлэгчийн Facebook хаяг: харах, нэмэх, засах (POST /api/me set_fb) */
  const FB_RE = /^(https?:\/\/)?([a-z]+\.)?(facebook\.com|fb\.com|fb\.me)\/\S+/i;
  function fbRow(dl, initial) {
    const w = el('div', 'me-wide me-fbrow'); const dd = el('dd');
    w.append(el('dt', null, 'Facebook хаяг'), dd); dl.append(w);
    let cur = initial || '';
    const view = () => {
      dd.replaceChildren();
      if (cur) { const a = el('a', 'me-fblink', cur.replace(/^https:\/\/(www\.)?/, '')); a.href = cur; a.target = '_blank'; a.rel = 'noopener noreferrer'; dd.append(a); }
      else dd.append(el('span', 'me-muted', 'Оруулаагүй'));
      const b = el('button', 'me-btn me-fbedit', cur ? 'Засах' : '+ Нэмэх'); b.type = 'button'; b.addEventListener('click', edit); dd.append(b);
    };
    const edit = () => {
      const inp = el('input', 'me-link'); inp.type = 'url'; inp.value = cur; inp.placeholder = 'https://www.facebook.com/таны.нэр'; inp.maxLength = 300;
      const save = el('button', 'me-btn is-brand', 'Хадгалах'); save.type = 'button';
      const cancel = el('button', 'me-btn', 'Болих'); cancel.type = 'button'; cancel.addEventListener('click', view);
      const msg = el('p', 'me-fbmsg');
      const help = el('p', 'me-fbhelp', 'Facebook апп → профайл → ⋯ → «Профайлын холбоос хуулах» дараад энд буулгана.');
      save.addEventListener('click', async () => {
        const v = inp.value.trim();
        if (v && !FB_RE.test(v)) { msg.textContent = 'facebook.com/… хэлбэрийн холбоос оруулна уу.'; return; }
        save.disabled = true; msg.textContent = '';
        try {
          const r = await fetch('/api/me', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set_fb', fb: v }) });
          const j = await r.json().catch(() => ({}));
          if (r.ok) { cur = j.fb || ''; view(); return; }
          msg.textContent = j.error === 'bad_fb' ? 'Холбоос буруу байна. facebook.com/… хэлбэртэй байх ёстой.' : 'Хадгалж чадсангүй. Дахин оролдоно уу.';
        } catch (e) { msg.textContent = 'Сервертэй холбогдож чадсангүй.'; }
        save.disabled = false;
      });
      const row = el('div', 'me-fbedit-row'); row.append(inp, save, cancel);
      dd.replaceChildren(row, help, msg); inp.focus();
    };
    view();
  }

  /* Өнөөдөр, маргааш болох арга хэмжээний сануулга (хуудасны дээд хэсэгт) */
  function remind(data, member) {
    const box = $('me-remind'); if (!box) return;
    const p2 = (n) => String(n).padStart(2, '0'), ymd = (x) => `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`;
    const now = new Date(), today = ymd(now), tm = new Date(now); tm.setDate(tm.getDate() + 1); const tomorrow = ymd(tm);
    const list = (data.items || []).filter((a) => a.date === today || a.date === tomorrow).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    if (!list.length) { box.hidden = true; return; }
    box.replaceChildren(...list.slice(0, 3).map((a) => {
      const isToday = a.date === today, row = el('div', `me-remind-i${isToday ? ' is-today' : ''}`);
      const tx = el('div'); tx.append(el('span', 'me-remind-when', `${isToday ? 'Өнөөдөр' : 'Маргааш'}${a.time ? ` ${a.time}` : ''}`), el('b', null, a.title));
      if (a.place) tx.append(el('span', 'me-remind-place', a.place));
      row.append(tx);
      if (isToday && member) { const go = el('a', 'me-btn is-brand', 'Ирц бүртгүүлэх'); go.href = '/irts'; row.append(go); }
      return row;
    }));
    box.hidden = false;
  }

  function render(d) {
    const p = d.profile;
    const welcome = new URLSearchParams(location.search).get('welcome') === '1';
    if (welcome) {
      const w = $('me-welcome'); w.hidden = false;
      w.replaceChildren(el('b', null, '✓ Бүртгэл амжилттай!'), document.createTextNode(' Танд өөрийн урилгын код олгогдлоо — дараа энэ кодоороо нэвтэрнэ.'));
      history.replaceState(null, '', '/me');
    }
    $('me-name').textContent = p.name;
    // Толгой хэсэг: нэрийн эхний үсэг, шошго, товч үзүүлэлт
    $('me-av').textContent = String(p.name || '?').trim().split(/\s+/).map((w) => w[0]).filter(Boolean).slice(-2).join('').toUpperCase();
    const chips = $('me-chips');
    const chip = (t, cls) => { if (t) chips.append(el('span', `me-chip${cls ? ` ${cls}` : ''}`, t)); };
    chip(p.kind === 'member' ? 'Намын гишүүн' : 'Урилгаар бүртгүүлсэн', 'is-brand');
    if (p.kind === 'member') { chip(p.status); chip(p.cell && `${p.cell} үүр`); }
    const stats = $('me-stats');
    const stat = (k, v, id) => { const w = el('div', 'me-stat'); const dd = el('dd', null, v); if (id) dd.id = id; w.append(el('dt', null, k), dd); stats.append(w); return dd; };
    stat('Оноо', '—', 'me-st-pts'); stat('Түвшин', '—', 'me-st-lv');
    stat('Урьсан хүн', d.storage ? String(d.invitees.length) : '—');
    if (p.kind === 'member') stat('Анкет', p.anket == null ? '—' : `${p.anket}%`);
    else stat('Бүртгүүлсэн', day(p.registered) || '—');
    const mp = window.UBMePoints && window.UBMePoints.data; // оноо түрүүлж ачаалсан бол
    if (mp && mp.me) { $('me-st-pts').textContent = Number(mp.me.pts).toLocaleString('en-US'); $('me-st-lv').textContent = mp.me.level.name; }
    $('me-qa-irts').hidden = p.kind !== 'member';
    const dl = $('me-dl');
    const item = (k, v) => { const w = el('div'); w.append(el('dt', null, k), el('dd', null, v == null || v === '' ? '—' : String(v))); dl.append(w); };
    if (p.kind === 'member') {
      $('me-sub').textContent = [p.district && `${p.district} дүүрэг`, p.khoroo, p.cell].filter(Boolean).join(' · ');
      item('Нас', p.age); item('Хүйс', p.gender); item('Төлөв', p.status); item('Үүр', p.cell);
      item('Хөдөлгөөн', p.movement); item('Хөдөлгөөний огноо', p.movementDate);
      const w = el('div', 'me-wide'); const dd = el('dd', 'me-bar-row'); const bar = el('span', 'me-bar'); const f = el('i'); f.style.width = `${Math.max(0, Math.min(100, p.anket || 0))}%`; bar.append(f);
      dd.append(bar, el('b', null, p.anket == null ? '—' : `${p.anket}%`)); w.append(el('dt', null, 'Анкет бөглөлт'), dd); dl.append(w);
    } else {
      $('me-sub').textContent = addrText(p.addr);
      item('Төрсөн огноо', p.dob ? `${p.dob} (${p.age} нас)` : null); item('Хүйс', p.gender);
      item('Утас', p.phone); item('Бүртгүүлсэн', day(p.registered));
      item('Хаяг', addrText(p.addr)); item('Урьсан', p.invitedBy);
      fbRow(dl, p.fb);
    }
    // Facebook групп (админ /admin → «Тохиргоо»-нд оруулна) — урилгаар бүртгүүлэгчдэд, мэдээллийн доор
    let anchor = dl;
    if (d.group && d.group.fbUrl) {
      const box = el('section', 'me-fb');
      const ic = el('span', 'me-fb-ic'); ic.setAttribute('aria-hidden', 'true');
      ic.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8.1v3h2.5V21h2.9Z"/></svg>';
      const tx = el('div', 'me-fb-tx');
      tx.append(el('b', null, 'Манай Facebook групп'), el('p', null, d.group.fbText || 'Группт нэгдэж, үйл ажиллагааны мэдээллээ цаг алдалгүй аваарай.'));
      const a = el('a', 'me-fb-btn', 'Группт нэгдэх ↗'); a.href = d.group.fbUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
      box.append(ic, tx, a);
      $('me-more').after(box); anchor = box;
    }
    // Зар мэдээлэл — хуудасны хамгийн дээр (ann.js); зарлалгүй бол харагдахгүй
    if (window.UBAnn) {
      window.UBAnn.mountFeed($('me-news'));
      window.UBAnn.load().then((data) => { if (data) remind(data, p.kind === 'member'); });
    }
    $('me-profile').hidden = false;

    // Намын гишүүнд дашбоард, ирц нээлттэй; урилгаар бүртгүүлэгч зөвхөн энэ хуудсаа харна
    // Бүртгүүлэгч: дараа өөрийн урилгын кодоор нэвтэрнэ
    if (p.kind === 'registrant') {
      $('me-cu-row').hidden = true; $('me-cp-row').hidden = true; $('me-cc-row').hidden = false;
      $('me-cc').textContent = d.code;
      $('me-cc-copy').addEventListener('click', (e) => copy(d.code, e.currentTarget));
      $('me-cred-hint').replaceChildren(document.createTextNode('Дараа дахин нэвтрэхдээ '), el('b', null, '/login'), document.createTextNode(' хуудасны «Урилгаар бүртгүүлсэн» табаас энэ код болон бүртгүүлсэн утасны дугаараа оруулна.'));
      if (welcome) { $('me-cred').classList.add('is-new'); $('me-cred-hint').prepend(el('b', null, 'Энэ кодыг заавал тэмдэглэж аваарай. ')); }
      $('me-cred').hidden = false;
    }
    // Нэвтрэх эрх — намын гишүүн: зөвхөн нэвтрэх нэр (нууц үгийг сервер дахин илгээдэггүй)
    if (d.cred) {
      $('me-cu').textContent = d.cred.username;
      $('me-cp-row').hidden = true;
      $('me-cu-copy').addEventListener('click', (e) => copy(d.cred.username, e.currentTarget));
      $('me-cred-hint').replaceChildren(document.createTextNode('Дараа дахин '), el('b', null, '/login'), document.createTextNode(' хуудсаар энэ нэр, өөрийн нууц үгээр нэвтэрнэ. Нууц үгээ мартсан бол админдаа хандаж шинэчлүүлнэ үү — шинэчилмэгц хуучин нууц үгээр нээсэн бүх төхөөрөмжөөс гарна.'));
      $('me-cred').hidden = false;
    }
    $('me-code').textContent = d.code;
    const link = inviteUrl(d.code);
    $('me-link').value = link;
    $('me-link').addEventListener('focus', (e) => e.target.select());
    $('me-copy-code').addEventListener('click', (e) => copy(d.code, e.currentTarget));
    $('me-copy-link').addEventListener('click', (e) => copy(link, e.currentTarget));
    if (window.UBQR) {
      $('me-qr-img').replaceChildren(window.UBQR.svg(link, { label: `Урилгын QR код: ${d.code}` }));
      $('me-qr-dl').addEventListener('click', async () => { const b = await window.UBQR.png(link, 900, `Урилгын код ${d.code}`); const a = el('a'); a.href = URL.createObjectURL(b); a.download = `urilga-${d.code}.png`; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); });
      if (navigator.share) { $('me-share').hidden = false; $('me-share').addEventListener('click', () => navigator.share({ title: 'SDS-ийн урилга', text: `Миний урилгаар бүртгүүлээрэй (код ${d.code})`, url: link }).catch(() => {})); }
    } else $('me-qr').hidden = true;
    $('me-invite').hidden = false;

    $('me-people-t').textContent = d.storage ? `Миний урилгаар бүртгүүлсэн: ${d.invitees.length} хүн` : 'Миний урилгаар бүртгүүлсэн';
    const tb = $('me-tree');
    if (d.storage && window.UBTree) {
      tb.hidden = false;
      tb.addEventListener('click', () => window.UBTree.open({ name: p.name, sub: 'Миний урилгаар бүртгүүлсэн хүмүүс, тэдний урьсан хүмүүс', children: d.tree || [] }));
    }
    const ul = $('me-list');
    if (!d.storage) ul.replaceWith(el('p', 'me-hint', 'Бүртгэлийн сан одоогоор холбогдоогүй байна.'));
    else if (!d.invitees.length) ul.replaceWith(el('p', 'me-hint', 'Одоогоор таны урилгаар бүртгүүлсэн хүн алга. Дээрх холбоосоо найз нөхөддөө илгээгээрэй.'));
    else {
      const paint = (li, r) => {
        const tel = el('a', null, r.phone); tel.href = `tel:${r.phone}`;
        const meta = [r.gender, r.dob ? `${r.dob} (${r.age} нас)` : null, addrText(r.addr), r.party === 'yes' ? `өөр нам: ${r.partyName}` : null].filter(Boolean).join(' · ');
        const parts = [el('b', null, `${r.last} ${r.first}`), tel, el('time', null, day(r.t))];
        if (r.eid && window.UBPersonForm) {
          const eb = el('button', 'me-edit', 'Засах'); eb.type = 'button'; eb.setAttribute('aria-label', `${r.last} ${r.first} — мэдээлэл засах`);
          eb.addEventListener('click', () => window.UBPersonForm.registrant({
            title: 'Урьсан хүний мэдээлэл засах', sub: `${r.last} ${r.first} · ${r.phone}`, rec: r, withPhone: false,
            submit: async (fields) => {
              const res = await fetch('/api/me', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'edit_invitee', eid: r.eid, fields }) });
              const j = await res.json().catch(() => ({}));
              if (res.ok && j.invitee) { Object.assign(r, j.invitee); paint(li, r); return { ok: true }; }
              return j;
            },
          }));
          parts.push(eb);
        }
        parts.push(el('span', 'me-meta', meta + (r.invited ? ` · урьсан: ${r.invited}` : '') + (r.edited ? ' · засварласан' : '')));
        li.replaceChildren(...parts);
      };
      const FIRST = 8;
      d.invitees.forEach((r, i) => { const li = el('li'); paint(li, r); if (i >= FIRST) li.hidden = true; ul.append(li); });
      if (d.invitees.length > FIRST) {
        const more = el('button', 'me-btn me-more-btn', `Бүгдийг харах (${d.invitees.length})`); more.type = 'button';
        more.addEventListener('click', () => {
          const open = more.dataset.open !== '1';
          ul.querySelectorAll('li').forEach((li, i) => { li.hidden = !open && i >= FIRST; });
          more.dataset.open = open ? '1' : '0'; more.textContent = open ? 'Цөөнийг харуулах' : `Бүгдийг харах (${d.invitees.length})`;
        });
        ul.after(more);
      }
    }
    $('me-people').hidden = false;

    const out = $('me-logout'); out.hidden = false;
    out.addEventListener('click', () => {
      fetch('/api/me', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{"action":"logout"}' })
        .finally(() => location.replace('/login'));
    });
  }
})();

/* Нээлттэй «гишүүдийн» судалгаа — нэвтэрсэн гишүүн, бүртгүүлэгчид жагсаалтаар харагдана */
(function () {
  'use strict';
  const box = document.getElementById('me-surveys'), list = document.getElementById('me-svlist');
  if (!box || !list) return;
  fetch('/api/survey?list=1', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d || !d.items || !d.items.length) return;
    list.replaceChildren(...d.items.map((s) => {
      const li = document.createElement('li'); li.className = 'me-svitem';
      const a = document.createElement(s.done ? 'span' : 'a'); a.className = `me-sv${s.done ? ' is-done' : ''}`;
      if (!s.done) a.href = `/survey?id=${encodeURIComponent(s.id)}`;
      const t = document.createElement('b'); t.textContent = s.title;
      const m = document.createElement('small'); m.textContent = s.done ? 'Бөглөсөн · баярлалаа' : `${s.n} асуулт · бөглөх`;
      a.append(t, m); li.append(a);
      // Бөглүүлэх холбоос (?ref=<өөрийн код>) — гишүүдийн судалгааг зөвхөн нэвтэрсэн хүн бөглөнө
      if (d.code) {
        const link = `${location.origin}/survey?id=${encodeURIComponent(s.id)}&ref=${encodeURIComponent(d.code)}`;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'me-btn me-svcopy'; b.textContent = 'Холбоос хуулах';
        b.setAttribute('aria-label', `«${s.title}» судалгааг бөглүүлэх холбоос хуулах`);
        b.addEventListener('click', () => {
          const done = () => { b.textContent = 'Хуулагдлаа ✓'; setTimeout(() => { b.textContent = 'Холбоос хуулах'; }, 1600); };
          if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) navigator.share({ title: s.title, url: link }).catch(() => {});
          else if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(link).then(done, () => {});
          else window.prompt('Холбоосыг хуулна уу', link);
        });
        li.append(b);
      }
      return li;
    }));
    const hint = document.getElementById('me-sv-hint'); if (hint && d.code) hint.hidden = false;
    box.hidden = false;
  }).catch(() => {});
})();

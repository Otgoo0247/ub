/*
 * person-form.js — хүний мэдээлэл засах цонх (админ хэсэг ба /me хуваалцана).
 *   UBPersonForm.registrant({ title, sub, rec, withPhone, submit(fields) → Promise<{ok, error, fields}> })
 *   UBPersonForm.member({ title, sub, m, submit(fields) → Promise<{ok, error, fields}> })
 *   UBPersonForm.confirm({ title, text, ok, danger }) → Promise<boolean>
 * submit нь серверийн хариуг буцаана: { ok:true } бол цонх хаагдана; { fields:[...] } бол тэр талбаруудыг улаанаар тэмдэглэнэ.
 */
(function () {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let addrP = null;
  const address = () => addrP || (addrP = fetch('/js/invite-address.json', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const byMn = (a, b) => String(a).localeCompare(String(b), 'mn');

  const LABEL = {
    last: 'овог', first: 'нэр', dob: 'төрсөн огноо', gender: 'хүйс', phone: 'утасны дугаар (8 оронтой)', addr: 'хаяг', fb: 'Facebook хаяг (facebook.com/… хэлбэртэй)',
    party: 'өөр намд ажилладаг эсэх', partyName: 'ажилладаг намын нэр', n: 'бүтэн нэр', g: 'хүйс', a: 'нас (14–110)', s: 'төлөв', u: 'үүр',
  };
  const ERR = {
    duplicate_phone: 'Энэ утасны дугаараар өөр хүн бүртгэлтэй байна.', conflict: 'Энэ бичлэг яг одоо өөрчлөгдсөн байна. Цонхыг хаагаад дахин оролдоно уу.',
    not_found: 'Бичлэг олдсонгүй (устгагдсан байж магадгүй).', deleted: 'Энэ гишүүн устгагдсан байна.', rate_limited: 'Хэт олон засвар хийлээ. Түр хүлээгээд дахин оролдоно уу.',
    login_required: 'Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү.', storage_not_configured: 'Хадгалах сан холбогдоогүй байна.',
  };

  function field(label, input, opts = {}) {
    const l = el('label', `pf-field${opts.wide ? ' is-wide' : ''}`); const s = el('span', null, label);
    if (opts.opt) s.append(el('small', null, ' (заавал биш)'));
    l.append(s, input); if (opts.hint) l.append(el('small', 'pf-hint', opts.hint)); return l;
  }
  const input = (type, value, attrs = {}) => { const i = el('input'); i.type = type; i.value = value == null ? '' : value; Object.entries(attrs).forEach(([k, v]) => i.setAttribute(k, v)); return i; };
  function select(options, value) {
    const s = el('select');
    options.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.append(o); });
    s.value = value == null ? '' : value; return s;
  }

  function shell(title, sub) {
    const d = el('dialog', 'pf-dlg'); d.setAttribute('aria-labelledby', 'pf-t');
    const f = el('form', 'pf-form'); f.method = 'dialog'; f.noValidate = true;
    const head = el('div', 'pf-head'); const h = el('h2', 'pf-title', title); h.id = 'pf-t';
    const x = el('button', 'pf-x'); x.type = 'button'; x.setAttribute('aria-label', 'Хаах'); x.textContent = '×';
    head.append(h, x); if (sub) head.append(el('p', 'pf-sub', sub));
    const body = el('div', 'pf-body'), msg = el('p', 'pf-msg'); msg.setAttribute('role', 'alert');
    const foot = el('div', 'pf-foot'); const cancel = el('button', 'pf-btn', 'Болих'); cancel.type = 'button';
    const save = el('button', 'pf-btn is-primary', 'Хадгалах'); save.type = 'submit';
    foot.append(cancel, save); f.append(head, body, msg, foot); d.append(f); document.body.append(d);
    const close = () => { d.close(); };
    x.addEventListener('click', close); cancel.addEventListener('click', close);
    d.addEventListener('close', () => setTimeout(() => d.remove(), 0));
    d.addEventListener('click', (e) => { if (e.target === d) close(); });
    return { d, f, body, msg, save };
  }
  function wire(s, collect, submit, map) {
    s.f.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); });
    s.f.addEventListener('change', (e) => { e.target.removeAttribute('aria-invalid'); });
    s.f.addEventListener('submit', async (e) => {
      e.preventDefault();
      s.f.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
      s.msg.textContent = ''; s.save.disabled = true; s.save.textContent = 'Хадгалж байна…';
      let r;
      try { r = await submit(collect()); } catch (err) { r = { error: 'network' }; }
      s.save.disabled = false; s.save.textContent = 'Хадгалах';
      if (r && r.ok) { s.d.close(); return; }
      if (r && r.fields && r.fields.length) {
        s.msg.textContent = `Дараахыг шалгана уу: ${r.fields.map((k) => LABEL[k] || k).join(', ')}.`;
        r.fields.forEach((k) => { const v = typeof map[k] === 'function' ? map[k]() : map[k]; (v || []).forEach((x) => x && x.setAttribute('aria-invalid', 'true')); });
        const first = s.f.querySelector('[aria-invalid]'); if (first) first.focus();
      } else s.msg.textContent = ERR[r && r.error] || 'Хадгалж чадсангүй. Дахин оролдоно уу.';
    });
    s.d.showModal();
    const first = s.body.querySelector('input,select'); if (first) first.focus();
  }

  /* Урилгаар бүртгүүлэгч */
  async function registrant(o) {
    const r = o.rec || {}, A = await address();
    const s = shell(o.title || 'Мэдээлэл засах', o.sub);
    const last = input('text', r.last, { maxlength: '40', autocomplete: 'off' }), first = input('text', r.first, { maxlength: '40', autocomplete: 'off' });
    const dob = input('date', r.dob, { min: '1920-01-01', max: new Date().toISOString().slice(0, 10) });
    const gender = select([['', 'Сонгох…'], ['Эмэгтэй', 'Эмэгтэй'], ['Эрэгтэй', 'Эрэгтэй']], r.gender || '');
    const phone = input('tel', r.phone, { inputmode: 'numeric', maxlength: '16', autocomplete: 'off' });
    const fb = input('url', r.fb || '', { maxlength: '300', placeholder: 'https://www.facebook.com/…', autocapitalize: 'none', spellcheck: 'false' });
    const a = r.addr || {};
    const atype = select([['city', 'Улаанбаатар хот'], ['aimag', 'Аймаг']], a.type === 'aimag' ? 'aimag' : 'city');
    const s1 = el('select'), s2 = el('select');
    const fill = (sel, list, val, ph) => { sel.replaceChildren(); const o0 = el('option', null, ph); o0.value = ''; sel.append(o0); list.forEach((x) => { const op = el('option', null, x); op.value = x; sel.append(op); }); sel.value = list.includes(val) ? val : ''; };
    const lists = () => (atype.value === 'city' ? A && A.city ? A.city.districts : {} : A ? A.aimags : {});
    const l1 = el('span'), l2 = el('span');
    const sync = (keep) => {
      const L = lists(), city = atype.value === 'city';
      l1.textContent = city ? 'Дүүрэг' : 'Аймаг'; l2.textContent = city ? 'Хороо' : 'Сум';
      fill(s1, Object.keys(L).sort(byMn), keep ? (city ? a.district : a.aimag) : '', 'Сонгох…');
      fill(s2, s1.value ? L[s1.value] : [], keep ? (city ? a.khoroo : a.soum) : '', s1.value ? 'Сонгох…' : '—');
    };
    atype.addEventListener('change', () => sync(false));
    s1.addEventListener('change', () => { const L = lists(); fill(s2, s1.value ? L[s1.value] : [], '', s1.value ? 'Сонгох…' : '—'); });
    sync(true);
    const party = select([['', 'Мэдээлэлгүй'], ['no', 'Үгүй'], ['yes', 'Тийм']], r.party != null ? r.party : r.otherParty === true ? 'yes' : r.otherParty === false ? 'no' : '');
    const pname = input('text', r.partyName || '', { maxlength: '80', placeholder: 'Намын нэр', autocomplete: 'off' });
    const pnameF = field('Аль намд ажилладаг вэ?', pname);
    const syncParty = () => { pnameF.hidden = party.value !== 'yes'; };
    party.addEventListener('change', () => { syncParty(); if (party.value === 'yes') pname.focus(); }); syncParty();
    const f1 = el('label', 'pf-field'); f1.append(l1, s1); const f2 = el('label', 'pf-field'); f2.append(l2, s2);
    s.body.append(field('Овог', last), field('Нэр', first), field('Төрсөн огноо', dob), field('Хүйс', gender));
    if (o.withPhone) s.body.append(field('Утасны дугаар', phone, { hint: 'Бүртгүүлэгч энэ дугаар ба өөрийн урилгын кодоор нэвтэрдэг.' }));
    s.body.append(field('Facebook хаяг', fb, { opt: true, wide: !o.withPhone }));
    const addrH = el('p', 'pf-sec', 'Оршин суугаа хаяг'); s.body.append(addrH, field('Хот / аймаг', atype, { wide: true }), f1, f2);
    s.body.append(el('p', 'pf-sec', 'Нам'), field('Өөр намд ажилладаг уу?', party), pnameF);
    if (!o.withPhone && r.phone) s.body.append(el('p', 'pf-note', `Утасны дугаар (${r.phone}) нь нэвтрэх мэдээлэл тул зөвхөн админ солих боломжтой.`));
    const collect = () => ({
      last: last.value.trim(), first: first.value.trim(), dob: dob.value, gender: gender.value, phone: o.withPhone ? phone.value : undefined, fb: fb.value.trim(),
      addr: atype.value === 'city' ? { type: 'city', district: s1.value, khoroo: s2.value } : { type: 'aimag', aimag: s1.value, soum: s2.value },
      party: party.value, partyName: party.value === 'yes' ? pname.value.trim() : '',
    });
    wire(s, collect, o.submit, { last: [last], first: [first], dob: [dob], gender: [gender], phone: [phone], fb: [fb], addr: () => { const e = [s1, s2].filter((x) => !x.value); return e.length ? e : [s1, s2]; }, party: [party], partyName: [pname] });
  }

  /* Намын гишүүн (Excel-ийн бүртгэл) */
  function member(o) {
    const m = o.m || {};
    const s = shell(o.title || 'Гишүүний мэдээлэл засах', o.sub);
    const n = input('text', m.n, { maxlength: '80', autocomplete: 'off' });
    const g = select([['', '—'], ['Эмэгтэй', 'Эмэгтэй'], ['Эрэгтэй', 'Эрэгтэй']], m.g || '');
    const a = input('number', m.a == null ? '' : m.a, { min: '14', max: '110', inputmode: 'numeric' });
    const st = input('text', m.s || '', { maxlength: '40', autocomplete: 'off' }), u = input('text', m.u || '', { maxlength: '40', autocomplete: 'off' });
    s.body.append(field('Бүтэн нэр', n, { wide: true }), field('Хүйс', g), field('Нас', a, { opt: true }), field('Төлөв', st, { opt: true }), field('Үүр', u, { opt: true }));
    s.body.append(el('p', 'pf-note', 'Засвар хадгалагдаж, нэрсийн жагсаалт, нэвтрэлт, урилгын хуудсанд шууд хэрэглэгдэнэ. Анхны Excel файл өөрчлөгдөхгүй.'));
    wire(s, () => ({ n: n.value.trim(), g: g.value, a: a.value, s: st.value.trim(), u: u.value.trim() }), o.submit, { n: [n], g: [g], a: [a], s: [st], u: [u] });
  }

  function confirm(o) {
    return new Promise((resolve) => {
      const d = el('dialog', 'pf-dlg is-confirm'); d.setAttribute('aria-labelledby', 'pf-ct');
      const h = el('h2', 'pf-title', o.title); h.id = 'pf-ct';
      const p = el('p', 'pf-ctext', o.text);
      const foot = el('div', 'pf-foot'); const no = el('button', 'pf-btn', 'Болих'); no.type = 'button';
      const yes = el('button', `pf-btn ${o.danger ? 'is-danger' : 'is-primary'}`, o.ok || 'Тийм'); yes.type = 'button';
      foot.append(no, yes); d.append(h, p); if (o.extra) d.append(el('p', 'pf-note', o.extra)); d.append(foot); document.body.append(d);
      let v = false;
      no.addEventListener('click', () => d.close()); yes.addEventListener('click', () => { v = true; d.close(); });
      d.addEventListener('close', () => { setTimeout(() => d.remove(), 0); resolve(v); });
      d.showModal(); no.focus();
    });
  }

  window.UBPersonForm = { registrant, member, confirm, address };
})();

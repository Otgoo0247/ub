/*
 * admin-points.js — админы «Оноо» хуудас (#onoo) ба онооны өгөгдөл (/api/points).
 *   Хэсгүүд: Share хүсэлт (батлах / татгалзах), Урамшуулал ба хасалт, Онооны дүрэм.
 *   Эрэмбэ хуудас онооны жагсаалтыг эндээс авна: window.UBPoints.people(since) → Promise<{people, rules, cats, …}>
 *   window.UBPoints = { show(arg), people(since), detail(code, name), catName(k), refresh() }
 */
(function () {
  'use strict';
  const UI = window.UBAdmUI || {};
  const { el, icon, int } = UI;
  const $ = (id) => document.getElementById(id);
  const role = () => ((window.UBSession || {}).admin || {}).role || '';
  const canWrite = () => ['owner', 'admin', 'region'].includes(role());
  const canRules = () => ['owner', 'admin'].includes(role());
  const sign = (n) => (n > 0 ? `+${int(n)}` : n < 0 ? `−${int(-n)}` : '0');
  const rel = (iso) => {
    const t = Date.parse(iso); if (Number.isNaN(t)) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'дөнгөж сая'; if (m < 60) return `${m} мин өмнө`;
    const h = Math.round(m / 60); if (h < 24) return `${h} цагийн өмнө`;
    const d = Math.round(h / 24); if (d === 1) return 'өчигдөр'; if (d < 7) return `${d} өдрийн өмнө`;
    return String(iso).slice(0, 10);
  };
  const toast = (t) => (window.UBAdminPro && window.UBAdminPro.toast ? window.UBAdminPro.toast(t) : null);
  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, d };
  }
  const ERR = { reason_required: 'Шалтгаанаа бичнэ үү.', pts: 'Оноо буруу байна (−10000 … 10000, 0 биш).', code: 'Хүнээ жагсаалтаас сонгоно уу.', not_found: 'Хүн олдсонгүй (эсвэл таны бүсэд хамаарахгүй).', forbidden: 'Танд энэ үйлдлийн эрх алга.' };

  /* ---------- Өгөгдөл ---------- */
  const cache = new Map();
  let base = null; // хамгийн сүүлийн бүх хугацааны хариу (дүрэм, ангилал)
  function people(since) {
    const k = since || 'all';
    const hit = cache.get(k);
    if (hit && Date.now() - hit.at < 30000) return hit.p;
    const p = api('GET', `/api/points${since ? `?since=${encodeURIComponent(since)}` : ''}`).then((r) => { if (!r.ok) throw new Error(r.d.error || 'load'); if (!since) base = r.d; badge(r.d.pending); return r.d; });
    p.catch(() => cache.delete(k));
    cache.set(k, { at: Date.now(), p });
    return p;
  }
  function refresh() { cache.clear(); roster = null; }
  function badge(n) { const b = document.querySelector('[data-badge="onoo"]'); if (b) { b.hidden = !n; b.textContent = n > 999 ? '999+' : String(n); } const c = $('pt-c-claims'); if (c) c.textContent = int(n || 0); }
  const catName = (k) => { const c = ((base && base.cats) || []).find((x) => x[0] === k); return c ? c[1] : k; };

  let roster = null;
  const getRoster = () => (roster || (roster = api('GET', '/api/points?roster=1').then((r) => (r.ok ? r.d.items : []))));

  /* ---------- Хүний онооны дэлгэрэнгүй ---------- */
  async function detail(code, name) {
    const r = await api('GET', `/api/points?person=${encodeURIComponent(code)}`);
    if (!r.ok) { toast('Онооны мэдээлэл ачаалж чадсангүй.'); return; }
    if (!base) await people().catch(() => null);
    const p = r.d.person;
    const top = el('div', 'pt-dt-top');
    const big = el('p', 'pt-dt-big'); big.append(el('b', null, int(p.pts)), el('span', null, 'оноо')); top.append(big, UI.pill(p.level.name, p.level.i >= 3 ? 'amber' : p.level.i >= 1 ? 'green' : 'gray'));
    const by = el('ul', 'pt-dt-by');
    Object.keys(p.by).sort((a, b) => p.by[b] - p.by[a]).forEach((k) => { const li = el('li'); li.append(el('span', null, `${catName(k)} · ${int(p.n[k] || 0)} удаа`), el('b', p.by[k] < 0 ? 'is-neg' : null, sign(p.by[k]))); by.append(li); });
    const ul = el('ul', 'pt-dt-ent');
    r.d.entries.slice(0, 300).forEach((e) => { const li = el('li'); const tx = el('div'); tx.append(el('b', null, catName(e.cat)), el('small', null, [e.note, String(e.t).slice(0, 10)].filter(Boolean).join(' · '))); li.append(tx, el('span', e.pts < 0 ? 'is-neg' : null, sign(e.pts))); ul.append(li); });
    const body = [top, by.childNodes.length ? by : el('p', 'adm-muted', 'Оноо алга.'), el('h3', 'pt-dt-h', `Онооны түүх (${int(r.d.entries.length)})`), ul];
    body.forEach((n) => n.classList.add('is-wide'));
    const act = canWrite() ? 'Урамшуулал / хасалт' : 'Хаах';
    const res = await window.UBAdminPro.dialog({ title: name || p.name, sub: [p.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч', p.place, p.code].filter(Boolean).join(' · '), body, ok: act, cancel: canWrite() ? 'Хаах' : false });
    if (res && canWrite()) adjustDialog({ code: p.code, name: p.name, place: p.place });
  }

  /* ---------- Урамшуулал олгох ---------- */
  async function adjustDialog(pre) {
    const list = await getRoster();
    const who = el('input'); who.type = 'text'; who.setAttribute('list', 'pt-roster'); who.placeholder = 'Нэр эсвэл урилгын код'; who.autocomplete = 'off';
    const dl = el('datalist'); dl.id = 'pt-roster';
    list.slice(0, 5000).forEach((x) => { const o = el('option'); o.value = `${x.name} · ${x.code}`; o.label = x.place || ''; dl.append(o); });
    if (pre) who.value = `${pre.name} · ${pre.code}`;
    const sgn = el('select'); [['1', 'Урамшуулал (+)'], ['-1', 'Хасалт (−)']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; sgn.append(o); });
    const pts = el('input'); pts.type = 'number'; pts.min = '1'; pts.max = '10000'; pts.step = '1'; pts.value = '10'; pts.inputMode = 'numeric';
    const reason = el('input'); reason.type = 'text'; reason.maxLength = 200; reason.placeholder = 'Жишээ нь: Сайн дурын ажилд идэвхтэй оролцсон';
    const f = (label, n, wide, hint) => { const l = el('label', `pf-field${wide ? ' is-wide' : ''}`); l.append(el('span', null, label), n); if (hint) l.append(el('small', 'pf-hint', hint)); return l; };
    const body = [f('Хэнд', who, true), dl, f('Төрөл', sgn), f('Оноо', pts), f('Шалтгаан', reason, true, 'Тухайн хүн өөрийн хуудсан дээр шалтгааныг харна.')];
    return window.UBAdminPro.dialog({
      title: 'Урамшуулал, хасалт', sub: 'Тусгай идэвх, сайн дурын ажил, эсвэл дүрэм зөрчсөн тохиолдолд', body, ok: 'Хадгалах',
      submit: async () => {
        const m = /([0-9A-HJKMNP-TV-Z]{5}-?[0-9A-HJKMNP-TV-Z]{5})\s*$/i.exec(who.value.trim());
        if (!m) return { error: ERR.code };
        const n = Math.abs(Math.round(Number(pts.value))) * Number(sgn.value);
        const r = await api('POST', '/api/points', { action: 'adjust', code: m[1].toUpperCase(), pts: n, reason: reason.value });
        if (!r.ok) return { error: ERR[r.d.error] || 'Хадгалж чадсангүй.' };
        refresh(); toast(`${sign(n)} оноо бүртгэгдлээ`); if (cur === 'adj') paint();
        if (window.UBAdminShell && window.UBAdminShell.rerank) window.UBAdminShell.rerank();
        return { ok: true };
      },
    });
  }

  /* ---------- Хуудас ---------- */
  let cur = 'claims', claimFilter = 'pending', sel = new Set();
  function show(arg) {
    if (arg && ['claims', 'adj', 'rules'].includes(arg)) cur = arg;
    document.querySelectorAll('[data-pttab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pttab === cur)));
    kpis(); paint();
  }
  async function kpis() {
    const box = $('pt-kpis'); if (!box) return;
    try {
      const d = await people();
      const month = await people(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());
      const tot = d.people.reduce((s, x) => s + x.pts, 0);
      UI.kpis(box, [
        { icon: 'trophy', label: 'Нийт оноо', value: tot, sub: `${int(d.people.length)} хүн оноотой`, brand: true },
        { icon: 'sparkle', label: 'Энэ сард', value: month.people.reduce((s, x) => s + x.pts, 0), unit: 'оноо', sub: `${int(month.people.length)} хүн идэвхтэй` },
        { icon: 'megaphone', label: 'Шалгах share', value: d.pending, sub: d.pending ? 'батлах эсвэл татгалзах' : 'бүгд шалгагдсан' },
        { icon: 'bars', label: 'Дундаж', value: d.people.length ? Math.round(tot / d.people.length) : 0, unit: 'оноо', sub: 'нэг хүнд ногдох' }]);
    } catch (e) { box.replaceChildren(el('p', 'adm-empty', 'Онооны мэдээллийг ачаалж чадсангүй.')); }
  }
  function paint() {
    const body = $('pt-body'); if (!body) return;
    body.replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж байна…'));
    if (cur === 'claims') paintClaims(body);
    else if (cur === 'adj') paintAdj(body);
    else paintRules(body);
  }

  function table(cols, rows, cls) {
    const wrap = el('div', 'adm-twrap'); const t = el('table', `adm-t${cls ? ` ${cls}` : ''}`);
    const tr = el('tr'); cols.forEach(([h, c]) => { const th = el('th', c || null); if (typeof h === 'string') th.textContent = h; else th.append(h); th.scope = 'col'; tr.append(th); });
    const th = el('thead'); th.append(tr); const tb = el('tbody'); rows.forEach((r) => tb.append(r)); t.append(th, tb); wrap.append(t); return wrap;
  }
  const td = (cls, ...kids) => { const c = el('td', cls || null); kids.forEach((k) => c.append(typeof k === 'string' ? document.createTextNode(k) : k)); return c; };
  const two = (a, b) => { const d = el('div', 'adm-two'); d.append(el('b', null, a)); if (b) d.append(el('small', null, b)); return d; };
  const btn = (text, cls, onClick, ic) => { const b = el('button', cls || 'adm-rowbtn'); b.type = 'button'; if (ic) b.append(icon(ic)); b.append(document.createTextNode(text)); b.addEventListener('click', onClick); return b; };

  async function review(ids, st, kind) {
    let why = '';
    if (st === 'no') {
      const inp = el('input'); inp.type = 'text'; inp.maxLength = 200; inp.placeholder = 'Жишээ нь: Холбоос нээгдэхгүй, өөр хүний пост';
      const l = el('label', 'pf-field is-wide'); l.append(el('span', null, 'Шалтгаан (заавал биш)'), inp, el('small', 'pf-hint', 'Тухайн хүн өөрийн хуудсан дээр харна.'));
      const ok = await window.UBAdminPro.dialog({ title: ids.length > 1 ? `${ids.length} хүсэлтийг татгалзах` : 'Хүсэлтийг татгалзах', body: [l], ok: 'Татгалзах', danger: true, submit: async () => { why = inp.value; return { ok: true }; } });
      if (!ok) return;
    }
    const r = await api('POST', '/api/points', { action: 'review', ids, st, kind, why });
    if (!r.ok) { toast(ERR[r.d.error] || 'Хадгалж чадсангүй.'); return; }
    toast(st === 'ok' ? `${r.d.n} share батлагдлаа` : `${r.d.n} хүсэлт татгалзсан`);
    ids.forEach((id) => sel.delete(id));
    refresh(); kpis(); paint();
    if (window.UBAdminShell && window.UBAdminShell.rerank) window.UBAdminShell.rerank();
  }

  async function paintClaims(body) {
    const r = await api('GET', `/api/points?claims=${claimFilter}`);
    if (cur !== 'claims') return;
    if (!r.ok) { body.replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж чадсангүй.')); return; }
    const rules = r.d.rules, items = r.d.items;
    const bar = el('div', 'pt-bar');
    const seg = el('div', 'rk-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Шүүлт');
    [['pending', 'Шалгах'], ['all', 'Бүгд']].forEach(([k, t]) => { const b = el('button', null, t); b.type = 'button'; b.setAttribute('aria-pressed', String(claimFilter === k)); b.addEventListener('click', () => { claimFilter = k; sel.clear(); paint(); }); seg.append(b); });
    bar.append(seg, el('p', 'adm-note', `Share ${sign(rules.share)} · Өөрийн бодолтой ${sign(rules.opinion)} оноо. Холбоосыг нээж шалгаад, хүн өөрийн бодлоо бичсэн бол «Бодолтой»-гоор батална.${rules.autoShare ? ' Энгийн share автоматаар батлагдаж байна.' : ''}`));
    const parts = [bar];
    const pend = items.filter((x) => x.st === 'pending');
    if (canWrite() && pend.length) {
      const bulk = el('div', 'adm-bulk pt-bulk'); bulk.hidden = !sel.size;
      const n = el('b', null, `${sel.size} сонгосон`);
      bulk.append(n, btn(`Share ${sign(rules.share)}`, 'adm-rowbtn', () => review([...sel], 'ok', 'share')), btn(`Бодолтой ${sign(rules.opinion)}`, 'adm-rowbtn', () => review([...sel], 'ok', 'opinion')), btn('Татгалзах', 'adm-rowbtn is-danger', () => review([...sel], 'no')));
      parts.push(bulk);
      parts.syncBulk = () => { bulk.hidden = !sel.size; n.textContent = `${sel.size} сонгосон`; };
    }
    if (!items.length) { parts.push(el('p', 'adm-empty adm-pad', claimFilter === 'pending' ? 'Шалгах share алга. Гишүүд, бүртгүүлэгчид /me хуудаснаасаа share-ээ илгээнэ.' : 'Одоогоор share илгээгээгүй байна.')); body.replaceChildren(...parts); return; }
    const all = el('input', 'adm-chk'); all.type = 'checkbox'; all.setAttribute('aria-label', 'Бүгдийг сонгох');
    all.addEventListener('change', () => { pend.forEach((x) => (all.checked ? sel.add(x.id) : sel.delete(x.id))); body.querySelectorAll('tbody .adm-chk').forEach((c) => { c.checked = all.checked; }); if (parts.syncBulk) parts.syncBulk(); });
    const rows = items.map((x) => {
      const tr = el('tr');
      const chk = el('input', 'adm-chk'); chk.type = 'checkbox'; chk.checked = sel.has(x.id); chk.disabled = x.st !== 'pending' || !canWrite(); chk.setAttribute('aria-label', `${x.name} сонгох`);
      chk.addEventListener('change', () => { if (chk.checked) sel.add(x.id); else sel.delete(x.id); if (parts.syncBulk) parts.syncBulk(); });
      const a = el('a', 'pt-url', x.url.replace(/^https:\/\/(www\.)?/, '')); a.href = x.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      const what = el('div', 'pt-what'); what.append(UI.pill(x.ckind === 'opinion' ? 'Өөрийн бодолтой' : 'Share', x.ckind === 'opinion' ? 'violet' : 'blue')); if (x.note) what.append(el('p', 'pt-quote', x.note));
      const st = x.st === 'pending' ? UI.pill('Шалгах', 'amber') : x.st === 'ok' ? UI.pill(`Батлагдсан ${sign(rules[x.ckind])}`, 'green') : UI.pill('Татгалзсан', 'gray');
      const stc = el('div', 'adm-two'); stc.append(st); if (x.st !== 'pending') stc.append(el('small', null, [x.by, x.why].filter(Boolean).join(' · ')));
      const act = el('div', 'pt-act');
      if (x.st === 'pending' && canWrite()) act.append(btn(`Share ${sign(rules.share)}`, 'adm-rowbtn', () => review([x.id], 'ok', 'share'), 'check'), btn(`Бодолтой ${sign(rules.opinion)}`, 'adm-rowbtn', () => review([x.id], 'ok', 'opinion')), (() => { const b = btn('', 'adm-rowbtn is-ghost pt-x', () => review([x.id], 'no'), 'close'); b.title = 'Татгалзах'; b.setAttribute('aria-label', `${x.name}-ийн хүсэлтийг татгалзах`); return b; })());
      else if (x.st !== 'pending' && canWrite()) act.append(btn(x.st === 'ok' ? 'Татгалзах' : 'Батлах', 'adm-rowbtn is-ghost', () => (x.st === 'ok' ? review([x.id], 'no') : review([x.id], 'ok', x.ckind))));
      tr.append(td('adm-chkc', chk), td('pt-whoc', two(x.name, [x.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч', x.place].filter(Boolean).join(' · '))), td('pt-urlc', a, el('small', null, rel(x.t))), td('', what), td('', stc), td('r', act));
      return tr;
    });
    parts.push(table([[all, 'adm-chkc'], ['Хэн'], ['Холбоос'], ['Төрөл'], ['Төлөв'], ['', 'r']], rows, 'pt-claims'));
    body.replaceChildren(...parts);
  }

  async function paintAdj(body) {
    const r = await api('GET', '/api/points?adj=1');
    if (cur !== 'adj') return;
    const head = el('div', 'pt-bar');
    head.append(el('p', 'adm-note', 'Урилга, ирц, судалгааны оноо автоматаар орно. Энд тусгай идэвхэд урамшуулал, дүрэм зөрчсөнд хасалт хийнэ.'));
    if (canWrite()) head.append(btn('Урамшуулал олгох', 'adm-btn is-primary', () => adjustDialog(), 'plus'));
    if (!r.ok) { body.replaceChildren(head, el('p', 'adm-empty adm-pad', 'Ачаалж чадсангүй.')); return; }
    if (!r.d.items.length) { body.replaceChildren(head, el('p', 'adm-empty adm-pad', 'Одоогоор урамшуулал, хасалт алга.')); return; }
    const rows = r.d.items.map((x) => {
      const tr = el('tr');
      const del = canWrite() ? btn('Устгах', 'adm-rowbtn is-ghost', async () => {
        const ok = await window.UBAdminPro.dialog({ title: 'Устгах уу?', sub: `${x.name}: ${sign(x.pts)} оноо · ${x.reason}`, ok: 'Устгах', danger: true });
        if (!ok) return;
        const q = await api('POST', '/api/points', { action: 'adjust_delete', id: x.id });
        if (q.ok) { refresh(); toast('Устгалаа'); paint(); kpis(); } else toast('Устгаж чадсангүй.');
      }) : el('span');
      tr.append(td('', two(x.name, x.place)), td(`n adm-strong${x.pts < 0 ? ' pt-neg' : ' pt-pos'}`, sign(x.pts)), td('', x.reason), td('adm-muted', x.by || ''), td('adm-muted adm-nowrap', rel(x.t)), td('r', del));
      return tr;
    });
    body.replaceChildren(head, table([['Хэн'], ['Оноо', 'n'], ['Шалтгаан'], ['Олгосон'], ['Хэзээ'], ['', 'r']], rows));
  }

  async function paintRules(body) {
    let d;
    try { d = await people(); } catch (e) { body.replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж чадсангүй.')); return; }
    if (cur !== 'rules') return;
    const R = d.rules, editable = canRules();
    const f = el('form', 'pt-rules'); f.noValidate = true;
    const inputs = {};
    const num = (k, v, min, max) => { const i = el('input'); i.type = 'number'; i.min = String(min); i.max = String(max); i.step = '1'; i.value = String(v); i.inputMode = 'numeric'; i.disabled = !editable; inputs[k] = i; return i; };
    const grid = el('div', 'pt-rgrid');
    d.cats.filter(([k]) => k !== 'bonus' && k !== 'penalty').forEach(([k, name, desc]) => {
      const row = el('label', 'pt-rrow'); const tx = el('span', 'pt-rtx'); tx.append(el('b', null, name), el('small', null, desc));
      const box = el('span', 'pt-rnum'); box.append(num(k, R[k], 0, 1000), el('small', null, 'оноо'));
      const tot = el('small', 'pt-rtot', d.totals[k] ? `Одоогоор нийт ${int(d.totals[k])} оноо` : 'Одоогоор оноогүй');
      tx.append(tot); row.append(tx, box); grid.append(row);
    });
    const lim = el('div', 'pt-rgrid');
    const lrow = (label, desc, input, unit) => { const row = el('label', 'pt-rrow'); const tx = el('span', 'pt-rtx'); tx.append(el('b', null, label), el('small', null, desc)); const b = el('span', 'pt-rnum'); b.append(input, el('small', null, unit)); row.append(tx, b); return row; };
    lim.append(lrow('Share-ийн өдрийн хязгаар', 'Нэг хүн өдөрт илгээж болох share-ийн тоо', num('shareDay', R.shareDay, 1, 50), 'удаа'),
      lrow('Бөглүүлэх дээд тоо', 'Нэг хүн нэг судалгаанд бөглүүлж оноо авах хүний дээд тоо (хуурамчаар олон бөглүүлэхээс сэргийлнэ)', num('refCap', R.refCap, 0, 500), 'хүн'));
    const auto = el('input'); auto.type = 'checkbox'; auto.checked = !!R.autoShare; auto.disabled = !editable; auto.className = 'adm-chk';
    const arow = el('label', 'pt-rrow pt-auto'); const atx = el('span', 'pt-rtx'); atx.append(el('b', null, 'Энгийн share-ийг шалгалгүй батлах'), el('small', null, 'Асаавал энгийн share шууд оноо авна. «Өөрийн бодолтой» share үргэлж админ шалгана.')); arow.append(atx, auto); lim.append(arow);
    const lv = el('div', 'pt-levels');
    d.levelNames.forEach((name, i) => { const l = el('label', 'pt-lv'); l.append(el('span', null, name)); const inp = num(`lv${i}`, R.levels[i], 0, 1000000); if (i === 0) inp.disabled = true; l.append(inp); lv.append(l); });
    const msg = el('p', 'pf-msg'); msg.setAttribute('role', 'status');
    const save = el('button', 'adm-btn is-primary', 'Дүрэм хадгалах'); save.type = 'submit'; save.disabled = !editable;
    f.append(el('h2', 'adm-h2', 'Онооны хэмжээ'), el('p', 'adm-note', 'Өөрчилбөл бүх хүний оноо шинэ дүрмээр дахин бодогдоно (өмнөх үйлдлүүд ч).'), grid,
      el('h2', 'adm-h2 pt-mt', 'Хязгаар'), lim,
      el('h2', 'adm-h2 pt-mt', 'Түвшин'), el('p', 'adm-note', 'Тухайн түвшинд хүрэх нийт оноо. Гишүүд өөрийн түвшин, дараагийн түвшин хүртэлх оноогоо /me хуудсанд харна.'), lv,
      msg, editable ? save : el('p', 'adm-note', 'Дүрмийг зөвхөн эзэмшигч эсвэл бүрэн эрхтэй админ өөрчилнө.'));
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); if (!editable) return; msg.textContent = '';
      const rules = {}; Object.entries(inputs).forEach(([k, i]) => { if (!k.startsWith('lv')) rules[k] = Number(i.value); });
      rules.autoShare = auto.checked;
      rules.levels = d.levelNames.map((_, i) => Number(inputs[`lv${i}`].value));
      if (rules.levels.some((x, i) => i && x <= rules.levels[i - 1])) { msg.textContent = 'Түвшний оноо өсөх дарааллаар байх ёстой.'; return; }
      save.disabled = true;
      const r = await api('POST', '/api/points', { action: 'rules', rules });
      save.disabled = false;
      if (!r.ok) { msg.textContent = ERR[r.d.error] || 'Хадгалж чадсангүй.'; return; }
      refresh(); toast('Онооны дүрэм хадгалагдлаа'); kpis(); paint();
      if (window.UBAdminShell && window.UBAdminShell.rerank) window.UBAdminShell.rerank();
    });
    const w = el('div', 'adm-pad'); w.append(f); body.replaceChildren(w);
  }

  document.querySelectorAll('[data-pttab]').forEach((b) => b.addEventListener('click', () => { cur = b.dataset.pttab; sel.clear(); history.replaceState(null, '', `#onoo/${cur}`); show(); }));
  // Цэсний тоо: хүлээгдэж буй share
  document.addEventListener('ub:role', () => { people().catch(() => {}); });
  window.UBPoints = { show, people, detail, catName, refresh, adjust: adjustDialog };
})();

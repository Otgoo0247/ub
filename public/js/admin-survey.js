/*
 * admin-survey.js — админы «Судалгаа» (#sudalgaa, #sudalgaa/new, #sudalgaa/edit/<id>, #sudalgaa/<id> = үр дүн).
 *   Судалгаа үүсгэх (нэг сонголт, олон сонголт, үнэлгээ 1–5, текст), нийтлэх/хаах, холбоос хуулах,
 *   үр дүн (асуулт бүрийн хариултын тархалт), Excel.
 * Бөглөх хуудас: /survey?id=… (public/js/survey.js). Өгөгдөл: /api/survey.
 * window.UBSurvey = { show(arg), load(), items() }
 */
(function () {
  'use strict';
  const UI = window.UBAdmUI;
  const view = document.getElementById('sv-view');
  if (!UI || !view) return;
  const { el, icon, int, pill } = UI;
  const $ = (id) => document.getElementById(id);
  const p2 = (n) => String(n).padStart(2, '0');
  const fmt = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const TYPE = { single: 'Нэг сонголт', multi: 'Олон сонголт', scale: 'Үнэлгээ 1–5', text: 'Текст хариулт' };
  const STATUS = { draft: ['Ноорог', 'gray'], open: ['Нээлттэй', 'green'], closed: ['Хаасан', 'rose'] };
  const SCALE = ['Огт санал нийлэхгүй', 'Санал нийлэхгүй', 'Дунд зэрэг', 'Санал нийлнэ', 'Бүрэн санал нийлнэ'];
  const S = { items: null, storage: true, loading: null };
  const linkOf = (id) => `${location.origin}/survey?id=${id}`;
  const visible = () => { const s = document.querySelector('.adm-page[data-page="sudalgaa"]'); return s && !s.hidden; };
  const api = async (body) => {
    const r = await fetch('/api/survey', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || String(r.status)); e.q = d.q; throw e; }
    return d;
  };
  const ERR = { title_required: 'Судалгааны гарчгийг бичнэ үү.', questions_required: 'Дор хаяж нэг асуулт нэмнэ үү (асуултын текст хоосон байж болохгүй).', options_required: 'Сонголттой асуулт бүрт дор хаяж 2 сонголт бичнэ үү.',
    has_responses: 'Хариулт ирсэн тул асуултын төрөл, сонголтын тоог өөрчлөх боломжгүй. Текстийг засаж болно, эсвэл шинэ судалгаа үүсгэнэ үү.', storage_not_configured: 'Хадгалах сан холбогдоогүй байна.', too_many: 'Судалгааны тоо дээд хязгаарт хүрсэн.' };

  function load(force) {
    if (S.loading && !force) return S.loading;
    S.loading = fetch('/api/survey', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      if (status === 401) { location.assign('/admin-login?next=/admin%23sudalgaa'); return null; }
      if (status === 503) { S.storage = false; S.items = []; return S.items; }
      S.items = status === 200 ? d.items || [] : (S.items || []);
      document.dispatchEvent(new CustomEvent('adm:surveys', { detail: S.items }));
      return S.items;
    }).catch(() => { S.items = S.items || []; return S.items; });
    return S.loading;
  }
  async function copyLink(id, btn) {
    const u = linkOf(id);
    try { await navigator.clipboard.writeText(u); } catch (e) { window.prompt('Холбоосыг хуулна уу:', u); return; }
    if (btn) { const t = btn.textContent; btn.textContent = 'Хуулагдлаа'; setTimeout(() => { btn.textContent = t; }, 1600); }
  }
  async function setStatus(s, st) { await api({ action: 'status', id: s.id, status: st }); await load(true); }

  /* ---------- Жагсаалт ---------- */
  function renderList() {
    $('sv-new').hidden = false;
    if (!S.items) { view.replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж байна…')); load().then(() => visible() && route()); return; }
    if (!S.storage) { view.replaceChildren(el('p', 'cal-msg', 'Хадгалах сан (Upstash Redis) холбогдоогүй тул судалгаа хадгалах боломжгүй байна.')); return; }
    const its = S.items, total = its.reduce((s, x) => s + x.responses, 0);
    const k = el('div', 'adm-kpis');
    UI.kpis(k, [
      { icon: 'survey', label: 'Нийт судалгаа', value: its.length, sub: `${int(its.filter((x) => x.status === 'draft').length)} ноорог`, brand: true },
      { icon: 'sparkle', label: 'Нээлттэй', value: its.filter((x) => x.status === 'open').length, sub: 'одоо хариулт авч байна' },
      { icon: 'users', label: 'Нийт хариулт', value: total, sub: 'бүх судалгаагаар' },
      { icon: 'bars', label: 'Дундаж', value: its.length ? Math.round(total / its.length) : 0, unit: 'хариулт', sub: 'нэг судалгаанд' }]);
    const card = el('div', 'adm-card adm-card-flush');
    if (!its.length) {
      const e = el('div', 'adm-soon');
      e.append(icon('survey', 'adm-soon-ic'), el('h2', 'adm-h2', 'Анхны судалгаагаа үүсгэнэ үү'), el('p', 'adm-note', 'Асуултаа бэлдээд нийтэлмэгц холбоосыг гишүүддээ эсвэл олон нийтэд түгээнэ. Хариултын тархалт энд шууд харагдана.'));
      const b = el('a', 'adm-btn is-primary'); b.href = '#sudalgaa/new'; b.append(icon('plus'), el('span', null, 'Судалгаа үүсгэх')); e.append(b);
      card.append(e);
    } else {
      const trs = its.map((s) => {
        const tr = el('tr');
        const t = el('div', 'adm-two'); const a = el('a', 'sv-tlink', s.title); a.href = `#sudalgaa/${s.id}`; t.append(a, el('small', null, `${s.questions.length} асуулт · ${s.audience === 'members' ? (s.anon ? 'Гишүүд, нэргүй' : 'Гишүүд') : 'Холбоостой хэн ч'}`));
        const acts = el('div', 'sv-acts');
        const res = el('a', 'adm-rowbtn'); res.href = `#sudalgaa/${s.id}`; res.append(document.createTextNode('Үр дүн'), icon('right'));
        const ed = el('a', 'adm-rowbtn is-ghost', 'Засах'); ed.href = `#sudalgaa/edit/${s.id}`;
        acts.append(res, ed);
        if (s.status === 'open') { const c = el('button', 'adm-rowbtn is-ghost', 'Холбоос'); c.type = 'button'; c.addEventListener('click', () => copyLink(s.id, c)); acts.append(c); }
        const st = el('button', `adm-rowbtn ${s.status === 'open' ? 'is-ghost' : 'is-green'}`, s.status === 'open' ? 'Хаах' : s.status === 'draft' ? 'Нийтлэх' : 'Дахин нээх'); st.type = 'button';
        st.addEventListener('click', async () => { st.disabled = true; try { await setStatus(s, s.status === 'open' ? 'closed' : 'open'); renderList(); } catch (e) { st.disabled = false; } });
        acts.append(st);
        tr.append(UI.el('td', '', null), UI.el('td', '', null), UI.el('td', 'n', null), UI.el('td', 'adm-muted adm-nowrap', null), UI.el('td', 'r', null));
        tr.children[0].append(t); tr.children[1].append(pill(...STATUS[s.status])); tr.children[2].append(el('b', 'sv-count', int(s.responses)));
        tr.children[3].textContent = fmt(s.t).slice(0, 10); tr.children[4].append(acts);
        return tr;
      });
      const wrap = el('div', 'adm-twrap'); const tb = el('table', 'adm-t sv-table');
      const hr = el('tr'); [['Судалгаа'], ['Төлөв'], ['Хариулт', 'n'], ['Үүсгэсэн'], ['', 'r']].forEach(([h, c]) => { const th = el('th', c || null, h); th.scope = 'col'; hr.append(th); });
      const th = el('thead'); th.append(hr); const tbd = el('tbody'); trs.forEach((r) => tbd.append(r)); tb.append(th, tbd); wrap.append(tb); card.append(wrap);
    }
    view.replaceChildren(k, card);
  }

  /* ---------- Судалгаа үүсгэх / засах ---------- */
  let draft = null;
  const qid = () => Math.random().toString(36).slice(2, 9);
  const newQ = (type) => ({ id: qid(), type, text: '', required: type !== 'text', options: type === 'single' || type === 'multi' ? ['', ''] : [] });
  function renderBuilder(id) {
    $('sv-new').hidden = true;
    if (id && !S.items) { view.replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж байна…')); load().then(() => visible() && route()); return; }
    const src = id ? S.items.find((x) => x.id === id) : null;
    if (id && !src) { view.replaceChildren(el('p', 'adm-empty adm-pad', 'Судалгаа олдсонгүй.')); return; }
    if (!draft || draft._for !== (id || 'new')) {
      draft = src ? JSON.parse(JSON.stringify({ title: src.title, desc: src.desc, audience: src.audience, anon: src.anon, questions: src.questions.map((q) => ({ ...q, options: q.options || [] })) }))
        : { title: '', desc: '', audience: 'members', anon: false, questions: [newQ('single')] };
      draft._for = id || 'new';
    }
    const locked = src && src.responses > 0;
    const card = el('div', 'adm-card sv-builder');
    const head = el('div', 'adm-ch'); const hx = el('div');
    hx.append(el('h2', 'adm-h2', src ? 'Судалгаа засах' : 'Шинэ судалгаа'), el('p', 'adm-note', locked ? `${int(src.responses)} хариулт ирсэн тул асуултын текстийг л засна. Төрөл, сонголтын тоог өөрчлөхгүй.` : 'Асуултаа нэмээд хадгална. Нийтлэх хүртэл хэн ч харахгүй.'));
    head.append(hx);
    if (src) { const pv = el('a', 'adm-btn', 'Урьдчилан харах'); pv.href = linkOf(src.id); pv.target = '_blank'; pv.rel = 'noopener'; head.append(pv); }
    const f1 = el('label', 'adm-fld'); f1.append(el('span', null, 'Гарчиг'));
    const ti = el('input'); ti.type = 'text'; ti.maxLength = 160; ti.value = draft.title; ti.placeholder = 'Жишээ нь: Хорооны үйл ажиллагааны сэтгэл ханамж'; ti.addEventListener('input', () => { draft.title = ti.value; }); f1.append(ti);
    const f2 = el('label', 'adm-fld'); f2.append(el('span', null, 'Тайлбар (заавал биш)'));
    const de = el('textarea'); de.rows = 2; de.maxLength = 2000; de.value = draft.desc; de.placeholder = 'Судалгааны зорилго, хэр удаан бөглөх вэ'; de.addEventListener('input', () => { draft.desc = de.value; }); f2.append(de);
    const aud = el('fieldset', 'adm-fld sv-aud'); aud.append(el('legend', null, 'Хэн бөглөх вэ'));
    [['members', 'Нэвтэрсэн гишүүд', 'Гишүүд болон урилгаар бүртгүүлэгчид. Нэг хүн нэг удаа.'], ['public', 'Холбоостой хэн ч', 'Нэвтрэлтгүй. Нэг хөтчөөс нэг удаа.']].forEach(([v, l, d]) => {
      const lab = el('label', 'sv-audopt'); const r = el('input'); r.type = 'radio'; r.name = 'sv-aud'; r.value = v; r.checked = draft.audience === v;
      r.addEventListener('change', () => { draft.audience = v; anonRow.hidden = v !== 'members'; });
      const tx = el('span'); tx.append(el('b', null, l), el('small', null, d)); lab.append(r, tx); aud.append(lab);
    });
    const anonRow = el('label', 'sv-check'); const an = el('input'); an.type = 'checkbox'; an.checked = draft.anon; an.addEventListener('change', () => { draft.anon = an.checked; });
    anonRow.append(an, el('span', null, 'Нэргүй судалгаа — хэн бөглөснийг хадгалахгүй (давхар бөглөхөөс л сэргийлнэ)')); anonRow.hidden = draft.audience !== 'members';
    const qbox = el('div', 'sv-qs');
    const paintQs = () => {
      qbox.replaceChildren(...draft.questions.map((q, i) => {
        const c = el('div', 'sv-qcard');
        const top = el('div', 'sv-qtop');
        top.append(el('span', 'sv-qnum', String(i + 1)));
        const sel = el('select', 'dash-select sv-qtype'); Object.entries(TYPE).forEach(([k, v]) => sel.append(new Option(v, k))); sel.value = q.type; sel.disabled = locked;
        sel.addEventListener('change', () => { q.type = sel.value; if ((q.type === 'single' || q.type === 'multi') && q.options.length < 2) q.options = ['', '']; paintQs(); });
        const tools = el('div', 'sv-qtools');
        const mk = (ic, label, fn, dis) => { const b = el('button', 'adm-iconbtn'); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(icon(ic)); b.disabled = !!dis; b.addEventListener('click', fn); return b; };
        tools.append(
          mk('up', 'Дээш', () => { [draft.questions[i - 1], draft.questions[i]] = [draft.questions[i], draft.questions[i - 1]]; paintQs(); }, i === 0 || locked),
          mk('down', 'Доош', () => { [draft.questions[i + 1], draft.questions[i]] = [draft.questions[i], draft.questions[i + 1]]; paintQs(); }, i === draft.questions.length - 1 || locked),
          mk('copy', 'Хуулах', () => { draft.questions.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(q)), id: qid() }); paintQs(); }, locked),
          mk('trash', 'Устгах', () => { draft.questions.splice(i, 1); paintQs(); }, locked || draft.questions.length === 1));
        top.append(sel, tools);
        const tx = el('input', 'sv-qtext'); tx.type = 'text'; tx.maxLength = 300; tx.value = q.text; tx.placeholder = 'Асуултаа бичнэ үү'; tx.setAttribute('aria-label', `${i + 1}-р асуулт`);
        tx.addEventListener('input', () => { q.text = tx.value; });
        c.append(top, tx);
        if (q.type === 'single' || q.type === 'multi') {
          const ol = el('div', 'sv-optlist');
          q.options.forEach((o, j) => {
            const row = el('div', 'sv-optrow'); row.append(el('span', `sv-mark is-${q.type}`));
            const oi = el('input'); oi.type = 'text'; oi.maxLength = 120; oi.value = o; oi.placeholder = `Сонголт ${j + 1}`; oi.addEventListener('input', () => { q.options[j] = oi.value; });
            oi.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!locked && q.options.length < 15) { q.options.splice(j + 1, 0, ''); paintQs(); const n = qbox.querySelectorAll('.sv-qcard')[i].querySelectorAll('.sv-optrow input')[j + 1]; if (n) n.focus(); } } });
            const rm = el('button', 'sv-optrm', '×'); rm.type = 'button'; rm.setAttribute('aria-label', 'Сонголт устгах'); rm.disabled = locked || q.options.length <= 2;
            rm.addEventListener('click', () => { q.options.splice(j, 1); paintQs(); });
            row.append(oi, rm); ol.append(row);
          });
          if (!locked && q.options.length < 15) { const ad = el('button', 'sv-optadd', '+ Сонголт нэмэх'); ad.type = 'button'; ad.addEventListener('click', () => { q.options.push(''); paintQs(); }); ol.append(ad); }
          c.append(ol);
        } else if (q.type === 'scale') {
          const sc = el('div', 'sv-scaleprev'); SCALE.forEach((l, n) => { const s = el('span'); s.append(el('b', null, String(n + 1)), el('small', null, l)); sc.append(s); }); c.append(sc);
        } else c.append(el('div', 'sv-textprev', 'Бөглөгч чөлөөтэй бичнэ (1000 тэмдэгт хүртэл)'));
        const req = el('label', 'sv-check sv-reqc'); const rc = el('input'); rc.type = 'checkbox'; rc.checked = q.required; rc.addEventListener('change', () => { q.required = rc.checked; });
        req.append(rc, el('span', null, 'Заавал хариулна')); c.append(req);
        return c;
      }));
    };
    paintQs();
    const adds = el('div', 'sv-adds');
    if (!locked) {
      adds.append(el('span', 'adm-note', 'Асуулт нэмэх:'));
      Object.entries(TYPE).forEach(([k, v]) => { const b = el('button', 'adm-btn sv-addq'); b.type = 'button'; b.append(icon('plus'), el('span', null, v)); b.addEventListener('click', () => { draft.questions.push(newQ(k)); paintQs(); qbox.lastChild.querySelector('.sv-qtext').focus(); }); adds.append(b); });
    }
    const err = el('p', 'adm-ferr'); err.setAttribute('role', 'alert');
    const foot = el('div', 'sv-foot');
    const cancel = el('a', 'adm-btn', 'Болих'); cancel.href = src ? `#sudalgaa/${src.id}` : '#sudalgaa';
    const saveB = el('button', 'adm-btn', 'Хадгалах'); saveB.type = 'button';
    const pubB = el('button', 'adm-btn is-primary', src && src.status === 'open' ? 'Хадгалах' : 'Хадгалаад нийтлэх'); pubB.type = 'button';
    if (src && src.status === 'open') saveB.hidden = true;
    const doSave = async (publish, btn) => {
      btn.disabled = true; err.textContent = '';
      try {
        const body = { action: src ? 'update' : 'create', id: src ? src.id : undefined, title: draft.title, desc: draft.desc, audience: draft.audience, anon: draft.anon,
          questions: draft.questions.map((q) => ({ id: q.id, type: q.type, text: q.text, required: q.required, options: q.type === 'single' || q.type === 'multi' ? q.options : undefined })) };
        const d = await api(body);
        if (publish && d.item.status !== 'open') await api({ action: 'status', id: d.item.id, status: 'open' });
        draft = null; await load(true);
        location.hash = `#sudalgaa/${d.item.id}`;
      } catch (e) { err.textContent = (ERR[e.message] || 'Хадгалж чадсангүй.') + (e.q ? ` («${e.q}»)` : ''); }
      btn.disabled = false;
    };
    saveB.addEventListener('click', () => doSave(false, saveB));
    pubB.addEventListener('click', () => doSave(true, pubB));
    const delB = el('button', 'adm-btn cal-del', 'Устгах'); delB.type = 'button'; delB.hidden = !src;
    delB.addEventListener('click', async () => {
      if (!delB.classList.contains('is-confirm')) { delB.classList.add('is-confirm'); delB.textContent = src.responses ? `${int(src.responses)} хариултын хамт устгах уу? Дахин дарна уу` : 'Дахин дарж устгана'; return; }
      delB.disabled = true;
      try { await api({ action: 'delete', id: src.id }); draft = null; await load(true); location.hash = '#sudalgaa'; } catch (e) { err.textContent = 'Устгаж чадсангүй.'; delB.disabled = false; }
    });
    foot.append(cancel, delB, el('span', 'adm-dlg-sp'), saveB, pubB);
    card.append(head, f1, f2, aud, anonRow, el('h3', 'adm-sub sv-qh', 'Асуултууд'), qbox, adds, err, foot);
    view.replaceChildren(card);
  }

  /* ---------- Үр дүн ---------- */
  const R = { id: null, data: null };
  function renderResults(id) {
    $('sv-new').hidden = true;
    if (R.id !== id || !R.data) {
      R.id = id; R.data = null;
      view.replaceChildren(el('p', 'adm-empty adm-pad', 'Ачаалж байна…'));
      fetch(`/api/survey?id=${id}&results=1`, { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
        if (R.id !== id) return;
        if (status !== 200) { view.replaceChildren(el('p', 'adm-empty adm-pad', status === 404 ? 'Судалгаа олдсонгүй.' : 'Ачаалж чадсангүй.')); return; }
        R.data = d; if (visible()) renderResults(id);
      });
      return;
    }
    const { survey: s, responses: rs } = R.data;
    const head = el('div', 'adm-card sv-rhead');
    const tx = el('div');
    const back = el('a', 'adm-more sv-back'); back.href = '#sudalgaa'; back.append(icon('right'), document.createTextNode('Бүх судалгаа'));
    const tl = el('div', 'sv-rtitle'); tl.append(el('h2', 'adm-h2', s.title), pill(...STATUS[s.status]));
    tx.append(back, tl, el('p', 'adm-note', `${s.questions.length} асуулт · ${s.audience === 'members' ? (s.anon ? 'Нэвтэрсэн гишүүд, нэргүй' : 'Нэвтэрсэн гишүүд, нэртэй') : 'Холбоостой хэн ч'}${s.openedAt ? ` · нийтэлсэн ${fmt(s.openedAt).slice(0, 10)}` : ''}`));
    const btns = el('div', 'sv-rbtns');
    const xlB = el('button', 'adm-btn'); xlB.type = 'button'; xlB.append(icon('download'), el('span', null, 'Excel')); xlB.disabled = !rs.length; xlB.addEventListener('click', () => exportXlsx(s, rs));
    const edB = el('a', 'adm-btn', 'Засах'); edB.href = `#sudalgaa/edit/${s.id}`;
    btns.append(xlB, edB);
    if (s.status === 'open') { const lk = el('button', 'adm-btn'); lk.type = 'button'; lk.append(icon('link'), el('span', null, 'Холбоос хуулах')); lk.addEventListener('click', () => copyLink(s.id, lk.lastChild)); btns.append(lk); }
    const stB = el('button', `adm-btn${s.status === 'open' ? '' : ' is-primary'}`, s.status === 'open' ? 'Судалгааг хаах' : s.status === 'draft' ? 'Нийтлэх' : 'Дахин нээх'); stB.type = 'button';
    stB.addEventListener('click', async () => { stB.disabled = true; try { await setStatus(s, s.status === 'open' ? 'closed' : 'open'); R.data = null; renderResults(id); } catch (e) { stB.disabled = false; } });
    btns.append(stB);
    head.append(tx, btns);
    if (s.status === 'open') { const lb = el('div', 'sv-linkbar'); lb.append(icon('link'), el('code', null, linkOf(s.id))); head.append(lb); }
    const last = rs.length ? rs[rs.length - 1].t : null;
    const fillPct = rs.length ? Math.round((rs.reduce((t, r) => t + Object.keys(r.a).length, 0) / (rs.length * s.questions.length)) * 100) : 0;
    const k = el('div', 'adm-kpis');
    const day = Date.now() - 86400000;
    UI.kpis(k, [
      { icon: 'users', label: 'Хариулт', value: rs.length, sub: `сүүлийн 24 цагт +${int(rs.filter((r) => Date.parse(r.t) > day).length)}`, brand: true },
      { icon: 'clipboard', label: 'Бөглөлт', value: rs.length ? `${fillPct}%` : '—', sub: 'асуултуудад хариулсан дундаж' },
      { icon: 'calendar', label: 'Сүүлийн хариулт', value: last ? fmt(last).slice(5, 10).replace('-', '.') : '—', sub: last ? fmt(last).slice(11) : 'хариулт ирээгүй' },
      { icon: 'survey', label: 'Асуулт', value: s.questions.length, sub: `${s.questions.filter((q) => q.required).length} нь заавал` }]);
    const cards = s.questions.map((q, i) => questionCard(q, i, rs, s));
    view.replaceChildren(head, k, ...(rs.length ? cards : [emptyResults(s)]));
  }
  function emptyResults(s) {
    const e = el('div', 'adm-card adm-soon');
    e.append(icon('survey', 'adm-soon-ic'), el('h2', 'adm-h2', 'Хариулт хараахан ирээгүй'),
      el('p', 'adm-note', s.status === 'open' ? 'Дээрх холбоосыг хуулж Facebook групп, чат, зарлалаар түгээнэ үү. Хариулт ирмэгц энд тархалт нь харагдана.' : 'Судалгааг нийтэлсний дараа холбоосоор хариулт авна.'));
    return e;
  }
  function questionCard(q, i, rs, s) {
    const c = el('div', 'adm-card sv-res');
    const answered = rs.filter((r) => r.a[q.id] != null);
    const h = el('div', 'sv-res-h'); h.append(el('span', 'sv-qnum', String(i + 1)));
    const ht = el('div'); ht.append(el('h3', 'sv-res-t', q.text), el('p', 'adm-note', `${TYPE[q.type]} · ${int(answered.length)}/${int(rs.length)} хариулсан`)); h.append(ht);
    c.append(h);
    if (q.type === 'single' || q.type === 'multi' || q.type === 'scale') {
      const opts = q.type === 'scale' ? [1, 2, 3, 4, 5] : q.options;
      const cnt = new Map(opts.map((o) => [o, 0]));
      answered.forEach((r) => { const v = r.a[q.id]; (Array.isArray(v) ? v : [v]).forEach((x) => { if (cnt.has(x)) cnt.set(x, cnt.get(x) + 1); }); });
      const base = answered.length || 1, max = Math.max(1, ...cnt.values());
      const ul = el('ul', 'sv-bars');
      opts.forEach((o) => {
        const n = cnt.get(o), pct = Math.round((n / base) * 100);
        const li = el('li'); li.title = `${q.type === 'scale' ? `${o} — ${SCALE[o - 1]}` : o}: ${n} (${pct}%)`;
        const lab = el('span', 'sv-blab', q.type === 'scale' ? `${o} · ${SCALE[o - 1]}` : o);
        const bar = el('span', 'sv-bar'); const f = el('i'); f.style.width = `${(n / base) * 100}%`; if (n === max && n > 0) f.className = 'is-top'; bar.append(f);
        const num = el('span', 'sv-bnum'); num.append(el('b', null, `${pct}%`), el('small', null, int(n)));
        li.append(lab, bar, num); ul.append(li);
      });
      c.append(ul);
      if (q.type === 'multi') c.append(el('p', 'adm-note', 'Олон сонголттой тул хувийн нийлбэр 100%-иас их байж болно.'));
      if (q.type === 'scale' && answered.length) {
        const avg = answered.reduce((t, r) => t + r.a[q.id], 0) / answered.length;
        const a = el('div', 'sv-avg'); a.append(el('b', null, avg.toFixed(1)), el('span', null, '/ 5 дундаж үнэлгээ')); c.append(a);
      }
    } else {
      const list = el('ul', 'sv-texts');
      answered.slice().reverse().slice(0, 40).forEach((r) => { const li = el('li'); li.append(el('p', null, r.a[q.id]), el('small', null, [r.who && r.who.name, fmt(r.t)].filter(Boolean).join(' · '))); list.append(li); });
      if (!answered.length) list.append(el('li', 'adm-empty', 'Хариулт алга.'));
      c.append(list);
      if (answered.length > 40) c.append(el('p', 'adm-note', `Бусад ${answered.length - 40} хариултыг Excel-ээр харна уу.`));
    }
    return c;
  }
  function exportXlsx(s, rs) {
    if (!window.UBXlsx) { alert('Хуудсыг Ctrl+F5-аар шинэчилнэ үү.'); return; }
    const named = s.audience === 'members' && !s.anon;
    const head = ['№', 'Огноо', ...(named ? ['Нэр', 'Төрөл'] : []), ...s.questions.map((q, i) => `${i + 1}. ${q.text}`)];
    const rows = rs.map((r, i) => [i + 1, fmt(r.t), ...(named ? [r.who ? r.who.name : '', r.who ? (r.who.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч') : ''] : []),
      ...s.questions.map((q) => { const v = r.a[q.id]; return v == null ? '' : Array.isArray(v) ? v.join('; ') : v; })]);
    window.UBXlsx.download(`sudalgaa_${s.title.slice(0, 30).replace(/[^\p{L}\p{N}]+/gu, '_')}.xlsx`, 'Хариултууд', head, rows, head.map((h, i) => (i === 0 ? 5 : i === 1 ? 17 : Math.min(40, Math.max(14, h.length)))));
  }

  /* ---------- Шилжилт ---------- */
  let arg0 = '';
  function route() {
    const a = arg0;
    if (a === 'new') renderBuilder(null);
    else if (a.startsWith('edit/')) renderBuilder(a.slice(5));
    else if (/^[a-f0-9]{16}$/.test(a)) renderResults(a);
    else { R.id = null; renderList(); }
  }
  $('sv-new').addEventListener('click', () => { draft = null; location.hash = '#sudalgaa/new'; });

  window.UBSurvey = {
    show(arg) { if (arg0 !== arg && !String(arg).startsWith('edit/') && arg !== 'new') draft = null; arg0 = arg || ''; if (!S.items) load().then(() => visible() && route()); route(); },
    load, items: () => S.items,
  };
})();

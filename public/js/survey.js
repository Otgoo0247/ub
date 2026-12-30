/*
 * survey.js — судалгаа бөглөх хуудас (/survey?id=…). Нийтэд нээлттэй; «гишүүдийн» судалгаа бол нэвтрэлт шаардана.
 * Хариултыг /api/survey руу илгээнэ. Асуулт, сонголтыг зөвхөн textContent-оор зурна.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const qs = new URLSearchParams(location.search);
  const id = qs.get('id') || '';
  // Хуваалцсан хүний код (?ref=…) — тэр хүнд «бөглүүлсэн» оноо очно. Нэвтрэх хуудсаар дамжихад алдагдахгүйн тулд түр хадгална.
  let ref = (qs.get('ref') || '').replace(/[^0-9A-Za-z-]/g, '').slice(0, 12);
  try { if (ref) sessionStorage.setItem(`ub.svref.${id}`, ref); else ref = sessionStorage.getItem(`ub.svref.${id}`) || ''; } catch (e) { /* хувийн горим */ }
  const SCALE = ['Огт санал нийлэхгүй', 'Санал нийлэхгүй', 'Дунд зэрэг', 'Санал нийлнэ', 'Бүрэн санал нийлнэ'];
  let sv = null;
  // Нэвтэрсэн гишүүн/бүртгүүлэгчид: оноо + өөрийн код (бөглүүлэх холбоосонд). Нэвтрээгүй бол null.
  const me = Promise.all([
    fetch('/api/me?points=1', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('/api/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]).then(([p, m]) => (m && m.authenticated ? { pts: p && p.storage ? p.rules : null, code: m.code } : null));
  function pointsHint() {
    me.then((x) => {
      if (!x || !x.pts || !x.pts.survey || $('sv-form').hidden) return;
      const h = $('sv-pts'); h.textContent = `Бөглөөд +${x.pts.survey} оноо авна`; h.hidden = false;
    });
  }
  /* Илгээсний дараа: оноо, найздаа илгээх холбоос (?ref=өөрийн код) */
  function afterSend(done) {
    me.then((x) => {
      if (!x) return;
      const s = $('sv-state');
      if (!done && x.pts && x.pts.survey) s.querySelector('p').textContent = `Таны хариулт амжилттай илгээгдлээ. Таны оноонд +${x.pts.survey} нэмэгдлээ.`;
      const row = el('div', 'sv-actions');
      if (x.code) {
        const link = `${location.origin}/survey?id=${encodeURIComponent(id)}&ref=${encodeURIComponent(x.code)}`;
        const b = el('button', 'sv-btn', x.pts && x.pts.surveyRef ? `Найздаа илгээх (+${x.pts.surveyRef} оноо)` : 'Найздаа илгээх'); b.type = 'button';
        b.addEventListener('click', () => {
          const ok = () => { b.textContent = 'Холбоос хуулагдлаа ✓'; };
          if (navigator.share) navigator.share({ title: sv ? sv.title : 'Судалгаа', url: link }).catch(() => {});
          else if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(link).then(ok, () => window.prompt('Холбоосыг хуулна уу', link));
          else window.prompt('Холбоосыг хуулна уу', link);
        });
        row.append(b);
      }
      const a = el('a', 'sv-btn is-ghost', 'Миний оноо'); a.href = '/me#me-points'; row.append(a);
      s.append(row);
      if (x.pts && x.pts.surveyRef) s.append(el('p', 'sv-note', `Таны холбоосоор бөглөсөн хүн бүрт +${x.pts.surveyRef} оноо (нэг судалгаанд ${x.pts.refCap} хүн хүртэл).`));
    });
  }

  function state(title, text, link) {
    $('sv-form').hidden = true; $('sv-progress').hidden = true; $('sv-pts').hidden = true;
    const s = $('sv-state'); s.hidden = false;
    s.replaceChildren(el('h2', null, title), el('p', null, text));
    if (link) { const a = el('a', 'sv-btn', link[0]); a.href = link[1]; s.append(a); }
  }

  function render() {
    document.title = `${sv.title} · Судалгаа`;
    $('sv-title').textContent = sv.title;
    $('sv-kicker').textContent = sv.audience === 'members' ? (sv.anon ? 'Гишүүдийн судалгаа · нэргүй' : 'Гишүүдийн судалгаа') : 'Судалгаа';
    if (sv.desc) { $('sv-desc').textContent = sv.desc; $('sv-desc').hidden = false; }
    const f = $('sv-form'); f.hidden = false;
    const nodes = sv.questions.map((q, i) => {
      const fs = el('fieldset', 'sv-q'); fs.dataset.q = q.id; fs.dataset.type = q.type;
      const lg = el('legend'); lg.append(el('span', 'sv-qn', `${i + 1}.`), document.createTextNode(` ${q.text}`));
      if (q.required) { const r = el('span', 'sv-req', '*'); r.setAttribute('aria-label', 'заавал'); lg.append(r); }
      fs.append(lg);
      const name = `q_${q.id}`;
      if (q.type === 'single' || q.type === 'multi') {
        if (q.type === 'multi') fs.append(el('p', 'sv-hint', 'Хэд хэдийг сонгож болно'));
        const box = el('div', 'sv-opts');
        q.options.forEach((o) => { const l = el('label', 'sv-opt'); const inp = el('input'); inp.type = q.type === 'single' ? 'radio' : 'checkbox'; inp.name = name; inp.value = o; l.append(inp, el('span', null, o)); box.append(l); });
        fs.append(box);
      } else if (q.type === 'scale') {
        const box = el('div', 'sv-scale');
        for (let n = 1; n <= 5; n += 1) { const l = el('label', 'sv-sc'); const inp = el('input'); inp.type = 'radio'; inp.name = name; inp.value = String(n); l.title = SCALE[n - 1]; l.append(inp, el('b', null, String(n)), el('small', null, SCALE[n - 1])); box.append(l); }
        fs.append(box);
      } else {
        const ta = el('textarea'); ta.name = name; ta.rows = 3; ta.maxLength = 1000; ta.placeholder = 'Хариултаа бичнэ үү'; fs.append(ta);
      }
      fs.append(el('p', 'sv-err'));
      return fs;
    });
    const btn = el('button', 'sv-btn', 'Илгээх'); btn.type = 'submit'; btn.id = 'sv-send';
    const note = el('p', 'sv-note', sv.audience === 'members' && sv.anon ? 'Энэ судалгаа нэргүй: хэн бөглөснийг хадгалахгүй.' : sv.audience === 'members' ? 'Таны хариулт таны нэртэй хадгалагдана.' : 'Хувийн мэдээлэл асуухгүй.');
    const msg = el('p', 'sv-msg'); msg.id = 'sv-msg'; msg.setAttribute('role', 'alert');
    f.replaceChildren(...nodes, msg, btn, note);
    f.addEventListener('change', progress); f.addEventListener('input', progress);
    $('sv-progress').hidden = false; progress();
  }

  function value(q) {
    const f = $('sv-form'), name = `q_${q.id}`;
    if (q.type === 'multi') return [...f.querySelectorAll(`[name="${name}"]:checked`)].map((x) => x.value);
    if (q.type === 'text') return f.querySelector(`[name="${name}"]`).value.trim();
    const c = f.querySelector(`[name="${name}"]:checked`); return c ? (q.type === 'scale' ? Number(c.value) : c.value) : null;
  }
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : v != null && v !== '');
  function progress() {
    const n = sv.questions.filter((q) => filled(value(q))).length, all = sv.questions.length;
    $('sv-pbar').style.width = `${Math.round((n / all) * 100)}%`;
    $('sv-ptext').textContent = `${n}/${all} асуулт`;
  }

  async function submit(e) {
    e.preventDefault();
    const answers = {}; let first = null;
    sv.questions.forEach((q) => {
      const v = value(q), fs = document.querySelector(`.sv-q[data-q="${q.id}"]`);
      const bad = q.required && !filled(v);
      fs.classList.toggle('is-bad', bad); fs.querySelector('.sv-err').textContent = bad ? 'Энэ асуултад заавал хариулна уу.' : '';
      if (bad && !first) first = fs;
      if (filled(v)) answers[q.id] = v;
    });
    if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('sv-msg').textContent = 'Заавал хариулах асуултуудыг бөглөнө үү.'; return; }
    if (!Object.keys(answers).length) { $('sv-msg').textContent = 'Дор хаяж нэг асуултад хариулна уу.'; return; }
    const btn = $('sv-send'); btn.disabled = true; $('sv-msg').textContent = '';
    try {
      const r = await fetch('/api/survey', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'respond', id, answers, ref: ref || undefined }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { state('Баярлалаа!', 'Таны хариулт амжилттай илгээгдлээ.'); afterSend(); window.scrollTo(0, 0); return; }
      $('sv-msg').textContent = d.error === 'already' ? 'Та энэ судалгааг өмнө нь бөглөсөн байна.' : d.error === 'closed' ? 'Судалгаа хаагдсан байна.' : d.error === 'login_required' ? 'Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү.' : d.error === 'rate_limited' ? 'Хэт олон илгээлт хийгдлээ. Түр хүлээгээд дахин оролдоно уу.' : 'Илгээж чадсангүй. Дахин оролдоно уу.';
    } catch (er) { $('sv-msg').textContent = 'Сүлжээний алдаа. Дахин оролдоно уу.'; }
    btn.disabled = false;
  }

  if (!/^[a-f0-9]{16}$/.test(id)) { $('sv-title').textContent = 'Судалгаа'; state('Холбоос буруу байна', 'Судалгааны холбоосыг дахин шалгана уу.'); return; }
  fetch(`/api/survey?id=${id}`, { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
    if (status === 401) {
      $('sv-title').textContent = d.title || 'Гишүүдийн судалгаа';
      state('Нэвтэрч бөглөнө', 'Энэ судалгааг зөвхөн нэвтэрсэн гишүүд бөглөнө. Нэвтэрсний дараа энэ хуудас руу буцаж ирнэ.', ['Нэвтрэх', `/login?next=${encodeURIComponent(location.pathname + location.search)}`]);
      return;
    }
    if (status !== 200) { $('sv-title').textContent = 'Судалгаа'; state(d.error === 'closed' ? 'Судалгаа хаагдсан' : 'Судалгаа олдсонгүй', d.error === 'closed' ? 'Энэ судалгааны хариулт авах хугацаа дууссан байна.' : 'Судалгаа устсан эсвэл хараахан нийтлэгдээгүй байна.'); return; }
    sv = d.survey;
    if (d.done) { $('sv-title').textContent = sv.title; state('Та бөглөсөн байна', 'Энэ судалгаанд өмнө нь хариулсан тул дахин бөглөх боломжгүй. Баярлалаа!'); afterSend(true); return; }
    render(); pointsHint();
    if (d.preview) { const p = el('p', 'sv-preview', 'Урьдчилан харах: судалгаа нийтлэгдээгүй тул илгээх боломжгүй.'); $('sv').insertBefore(p, $('sv-form')); $('sv-send').disabled = true; }
    $('sv-form').addEventListener('submit', submit);
  }).catch(() => { state('Холбогдож чадсангүй', 'Интернэт холболтоо шалгаад дахин оролдоно уу.'); });
})();

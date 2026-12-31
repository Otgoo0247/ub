/* me-points.js — /me хуудасны «Миний оноо»: нийт оноо, түвшин, байр, ангиллаар задаргаа, share бүртгүүлэх, түүх (/api/me?points=1). */
(function () {
  'use strict';
  const box = document.getElementById('me-points');
  if (!box) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const int = (n) => Number(n || 0).toLocaleString('en-US');
  const sign = (n) => (n > 0 ? `+${int(n)}` : n < 0 ? `−${int(-n)}` : '0');
  const date = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
  const ERR = {
    bad_url: 'Холбоос буруу байна. Постынхоо холбоосыг (https://…) бүтнээр нь хуулж оруулна уу.',
    note_required: 'Юу гэж бичсэнээ товчхон (10-аас дээш тэмдэгт) оруулна уу.',
    duplicate: 'Энэ холбоосыг та өмнө нь илгээсэн байна.',
    day_limit: 'Өнөөдрийн share илгээх хязгаар дууслаа. Маргааш дахин илгээнэ үү.',
    pending_limit: 'Шалгагдаагүй хүсэлт олон байна. Шалгагдсаны дараа дахин илгээнэ үү.',
    rate_limited: 'Хэт олон удаа оролдлоо. Түр хүлээгээд дахин оролдоно уу.',
  };
  let D = null;

  const ICON = {
    invite: 'M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 8v6M22 11h-6',
    invite2: 'M7 7h4v4H7zM13 13h4v4h-4zM11 9h2a2 2 0 0 1 2 2v2',
    event: 'M4 6.5h16v13H4zM4 10h16M8.5 4v4M15.5 4v4M8 14l2.5 2.5L16 12',
    daily: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
    survey: 'M7 4h10v16H7zM10 8.5h4M10 12h4M10 15.5h2.5',
    surveyRef: 'M7 4h10v16H7zM10 9h4M10 13h4M18 15l3 3-3 3M14 18h7',
    share: 'M8.5 13.5 15.5 17.5M15.5 6.5l-7 4M18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
    opinion: 'M4 5h16v11H9l-5 4zM8 9h8M8 12.5h5',
    profile: 'M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8.1v3h2.5V21',
    bonus: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
    penalty: 'M5 12h14',
  };
  const ic = (cat) => { const s = el('span', `mp-ic is-${cat}`); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[cat] || ICON.bonus}"/></svg>`; return s; };
  const catName = (k) => { const c = (D.cats || []).find((x) => x[0] === k); return c ? c[1] : k; };
  const memberOnly = new Set(['event', 'daily']);
  const visibleCats = () => D.cats.filter(([k]) => D.kind === 'member' || !memberOnly.has(k));

  function load() {
    return fetch('/api/me?points=1', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d || !d.storage) return;
      D = d; render();
    }).catch(() => {});
  }

  function head() {
    const me = D.me, lv = me.level;
    const top = el('div', 'mp-top');
    const tot = el('div', 'mp-total');
    tot.append(el('span', 'mp-lbl', 'Миний оноо'));
    const big = el('p', 'mp-big'); big.append(el('b', null, int(me.pts)), el('span', null, 'оноо')); tot.append(big);
    tot.append(el('p', 'mp-month', me.month ? `Энэ сард ${sign(me.month)} оноо` : 'Энэ сард оноо цуглуулаагүй байна'));
    const side = el('div', 'mp-side');
    const badge = el('span', `mp-level is-${lv.i}`); badge.append(el('small', null, 'Түвшин'), el('b', null, lv.name)); side.append(badge);
    if (me.rank) {
      const r = el('p', 'mp-rank'); r.append(el('b', null, `${me.rank}-р байр`), el('span', null, `${int(me.of)} хүнээс`)); side.append(r);
    }
    top.append(tot, side);

    const prog = el('div', 'mp-prog');
    if (lv.next != null) {
      const pct = Math.max(2, Math.min(100, ((me.pts - lv.at) / (lv.next - lv.at)) * 100));
      const bar = el('div', 'mp-bar'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', String(lv.at)); bar.setAttribute('aria-valuemax', String(lv.next)); bar.setAttribute('aria-valuenow', String(me.pts));
      bar.setAttribute('aria-label', `«${lv.nextName}» түвшин хүртэл`);
      const f = el('i'); f.style.width = `${pct}%`; bar.append(f);
      prog.append(bar, el('p', 'mp-hint', `«${lv.nextName}» түвшинд хүрэхэд ${int(lv.next - me.pts)} оноо дутуу`));
    } else prog.append(el('p', 'mp-hint', 'Та хамгийн дээд түвшинд хүрсэн байна. Баярлалаа!'));
    if (me.rank && me.above) prog.append(el('p', 'mp-hint', `Дээд байрны хүнээс ${int(me.above)} оноогоор дутуу байна`));
    else if (me.rank === 1) prog.append(el('p', 'mp-hint is-lead', 'Та нэгдүгээр байранд байна!'));
    else if (!me.rank) prog.append(el('p', 'mp-hint', 'Доорх аргуудаар оноо цуглуулж эрэмбэд ороорой.'));
    return [top, prog];
  }

  function breakdown() {
    const wrap = el('div', 'mp-sec');
    wrap.append(el('h3', 'mp-h3', 'Оноо юунаас бүрдсэн'));
    const by = D.me.by || {}, n = D.me.n || {};
    const keys = Object.keys(by).filter((k) => by[k]).sort((a, b) => by[b] - by[a]);
    if (!keys.length) { wrap.append(el('p', 'mp-empty', 'Одоогоор оноо алга. Урилгын холбоосоо хуваалцах, судалгаа бөглөх, share хийх зэргээр оноо цуглуулна.')); return wrap; }
    const max = Math.max(...keys.map((k) => Math.abs(by[k])));
    const ul = el('ul', 'mp-by');
    keys.forEach((k) => {
      const li = el('li'); li.append(ic(k));
      const tx = el('div', 'mp-by-tx'); tx.append(el('b', null, catName(k)), el('small', null, `${int(n[k] || 0)} удаа`));
      const bar = el('span', 'mp-by-bar'); const f = el('i'); f.style.width = `${(Math.abs(by[k]) / max) * 100}%`; if (by[k] < 0) f.className = 'is-neg'; bar.append(f); tx.append(bar);
      li.append(tx, el('span', `mp-by-pts${by[k] < 0 ? ' is-neg' : ''}`, sign(by[k])));
      ul.append(li);
    });
    wrap.append(ul);
    return wrap;
  }

  function howTo() {
    const det = el('details', 'mp-how');
    det.append(el('summary', null, 'Оноо хэрхэн цуглуулах вэ?'));
    const ul = el('ul', 'mp-rules');
    visibleCats().filter(([k]) => k !== 'bonus' && k !== 'penalty' && D.rules[k] > 0).forEach(([k, name, desc]) => {
      const li = el('li'); li.append(ic(k));
      const tx = el('div'); tx.append(el('b', null, name), el('small', null, desc));
      li.append(tx, el('span', 'mp-rule-pts', `+${D.rules[k]}`)); ul.append(li);
    });
    det.append(ul);
    const lv = el('p', 'mp-levels');
    lv.textContent = `Түвшин: ${D.levelNames.map((x, i) => `${x} (${int(D.rules.levels[i])}+)`).join(', ')}. Админ мөн тусгай урамшуулал олгож болно.`;
    det.append(lv);
    if (D.rules.refCap) det.append(el('p', 'mp-levels', `Судалгаа бөглүүлсэн оноо нэг судалгаанд ${int(D.rules.refCap)} хүн хүртэл тооцогдоно.`));
    return det;
  }

  function shareForm() {
    const wrap = el('div', 'mp-sec mp-shareform');
    wrap.append(el('h3', 'mp-h3', 'Share-ээ бүртгүүлэх'));
    wrap.append(el('p', 'mp-note', 'Пост хуваалцсаныхаа дараа тэр постынхоо холбоосыг энд илгээнэ. Админ шалгаж баталгаажуулсны дараа оноо орно.'));
    const f = el('form', 'mp-form'); f.noValidate = true;
    const lu = el('label', 'mp-field'); lu.append(el('span', null, 'Постын холбоос'));
    const url = el('input'); url.type = 'url'; url.required = true; url.maxLength = 400; url.placeholder = 'https://www.facebook.com/…'; url.autocomplete = 'off'; lu.append(url);
    const fs = el('fieldset', 'mp-kind'); fs.append(el('legend', null, 'Ямар байдлаар хуваалцсан бэ?'));
    let kind = 'share';
    const opt = (v, label, pts, sub) => {
      const l = el('label', 'mp-opt'); const r = el('input'); r.type = 'radio'; r.name = 'mp-kind'; r.value = v; r.checked = v === kind;
      const t = el('span'); t.append(el('b', null, label), el('small', null, sub)); l.append(r, t, el('em', null, `+${pts}`));
      r.addEventListener('change', () => { kind = v; noteL.hidden = v !== 'opinion'; }); return l;
    };
    fs.append(opt('share', 'Зөвхөн хуваалцсан', D.rules.share, 'Постыг өөрчлөлтгүй share хийсэн'),
      opt('opinion', 'Өөрийн бодлоо бичсэн', D.rules.opinion, 'Хуваалцахдаа өөрийн үзэл бодол, сэтгэгдлээ нэмж бичсэн'));
    const noteL = el('label', 'mp-field'); noteL.hidden = true; noteL.append(el('span', null, 'Юу гэж бичсэн бэ? (товчхон)'));
    const note = el('textarea'); note.rows = 3; note.maxLength = 500; noteL.append(note);
    const msg = el('p', 'mp-msg'); msg.setAttribute('role', 'status');
    const row = el('div', 'mp-row');
    const btn = el('button', 'me-btn is-brand', 'Илгээх'); btn.type = 'submit';
    const left = el('small', 'mp-left', D.todayLeft ? `Өнөөдөр дахиад ${D.todayLeft} удаа илгээх боломжтой` : 'Өнөөдрийн хязгаар дууссан');
    row.append(btn, left);
    f.append(lu, fs, noteL, msg, row);
    btn.disabled = !D.todayLeft;
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); msg.textContent = ''; msg.className = 'mp-msg';
      if (!url.value.trim()) { msg.textContent = 'Постын холбоосоо оруулна уу.'; msg.classList.add('is-err'); url.focus(); return; }
      btn.disabled = true;
      try {
        const r = await fetch('/api/me', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'share_claim', url: url.value.trim(), kind, note: note.value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { msg.textContent = ERR[j.error] || 'Илгээж чадсангүй. Дахин оролдоно уу.'; msg.classList.add('is-err'); btn.disabled = false; return; }
        await load();
        const m2 = box.querySelector('.mp-shareform .mp-msg');
        if (m2) { m2.textContent = j.claim.st === 'ok' ? `Бүртгэгдлээ. +${D.rules[j.claim.kind]} оноо орлоо.` : 'Илгээгдлээ. Админ шалгасны дараа оноо орно.'; m2.classList.add('is-ok'); }
      } catch (err) { msg.textContent = 'Сервертэй холбогдож чадсангүй.'; msg.classList.add('is-err'); btn.disabled = false; }
    });
    wrap.append(f);
    return wrap;
  }

  function claims() {
    const wrap = el('div', 'mp-sec');
    if (!D.claims.length) return null;
    wrap.append(el('h3', 'mp-h3', 'Миний илгээсэн share'));
    const ul = el('ul', 'mp-claims');
    D.claims.forEach((c) => {
      const li = el('li');
      const tx = el('div', 'mp-cl-tx');
      const a = el('a', null, c.url.replace(/^https:\/\/(www\.)?/, '')); a.href = c.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      tx.append(a, el('small', null, `${c.kind === 'opinion' ? 'Өөрийн бодолтой' : 'Share'} · ${date(c.t)}${c.st === 'no' && c.why ? ` · ${c.why}` : ''}`));
      const st = el('span', `mp-st is-${c.st}`, c.st === 'ok' ? `Батлагдсан +${D.rules[c.kind]}` : c.st === 'no' ? 'Татгалзсан' : 'Шалгагдаж буй');
      li.append(tx, st);
      if (c.st === 'pending') {
        const x = el('button', 'mp-cancel', 'Цуцлах'); x.type = 'button'; x.setAttribute('aria-label', `${c.url} хүсэлтийг цуцлах`);
        x.addEventListener('click', async () => {
          x.disabled = true;
          const r = await fetch('/api/me', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'share_cancel', id: c.id }) }).catch(() => null);
          if (r && r.ok) load(); else x.disabled = false;
        });
        li.append(x);
      }
      ul.append(li);
    });
    wrap.append(ul);
    return wrap;
  }

  function history() {
    if (!D.entries.length) return null;
    const det = el('details', 'mp-how mp-hist');
    det.append(el('summary', null, `Онооны түүх (${int(D.entries.length)})`));
    const ul = el('ul', 'mp-ent');
    D.entries.forEach((e) => {
      const li = el('li'); li.append(ic(e.cat));
      const tx = el('div'); tx.append(el('b', null, catName(e.cat)), el('small', null, [e.note, date(e.t)].filter(Boolean).join(' · ')));
      li.append(tx, el('span', `mp-by-pts${e.pts < 0 ? ' is-neg' : ''}`, sign(e.pts))); ul.append(li);
    });
    det.append(ul);
    return det;
  }

  function render() {
    const parts = [...head(), breakdown(), howTo(), shareForm(), claims(), history()].filter(Boolean);
    box.replaceChildren(...parts);
    // Толгой хэсгийн «Оноо», «Түвшин» (me.js)
    const sp = document.getElementById('me-st-pts'), sl = document.getElementById('me-st-lv');
    if (sp) sp.textContent = int(D.me.pts); if (sl) sl.textContent = D.me.level.name;
    const first = box.hidden; box.hidden = false;
    // Дашбоардын «оноо» товчоор ирсэн бол энэ хэсэг рүү гүйлгэнэ
    if (first && location.hash === '#me-points') requestAnimationFrame(() => box.scrollIntoView({ block: 'start' }));
  }

  load();
  window.UBMePoints = { reload: load, get data() { return D; } };
})();

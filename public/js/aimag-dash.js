/*
 * aimag-dash.js — үндсэн дашбоард (index), АДМИН: Улаанбаатар ба 21 аймгийг НЭГ шүүлтүүрээр.
 *   Бүс → Аймаг/нийслэл → Сум (аймаг) эсвэл Дүүрэг → Хороо (Улаанбаатар — одоогийн дашбоардын runtime).
 *   • Сонголтгүй       — Улаанбаатарын бүх хэсэг + «21 аймгийн ахлагчид» (улсаар)
 *   • Улаанбаатар      — Улаанбаатарын хэсгүүд; ахлагчдын хэсэг дүүргээр, дүүргийн сонголт хоёр талдаа синк
 *   • Бусад бүс/аймаг  — Улаанбаатарын хэсэг нуугдаж, ахлагчдын хэсэг тухайн бүс/аймаг/сумаар
 * Гишүүнд энэ бүхэн харагдахгүй (data-for="admin"), /api/leaders ч хаалттай.
 */
(function () {
  'use strict';
  const sec = document.getElementById('ub-aimag');
  if (!sec) return;
  const $ = (id) => document.getElementById(id);
  const root = $('ub'), body = $('ub-aimag-body'), meta = $('ub-aimag-meta');
  const sR = $('ub-nat-region'), sA = $('ub-nat-aimag'), sS = $('ub-nat-soum'), reset = $('ub-nat-reset');
  const title = root.querySelector('.ub-title'), title0 = title ? title.textContent : '';
  const UB = 'Улаанбаатар';
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  let view = null, started = false, rows = [];
  const sel = { region: '', aimag: '', soum: '' };

  const L = () => window.UBLeaders;
  const regionOf = (a) => ((L().AIMAGS.find((x) => x.name === a) || {}).region || '');
  const ubRegion = () => regionOf(UB);
  const isUB = () => sel.aimag === UB || (!sel.aimag && sel.region === ubRegion());
  const national = () => !sel.region && !sel.aimag;
  const dashP = () => (window.dash ? window.dash.params() : {});

  /* ---------- Дээд шүүлтүүрийн сонголтууд ---------- */
  function fillSelects() {
    const cnt = (f) => rows.filter(f).length;
    sR.replaceChildren(new Option(`Бүх бүс${rows.length ? ` (${int(rows.length)})` : ''}`, ''),
      ...L().REGIONS.map((r) => new Option(`${r.name} (${int(cnt((x) => r.aimags.includes(x.aimag)))})`, r.name)));
    sR.value = sel.region;
    sA.replaceChildren(new Option(sel.region ? `Бүх аймаг — ${sel.region}` : 'Бүх аймаг', ''),
      ...L().AIMAGS.filter((a) => !sel.region || a.region === sel.region).slice().sort((a, b) => a.name.localeCompare(b.name, 'mn'))
        .map((a) => new Option(`${a.name} (${int(cnt((x) => x.aimag === a.name))})`, a.name)));
    sA.value = sel.aimag;
    if (sel.aimag && sel.aimag !== UB && view) {
      sS.disabled = false;
      sS.replaceChildren(new Option('Бүх сум', ''), ...view.soumOptions(sel.aimag).map((o) => new Option(`${o.label} (${int(o.n)})`, o.value)));
      sS.value = sel.soum;
    } else { sS.replaceChildren(new Option(sel.aimag ? 'Бүх сум' : 'Эхлээд аймаг сонгоно', '')); sS.disabled = true; }
  }

  /* ---------- Горим: улс / Улаанбаатар / аймаг ---------- */
  function applyMode() {
    const aimagMode = !national() && !isUB();
    const was = root.classList.contains('is-aimag-mode');
    root.classList.toggle('is-aimag-mode', aimagMode);
    sec.classList.toggle('is-ext', true);
    reset.hidden = national();
    if (title) {
      const where = sel.soum ? `${sel.aimag}, ${sel.soum}` : sel.aimag || sel.region;
      title.textContent = aimagMode ? `${where} — ахлагчдын бүртгэл` : title0;
    }
    // Улаанбаатарын газрын зураг нуугдаад гарвал хэмжээг дахин тооцуулна
    if (was && !aimagMode) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  /* Ахлагчдын харагдацад сонголт дамжуулна (Улаанбаатарт дүүргийг runtime-аас авна) */
  function pushToView() {
    if (!view) return;
    const p = dashP();
    if (isUB()) view.select({ region: ubRegion(), aimag: UB, soum: p.district || '' });
    else view.select(sel);
  }

  function setSel(next, from) {
    Object.assign(sel, next);
    if (sel.aimag && sel.aimag !== UB && from !== 'view') sel.region = regionOf(sel.aimag) || sel.region;
    // Улаанбаатараас гарвал дүүрэг/хорооны сонголтыг цэвэрлэнэ
    if (!isUB() && window.dash) { const p = dashP(); if (p.district || p.khoroo) window.dash.setParams({ district: '', khoroo: '' }); }
    fillSelects(); applyMode();
    if (from !== 'view') pushToView();
  }

  sR.addEventListener('change', () => setSel({ region: sR.value, aimag: sR.value === ubRegion() ? UB : '', soum: '' }));
  sA.addEventListener('change', () => setSel({ aimag: sA.value, region: sA.value ? regionOf(sA.value) : sel.region, soum: '' }));
  sS.addEventListener('change', () => setSel({ soum: sS.value }));
  reset.addEventListener('click', () => setSel({ region: '', aimag: '', soum: '' }));

  /* Дүүрэг сонгоход (runtime) Улаанбаатарын горимд шилжиж, ахлагчдыг тухайн дүүргээр харуулна */
  if (window.dash) {
    window.dash.draw('aimag-sync', () => {
      if (!started) return;
      const p = dashP();
      if (p.district && !isUB()) { Object.assign(sel, { region: ubRegion(), aimag: UB, soum: '' }); fillSelects(); applyMode(); }
      if (isUB()) pushToView();
    });
  }

  /* Ахлагчдын харагдац дотор (газрын зураг, эрэмбэ) дарвал дээд шүүлтүүр дагана */
  function onViewSelect(v) {
    if (v.aimag === UB) {
      Object.assign(sel, { region: ubRegion(), aimag: UB, soum: '' }); fillSelects(); applyMode();
      if (window.dash) { const p = dashP(); if ((v.soum || '') !== (p.district || '')) window.dash.setParams({ district: v.soum && v.soum !== '∅' ? v.soum : '', khoroo: '' }); }
      return;
    }
    setSel({ region: v.region, aimag: v.aimag === '?' ? '' : v.aimag, soum: v.soum }, 'view');
  }

  function start() {
    if (started || !window.UBAimagView || !window.UBLeaders) return;
    started = true;
    view = window.UBAimagView.create(body, { quality: false, external: true, onSelect: onViewSelect, onGeo: fillSelects });
    fillSelects(); applyMode();
    fetch('/api/leaders', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      if (status !== 200) { meta.textContent = status === 503 ? 'Хадгалах сан холбогдоогүй байна.' : 'Ачаалж чадсангүй.'; return; }
      if (!d.rows || !d.rows.length) { meta.textContent = 'Бүртгэл оруулаагүй байна — админ хэсгийн «21 аймаг» табаас Excel-ээ оруулна уу.'; return; }
      rows = d.rows;
      meta.textContent = `SDS 1000 ахлагчийн нэгдсэн бүртгэл · ${int(d.rows.length)} ахлагч · ${stamp(d.meta && d.meta.t)}-нд шинэчилсэн. Дээд талын «Бүс», «Аймаг» сонголтоор шүүнэ.`;
      view.set(d);
      fillSelects(); pushToView();
      view.whenGeo(fillSelects);
    }).catch(() => { meta.textContent = 'Сервертэй холбогдож чадсангүй.'; });
  }

  // Зөвхөн админ харагдацад
  document.addEventListener('ub:role', (e) => { if (e.detail && e.detail.role === 'admin') start(); });
  if (document.documentElement.dataset.role === 'admin' && /[?&]as=admin\b/.test(location.search)) start();
})();

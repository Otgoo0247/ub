/*
 * aimag-dash.js — үндсэн дашбоардын (index) «21 аймгийн ахлагчид» хэсэг. ЗӨВХӨН АДМИН харна:
 * session.js админ гэж тогтоосны дараа (ub:role) /api/leaders-ээс уншиж aimag-view.js-ээр зурна.
 */
(function () {
  'use strict';
  const sec = document.getElementById('ub-aimag');
  if (!sec) return;
  const body = document.getElementById('ub-aimag-body'), meta = document.getElementById('ub-aimag-meta');
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  let started = false;

  function start() {
    if (started || !window.UBAimagView || !window.UBLeaders) return;
    started = true;
    const view = window.UBAimagView.create(body, { quality: false });
    fetch('/api/leaders', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      if (status !== 200) { meta.textContent = status === 503 ? 'Хадгалах сан холбогдоогүй байна.' : 'Ачаалж чадсангүй.'; return; }
      if (!d.rows || !d.rows.length) { meta.textContent = 'Бүртгэл оруулаагүй байна — админ хэсгийн «21 аймаг» табаас Excel-ээ оруулна уу.'; return; }
      meta.textContent = `SDS 1000 ахлагчийн нэгдсэн бүртгэл · ${d.rows.length} ахлагч · ${stamp(d.meta && d.meta.t)}-нд шинэчилсэн`;
      view.set(d);
    }).catch(() => { meta.textContent = 'Сервертэй холбогдож чадсангүй.'; });
  }

  // Зөвхөн админ харагдацад ачаална (гишүүнд хэсэг нуугдсан, API ч хаалттай)
  document.addEventListener('ub:role', (e) => { if (e.detail && e.detail.role === 'admin') start(); });
  if (document.documentElement.dataset.role === 'admin' && /[?&]as=admin\b/.test(location.search)) start();
})();

/*
 * irts.js — гишүүний ирц бүртгэл (/irts): үйл ажиллагаа сонгох → байршил → камераар зураг → илгээх.
 * Байршил: админ тохиргоо (off / ask / require) ба арга хэмжээний газар, радиус (geo) — сервер ч дахин шалгана.
 * Зураг дээр огноо, цаг, нэрийг шууд бичнэ. Бүртгэл зөвхөн админд харагдана (/admin → «Ирц»).
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const p2 = (n) => String(n).padStart(2, '0');
  const hm = (iso) => { const d = new Date(iso); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const stampText = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const st = { event: null, photo: null, shotAt: null, stream: null, user: '', data: null, pos: null, locErr: '' };
  const status = $('ir-status');

  /* ---------- Эхлэл ---------- */
  fetch('/api/auth', { credentials: 'same-origin' }).then((r) => r.json()).then((s) => {
    if (!s.member && !s.admin) { location.replace('/login?next=/irts'); return; }
    if (!s.member) {
      status.replaceChildren(document.createTextNode('Ирцийг гишүүд өөрийн кодоор нэвтэрч бүртгүүлнэ. Ирцийн бүртгэлийг '), Object.assign(el('a', null, 'админ хэсгийн «Ирц» табаас'), { href: '/admin#irts' }), document.createTextNode(' харна.'));
      return;
    }
    if (s.member.kind === 'registrant') { location.replace('/me'); return; }
    st.user = s.member.user || '';
    $('ir-who').textContent = st.user;
    load();
  }).catch(() => { status.textContent = 'Сервертэй холбогдож чадсангүй.'; });

  function load() {
    fetch('/api/attendance?mine=1', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status: code, d }) => {
      if (code === 401) { location.replace('/login?next=/irts'); return; }
      if (code === 503) { status.textContent = 'Ирцийн сан (Upstash Redis) холбогдоогүй байна. Админд хандана уу.'; return; }
      if (code !== 200) { status.textContent = 'Мэдээллийг ачаалж чадсангүй. Дахин оролдоно уу.'; return; }
      st.data = d;
      status.hidden = true;
      $('ir-main').hidden = false;
      $('ir-today').textContent = `Өнөөдөр: ${d.today}`;
      renderEvents();
      initLoc();
      check();
    }).catch(() => { status.textContent = 'Сервертэй холбогдож чадсангүй.'; });
  }

  /* ---------- 1. Үйл ажиллагаа ---------- */
  function renderEvents() {
    const box = $('ir-events'); box.replaceChildren();
    const { events, done } = st.data;
    st.event = null;
    events.forEach((e) => {
      const lab = el('label', 'ir-ev');
      const r = el('input'); r.type = 'radio'; r.name = 'ev'; r.value = e.id;
      const tx = el('span');
      tx.append(el('b', null, e.title), el('small', null, e.general ? 'Өдөрт нэг удаа бүртгүүлнэ' : [e.time, e.place].filter(Boolean).join(' · ') || 'Өнөөдрийн үйл ажиллагаа'));
      lab.append(r, tx);
      if (done[e.id]) { r.disabled = true; lab.classList.add('is-done'); lab.append(el('span', 'ir-tag', `✓ ${hm(done[e.id])}`)); }
      else if (!st.event) { r.checked = true; st.event = e.id; }
      r.addEventListener('change', () => { st.event = r.value; paintLoc(); check(); });
      box.append(lab);
    });
    if (!events.length) box.append(el('p', 'ir-hint', 'Үйл ажиллагааны жагсаалт ачаалагдсангүй. Хуудсыг шинэчилнэ үү.'));
    else if (!st.event) box.append(el('p', 'ir-hint', 'Өнөөдрийн бүх үйл ажиллагаанд ирцээ бүртгүүлсэн байна.'));
    else if (events.length === 1) box.append(el('p', 'ir-hint', 'Өнөөдрийн огноотой үйл ажиллагааны зарлал алга тул «Ерөнхий ирц» бүртгэнэ.'));
  }

  /* ---------- 2. Байршил ---------- */
  const curEv = () => (st.data && st.data.events.find((e) => e.id === st.event)) || null;
  const distM = (a, b) => { const R = 6371000, rd = Math.PI / 180, dLa = (b.lat - a.lat) * rd, dLn = (b.lng - a.lng) * rd; const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * rd) * Math.cos(b.lat * rd) * Math.sin(dLn / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); };
  const fmtM = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} км` : `${Math.round(m)} м`);
  const locMode = () => (st.data && st.data.locMode) || 'ask';
  function locState() {
    const ev = curEv(), mode = locMode();
    if (mode === 'off') return { ok: true, need: false };
    const need = !!(ev && ev.geo) || mode === 'require';
    if (!st.pos) return { ok: !need, need };
    if (ev && ev.geo) {
      const d = distM(ev.geo, st.pos), slack = Math.min(st.pos.acc || 0, 150);
      return { ok: d <= ev.geo.r + slack && (st.pos.acc || 0) <= 1500, need, d, r: ev.geo.r };
    }
    return { ok: true, need };
  }
  function paintLoc() {
    if (locMode() === 'off') return;
    const ev = curEv(), s = locState(), box = $('ir-loc');
    $('ir-loc-hint').textContent = ev && ev.geo
      ? `Энэ үйл ажиллагаанд ${ev.place ? `«${ev.place}»-ийн ` : 'тухайн газрын '}${fmtM(ev.geo.r)} дотор байж ирцээ бүртгүүлнэ.`
      : locMode() === 'require' ? 'Ирц бүртгүүлэхэд утасныхаа байршлыг заавал илгээнэ.' : 'Утасныхаа байршлыг илгээвэл ирцийг тухайн газарт бүртгүүлсэн гэж баталгаажна (заавал биш).';
    box.className = 'ir-loc';
    if (st.pos) {
      const acc = `±${fmtM(st.pos.acc || 0)} нарийвчлалтай`;
      if (s.d != null) {
        box.classList.add(s.ok ? 'is-ok' : 'is-bad');
        $('ir-loc-t').textContent = s.ok ? `Тухайн газарт байна · ${fmtM(s.d)}` : `Газраас ${fmtM(s.d)} зайтай байна`;
        $('ir-loc-s').textContent = s.ok ? acc : `${fmtM(s.r)} дотор очиж дахин тодорхойлно уу · ${acc}`;
      } else { box.classList.add('is-ok'); $('ir-loc-t').textContent = 'Байршил тогтоогдлоо'; $('ir-loc-s').textContent = acc; }
      const a = $('ir-locmap'); a.href = `https://www.openstreetmap.org/?mlat=${st.pos.lat}&mlon=${st.pos.lng}#map=17/${st.pos.lat}/${st.pos.lng}`; a.hidden = false;
      $('ir-locbtn').textContent = 'Дахин тодорхойлох'; $('ir-locbtn').classList.remove('is-brand');
    } else if (st.locErr) {
      box.classList.add(s.need ? 'is-bad' : 'is-warn');
      $('ir-loc-t').textContent = st.locErr;
      $('ir-loc-s').textContent = s.need ? 'Байршилгүйгээр энэ ирцийг бүртгэх боломжгүй.' : 'Байршилгүйгээр ч бүртгүүлж болно.';
    }
  }
  function locate() {
    if (!navigator.geolocation) { st.locErr = 'Энэ хөтөч байршил тодорхойлох боломжгүй'; paintLoc(); check(); return; }
    const btn = $('ir-locbtn'); btn.disabled = true; btn.textContent = 'Тодорхойлж байна…';
    $('ir-loc').className = 'ir-loc is-busy'; $('ir-loc-t').textContent = 'Байршил тодорхойлж байна…'; $('ir-loc-s').textContent = 'Хэдэн секунд хүлээнэ үү';
    navigator.geolocation.getCurrentPosition((p) => {
      st.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; st.locErr = '';
      btn.disabled = false; paintLoc(); check();
    }, (e) => {
      st.pos = null;
      st.locErr = e.code === 1 ? 'Байршлын эрх өгөөгүй байна — хөтчийн тохиргооноос зөвшөөрнө үү' : e.code === 3 ? 'Байршил тодорхойлоход хугацаа хэтэрлээ' : 'Байршил тодорхойлж чадсангүй';
      btn.disabled = false; btn.textContent = 'Дахин оролдох'; paintLoc(); check();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  function initLoc() {
    if (locMode() === 'off') { $('ir-s2').hidden = true; $('ir-s3n').textContent = '2'; return; }
    $('ir-s2').hidden = false; $('ir-s3n').textContent = '3';
    paintLoc();
    // Өмнө нь зөвшөөрсөн бол шууд тодорхойлно
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') locate(); }).catch(() => {});
  }
  $('ir-locbtn').addEventListener('click', locate);

  /* ---------- 3. Зураг ---------- */
  const video = $('ir-video'), shot = $('ir-shot'), ph = $('ir-camph');
  function stopCam() { if (st.stream) { st.stream.getTracks().forEach((t) => t.stop()); st.stream = null; } video.hidden = true; }
  function useFileFallback(reason) {
    $('ir-camopen').hidden = true; $('ir-filelbl').hidden = false;
    ph.textContent = reason || 'Доорх товчоор камераа нээж зургаа авна уу.';
  }
  async function openCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { useFileFallback(); return; }
    try {
      st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false });
      video.srcObject = st.stream; video.hidden = false; shot.hidden = true; ph.hidden = true;
      await video.play().catch(() => {});
      $('ir-camopen').hidden = true; $('ir-snap').hidden = false; $('ir-retake').hidden = true;
    } catch (e) {
      stopCam();
      useFileFallback(e && e.name === 'NotAllowedError' ? 'Камерын эрх өгөөгүй байна. Доорх товчоор утасныхаа камераар зураг авч болно.' : 'Камер нээгдсэнгүй. Доорх товчоор утасныхаа камераар зураг авна уу.');
    }
  }
  const LOGO = new Image(); LOGO.src = '/logo.png?v=20261120-1'; // зургийн тэмдэглэгээнд
  /* Эх зургийг 3:4 хэлбэрээр тайрч, 600×800 болгон, доор нь огноо, цаг, нэр бичнэ */
  function compose(src, sw, sh) {
    const W = 600, H = 800, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const r = Math.max(W / sw, H / sh), dw = sw * r, dh = sh * r;
    g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
    const now = new Date();
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, H - 56, W, 56);
    let tx = 16;
    if (LOGO.complete && LOGO.naturalWidth) { g.drawImage(LOGO, 10, H - 52, 48, 48); tx = 68; } // SDS лого
    g.fillStyle = '#fff'; g.font = '600 22px system-ui, -apple-system, Segoe UI, sans-serif'; g.textBaseline = 'middle';
    g.fillText(`${stampText(now)} · ${st.user}`.slice(0, 44), tx, H - 28);
    let q = 0.78, url = c.toDataURL('image/jpeg', q);
    while (url.length > 440000 && q > 0.4) { q -= 0.08; url = c.toDataURL('image/jpeg', q); } // ≈ 330 КБ-аас бага
    st.photo = url; st.shotAt = now.toISOString();
    shot.src = url; shot.hidden = false; ph.hidden = true;
    check();
  }
  function snap() {
    if (!video.videoWidth) return;
    compose(video, video.videoWidth, video.videoHeight);
    stopCam();
    $('ir-snap').hidden = true; $('ir-retake').hidden = false;
  }
  $('ir-camopen').addEventListener('click', openCam);
  $('ir-snap').addEventListener('click', snap);
  $('ir-retake').addEventListener('click', () => { st.photo = null; shot.hidden = true; check(); openCam(); });
  $('ir-file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) { msg('Зөвхөн зураг сонгоно уу.'); return; }
    if (f.lastModified && Date.now() - f.lastModified > 10 * 60000) { msg('Яг одоо камераар авсан зураг байх ёстой. Хуучин зураг ашиглах боломжгүй.'); return; }
    const fr = new FileReader();
    fr.onload = () => { const img = new Image(); img.onload = () => { compose(img, img.naturalWidth, img.naturalHeight); msg(''); }; img.onerror = () => msg('Зургийг уншиж чадсангүй.'); img.src = fr.result; };
    fr.readAsDataURL(f);
  });

  /* ---------- Илгээх ---------- */
  function msg(t) { $('ir-msg').textContent = t || ''; }
  function check() {
    $('ir-s1').classList.toggle('is-ok', !!st.event);
    $('ir-s3').classList.toggle('is-ok', !!st.photo);
    const ls = locState();
    $('ir-s2').classList.toggle('is-ok', !!st.pos && ls.ok);
    $('ir-submit').disabled = !(st.event && st.photo && ls.ok);
  }
  $('ir-submit').addEventListener('click', async () => {
    const btn = $('ir-submit'); btn.disabled = true; btn.textContent = 'Илгээж байна…'; msg('');
    try {
      const r = await fetch('/api/attendance', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'checkin', event: st.event, photo: st.photo, shotAt: st.shotAt, ...(st.pos && locMode() !== 'off' ? { lat: st.pos.lat, lng: st.pos.lng, acc: st.pos.acc } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        $('ir-main').hidden = true; $('ir-done').hidden = false;
        $('ir-done-sub').textContent = `${d.event} · ${hm(d.t)}. Таны ирцийг зураг${st.pos && locMode() !== 'off' ? ', байршлын' : ''} хамт хүлээн авлаа.`;
        st.data.done[st.event] = d.t; window.scrollTo(0, 0);
        btn.textContent = 'Ирц бүртгүүлэх';
        return;
      }
      msg(r.status === 409 ? 'Та энэ үйл ажиллагаанд ирцээ аль хэдийн бүртгүүлсэн байна.'
        : r.status === 401 ? 'Нэвтрэлт дууссан. Дахин нэвтэрнэ үү.'
        : d.error === 'photo_invalid' ? 'Зураг буруу байна. Дахин авна уу.'
        : d.error === 'event' ? 'Энэ үйл ажиллагааны бүртгэл хаагдсан байна. Хуудсыг шинэчилнэ үү.'
        : d.error === 'too_far' ? `Та тухайн газраас ${fmtM(d.dist)} зайтай байна. ${fmtM(d.r)} дотор очиж байршлаа дахин тодорхойлно уу.`
        : d.error === 'location_required' ? 'Байршлаа тодорхойлсны дараа ирцээ бүртгүүлнэ үү.'
        : d.error === 'location_inaccurate' ? `Байршлын нарийвчлал хангалтгүй (±${fmtM(d.acc)}). Гадаа гарч эсвэл GPS-ээ асааж дахин тодорхойлно уу.`
        : 'Илгээж чадсангүй. Дахин оролдоно уу.');
      if (r.status === 409) { st.data.done[st.event] = d.at || new Date().toISOString(); renderEvents(); }
    } catch (e) { msg('Сервертэй холбогдож чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.'); }
    btn.textContent = 'Ирц бүртгүүлэх'; check();
  });
  $('ir-again').addEventListener('click', () => {
    $('ir-done').hidden = true; $('ir-main').hidden = false;
    st.photo = null; shot.hidden = true; ph.hidden = false; ph.textContent = 'Камер нээгдээгүй байна';
    $('ir-camopen').hidden = !$('ir-filelbl').hidden; $('ir-retake').hidden = true;
    renderEvents(); check();
  });
})();

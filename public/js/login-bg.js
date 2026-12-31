/* Нэвтрэх, урилгын хуудасны арын дүрс — «Гурвалжин долгион».
 * Цагаан суурь. Нэвтрэх картын ард SDS логоны гурвалжингаас санаа авсан том, зөөлөн улаан гурвалжин аажмаар амьсгалж,
 * түүнээс нимгэн гурвалжин долгионууд гадагш тарж бүдгэрнэ. Хулганаар гурвалжин бага зэрэг хазайна.
 * Хөдөлгөөн багасгах тохиргоотой төхөөрөмжид нэг удаа зогсонги зурна. Таб далд үед зогсоно.
 * ?ny=1 — шинэ жилийн загвар (салют, «2027», тоолуур). */
(() => {
  const cv = document.querySelector('.lg-bg');
  if (!cv || !cv.getContext) return;
  /* ---------- Шинэ жилийн горим (12/10 – 1/20, Улаанбаатарын цагаар; ?ny=1 / ?ny=0-ээр шалгаж болно) ---------- */
  const nyParam = new URLSearchParams(location.search).get('ny');
  const ubNow = new Date(Date.now() + 8 * 3600000);
  const mon = ubNow.getUTCMonth() + 1, day = ubNow.getUTCDate();
  const season = (mon === 12 && day >= 10) || (mon === 1 && day <= 20);
  const NY = nyParam === '1'; // шинэ жилийн загвар одоо зөвхөн ?ny=1-ээр (автоматаар асахгүй)
  void season;
  if (NY) { runNY(); return; }

  function runNY() {
    const year = mon === 12 ? ubNow.getUTCFullYear() + 1 : ubNow.getUTCFullYear();
    document.documentElement.classList.add('is-ny');
    // Мэндчилгээ — гарчгийн дээр (дэлгэц уншигчид ч уншина)
    const title = document.querySelector('.lg-title');
    if (title && !document.querySelector('.lg-ny')) {
      const g = document.createElement('p'); g.className = 'lg-ny';
      const b = document.createElement('b'); b.textContent = String(year);
      g.append(document.createTextNode('Шинэ оны мэнд хүргэе! '), b);
      const pill = document.querySelector('.lg-intro .lg-pill');
      (pill || title).before(g);
      // Шинэ он хүртэлх тоолуур (Улаанбаатарын цагаар шөнө дунд)
      const target = Date.UTC(year, 0, 1) - 8 * 3600000;
      if (target > Date.now() && target - Date.now() < 40 * 86400000) {
        const cd = document.createElement('div'); cd.className = 'lg-cd'; cd.setAttribute('role', 'timer');
        const lab = document.createElement('span'); lab.className = 'lg-cd-l'; lab.textContent = 'Шинэ он хүртэл';
        const cells = [['өдөр'], ['цаг'], ['мин'], ['сек']].map(([u]) => { const c = document.createElement('span'); c.className = 'lg-cd-c'; const b2 = document.createElement('b'); const sm = document.createElement('small'); sm.textContent = u; c.append(b2, sm); return { c, b: b2 }; });
        cd.append(lab, ...cells.map((x) => x.c));
        g.after(cd);
        const tick = () => {
          const ms = target - Date.now();
          if (ms <= 0) {
            cd.className = 'lg-cd is-done'; cd.replaceChildren(Object.assign(document.createElement('b'), { textContent: `${year} он гарлаа! Шинэ оны мэнд хүргэе!` }));
            window.dispatchEvent(new Event('ub:newyear')); return;
          }
          const sec = Math.floor(ms / 1000), v = [Math.floor(sec / 86400), Math.floor(sec / 3600) % 24, Math.floor(sec / 60) % 60, sec % 60];
          cells.forEach((x, i) => { x.b.textContent = i ? String(v[i]).padStart(2, '0') : String(v[i]); });
          cells[0].c.hidden = v[0] === 0; // сүүлийн өдөр «0 өдөр» харуулахгүй
          cd.setAttribute('aria-label', `Шинэ он хүртэл ${v[0]} өдөр ${v[1]} цаг ${v[2]} минут`);
          setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
        };
        tick();
      }
    }
    const ctx = cv.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Цагаан суурь: тод улаан, алт — цагаан дээр харагдахуйц гүн өнгө
    const GOLD = [222, 160, 30], RED = [227, 38, 44], ROSE = [240, 96, 120], DEEP = [190, 120, 16], WHITE = [255, 255, 255], SNOW = [168, 184, 212];
    const COLORS = [GOLD, RED, ROSE, DEEP, RED];
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, nextFw = 0;
    let stars = [], snow = [], sparks = [], rockets = [], bulbs = [], tris = [], mouseSparks = [], flashes = [];
    let num = [], numBox = null, nextBoom = 0, party = 0; const mouse = { x: -1e4, y: -1e4 };
    let seed = 20270101;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    function build() {
      seed = 20270101;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const area = W * H;
      stars = []; // энгийн загвар: гялбаагүй
      void Array.from({ length: 0 }, () => ({ x: rnd() * W, y: rnd() * H * 0.75, r: 0.4 + rnd() * 1.2, ph: rnd() * 6.28, sp: 0.6 + rnd() * 1.8 }));
      snow = Array.from({ length: 0 }, () => { const z = rnd(); return { x: rnd() * W, y: rnd() * H, z, r: 0.8 + z * 1.6, vy: 14 + z * 46, sw: 10 + rnd() * 26, ph: rnd() * 6.28 }; });
      // Гирлянд энгийн загварт ашиглахгүй (bulbs хоосон)
      bulbs = [];
      const spans = 0, sag = Math.min(70, H * 0.08);
      for (let s = 0; s < spans; s += 1) {
        const x0 = (W / spans) * s, x1 = (W / spans) * (s + 1);
        const n = Math.max(6, Math.round((x1 - x0) / 46));
        for (let i = 0; i <= n; i += 1) {
          const u = i / n, x = x0 + (x1 - x0) * u, y = 6 + sag * 4 * u * (1 - u);
          bulbs.push({ x, y, c: [RED, GOLD, ROSE, [46, 140, 90]][(i + s) % 4], ph: rnd() * 6.28, sp: 1.2 + rnd() * 1.6, span: s, u });
        }
      }
      tris = Array.from({ length: 0 }, () => { const z = 0.3 + rnd() * 0.7; return { x: rnd() * W, y: rnd() * H, z, s: 12 + z * 60, a: rnd() * 6.28, va: (rnd() - 0.5) * 0.25, vy: 5 + z * 9 }; });
      sparks = []; rockets = []; mouseSparks = []; flashes = [];
      buildNum();
    }

    /* «2027» — бөөмсөөс бүтсэн тоо. Гарчгийн доор (зай байвал), эс бөгөөс дээр; жижиг дэлгэцэнд гарахгүй. */
    function placeNum() {
      if (W < 820) return null;
      const intro = document.querySelector('.lg-intro'); if (!intro) return null;
      const r = intro.getBoundingClientRect(), w = Math.min(r.width, 560);
      const below = H - r.bottom - 28, above = r.top - 84;
      if (below >= 120) { const h = Math.min(below - 8, 210); return { x: r.left, y: r.bottom + 22, w, h }; }
      if (above >= 120) { const h = Math.min(above - 10, 210); return { x: r.left, y: r.top - h - 14, w, h }; }
      return null;
    }
    /* «2027» — нимгэн хүрээтэй, бүдэг өнгөтэй том тоо; дээгүүр нь зөөлөн гэрэл аажмаар гулсана. */
    let numT = null, numAt = 0;
    function buildNum() {
      num = []; numT = null; numBox = placeNum(); if (!numBox) return;
      const { w, h } = numBox, fam = getComputedStyle(document.body).fontFamily || 'sans-serif', txt = String(year);
      let fs = h * 1.12; ctx.font = `900 ${fs}px ${fam}`;
      const mw = ctx.measureText(txt).width; if (mw > w) fs *= w / mw;
      const font = `900 ${fs}px ${fam}`; ctx.font = font;
      numT = { txt, font, x: numBox.x, y: numBox.y + h / 2 + fs * 0.04, w: ctx.measureText(txt).width, fs };
      num = [1]; numAt = performance.now();
    }
    function boomNum() {
      if (!numT) { burst(W * 0.15, H * 0.2); burst(W * 0.85, H * 0.2); return; }
      for (let k = 0; k < 4; k += 1) burst(numT.x + numT.w * (0.12 + k * 0.25), numT.y - numT.fs * 0.1);
    }
    function drawNum(t) {
      if (!numT) return;
      const { txt, font, x, w, fs } = numT;
      const k = Math.min(1, (performance.now() - numAt) / 1400), ease = 1 - Math.pow(1 - k, 3);
      const y = numT.y + (1 - ease) * 18;
      ctx.save(); ctx.globalAlpha = ease; ctx.font = font; ctx.textBaseline = 'middle';
      const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, rgba(RED, 1)); g.addColorStop(1, rgba(GOLD, 1));
      ctx.globalAlpha = ease * 0.07; ctx.fillStyle = g; ctx.fillText(txt, x, y);
      ctx.globalAlpha = ease * 0.6; ctx.lineWidth = Math.max(1.2, fs / 140); ctx.strokeStyle = g; ctx.strokeText(txt, x, y);
      // гулсах гэрэл
      const sx = x + (((t * 0.12) % 1.5) - 0.25) * w, band = w * 0.22;
      const sh = ctx.createLinearGradient(sx - band, 0, sx + band, 0);
      sh.addColorStop(0, rgba(GOLD, 0)); sh.addColorStop(0.5, rgba(GOLD, 0.55)); sh.addColorStop(1, rgba(GOLD, 0));
      ctx.globalAlpha = ease; ctx.fillStyle = sh; ctx.fillText(txt, x, y);
      ctx.restore();
    }

    function burst(x, y) {
      const c = COLORS[Math.floor(rnd() * COLORS.length)], c2 = rnd() < 0.5 ? GOLD : RED;
      const big = Math.min(1, Math.max(W, H) / 1400), n = 70 + Math.floor(rnd() * 50), pow = (230 + rnd() * 140) * (0.6 + 0.4 * big);
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.12, v = pow * (0.55 + rnd() * 0.45);
        sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 1.6 + rnd() * 1.1, c: rnd() < 0.78 ? c : c2, w: 1.6 + rnd() * 1.4 });
      }
      flashes.push({ x, y, life: 0, c });
      if (sparks.length > 1800) sparks.splice(0, sparks.length - 1800);
    }
    function launch(tx, ty) {
      const x = tx != null ? tx : W * (rnd() < 0.5 ? 0.06 + rnd() * 0.14 : 0.8 + rnd() * 0.14);
      const y = ty != null ? ty : H * (0.1 + rnd() * 0.18);
      rockets.push({ x, y: H + 10, ty: y, vy: -(Math.sqrt(2 * 260 * (H + 10 - y))), c: GOLD });
    }

    function tri(x, y, s, a) {
      ctx.beginPath();
      for (let k = 0; k < 3; k += 1) { const q = a + k * (Math.PI * 2 / 3) - Math.PI / 2; const px = x + Math.cos(q) * s, py = y + Math.sin(q) * s; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.closePath();
    }

    function draw(now, dt) {
      const t = now / 1000;
      // Шөнийн тэнгэр
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#FFFFFF'); sky.addColorStop(0.6, '#FFFCFA'); sky.addColorStop(1, '#FFF3F0');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      // Зөөлөн туяа (улаан, алт)
      [[0.86, 0.85, 0.50, RED, 0.07], [0.08, 0.98, 0.40, GOLD, 0.08]].forEach(([cx, cy, r, c, a], i) => {
        const x = (cx + Math.sin(t * 0.04 + i) * 0.05) * W, y = (cy + Math.cos(t * 0.05 + i) * 0.04) * H, R = r * Math.max(W, H);
        const g = ctx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
      // Одод
      // Алтан гялбаа (4 салаа од)
      for (const s of stars) {
        const k = Math.max(0, Math.sin(t * s.sp + s.ph)); if (k < 0.05) continue;
        const r = (1.5 + s.r * 2.6) * k; ctx.fillStyle = rgba(s.r > 1 ? GOLD : RED, 0.55 * k);
        ctx.beginPath(); ctx.moveTo(s.x, s.y - r); ctx.quadraticCurveTo(s.x, s.y, s.x + r, s.y); ctx.quadraticCurveTo(s.x, s.y, s.x, s.y + r); ctx.quadraticCurveTo(s.x, s.y, s.x - r, s.y); ctx.quadraticCurveTo(s.x, s.y, s.x, s.y - r); ctx.fill();
      }
      // Алтан шугаман гурвалжин (логоны хээ)
      ctx.lineWidth = 1;
      for (const p of tris) {
        p.y -= p.vy * dt; p.a += p.va * dt; if (p.y < -p.s * 2) { p.y = H + p.s * 2; p.x = rnd() * W; }
        tri(p.x, p.y, p.s, p.a); ctx.strokeStyle = rgba(p.z > 0.65 ? RED : GOLD, 0.18 + 0.25 * p.z); ctx.stroke();
      }
      drawNum(t);
      // Пуужин, салют (цагаан дээр энгийн давхарлалт)
      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i]; const py = r.y;
        r.vy += 260 * dt; r.y += r.vy * dt;
        ctx.strokeStyle = rgba(DEEP, 0.85); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(r.x, py + 10); ctx.lineTo(r.x, r.y); ctx.stroke();
        if (r.vy >= 0 || r.y <= r.ty) { burst(r.x, r.y); rockets.splice(i, 1); }
      }
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.life += dt; if (s.life > s.max) { sparks.splice(i, 1); continue; }
        s.px = s.x; s.py = s.y;
        const drag = Math.pow(0.34, dt); s.vx *= drag; s.vy = s.vy * drag + 60 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        const k = 1 - s.life / s.max, tw = s.life > s.max * 0.55 ? (0.5 + 0.5 * Math.sin(s.life * 40 + i)) : 1;
        ctx.strokeStyle = rgba(s.c, Math.min(1, k * 1.2) * tw); ctx.lineWidth = s.w;
        ctx.beginPath(); ctx.moveTo(s.px - (s.x - s.px) * 2, s.py - (s.y - s.py) * 2); ctx.lineTo(s.x, s.y); ctx.stroke();
        ctx.fillStyle = rgba(s.c, 0.9 * k * tw); ctx.beginPath(); ctx.arc(s.x, s.y, s.w * 0.9, 0, 6.28); ctx.fill();
      }
      for (let i = flashes.length - 1; i >= 0; i -= 1) {
        const f = flashes[i]; f.life += dt; if (f.life > 0.35) { flashes.splice(i, 1); continue; }
        const k = 1 - f.life / 0.35, R = 90 * (0.4 + f.life * 2);
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R); g.addColorStop(0, rgba(f.c, 0.22 * k)); g.addColorStop(1, rgba(f.c, 0));
        ctx.fillStyle = g; ctx.fillRect(f.x - R, f.y - R, R * 2, R * 2);
      }
      // Хулганы оч
      for (let i = mouseSparks.length - 1; i >= 0; i -= 1) {
        const m = mouseSparks[i]; m.life += dt; if (m.life > 0.8) { mouseSparks.splice(i, 1); continue; }
        m.x += m.vx * dt; m.y += m.vy * dt; m.vy += 40 * dt;
        const k = 1 - m.life / 0.8; ctx.fillStyle = rgba(GOLD, k); ctx.beginPath(); ctx.arc(m.x, m.y, 1.4 * k + 0.4, 0, 6.28); ctx.fill();
      }
      // Цас: жижиг нь цэг, том нь 6 салаат цасан ширхэг
      for (const f of snow) {
        f.y += f.vy * dt; if (f.y > H + 10) { f.y = -10; f.x = rnd() * W; }
        const x = f.x + Math.sin(t * 0.6 + f.ph) * f.sw, a = 0.35 + f.z * 0.5;
        if (true) { ctx.fillStyle = rgba(SNOW, a); ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.28); ctx.fill(); continue; }
        const R = f.r * 2.2, rot = t * 0.3 + f.ph; ctx.strokeStyle = rgba(SNOW, a); ctx.lineWidth = 1.1; ctx.beginPath();
        for (let k = 0; k < 6; k += 1) { const q = rot + k * Math.PI / 3, cx = Math.cos(q), cy = Math.sin(q); ctx.moveTo(x, f.y); ctx.lineTo(x + cx * R, f.y + cy * R); const bx = x + cx * R * 0.55, by = f.y + cy * R * 0.55, q1 = q + 0.7, q2 = q - 0.7; ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(q1) * R * 0.32, by + Math.sin(q1) * R * 0.32); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(q2) * R * 0.32, by + Math.sin(q2) * R * 0.32); }
        ctx.stroke();
      }
      // Гирлянд
      ctx.strokeStyle = 'rgba(110,70,50,0.28)'; ctx.lineWidth = 1.2;
      let prev = null;
      ctx.beginPath();
      for (const b of bulbs) { if (prev && prev.span === b.span) ctx.lineTo(b.x, b.y); else ctx.moveTo(b.x, b.y); prev = b; }
      ctx.stroke();
      for (const b of bulbs) {
        const on = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * b.sp + b.ph));
        const g = ctx.createRadialGradient(b.x, b.y + 7, 0, b.x, b.y + 7, 16); g.addColorStop(0, rgba(b.c, 0.32 * on)); g.addColorStop(1, rgba(b.c, 0));
        ctx.fillStyle = g; ctx.fillRect(b.x - 16, b.y - 9, 32, 32);
        ctx.fillStyle = rgba(b.c, 0.65 + 0.35 * on); ctx.beginPath(); ctx.ellipse(b.x, b.y + 7, 3.4, 4.8, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = 'rgba(110,70,50,0.45)'; ctx.fillRect(b.x - 2, b.y + 1, 4, 3);
      }
    }

    function frame(now) {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      // тоо өөрөө дэлбэрэхгүй (энгийн) — зөвхөн хулгана, шинэ он гарах мөчид
      if (party && now < party && rnd() < 0.08) launch();
      // салют зөвхөн шинэ он гарах мөчид (party)
      draw(now, dt);
      raf = requestAnimationFrame(frame);
    }
    function start() {
      cancelAnimationFrame(raf); last = 0;
      if (still.matches) { // хөдөлгөөнгүй: нэг зураг, хэдэн салют «хөлдсөн» байдлаар
        numAt = -1e6;
        for (let k = 0; k < 30; k += 1) draw(1000 + k * 16, 0.016);
        return;
      }
      raf = requestAnimationFrame(frame);
    }
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); start(); }, 120); }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else start(); });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; }
      if (true) return; // энгийн загвар: хулганы очгүй
      mouseSparks.push({ x: e.clientX, y: e.clientY, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.8) * 30, life: 0 });
    }, { passive: true });
    // Хоосон газар дарвал тэр цэгт салют
    window.addEventListener('pointerdown', (e) => {
      if (still.matches || e.target.closest('.lg-card, a, button, input, select, textarea, label')) return;
      burst(e.clientX, e.clientY);
    });
    document.addEventListener('pointerleave', () => { mouse.x = -1e4; mouse.y = -1e4; });
    // Шинэ он гармагц 25 секунд салют, тоо дэлбэрнэ
    window.addEventListener('ub:newyear', () => { party = performance.now() + 25000; boomNum(); });
    if (still.addEventListener) still.addEventListener('change', start);
    build(); start();
    // Вэб фонт ачаалсны дараа тоог дахин бүтээнэ (өөр фонтоор зурагдахаас сэргийлнэ)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { buildNum(); });
    requestAnimationFrame(() => cv.classList.add('is-on'));
  }

  /* ---------- «Гурвалжин долгион» ---------- */
  const ctx = cv.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, dpr = 1, raf = 0, C = { x: 0, y: 0 }, S = 0, t0 = performance.now();
  const m = { x: 0, y: 0, tx: 0, ty: 0 };
  const RIPPLES = 6;

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const card = document.querySelector('.lg-card');
    const r = card ? card.getBoundingClientRect() : null;
    if (W >= 900 && r && r.width) { C = { x: r.left + r.width / 2, y: r.top + r.height / 2 + 20 }; S = Math.max(W, H) * 0.36; }
    else { C = { x: W * 0.72, y: H * 0.16 }; S = Math.max(W, H) * 0.32; }
  }
  // Булан нь мөлгөр гурвалжин (оройгоороо дээш)
  function tri(cx, cy, s, rot, round) {
    const pts = [0, 1, 2].map((k) => { const a = rot - Math.PI / 2 + k * (Math.PI * 2 / 3); return [cx + Math.cos(a) * s, cy + Math.sin(a) * s]; });
    ctx.beginPath();
    for (let k = 0; k < 3; k += 1) {
      const p0 = pts[(k + 2) % 3], p1 = pts[k], p2 = pts[(k + 1) % 3];
      const ax = p1[0] + (p0[0] - p1[0]) * round, ay = p1[1] + (p0[1] - p1[1]) * round;
      const bx = p1[0] + (p2[0] - p1[0]) * round, by = p1[1] + (p2[1] - p1[1]) * round;
      if (k === 0) ctx.moveTo(ax, ay); else ctx.lineTo(ax, ay);
      ctx.quadraticCurveTo(p1[0], p1[1], bx, by);
    }
    ctx.closePath();
  }
  function draw(t) {
    m.x += (m.tx - m.x) * 0.05; m.y += (m.ty - m.y) * 0.05;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    // зөөлөн ягаан туяа
    const wash = ctx.createRadialGradient(C.x, C.y, 0, C.x, C.y, S * 1.9);
    wash.addColorStop(0, 'rgba(227,38,44,0.07)'); wash.addColorStop(0.5, 'rgba(255,138,143,0.04)'); wash.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);
    const rot = Math.sin(t * 0.18) * 0.06 + m.x * 0.08, br = 1 + Math.sin(t * 0.5) * 0.015;
    const cx = C.x + m.x * 14, cy = C.y + m.y * 10;
    // долгион
    for (let i = 0; i < RIPPLES; i += 1) {
      const p = ((t * 0.05) + i / RIPPLES) % 1, sc = 1.05 + p * 1.15, a = Math.pow(1 - p, 2) * 0.28;
      tri(cx, cy, S * sc, rot * (1 - p * 0.4), 0.06);
      ctx.lineWidth = 1.2; ctx.strokeStyle = `rgba(227,38,44,${a})`; ctx.stroke();
    }
    // гол гурвалжин
    tri(cx, cy, S * br, rot, 0.08);
    const g = ctx.createLinearGradient(cx - S, cy - S, cx + S, cy + S);
    g.addColorStop(0, 'rgba(227,38,44,0.16)'); g.addColorStop(0.6, 'rgba(255,120,128,0.08)'); g.addColorStop(1, 'rgba(255,190,170,0.05)');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(227,38,44,0.22)'; ctx.stroke();
    // жижиг тод гурвалжин — логоны өргөлт
    tri(cx - S * 0.62, cy - S * 0.55, Math.max(7, S * 0.035), rot * 2, 0.15);
    ctx.fillStyle = 'rgba(227,38,44,0.85)'; ctx.fill();
  }
  function frame(now) { draw((now - t0) / 1000); raf = requestAnimationFrame(frame); }
  function start() { cancelAnimationFrame(raf); if (still.matches) { draw(4); return; } raf = requestAnimationFrame(frame); }
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { layout(); start(); }, 120); }, { passive: true });
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { m.tx = e.clientX / W - 0.5; m.ty = e.clientY / H - 0.5; } }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else start(); });
  if (still.addEventListener) still.addEventListener('change', start);
  layout(); start();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layout(); if (still.matches) start(); });
  requestAnimationFrame(() => cv.classList.add('is-on'));
})();

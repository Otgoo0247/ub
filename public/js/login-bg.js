/* Нэвтрэх, урилгын хуудасны арын хөдөлгөөнт дүрс — «Улаан туяа»; 12/10–1/20 хооронд «Шинэ жил» (цагаан суурь дээр салют, цас, гирлянд).
 * Зөөлөн цайвар дэвсгэр дээр SDS-ийн улаан өнгийн том, бүдэг туяа (aurora) аажмаар хөвнө.
 * Түүн дээгүүр логоны гурвалжингаас санаа авсан шилэн гурвалжингууд дээш хөвж, удаан эргэнэ.
 * Нарийн цэгэн тор хулганы ойролцоо улаавтар гэрэлтэнэ; гурвалжингууд хулганаар бага зэрэг шилжинэ (parallax).
 * Хөдөлгөөн багасгах тохиргоотой төхөөрөмжид нэг удаа зогсонги зурна. Таб далд үед зогсоно. */
(() => {
  const cv = document.querySelector('.lg-bg');
  if (!cv || !cv.getContext) return;
  /* ---------- Шинэ жилийн горим (12/10 – 1/20, Улаанбаатарын цагаар; ?ny=1 / ?ny=0-ээр шалгаж болно) ---------- */
  const nyParam = new URLSearchParams(location.search).get('ny');
  const ubNow = new Date(Date.now() + 8 * 3600000);
  const mon = ubNow.getUTCMonth() + 1, day = ubNow.getUTCDate();
  const season = (mon === 12 && day >= 10) || (mon === 1 && day <= 20);
  const NY = nyParam === '1' || (nyParam !== '0' && season);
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
    }
    const ctx = cv.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Цагаан суурь: тод улаан, алт — цагаан дээр харагдахуйц гүн өнгө
    const GOLD = [222, 160, 30], RED = [227, 38, 44], ROSE = [240, 96, 120], DEEP = [190, 120, 16], WHITE = [255, 255, 255], SNOW = [168, 184, 212];
    const COLORS = [GOLD, RED, ROSE, DEEP, RED];
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, nextFw = 0;
    let stars = [], snow = [], sparks = [], rockets = [], bulbs = [], tris = [], mouseSparks = [], flashes = [];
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
      stars = Array.from({ length: Math.round(Math.min(60, area / 30000)) }, () => ({ x: rnd() * W, y: rnd() * H * 0.75, r: 0.4 + rnd() * 1.2, ph: rnd() * 6.28, sp: 0.6 + rnd() * 1.8 }));
      snow = Array.from({ length: Math.round(Math.min(170, area / 9500)) }, () => { const z = rnd(); return { x: rnd() * W, y: rnd() * H, z, r: 0.8 + z * z * 3.2, vy: 14 + z * 46, sw: 10 + rnd() * 26, ph: rnd() * 6.28 }; });
      // Гирлянд: дээд захаар 2–3 унжсан утас
      bulbs = [];
      const spans = W < 700 ? 2 : 3, sag = Math.min(70, H * 0.08);
      for (let s = 0; s < spans; s += 1) {
        const x0 = (W / spans) * s, x1 = (W / spans) * (s + 1);
        const n = Math.max(6, Math.round((x1 - x0) / 46));
        for (let i = 0; i <= n; i += 1) {
          const u = i / n, x = x0 + (x1 - x0) * u, y = 6 + sag * 4 * u * (1 - u);
          bulbs.push({ x, y, c: [RED, GOLD, ROSE, [46, 140, 90]][(i + s) % 4], ph: rnd() * 6.28, sp: 1.2 + rnd() * 1.6, span: s, u });
        }
      }
      tris = Array.from({ length: W < 700 ? 5 : 9 }, () => { const z = 0.3 + rnd() * 0.7; return { x: rnd() * W, y: rnd() * H, z, s: 12 + z * 60, a: rnd() * 6.28, va: (rnd() - 0.5) * 0.25, vy: 5 + z * 9 }; });
      sparks = []; rockets = []; mouseSparks = []; flashes = [];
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
      const x = tx != null ? tx : W * (0.12 + rnd() * 0.76);
      const y = ty != null ? ty : H * (0.12 + rnd() * 0.3);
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
      [[0.84, 0.80, 0.50, RED, 0.10], [0.12, 0.96, 0.42, GOLD, 0.12], [0.55, 0.06, 0.36, ROSE, 0.06]].forEach(([cx, cy, r, c, a], i) => {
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
        if (f.r < 2.4) { ctx.fillStyle = rgba(SNOW, a); ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.28); ctx.fill(); continue; }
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
      if (now > nextFw) { launch(); if (rnd() < 0.35) setTimeout(() => launch(), 260); nextFw = now + (W < 700 ? 2600 + rnd() * 2000 : 1300 + rnd() * 1700); } // утсан дээр цөөн салют
      draw(now, dt);
      raf = requestAnimationFrame(frame);
    }
    function start() {
      cancelAnimationFrame(raf); last = 0;
      if (still.matches) { // хөдөлгөөнгүй: нэг зураг, хэдэн салют «хөлдсөн» байдлаар
        burst(W * 0.25, H * 0.25); burst(W * 0.72, H * 0.18);
        for (let k = 0; k < 30; k += 1) draw(1000 + k * 16, 0.016);
        return;
      }
      raf = requestAnimationFrame(frame);
    }
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); start(); }, 120); }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else start(); });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || still.matches || mouseSparks.length > 80) return;
      mouseSparks.push({ x: e.clientX, y: e.clientY, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.8) * 30, life: 0 });
    }, { passive: true });
    // Хоосон газар дарвал тэр цэгт салют
    window.addEventListener('pointerdown', (e) => {
      if (still.matches || e.target.closest('.lg-card, a, button, input, select, textarea, label')) return;
      burst(e.clientX, e.clientY);
    });
    if (still.addEventListener) still.addEventListener('change', start);
    build(); launch(W * 0.7, H * 0.2); start();
    requestAnimationFrame(() => cv.classList.add('is-on'));
  }

  const ctx = cv.getContext('2d');
  const darkMq = window.matchMedia('(prefers-color-scheme: dark)'), still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, dpr = 1, dark = false, raf = 0, t0 = performance.now();
  let blobs = [], tris = [], dots = null, GAP = 28;
  const mouse = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, px: 0, py: 0 };

  // Тогтмол санамсаргүй тоо — хуудас бүрт ижил хээ
  let seed = 20261230;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const PAL = {
    light: { base: '#FBF6F5', blobs: [[227, 38, 44, 0.20], [246, 120, 132, 0.20], [255, 186, 150, 0.18], [190, 24, 32, 0.10]], dot: 'rgba(120,60,62,0.13)', glass: [255, 255, 255], line: 0.34 },
    dark: { base: '#161012', blobs: [[227, 38, 44, 0.26], [160, 30, 60, 0.22], [255, 120, 90, 0.10], [120, 16, 24, 0.24]], dot: 'rgba(255,220,220,0.07)', glass: [255, 255, 255], line: 0.4 },
  };
  const P = () => (dark ? PAL.dark : PAL.light);

  function build() {
    seed = 20261230;
    dark = darkMq.matches;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const big = Math.max(W, H);
    // Туяа: голдуу баруун (картын ард) ба доод талд — зүүн талын гарчиг уншигдахуйц үлдэнэ
    blobs = [
      { cx: 0.78, cy: 0.30, ax: 0.10, ay: 0.12, sp: 0.050, r: 0.52, c: 0 },
      { cx: 0.62, cy: 0.88, ax: 0.16, ay: 0.08, sp: 0.037, r: 0.48, c: 1 },
      { cx: 0.10, cy: 0.95, ax: 0.10, ay: 0.06, sp: 0.043, r: 0.42, c: 2 },
      { cx: 0.98, cy: 0.70, ax: 0.06, ay: 0.14, sp: 0.031, r: 0.40, c: 3 },
      { cx: 0.20, cy: 0.02, ax: 0.12, ay: 0.05, sp: 0.027, r: 0.30, c: 1 },
    ].map((b) => ({ ...b, ph: rnd() * Math.PI * 2, R: b.r * big }));
    // Шилэн гурвалжингууд: гүн (z) их байх тусам том, тод, хулганаар илүү шилжинэ
    const n = Math.round(Math.min(22, Math.max(10, (W * H) / 80000)));
    tris = [];
    for (let i = 0; i < n; i += 1) {
      const z = 0.25 + rnd() * 0.75;
      tris.push({ x: rnd() * W, y: rnd() * H, z, s: 14 + z * z * 120, a: rnd() * Math.PI * 2, va: (rnd() - 0.5) * 0.18, vy: 6 + z * 14, red: rnd() < 0.42, outline: rnd() < 0.3, ph: rnd() * 6.28 });
    }
    // Цэгэн тор — нэг удаа тусдаа зурагт
    GAP = W < 700 ? 24 : 28;
    dots = document.createElement('canvas');
    dots.width = cv.width; dots.height = cv.height;
    const d = dots.getContext('2d'); d.setTransform(dpr, 0, 0, dpr, 0, 0); d.fillStyle = P().dot;
    for (let y = GAP / 2; y < H; y += GAP) for (let x = GAP / 2; x < W; x += GAP) { d.beginPath(); d.arc(x, y, 1, 0, Math.PI * 2); d.fill(); }
  }

  function tri(x, y, s, a) {
    ctx.beginPath();
    for (let k = 0; k < 3; k += 1) {
      const q = a + k * (Math.PI * 2 / 3) - Math.PI / 2;
      const px = x + Math.cos(q) * s, py = y + Math.sin(q) * s;
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }

  let last = 0;
  function frame(now) {
    const t = (now - t0) / 1000, dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
    const pal = P();
    mouse.x += (mouse.tx - mouse.x) * 0.08; mouse.y += (mouse.ty - mouse.y) * 0.08;
    const hasM = mouse.tx > -1e3;
    mouse.px += ((hasM ? (mouse.tx / W - 0.5) : 0) - mouse.px) * 0.05; mouse.py += ((hasM ? (mouse.ty / H - 0.5) : 0) - mouse.py) * 0.05;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = pal.base; ctx.fillRect(0, 0, W, H);
    // Туяа
    for (const b of blobs) {
      const x = (b.cx + Math.sin(t * b.sp + b.ph) * b.ax) * W, y = (b.cy + Math.cos(t * b.sp * 1.3 + b.ph) * b.ay) * H;
      const [r, g, bl, al] = pal.blobs[b.c];
      const gr = ctx.createRadialGradient(x, y, 0, x, y, b.R);
      gr.addColorStop(0, `rgba(${r},${g},${bl},${al})`); gr.addColorStop(0.55, `rgba(${r},${g},${bl},${al * 0.35})`); gr.addColorStop(1, `rgba(${r},${g},${bl},0)`);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    }
    // Цэгэн тор + хулганы гэрэл
    ctx.drawImage(dots, 0, 0, W, H);
    if (hasM) {
      const R = 170, x0 = Math.floor((mouse.x - R) / GAP), x1 = Math.ceil((mouse.x + R) / GAP), y0 = Math.floor((mouse.y - R) / GAP), y1 = Math.ceil((mouse.y + R) / GAP);
      for (let gy = y0; gy <= y1; gy += 1) for (let gx = x0; gx <= x1; gx += 1) {
        const x = gx * GAP + GAP / 2, y = gy * GAP + GAP / 2, dd = Math.hypot(x - mouse.x, y - mouse.y);
        if (dd > R) continue;
        const k = (1 - dd / R) ** 2;
        ctx.fillStyle = `rgba(227,38,44,${0.55 * k})`; ctx.beginPath(); ctx.arc(x, y, 1 + 1.4 * k, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Шилэн гурвалжингууд
    for (const p of tris) {
      p.y -= p.vy * dt; p.a += p.va * dt;
      if (p.y < -p.s * 1.5) { p.y = H + p.s * 1.5; p.x = rnd() * W; }
      const x = p.x + Math.sin(t * 0.3 + p.ph) * 12 * p.z - mouse.px * 40 * p.z, y = p.y - mouse.py * 30 * p.z;
      const s = p.s;
      if (p.outline) {
        tri(x, y, s, p.a);
        ctx.lineWidth = 1 + p.z * 0.6; ctx.strokeStyle = `rgba(227,38,44,${pal.line * (0.45 + p.z * 0.55)})`; ctx.stroke();
        continue;
      }
      tri(x, y, s, p.a);
      const g = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
      if (p.red) { g.addColorStop(0, `rgba(227,38,44,${0.10 + 0.11 * p.z})`); g.addColorStop(1, 'rgba(227,38,44,0.02)'); }
      else { const [r, gg, bb] = pal.glass; g.addColorStop(0, `rgba(${r},${gg},${bb},${dark ? 0.09 : 0.55 + 0.3 * p.z})`); g.addColorStop(1, `rgba(${r},${gg},${bb},${dark ? 0.01 : 0.05})`); }
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = p.red ? `rgba(227,38,44,${0.18 + 0.2 * p.z})` : (dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.9)'); ctx.stroke();
    }
    if (!still.matches) raf = requestAnimationFrame(frame);
  }

  function start() { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(frame); }
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); start(); }, 120); }, { passive: true });
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mouse.tx = e.clientX; mouse.ty = e.clientY; } }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse.tx = -1e4; mouse.ty = -1e4; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else start(); });
  if (darkMq.addEventListener) { darkMq.addEventListener('change', () => { build(); start(); }); still.addEventListener('change', start); }
  build(); start();
  requestAnimationFrame(() => cv.classList.add('is-on'));
})();

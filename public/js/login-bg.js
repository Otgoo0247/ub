/* Нэвтрэх хуудасны арын хөдөлгөөнт дүрс.
 * SDS логоны гурвалжингаас санаа авсан: аажмаар «амьсгалах» гурвалжин торон гадаргуу,
 * түүгээр гулсах улаан долгион, хулганы ойролцоох гурвалжингууд улаавтар гэрэлтэнэ,
 * мөн логон дахь шиг нимгэн улаан шугаман гурвалжингууд удаан эргэнэ.
 * Хөдөлгөөн багасгах тохиргоотой төхөөрөмжид нэг удаа зогсонги зурна. Таб далд үед зогсоно. */
(() => {
  const cv = document.querySelector('.lg-bg');
  if (!cv || !cv.getContext) return;
  const ctx = cv.getContext('2d');
  const RED = [227, 38, 44];
  const darkMq = window.matchMedia('(prefers-color-scheme: dark)'), still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, dpr = 1, S = 90, cols = 0, rows = 0, pts = [], tris = [], shapes = [], dark = false, raf = 0, t0 = performance.now();
  const mouse = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4 };

  // Тогтмол санамсаргүй тоо — хуудас бүрт ижил хээ
  let seed = 20261230;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  function theme() {
    const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(document.body).backgroundColor || '');
    dark = m ? (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) < 128 : darkMq.matches;
  }

  function build() {
    seed = 20261230;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = Math.max(64, Math.min(120, W / 17));
    const rh = S * 0.866; // тэгш талт гурвалжны өндөр
    cols = Math.ceil(W / S) + 3; rows = Math.ceil(H / rh) + 3;
    pts = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const off = r % 2 ? S / 2 : 0;
        pts.push({ bx: (c - 1) * S + off + (rnd() - 0.5) * S * 0.42, by: (r - 1) * rh + (rnd() - 0.5) * rh * 0.42,
          ax: S * (0.06 + rnd() * 0.08), ay: S * (0.06 + rnd() * 0.08), sp: 0.18 + rnd() * 0.22, ph: rnd() * Math.PI * 2, x: 0, y: 0, z: 0 });
      }
    }
    tris = [];
    const id = (r, c) => r * cols + c;
    for (let r = 0; r < rows - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        if (r % 2 === 0) { tris.push([id(r, c), id(r, c + 1), id(r + 1, c)], [id(r, c + 1), id(r + 1, c + 1), id(r + 1, c)]); }
        else { tris.push([id(r, c), id(r + 1, c + 1), id(r + 1, c)], [id(r, c), id(r, c + 1), id(r + 1, c + 1)]); }
      }
    }
    // Логоны нимгэн шугаман гурвалжингууд
    const big = Math.max(W, H);
    shapes = [
      { x: W * 0.03, y: H * 0.06, r: big * 0.15, a: 0.3, sp: 0.035, w: 1.4, o: 0.38 },
      { x: W * 0.9, y: H * 0.82, r: big * 0.22, a: 2.1, sp: -0.025, w: 1.2, o: 0.3 },
      { x: W * 0.62, y: H * 0.1, r: big * 0.07, a: 4.0, sp: 0.06, w: 1.6, o: 0.45 },
      { x: W * 0.3, y: H * 0.92, r: big * 0.09, a: 1.0, sp: -0.05, w: 1.2, o: 0.32 },
    ];
    theme();
  }

  // Гадаргуугийн «өндөр» — хоёр удаан долгионы нийлбэр
  const height = (x, y, t) => Math.sin(x / 260 + t * 0.35) * Math.cos(y / 210 - t * 0.27) + 0.6 * Math.sin((x + y) / 380 - t * 0.22);
  const LX = -0.45, LY = -0.6, LZ = 0.66; // гэрлийн чиглэл (зүүн дээрээс)

  function frame(now) {
    const t = (now - t0) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.08; mouse.y += (mouse.ty - mouse.y) * 0.08;
    ctx.clearRect(0, 0, W, H);
    for (const p of pts) {
      p.x = p.bx + Math.sin(t * p.sp + p.ph) * p.ax;
      p.y = p.by + Math.cos(t * p.sp * 0.9 + p.ph) * p.ay;
      p.z = height(p.x, p.y, t) * S * 0.55;
    }
    // Улаан долгион: зүүн доод булангаас баруун дээш гулсана
    const diag = W + H, crest = ((t * 70) % (diag + 900)) - 450;
    const ink = dark ? 255 : 20, base = dark ? 0.018 : 0.014, span = dark ? 0.07 : 0.075;
    ctx.lineJoin = 'round'; ctx.lineWidth = 1;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.75)';
    for (const tr of tris) {
      const a = pts[tr[0]], b = pts[tr[1]], c = pts[tr[2]];
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const lit = Math.max(0, (nx * LX + ny * LY + nz * LZ) / nl); // 0..1
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
      const d = Math.abs(cx + (H - cy) - crest), wave = d < 260 ? (1 - d / 260) ** 2 : 0;
      const md = Math.hypot(cx - mouse.x, cy - mouse.y), glow = md < 240 ? (1 - md / 240) ** 2 : 0;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.closePath();
      ctx.fillStyle = `rgba(${ink},${ink},${ink + (dark ? 0 : 4)},${base + span * (1 - lit)})`;
      ctx.fill();
      const red = wave * 0.12 + glow * 0.16;
      if (red > 0.004) { ctx.fillStyle = `rgba(${RED[0]},${RED[1]},${RED[2]},${red})`; ctx.fill(); }
      ctx.stroke();
    }
    // Логоны шугаман гурвалжингууд
    for (const s of shapes) {
      const ang = s.a + t * s.sp, bob = Math.sin(t * 0.4 + s.a) * 10;
      ctx.beginPath();
      for (let k = 0; k < 3; k += 1) {
        const q = ang + k * (Math.PI * 2 / 3);
        const x = s.x + Math.cos(q) * s.r, y = s.y + bob + Math.sin(q) * s.r;
        if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.lineWidth = s.w; ctx.strokeStyle = `rgba(${RED[0]},${RED[1]},${RED[2]},${dark ? s.o * 0.8 : s.o})`; ctx.stroke();
    }
    if (!still.matches) raf = requestAnimationFrame(frame);
  }

  function start() { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); start(); }, 120); }, { passive: true });
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mouse.tx = e.clientX; mouse.ty = e.clientY; } }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse.tx = -1e4; mouse.ty = -1e4; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else start(); });
  const onScheme = () => { theme(); start(); };
  if (darkMq.addEventListener) { darkMq.addEventListener('change', onScheme); still.addEventListener('change', start); }
  build(); start();
  requestAnimationFrame(() => cv.classList.add('is-on'));
})();

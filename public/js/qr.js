/* qr.js — QR код (js/vendor/qrcode.js, MIT, Kazuhiko Arase) → SVG элемент эсвэл PNG файл. CSP-д нийцүүлж inline style ашиглахгүй.
 *   UBQR.svg(text, { margin }) → <svg>
 *   UBQR.png(text, px) → Promise<Blob>
 */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function matrix(text) {
    const q = window.qrcode(0, 'M'); q.addData(String(text)); q.make();
    const n = q.getModuleCount(); return { n, dark: (r, c) => q.isDark(r, c) };
  }
  function svg(text, o = {}) {
    const { n, dark } = matrix(text), m = o.margin == null ? 3 : o.margin, s = n + m * 2;
    let d = '';
    for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (dark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    const el = document.createElementNS(NS, 'svg');
    el.setAttribute('viewBox', `0 0 ${s} ${s}`); el.setAttribute('class', 'ub-qr'); el.setAttribute('shape-rendering', 'crispEdges');
    el.setAttribute('role', 'img'); el.setAttribute('aria-label', o.label || 'QR код');
    const bg = document.createElementNS(NS, 'rect'); bg.setAttribute('width', String(s)); bg.setAttribute('height', String(s)); bg.setAttribute('fill', '#fff');
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#141824');
    el.append(bg, p); return el;
  }
  function png(text, px = 720, caption) {
    const { n, dark } = matrix(text), m = 4, cell = Math.floor(px / (n + m * 2)), size = cell * (n + m * 2), capH = caption ? Math.round(cell * 5) : 0;
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size + capH;
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#141824';
    for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (dark(r, c)) ctx.fillRect((c + m) * cell, (r + m) * cell, cell, cell);
    if (caption) { ctx.font = `700 ${Math.round(cell * 2.2)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(caption, size / 2, size + capH * 0.45); }
    return new Promise((res) => cv.toBlob(res, 'image/png'));
  }
  window.UBQR = { svg, png };
})();

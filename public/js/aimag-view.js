/*
 * aimag-view.js — «SDS 1000 ахлагч» 21 аймаг + Улаанбаатарын харагдац (админ). Хоёр газар ашиглана:
 *   • үндсэн дашбоард (index, админ) — js/aimag-dash.js
 *   • админ хуудасны «21 аймаг» таб — js/admin-aimag.js (Excel оруулах)
 * Сонголт: Бүс → Аймаг → Сум/дүүрэг (шатлалтай). Газрын зураг, эрэмбэ, хүснэгт сонголтоор доош задарна.
 *
 * const v = UBAimagView.create(rootEl, { quality: true|false }); v.set({ meta, rows });
 */
(function () {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const TARGET = 1000;
  const PAGE = 200;
  const NOSOUM = '∅';
  const UNK = '?';

  /* ---------- Tooltip (нэг ширхэг, бүх харагдацад) ---------- */
  let tip = null;
  function showTip(e, lines) {
    if (!tip) { tip = el('div', 'ag-tip'); tip.setAttribute('role', 'tooltip'); document.body.append(tip); }
    tip.replaceChildren(...lines.map((l, i) => el(i ? 'div' : 'b', null, l)));
    tip.hidden = false;
    const x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14), y = Math.min(window.innerHeight - tip.offsetHeight - 8, e.clientY + 14);
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  const hideTip = () => { if (tip) tip.hidden = true; };
  function hover(node, lines) {
    node.addEventListener('mousemove', (e) => showTip(e, lines()));
    node.addEventListener('mouseleave', hideTip);
    node.addEventListener('focus', () => { const r = node.getBoundingClientRect(); showTip({ clientX: r.right, clientY: r.top }, lines()); });
    node.addEventListener('blur', hideTip);
  }

  /* ---------- Хил: data/mn_admin.topo.json — 7 бүс, 21 аймаг + нийслэл, 330 сум + 9 дүүрэг ----------
   * ҮСХ; НҮБ-ын OCHA HDX COD-AB v01 (CC BY-IGO). Бүсчлэл: УИХ-ын 2024 оны 64-р тогтоол. mapshaper-ээр 5% хялбаршуулсан. */
  const GEO = { region: null, aimag: null, soum: null, failed: false, p: null };
  function loadGeo() {
    if (!GEO.p) {
      GEO.p = fetch('/data/mn_admin.topo.json?v=20261217', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((topo) => {
          const f = (k) => window.topojson.feature(topo, topo.objects[k]);
          GEO.region = f('region'); GEO.aimag = f('aimag'); GEO.soum = f('soum');
          GEO.soumsOf = new Map();
          GEO.soum.features.forEach((x) => { const a = x.properties.aimag; if (!GEO.soumsOf.has(a)) GEO.soumsOf.set(a, []); GEO.soumsOf.get(a).push(x); });
        }).catch(() => { GEO.failed = true; });
    }
    return GEO.p;
  }
  const geoReady = () => !!(GEO.aimag && window.d3 && window.d3.geoPath);
  /* Сумын нэрийг хилийн өгөгдлийн нэртэй тааруулна: яг адил → эхлэл → 2 хүртэл үсгийн зөрүү */
  const sq = (x) => String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/[\s\-–—_.,()]/g, '');
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      let prev = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j += 1) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return d[b.length];
  }
  function canonSoum(aimag, soum) {
    const list = GEO.soumsOf && GEO.soumsOf.get(aimag);
    if (!list || !soum) return null;
    const q = sq(soum);
    const names = list.map((x) => x.properties.name);
    return names.find((n) => sq(n) === q)
      || (q.length >= 4 && names.find((n) => sq(n).startsWith(q) || q.startsWith(sq(n))))
      || (q.length >= 6 && names.find((n) => lev(sq(n), q) <= 2)) || null;
  }
  /* Жижиг нэгжийн нэрийг мөргөлдөхөөс сэргийлж шилжүүлэх цэг [уртраг, өргөрөг] */
  const LABEL_AT = { 'Төв': [105.45, 46.95], 'Сэлэнгэ': [107.6, 49.3], 'Булган': [102.85, 48.45], 'Хэнтий': [110.3, 47.6] };
  const SMALL = new Set(['Улаанбаатар', 'Орхон', 'Дархан-Уул', 'Говьсүмбэр']);
  const SMALL_DX = { 'Улаанбаатар': [10, 5, 'start'], 'Орхон': [-10, 5, 'end'], 'Дархан-Уул': [-6, -9, 'end'], 'Говьсүмбэр': [10, 5, 'start'] };

  /* Газрын зургийн загвар. tile-тэй загварт проекц Web Mercator болж суурь зурагтай яг давхцана.
     Tile-ийг хэрэглэгчийн хөтөч шууд Esri / CARTO-оос ачаална (CSP img-src-д зөвшөөрөгдсөн). */
  const MAP_STYLES = [
    { id: 'sat', name: 'Хиймэл дагуул', maxZ: 17, url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
      credit: 'Суурь зураг: © Esri — World Imagery (Esri, Maxar, Earthstar Geographics, GIS User Community).' },
    { id: 'relief', name: 'Гадарга', maxZ: 13, url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${y}/${x}`,
      credit: 'Суурь зураг: © Esri — World Shaded Relief.' },
    { id: 'dark', name: 'Шөнийн', maxZ: 18, url: (z, x, y, r) => `https://${'abcd'[(x + y) % 4]}.basemaps.cartocdn.com/dark_nolabels/${z}/${x}/${y}${r ? '@2x' : ''}.png`,
      credit: 'Суурь зураг: © CARTO, © OpenStreetMap-ийн хувь нэмэр оруулагчид.' },
    { id: 'plain', name: 'Энгийн' },
    { id: 'bubble', name: 'Бөмбөлөг' },
  ];
  const tilesAllowed = () => !(window.UB_CONFIG && window.UB_CONFIG.basemap === false);
  const STYLE_KEY = 'ub.agmap.style.v1';
  let mapStyle = (() => { try { return localStorage.getItem(STYLE_KEY) || 'sat'; } catch (e) { return 'sat'; } })();
  function styleDef() {
    let s = MAP_STYLES.find((x) => x.id === mapStyle) || MAP_STYLES[0];
    if (s.url && !tilesAllowed()) s = MAP_STYLES.find((x) => x.id === 'plain');
    return s;
  }
  /* d3.geoMercator (rotate 0) → Web Mercator tile-ууд: дэлгэцийн [0,W]×[0,H]-ийг хамрах tile бүрийн байрлал */
  function tilesFor(proj, W, H, S) {
    const k = proj.scale() * 2 * Math.PI, [tx, ty] = proj.translate();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const z = Math.max(1, Math.min(S.maxZ, Math.ceil(Math.log2((k * dpr) / 256) - 0.15)));
    const n = 2 ** z, ts = k / n, x0 = tx - k / 2, y0 = ty - k / 2;
    const out = [];
    for (let y = Math.max(0, Math.floor(-y0 / ts)); y <= Math.min(n - 1, Math.floor((H - y0) / ts)); y += 1) {
      for (let x = Math.max(0, Math.floor(-x0 / ts)); x <= Math.min(n - 1, Math.floor((W - x0) / ts)); x += 1) {
        out.push({ url: S.url(z, x, y, dpr > 1), x: x0 + x * ts, y: y0 + y * ts, s: ts });
      }
    }
    return out;
  }

  function summarize(rows) {
    const f = rows.filter((r) => r.gender === 'Эмэгтэй').length, m = rows.filter((r) => r.gender === 'Эрэгтэй').length;
    const ages = rows.map((r) => r.age).filter((a) => a != null);
    const ank = rows.filter((r) => r.anket != null);
    return { n: rows.length, f, m, g0: rows.length - f - m, avgAge: ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null, ages: ages.length,
      phone: rows.filter((r) => r.phone).length, fb: rows.filter((r) => r.fb).length, fbName: rows.filter((r) => !r.fb && r.fbName).length,
      ig: rows.filter((r) => r.ig).length, ank: ank.length, ankFull: ank.filter((r) => r.anket >= 100).length };
  }

  function create(root, opts) {
    const o = opts || {};
    const L = window.UBLeaders;
    const AIM = L.AIMAGS, REG = L.REGIONS;
    const regionOf = (aimag) => (AIM.find((a) => a.name === aimag) || {}).region || '';
    const st = { data: null, region: '', aimag: '', soum: '', q: '', gender: '', limit: PAGE };
    const all = () => (st.data && st.data.rows) || [];
    const soumKey = (r) => r.soumC || r.soum || NOSOUM;
    /* Хил ачаалагдсан бол сумын нэрийг жигдэлнэ (r.soumC) */
    function canonAll() { if (!GEO.soumsOf) return; all().forEach((r) => { if (r.aimag && r.soum && r.soumC === undefined) r.soumC = canonSoum(r.aimag, r.soum) || null; }); }
    const soumLabel = (k, aimag) => (k === NOSOUM ? `${aimag === 'Улаанбаатар' ? 'Дүүрэг' : 'Сум'} тодорхойгүй` : k);
    const unitWord = (aimag) => (aimag === 'Улаанбаатар' ? 'дүүрэг' : 'сум');

    /* Сонголтод тохирох мөрүүд */
    function scope(level) {
      return all().filter((r) => {
        if (st.region && regionOf(r.aimag) !== st.region) return false;
        if (level === 'region') return true;
        if (st.aimag && (st.aimag === UNK ? r.aimag : r.aimag !== st.aimag)) return false;
        if (level === 'aimag') return true;
        if (st.soum && soumKey(r) !== st.soum) return false;
        return true;
      });
    }
    const where = () => (st.soum ? `${st.aimag} · ${soumLabel(st.soum, st.aimag)}` : st.aimag ? (st.aimag === UNK ? 'Аймаг тодорхойгүй' : st.aimag) : st.region || 'Бүх аймаг');
    function setSel(next) {
      Object.assign(st, next, { limit: PAGE }); hideTip();
      if (o.onSelect) o.onSelect({ region: st.region, aimag: st.aimag, soum: st.soum }); // гаднын (дашбоардын) шүүлтүүрийг шинэчилнэ
      const y = window.scrollY; render(); window.scrollTo(0, y);
    }
    /* Сонгосон аймгийн сум/дүүргүүд (хилээс + өгөгдлөөс), ахлагчийн тоотой */
    function soumOptions(aimag) {
      const m = new Map(((GEO.soumsOf && GEO.soumsOf.get(aimag)) || []).map((x) => [x.properties.name, 0]));
      all().filter((r) => r.aimag === aimag).forEach((r) => { const k = soumKey(r); m.set(k, (m.get(k) || 0) + 1); });
      return [...m.entries()].sort((a, b) => (a[0] === NOSOUM) - (b[0] === NOSOUM) || a[0].localeCompare(b[0], 'mn')).map(([k, n]) => ({ value: k, label: soumLabel(k, aimag), n }));
    }

    function card(title, sub, cls) {
      const c = el('section', `ub-card ag-card${cls ? ` ${cls}` : ''}`);
      const h = el('div', 'ag-cardhead'); h.append(el('h3', 'ag-h3', title)); if (sub) h.append(el('p', 'ag-sub', sub));
      c.append(h); return c;
    }

    /* ---------- Сонголтын мөр: Бүс → Аймаг → Сум ---------- */
    function filters() {
      const bar = el('div', 'ag-filters'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Аймгийн шүүлтүүр');
      const mk = (label, cls) => { const l = el('label', `ub-field${cls ? ` ${cls}` : ''}`); l.append(el('span', null, label)); const s = el('select', 'dash-select'); l.append(s); bar.append(l); return s; };
      const cnt = (f) => all().filter(f).length;
      // Бүс
      const sr = mk('Бүс');
      sr.append(new Option(`Бүх бүс (${int(all().length)})`, ''));
      REG.forEach((r) => sr.append(new Option(`${r.name} (${int(cnt((x) => r.aimags.includes(x.aimag)))})`, r.name)));
      sr.value = st.region;
      sr.addEventListener('change', () => setSel({ region: sr.value, aimag: '', soum: '' }));
      // Аймаг
      const sa = mk('Аймаг / нийслэл');
      sa.append(new Option(st.region ? `Бүх аймаг — ${st.region}` : 'Бүх аймаг', ''));
      AIM.filter((a) => !st.region || a.region === st.region).slice().sort((a, b) => a.name.localeCompare(b.name, 'mn'))
        .forEach((a) => { const n = cnt((x) => x.aimag === a.name); const op = new Option(`${a.name} (${int(n)})`, a.name); sa.append(op); });
      if (!st.region && all().some((r) => !r.aimag)) sa.append(new Option(`Аймаг тодорхойгүй (${int(cnt((x) => !x.aimag))})`, UNK));
      sa.value = st.aimag;
      sa.addEventListener('change', () => setSel({ aimag: sa.value, region: sa.value && sa.value !== UNK ? regionOf(sa.value) : st.region, soum: '' }));
      // Сум / дүүрэг
      const ss = mk(st.aimag === 'Улаанбаатар' ? 'Дүүрэг' : 'Сум / дүүрэг');
      if (!st.aimag || st.aimag === UNK) { ss.append(new Option('Эхлээд аймаг сонгоно', '')); ss.disabled = true; } else {
        ss.append(new Option(`Бүх ${unitWord(st.aimag)}`, ''));
        const m = new Map(); all().filter((r) => r.aimag === st.aimag).forEach((r) => m.set(soumKey(r), (m.get(soumKey(r)) || 0) + 1));
        [...m.entries()].sort((a, b) => (a[0] === NOSOUM) - (b[0] === NOSOUM) || a[0].localeCompare(b[0], 'mn'))
          .forEach(([k, n]) => ss.append(new Option(`${soumLabel(k, st.aimag)} (${int(n)})`, k)));
        ss.value = st.soum;
      }
      ss.addEventListener('change', () => setSel({ soum: ss.value }));
      if (st.region || st.aimag || st.soum) {
        const rb = el('button', 'ub-reset', 'Шүүлтүүр цэвэрлэх'); rb.type = 'button'; rb.addEventListener('click', () => setSel({ region: '', aimag: '', soum: '' })); bar.append(rb);
      }
      // Бүсийн товч чипүүд (хурдан сонголт)
      const chips = el('div', 'ag-chips'); chips.setAttribute('aria-label', 'Бүсээр хурдан сонгох');
      REG.forEach((r) => {
        const b = el('button', `ag-chip${st.region === r.name ? ' is-on' : ''}`); b.type = 'button'; b.setAttribute('aria-pressed', String(st.region === r.name));
        b.append(document.createTextNode(r.name), el('b', null, int(cnt((x) => r.aimags.includes(x.aimag)))));
        b.addEventListener('click', () => setSel({ region: st.region === r.name ? '' : r.name, aimag: '', soum: '' }));
        chips.append(b);
      });
      const wrap = el('div', 'ag-filterwrap'); wrap.append(bar, chips);
      return wrap;
    }

    function kpis() {
      const rows = scope(), s = summarize(rows), tot = all().length;
      const box = el('div', 'adm-kpis ag-kpis');
      const k = (label, value, unit, note, brand, bar) => {
        const d = el('div', `adm-kpi${brand ? ' is-brand' : ''}`);
        d.append(el('span', 'adm-kpi-l', label), el('b', 'adm-kpi-v', value), el('span', 'adm-kpi-u', unit));
        if (bar != null) { const t = el('span', 'ag-prog'); const i = el('i'); i.style.width = `${Math.min(100, bar)}%`; t.append(i); d.append(t); }
        if (note) d.append(el('span', 'ag-kpi-note', note));
        return d;
      };
      const filtered = st.region || st.aimag || st.soum;
      let cover;
      if (st.aimag && st.aimag !== UNK) {
        const n = new Set(scope('aimag').filter((r) => r.soum).map(soumKey)).size;
        const total = (GEO.soumsOf && GEO.soumsOf.get(st.aimag) || []).length;
        cover = k(`Хамарсан ${unitWord(st.aimag)}`, int(n), total ? `/ ${total}` : unitWord(st.aimag), `${st.aimag} — ахлагчтай ${unitWord(st.aimag)}`);
      } else {
        const pool = AIM.filter((a) => a.name !== 'Улаанбаатар' && (!st.region || a.region === st.region));
        const n = pool.filter((a) => all().some((r) => r.aimag === a.name)).length;
        cover = k('Хамарсан аймаг', String(n), `/ ${pool.length || 0}`, st.region === 'Улаанбаатар' ? 'Нийслэл' : `${st.region || 'Улсын хэмжээнд'}`);
      }
      box.append(
        filtered ? k(`Ахлагч — ${where()}`, int(s.n), 'хүн', `Нийт ${int(tot)}-ийн ${pct(s.n, tot)}%`, true, pct(s.n, tot))
          : k('Бүртгэгдсэн ахлагч', int(s.n), `/ ${int(TARGET)}`, `Зорилтын ${pct(s.n, TARGET)}%`, true, pct(s.n, TARGET)),
        cover,
        k('Эмэгтэй', s.f + s.m ? `${pct(s.f, s.f + s.m)}%` : '—', '', `${int(s.f)} эмэгтэй · ${int(s.m)} эрэгтэй`),
        k('Дундаж нас', s.avgAge == null ? '—' : s.avgAge.toFixed(1), 'нас', `${int(s.ages)} хүний насаар`),
        k('Facebook холбоостой', s.n ? `${pct(s.fb, s.n)}%` : '—', '', `${int(s.fb)} холбоос · ${int(s.ig)} Instagram`),
        k('Утасны дугаартай', s.n ? `${pct(s.phone, s.n)}%` : '—', '', `${int(s.n - s.phone)} хүнд утас алга`),
      );
      return box;
    }

    /* Хавтан газрын зураг: 21 аймаг + УБ; сонгоогүй бүсийн аймаг бүдгэрнэ */
    function tileMap() {
      if (geoReady()) return geoMap();
      if (!GEO.failed && window.d3 && window.topojson) loadGeo().then(() => { if (GEO.aimag && st.data) { canonAll(); render(); if (o.onGeo) o.onGeo(); } });
      const c = card('Аймгаар — газрын зураг', 'Схемчилсэн байрлал. Аймаг дээр дарж сонгоно.', 'ag-mapcard');
      const counts = new Map(AIM.map((a) => [a.name, all().filter((r) => r.aimag === a.name)]));
      const max = Math.max(1, ...[...counts.values()].map((v) => v.length));
      const grid = el('div', 'ag-tiles'); grid.setAttribute('role', 'list');
      AIM.forEach((a) => {
        const v = counts.get(a.name), n = v.length;
        const dim = (st.region && a.region !== st.region) || (st.aimag && st.aimag !== a.name);
        const t = el('button', `ag-tile${n ? '' : ' is-zero'}${st.aimag === a.name ? ' is-sel' : ''}${dim ? ' is-dim' : ''}`);
        t.type = 'button'; t.setAttribute('role', 'listitem');
        t.style.gridColumn = String(a.col + 1); t.style.gridRow = String(a.row + 1);
        if (n) { const x = 14 + Math.round(86 * Math.sqrt(n / max)); t.style.setProperty('--ag-fill', `${x}%`); if (x >= 58) t.classList.add('is-dark'); }
        t.append(el('span', 'ag-tile-n', a.short), el('b', 'ag-tile-v', n ? int(n) : '—'));
        t.setAttribute('aria-label', `${a.name} (${a.region}): ${n} ахлагч`);
        t.setAttribute('aria-pressed', String(st.aimag === a.name));
        hover(t, () => { const s = summarize(v); return [a.name, a.region, `${int(n)} ахлагч · ${pct(n, all().length)}%`, n ? `Эмэгтэй ${pct(s.f, s.f + s.m)}% · дундаж нас ${s.avgAge == null ? '—' : s.avgAge.toFixed(1)}` : 'Бүртгэл алга']; });
        t.addEventListener('click', () => (st.aimag === a.name ? setSel({ aimag: '', soum: '' }) : setSel({ aimag: a.name, region: a.region, soum: '' })));
        grid.append(t);
      });
      const leg = el('div', 'ag-legend');
      leg.append(el('span', null, '0'), Object.assign(el('i', 'ag-ramp'), { title: 'Ахлагчийн тоо' }), el('span', null, int(max)), el('span', 'ag-legend-z', 'Саарал — бүртгэлгүй · бүдэг — сонголтоос гадуур'));
      c.append(grid, leg);
      return c;
    }

    /* Жинхэнэ хилтэй газрын зураг (d3). Түвшин: улс (аймаг + бүсийн хил) → бүс (томруулна) → аймаг (сумаар) → сум */
    function geoMap() {
      const d3 = window.d3, NS = 'http://www.w3.org/2000/svg';
      const W = 960, H = 470;
      const atAimag = st.aimag && st.aimag !== UNK;
      const ub = st.aimag === 'Улаанбаатар';
      const c = card(atAimag ? `${ub ? 'Дүүргээр' : 'Сумаар'} — ${st.aimag}` : st.region ? `Аймгаар — ${st.region}` : 'Аймгаар — газрын зураг',
        atAimag ? `${ub ? 'Дүүрэг' : 'Сум'} дээр дарж сонгоно. Өнгө — ахлагчийн тоо.` : 'Аймаг дээр дарж сонгоно. Өнгө — ахлагчийн тоо. Бараан шугам — бүсийн хил.', 'ag-mapcard');
      const aimagF = GEO.aimag.features, regionF = GEO.region.features;
      const focus = atAimag ? aimagF.find((f) => f.properties.aimag === st.aimag)
        : st.region ? regionF.find((f) => f.properties.region === st.region) : null;
      const S = styleDef(), TILES = !!S.url, BUB = S.id === 'bubble';
      const proj = (TILES ? d3.geoMercator() : d3.geoConicEqualArea().parallels([43, 50]).rotate([-104, 0]))
        .fitExtent([[12, 12], [W - 12, H - 12]], focus || GEO.aimag);
      const path = d3.geoPath(proj);
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', `ag-geo${atAimag ? ' is-soum' : ''} is-${S.id}${TILES ? ' is-tiles' : ''}`); svg.setAttribute('role', 'group');
      svg.setAttribute('aria-label', atAimag ? `${st.aimag} — ${ub ? 'дүүрэг' : 'сум'}ын газрын зураг` : 'Монгол Улсын аймгуудын газрын зураг, ахлагчийн тоогоор');
      const layer = (cls) => { const g = document.createElementNS(NS, 'g'); if (cls) g.setAttribute('class', cls); svg.append(g); return g; };
      if (TILES) {
        const gT = layer('ag-geo-tiles'); gT.setAttribute('aria-hidden', 'true');
        tilesFor(proj, W, H, S).forEach((t) => {
          const im = document.createElementNS(NS, 'image');
          im.setAttribute('x', t.x.toFixed(2)); im.setAttribute('y', t.y.toFixed(2)); im.setAttribute('width', (t.s + 0.6).toFixed(2)); im.setAttribute('height', (t.s + 0.6).toFixed(2));
          im.setAttribute('preserveAspectRatio', 'none'); im.addEventListener('load', () => im.classList.add('is-on'), { once: true });
          im.setAttribute('href', t.url); gT.append(im);
        });
        // Сонгосон нутгаас гадуурхыг бүдгэрүүлнэ (тэгш/сондгой дүрэм: тэгш өнцөгт − нутгийн хил)
        const hole = atAimag ? path(focus) : path(GEO.aimag);
        const mk = document.createElementNS(NS, 'path'); mk.setAttribute('d', `M0,0H${W}V${H}H0Z${hole || ''}`); mk.setAttribute('fill-rule', 'evenodd'); mk.setAttribute('class', 'ag-geo-mask');
        layer('ag-geo-maskg').append(mk);
      }
      const gBase = layer(), gUnits = layer(), gReg = layer('ag-geo-reg'), gTop = layer(), gLab = layer('ag-geo-labels');
      gLab.setAttribute('aria-hidden', 'true');
      const ALPHA = { sat: [0.12, 0.56], relief: [0.18, 0.66], dark: [0.14, 0.72] };
      const fillOf = (n, max) => {
        const t = Math.sqrt(n / max);
        if (TILES) { const [a0, a1] = ALPHA[S.id]; return n ? `rgba(${S.id === 'dark' ? '255,70,76' : '227,38,44'},${(a0 + a1 * t).toFixed(3)})` : S.id === 'relief' ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.05)'; }
        if (BUB) return n ? 'color-mix(in oklab, var(--series-1) 7%, var(--color-panel))' : 'var(--color-bg)';
        return n ? `color-mix(in oklab, var(--series-1) ${14 + Math.round(86 * t)}%, var(--color-panel))` : 'var(--color-bg)';
      };
      const rOf = (n) => (n ? (atAimag ? 3 + 15 * Math.sqrt(n / max) : 4 + 24 * Math.sqrt(n / max)) : 0);
      const mkPath = (f, cls) => { const pe = document.createElementNS(NS, 'path'); pe.setAttribute('d', path(f)); pe.setAttribute('class', cls); return pe; };
      const label = (x, y, name, n, small, dx, dy, anc, dim) => {
        const g = document.createElementNS(NS, 'g'); g.setAttribute('class', `ag-geo-l${dim ? ' is-dim' : ''}`);
        const t = (cls, tx, ddx, ddy, a) => { const e = document.createElementNS(NS, 'text'); e.setAttribute('class', cls); e.setAttribute('x', String(x + ddx)); e.setAttribute('y', String(y + ddy)); e.setAttribute('text-anchor', a || 'middle'); e.textContent = tx; g.append(e); };
        if (BUB) {
          const r = rOf(n);
          if (r) { const ci = document.createElementNS(NS, 'circle'); ci.setAttribute('cx', String(x)); ci.setAttribute('cy', String(y)); ci.setAttribute('r', r.toFixed(1)); ci.setAttribute('class', 'ag-geo-bub'); g.append(ci); }
          if (small) { t('ag-geo-sn', `${name} ${n ? int(n) : '—'}`, dx + Math.sign(dx || 1) * Math.max(0, r - 4), dy, anc); }
          else if (r >= 13) { t('ag-geo-bv', int(n), 0, 6); t('ag-geo-bn', name, 0, r + 15); }
          else { t('ag-geo-n', name, 0, -Math.max(6, r + 5)); t('ag-geo-v', n ? int(n) : '—', 0, Math.max(15, r + 16)); }
        } else if (small) {
          const ci = document.createElementNS(NS, 'circle'); ci.setAttribute('cx', String(x)); ci.setAttribute('cy', String(y)); ci.setAttribute('r', '4'); ci.setAttribute('class', 'ag-geo-dot'); g.append(ci);
          t('ag-geo-sn', `${name} ${n ? int(n) : '—'}`, dx, dy, anc);
        } else { t('ag-geo-n', name, 0, -5); t('ag-geo-v', n ? int(n) : '—', 0, 15); }
        gLab.append(g);
      };
      const interact = (pe, label2, lines, go, sel) => {
        pe.setAttribute('tabindex', '0'); pe.setAttribute('role', 'button'); pe.setAttribute('aria-label', label2); pe.setAttribute('aria-pressed', String(!!sel));
        hover(pe, lines);
        pe.addEventListener('click', go); pe.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      };
      let max = 1;
      if (!atAimag) {
        /* Улс / бүс: аймгууд */
        const counts = new Map(AIM.map((a) => [a.name, all().filter((r) => r.aimag === a.name)]));
        max = Math.max(1, ...[...counts.values()].map((v) => v.length));
        aimagF.slice().sort((a, b) => (SMALL.has(a.properties.aimag) ? 1 : 0) - (SMALL.has(b.properties.aimag) ? 1 : 0)).forEach((f) => {
          const name = f.properties.aimag; const a = AIM.find((x) => x.name === name); if (!a) return;
          const v = counts.get(name) || [], n = v.length, dim = st.region && a.region !== st.region;
          const pe = mkPath(f, `ag-geo-a${n ? '' : ' is-zero'}${dim ? ' is-dim' : ''}`); pe.style.fill = fillOf(n, max);
          interact(pe, `${name} (${a.region}): ${n} ахлагч`,
            () => { const s2 = summarize(v); return [name, a.region, `${int(n)} ахлагч · ${pct(n, all().length)}%`, n ? `Эмэгтэй ${pct(s2.f, s2.f + s2.m)}% · дундаж нас ${s2.avgAge == null ? '—' : s2.avgAge.toFixed(1)}` : 'Бүртгэл алга', `${(GEO.soumsOf.get(name) || []).length} ${name === 'Улаанбаатар' ? 'дүүрэг' : 'сум'}`]; },
            () => setSel({ aimag: name, region: a.region, soum: '' }));
          gUnits.append(pe);
          const small = SMALL.has(name) && !st.region;
          const [x, y] = !st.region && LABEL_AT[name] ? proj(LABEL_AT[name]) : path.centroid(f);
          if (!dim || !st.region) label(x, y, small ? a.short : (st.region ? name : a.short), n, small, ...(SMALL_DX[name] || [0, 0, 'middle']), dim);
        });
        regionF.forEach((f) => { const pe = mkPath(f, `ag-geo-rb${st.region === f.properties.region ? ' is-sel' : ''}`); gReg.append(pe); });
      } else {
        /* Аймаг: сумууд (+ эргэн тойрны аймгууд бүдгээр) */
        aimagF.forEach((f) => {
          if (f.properties.aimag === st.aimag) return;
          const pe = mkPath(f, 'ag-geo-ctx'); const name = f.properties.aimag; const a = AIM.find((x) => x.name === name);
          interact(pe, `${name} руу шилжих`, () => [name, 'Дарж энэ аймаг руу шилжинэ'], () => setSel({ aimag: name, region: a ? a.region : '', soum: '' }));
          gBase.append(pe);
        });
        const feats = GEO.soumsOf.get(st.aimag) || [];
        const rows = scope('aimag');
        const counts = new Map(feats.map((f) => [f.properties.name, rows.filter((r) => soumKey(r) === f.properties.name)]));
        max = Math.max(1, ...[...counts.values()].map((v) => v.length));
        const areaMin = Math.min(...feats.map((f) => path.area(f)));
        feats.forEach((f) => {
          const name = f.properties.name, v = counts.get(name) || [], n = v.length, sel = st.soum === name, dim = st.soum && !sel;
          const pe = mkPath(f, `ag-geo-s${n ? '' : ' is-zero'}${sel ? ' is-sel' : ''}${dim ? ' is-dim' : ''}`); pe.style.fill = fillOf(n, max);
          interact(pe, `${name}: ${n} ахлагч`,
            () => { const s2 = summarize(v); return [name, `${st.aimag} · ${int(f.properties.km2)} км²`, `${int(n)} ахлагч · ${pct(n, rows.length)}%`, n ? `Эмэгтэй ${pct(s2.f, s2.f + s2.m)}% · дундаж нас ${s2.avgAge == null ? '—' : s2.avgAge.toFixed(1)}` : 'Бүртгэл алга']; },
            () => setSel({ soum: sel ? '' : name }), sel);
          (sel ? gTop : gUnits).append(pe);
          const big = path.area(f) > Math.max(900, areaMin * 2);
          if (n || sel || big) { const [x, y] = path.centroid(f); if (Number.isFinite(x)) label(x, y, name, n, !big, 0, -9, 'middle', dim); }
        });
        const out = aimagF.find((f) => f.properties.aimag === st.aimag);
        if (out) gReg.append(mkPath(out, 'ag-geo-rb is-sel'));
      }
      const leg = el('div', 'ag-legend');
      leg.append(el('span', null, '0'), Object.assign(el('i', 'ag-ramp'), { title: 'Ахлагчийн тоо' }), el('span', null, int(max)),
        el('span', 'ag-legend-z', atAimag ? `Саарал — ахлагчгүй ${ub ? 'дүүрэг' : 'сум'} · эргэн тойрны аймаг дээр дарж шилжинэ` : 'Саарал — бүртгэлгүй · бүдэг — сонголтоос гадуур'));
      const nav = el('div', 'ag-geo-nav');
      if (st.region || atAimag) {
        const toRegion = atAimag && st.region && (REG.find((r) => r.name === st.region) || { aimags: [] }).aimags.length > 1; // УБ-ын бүс нэг нэгжтэй
        const up = el('button', 'ag-geo-up', toRegion ? `← ${st.region}` : '← Бүх улс'); up.type = 'button';
        up.addEventListener('click', () => (toRegion ? setSel({ aimag: '', soum: '' }) : setSel({ region: '', aimag: '', soum: '' })));
        nav.append(up);
      }
      const box = el('div', `ag-geo-box is-${S.id}${TILES ? ' is-tiles' : ''}`); box.append(svg, nav);
      const sw = el('div', 'ag-geo-styles'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Газрын зургийн загвар');
      MAP_STYLES.filter((x) => !x.url || tilesAllowed()).forEach((x) => {
        const b = el('button', null, x.name); b.type = 'button'; b.setAttribute('aria-pressed', String(x.id === S.id));
        b.addEventListener('click', () => { if (x.id === S.id) return; mapStyle = x.id; try { localStorage.setItem(STYLE_KEY, x.id); } catch (e) { /* хувийн горим */ } hideTip(); render(); });
        sw.append(b);
      });
      if (BUB) leg.replaceChildren(el('span', 'ag-bub-key'), el('span', null, `Тойргийн хэмжээ — ахлагчийн тоо (хамгийн их ${int(max)})`), el('span', 'ag-legend-z', 'Бараан шугам — бүсийн хил'));
      const src = el('p', 'ag-geo-src', `Хил: ҮСХ, НҮБ-ын OCHA HDX (COD-AB, CC BY-IGO). Бүсчлэл: УИХ-ын 2024 оны 64-р тогтоол. Хялбаршуулсан — төлөвлөлт, судалгааны зориулалттай.${S.credit ? ` ${S.credit}` : ''}`);
      c.append(sw, box, leg, src);
      return c;
    }

    /* Эрэмбэ: сонголтоор түвшин солигдоно (аймаг → сум/дүүрэг) */
    function groupsForLevel() {
      if (st.aimag && st.aimag !== UNK) {
        const m = new Map(); ((GEO.soumsOf && GEO.soumsOf.get(st.aimag)) || []).forEach((x) => m.set(x.properties.name, []));
        scope('aimag').forEach((r) => { const k = soumKey(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
        return { level: 'soum', title: `${st.aimag === 'Улаанбаатар' ? 'Дүүргийн' : 'Сумын'} эрэмбэ — ${st.aimag}`, items: [...m.entries()].map(([k, v]) => ({ key: k, label: soumLabel(k, st.aimag), rows: v })) };
      }
      const pool = AIM.filter((a) => !st.region || a.region === st.region);
      const items = pool.map((a) => ({ key: a.name, label: a.name, rows: all().filter((r) => r.aimag === a.name) }));
      if (!st.region) { const u = all().filter((r) => !r.aimag); if (u.length) items.push({ key: UNK, label: 'Аймаг тодорхойгүй', rows: u }); }
      return { level: 'aimag', title: st.region ? `Аймгийн эрэмбэ — ${st.region}` : 'Аймгийн эрэмбэ', items };
    }
    function ranking() {
      const g = groupsForLevel();
      const c = card(g.title, g.level === 'soum' ? 'Ахлагчийн тоогоор · дарж сонгоно' : 'Ахлагчийн тоогоор · дарж задлана');
      const arr = g.items.slice().sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label, 'mn'));
      const base = g.level === 'soum' ? scope('aimag').length : scope('region').length;
      const max = Math.max(1, ...arr.map((x) => x.rows.length));
      const list = el('ol', 'ag-rank');
      arr.forEach((x, i) => {
        const on = g.level === 'soum' ? st.soum === x.key : st.aimag === x.key;
        const li = el('li', `${on ? 'is-sel' : ''}${x.rows.length ? '' : ' is-zero'}`);
        const b = el('button', 'ag-rank-b'); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
        const bar = el('span', 'ag-bar'); const fill = el('i'); fill.style.width = `${(x.rows.length / max) * 100}%`; bar.append(fill);
        b.append(el('span', 'ag-rank-i', String(i + 1)), el('span', 'ag-rank-n', x.label), bar, el('b', 'ag-rank-v', int(x.rows.length)), el('span', 'ag-rank-p', `${pct(x.rows.length, base)}%`));
        b.addEventListener('click', () => {
          if (g.level === 'soum') setSel({ soum: on ? '' : x.key });
          else setSel(on ? { aimag: '', soum: '' } : { aimag: x.key, region: x.key === UNK ? st.region : regionOf(x.key), soum: '' });
        });
        li.append(b); list.append(li);
      });
      if (!arr.length) list.append(el('li', 'adm-empty', 'Бүртгэл алга.'));
      c.append(list);
      return c;
    }

    function hbars(title, sub, items, total) {
      const c = card(title, sub, 'ag-mini');
      const max = Math.max(1, ...items.map((x) => x[1]));
      const ul = el('ul', 'ag-hb');
      items.forEach(([label, v]) => {
        const li = el('li'); const bar = el('span', 'ag-bar'); const f = el('i'); f.style.width = `${(v / max) * 100}%`; bar.append(f);
        li.append(el('span', 'ag-hb-l', label), bar, el('b', null, int(v)), el('span', 'ag-hb-p', `${pct(v, total)}%`));
        hover(li, () => [label, `${int(v)} хүн · ${pct(v, total)}%`]);
        ul.append(li);
      });
      c.append(ul);
      return c;
    }

    function demographics() {
      const rows = scope(), s = summarize(rows), w = where();
      const wrap = el('div', 'ag-demo');
      const g = card('Хүйс', `${w} · ${int(s.n)} ахлагч`, 'ag-mini');
      const tot = s.f + s.m;
      const seg = el('div', 'ag-split');
      [['Эрэгтэй', s.m, 'var(--series-1)'], ['Эмэгтэй', s.f, 'var(--series-2)']].forEach(([l, v, col]) => {
        if (!v) return; const i = el('i'); i.style.flexGrow = String(v); i.style.background = col; hover(i, () => [l, `${int(v)} · ${pct(v, tot)}%`]); seg.append(i);
      });
      const lg = el('div', 'ag-split-lg');
      [['Эрэгтэй', s.m, 'var(--series-1)'], ['Эмэгтэй', s.f, 'var(--series-2)']].forEach(([l, v, col]) => {
        const d = el('div'); const sw = el('i'); sw.style.background = col; d.append(sw, el('span', null, l), el('b', null, `${pct(v, tot)}%`), el('small', null, `${int(v)} хүн`)); lg.append(d);
      });
      g.append(seg, lg);
      if (s.g0) g.append(el('p', 'ag-foot', `${int(s.g0)} хүний хүйс тодорхойгүй`));
      const B = [['≤17', (a) => a <= 17], ['18', (a) => a === 18], ['19', (a) => a === 19], ['20', (a) => a === 20], ['21', (a) => a === 21], ['22', (a) => a === 22], ['23–25', (a) => a >= 23 && a <= 25], ['26+', (a) => a >= 26]];
      const ages = rows.map((r) => r.age).filter((a) => a != null);
      const ageCard = hbars('Нас', `${int(ages.length)} хүний насаар${rows.some((r) => r.ageSrc === 'reg') ? ' (зарим нь РД-ээс)' : ''}`, B.map(([l, f]) => [l, ages.filter(f).length]), ages.length);
      const mv = new Map(); rows.forEach((r) => { const k = r.move || 'Тодорхойгүй'; mv.set(k, (mv.get(k) || 0) + 1); });
      const mvCard = hbars('Хөдөлгөөний төрөл', w, [...mv.entries()].sort((a, b) => (a[0] === 'Тодорхойгүй') - (b[0] === 'Тодорхойгүй') || b[1] - a[1]).slice(0, 8), rows.length);
      const soc = hbars('Холбоо барих', w, [['Утасны дугаар', s.phone], ['Facebook холбоос', s.fb], ['Facebook нэр (холбоосгүй)', s.fbName], ['Instagram', s.ig], ['Анкет 100%', s.ankFull]], rows.length);
      wrap.append(g, ageCard, mvCard, soc);
      return wrap;
    }

    /* Хүснэгт: эрэмбийн түвшинтэй ижил (аймаг эсвэл сум/дүүрэг) — графикийн хүснэгтэн хувилбар */
    function table() {
      const g = groupsForLevel();
      const c = card(g.level === 'soum' ? `${st.aimag === 'Улаанбаатар' ? 'Дүүргийн' : 'Сумын'} хүснэгт — ${st.aimag}` : `Аймгийн хүснэгт${st.region ? ` — ${st.region}` : ''}`, 'Мөр дээр дарж сонгоно');
      const wrap = el('div', 'ub-tablewrap adm-wrap'); const t = el('table', 'ub-table adm-table ag-table');
      const tr = el('tr');
      [[g.level === 'soum' ? (st.aimag === 'Улаанбаатар' ? 'Дүүрэг' : 'Сум') : 'Аймаг'], ...(g.level === 'aimag' && !st.region ? [['Бүс']] : []), ['Ахлагч', 'n'], ['Хувь', 'n'], ['Эмэгтэй', 'n'], ['Дундаж нас', 'n'], ['Утастай', 'n'], ['Facebook', 'n'], ['Instagram', 'n'], ['Анкет 100%', 'n']]
        .forEach(([h, cls]) => { const th = el('th', cls || null, h); th.scope = 'col'; tr.append(th); });
      const th = el('thead'); th.append(tr); const tb = el('tbody');
      const base = g.level === 'soum' ? scope('aimag').length : scope('region').length;
      const rowFor = (x, cls) => {
        const s = summarize(x.rows);
        const on = g.level === 'soum' ? st.soum === x.key : st.aimag === x.key;
        const r = el('tr', cls || (on ? 'is-sel' : ''));
        r.append(el('td', 'adm-name', x.label));
        if (g.level === 'aimag' && !st.region) r.append(el('td', 'ag-reg', cls ? '' : (regionOf(x.key) || '—')));
        r.append(el('td', 'n', int(s.n)), el('td', 'n', `${pct(s.n, base)}%`), el('td', 'n', s.f + s.m ? `${pct(s.f, s.f + s.m)}%` : '—'),
          el('td', 'n', s.avgAge == null ? '—' : s.avgAge.toFixed(1)), el('td', 'n', s.n ? `${pct(s.phone, s.n)}%` : '—'), el('td', 'n', s.n ? `${pct(s.fb, s.n)}%` : '—'),
          el('td', 'n', s.n ? `${pct(s.ig, s.n)}%` : '—'), el('td', 'n', s.ank ? `${pct(s.ankFull, s.ank)}%` : '—'));
        if (!cls) {
          const go = () => (g.level === 'soum' ? setSel({ soum: on ? '' : x.key }) : setSel(on ? { aimag: '', soum: '' } : { aimag: x.key, region: x.key === UNK ? st.region : regionOf(x.key), soum: '' }));
          r.tabIndex = 0; r.addEventListener('click', go); r.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        }
        return r;
      };
      g.items.slice().sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label, 'mn')).forEach((x) => tb.append(rowFor(x)));
      const tf = el('tfoot'); tf.append(rowFor({ key: '', label: `Нийт${g.level === 'soum' ? ` — ${st.aimag}` : st.region ? ` — ${st.region}` : ''}`, rows: g.level === 'soum' ? scope('aimag') : scope('region') }, 'ag-total'));
      t.append(th, tb, tf); wrap.append(t); c.append(wrap);
      return c;
    }

    function exportXl(list, w) {
      if (!window.UBXlsx) { alert('Хуудсыг Ctrl+F5-аар шинэчилнэ үү.'); return; }
      const HEAD = ['№', 'Овог', 'Нэр', 'Нас', 'Хүйс', 'Бүс', 'Аймаг/нийслэл', 'Сум/дүүрэг', 'Баг/хороо', 'Үүр', 'Утас', 'Төлөв', 'Хөдөлгөөн', 'Хөдөлгөөний он', 'Анкет %', 'Facebook', 'Instagram'];
      const W = [5, 16, 16, 6, 10, 13, 14, 16, 20, 10, 11, 12, 20, 10, 8, 40, 36];
      const slug = w === 'Бүх аймаг' ? 'buh' : w.replace(/[^\p{L}\p{N}]+/gu, '_');
      window.UBXlsx.download(`akhlagch_${slug}_${new Date().toISOString().slice(0, 10)}.xlsx`, 'Ахлагчид', HEAD,
        list.map((r, i) => [i + 1, r.last, r.first, r.age, r.gender || '', regionOf(r.aimag), r.aimag, r.soumC || r.soum, r.bag, r.cell, r.phone, r.status, r.move, r.year, r.anket, r.fb || r.fbName || '', r.ig || r.igName || '']), W);
    }

    function people() {
      const rows = scope(), w = where();
      const c = card(`Ахлагчид — ${w}`, null, 'ag-people');
      const bar = el('div', 'adm-bar');
      const ql = el('label', 'ub-field'); ql.append(el('span', null, 'Хайх')); const q = el('input', 'ub-names-q adm-q'); q.type = 'search'; q.placeholder = 'Нэр, утас, сум, баг'; q.value = st.q; ql.append(q);
      const gl = el('label', 'ub-field'); gl.append(el('span', null, 'Хүйс')); const gs = el('select', 'dash-select');
      [['', 'Бүгд'], ['Эмэгтэй', 'Эмэгтэй'], ['Эрэгтэй', 'Эрэгтэй']].forEach(([v, l]) => gs.append(new Option(l, v))); gs.value = st.gender; gl.append(gs);
      const xl = el('button', 'ub-xl-btn is-big adm-xl', 'Excel-ээр татах'); xl.type = 'button';
      bar.append(ql, gl, xl);
      const sum = el('p', 'adm-sum'); const body = el('div');
      c.append(bar, sum, body);
      const draw = () => {
        const qq = st.q.trim().toLowerCase();
        const list = rows.filter((r) => (!st.gender || r.gender === st.gender) && (!qq || `${r.last} ${r.first} ${r.phone} ${r.soum} ${r.bag} ${r.aimag}`.toLowerCase().includes(qq)));
        sum.textContent = `${int(list.length)} ахлагч${list.length !== rows.length ? ` (${int(rows.length)}-аас)` : ''}`;
        xl.disabled = !list.length; xl.onclick = () => exportXl(list, w);
        if (!list.length) { body.replaceChildren(el('p', 'adm-empty', 'Тохирох ахлагч алга.')); return; }
        const wrap = el('div', 'ub-tablewrap adm-wrap'); const t = el('table', 'ub-table adm-table ag-ppl');
        const tr = el('tr');
        [['№', 'n'], ['Овог нэр'], ['Нас', 'n'], ['Хүйс'], ['Аймаг'], ['Сум/дүүрэг'], ['Баг/хороо'], ['Утас'], ['Сошиал'], ['Төлөв'], ['Хөдөлгөөн'], ['Анкет', 'n']]
          .forEach(([h, cls]) => { const th = el('th', cls || null, h); th.scope = 'col'; tr.append(th); });
        const thead = el('thead'); thead.append(tr); const tb = el('tbody');
        list.slice(0, st.limit).forEach((r, i) => {
          const row = el('tr');
          const ph = el('td'); if (r.phone) { const a = el('a', null, r.phone); a.href = `tel:${r.phone}`; ph.append(a); } else ph.append(el('span', 'adm-muted', '—'));
          const so = el('td', 'ag-soc');
          if (r.fb) { const a = el('a', 'adm-fb', 'f'); a.href = r.fb; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = `Facebook: ${r.fb}`; so.append(a); }
          else if (r.fbName) so.append(el('span', 'ag-soc-t', `FB: ${r.fbName}`));
          if (r.ig) { const a = el('a', 'ag-ig', 'ig'); a.href = r.ig; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = `Instagram: ${r.ig}`; so.append(a); }
          const age = el('td', 'n', r.age == null ? '—' : String(r.age)); if (r.ageSrc === 'reg') { age.title = 'Регистрийн дугаараас тооцсон'; age.classList.add('ag-derived'); }
          const gen = el('td', null, r.gender || '—'); if (r.genderSrc === 'reg') { gen.title = 'Регистрийн дугаараас тооцсон'; gen.classList.add('ag-derived'); }
          row.append(el('td', 'n', String(i + 1)), el('td', 'adm-name', `${r.last} ${r.first}`.trim()), age, gen, el('td', null, r.aimag || '—'),
            el('td', null, r.soumC || r.soum || '—'), el('td', null, r.bag || '—'), ph, so, el('td', null, r.status || '—'), el('td', null, r.move || '—'), el('td', 'n', r.anket == null ? '—' : `${r.anket}%`));
          tb.append(row);
        });
        t.append(thead, tb); wrap.append(t);
        const out = [wrap];
        if (list.length > st.limit) { const more = el('button', 'ann-all', `Дахиад харуулах (${int(list.length - st.limit)} үлдсэн)`); more.type = 'button'; more.addEventListener('click', () => { st.limit += PAGE; draw(); }); out.push(more); }
        body.replaceChildren(...out);
      };
      let qt = 0;
      q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { st.q = q.value; st.limit = PAGE; draw(); }, 120); });
      gs.addEventListener('change', () => { st.gender = gs.value; st.limit = PAGE; draw(); });
      draw();
      return c;
    }

    function quality() {
      const m = (st.data && st.data.meta) || {}, s = m.stats || {};
      const items = [
        [s.empty, 'хоосон мөр (зөвхөн дугаартай) — тоолоогүй'], [s.dupes, 'давхардсан регистр — нэгийг нь үлдээв'], [s.noAimag, 'хүний аймаг тодорхойгүй'],
        [s.noPhone, 'хүнд хүчинтэй утас алга'], [s.ageFromReg, 'хүний насыг регистрээс тооцов'], [s.genderFromReg, 'хүний хүйсийг регистрээс тооцов'], [s.regInvalid, 'регистр буруу хэлбэртэй'],
      ].filter(([v]) => v);
      if (!items.length) return null;
      const c = card('Өгөгдлийн чанар', 'Excel оруулахад илэрсэн. Эх файлдаа засаад дахин оруулбал шинэчлэгдэнэ.', 'ag-quality');
      const ul = el('ul', 'ag-q'); items.forEach(([v, t]) => { const li = el('li'); li.append(el('b', null, int(v)), document.createTextNode(` ${t}`)); ul.append(li); });
      c.append(ul);
      if (s.dupeNames && s.dupeNames.length) { const d = el('details', 'ag-dupes'); d.append(el('summary', null, 'Давхардсан хүмүүс'), el('p', null, s.dupeNames.join(', '))); c.append(d); }
      return c;
    }

    function render() {
      if (!st.data || !all().length) { root.replaceChildren(); return; }
      const top = el('div', 'ag-row ag-row-map'); top.append(tileMap(), ranking());
      root.replaceChildren(...[o.external ? null : filters(), kpis(), top, demographics(), table(), people(), o.quality ? quality() : null].filter(Boolean));
    }

    return {
      set(data) {
        st.data = data && Array.isArray(data.rows) ? data : { meta: null, rows: [] };
        canonAll();
        if (st.aimag && st.aimag !== UNK && !all().some((r) => r.aimag === st.aimag)) Object.assign(st, { aimag: '', soum: '' });
        render();
      },
      reset() { Object.assign(st, { region: '', aimag: '', soum: '', q: '', gender: '', limit: PAGE }); render(); },
      /* Гаднаас сонголт өгөх (onSelect дуудахгүй) */
      select(next) {
        const n = { region: next.region || '', aimag: next.aimag || '', soum: next.soum || '' };
        if (n.region === st.region && n.aimag === st.aimag && n.soum === st.soum) return;
        Object.assign(st, n, { limit: PAGE }); hideTip(); render();
      },
      selection: () => ({ region: st.region, aimag: st.aimag, soum: st.soum }),
      soumOptions,
      counts: () => all(),
      whenGeo: (fn) => loadGeo().then(() => { canonAll(); fn(); }),
    };
  }

  window.UBAimagView = { create };
})();

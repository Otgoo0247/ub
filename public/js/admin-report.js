/*
 * admin-report.js — «Тайлан» хуудасны тайлан боловсруулагч.
 * Сонгосон хугацааны үзүүлэлт, график, хүснэгтийг тооцоолж:
 *   • Word (.docx): нүүр, гол үзүүлэлт, гол дүгнэлт, хэсэг бүрийн график (зураг) ба хүснэгт, хуудасны дугаар
 *   • Excel (.xlsx): «Тайлан» хуудас — үзүүлэлт + Excel-д засварлаж болох жинхэнэ график, дараа нь дэлгэрэнгүй жагсаалтууд
 * Бүх тооцоо, файл үүсгэлт хөтөч дотор явагдана — өгөгдөл серверээс өөр газар гарахгүй.
 * window.UBReport = { mount() }
 */
(function () {
  'use strict';
  const UI = window.UBAdmUI;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const p2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dot = (s) => (s ? s.replace(/-/g, '.') : '');
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const dayOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : ymd(d); };
  const span = (a, b) => Math.round((parse(b) - parse(a)) / 86400000) + 1;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const byMn = (a, b) => String(a).localeCompare(String(b), 'mn');
  const C = { red: 'E3262C', ink: '141824', muted: '6B7280', slate: '3D4250', grid: 'E9ECF1' };
  const PALETTE = ['E3262C', '3D4250', 'F2A33A', '2F7DD1', '9AA1AE', '1E9E6A'];

  const SECTIONS = [
    ['members', 'Гишүүнчлэл ба урилга'],
    ['events', 'Арга хэмжээ ба ирц'],
    ['tasks', 'Ажлын хуанли'],
    ['surveys', 'Судалгаа'],
    ['leaders', '21 аймгийн ахлагчид'],
  ];
  const PRESETS = [['7d', '7 хоног'], ['30d', '30 хоног'], ['month', 'Энэ сар'], ['prev', 'Өмнөх сар'], ['year', 'Энэ он'], ['all', 'Бүх хугацаа']];
  const S = { preset: '30d', from: '', to: '', secs: new Set(['members', 'events', 'tasks', 'surveys']), leaders: null, leadersP: null, busy: false };

  /* ---------- Хугацаа ---------- */
  function earliest() {
    const ds = [];
    const D = shellData();
    (D.rows || []).forEach((r) => ds.push(dayOf(r.t)));
    ((D.ann && D.ann.items) || []).forEach((a) => a.date && ds.push(a.date));
    (D.att || []).forEach((r) => r.date && ds.push(r.date));
    (D.tasks || []).forEach((x) => x.date && ds.push(x.date));
    const v = ds.filter(Boolean).sort()[0];
    return v && v < today() ? v : addDays(today(), -29);
  }
  function applyPreset(p) {
    const t = today(), d = new Date();
    S.preset = p;
    if (p === '7d') { S.from = addDays(t, -6); S.to = t; }
    else if (p === '30d') { S.from = addDays(t, -29); S.to = t; }
    else if (p === 'month') { S.from = ymd(new Date(d.getFullYear(), d.getMonth(), 1)); S.to = t; }
    else if (p === 'prev') { S.from = ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)); S.to = ymd(new Date(d.getFullYear(), d.getMonth(), 0)); }
    else if (p === 'year') { S.from = `${d.getFullYear()}-01-01`; S.to = t; }
    else if (p === 'all') { S.from = earliest(); S.to = t; }
  }
  const inP = (day, from = S.from, to = S.to) => !!day && day >= from && day <= to;
  const periodLabel = () => `${dot(S.from)} – ${dot(S.to)}`;

  /* ---------- Өгөгдөл ---------- */
  const shellData = () => (window.UBAdminShell && window.UBAdminShell.data ? window.UBAdminShell.data() : {});
  function regRows() { const a = window.UBAdmin; return (a && a.rows && a.rows()) || shellData().rows || null; }
  function needLeaders() {
    if (S.leadersP) return S.leadersP;
    S.leadersP = fetch('/api/leaders', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { S.leaders = d ? d.rows || [] : []; return S.leaders; });
    return S.leadersP;
  }
  function ensure() {
    const sh = window.UBAdminShell || {};
    const jobs = [];
    if (S.secs.has('events')) { if (sh.needAnn) jobs.push(sh.needAnn()); if (sh.needAtt) jobs.push(sh.needAtt()); }
    if (S.secs.has('tasks') && window.UBCal) jobs.push(Promise.resolve(window.UBCal.items() || window.UBCal.load()));
    if (S.secs.has('surveys') && window.UBSurvey) jobs.push(Promise.resolve(window.UBSurvey.items() || window.UBSurvey.load()));
    if (S.secs.has('leaders')) jobs.push(needLeaders());
    return Promise.all(jobs.map((p) => Promise.resolve(p).catch(() => null)));
  }

  /* ---------- Тооцоо ---------- */
  const ageOf = (r) => (r.age != null ? r.age : null);
  const AGE = [['18-аас доош', 0, 17], ['18–24', 18, 24], ['25–34', 25, 34], ['35–44', 35, 44], ['45–54', 45, 54], ['55–64', 55, 64], ['65+', 65, 200]];
  function count(list, key) { const m = new Map(); list.forEach((x) => { const k = key(x); if (k == null || k === '') return; m.set(k, (m.get(k) || 0) + 1); }); return m; }
  function topN(map, n, other = 'Бусад') {
    const all = [...map.entries()].sort((a, b) => b[1] - a[1] || byMn(a[0], b[0]));
    if (all.length <= n) return all;
    const head = all.slice(0, n - 1), rest = all.slice(n - 1).reduce((s, x) => s + x[1], 0);
    return [...head, [other, rest]];
  }
  function buckets(from, to) {
    const days = span(from, to);
    const unit = days <= 62 ? 'day' : days <= 400 ? 'week' : 'month';
    const keys = [], lab = new Map();
    let d = parse(from);
    if (unit === 'week') { const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); }
    if (unit === 'month') d = new Date(d.getFullYear(), d.getMonth(), 1);
    const end = parse(to);
    while (d <= end) {
      const k = ymd(d); keys.push(k);
      lab.set(k, unit === 'month' ? `${d.getFullYear()}.${p2(d.getMonth() + 1)}` : `${p2(d.getMonth() + 1)}.${p2(d.getDate())}`);
      if (unit === 'day') d.setDate(d.getDate() + 1); else if (unit === 'week') d.setDate(d.getDate() + 7); else d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    }
    const keyOf = (day) => { let k = null; for (let i = keys.length - 1; i >= 0; i -= 1) { if (day >= keys[i]) { k = keys[i]; break; } } return k; };
    return { unit, keys, label: (k) => lab.get(k), keyOf, unitName: unit === 'day' ? 'өдөр' : unit === 'week' ? 'долоо хоног' : 'сар' };
  }

  function computeMembers(out) {
    const rows = regRows();
    if (!rows) { out.notes.push('Бүртгэлийн өгөгдөл ачаалагдаагүй байна.'); return null; }
    const len = span(S.from, S.to), pFrom = addDays(S.from, -len), pTo = addDays(S.from, -1);
    const cur = rows.filter((r) => inP(dayOf(r.t))), prev = rows.filter((r) => inP(dayOf(r.t), pFrom, pTo));
    const totalTo = rows.filter((r) => dayOf(r.t) <= S.to).length;
    const inviters = new Set(cur.map((r) => r.invCode)).size;
    const fb = cur.filter((r) => r.fb).length, party = cur.filter((r) => r.otherParty === true).length;
    const diff = prev.length ? Math.round(((cur.length - prev.length) / prev.length) * 100) : null;
    const sec = { id: 'members', title: 'Гишүүнчлэл ба урилга', kpis: [], charts: [], tables: [], bullets: [], sheets: [] };
    sec.kpis = [
      { label: 'Шинэ бүртгүүлэгч', value: int(cur.length), sub: diff == null ? 'өмнөх ижил хугацаанд бүртгэл алга' : `өмнөх ижил хугацаанаас ${diff >= 0 ? '+' : ''}${diff}%`, brand: true, n: cur.length },
      { label: 'Нийт бүртгүүлэгч', value: int(totalTo), sub: `${dot(S.to)}-ны байдлаар`, n: totalTo },
      { label: 'Урьсан хүн', value: int(inviters), sub: cur.length ? `нэг хүнд дунджаар ${(cur.length / Math.max(1, inviters)).toFixed(1)}` : 'тайлант хугацаанд', n: inviters },
      { label: 'Facebook профайлтай', value: `${pct(fb, cur.length)}%`, sub: `${int(fb)} хүн`, n: fb },
    ];
    sec.bullets.push(`Тайлант хугацаанд урилгаар ${int(cur.length)} хүн шинээр бүртгүүлж, нийт бүртгүүлэгч ${int(totalTo)} болсон${diff == null ? '' : ` (өмнөх ижил хугацаанд ${int(prev.length)}, ${diff >= 0 ? '+' : ''}${diff}%)`}.`);
    if (!cur.length) { sec.empty = 'Энэ хугацаанд шинэ бүртгэл алга.'; return sec; }

    // Явц
    const B = buckets(S.from, S.to), m = new Map(B.keys.map((k) => [k, 0]));
    cur.forEach((r) => { const k = B.keyOf(dayOf(r.t)); if (k) m.set(k, m.get(k) + 1); });
    const vals = B.keys.map((k) => m.get(k));
    sec.charts.push({ id: 'm-trend', kind: 'col', size: 'wide', title: `Шинэ бүртгүүлэгч — ${B.unitName} бүрээр`, cats: B.keys.map(B.label), vals, unit: 'хүн', catHead: B.unit === 'day' ? 'Өдөр' : B.unit === 'week' ? '7 хоног (эхлэх)' : 'Сар', valHead: 'Шинэ бүртгүүлэгч' });
    let run = rows.filter((r) => dayOf(r.t) < S.from).length;
    const cum = vals.map((v) => (run += v));
    sec.charts.push({ id: 'm-cum', kind: 'line', size: 'wide', title: 'Нийт бүртгүүлэгчийн өсөлт', cats: B.keys.map(B.label), vals: cum, unit: 'хүн', catHead: B.unit === 'day' ? 'Өдөр' : 'Хугацаа', valHead: 'Нийт (хуримтлагдсан)' });
    const best = vals.reduce((bi, v, i) => (v > vals[bi] ? i : bi), 0);
    sec.bullets.push(`Хамгийн олон бүртгэлтэй ${B.unitName}: ${B.label(B.keys[best])}${B.unit === 'week' ? '-ээс эхэлсэн' : ''} (${int(vals[best])} хүн).`);

    // Хүйс, нас
    const g = count(cur, (r) => r.gender || 'Тодорхойгүй');
    const gl = [['Эмэгтэй', g.get('Эмэгтэй') || 0], ['Эрэгтэй', g.get('Эрэгтэй') || 0]]; if (g.get('Тодорхойгүй')) gl.push(['Тодорхойгүй', g.get('Тодорхойгүй')]);
    sec.charts.push({ id: 'm-gender', kind: 'donut', size: 'half', title: 'Хүйсээр', cats: gl.map((x) => x[0]), vals: gl.map((x) => x[1]), colors: ['E3262C', '3D4250', '9AA1AE'], catHead: 'Хүйс', valHead: 'Хүн' });
    const ages = cur.map(ageOf).filter((a) => a != null);
    const ag = AGE.map(([lab, a, b]) => [lab, ages.filter((x) => x >= a && x <= b).length]).filter((x, i) => i > 0 || x[1] > 0);
    sec.charts.push({ id: 'm-age', kind: 'col', size: 'half', title: 'Насны бүлгээр', cats: ag.map((x) => x[0]), vals: ag.map((x) => x[1]), unit: 'хүн', catHead: 'Насны бүлэг', valHead: 'Хүн', labels: 'all' });
    const avgAge = ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null;
    sec.bullets.push(`Шинэ бүртгүүлэгчдийн ${pct(g.get('Эмэгтэй') || 0, cur.length)}% эмэгтэй, ${pct(g.get('Эрэгтэй') || 0, cur.length)}% эрэгтэй${avgAge ? `; дундаж нас ${avgAge}` : ''}.`);

    // Байршил
    const placeKey = (r) => { const a = r.addr || {}; return a.type === 'city' ? a.district || 'Улаанбаатар' : a.aimag ? `${a.aimag} аймаг` : null; };
    const pl = topN(count(cur, placeKey), 12);
    if (pl.length) {
      sec.charts.push({ id: 'm-place', kind: 'bar', size: 'wide', title: 'Оршин суугаа газраар (дүүрэг / аймаг)', cats: pl.map((x) => x[0]), vals: pl.map((x) => x[1]), unit: 'хүн', catHead: 'Дүүрэг / аймаг', valHead: 'Хүн' });
      sec.bullets.push(`Хамгийн олон шинэ бүртгүүлэгчтэй байршил: ${pl.slice(0, 3).filter((x) => x[0] !== 'Бусад').map((x) => `${x[0]} (${int(x[1])})`).join(', ')}.`);
    }

    // Өөр нам
    const known = cur.filter((r) => r.otherParty === true || r.otherParty === false);
    if (known.length) {
      const pv = [['Үгүй', cur.filter((r) => r.otherParty === false).length], ['Тийм', party]];
      const unk = cur.length - known.length; if (unk) pv.push(['Мэдээлэлгүй', unk]);
      sec.charts.push({ id: 'm-party', kind: 'donut', size: 'half', title: 'Өөр намд ажилладаг эсэх', cats: pv.map((x) => x[0]), vals: pv.map((x) => x[1]), colors: ['3D4250', 'E3262C', 'C7CBD3'], catHead: 'Хариулт', valHead: 'Хүн' });
      const names = topN(count(cur.filter((r) => r.otherParty === true), (r) => (r.partyName || '').trim() || 'Нэр заагаагүй'), 8);
      if (names.length) {
        sec.charts.push({ id: 'm-pnames', kind: 'bar', size: 'half', title: 'Ажилладаг нам', cats: names.map((x) => x[0]), vals: names.map((x) => x[1]), unit: 'хүн', catHead: 'Нам', valHead: 'Хүн' });
      }
      sec.bullets.push(`Өөр намд ажилладаг гэж ${int(party)} хүн (${pct(party, known.length)}%) хариулсан${names.length ? `; хамгийн олон нь ${names[0][0]} (${int(names[0][1])})` : ''}.`);
    }

    // Шилдэг урьсан хүмүүс
    const inv = new Map();
    cur.forEach((r) => { const k = r.invCode; if (!inv.has(k)) inv.set(k, { name: r.inv.name || 'Тодорхойгүй', kind: r.inv.kind, place: r.inv.place || '', n: 0 }); inv.get(k).n += 1; });
    const top = [...inv.values()].sort((a, b) => b.n - a.n || byMn(a.name, b.name)).slice(0, 10);
    sec.tables.push({ title: 'Хамгийн олон хүн урьсан 10 хүн', head: ['№', 'Урьсан хүн', 'Төрөл', 'Байршил', 'Урьсан'], widths: [0.6, 3.2, 1.6, 3, 1.1], align: ['r', 'l', 'l', 'l', 'r'],
      rows: top.map((x, i) => [i + 1, x.name, x.kind === 'member' ? 'Намын гишүүн' : x.kind === 'reg' ? 'Бүртгүүлэгч' : '', x.place, x.n]) });
    if (top[0]) sec.bullets.push(`Тэргүүлэгч: ${top[0].name} — ${int(top[0].n)} хүн урьсан.`);

    // Дэлгэрэнгүй жагсаалт (зөвхөн Excel)
    sec.sheets.push({ name: 'Бүртгүүлэгчид', head: ['№', 'Бүртгүүлсэн', 'Овог', 'Нэр', 'Хүйс', 'Нас', 'Утас', 'Хот/аймаг', 'Дүүрэг/сум', 'Хороо', 'Өөр намд ажилладаг', 'Ажилладаг нам', 'Facebook', 'Урьсан хүн', 'Урьсан хүний төрөл'],
      widths: [5, 17, 16, 16, 10, 6, 11, 14, 16, 12, 12, 22, 34, 26, 15],
      rows: cur.slice().sort((a, b) => String(a.t).localeCompare(String(b.t))).map((r, i) => {
        const a = r.addr || {};
        return [i + 1, (window.UBAdmin && window.UBAdmin.stamp ? window.UBAdmin.stamp(r.t) : r.t), r.last, r.first, r.gender || '', r.age == null ? '' : r.age, r.phone,
          a.type === 'city' ? 'Улаанбаатар' : a.aimag ? `${a.aimag} аймаг` : '', a.type === 'city' ? a.district || '' : a.soum ? `${a.soum} сум` : '', a.khoroo || '',
          r.otherParty === true ? 'Тийм' : r.otherParty === false ? 'Үгүй' : '', r.partyName || '', r.fb || '', r.inv.name || '', r.inv.kind === 'member' ? 'Намын гишүүн' : r.inv.kind === 'reg' ? 'Бүртгүүлэгч' : ''];
      }) });
    return sec;
  }

  function computeEvents(out) {
    const D = shellData();
    if (!D.ann) { out.notes.push('Арга хэмжээний өгөгдөл ачаалагдаагүй байна.'); return null; }
    const att = (D.att || []).filter((r) => inP(r.date));
    const cnt = count(D.att || [], (r) => (r.event && r.event !== 'general' ? r.event : null));
    const t = today();
    const evs = ((D.ann && D.ann.items) || []).filter((a) => a.date && inP(a.date))
      .map((a) => ({ ...a, status: a.date > t ? 'plan' : a.date === t ? 'today' : 'done', n: cnt.get(a.id) || 0 }))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    const held = evs.filter((e) => e.status !== 'plan'), uniq = new Set(att.map((r) => r.code)).size;
    const avg = held.length ? Math.round(held.reduce((s, e) => s + e.n, 0) / held.length) : 0;
    const sec = { id: 'events', title: 'Арга хэмжээ ба ирц', kpis: [], charts: [], tables: [], bullets: [], sheets: [] };
    sec.kpis = [
      { label: 'Арга хэмжээ', value: int(evs.length), sub: `${int(held.length)} зохион байгуулсан · ${int(evs.length - held.length)} төлөвлөсөн`, brand: true, n: evs.length },
      { label: 'Нийт ирц', value: int(att.length), sub: 'зургаар баталгаажуулсан', n: att.length },
      { label: 'Давхардаагүй оролцогч', value: int(uniq), sub: att.length ? `нэг хүн дунджаар ${(att.length / Math.max(1, uniq)).toFixed(1)} удаа` : '', n: uniq },
      { label: 'Дундаж ирц', value: int(avg), sub: 'нэг арга хэмжээнд', n: avg },
    ];
    sec.bullets.push(`${int(evs.length)} арга хэмжээ (${int(held.length)} зохион байгуулсан), нийт ${int(att.length)} ирц, ${int(uniq)} давхардаагүй оролцогч бүртгэгдсэн.`);
    if (!evs.length && !att.length) { sec.empty = 'Энэ хугацаанд арга хэмжээ, ирц алга.'; return sec; }
    const withN = held.filter((e) => e.n > 0).sort((a, b) => b.n - a.n).slice(0, 12);
    if (withN.length) {
      sec.charts.push({ id: 'e-att', kind: 'bar', size: 'wide', title: 'Арга хэмжээ бүрийн ирц', cats: withN.map((e) => `${dot(e.date).slice(5)} ${e.title}`), vals: withN.map((e) => e.n), unit: 'хүн', catHead: 'Арга хэмжээ', valHead: 'Ирц' });
      sec.bullets.push(`Хамгийн өндөр ирцтэй: «${withN[0].title}» (${int(withN[0].n)} хүн).`);
    }
    if (att.length) {
      const k = count(att, (r) => (r.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч'));
      const kl = [['Намын гишүүн', k.get('Намын гишүүн') || 0], ['Бүртгүүлэгч', k.get('Бүртгүүлэгч') || 0]];
      sec.charts.push({ id: 'e-kind', kind: 'donut', size: 'half', title: 'Ирцийн бүрэлдэхүүн', cats: kl.map((x) => x[0]), vals: kl.map((x) => x[1]), colors: ['E3262C', '3D4250'], catHead: 'Төрөл', valHead: 'Ирц' });
      const B = buckets(S.from, S.to), m = new Map(B.keys.map((x) => [x, 0]));
      att.forEach((r) => { const x = B.keyOf(r.date); if (x) m.set(x, m.get(x) + 1); });
      const nz = B.keys.filter((x) => m.get(x) > 0);
      if (nz.length > 1) sec.charts.push({ id: 'e-trend', kind: 'col', size: 'half', title: `Ирц — ${B.unitName} бүрээр`, cats: B.keys.map(B.label), vals: B.keys.map((x) => m.get(x)), unit: 'ирц', catHead: 'Хугацаа', valHead: 'Ирц' });
    }
    const ST = { plan: 'Төлөвлөсөн', today: 'Өнөөдөр', done: 'Зохион байгуулсан' };
    sec.tables.push({ title: 'Арга хэмжээний жагсаалт', head: ['Огноо', 'Арга хэмжээ', 'Байршил', 'Төлөв', 'Ирц'], widths: [1.75, 3.3, 2.2, 2, 0.75], align: ['l', 'l', 'l', 'l', 'r'],
      rows: evs.slice(0, 40).map((e) => [`${dot(e.date)}${e.time ? ` ${e.time}` : ''}`, e.title, e.place || '', ST[e.status], e.status === 'plan' ? '—' : e.n]),
      note: evs.length > 40 ? `Эхний 40-ийг харуулав. Бүрэн жагсаалт Excel тайланд (${int(evs.length)}).` : '' });
    sec.sheets.push({ name: 'Арга хэмжээ', head: ['№', 'Огноо', 'Цаг', 'Арга хэмжээ', 'Байршил', 'Төлөв', 'Ирц'], widths: [5, 12, 8, 40, 28, 18, 8],
      rows: evs.map((e, i) => [i + 1, e.date, e.time || '', e.title, e.place || '', ST[e.status], e.status === 'plan' ? '' : e.n]) });
    sec.sheets.push({ name: 'Ирц', head: ['№', 'Огноо', 'Арга хэмжээ', 'Нэр', 'Төрөл', 'Байршил'], widths: [5, 12, 36, 28, 15, 28],
      rows: att.slice().sort((a, b) => String(a.t).localeCompare(String(b.t))).map((r, i) => [i + 1, r.date, r.eventTitle || '', r.name || '', r.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч', r.place || '']) });
    return sec;
  }

  function computeTasks(out) {
    const D = shellData();
    const items = (window.UBCal && window.UBCal.items()) || D.tasks;
    if (!items) { out.notes.push('Ажлын хуанли ачаалагдаагүй байна.'); return null; }
    const t = today();
    const list = items.filter((x) => inP(x.date)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    const late = (x) => x.status !== 'done' && x.date < t;
    const st = (x) => (x.status === 'done' ? 'Дууссан' : late(x) ? 'Хугацаа хэтэрсэн' : x.status === 'doing' ? 'Хийгдэж буй' : 'Төлөвлөсөн');
    const done = list.filter((x) => x.status === 'done').length, overdue = list.filter(late).length;
    const avg = list.length ? Math.round(list.reduce((s, x) => s + (x.status === 'done' ? 100 : Number(x.progress) || 0), 0) / list.length) : 0;
    const sec = { id: 'tasks', title: 'Ажлын хуанли', kpis: [], charts: [], tables: [], bullets: [], sheets: [] };
    sec.kpis = [
      { label: 'Нийт ажил', value: int(list.length), sub: 'тайлант хугацаанд товлосон', brand: true, n: list.length },
      { label: 'Дууссан', value: `${pct(done, list.length)}%`, sub: `${int(done)} ажил`, n: done },
      { label: 'Дундаж биелэлт', value: `${avg}%`, sub: 'биелэлтийн хувиар', n: avg },
      { label: 'Хугацаа хэтэрсэн', value: int(overdue), sub: overdue ? 'анхаарах шаардлагатай' : 'хоцорсон ажил алга', n: overdue },
    ];
    sec.bullets.push(`${int(list.length)} ажлаас ${int(done)} нь (${pct(done, list.length)}%) дууссан, дундаж биелэлт ${avg}%${overdue ? `; ${int(overdue)} ажлын хугацаа хэтэрсэн` : ''}.`);
    if (!list.length) { sec.empty = 'Энэ хугацаанд товлосон ажил алга.'; return sec; }
    const order = ['Дууссан', 'Хийгдэж буй', 'Төлөвлөсөн', 'Хугацаа хэтэрсэн'], cs = count(list, st);
    const sl = order.map((k) => [k, cs.get(k) || 0]).filter((x) => x[1] > 0);
    sec.charts.push({ id: 't-status', kind: 'donut', size: 'half', title: 'Ажлын төлөв', cats: sl.map((x) => x[0]), vals: sl.map((x) => x[1]), colors: sl.map((x) => ({ 'Дууссан': '1E9E6A', 'Хийгдэж буй': '2F7DD1', 'Төлөвлөсөн': '9AA1AE', 'Хугацаа хэтэрсэн': 'E3262C' }[x[0]])), catHead: 'Төлөв', valHead: 'Ажил' });
    const own = new Map();
    list.forEach((x) => { const k = (x.owner || '').trim() || 'Хариуцагчгүй'; if (!own.has(k)) own.set(k, { n: 0, d: 0 }); own.get(k).n += 1; if (x.status === 'done') own.get(k).d += 1; });
    const ol = [...own.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10);
    if (ol.length > 1 || (ol[0] && ol[0][0] !== 'Хариуцагчгүй')) {
      sec.charts.push({ id: 't-owner', kind: 'bar', size: 'half', title: 'Хариуцагчаар — биелэлт (%)', cats: ol.map((x) => x[0]), vals: ol.map((x) => pct(x[1].d, x[1].n)), unit: '%', max: 100, catHead: 'Хариуцагч', valHead: 'Дууссан %' });
    }
    const lateList = list.filter(late);
    if (lateList.length) sec.tables.push({ title: 'Хугацаа хэтэрсэн ажил', head: ['Огноо', 'Ажил', 'Хариуцагч', 'Биелэлт'], widths: [1.3, 4.2, 2.2, 1.1], align: ['l', 'l', 'l', 'r'], rows: lateList.slice(0, 30).map((x) => [dot(x.date), x.title, x.owner || '', `${Number(x.progress) || 0}%`]) });
    sec.tables.push({ title: 'Ажлын жагсаалт', head: ['Огноо', 'Ажил', 'Хариуцагч', 'Төлөв', 'Биелэлт'], widths: [1.3, 3.8, 2, 1.9, 1], align: ['l', 'l', 'l', 'l', 'r'],
      rows: list.slice(0, 40).map((x) => [dot(x.date), x.title, x.owner || '', st(x), `${x.status === 'done' ? 100 : Number(x.progress) || 0}%`]),
      note: list.length > 40 ? `Эхний 40-ийг харуулав. Бүрэн жагсаалт Excel тайланд (${int(list.length)}).` : '' });
    sec.sheets.push({ name: 'Ажлууд', head: ['№', 'Огноо', 'Цаг', 'Ажил', 'Хариуцагч', 'Төлөв', 'Биелэлт %', 'Тэмдэглэл'], widths: [5, 12, 8, 40, 22, 18, 10, 40],
      rows: list.map((x, i) => [i + 1, x.date, x.time || '', x.title, x.owner || '', st(x), x.status === 'done' ? 100 : Number(x.progress) || 0, x.note || '']) });
    return sec;
  }

  function computeSurveys(out) {
    const items = window.UBSurvey && window.UBSurvey.items();
    if (!items) { out.notes.push('Судалгааны өгөгдөл ачаалагдаагүй байна.'); return null; }
    const ST = { open: 'Нээлттэй', closed: 'Хаасан', draft: 'Ноорог' };
    const list = items.slice().sort((a, b) => (b.responses || 0) - (a.responses || 0));
    const total = list.reduce((s, x) => s + (x.responses || 0), 0), open = list.filter((x) => x.status === 'open').length;
    const sec = { id: 'surveys', title: 'Судалгаа', kpis: [], charts: [], tables: [], bullets: [], sheets: [], lead: 'Судалгааны хариултын тоо бүх хугацааных (тайлант хугацаагаар шүүгдэхгүй).' };
    sec.kpis = [
      { label: 'Судалгаа', value: int(list.length), sub: `${int(open)} нээлттэй`, brand: true, n: list.length },
      { label: 'Нийт хариулт', value: int(total), sub: 'бүх судалгаагаар', n: total },
      { label: 'Дундаж хариулт', value: int(list.length ? Math.round(total / list.length) : 0), sub: 'нэг судалгаанд', n: 0 },
      { label: 'Гишүүдэд зориулсан', value: int(list.filter((x) => x.audience !== 'public').length), sub: `${int(list.filter((x) => x.audience === 'public').length)} нийтэд нээлттэй`, n: 0 },
    ];
    sec.bullets.push(`${int(list.length)} судалгаанд нийт ${int(total)} хариулт ирсэн; ${int(open)} судалгаа нээлттэй байна.`);
    if (!list.length) { sec.empty = 'Судалгаа үүсгээгүй байна.'; return sec; }
    const withR = list.filter((x) => x.responses > 0).slice(0, 10);
    if (withR.length) sec.charts.push({ id: 's-resp', kind: 'bar', size: 'wide', title: 'Судалгаа бүрийн хариулт', cats: withR.map((x) => x.title), vals: withR.map((x) => x.responses), unit: 'хариулт', catHead: 'Судалгаа', valHead: 'Хариулт' });
    sec.tables.push({ title: 'Судалгааны жагсаалт', head: ['Судалгаа', 'Хүрээ', 'Төлөв', 'Хариулт'], widths: [4.6, 1.8, 1.4, 1.1], align: ['l', 'l', 'l', 'r'],
      rows: list.map((x) => [x.title, x.audience === 'public' ? 'Нийтэд' : 'Гишүүдэд', ST[x.status] || x.status, x.responses || 0]) });
    sec.sheets.push({ name: 'Судалгаа', head: ['№', 'Судалгаа', 'Хүрээ', 'Нэргүй', 'Төлөв', 'Асуулт', 'Хариулт'], widths: [5, 44, 12, 9, 12, 9, 10],
      rows: list.map((x, i) => [i + 1, x.title, x.audience === 'public' ? 'Нийтэд' : 'Гишүүдэд', x.anon ? 'Тийм' : 'Үгүй', ST[x.status] || x.status, (x.questions || []).length, x.responses || 0]) });
    return sec;
  }

  function computeLeaders(out) {
    const rows = S.leaders;
    if (!rows) { out.notes.push('Ахлагчдын бүртгэл ачаалагдаагүй байна.'); return null; }
    const sec = { id: 'leaders', title: '21 аймгийн ахлагчид', kpis: [], charts: [], tables: [], bullets: [], sheets: [], lead: 'Ахлагчдын бүртгэл нь хамгийн сүүлд оруулсан Excel-ийн байдлаар (тайлант хугацаагаар шүүгдэхгүй).' };
    const n = rows.length, aim = count(rows, (r) => r.aimag || null), g = count(rows, (r) => r.gender || null);
    const ages = rows.map((r) => r.age).filter((a) => a != null);
    sec.kpis = [
      { label: 'Нийт ахлагч', value: int(n), sub: `1,000 зорилтын ${pct(n, 1000)}%`, brand: true, n },
      { label: 'Аймаг', value: `${aim.size}/21`, sub: 'бүртгэлтэй аймаг', n: aim.size },
      { label: 'Эмэгтэй', value: `${pct(g.get('Эмэгтэй') || 0, (g.get('Эмэгтэй') || 0) + (g.get('Эрэгтэй') || 0))}%`, sub: `${int(g.get('Эмэгтэй') || 0)} хүн`, n: 0 },
      { label: 'Дундаж нас', value: ages.length ? String(Math.round(ages.reduce((a, b) => a + b, 0) / ages.length)) : '—', sub: `${int(ages.length)} хүний насаар`, n: 0 },
    ];
    sec.bullets.push(`21 аймгийн ахлагчийн бүртгэлд ${int(n)} хүн (1,000 зорилтын ${pct(n, 1000)}%), ${aim.size} аймгаас.`);
    if (!n) { sec.empty = 'Ахлагчдын бүртгэл оруулаагүй байна.'; return sec; }
    const al = [...aim.entries()].sort((a, b) => b[1] - a[1] || byMn(a[0], b[0]));
    sec.charts.push({ id: 'l-aimag', kind: 'bar', size: 'wide', title: 'Аймгаар', cats: al.map((x) => x[0]), vals: al.map((x) => x[1]), unit: 'хүн', catHead: 'Аймаг', valHead: 'Ахлагч' });
    sec.sheets.push({ name: 'Ахлагчид (аймгаар)', head: ['№', 'Аймаг', 'Ахлагч', 'Эмэгтэй', 'Эрэгтэй'], widths: [5, 22, 10, 10, 10],
      rows: al.map(([a, c], i) => [i + 1, a, c, rows.filter((r) => r.aimag === a && r.gender === 'Эмэгтэй').length, rows.filter((r) => r.aimag === a && r.gender === 'Эрэгтэй').length]) });
    return sec;
  }

  function compute() {
    const out = { sections: [], notes: [] };
    const F = { members: computeMembers, events: computeEvents, tasks: computeTasks, surveys: computeSurveys, leaders: computeLeaders };
    SECTIONS.forEach(([id]) => { if (S.secs.has(id)) { const s = F[id](out); if (s) out.sections.push(s); } });
    // Нүүрний 4 үзүүлэлт: хэсэг бүрийн эхний үзүүлэлтээс
    const IC = { members: 'users', events: 'calendar', tasks: 'calcheck', surveys: 'survey', leaders: 'network' };
    out.top = out.sections.slice(0, 4).map((s, i) => ({ ...s.kpis[0], icon: IC[s.id], sub: s.title, brand: i === 0 }));
    return out;
  }

  /* ---------- График (canvas → PNG) ---------- */
  let FONTF = 'Onest, Inter, system-ui, sans-serif';
  const hex = (h) => `#${h}`;
  const trunc = (ctx, s, w) => { s = String(s); if (ctx.measureText(s).width <= w) return s; while (s.length > 1 && ctx.measureText(`${s}…`).width > w) s = s.slice(0, -1); return `${s}…`; };
  function rr(ctx, x, y, w, h, r, top) {
    r = Math.max(0, Math.min(r, w / 2, h)); ctx.beginPath();
    if (top) { ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h); }
    else { ctx.moveTo(x, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x, y + h); }
    ctx.closePath();
  }
  const niceMax = (m) => { const raw = Math.max(1, m) / 4; const p = 10 ** Math.floor(Math.log10(raw)); const f = raw / p; const step = Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p); return step * 4; };
  function draw(ch) {
    const wide = ch.size === 'wide';
    const W = wide ? 1400 : 680;
    const H = ch.kind === 'bar' ? Math.max(wide ? 250 : 300, 140 + ch.cats.length * (wide ? 46 : 44)) : wide ? 560 : 480;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = hex(C.ink); ctx.font = `700 30px ${FONTF}`; ctx.fillText(ch.title, 28, 50);
    const total = ch.vals.reduce((a, b) => a + b, 0);
    ctx.fillStyle = hex(C.muted); ctx.font = `500 21px ${FONTF}`;
    ctx.fillText(ch.kind === 'line' ? `${int(ch.vals[0])} → ${int(ch.vals[ch.vals.length - 1])}` : ch.unit === '%' ? '' : `Нийт ${int(total)}${ch.unit ? ` ${ch.unit}` : ''}`, 28, 82);
    const top = 112, bot = H - 26;
    if (ch.kind === 'donut') {
      const cx = Math.min(W * 0.32, 220), cy = top + (bot - top) / 2, R = Math.min((bot - top) / 2, 170), r0 = R * 0.6;
      let a = -Math.PI / 2;
      ch.vals.forEach((v, i) => {
        if (!v) return; const da = (v / (total || 1)) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(cx, cy, R, a, a + da); ctx.arc(cx, cy, r0, a + da, a, true); ctx.closePath();
        ctx.fillStyle = hex((ch.colors || PALETTE)[i % (ch.colors || PALETTE).length]); ctx.fill();
        ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.stroke(); a += da;
      });
      if (!total) { ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.arc(cx, cy, r0, Math.PI * 2, 0, true); ctx.fillStyle = '#EEF0F4'; ctx.fill(); }
      ctx.textAlign = 'center'; ctx.fillStyle = hex(C.ink); ctx.font = `800 44px ${FONTF}`; ctx.fillText(int(total), cx, cy + 10);
      ctx.fillStyle = hex(C.muted); ctx.font = `500 19px ${FONTF}`; ctx.fillText('нийт', cx, cy + 38); ctx.textAlign = 'left';
      const lx = cx + R + 44, lw = W - lx - 24; let ly = cy - (ch.cats.length * 62) / 2 + 22;
      ch.cats.forEach((c, i) => {
        ctx.fillStyle = hex((ch.colors || PALETTE)[i % (ch.colors || PALETTE).length]); rr(ctx, lx, ly - 16, 18, 18, 5); ctx.fill();
        ctx.fillStyle = hex(C.slate); ctx.font = `600 22px ${FONTF}`; ctx.fillText(trunc(ctx, c, lw - 30), lx + 30, ly);
        ctx.fillStyle = hex(C.ink); ctx.font = `800 26px ${FONTF}`; const vtx = int(ch.vals[i]); ctx.fillText(vtx, lx + 30, ly + 32);
        const vw = ctx.measureText(vtx).width; ctx.fillStyle = hex(C.muted); ctx.font = `600 20px ${FONTF}`; ctx.fillText(`${pct(ch.vals[i], total)}%`, lx + 30 + vw + 10, ly + 32);
        ly += 62;
      });
    } else if (ch.kind === 'bar') {
      ctx.font = `500 21px ${FONTF}`;
      const labW = Math.min(W * (wide ? 0.34 : 0.4), Math.max(...ch.cats.map((c) => ctx.measureText(String(c)).width)) + 12);
      const x0 = 28 + labW + 14, x1 = W - 86, rowH = Math.min(wide ? 46 : 52, (bot - top) / ch.cats.length), bh = Math.min(26, rowH * 0.6);
      const max = ch.max || Math.max(1, ...ch.vals);
      ch.cats.forEach((c, i) => {
        const y = top + i * rowH + rowH / 2;
        ctx.fillStyle = hex(C.slate); ctx.font = `500 21px ${FONTF}`; ctx.textAlign = 'right'; ctx.fillText(trunc(ctx, c, labW), x0 - 14, y + 7); ctx.textAlign = 'left';
        ctx.fillStyle = '#F1F3F6'; rr(ctx, x0, y - bh / 2, x1 - x0, bh, 4); ctx.fill();
        const w = ((x1 - x0) * ch.vals[i]) / max;
        if (w > 0) { ctx.fillStyle = hex(i === 0 && ch.unit !== '%' ? C.red : ch.color || 'EE6A6E'); rr(ctx, x0, y - bh / 2, Math.max(w, 4), bh, 4); ctx.fill(); }
        ctx.fillStyle = hex(C.ink); ctx.font = `700 21px ${FONTF}`; ctx.fillText(`${int(ch.vals[i])}${ch.unit === '%' ? '%' : ''}`, x1 + 12, y + 7);
      });
    } else {
      const max = niceMax(Math.max(1, ...ch.vals)), x0 = 74, x1 = W - 24, n = ch.vals.length;
      const yv = (v) => bot - 30 - ((bot - 30 - top) * v) / max;
      ctx.font = `500 19px ${FONTF}`;
      for (let k = 0; k <= 4; k += 1) {
        const v = (max * k) / 4, y = yv(v);
        ctx.strokeStyle = k ? hex(C.grid) : '#C9CED8'; ctx.lineWidth = k ? 1 : 1.5; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        ctx.fillStyle = hex(C.muted); ctx.textAlign = 'right'; ctx.fillText(int(Math.round(v * 10) / 10), x0 - 12, y + 6); ctx.textAlign = 'left';
      }
      const step = (x1 - x0) / n, every = Math.max(1, Math.ceil(n / (wide ? 14 : 7)));
      ctx.fillStyle = hex(C.muted); ctx.textAlign = 'center';
      let lastX = -1e9; ch.cats.forEach((c, i) => { const x = x0 + step * i + step / 2; if ((i % every === 0 || i === n - 1) && x - lastX >= step * every * 0.9) { ctx.fillText(trunc(ctx, c, step * every - 6), x, bot); lastX = x; } });
      ctx.textAlign = 'left';
      if (ch.kind === 'line') {
        const pts = ch.vals.map((v, i) => [x0 + step * i + step / 2, yv(v)]);
        const grd = ctx.createLinearGradient(0, top, 0, bot - 30); grd.addColorStop(0, 'rgba(227,38,44,0.18)'); grd.addColorStop(1, 'rgba(227,38,44,0.01)');
        ctx.beginPath(); ctx.moveTo(pts[0][0], yv(0)); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(pts[pts.length - 1][0], yv(0)); ctx.closePath(); ctx.fillStyle = grd; ctx.fill();
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.strokeStyle = hex(C.red); ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
        const [lx, ly] = pts[pts.length - 1]; ctx.beginPath(); ctx.arc(lx, ly, 8, 0, Math.PI * 2); ctx.fillStyle = hex(C.red); ctx.fill(); ctx.strokeStyle = '#FFF'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = hex(C.ink); ctx.font = `800 24px ${FONTF}`; ctx.textAlign = 'right'; ctx.fillText(int(ch.vals[n - 1]), lx - 14, ly - 14); ctx.textAlign = 'left';
      } else {
        const bw = Math.max(3, Math.min(64, step * 0.68)), mi = ch.vals.reduce((bi, v, i) => (v > ch.vals[bi] ? i : bi), 0);
        ch.vals.forEach((v, i) => {
          if (!v) return; const x = x0 + step * i + (step - bw) / 2, y = yv(v);
          ctx.fillStyle = hex(i === mi ? C.red : 'F08A8D'); rr(ctx, x, y, bw, yv(0) - y, Math.min(6, bw / 2), true); ctx.fill();
          if (ch.labels === 'all' || n <= 16 || i === mi) { ctx.fillStyle = hex(C.ink); ctx.font = `700 19px ${FONTF}`; ctx.textAlign = 'center'; ctx.fillText(int(v), x + bw / 2, y - 9); ctx.textAlign = 'left'; }
        });
      }
    }
    return cv;
  }
  const png = (cv) => new Promise((res) => cv.toBlob((b) => b.arrayBuffer().then((ab) => res(new Uint8Array(ab))), 'image/png'));

  /* ---------- Урьдчилан харах ---------- */
  let prevT = 0;
  function preview() {
    clearTimeout(prevT);
    prevT = setTimeout(() => {
      const box = $('rep-prev'); if (!box || !box.isConnected) return;
      syncControls();
      const R = compute();
      $('rep-period').textContent = `${periodLabel()} · ${span(S.from, S.to)} хоног`;
      const parts = [];
      if (R.top.length) { const k = el('div', 'adm-kpis rep-kpis'); UI.kpis(k, R.top.map((x) => ({ icon: x.icon, label: x.label, value: x.value, sub: x.sub, brand: x.brand }))); parts.push(k); }
      const charts = R.sections.flatMap((s) => s.charts.map((c) => ({ ...c, sec: s.title })));
      if (charts.length) {
        const g = el('div', 'rep-charts');
        charts.forEach((c) => { const f = el('figure', `rep-fig${c.size === 'wide' ? ' is-wide' : ''}`); const cv = draw(c); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `${c.title}: ${c.cats.map((x, i) => `${x} ${c.vals[i]}`).slice(0, 12).join(', ')}`); f.append(cv, el('figcaption', null, c.sec)); g.append(f); });
        parts.push(g);
      } else parts.push(el('p', 'adm-empty adm-pad', R.sections.length ? 'Энэ хугацаанд графикаар харуулах өгөгдөл алга. Хугацаагаа өргөтгөөд үзнэ үү.' : 'Тайланд орох хэсгээ сонгоно уу.'));
      if (R.notes.length) parts.push(el('p', 'adm-note', R.notes.join(' ')));
      box.replaceChildren(...parts);
    }, 80);
  }

  /* ---------- Word ---------- */
  async function buildDocx() {
    const R = compute();
    const logo = await fetch('/logo.png?v=20261120-2', { credentials: 'same-origin' }).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? new Uint8Array(b) : null)).catch(() => null);
    const now = new Date();
    const blocks = [{ t: 'cover', logo, kicker: 'SDS · Нэгдсэн хяналтын систем', title: 'Үйл ажиллагааны тайлан', subtitle: `${periodLabel()} (${span(S.from, S.to)} хоног)`,
      meta: `Бэлтгэсэн: ${dot(ymd(now))} ${p2(now.getHours())}:${p2(now.getMinutes())}   ·   Хамрах хүрээ: ${R.sections.map((s) => s.title).join(', ') || '—'}   ·   Дотоод хэрэгцээнд — хувийн мэдээлэл агуулна` }];
    if (R.top.length) blocks.push({ t: 'kpis', items: R.top });
    const bl = R.sections.flatMap((s) => s.bullets.slice(0, 2));
    if (bl.length) { blocks.push({ t: 'h2', text: 'Гол дүгнэлт' }, { t: 'bullets', items: bl }); }
    for (const s of R.sections) {
      blocks.push({ t: 'h1', text: s.title });
      if (s.lead) blocks.push({ t: 'note', text: s.lead });
      blocks.push({ t: 'kpis', items: s.kpis });
      if (s.empty) { blocks.push({ t: 'p', text: s.empty, muted: true }); continue; }
      if (s.bullets.length > 1) blocks.push({ t: 'bullets', items: s.bullets.slice(1) });
      const halves = [];
      const flush = async () => { if (!halves.length) return; const items = []; for (const c of halves) items.push({ png: await png(draw(c)), w: halves.length > 1 ? 8.2 : 11 }); blocks.push(halves.length > 1 ? { t: 'imgs', items } : { t: 'img', png: items[0].png, w: 11 }); halves.length = 0; };
      for (const c of s.charts) {
        if (c.size === 'wide') { await flush(); blocks.push({ t: 'img', png: await png(draw(c)), w: 17 }); }
        else { halves.push(c); if (halves.length === 2) await flush(); }
      }
      await flush();
      s.tables.forEach((t) => blocks.push({ t: 'table', ...t }));
    }
    blocks.push({ t: 'h2', text: 'Тайлбар' }, { t: 'bullets', items: [
      'Тайланг админ хэсгийн өгөгдлөөс хөтөч дээр автоматаар бэлтгэв; тоонууд бэлтгэсэн мөчийн байдлаар.',
      'Хувь (%)-ийг бүхэл тоо хүртэл тоймлосон тул нийлбэр 100%-иас бага зэрэг зөрж болно.',
      'Ирц нь гишүүд камерын зургаар баталгаажуулсан бүртгэл; нэг хүн хэд хэдэн арга хэмжээнд оролцож болно.',
      ...R.notes] });
    const title = `Үйл ажиллагааны тайлан ${periodLabel()}`;
    return window.UBOoxml.docx({ title, header: `SDS · Үйл ажиллагааны тайлан · ${periodLabel()}`, footer: 'Дотоод хэрэгцээнд', blocks });
  }

  /* ---------- Excel ---------- */
  function buildXlsx() {
    const R = compute(), X = window.UBOoxml.X, CN = window.UBOoxml.colName;
    const now = new Date();
    const main = { name: 'Тайлан', cols: [34, 16, 12, 3, 12, 12, 12, 12, 12, 12, 12, 12], cells: [], merges: [], heights: {}, charts: [], grid: false, landscape: true };
    const put = (r, c, v, s) => main.cells.push([r, c, v, s || 0]);
    let r = 1;
    put(r, 0, 'Үйл ажиллагааны тайлан', X.title); main.merges.push(`A${r}:L${r}`); main.heights[r] = 34; r += 1;
    put(r, 0, `SDS · Нэгдсэн хяналтын систем · ${periodLabel()} (${span(S.from, S.to)} хоног) · бэлтгэсэн ${dot(ymd(now))} ${p2(now.getHours())}:${p2(now.getMinutes())}`, X.sub); main.merges.push(`A${r}:L${r}`); r += 2;
    const bl = R.sections.flatMap((s) => s.bullets.slice(0, 2));
    if (bl.length) {
      put(r, 0, 'Гол дүгнэлт', X.band); main.merges.push(`A${r}:L${r}`); main.heights[r] = 24; r += 1;
      bl.forEach((b) => { put(r, 0, `•  ${b}`, X.wrap); main.merges.push(`A${r}:L${r}`); main.heights[r] = b.length > 120 ? 32 : 18; r += 1; });
      r += 1;
    }
    R.sections.forEach((s) => {
      put(r, 0, s.title, X.band); main.merges.push(`A${r}:L${r}`); main.heights[r] = 26; r += 1;
      if (s.lead) { put(r, 0, s.lead, X.muted); main.merges.push(`A${r}:L${r}`); r += 1; }
      // Үзүүлэлт — 4 нүд хэвтээ (A, B:C, E:G, H:J … биш, энгийн жагсаалт)
      put(r, 0, 'Үзүүлэлт', X.head); put(r, 1, 'Утга', X.head); put(r, 2, 'Тайлбар', X.head); main.merges.push(`C${r}:L${r}`); r += 1;
      s.kpis.forEach((k) => {
        const num = /^[\d,]+$/.test(String(k.value)) ? Number(String(k.value).replace(/,/g, '')) : /^\d+%$/.test(String(k.value)) ? Number(String(k.value).slice(0, -1)) / 100 : k.value;
        put(r, 0, k.label, X.bold); put(r, 1, num, typeof num === 'number' ? (/%$/.test(String(k.value)) ? X.pctCell : X.numCell) : X.cell); put(r, 2, k.sub || '', X.muted); main.merges.push(`C${r}:L${r}`); r += 1;
      });
      r += 1;
      if (s.empty) { put(r, 0, s.empty, X.muted); r += 2; return; }
      s.charts.forEach((ch) => {
        const n = ch.cats.length, hcm = ch.kind === 'bar' ? Math.max(6.5, 1.6 + n * 0.62) : ch.kind === 'donut' ? 7 : 7.5;
        put(r, 0, ch.catHead || 'Ангилал', X.head); put(r, 1, ch.valHead || 'Тоо', X.head);
        const donut = ch.kind === 'donut', total = ch.vals.reduce((a, b) => a + b, 0);
        if (donut) put(r, 2, 'Хувь', X.head);
        const r1 = r + 1;
        ch.cats.forEach((c, i) => { put(r1 + i, 0, String(c), X.cell); put(r1 + i, 1, ch.vals[i], X.numCell); if (donut) put(r1 + i, 2, total ? ch.vals[i] / total : 0, X.pctCell); });
        main.charts.push({ kind: ch.kind === 'donut' ? 'doughnut' : ch.kind, title: ch.title, cats: ch.cats.map(String), vals: ch.vals, catCol: 0, valCol: 1, r1, colors: ch.colors || PALETTE, color: 'E3262C', name: ch.valHead || ch.title,
          anchor: { c: 4, r: r - 1, w: 15.5, h: hcm } });
        r += Math.max(n + 2, Math.ceil(hcm / 0.53) + 2);
      });
      s.tables.forEach((t) => {
        put(r, 0, t.title, X.bold); r += 1;
        const cols = t.head.length;
        // Хүснэгт A–L-д: эхний багана A, үлдсэнийг B, C, E… руу
        const W = main.cols, totW = W.reduce((a, b) => a + b, 0), tw = t.widths || t.head.map(() => 1), sumW = tw.reduce((a, b) => a + b, 0);
        const pos = [0]; let acc = 0;
        for (let i = 1; i < cols; i += 1) {
          acc += tw[i - 1] / sumW; const target = acc * totW; let best = pos[i - 1] + 1, bd = 1e9, cum = 0;
          for (let c = 0; c < W.length; c += 1) { cum += W[c]; const d = Math.abs(cum - target); if (c + 1 > pos[i - 1] && c + 1 <= W.length - (cols - i) && d < bd) { bd = d; best = c + 1; } }
          pos.push(best);
        }
        t.head.forEach((h, i) => { put(r, pos[i], h, X.head); const end = i + 1 < cols ? pos[i + 1] - 1 : 11; if (end > pos[i]) main.merges.push(`${CN(pos[i])}${r}:${CN(end)}${r}`); }); r += 1;
        t.rows.forEach((row) => {
          row.forEach((v, i) => { put(r, pos[i], v, typeof v === 'number' ? X.numCell : X.cell); const end = i + 1 < cols ? pos[i + 1] - 1 : 11; if (end > pos[i]) main.merges.push(`${CN(pos[i])}${r}:${CN(end)}${r}`); });
          r += 1;
        });
        if (t.note) { put(r, 0, t.note, X.muted); r += 1; }
        r += 1;
      });
      r += 1;
    });
    if (R.notes.length) { put(r, 0, R.notes.join(' '), X.muted); main.merges.push(`A${r}:L${r}`); }
    const sheets = [main];
    R.sections.forEach((s) => s.sheets.forEach((d) => {
      const sh = { name: d.name, cols: d.widths, cells: [], merges: [], heights: { 1: 26 }, freeze: 2 };
      sh.cells.push([1, 0, `${d.name} · ${periodLabel()}`, X.title]); sh.merges.push(`A1:${CN(d.head.length - 1)}1`);
      d.head.forEach((h, i) => sh.cells.push([2, i, h, X.head]));
      d.rows.forEach((row, ri) => row.forEach((v, i) => sh.cells.push([ri + 3, i, v, typeof v === 'number' ? X.num : 0])));
      if (d.rows.length) sh.filter = `A2:${CN(d.head.length - 1)}${d.rows.length + 2}`;
      sheets.push(sh);
    }));
    return window.UBOoxml.xlsx({ title: `Үйл ажиллагааны тайлан ${periodLabel()}`, sheets });
  }

  /* ---------- UI ---------- */
  function syncControls() {
    document.querySelectorAll('#rep-build [data-rp]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rp === S.preset)));
    const f = $('rep-from'), t = $('rep-to');
    if (f && document.activeElement !== f) f.value = S.from;
    if (t && document.activeElement !== t) t.value = S.to;
  }
  function status(msg, bad) { const s = $('rep-status'); s.textContent = msg || ''; s.classList.toggle('is-bad', !!bad); }
  async function make(kind, btn) {
    if (S.busy) return;
    if (!S.secs.size) { status('Тайланд орох дор хаяж нэг хэсэг сонгоно уу.', true); return; }
    if (S.from > S.to) { status('Эхлэх огноо дуусах огнооноос хойш байна.', true); return; }
    S.busy = true; btn.disabled = true; status('Өгөгдөл ачаалж, тайлан бэлдэж байна…');
    try {
      await ensure();
      if (document.fonts && document.fonts.load) await Promise.all([document.fonts.load(`700 30px ${FONTF}`), document.fonts.load(`500 21px ${FONTF}`)]).catch(() => null);
      const blob = kind === 'docx' ? await buildDocx() : buildXlsx();
      const name = `tailan_${S.from}_${S.to}.${kind}`;
      window.UBOoxml.save(blob, name);
      status(`«${name}» бэлэн боллоо (${Math.max(1, Math.round(blob.size / 1024))} КБ).`);
    } catch (e) {
      console.error(e); status('Тайлан бэлдэхэд алдаа гарлаа. Хуудсыг шинэчлээд дахин оролдоно уу.', true);
    } finally { S.busy = false; btn.disabled = false; }
  }
  let mounted = false;
  function mount() {
    const root = $('rep-build'); if (!root) return;
    if (!mounted) {
      mounted = true;
      FONTF = getComputedStyle(document.body).fontFamily || FONTF;
      const seg = $('rep-periods');
      PRESETS.forEach(([k, lab]) => { const b = el('button', null, lab); b.type = 'button'; b.dataset.rp = k; b.addEventListener('click', () => { applyPreset(k); ensure().then(preview); preview(); }); seg.append(b); });
      const secs = $('rep-secs');
      SECTIONS.forEach(([k, lab]) => {
        const l = el('label', 'rep-chip'); const i = el('input'); i.type = 'checkbox'; i.value = k; i.checked = S.secs.has(k);
        i.addEventListener('change', () => { if (i.checked) S.secs.add(k); else S.secs.delete(k); ensure().then(preview); preview(); });
        l.append(i, el('span', null, lab)); secs.append(l);
      });
      const onDate = () => { const f = $('rep-from').value, t = $('rep-to').value; if (f && t) { S.from = f; S.to = t; S.preset = 'custom'; preview(); } };
      $('rep-from').addEventListener('change', onDate); $('rep-to').addEventListener('change', onDate);
      $('rep-docx').addEventListener('click', (e) => make('docx', e.currentTarget));
      $('rep-xlsx').addEventListener('click', (e) => make('xlsx', e.currentTarget));
      ['adm:rows', 'adm:att', 'adm:ann', 'adm:tasks', 'adm:surveys'].forEach((ev) => document.addEventListener(ev, () => { if (root.offsetParent) preview(); }));
      applyPreset(S.preset);
    }
    ensure().then(preview); preview();
  }
  window.UBReport = { mount, _compute: compute, _state: S };
})();

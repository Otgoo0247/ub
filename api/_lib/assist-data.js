/*
 * AI туслахын хэрэгслүүд (tools) — системийн өгөгдлөөс НЭГТГЭСЭН мэдээлэл буцаана.
 * Утас, РД, Facebook, нууц үг, нэвтрэх нэр ЗЭРЭГ ХУВИЙН МЭДЭЭЛЭЛ ХЭЗЭЭ Ч БУЦААХГҮЙ — зөвхөн нэр, байршил, тоо.
 * Бүсийн админд бүх өгөгдөл тухайн бүсээр шүүгдэнэ (sc — бүсийн код эсвэл null).
 */
const { pipeline, open, KEYS } = require('./store');
const { liveMembers } = require('./live');
const { normalizeInvite, fmtInvite } = require('./members');
const { UB, REGIONS, regionOfAddr } = require('./regions');
const { listAnnouncements, todayUB } = require('./ann');
const P = require('./points');

const flat2 = (f) => { const o = []; for (let i = 0; i + 1 < (f || []).length; i += 2) o.push([f[i], f[i + 1]]); return o; };
const isoDay = (iso) => (iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10) : '');
const sinceOf = (days) => (days ? new Date(Date.now() - Number(days) * 86400000).toISOString() : null);
const placeOf = (a) => (!a ? '' : a.type === 'city' ? `${a.district}, ${a.khoroo}` : a.type === 'aimag' ? `${a.aimag} аймаг, ${a.soum} сум` : '');
const regName = (id) => ((REGIONS || []).find((r) => r.id === id) || {}).name || id || '';
const countBy = (arr, fn) => { const m = {}; arr.forEach((x) => { const k = fn(x) || 'Тодорхойгүй'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, n })); };

async function regs(sc) {
  const [raw] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
  return (raw || []).map((s) => open(s)).filter((r) => r && r.own).map((r) => ({ ...r, region: regionOfAddr(r.addr || {}) })).filter((r) => !sc || r.region === sc);
}
async function members(sc) {
  if (sc && sc !== UB) return [];
  const live = await liveMembers();
  const out = [];
  Object.entries(live.khoroo || {}).forEach(([code, list]) => {
    const meta = (live.meta || {})[code] || {};
    (list || []).forEach((m) => out.push({ name: m.n || '', gender: m.g || '', age: m.a || null, status: m.s || '', cell: m.u || '', district: meta.district || '', khoroo: meta.name || '', code: m.i ? fmtInvite(normalizeInvite(m.i)) : '' }));
  });
  return out;
}

async function attendanceOf(sc) {
  const [f] = await pipeline([['HGETALL', 'ubatt:v1:meta']]);
  let A = flat2(f).map(([, v]) => open(v)).filter(Boolean);
  if (sc) { const ok = new Set([...(await regs(sc)).map((r) => normalizeInvite(r.own)), ...(await members(sc)).map((m) => normalizeInvite(m.code))]); A = A.filter((a) => ok.has(normalizeInvite(a.code || ''))); }
  return A;
}

/* ---------- Хэрэгслүүд ---------- */
const TOOLS = [
  { name: 'overview', description: 'Системийн ерөнхий тойм: намын гишүүд, урилгаар бүртгүүлэгчид, сүүлийн 7/30 хоногийн бүртгэл, өнөөдрийн ирц, оноо, нээлттэй судалгаа, ойрын арга хэмжээ. Асуулт ерөнхий бол эхлээд үүнийг дууд.', input_schema: { type: 'object', properties: {} } },
  { name: 'registrations', description: 'Урилгаар бүртгүүлэгчдийн статистик. group_by: day (өдрөөр), district (дүүрэг/аймгаар), khoroo (хороо/сумаар), region (бүсээр), inviter (урьсан хүнээр), gender, party (өөр намд ажилладаг эсэх). days — сүүлийн хэдэн хоног (хоосон бол бүх хугацаа).', input_schema: { type: 'object', properties: { group_by: { type: 'string', enum: ['day', 'district', 'khoroo', 'region', 'inviter', 'gender', 'party'] }, days: { type: 'integer', minimum: 1, maximum: 3650 }, limit: { type: 'integer', minimum: 1, maximum: 60 } }, required: ['group_by'] } },
  { name: 'members', description: 'Намын гишүүдийн бүтэц (Улаанбаатар). group_by: district, khoroo, status (төлөв), gender, age (насны бүлэг), cell (үүр).', input_schema: { type: 'object', properties: { group_by: { type: 'string', enum: ['district', 'khoroo', 'status', 'gender', 'age', 'cell'] }, district: { type: 'string', description: 'Зөвхөн энэ дүүргээр шүүх (заавал биш)' }, limit: { type: 'integer', minimum: 1, maximum: 60 } }, required: ['group_by'] } },
  { name: 'find_people', description: 'Нэр эсвэл урилгын кодоор гишүүн, бүртгүүлэгч хайна. Нэр, төрөл, байршил, урьсан хүний тоо, оноо буцаана (утас, РД буцаахгүй).', input_schema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, required: ['query'] } },
  { name: 'attendance', description: 'Ирцийн статистик. group_by: event (арга хэмжээгээр), day, district, person (хамгийн олон ирсэн хүмүүс). days — сүүлийн хэдэн хоног.', input_schema: { type: 'object', properties: { group_by: { type: 'string', enum: ['event', 'day', 'district', 'person'] }, days: { type: 'integer', minimum: 1, maximum: 3650 }, limit: { type: 'integer', minimum: 1, maximum: 60 } }, required: ['group_by'] } },
  { name: 'points', description: 'Онооны эрэмбэ ба задаргаа. days — сүүлийн хэдэн хоногийн оноо (хоосон бол бүх хугацаа). Мөн онооны дүрэм, шалгах share-ийн тоо.', input_schema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 3650 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } } },
  { name: 'surveys', description: 'Судалгаанууд: жагсаалт, хариултын тоо. survey (нэр эсвэл id) өгвөл тухайн судалгааны асуулт тус бүрийн нэгтгэсэн үр дүн.', input_schema: { type: 'object', properties: { survey: { type: 'string' } } } },
  { name: 'events', description: 'Зар мэдээлэл, арга хэмжээ (огноо, цаг, газар). upcoming=true бол өнөөдрөөс хойших.', input_schema: { type: 'object', properties: { upcoming: { type: 'boolean' }, limit: { type: 'integer', minimum: 1, maximum: 50 } } } },
];

const AGE = (a) => (!a ? 'Тодорхойгүй' : a < 25 ? '18–24' : a < 35 ? '25–34' : a < 45 ? '35–44' : a < 55 ? '45–54' : a < 65 ? '55–64' : '65+');

async function run(name, input, sc) {
  const lim = (d) => Math.min(Number(input.limit) || d, 60);
  if (name === 'overview') {
    const [R, M, attS, ann, rules, data] = await Promise.all([regs(sc), members(sc), attendanceOf(sc), listAnnouncements().catch(() => []), P.getRules(), P.collect()]);
    const d7 = sinceOf(7), d30 = sinceOf(30), today = todayUB();
    const pts = P.ranked([...P.score(data, rules, null).values()].filter((x) => x.pts > 0 && (!sc || x.region === sc)));
    const [svFlat] = await pipeline([['HGETALL', 'ubsurv:v1']]);
    const svs = flat2(svFlat).map(([, v]) => open(v)).filter((s) => s && s.status === 'open');
    return {
      today, scope: sc ? regName(sc) : 'Бүх бүс',
      members_total: M.length, registrants_total: R.length,
      registrants_7d: R.filter((r) => r.t >= d7).length, registrants_30d: R.filter((r) => r.t >= d30).length,
      top_districts: countBy(R, (r) => (r.addr && (r.addr.district || r.addr.aimag)) || '').slice(0, 5),
      attendance_today: attS.filter((a) => a.date === today).length, attendance_30d: attS.filter((a) => a.t >= d30).length,
      points_people: pts.length, points_top3: pts.slice(0, 3).map((x) => ({ name: x.name, pts: x.pts })),
      open_surveys: svs.map((s) => s.title),
      upcoming_events: ann.filter((a) => a.date && a.date >= today).slice(0, 5).map((a) => ({ title: a.title, date: a.date, time: a.time, place: a.place })),
    };
  }
  if (name === 'registrations') {
    let R = await regs(sc); const since = sinceOf(input.days); if (since) R = R.filter((r) => r.t >= since);
    const nameOf = new Map(); (await members(null)).forEach((m) => nameOf.set(normalizeInvite(m.code || ''), m.name));
    R.forEach((r) => nameOf.set(normalizeInvite(r.own), `${r.last || ''} ${r.first || ''}`.trim()));
    const fn = { day: (r) => isoDay(r.t), district: (r) => (r.addr && (r.addr.district || (r.addr.aimag && `${r.addr.aimag} аймаг`))) || '', khoroo: (r) => placeOf(r.addr), region: (r) => regName(r.region), inviter: (r) => nameOf.get(normalizeInvite(r.invite || '')) || 'Тодорхойгүй', gender: (r) => r.gender || '', party: (r) => (r.otherParty ? `Өөр намд: ${r.partyName || 'тийм'}` : r.otherParty === false ? 'Үгүй' : 'Тодорхойгүй') }[input.group_by];
    let rows = countBy(R, fn); if (input.group_by === 'day') rows.sort((a, b) => a.k.localeCompare(b.k));
    return { total: R.length, period_days: input.days || 'бүх хугацаа', group_by: input.group_by, rows: input.group_by === 'day' ? rows.slice(-lim(60)) : rows.slice(0, lim(25)) };
  }
  if (name === 'members') {
    let M = await members(sc); if (input.district) M = M.filter((m) => m.district.includes(input.district));
    const fn = { district: (m) => m.district, khoroo: (m) => `${m.district}, ${m.khoroo}`, status: (m) => m.status, gender: (m) => m.gender, age: (m) => AGE(m.age), cell: (m) => m.cell }[input.group_by];
    return { total: M.length, group_by: input.group_by, rows: countBy(M, fn).slice(0, lim(25)), note: sc && sc !== UB ? 'Намын гишүүдийн жагсаалт зөвхөн Улаанбаатарынх.' : undefined };
  }
  if (name === 'find_people') {
    const q = String(input.query || '').trim().toLowerCase(); if (q.length < 2) return { error: 'Хайх үг хэт богино' };
    const [R, M, rules, data] = await Promise.all([regs(sc), members(sc), P.getRules(), P.collect()]);
    const sc1 = P.score(data, rules, null);
    const inv = {}; R.forEach((r) => { const k = normalizeInvite(r.invite || ''); if (k) inv[k] = (inv[k] || 0) + 1; });
    const qc = normalizeInvite(q.toUpperCase());
    const hit = (name, code) => name.toLowerCase().includes(q) || (qc.length >= 5 && normalizeInvite(code).includes(qc));
    const out = [
      ...M.filter((m) => hit(m.name, m.code)).map((m) => ({ name: m.name, kind: 'Намын гишүүн', place: `${m.district}, ${m.khoroo}`, status: m.status || undefined, code: m.code })),
      ...R.filter((r) => hit(`${r.last || ''} ${r.first || ''}`, r.own)).map((r) => ({ name: `${r.last || ''} ${r.first || ''}`.trim(), kind: 'Бүртгүүлэгч', place: placeOf(r.addr), registered: isoDay(r.t), code: fmtInvite(normalizeInvite(r.own)) })),
    ].slice(0, lim(10)).map((x) => { const c = normalizeInvite(x.code); const s = sc1.get(c); return { ...x, invited: inv[c] || 0, points: s ? s.pts : 0 }; });
    return { count: out.length, people: out };
  }
  if (name === 'attendance') {
    let A = await attendanceOf(sc);
    const since = sinceOf(input.days); if (since) A = A.filter((a) => a.t >= since);
    const fn = { event: (a) => `${a.eventTitle || (a.event === 'general' ? 'Ерөнхий ирц' : '')} (${a.date})`, day: (a) => a.date, district: (a) => String(a.place || '').split(',')[0], person: (a) => a.name }[input.group_by];
    let rows = countBy(A, fn); if (input.group_by === 'day') rows.sort((a, b) => a.k.localeCompare(b.k));
    return { total: A.length, with_location: A.filter((a) => a.lat != null).length, group_by: input.group_by, rows: input.group_by === 'day' ? rows.slice(-lim(31)) : rows.slice(0, lim(20)) };
  }
  if (name === 'points') {
    const [rules, data] = await Promise.all([P.getRules(), P.collect()]);
    const list = P.ranked([...P.score(data, rules, sinceOf(input.days)).values()].filter((x) => x.pts !== 0 && (!sc || x.region === sc)));
    const totals = {}; list.forEach((x) => Object.entries(x.by).forEach(([k, v]) => { totals[k] = (totals[k] || 0) + v; }));
    const [cf] = await pipeline([['HGETALL', P.K.claims]]);
    const pending = flat2(cf).filter(([, v]) => { const r = open(v); return r && r.st === 'pending'; }).length;
    const cat = Object.fromEntries(P.CATS.map((c) => [c[0], c[1]]));
    return { people_with_points: list.length, period_days: input.days || 'бүх хугацаа', totals_by_category: Object.fromEntries(Object.entries(totals).map(([k, v]) => [cat[k] || k, v])), pending_shares: pending,
      rules: Object.fromEntries(P.RULE_CATS.map((k) => [cat[k], rules[k]])), top: list.slice(0, lim(10)).map((x) => ({ rank: x.rank, name: x.name, kind: x.kind === 'member' ? 'Намын гишүүн' : 'Бүртгүүлэгч', place: x.place, pts: x.pts, level: P.levelOf(rules, x.all).name, by: Object.fromEntries(Object.entries(x.by).map(([k, v]) => [cat[k] || k, v])) })) };
  }
  if (name === 'surveys') {
    const [f] = await pipeline([['HGETALL', 'ubsurv:v1']]);
    const svs = flat2(f).map(([, v]) => open(v)).filter((s) => s && s.id);
    const lens = await pipeline(svs.map((s) => ['LLEN', `ubsurv:v1:r:${s.id}`]));
    const q = String(input.survey || '').trim().toLowerCase();
    const sv = q ? svs.find((s) => s.id === q || String(s.title).toLowerCase().includes(q)) : null;
    if (!sv) return { surveys: svs.map((s, i) => ({ id: s.id, title: s.title, status: s.status === 'open' ? 'нээлттэй' : s.status === 'closed' ? 'хаалттай' : 'ноорог', audience: s.audience === 'public' ? 'нээлттэй холбоос' : 'гишүүд', responses: Number(lens[i]) || 0 })), note: q ? 'Ийм нэртэй судалгаа олдсонгүй' : undefined };
    const [raw] = await pipeline([['LRANGE', `ubsurv:v1:r:${sv.id}`, '0', '-1']]);
    const rs = (raw || []).map((x) => open(x)).filter(Boolean);
    if (sc) { /* бүсийн админд зөвхөн нийт тоо (асуултын үр дүн бүсээр хуваагддаггүй) */ return { title: sv.title, responses: rs.length, note: 'Бүсийн админд асуултын дэлгэрэнгүй үр дүн харагдахгүй' }; }
    return { title: sv.title, responses: rs.length, questions: (sv.questions || []).map((qq) => {
      const vals = rs.map((r) => (r.a || {})[qq.id]).filter((v) => v != null && v !== '');
      if (qq.type === 'text') return { q: qq.text || qq.title, type: 'текст', answered: vals.length, samples: vals.slice(0, 5).map((v) => String(v).slice(0, 160)) };
      if (qq.type === 'scale') { const nums = vals.map(Number).filter(Number.isFinite); return { q: qq.text || qq.title, answered: nums.length, avg: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null }; }
      return { q: qq.text || qq.title, answered: vals.length, options: countBy(vals.flat(), (v) => String(v)) };
    }) };
  }
  if (name === 'events') {
    const ann = await listAnnouncements().catch(() => []); const today = todayUB();
    const list = input.upcoming ? ann.filter((a) => a.date && a.date >= today).sort((a, b) => a.date.localeCompare(b.date)) : ann;
    return { today, events: list.slice(0, lim(15)).map((a) => ({ title: a.title, date: a.date || null, time: a.time || null, place: a.place || null, body: String(a.body || '').slice(0, 300), geofence: a.geo ? `${a.geo.r} м` : null })) };
  }
  return { error: 'unknown_tool' };
}

module.exports = { TOOLS, run };

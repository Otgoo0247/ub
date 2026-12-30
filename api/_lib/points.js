/*
 * Онооны систем. Оноо ихэнхдээ БОДИТ үйлдлээс автоматаар тооцогдоно (давхар бүртгэл үүсгэхгүй):
 *   invite    — таны урилгаар хүн бүртгүүлсэн           (ubreg:v1:list)
 *   invite2   — таны урьсан хүний урилгаар бүртгүүлсэн  (ubreg:v1:list)
 *   profile   — Facebook профайлаа холбосон (нэг удаа)   (ubreg:v1:list → fb)
 *   event     — хурал, арга хэмжээнд ирцээ бүртгүүлсэн  (ubatt:v1:meta)
 *   daily     — «Ерөнхий ирц» (өдөрт нэг)                (ubatt:v1:meta)
 *   survey    — судалгаа бөглөсөн                       (ubsurv:v1:d:<id> — HMAC(код) → хугацаа; хариулттай ХОЛБОГДОХГҮЙ)
 * Гараар / хүсэлтээр:
 *   surveyRef — таны холбоосоор (?ref=код) өөр хүн судалгаа бөглөсөн (ubpts:v1:ref; хүн/судалгаа тутамд дээд хязгаартай)
 *   share     — пост хуваалцсан (холбоосоо илгээж, админ баталгаажуулна)      (ubpts:v1:claims)
 *   opinion   — хуваалцахдаа өөрийн үзэл бодлыг бичсэн (админ баталгаажуулна) (ubpts:v1:claims)
 *   bonus / penalty — админы урамшуулал, хасалт (шалтгаантай)                (ubpts:v1:adj)
 * Онооны хэмжээг админ «Онооны дүрэм»-ээр өөрчилнө (ubpts:v1:rules). Өөрчилбөл бүх оноо шинэ дүрмээр дахин бодогдоно.
 * Бүгд MEMBERS_KEY-ээр шифрлэгдэнэ.
 */
const crypto = require('crypto');
const { pipeline, seal, open, KEYS } = require('./store');
const { normalizeInvite, fmtInvite } = require('./members');
const { liveMembers } = require('./live');
const { UB, regionOfAddr } = require('./regions');

const K = { rules: 'ubpts:v1:rules', claims: 'ubpts:v1:claims', adj: 'ubpts:v1:adj', ref: 'ubpts:v1:ref' };
const SURV = 'ubsurv:v1', SURV_D = (id) => `ubsurv:v1:d:${id}`;

const CATS = [
  ['invite', 'Урилга', 'Таны урилгаар нэг хүн бүртгүүлэхэд'],
  ['invite2', '2-р үеийн урилга', 'Таны урьсан хүний урилгаар хүн бүртгүүлэхэд'],
  ['event', 'Хурал, арга хэмжээ', 'Хурал цуглаан, арга хэмжээнд ирцээ бүртгүүлэхэд'],
  ['daily', 'Ерөнхий ирц', 'Өдөр тутмын ерөнхий ирц бүртгүүлэхэд (өдөрт нэг)'],
  ['survey', 'Судалгаа бөглөсөн', 'Судалгаа бөглөхөд (судалгаа тутамд нэг)'],
  ['surveyRef', 'Судалгаа бөглүүлсэн', 'Таны холбоосоор өөр хүн судалгаа бөглөхөд'],
  ['share', 'Share хийсэн', 'Пост хуваалцаж, холбоосоо илгээхэд (баталгаажсаны дараа)'],
  ['opinion', 'Share + өөрийн бодол', 'Хуваалцахдаа өөрийн үзэл бодлоо бичихэд (баталгаажсаны дараа)'],
  ['profile', 'Facebook профайл', 'Facebook профайлаа холбоход (нэг удаа)'],
  ['bonus', 'Урамшуулал', 'Админаас олгосон нэмэлт оноо'],
  ['penalty', 'Хасалт', 'Админаас хассан оноо'],
];
const CAT_KEYS = CATS.map((c) => c[0]);
const RULE_CATS = ['invite', 'invite2', 'event', 'daily', 'survey', 'surveyRef', 'share', 'opinion', 'profile'];
const DEFAULTS = {
  invite: 10, invite2: 3, event: 15, daily: 2, survey: 5, surveyRef: 3, share: 3, opinion: 8, profile: 5,
  shareDay: 5,     // нэг хүн өдөрт илгээх share-ийн дээд тоо
  refCap: 20,      // нэг хүн нэг судалгаанд бөглүүлж оноо авах дээд тоо
  autoShare: false, // энгийн share-ийг шалгалгүй шууд батлах (бодолтой share үргэлж шалгагдана)
  levels: [0, 50, 150, 400, 1000],
};
const LEVEL_NAMES = ['Шинэ', 'Идэвхтэн', 'Тэргүүний', 'Манлай', 'Аварга'];

const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
function cleanRules(b, base) {
  const src = b && typeof b === 'object' ? b : {}, cur = base || DEFAULTS, r = {};
  RULE_CATS.forEach((k) => { r[k] = int(src[k], 0, 1000, cur[k] != null ? cur[k] : DEFAULTS[k]); });
  r.shareDay = int(src.shareDay, 1, 50, cur.shareDay || DEFAULTS.shareDay);
  r.refCap = int(src.refCap, 0, 500, cur.refCap != null ? cur.refCap : DEFAULTS.refCap);
  r.autoShare = src.autoShare != null ? !!src.autoShare : !!cur.autoShare;
  let lv = Array.isArray(src.levels) ? src.levels.map((x) => int(x, 0, 1000000, NaN)) : cur.levels || DEFAULTS.levels;
  if (lv.length !== LEVEL_NAMES.length || lv.some((x) => !Number.isFinite(x)) || lv[0] !== 0 || lv.some((x, i) => i && x <= lv[i - 1])) lv = (cur.levels || DEFAULTS.levels).slice();
  r.levels = lv;
  return r;
}
async function getRules() {
  const [v] = await pipeline([['GET', K.rules]]);
  const o = v ? open(v) : null;
  return cleanRules(o || {}, DEFAULTS);
}
async function putRules(r) { await pipeline([['SET', K.rules, seal(r)]]); invalidate(); }

function levelOf(rules, pts) {
  const lv = rules.levels; let i = 0;
  while (i + 1 < lv.length && pts >= lv[i + 1]) i += 1;
  return { i, name: LEVEL_NAMES[i], at: lv[i], next: i + 1 < lv.length ? lv[i + 1] : null, nextName: LEVEL_NAMES[i + 1] || null };
}

/* Судалгааны давхардлын түлхүүр (api/survey.js-тэй ижил): HMAC(MEMBERS_KEY, 'ubsurv|<код>') */
const dedupeKey = (code) => crypto.createHmac('sha256', String(process.env.MEMBERS_KEY || '')).update(`ubsurv|${code}`).digest('base64url').slice(0, 32);

const flat2 = (flat) => { const out = []; for (let i = 0; i + 1 < (flat || []).length; i += 2) out.push([flat[i], flat[i + 1]]); return out; };
const isoOr = (v, d) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : d);

let memo = null, memoAt = 0;
const invalidate = () => { memo = null; };

/* Бүх хүний онооны бичилт: { people: Map(code → {code,name,kind,place,region}), entries: [{c, cat, t, n?, id?}] } (онооны утгагүй — дүрмээр бодно) */
async function collect() {
  if (memo && Date.now() - memoAt < 15000) return memo;
  const people = new Map(), entries = [];
  let live = null;
  try { live = await liveMembers(); } catch (e) { live = null; }
  if (live) {
    live.byInvite.forEach((hit, code) => {
      const meta = (live.meta || {})[hit.code] || {};
      people.set(code, { code, name: hit.m.n || '', kind: 'member', place: [meta.district, meta.name].filter(Boolean).join(', '), region: UB });
    });
  }
  const [regRaw, attRaw, svRaw, claimRaw, adjRaw, refRaw] = await pipeline([
    ['LRANGE', KEYS.list, '0', '-1'], ['HGETALL', 'ubatt:v1:meta'], ['HGETALL', SURV], ['HGETALL', K.claims], ['HGETALL', K.adj], ['LRANGE', K.ref, '0', '-1']]);

  const parent = new Map(), regs = [];
  (regRaw || []).forEach((s) => { const r = open(s); if (r && r.own) regs.push(r); });
  regs.forEach((r) => {
    const own = normalizeInvite(r.own), inv = normalizeInvite(r.invite || '');
    const a = r.addr || {};
    if (!people.has(own)) people.set(own, { code: own, name: `${r.last || ''} ${r.first || ''}`.trim(), kind: 'registrant',
      place: a.type === 'city' ? `${a.district}, ${a.khoroo}` : a.type === 'aimag' ? `${a.aimag} аймаг, ${a.soum} сум` : '', region: regionOfAddr(a) });
    if (inv) parent.set(own, inv);
  });
  regs.forEach((r) => {
    const own = normalizeInvite(r.own), inv = parent.get(own), t = isoOr(r.t, '');
    if (inv) {
      entries.push({ c: inv, cat: 'invite', t, n: `${r.last || ''} ${r.first || ''}`.trim() });
      const gp = parent.get(inv);
      if (gp && gp !== own) entries.push({ c: gp, cat: 'invite2', t });
    }
    if (r.fb) entries.push({ c: own, cat: 'profile', t: isoOr(r.fbAt, t) });
  });

  flat2(attRaw).forEach(([, v]) => {
    const r = open(v); if (!r || !r.code) return;
    entries.push({ c: normalizeInvite(r.code), cat: r.event === 'general' ? 'daily' : 'event', t: isoOr(r.t, ''), n: r.event === 'general' ? '' : r.eventTitle || '' });
  });

  // Судалгаа: давхардлын hash-аас (нэргүй судалгаа ч гэсэн — хариулт биш, оролцсон баримт л)
  const surveys = flat2(svRaw).map(([, v]) => open(v)).filter((s) => s && s.id);
  if (surveys.length) {
    const dk = new Map(); people.forEach((_, code) => dk.set(dedupeKey(code), code));
    const hashes = await pipeline(surveys.map((s) => ['HGETALL', SURV_D(s.id)]));
    surveys.forEach((s, i) => {
      flat2(hashes[i]).forEach(([h, v]) => {
        const code = dk.get(h); if (!code) return;
        entries.push({ c: code, cat: 'survey', t: isoOr(v, isoOr(s.openedAt, isoOr(s.t, ''))), n: s.title });
      });
    });
    // Бөглүүлсэн: хүн × судалгаа тутамд refCap хүртэл (дүрмээр бодох үед хязгаарлана)
    const titles = new Map(surveys.map((s) => [s.id, s.title]));
    (refRaw || []).forEach((x) => { const r = open(x); if (r && r.ref && r.sid) entries.push({ c: normalizeInvite(r.ref), cat: 'surveyRef', t: isoOr(r.t, ''), sid: r.sid, n: titles.get(r.sid) || '' }); });
  }

  flat2(claimRaw).forEach(([id, v]) => {
    const r = open(v); if (!r || r.st !== 'ok') return;
    entries.push({ c: normalizeInvite(r.code), cat: r.kind === 'opinion' ? 'opinion' : 'share', t: isoOr(r.at, isoOr(r.t, '')), id, n: r.url });
  });
  flat2(adjRaw).forEach(([id, v]) => {
    const r = open(v); if (!r || !r.pts) return;
    entries.push({ c: normalizeInvite(r.code), cat: r.pts > 0 ? 'bonus' : 'penalty', t: isoOr(r.t, ''), id, n: r.reason || '', pts: r.pts });
  });

  memo = { people, entries }; memoAt = Date.now();
  return memo;
}

/* Дүрмээр оноо бодно. since — ISO (тэр хугацаанаас хойших) эсвэл null. Буцаах: Map(code → дүн) */
function score(data, rules, since) {
  const out = new Map(), refN = new Map();
  const sorted = data.entries.filter((e) => data.people.has(e.c)).sort((a, b) => String(a.t).localeCompare(String(b.t)));
  for (const e of sorted) {
    let pts = e.pts != null ? e.pts : rules[e.cat] || 0;
    if (e.cat === 'surveyRef') { const k = `${e.c}|${e.sid}`; const n = (refN.get(k) || 0) + 1; refN.set(k, n); if (n > rules.refCap) pts = 0; }
    if (!pts) continue;
    let p = out.get(e.c);
    if (!p) { p = { ...data.people.get(e.c), pts: 0, all: 0, by: {}, n: {}, last: '' }; out.set(e.c, p); }
    p.all += pts;
    if (!since || e.t >= since) {
      p.pts += pts; p.by[e.cat] = (p.by[e.cat] || 0) + pts; p.n[e.cat] = (p.n[e.cat] || 0) + 1;
      if (e.t > p.last) p.last = e.t;
    }
  }
  return out;
}
/* Эрэмбэ: оноо ихээс бага руу; ижил онооны хүмүүс ижил байр */
function ranked(list) {
  const s = list.slice().sort((a, b) => b.pts - a.pts || b.all - a.all || String(a.name).localeCompare(String(b.name), 'mn'));
  let prev = null, rank = 0;
  return s.map((x, i) => { if (prev == null || x.pts !== prev) rank = i + 1; prev = x.pts; return { ...x, rank }; });
}
/* Нэг хүний бичилтүүд (сүүлийнх нь эхэнд), онооны утгатай */
function entriesOf(data, rules, code) {
  const refN = new Map(), out = [];
  data.entries.filter((e) => e.c === code).sort((a, b) => String(a.t).localeCompare(String(b.t))).forEach((e) => {
    let pts = e.pts != null ? e.pts : rules[e.cat] || 0;
    if (e.cat === 'surveyRef') { const k = e.sid; const n = (refN.get(k) || 0) + 1; refN.set(k, n); if (n > rules.refCap) pts = 0; }
    if (pts) out.push({ cat: e.cat, pts, t: e.t, note: e.n || '' });
  });
  return out.reverse();
}

const publicCode = (c) => fmtInvite(c);
module.exports = { K, CATS, CAT_KEYS, RULE_CATS, DEFAULTS, LEVEL_NAMES, cleanRules, getRules, putRules, levelOf, dedupeKey, collect, score, ranked, entriesOf, invalidate, publicCode };

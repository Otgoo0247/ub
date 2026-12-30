/*
 * Намын гишүүдийн «амьд» жагсаалт: private/members.enc (Excel-ээс бүтээсэн, deploy-д суусан) + админы засвар/устгалын давхарга.
 * Давхарга: Upstash hash ubmem:v1:ovr — урилгын код (жигдэлсэн) → шифрлэсэн { f: {n,g,a,s,u}, del, t, by }.
 * members.enc өөрчлөгдөхгүй; засвар бүр Redis-д хадгалагдаж уншихад нийлнэ. Устгасныг сэргээж болно.
 */
const { loadMembers, normalizeInvite } = require('./members');
const { storeConfigured, pipeline, seal, open } = require('./store');

const OVR_KEY = 'ubmem:v1:ovr';
const FIELDS = ['n', 'g', 'a', 's', 'u'];
let memo = null, memoAt = 0;

async function overlays() {
  const out = new Map();
  if (!storeConfigured()) return out;
  const [flat] = await pipeline([['HGETALL', OVR_KEY]]);
  for (let i = 0; i + 1 < (flat || []).length; i += 2) { const o = open(flat[i + 1]); if (o) out.set(flat[i], o); }
  return out;
}

/* Буцаах: loadMembers()-тэй ижил хэлбэр (khoroo, meta, byInvite) + deleted: [{ m, code }] */
async function liveMembers(fresh) {
  const base = loadMembers();
  if (!fresh && memo && memo.base === base && Date.now() - memoAt < 3000) return memo.data;
  let ovr;
  try { ovr = await overlays(); } catch (e) { ovr = new Map(); }
  const khoroo = {}, deleted = [], byInvite = new Map();
  Object.entries(base.khoroo || {}).forEach(([k, list]) => {
    khoroo[k] = [];
    (list || []).forEach((m) => {
      const code = m.i ? normalizeInvite(m.i) : '';
      const o = code ? ovr.get(code) : null;
      const cur = o && o.f ? { ...m, ...o.f, edited: o.t || null } : m;
      if (o && o.del) { deleted.push({ m: { ...cur, deletedAt: o.dt || o.t || null }, code: k }); return; }
      khoroo[k].push(cur);
      if (code) byInvite.set(code, { m: cur, code: k });
    });
  });
  const data = { ...base, khoroo, byInvite, deleted };
  memo = { base, data }; memoAt = Date.now();
  return data;
}
const invalidate = () => { memo = null; };

async function getOverlay(code) {
  const [raw] = await pipeline([['HGET', OVR_KEY, code]]);
  return raw ? open(raw) : null;
}
async function putOverlay(code, o) { await pipeline([['HSET', OVR_KEY, code, seal(o)]]); invalidate(); }

const clean = (s, n) => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, n);
/* Админы засварын талбарууд: нэр, хүйс, нас, төлөв, үүр. Буруу бол { bad: [...] } */
function memberFields(b) {
  const f = {}, bad = [];
  const n = clean(b.n, 80);
  if (!/^[\p{L}][\p{L}\s.'’-]{1,79}$/u.test(n)) bad.push('n'); else f.n = n;
  if (b.g === 'Эрэгтэй' || b.g === 'Эмэгтэй') f.g = b.g; else if (b.g == null || b.g === '') f.g = null; else bad.push('g');
  if (b.a === '' || b.a == null) f.a = null;
  else { const a = Number(b.a); if (Number.isInteger(a) && a >= 14 && a <= 110) f.a = a; else bad.push('a'); }
  f.s = clean(b.s, 40) || null;
  f.u = clean(b.u, 40) || null;
  return { f, bad };
}

module.exports = { liveMembers, invalidate, getOverlay, putOverlay, memberFields, OVR_KEY, FIELDS };

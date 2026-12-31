/*
 * Олон админ ба эрхийн түвшин.
 *   • Эзэмшигч (owner) — Vercel-ийн AUTH_USERNAME / AUTH_PASSWORD (+ AUTH_TOTP_SECRET). Устгах, хаах боломжгүй.
 *   • Бусад админ — Upstash hash ubadm:v1:users: нэр → шифрлэсэн { u, name, role, h, s, totp, disabled, pwAt, t, by }
 *     Нууц үгийг scrypt-ээр (N=16384) hash хийнэ — буцааж тайлах боломжгүй.
 * Эрх (role):
 *   owner  — бүгд + админ удирдах + нөөцөөс сэргээх, өгөгдөл цэвэрлэх
 *   admin  — бүх өгөгдлийг харах, засах (админ удирдах, сэргээх/цэвэрлэхээс бусад)
 *   events — зөвхөн арга хэмжээ, ирц, зарлал, хуанли, судалгаа
 *   viewer — бүгдийг зөвхөн харах (өөрчлөхгүй)
 *   region — бүсийн админ: зөвхөн өөрийн бүсийн хүмүүсийг (бүртгүүлэгч, ахлагч, ирц; УБ-ын бүс бол намын гишүүд ч) харах, засах;
 *            нийтлэг зарлал, хуанли, судалгааг зөвхөн харна. Бүс бүрт нэг идэвхтэй админ. Өгөгдлийн шүүлтийг handler бүр хийнэ.
 */
const crypto = require('crypto');
const { storeConfigured, pipeline, seal, open } = require('./store');

const KEY = 'ubadm:v1:users';
const ROLES = {
  owner: 'Эзэмшигч',
  admin: 'Бүрэн эрх',
  events: 'Арга хэмжээ, ирц',
  viewer: 'Зөвхөн харах',
  region: 'Бүсийн админ',
};
const USER_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const normUser = (u) => String(u || '').trim().toLowerCase();

function hashPw(pw, salt) {
  const s = salt || crypto.randomBytes(16).toString('base64');
  const h = crypto.scryptSync(String(pw), s, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('base64');
  return { h, s };
}
const eqB64 = (a, b) => { const x = Buffer.from(String(a), 'base64'), y = Buffer.from(String(b), 'base64'); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const DUMMY = hashPw('dummy-password-for-timing');

let memo = new Map();
async function getAdmin(u) {
  const k = normUser(u);
  if (!storeConfigured() || !USER_RE.test(k)) return null;
  const m = memo.get(k);
  if (m && Date.now() - m.at < 10000) return m.v;
  const [raw] = await pipeline([['HGET', KEY, k]]);
  const v = raw ? open(raw) : null;
  memo.set(k, { at: Date.now(), v });
  return v;
}
async function putAdmin(rec) {
  await pipeline([['HSET', KEY, rec.u, seal(rec)]]);
  memo.delete(rec.u);
}
async function delAdmin(u) { await pipeline([['HDEL', KEY, normUser(u)]]); memo.delete(normUser(u)); }
async function listAdmins() {
  if (!storeConfigured()) return [];
  const [flat] = await pipeline([['HGETALL', KEY]]);
  const out = [];
  for (let i = 0; i + 1 < (flat || []).length; i += 2) { const o = open(flat[i + 1]); if (o) out.push(o); }
  return out.sort((a, b) => String(a.u).localeCompare(String(b.u)));
}
/* Нэр + нууц үг → бичлэг эсвэл null (хугацааг тэнцүүлэхийн тулд олдоогүй ч hash тооцно) */
async function verifyAdmin(u, pw) {
  const rec = await getAdmin(u);
  if (!rec || !rec.h) { hashPw(pw || 'x', DUMMY.s); return null; }
  const { h } = hashPw(pw || '', rec.s);
  return eqB64(h, rec.h) ? rec : null;
}
const publicRec = (r) => ({ u: r.u, name: r.name || '', role: r.role, roleName: ROLES[r.role] || r.role, region: r.region || null, totp: !!r.totp, disabled: !!r.disabled, t: r.t || null, by: r.by || '', last: r.last || null });

/* ---------- Эрхийн бодлого: хүсэлтийн зам + арга → зөвшөөрөх эсэх ---------- */
const AREA = {
  registrations: 'people', members: 'people', credentials: 'people', leaders: 'people', points: 'people', assistant: 'assist',
  announcements: 'events', attendance: 'events', tasks: 'events', survey: 'events',
  settings: 'settings', admins: 'admins', backup: 'backup', auth: 'auth',
};
function areaOf(req) {
  const u = new URL(req.url || '/', 'http://x');
  const fn = u.searchParams.get('fn');
  const m = /^\/api\/([a-z]+)/.exec(u.pathname);
  const name = m && m[1] === 'admin' && fn ? fn : m ? m[1] : '';
  return AREA[name] || 'other';
}
function allowed(role, area, write) {
  if (role === 'owner') return true;
  if (area === 'auth' || area === 'other') return true;
  // AI туслах зөвхөн уншдаг: POST ч гэсэн «бичих» биш; гишүүдийн өгөгдөл хардаггүй «events» эрхэд хаалттай
  if (area === 'assist') return role !== 'events';
  if (area === 'admins') return false;
  if (role === 'admin') return !(area === 'backup' && write);
  if (role === 'viewer') return !write && area !== 'backup';
  if (role === 'events') return area === 'events' || (area === 'settings' && !write);
  if (role === 'region') return area === 'people' || ((area === 'events' || area === 'settings') && !write);
  return false;
}

module.exports = { KEY, ROLES, USER_RE, normUser, hashPw, getAdmin, putAdmin, delAdmin, listAdmins, verifyAdmin, publicRec, areaOf, allowed };

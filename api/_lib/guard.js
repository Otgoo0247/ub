/*
 * Аюулгүй байдлын туслах (бүх API функц хуваалцана):
 *   • sameOrigin(req)      — POST хүсэлт зөвхөн энэ сайтаас (Origin + Sec-Fetch-Site): CSRF-ээс хамгаална
 *   • ipOf(req)            — Vercel-ийн тогтоосон хэрэглэгчийн IP
 *   • limit(key, n, sec)   — Upstash дээрх тоолуур (хэтэрвэл true). Сан алдаатай бол хязгаарлахгүй (fail open)
 *   • adminInfo(req)       — HMAC + «Бүх төхөөрөмжөөс гарах» + админы бичлэг (идэвхтэй, нууц үг солиогүй) + эрхийн бодлого
 *                            (api/_lib/admins.js) → { user, role, name } эсвэл null. Эрх хүрэхгүй бол req.ubForbidden = true
 *   • adminUser(req)       — adminInfo-ийн нэр (хуучин дуудлагад)
 *   • deny(req, res)       — эрх хүрэхгүй бол 403, нэвтрээгүй бол 401
 *   • memberUser(req)      — гишүүний сешн + нууц үг шинэчилснээс хойш үүсгэсэн эсэх → {code, kind} эсвэл null
 *   • revokeAdmin(), revokeMember(code) — сешнүүдийг хүчингүй болгоно
 *   • audit(req, action, detail) — админы үйлдлийн бүртгэл (шифрлэгдсэн, сүүлийн 500)
 *   • totp*                — Google Authenticator (RFC 6238) — AUTH_TOTP_SECRET тохируулсан бол админ 2 шатлалтай нэвтэрнэ
 */
const crypto = require('crypto');
const { storeConfigured, pipeline, seal, open } = require('./store');
const { sessionInfo, config, send } = require('./session');
const A = require('./admins');
const { memberSession } = require('./membersession');

const K = { revAdmin: 'ubsec:v1:rev:admin', revMember: 'ubsec:v1:rev:m', audit: 'ubaudit:v1', rl: 'ubsec:v1:rl:', totp: 'ubsec:v1:totp:' };
const AUDIT_MAX = 500;

const ipOf = (req) => String(req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket?.remoteAddress || '').trim().slice(0, 64);

function sameOrigin(req) {
  const site = String(req.headers['sec-fetch-site'] || '');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}

/* Тоолуур: key-д n-ээс олон удаа хүрвэл true. peek=true бол нэмэхгүй, зөвхөн шалгана. */
async function limit(key, n, sec, peek) {
  if (!storeConfigured()) return false;
  const k = K.rl + key;
  try {
    if (peek) { const [v] = await pipeline([['GET', k]]); return Number(v || 0) >= n; }
    const [, v] = await pipeline([['SET', k, '0', 'NX', 'EX', String(sec)], ['INCR', k]]);
    return Number(v) > n;
  } catch (e) { return false; }
}
async function clearLimit(key) { if (storeConfigured()) await pipeline([['DEL', K.rl + key]]).catch(() => {}); }

/* «Бүх төхөөрөмжөөс гарах»-ын хугацааг 15 сек санана (функц дулаан үед) */
let revCache = { at: 0, v: 0 };
async function adminRevokedAt() {
  if (!storeConfigured()) return 0;
  if (Date.now() - revCache.at < 15000) return revCache.v;
  const [v] = await pipeline([['GET', K.revAdmin]]);
  revCache = { at: Date.now(), v: Number(v || 0) };
  return revCache.v;
}
async function adminInfo(req) {
  if (req.ubAdmin !== undefined) return req.ubAdmin;
  req.ubAdmin = null;
  const s = sessionInfo(req);
  if (!s) return null;
  try { if (s.iat < await adminRevokedAt()) return null; } catch (e) { /* сан алдаатай бол HMAC-аар л шийднэ */ }
  const cfg = config();
  let info = null;
  if (cfg && s.user === cfg.user) info = { user: s.user, role: 'owner', name: 'Эзэмшигч' };
  else {
    let rec = null;
    try { rec = await A.getAdmin(s.user); } catch (e) { return null; }
    if (!rec || rec.disabled || s.iat <= Number(rec.pwAt || 0)) return null; // эрх/нууц үг өөрчилсөн секундэд ч хаана
    info = { user: rec.u, role: rec.role, name: rec.name || rec.u, region: rec.role === 'region' ? rec.region : null };
    if (info.role === 'region' && !info.region) return null; // бүсгүй бүсийн админ — хаалттай
  }
  if (!A.allowed(info.role, A.areaOf(req), req.method !== 'GET')) { req.ubForbidden = true; req.ubWho = info; return null; }
  req.ubAdmin = info;
  return info;
}
async function adminUser(req) { const i = await adminInfo(req); return i ? i.user : null; }
const deny = (req, res) => (req.ubForbidden ? send(res, 403, { error: 'forbidden' }) : send(res, 401, { error: 'login_required' }));
async function revokeAdmin() {
  const now = Math.floor(Date.now() / 1000);
  await pipeline([['SET', K.revAdmin, String(now)]]);
  revCache = { at: Date.now(), v: now };
  return now;
}
async function memberUser(req) {
  const s = memberSession(req);
  if (!s) return null;
  if (storeConfigured()) {
    try { const [v] = await pipeline([['HGET', K.revMember, s.code]]); if (v && s.iat < Number(v)) return null; } catch (e) { /* */ }
  }
  return s;
}
async function revokeMember(code) { await pipeline([['HSET', K.revMember, code, String(Math.floor(Date.now() / 1000))]]); }

/* Админы үйлдлийн бүртгэл. IP-г бүтнээр нь шифрлэж хадгална (зөвхөн админ харна). */
async function audit(req, action, detail) {
  if (!storeConfigured()) return;
  const who = req.ubAdmin || req.ubWho;
  const rec = { t: new Date().toISOString(), a: String(action).slice(0, 40), d: detail == null ? '' : String(detail).slice(0, 200), u: who ? who.user : (req.ubActor || ''), ip: ipOf(req), ua: String(req.headers['user-agent'] || '').slice(0, 120) };
  await pipeline([['LPUSH', K.audit, seal(rec)], ['LTRIM', K.audit, '0', String(AUDIT_MAX - 1)]]).catch(() => {});
}
async function auditList(n = 200) {
  const [raw] = await pipeline([['LRANGE', K.audit, '0', String(n - 1)]]);
  return (raw || []).map(open).filter(Boolean);
}

/* ---------- TOTP (RFC 6238: SHA-1, 30 сек, 6 орон) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32decode(s) {
  const clean = String(s || '').toUpperCase().replace(/[\s=-]/g, '');
  if (!/^[A-Z2-7]{16,}$/.test(clean)) return null;
  let bits = '';
  for (const ch of clean) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
const totpKey = () => b32decode(process.env.AUTH_TOTP_SECRET);
const totpEnabled = () => !!totpKey();
function hotp(key, counter) {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(buf).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
const eq = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
/* Код зөв бол алхмын дугаар (±30 сек зөвшөөрнө), эс бөгөөс null. Нэг кодыг 2 удаа ашиглуулахгүй. */
async function totpCheck(code, userKey, scope) {
  const key = userKey || totpKey();
  const c = String(code || '').replace(/\s/g, '');
  if (!key || !/^\d{6}$/.test(c)) return null;
  const step = Math.floor(Date.now() / 30000);
  let hit = null;
  [-1, 0, 1].forEach((d) => { if (eq(hotp(key, step + d), c)) hit = step + d; });
  if (hit == null) return null;
  if (storeConfigured()) {
    try { const [ok] = await pipeline([['SET', `${K.totp}${scope ? `${scope}:` : ''}${hit}`, '1', 'NX', 'EX', '120']]); if (ok !== 'OK') return null; } catch (e) { /* */ }
  }
  return hit;
}

module.exports = { ipOf, sameOrigin, limit, clearLimit, adminInfo, adminUser, deny, revokeAdmin, memberUser, revokeMember, audit, auditList, totpEnabled, totpCheck, hotp, b32decode };

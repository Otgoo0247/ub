/*
 * Нэвтрэлтийн сешн (Node функцуудад). middleware.js яг ижил аргаар шалгадаг тул хоёуланг нь хамт өөрчилнө.
 * Күүки: ub_session = v1.<нэр base64url>.<дуусах хугацаа>.<HMAC-SHA256>
 * Түлхүүр: SHA-256("ubdash-session-v2|AUTH_USERNAME|AUTH_PASSWORD|MEMBERS_KEY|SESSION_SECRET") — нууц үг (эсвэл SESSION_SECRET) солиход бүх сешн хүчингүй.
 * Күүки SameSite=Strict (өөр сайтаас ирсэн хүсэлтэд админы күүки явахгүй), 8 цаг. «Бүх төхөөрөмжөөс гарах»-ыг api/_lib/guard.js шалгана.
 */
const crypto = require('crypto');

const COOKIE = 'ub_session';
const HOURS = 8;
const SESSION_SEC = HOURS * 3600;

// Тохиргооны дутагдлыг утгыг нь ил гаргахгүйгээр нэрлэнэ (нэвтрэх хуудсанд тайлбар харуулахад).
function problems() {
  const out = [];
  if (!('AUTH_USERNAME' in process.env)) out.push('AUTH_USERNAME_missing');
  else if (!process.env.AUTH_USERNAME.trim()) out.push('AUTH_USERNAME_empty');
  if (!('AUTH_PASSWORD' in process.env)) out.push('AUTH_PASSWORD_missing');
  else if (process.env.AUTH_PASSWORD.length < 12) out.push('AUTH_PASSWORD_too_short');
  return out;
}
function config() {
  const user = (process.env.AUTH_USERNAME || '').trim();
  const password = process.env.AUTH_PASSWORD || '';
  if (!user || password.length < 12) return null;
  const key = crypto.createHash('sha256').update(`ubdash-session-v2|${user}|${password}|${process.env.MEMBERS_KEY || ''}|${process.env.SESSION_SECRET || ''}`).digest();
  return { user, password, key };
}
const mac = (key, payload) => crypto.createHmac('sha256', key).update(payload).digest('base64url');

function sameText(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
function readCookie(req) {
  const part = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  return part ? decodeURIComponent(part.slice(COOKIE.length + 1)) : '';
}
/* HMAC-аар шалгасан сешн: { user, exp, iat } эсвэл null. Хүчингүй болгосон эсэхийг guard.adminUser нэмж шалгана. */
function sessionInfo(req, cfg = config()) {
  if (!cfg) return null;
  const [v, u, exp, m] = readCookie(req).split('.');
  if (v !== 'v1' || !u || !/^\d+$/.test(exp || '') || Number(exp) < Date.now() / 1000 || Number(exp) > Date.now() / 1000 + SESSION_SEC + 60 || !m) return null;
  if (!sameText(m, mac(cfg.key, `v1.${u}.${exp}`))) return null;
  const user = Buffer.from(u, 'base64url').toString('utf8');
  // Нэр нь эзэмшигч (AUTH_USERNAME) эсвэл ubadm:v1:users-ийн админ — идэвхтэй эсэх, эрхийг guard.adminInfo шалгана
  return user ? { user, exp: Number(exp), iat: Number(exp) - SESSION_SEC } : null;
}
const sessionUser = (req, cfg) => { const s = sessionInfo(req, cfg); return s ? s.user : null; };
function setSession(req, res, cfg, user) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SEC;
  const payload = `v1.${Buffer.from(user || cfg.user).toString('base64url')}.${exp}`;
  writeCookie(req, res, `${payload}.${mac(cfg.key, payload)}`, SESSION_SEC);
  setRole(req, res, 'admin', SESSION_SEC);
}
function clearSession(req, res) { writeCookie(req, res, '', 0); setRole(req, res, 'admin', 0); }
/* Set-Cookie толгойг дарж бичихгүй, нэмнэ (нэг хариунд хэд хэдэн күүки). */
function appendCookie(req, res, line) {
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  const prev = res.getHeader('Set-Cookie');
  const c = `${line}${secure}`;
  res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : c);
}
function writeCookie(req, res, value, maxAge) {
  appendCookie(req, res, `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Priority=High; Max-Age=${maxAge}`);
}
/* ub_ra / ub_rm — зөвхөн интерфейсэд (хуудас зурагдахаас өмнө товч нуух/харуулах): админ, гишүүний сешн байгаа эсэх.
 * Хоёр сешн зэрэг байж болно. Эрхийг ҮРГЭЛЖ сервер (сешн күүки) шийднэ. role: 'admin'|'member', maxAge 0 бол арилгана. */
function setRole(req, res, role, maxAge) {
  const name = role === 'member' ? 'ub_rm' : 'ub_ra';
  appendCookie(req, res, `${name}=${maxAge ? '1' : ''}; Path=/; SameSite=${role === 'member' ? 'Lax' : 'Strict'}; Max-Age=${maxAge}`);
  if (maxAge) appendCookie(req, res, 'ub_role=; Path=/; SameSite=Lax; Max-Age=0'); // хуучин хувилбарын күүки
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body === undefined ? '' : JSON.stringify(body));
}
async function readJson(req, max = 4096) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) return {}; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

module.exports = { config, problems, sessionUser, sessionInfo, SESSION_SEC, setSession, clearSession, setRole, sameText, send, readJson };

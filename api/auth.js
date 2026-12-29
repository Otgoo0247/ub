/*
 * /api/auth — АДМИН нэвтрэх (/admin-login), гарах, сешн шалгах.
 *   GET  /api/auth  → { configured, totp, admin:{user,exp}|null, member:{user,kind}|null, authenticated, role, user }
 *   POST {action:"login", username, password, otp?} → 8 цагийн HttpOnly, SameSite=Strict күүки
 *        AUTH_TOTP_SECRET тохируулсан бол Google Authenticator-ын 6 оронтой код заавал.
 *        Хамгаалалт: нэг IP-ээс 15 минутад 5 буруу оролдлого, нийтдээ цагт 50 буруу → түр хаана; буруу бүрд 1.2 сек.
 *   POST {action:"logout", scope?:'admin'|'member'} → тухайн сешнийг (заагаагүй бол хоёуланг) хаана
 *   POST {action:"revoke_all"} (админ) → бусад бүх төхөөрөмж дээрх админы сешнийг хүчингүй болгож, энэ төхөөрөмжид шинээр нээнэ
 * Бүх админы нэвтрэлтийг (амжилттай, амжилтгүй) аюулгүй байдлын бүртгэлд тэмдэглэнэ.
 */
const { config, problems, setSession, clearSession, sameText, send, readJson } = require('./_lib/session');
const { clearMember } = require('./_lib/membersession');
const { findByCode, fullName } = require('./_lib/people');
const { shortName } = require('./_lib/members');
const G = require('./_lib/guard');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const IP_FAILS = 5, IP_WINDOW = 15 * 60, ALL_FAILS = 50, ALL_WINDOW = 3600;

module.exports = async function handler(req, res) {
  const cfg = config();
  if (req.method === 'GET') {
    const user = await G.adminUser(req);
    // Админ, гишүүний сешн тус тусдаа — зэрэг нэвтэрсэн байж болно
    const body = { configured: !!cfg, totp: G.totpEnabled(), admin: user ? { user } : null, member: null };
    if (!cfg) body.problems = problems();
    const ms = await G.memberUser(req);
    if (ms) {
      const p = await findByCode(ms.code).catch(() => null);
      if (p) body.member = { user: shortName(fullName(p)), kind: p.kind };
      else clearMember(req, res);
    } else if ((req.headers.cookie || '').includes('ub_member=')) clearMember(req, res); // хүчингүй болсон күүкиг арилгана
    body.authenticated = !!(body.admin || body.member);
    body.role = body.admin ? 'admin' : body.member ? 'member' : null;
    body.user = body.admin ? body.admin.user : body.member ? body.member.user : null;
    return send(res, 200, body);
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!(req.headers['content-type'] || '').includes('application/json')) return send(res, 415, { error: 'json' });
  const body = await readJson(req);
  if (body.action === 'logout') {
    if (body.scope !== 'member') clearSession(req, res);   // 'admin' — зөвхөн админ
    if (body.scope !== 'admin') clearMember(req, res);     // 'member' — зөвхөн гишүүн; заагаагүй бол хоёулаа
    if (body.scope !== 'member' && body.reason === 'idle') await G.audit(req, 'logout_idle', '');
    return send(res, 200, { ok: true });
  }
  if (body.action === 'revoke_all') {
    const user = await G.adminUser(req);
    if (!user || !cfg) return send(res, 401, { error: 'login_required' });
    try { await G.revokeAdmin(); } catch (e) { return send(res, 502, { error: 'store_error' }); }
    setSession(req, res, cfg);
    await G.audit(req, 'revoke_all', 'Бусад бүх төхөөрөмжөөс гаргасан');
    return send(res, 200, { ok: true });
  }
  if (body.action !== 'login') return send(res, 400, { error: 'action' });
  if (!cfg) return send(res, 503, { error: 'not_configured' });

  const ip = G.ipOf(req);
  const ipKey = `adm:ip:${ip}`, allKey = 'adm:all';
  if (await G.limit(ipKey, IP_FAILS, IP_WINDOW, true) || await G.limit(allKey, ALL_FAILS, ALL_WINDOW, true)) {
    await G.audit(req, 'login_blocked', String(body.username || '').slice(0, 40));
    return send(res, 429, { error: 'rate_limited' });
  }
  // Нэр, нууц үг, кодыг үргэлж бүгдийг шалгана (аль нь буруу болохыг ялгуулахгүй)
  const okUser = sameText(String(body.username || '').trim(), cfg.user);
  const okPass = sameText(body.password || '', cfg.password);
  const okOtp = G.totpEnabled() ? (okUser && okPass ? (await G.totpCheck(body.otp)) != null : false) : true;
  if (!(okUser && okPass && okOtp)) {
    await G.limit(ipKey, IP_FAILS, IP_WINDOW); await G.limit(allKey, ALL_FAILS, ALL_WINDOW);
    await G.audit(req, okUser && okPass ? 'login_fail_otp' : 'login_fail', String(body.username || '').slice(0, 40));
    await wait(1200);
    return send(res, 401, { error: 'wrong_credentials' });
  }
  await G.clearLimit(ipKey);
  setSession(req, res, cfg);
  await G.audit(req, 'login', cfg.user);
  return send(res, 200, { authenticated: true, user: cfg.user });
};

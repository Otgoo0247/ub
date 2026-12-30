/*
 * /api/me — гишүүний нэвтрэлт (/login — нэвтрэх нэр + нууц үг) ба өөрийн хуудас (/me).
 * Намын гишүүдийн нэвтрэх эрхийг админ /admin → «Нэвтрэх эрх»-өөс үүсгэнэ (api/_lib/creds.js).
 * Бүртгүүлэгчийн урилгын код урилгын холбоосонд ил явдаг тул нэвтрэхэд код + БҮРТГҮҮЛСЭН УТАСНЫ ДУГААР хоёуланг шаардана.
 *   POST {action:'login', username, password} → НАМЫН ГИШҮҮН: ub_member күүки (7 хоног) — дашбоардын статистик, /me, ирц, зарлал
 *   POST {action:'login', code, phone}        → УРИЛГААР БҮРТГҮҮЛЭГЧ өөрийн урилгын код + утасны дугаараар: зөвхөн өөрийн хуудас (/me)
 *   POST {action:'set_fb', fb}                 → бүртгүүлэгч өөрийн Facebook холбоосыг нэмэх/засах ('' — устгана)
 *   POST {action:'edit_invitee', eid, fields}  → өөрийн урилгаар ШУУД бүртгүүлсэн хүний мэдээллийг засах (утсыг зөвхөн админ сольно)
 *   GET  ?points=1 · POST {action:'share_claim'|'share_cancel'} → өөрийн оноо, share-ийн хүсэлт (api/_lib/pointsme.js)
 *   POST {action:'logout'}                    → зөвхөн гишүүний сешнийг хаана (админых хэвээр)
 *   GET  → {authenticated:false} эсвэл өөрийн мэдээлэл, нэвтрэх нэр (нууц үг БУЦААХГҮЙ), өөрийн урилгаар бүртгүүлсэн хүмүүс
 * IP тутамд цагт 20, нэг нэвтрэх нэрд цагт 10 оролдлого; буруу бол 1.2 сек хүлээлгэнэ.
 */
const crypto = require('crypto');
const { send, readJson } = require('./_lib/session');
const { normalizeInvite, INVITE_RE, fmtInvite, shortName, phoneOf, loadMembers } = require('./_lib/members');
const { storeConfigured, pipeline, open, seal, KEYS } = require('./_lib/store');
const { findByCode, fullName } = require('./_lib/people');
const { setMember, clearMember } = require('./_lib/membersession');
const G = require('./_lib/guard');
const { readGroup, cleanFbProfile } = require('./_lib/settings');
const { verify, ensureCred, normUser } = require('./_lib/creds');
const { editFields } = require('./_lib/regfields');
const { allRegs, updateReg } = require('./_lib/regedit');
const { addHist, diff, REG_FIELDS } = require('./_lib/hist');
const PM = require('./_lib/pointsme');
const Pts = require('./_lib/points');
/* Урьсан хүний нууц ID: түүний нэвтрэх кодыг (код + утас = нэвтрэлт) урьсан хүнд ил гаргахгүйн тулд HMAC */
const eidOf = (own) => crypto.createHmac('sha256', Buffer.from((process.env.MEMBERS_KEY || '').trim(), 'hex')).update(`ubdash-eid|${normalizeInvite(own)}`).digest('hex').slice(0, 24);
const givenOf = (p) => (p.kind === 'member' ? String(p.m.n).trim().split(/\s+/).pop() : p.r.first);

const PER_IP_HOUR = 60; // олон хүн нэг IP хуваалцдаг (мобайл оператор) тул
const ipOf = G.ipOf;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eq = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function login(req, res) {
  const b = await readJson(req);
  const u = normUser(b.username);
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  try {
    const hour = Math.floor(Date.now() / 3600000);
    const who = b.code != null ? `c:${normalizeInvite(b.code).slice(0, 12)}` : `u:${u.slice(0, 20)}`;
    const k = `${KEYS.login}${hour}:${ipOf(req)}`, ku = `${KEYS.login}${hour}:${who}`;
    const [n, , nu] = await pipeline([['INCR', k], ['EXPIRE', k, '3600'], ['INCR', ku], ['EXPIRE', ku, '3600']]);
    if (n > PER_IP_HOUR || nu > 10) return send(res, 429, { error: 'rate_limited' });
  } catch (e) { /* сан түр алдаатай бол хязгааргүйгээр үргэлжилнэ */ }
  let c = null, p = null;
  if (b.code != null) {
    // Урилгаар бүртгүүлэгч — өөрийн урилгын кодоор
    const cc = normalizeInvite(b.code);
    const ph = phoneOf(b.phone);
    if (INVITE_RE.test(cc)) {
      const x = await findByCode(cc).catch(() => null);
      // Утас таарахгүй бол ч ижил хугацаа зарцуулна
      const okPhone = eq(ph || 'x', x && x.kind === 'registrant' ? String(x.r.phone || '') : 'y');
      if (x && x.kind === 'registrant' && ph && okPhone) { c = cc; p = x; }
    }
  } else {
    c = await verify(u, b.password).catch(() => null);
    p = c ? await findByCode(c).catch(() => null) : null;
  }
  if (!p) { await sleep(1200); return send(res, 401, { error: 'wrong_credentials' }); }
  setMember(req, res, c, p.kind);
  return send(res, 200, { ok: true, kind: p.kind });
}

const age = (dob) => { if (!dob) return null; const d = new Date(`${dob}T00:00:00Z`), n = new Date(); let a = n.getUTCFullYear() - d.getUTCFullYear(); if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a -= 1; return a; };

/* Урилгын мод: өөрийн кодоос доош бүх үе. Шууд бус хүмүүсийн зөвхөн нэр, бүртгүүлсэн огноо (утас, хаяг БИШ). */
function buildTree(rows, rootCode) {
  const kids = new Map();
  rows.forEach((r) => { if (!r.own) return; const k = normalizeInvite(r.invite); if (!kids.has(k)) kids.set(k, []); kids.get(k).push(r); });
  const seen = new Set([rootCode]);
  const walk = (code, depth) => (kids.get(code) || []).filter((r) => !seen.has(normalizeInvite(r.own)) && depth < 60).map((r) => {
    const own = normalizeInvite(r.own); seen.add(own);
    return { n: `${r.last} ${r.first}`, t: String(r.t || '').slice(0, 10), children: walk(own, depth + 1) };
  });
  return walk(rootCode, 0);
}

async function me(req, res) {
  const s0 = await G.memberUser(req);
  const c = s0 ? s0.code : null;
  if (!c) { if ((req.headers.cookie || '').includes('ub_member=')) clearMember(req, res); return send(res, 200, { authenticated: false }); }
  const p = await findByCode(c);
  if (!p) { clearMember(req, res); return send(res, 200, { authenticated: false }); }
  let profile;
  if (p.kind === 'member') {
    const m = p.m;
    profile = { kind: 'member', name: m.n, district: p.meta.district || null, khoroo: p.meta.name || null, cell: m.u || null, age: m.a == null ? null : m.a,
      gender: m.g || null, status: m.s || null, movement: m.m || null, movementDate: m.d || null, anket: m.k == null ? null : m.k };
  } else {
    const r = p.r;
    const inv = r.invite ? await findByCode(normalizeInvite(r.invite)).catch(() => null) : null;
    profile = { kind: 'registrant', name: `${r.last} ${r.first}`, dob: r.dob || null, age: age(r.dob), gender: r.gender || null,
      phone: r.phone, addr: r.addr, registered: r.t, invitedBy: inv ? shortName(fullName(inv)) : null, fb: r.fb || null };
  }
  let invitees = [], tree = [], storage = storeConfigured();
  if (storage) {
    try {
      const [raw, flat] = await pipeline([['LRANGE', KEYS.list, '0', '-1'], ['HGETALL', KEYS.by]]);
      const counts = {}; for (let i = 0; i + 1 < (flat || []).length; i += 2) counts[flat[i]] = Number(flat[i + 1]);
      const all = (raw || []).map(open).filter(Boolean);
      tree = buildTree(all, c);
      invitees = all.filter((r) => normalizeInvite(r.invite) === c).reverse()
        .map((r) => ({ eid: r.own ? eidOf(r.own) : null, t: r.t, last: r.last, first: r.first, dob: r.dob || null, age: age(r.dob), gender: r.gender || null, phone: r.phone, addr: r.addr, fb: r.fb || null,
          party: r.otherParty === true ? 'yes' : r.otherParty === false ? 'no' : '', partyName: r.partyName || '', edited: r.u || null,
          invited: r.own ? counts[normalizeInvite(r.own)] || 0 : 0 }));
    } catch (e) { storage = false; }
  }
  // Өөрийн нэвтрэх эрх (байхгүй бол одоо үүсгэнэ)
  let cred = null;
  if (p.kind === 'member') { try { const x = await ensureCred(c, givenOf(p)); if (x) cred = { username: x.u }; } catch (e) { /* */ } }
  // Facebook групп — урилгаар бүртгүүлэгчдийн хуудсанд
  let group = null;
  if (p.kind === 'registrant') { try { const g = await readGroup(); if (g.fbUrl) group = g; } catch (e) { /* */ } }
  return send(res, 200, { authenticated: true, code: fmtInvite(c), profile, invitees, tree, storage, group, cred });
}

/* Бүртгүүлэгч өөрийн Facebook профайлын холбоосыг шинэчилнэ: code түлхүүр ба жагсаалтын бичлэгийг хоёуланг нь */
async function setFb(req, res) {
  const s0 = await G.memberUser(req);
  const c = s0 && s0.kind === 'registrant' ? s0.code : null;
  if (!c) return send(res, 401, { error: 'login_required' });
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const b = await readJson(req);
  const fb = cleanFbProfile(b.fb);
  if (fb === null) return send(res, 400, { error: 'bad_fb' });
  try {
    const [raw, list] = await pipeline([['GET', KEYS.code + c], ['LRANGE', KEYS.list, '0', '-1']]);
    const r = raw ? open(raw) : null;
    if (!r) return send(res, 403, { error: 'registrants_only' });
    const next = { ...r, fb: fb || null };
    if (fb && !r.fbAt) next.fbAt = new Date().toISOString(); // «Facebook профайл» оноо холбосон өдрөөр тооцогдоно
    const sealed = seal(next);
    const cmds = [['SET', KEYS.code + c, sealed]];
    (list || []).forEach((x, i) => { const o = open(x); if (o && normalizeInvite(o.own) === c) cmds.push(['LSET', KEYS.list, String(i), sealed]); });
    await pipeline(cmds);
    Pts.invalidate();
    return send(res, 200, { ok: true, fb: next.fb });
  } catch (e) { return send(res, 502, { error: 'store_error' }); }
}

/* Урьсан хүн (гишүүн эсвэл бүртгүүлэгч) өөрийн урилгаар шууд бүртгүүлсэн хүний мэдээллийг засна. Утасны дугаар өөрчлөгдөхгүй. */
async function editInvitee(req, res) {
  const s0 = await G.memberUser(req);
  if (!s0) return send(res, 401, { error: 'login_required' });
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const c = s0.code, b = req.body || {};
  if (!/^[0-9a-f]{24}$/.test(String(b.eid || ''))) return send(res, 400, { error: 'eid' });
  if (await G.limit(`edinv:${c}`, 60, 3600)) return send(res, 429, { error: 'rate_limited' });
  try {
    const hit = (await allRegs()).find((x) => normalizeInvite(x.r.invite) === c && x.r.own && eidOf(x.r.own) === b.eid);
    if (!hit) return send(res, 404, { error: 'not_found' });
    const { vals, bad } = editFields(b.fields || {}, false);
    if (bad.length) return send(res, 400, { error: 'invalid', fields: bad });
    const next = await updateReg(hit, vals, 'inviter');
    req.ubActor = `урьсан ${fmtInvite(c)}`;
    await addHist(req, 'reg', normalizeInvite(hit.r.own), 'edit', `${next.last} ${next.first}`, diff(hit.r, next, REG_FIELDS));
    await G.audit(req, 'reg_edit_inv', `${next.last} ${next.first} · урьсан ${fmtInvite(c)}`);
    return send(res, 200, { ok: true, invitee: { eid: b.eid, t: next.t, last: next.last, first: next.first, dob: next.dob || null, age: age(next.dob), gender: next.gender || null, phone: next.phone, addr: next.addr, fb: next.fb || null,
      party: next.otherParty === true ? 'yes' : next.otherParty === false ? 'no' : '', partyName: next.partyName || '', edited: next.u } });
  } catch (e) {
    if (e.code === 'conflict') return send(res, 409, { error: 'conflict' });
    return send(res, 502, { error: 'store_error' });
  }
}

module.exports = async function handler(req, res) {
  try { loadMembers(); } catch (e) { return send(res, 503, { error: 'not_configured' }); }
  if (req.method === 'GET') {
    if (new URL(req.url, 'http://x').searchParams.get('points') === '1') {
      const m = await G.memberUser(req);
      if (!m) return send(res, 401, { error: 'login_required' });
      try { return await PM.meGet(req, res, m); } catch (e) { return send(res, 502, { error: 'store_error' }); }
    }
    return me(req, res);
  }
  if (req.method === 'POST') {
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const peek = await readJson(req, 8192); req.body = peek;
    if (peek.action === 'login') return login(req, res);
    if (peek.action === 'set_fb') return setFb(req, res);
    if (peek.action === 'edit_invitee') return editInvitee(req, res);
    if (peek.action === 'share_claim' || peek.action === 'share_cancel') {
      const m = await G.memberUser(req);
      if (!m) return send(res, 401, { error: 'login_required' });
      try { return await (peek.action === 'share_claim' ? PM.claim : PM.cancel)(req, res, m); } catch (e) { return send(res, 502, { error: 'store_error' }); }
    }
    if (peek.action === 'logout') { clearMember(req, res); return send(res, 200, { ok: true }); }
    return send(res, 400, { error: 'action' });
  }
  res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' });
};

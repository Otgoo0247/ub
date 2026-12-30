/*
 * /api/credentials — гишүүдийн нэвтрэх эрх (зөвхөн админ).
 *   GET                                  → { items:[{ code, name, kind, place, username, password, hashed, t }], legacy }
 *                                          password нь зөвхөн хуучин (hash болоогүй) бичлэгт; hash болсон бол ''
 *                                          Намын бүх гишүүн (members.enc); эрхгүй бол username хоосон
 *   POST {action:'generate'}             → эрхгүй бүх хүнд нэвтрэх нэр, санамсаргүй нууц үг үүсгэнэ
 *   POST {action:'generate', codes:[…]}  → зөвхөн заасан хүмүүст (эрхгүй бол)
 *   POST {action:'reset', code}          → нууц үгийг шинэчилнэ (нэвтрэх нэр хэвээр); шинэ нууц үгийг НЭГ УДАА буцаана
 *   POST {action:'hash_all'}             → хуучин нууц үгсийг hash болгоно (дараа нь харагдахгүй)
 *   generate-ийн хариу: { made, issued:[{ code, username, password }] } — эдгээр нууц үг дахин харагдахгүй
 */
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { normalizeInvite, fmtInvite } = require('../_lib/members');
const { liveMembers } = require('../_lib/live');
const { storeConfigured, pipeline, open, KEYS } = require('../_lib/store');
const { allCreds, ensureMany, resetPassword, hashAll } = require('../_lib/creds');

const given = (full) => String(full || '').trim().split(/\s+/).pop();

/* Бүх хүн: намын гишүүд + бүртгүүлэгчид */
async function people() {
  const out = [];
  const data = await liveMembers();
  const meta = data.meta || {};
  Object.entries(data.khoroo || {}).forEach(([k, list]) => (list || []).forEach((m) => {
    if (!m.i) return;
    const mk = meta[k] || {};
    out.push({ code: normalizeInvite(m.i), name: m.n, given: given(m.n), kind: 'member', place: [mk.district, mk.name].filter(Boolean).join(', ') });
  }));
  // Урилгаар бүртгүүлэгчид өөрийн урилгын кодоор нэвтэрдэг тул энд ороогүй
  return out;
}

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return G.deny(req, res);
  const sc = require('../_lib/regions').scopeOf(req);
  if (sc && sc !== require('../_lib/regions').UB) return req.method === 'POST' ? send(res, 403, { error: 'forbidden' }) : send(res, 200, { items: [], legacy: 0, regionOnly: true });
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  try {
    let all;
    try { all = await people(); } catch (e) { if (e.code === 'not_configured') return send(res, 503, { error: 'not_configured' }); throw e; }
    if (req.method === 'GET') {
      const creds = await allCreds();
      await G.audit(req, 'cred_view', '');
      const items = all.map((p) => { const c = creds.get(p.code); return { code: fmtInvite(p.code), name: p.name, kind: p.kind, place: p.place, username: c ? c.u : '', password: c && c.pw && !c.h ? c.pw : '', hashed: !!(c && c.h), t: c ? c.t : null }; });
      return send(res, 200, { items, legacy: items.filter((x) => x.password).length });
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req, 65536);
    if (b.action === 'generate') {
      const only = Array.isArray(b.codes) ? new Set(b.codes.map(normalizeInvite)) : null;
      const issued = await ensureMany(all.filter((p) => !only || only.has(p.code)).map((p) => ({ code: p.code, given: p.given })));
      await G.audit(req, 'cred_generate', `${issued.length} хүнд`);
      return send(res, 200, { ok: true, made: issued.length, issued: issued.map((x) => ({ code: fmtInvite(x.code), username: x.u, password: x.pw })) });
    }
    if (b.action === 'hash_all') {
      const n = await hashAll();
      await G.audit(req, 'cred_hash_all', `${n} нууц үг`);
      return send(res, 200, { ok: true, hashed: n });
    }
    if (b.action === 'reset') {
      const c = normalizeInvite(b.code);
      const p = all.find((x) => x.code === c);
      if (!p) return send(res, 404, { error: 'not_found' });
      const r = await resetPassword(c, p.given);
      await G.revokeMember(c).catch(() => {}); // хуучин нууц үгээр нээсэн сешнүүд хүчингүй
      await G.audit(req, 'cred_reset', p.name);
      return send(res, 200, { ok: true, username: r.u, password: r.pw });
    }
    return send(res, 400, { error: 'action' });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

/*
 * GET /api/registrations — урилгаар бүртгүүлсэн хүмүүсийн жагсаалт (зөвхөн дашбоардад нэвтэрсэн хэрэглэгч).
 * ?counts=1 — зөвхөн урилгын код тутмын тоо.
 * ?invite=7KQ2M-X9D4P — тухайн гишүүний урилгаар бүртгүүлсэн хүмүүс (гишүүний цонхонд).
 * POST { action:'update', own, fields:{ last, first, dob, gender, phone, addr, fb, party, partyName } } — засах (зөвхөн админ)
 * POST { action:'delete', own } — устгах (зөвхөн админ). Түүний урьсан хүмүүс хэвээр үлдэнэ, сешн нь хүчингүй болно.
 */
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { normalizeInvite, fmtInvite, INVITE_RE } = require('../_lib/members');
const { liveMembers } = require('../_lib/live');
const { storeConfigured, pipeline, open, KEYS } = require('../_lib/store');
const { editFields } = require('../_lib/regfields');
const { findReg, updateReg, deleteReg } = require('../_lib/regedit');

async function edit(req, res) {
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
  const b = await readJson(req, 8192);
  const own = normalizeInvite(b.own);
  if (!INVITE_RE.test(own)) return send(res, 400, { error: 'own' });
  try {
    const hit = await findReg(own);
    if (!hit) return send(res, 404, { error: 'not_found' });
    const name = `${hit.r.last} ${hit.r.first}`;
    if (b.action === 'delete') {
      await deleteReg(hit);
      await G.revokeMember(own).catch(() => {});
      await G.audit(req, 'reg_delete', `${name} · ${fmtInvite(own)}`);
      return send(res, 200, { ok: true });
    }
    if (b.action !== 'update') return send(res, 400, { error: 'action' });
    const { vals, bad } = editFields(b.fields || {}, true);
    if (bad.length) return send(res, 400, { error: 'invalid', fields: bad });
    const next = await updateReg(hit, vals, 'admin');
    await G.audit(req, 'reg_edit', `${next.last} ${next.first} · ${fmtInvite(own)}`);
    return send(res, 200, { ok: true, row: next });
  } catch (e) {
    if (e.code === 'duplicate_phone') return send(res, 409, { error: 'duplicate_phone' });
    if (e.code === 'conflict') return send(res, 409, { error: 'conflict' });
    return send(res, 502, { error: 'store_error' });
  }
}

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return send(res, 401, { error: 'login_required' });
  if (req.method === 'POST') { if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' }); return edit(req, res); }
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const q = new URL(req.url, 'http://x').searchParams;
  const countsOnly = q.get('counts') === '1';
  const only = q.get('invite') ? normalizeInvite(q.get('invite')) : '';
  try {
    if (countsOnly) {
      const [flat] = await pipeline([['HGETALL', KEYS.by]]);
      const counts = {};
      for (let i = 0; i + 1 < (flat || []).length; i += 2) counts[flat[i]] = Number(flat[i + 1]);
      return send(res, 200, { counts });
    }
    const [raw] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
    let members = null;
    try { members = await liveMembers(); } catch (e) { /* урьсан гишүүний нэргүйгээр буцаана */ }
    const rows = (raw || []).map(open).filter(Boolean).filter((r) => !only || normalizeInvite(r.invite) === only).map((r) => {
      const hit = members && members.byInvite.get(normalizeInvite(r.invite));
      const meta = hit && members.meta ? members.meta[hit.code] : null;
      return { ...r, inviter: hit ? hit.m.n : null, inviterPlace: meta ? `${meta.district}, ${meta.name}` : null };
    }).reverse();
    return send(res, 200, { total: rows.length, rows });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

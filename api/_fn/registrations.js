/*
 * GET /api/registrations — урилгаар бүртгүүлсэн хүмүүсийн жагсаалт (зөвхөн дашбоардад нэвтэрсэн хэрэглэгч).
 * ?counts=1 — зөвхөн урилгын код тутмын тоо.
 * ?invite=7KQ2M-X9D4P — тухайн гишүүний урилгаар бүртгүүлсэн хүмүүс (гишүүний цонхонд).
 * POST { action:'update', own, fields:{ last, first, dob, gender, phone, addr, fb, party, partyName } } — засах (зөвхөн админ)
 * POST { action:'delete', own } — хогийн саванд (30 хоног). Түүний урьсан хүмүүс хэвээр үлдэнэ, сешн нь хүчингүй болно.
 * POST { action:'restore'|'purge', own } — хогийн савнаас сэргээх / бүрмөсөн устгах; { action:'bulk_delete', owns:[…≤300] }
 * GET ?trash=1 — хогийн сав; ?history=<код> — засварын түүх
 */
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { normalizeInvite, fmtInvite, INVITE_RE } = require('../_lib/members');
const { liveMembers } = require('../_lib/live');
const { storeConfigured, pipeline, open, KEYS } = require('../_lib/store');
const { editFields } = require('../_lib/regfields');
const { findReg, updateReg, deleteReg, trashList, restoreReg, purgeReg } = require('../_lib/regedit');
const { addHist, histOf, diff, REG_FIELDS } = require('../_lib/hist');
const { regionOfAddr, scopeOf } = require('../_lib/regions');
/* Бүсийн админ: зөвхөн өөрийн бүсийн хүн (бусад бүсийнхийг «олдсонгүй» гэж үзнэ) */
const inScope = (req, r) => { const s = scopeOf(req); return !s || (r && regionOfAddr(r.addr) === s); };
async function trashHit(own) { return (await trashList()).find((x) => x.own === normalizeInvite(own)) || null; }

async function edit(req, res) {
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
  const b = await readJson(req, 65536);
  try {
    if (b.action === 'bulk_delete') {
      const owns = Array.isArray(b.owns) ? [...new Set(b.owns.map(normalizeInvite))].filter((x) => INVITE_RE.test(x)).slice(0, 300) : [];
      if (!owns.length) return send(res, 400, { error: 'owns' });
      let done = 0;
      for (const own of owns) {
        const hit = await findReg(own);
        if (!hit || !inScope(req, hit.r)) continue;
        try { await deleteReg(hit, req.ubAdmin.user); done += 1; } catch (e) { continue; }
        await G.revokeMember(own).catch(() => {});
        await addHist(req, 'reg', own, 'delete', `${hit.r.last} ${hit.r.first}`);
      }
      await G.audit(req, 'reg_bulk_delete', `${done} хүн`);
      return send(res, 200, { ok: true, deleted: done });
    }
    const own = normalizeInvite(b.own);
    if (!INVITE_RE.test(own)) return send(res, 400, { error: 'own' });
    if ((b.action === 'restore' || b.action === 'purge') && scopeOf(req)) {
      const t = await trashHit(own);
      if (!t || !inScope(req, t.r)) return send(res, 404, { error: 'not_found' });
    }
    if (b.action === 'restore') {
      const r = await restoreReg(own);
      await addHist(req, 'reg', own, 'restore', `${r.last} ${r.first}`);
      await G.audit(req, 'reg_restore', `${r.last} ${r.first} · ${fmtInvite(own)}`);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'purge') {
      const r = await purgeReg(own);
      await addHist(req, 'reg', own, 'purge', r ? `${r.last} ${r.first}` : '');
      await G.audit(req, 'reg_purge', r ? `${r.last} ${r.first} · ${fmtInvite(own)}` : fmtInvite(own));
      return send(res, 200, { ok: true });
    }
    const hit = await findReg(own);
    if (!hit || !inScope(req, hit.r)) return send(res, 404, { error: 'not_found' });
    const name = `${hit.r.last} ${hit.r.first}`;
    if (b.action === 'delete') {
      await deleteReg(hit, req.ubAdmin.user);
      await G.revokeMember(own).catch(() => {});
      await addHist(req, 'reg', own, 'delete', name);
      await G.audit(req, 'reg_delete', `${name} · ${fmtInvite(own)}`);
      return send(res, 200, { ok: true });
    }
    if (b.action !== 'update') return send(res, 400, { error: 'action' });
    const { vals, bad } = editFields(b.fields || {}, true);
    if (bad.length) return send(res, 400, { error: 'invalid', fields: bad });
    if (!inScope(req, vals)) return send(res, 400, { error: 'region', fields: ['addr'] }); // өөр бүс рүү шилжүүлэхгүй
    const next = await updateReg(hit, vals, 'admin');
    await addHist(req, 'reg', own, 'edit', `${next.last} ${next.first}`, diff(hit.r, next, REG_FIELDS));
    await G.audit(req, 'reg_edit', `${next.last} ${next.first} · ${fmtInvite(own)}`);
    return send(res, 200, { ok: true, row: next });
  } catch (e) {
    if (e.code === 'duplicate_phone') return send(res, 409, { error: 'duplicate_phone' });
    if (e.code === 'conflict') return send(res, 409, { error: 'conflict' });
    if (e.code === 'not_found') return send(res, 404, { error: 'not_found' });
    return send(res, 502, { error: 'store_error' });
  }
}

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return G.deny(req, res);
  if (req.method === 'POST') { if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' }); return edit(req, res); }
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const q = new URL(req.url, 'http://x').searchParams;
  const countsOnly = q.get('counts') === '1';
  const only = q.get('invite') ? normalizeInvite(q.get('invite')) : '';
  try {
    if (q.get('trash') === '1') {
      const items = (await trashList()).filter((x) => inScope(req, x.r)).map((x) => ({ ...x.r, deletedAt: x.dt, deletedBy: x.by }));
      return send(res, 200, { items, days: 30 });
    }
    if (q.get('history')) {
      const own = normalizeInvite(q.get('history'));
      if (!INVITE_RE.test(own)) return send(res, 400, { error: 'own' });
      if (scopeOf(req)) { const h = (await findReg(own)) || (await trashHit(own)); if (!h || !inScope(req, h.r)) return send(res, 404, { error: 'not_found' }); }
      return send(res, 200, { items: await histOf('reg', own) });
    }
    if (countsOnly && scopeOf(req)) {
      const [l] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
      const counts = {};
      (l || []).forEach((s) => { const r = open(s); if (r && inScope(req, r)) { const k = normalizeInvite(r.invite); counts[k] = (counts[k] || 0) + 1; } });
      return send(res, 200, { counts });
    }
    if (countsOnly) {
      const [flat] = await pipeline([['HGETALL', KEYS.by]]);
      const counts = {};
      for (let i = 0; i + 1 < (flat || []).length; i += 2) counts[flat[i]] = Number(flat[i + 1]);
      return send(res, 200, { counts });
    }
    const [raw] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
    let members = null;
    try { members = await liveMembers(); } catch (e) { /* урьсан гишүүний нэргүйгээр буцаана */ }
    const rows = (raw || []).map(open).filter(Boolean).filter((r) => (!only || normalizeInvite(r.invite) === only) && inScope(req, r)).map((r) => {
      const hit = members && members.byInvite.get(normalizeInvite(r.invite));
      const meta = hit && members.meta ? members.meta[hit.code] : null;
      return { ...r, inviter: hit ? hit.m.n : null, inviterPlace: meta ? `${meta.district}, ${meta.name}` : null };
    }).sort((a, b) => String(b.t).localeCompare(String(a.t)));
    return send(res, 200, { total: rows.length, rows });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

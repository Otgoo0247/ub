/*
 * /api/members                 — хотын бүх гишүүд
 * /api/members?district=Баянгол — дүүргийн гишүүд
 * /api/members?khoroo=BGD_01    — хорооны гишүүд          (бүгд зөвхөн нэвтэрсэн хэрэглэгчид)
 * Нэвтрэлтийг middleware.js ба api/_lib/session.js хариуцна; энд дахин шалгана (давхар хамгаалалт).
 * MEMBERS_KEY — private/members.enc-ийг тайлах 64 тэмдэгт hex түлхүүр (tools/members.key).
 * ?deleted=1 — устгасан гишүүдийг тусад нь (deleted: [...]) буцаана.
 * POST { action:'update', code, fields:{ n, g, a, s, u } } | { action:'delete', code } | { action:'restore', code } — зөвхөн админ.
 *   members.enc-ийг өөрчлөхгүй: засвар Upstash-ийн ubmem:v1:ovr давхаргад хадгалагдана (api/_lib/live.js).
 */
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { normalizeInvite, fmtInvite, INVITE_RE } = require('../_lib/members');
const { liveMembers, getOverlay, putOverlay, memberFields } = require('../_lib/live');
const { storeConfigured, pipeline, open } = require('../_lib/store');
const { addHist, histOf, diff, MEM_FIELDS } = require('../_lib/hist');
const { UB, scopeOf } = require('../_lib/regions');

async function edit(req, res) {
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const b = await readJson(req, 65536);
  if (b.action === 'bulk_update' || b.action === 'bulk_delete') return bulk(req, res, b);
  const code = normalizeInvite(b.code);
  if (!INVITE_RE.test(code)) return send(res, 400, { error: 'code' });
  try {
    const data = await liveMembers(true);
    const hit = data.byInvite.get(code) || null;
    const gone = data.deleted.find((x) => x.m.i && normalizeInvite(x.m.i) === code) || null;
    if (!hit && !gone) return send(res, 404, { error: 'not_found' });
    const prev = (await getOverlay(code)) || {};
    const now = new Date().toISOString();
    const name = (hit || gone).m.n;
    if (b.action === 'update') {
      if (!hit) return send(res, 409, { error: 'deleted' });
      const { f, bad } = memberFields(b.fields || {});
      if (bad.length) return send(res, 400, { error: 'invalid', fields: bad });
      await putOverlay(code, { ...prev, f: { ...(prev.f || {}), ...f }, t: now, by: req.ubAdmin.user });
      await addHist(req, 'member', code, 'edit', f.n, diff(hit.m, { ...hit.m, ...f }, MEM_FIELDS));
      await G.audit(req, 'member_edit', `${f.n} · ${fmtInvite(code)}`);
      const fresh = (await liveMembers(true)).byInvite.get(code);
      return send(res, 200, { ok: true, member: fresh ? fresh.m : null });
    }
    if (b.action === 'delete') {
      if (!hit) return send(res, 409, { error: 'deleted' });
      await putOverlay(code, { ...prev, del: true, dt: now, t: prev.t || now, by: req.ubAdmin.user });
      await G.revokeMember(code).catch(() => {});
      await addHist(req, 'member', code, 'delete', name);
      // Нэвтрэх эрхийг устгана (сэргээхэд дахин үүсгэнэ)
      const [raw] = await pipeline([['HGET', 'ubcred:v1:code', code]]);
      const cr = raw ? open(raw) : null;
      await pipeline([['HDEL', 'ubcred:v1:code', code], ...(cr && cr.u ? [['HDEL', 'ubcred:v1:user', cr.u]] : [])]).catch(() => {});
      await G.audit(req, 'member_delete', `${name} · ${fmtInvite(code)}`);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'restore') {
      if (!gone) return send(res, 409, { error: 'not_deleted' });
      const { del, dt, ...rest } = prev;
      await putOverlay(code, { ...rest, t: rest.t || now, by: req.ubAdmin.user });
      await addHist(req, 'member', code, 'restore', name);
      await G.audit(req, 'member_restore', `${name} · ${fmtInvite(code)}`);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'action' });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
}

const CODE_RE = /^[A-Z]{2,4}_\d{1,3}$/;

/* Олон гишүүнд нэг дор: төлөв/үүр өөрчлөх эсвэл устгах */
async function bulk(req, res, b) {
  const codes = Array.isArray(b.codes) ? [...new Set(b.codes.map(normalizeInvite))].filter((x) => INVITE_RE.test(x)).slice(0, 500) : [];
  if (!codes.length) return send(res, 400, { error: 'codes' });
  const clean = (s) => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 40) || null;
  const f = {};
  if (b.action === 'bulk_update') {
    const x = b.fields || {};
    if ('s' in x) f.s = clean(x.s);
    if ('u' in x) f.u = clean(x.u);
    if (!Object.keys(f).length) return send(res, 400, { error: 'fields' });
  }
  try {
    const data = await liveMembers(true), now = new Date().toISOString();
    let done = 0;
    for (const code of codes) {
      const hit = data.byInvite.get(code);
      if (!hit) continue;
      const prev = (await getOverlay(code)) || {};
      if (b.action === 'bulk_update') {
        await putOverlay(code, { ...prev, f: { ...(prev.f || {}), ...f }, t: now, by: req.ubAdmin.user });
        await addHist(req, 'member', code, 'edit', hit.m.n, diff(hit.m, { ...hit.m, ...f }, MEM_FIELDS));
      } else {
        await putOverlay(code, { ...prev, del: true, dt: now, t: prev.t || now, by: req.ubAdmin.user });
        await G.revokeMember(code).catch(() => {});
        const [raw] = await pipeline([['HGET', 'ubcred:v1:code', code]]);
        const cr = raw ? open(raw) : null;
        await pipeline([['HDEL', 'ubcred:v1:code', code], ...(cr && cr.u ? [['HDEL', 'ubcred:v1:user', cr.u]] : [])]).catch(() => {});
        await addHist(req, 'member', code, 'delete', hit.m.n);
      }
      done += 1;
    }
    await G.audit(req, b.action === 'bulk_update' ? 'member_bulk_edit' : 'member_bulk_delete', `${done} гишүүн`);
    return send(res, 200, { ok: true, done });
  } catch (e) { return send(res, 502, { error: 'store_error' }); }
}

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return G.deny(req, res);
  // Намын гишүүд бүгд УБ-ын хороодоор бүртгэлтэй — бусад бүсийн админд хоосон жагсаалт, засах эрхгүй
  const sc = scopeOf(req);
  if (sc && sc !== UB) return req.method === 'POST' ? send(res, 403, { error: 'forbidden' }) : send(res, 200, { scope: 'region', members: [], deleted: [], items: [], regionOnly: true });
  if (req.method === 'POST') return edit(req, res);
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  const q = new URL(req.url, 'http://x').searchParams;
  const code = q.get('khoroo') || '', district = q.get('district') || '';
  if (code && !CODE_RE.test(code)) return send(res, 400, { error: 'khoroo' });
  let data;
  try { data = await liveMembers(); } catch (e) { return send(res, e.code === 'not_configured' ? 503 : 500, { error: e.code || 'data_unreadable' }); }
  const meta = data.meta || {};
  if (district && !Object.values(meta).some((m) => m.district === district)) return send(res, 400, { error: 'district' });
  const codes = code ? [code] : Object.keys(data.khoroo).filter((c) => !district || (meta[c] && meta[c].district === district));
  const rows = [];
  codes.forEach((c) => (data.khoroo[c] || []).forEach((m) => rows.push({ ...m, dist: meta[c] ? meta[c].district : '', kno: meta[c] ? meta[c].no : 0, kh: meta[c] ? meta[c].name : c })));
  rows.sort((a, b) => a.dist.localeCompare(b.dist, 'mn') || a.kno - b.kno || a.n.localeCompare(b.n, 'mn'));
  const out = { scope: code ? 'khoroo' : district ? 'district' : 'city', khoroo: code || null, district: district || null, generated: data.generated, members: rows };
  if (q.get('history')) {
    const c = normalizeInvite(q.get('history'));
    if (!INVITE_RE.test(c)) return send(res, 400, { error: 'code' });
    try { return send(res, 200, { items: await histOf('member', c) }); } catch (e) { return send(res, 502, { error: 'store_error' }); }
  }
  if (q.get('deleted') === '1') out.deleted = data.deleted.map(({ m, code: k }) => ({ ...m, dist: meta[k] ? meta[k].district : '', kno: meta[k] ? meta[k].no : 0, kh: meta[k] ? meta[k].name : k }));
  return send(res, 200, out);
};

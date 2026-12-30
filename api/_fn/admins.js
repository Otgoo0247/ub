/*
 * /api/admins — админ хэрэглэгчид (зөвхөн эзэмшигч; эрхийн бодлогоор api/_lib/admins.js).
 *   GET → { owner, roles, items:[{ u, name, role, roleName, totp, disabled, t, by, last }] }
 *   POST { action:'create', u, name, role, password?, totp? }   → { ok, password? (үүсгэсэн бол нэг удаа), otpauth?, secret? }
 *   POST { action:'update', u, name?, role?, disabled? }         — эрх/хаалт өөрчлөгдвөл тухайн админы сешн хүчингүй
 *   POST { action:'reset_password', u, password? }               → { ok, password? }
 *   POST { action:'totp', u, on }                                → { ok, otpauth?, secret? }
 *   POST { action:'delete', u }
 */
const crypto = require('crypto');
const { send, readJson, config } = require('../_lib/session');
const G = require('../_lib/guard');
const A = require('../_lib/admins');
const { storeConfigured, pipeline, seal } = require('../_lib/store');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newSecret = () => { const b = crypto.randomBytes(20); let bits = ''; b.forEach((x) => { bits += x.toString(2).padStart(8, '0'); }); let s = ''; for (let i = 0; i + 5 <= bits.length; i += 5) s += B32[parseInt(bits.slice(i, i + 5), 2)]; return s; };
const PW_ABC = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newPassword = () => Array.from({ length: 16 }, () => PW_ABC[crypto.randomInt(PW_ABC.length)]).join('');
const otpauth = (u, secret) => `otpauth://totp/${encodeURIComponent(`SDS админ:${u}`)}?secret=${secret}&issuer=${encodeURIComponent('SDS админ')}&digits=6&period=30`;
const clean = (s, n) => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, n);
const ROLE_OK = (r) => r === 'admin' || r === 'events' || r === 'viewer' || r === 'region';
const { isRegion, regionName } = require('../_lib/regions');
/* Бүс бүрт нэг идэвхтэй бүсийн админ */
async function regionTaken(region, exceptU) {
  return (await A.listAdmins()).find((a) => a.role === 'region' && a.region === region && !a.disabled && a.u !== exceptU) || null;
}

module.exports = async function handler(req, res) {
  const me = await G.adminInfo(req);
  if (!me) return G.deny(req, res);
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const cfg = config();
  try {
    if (req.method === 'GET') {
      const items = (await A.listAdmins()).map(A.publicRec);
      return send(res, 200, { owner: cfg ? cfg.user : '', roles: A.ROLES, regions: require('../_lib/regions').REGIONS.map(({ id, name }) => ({ id, name })), items });
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req, 4096);
    const u = A.normUser(b.u);
    if (!A.USER_RE.test(u)) return send(res, 400, { error: 'invalid', fields: ['u'] });
    if (cfg && u === cfg.user.toLowerCase()) return send(res, 400, { error: 'owner_name' });
    const now = new Date().toISOString();
    if (b.action === 'create') {
      const bad = [];
      const name = clean(b.name, 60); if (!name) bad.push('name');
      if (!ROLE_OK(b.role)) bad.push('role');
      if (b.role === 'region' && !isRegion(b.region)) bad.push('region');
      const given = b.password ? String(b.password) : '';
      if (given && (given.length < 12 || given.length > 128)) bad.push('password');
      if (bad.length) return send(res, 400, { error: 'invalid', fields: bad });
      if (b.role === 'region') { const t = await regionTaken(b.region); if (t) return send(res, 409, { error: 'region_taken', by: t.u, regionName: regionName(b.region) }); }
      const pw = given || newPassword();
      const secret = b.totp ? newSecret() : null;
      const rec = { u, name, role: b.role, region: b.role === 'region' ? b.region : null, ...A.hashPw(pw), totp: secret, disabled: false, pwAt: 0, t: now, by: me.user };
      const [ok] = await pipeline([['HSETNX', A.KEY, u, seal(rec)]]);
      if (Number(ok) !== 1) return send(res, 409, { error: 'exists' });
      await G.audit(req, 'admin_create', `${u} · ${A.ROLES[b.role]}${rec.region ? ` · ${regionName(rec.region)}` : ''}`);
      return send(res, 200, { ok: true, item: A.publicRec(rec), password: given ? undefined : pw, secret: secret || undefined, otpauth: secret ? otpauth(u, secret) : undefined });
    }
    const rec = await A.getAdmin(u);
    if (!rec) return send(res, 404, { error: 'not_found' });
    if (b.action === 'update') {
      const next = { ...rec };
      if (b.name != null) { const name = clean(b.name, 60); if (!name) return send(res, 400, { error: 'invalid', fields: ['name'] }); next.name = name; }
      if (b.role != null) { if (!ROLE_OK(b.role)) return send(res, 400, { error: 'invalid', fields: ['role'] }); next.role = b.role; }
      if (b.region !== undefined) next.region = b.region || null;
      if (next.role !== 'region') next.region = null;
      else if (!isRegion(next.region)) return send(res, 400, { error: 'invalid', fields: ['region'] });
      if (b.disabled != null) next.disabled = !!b.disabled;
      if (next.role === 'region' && !next.disabled) { const t = await regionTaken(next.region, u); if (t) return send(res, 409, { error: 'region_taken', by: t.u, regionName: regionName(next.region) }); }
      if (next.role !== rec.role || next.region !== rec.region || next.disabled !== rec.disabled) next.pwAt = Math.floor(Date.now() / 1000);
      await A.putAdmin(next);
      await G.audit(req, 'admin_update', `${u} · ${A.ROLES[next.role]}${next.disabled ? ' · хаасан' : ''}`);
      return send(res, 200, { ok: true, item: A.publicRec(next) });
    }
    if (b.action === 'reset_password') {
      const given = b.password ? String(b.password) : '';
      if (given && (given.length < 12 || given.length > 128)) return send(res, 400, { error: 'invalid', fields: ['password'] });
      const pw = given || newPassword();
      await A.putAdmin({ ...rec, ...A.hashPw(pw), pwAt: Math.floor(Date.now() / 1000) });
      await G.audit(req, 'admin_password', u);
      return send(res, 200, { ok: true, password: given ? undefined : pw });
    }
    if (b.action === 'totp') {
      const secret = b.on ? newSecret() : null;
      await A.putAdmin({ ...rec, totp: secret, pwAt: Math.floor(Date.now() / 1000) });
      await G.audit(req, 'admin_totp', `${u} · ${secret ? 'асаасан' : 'унтраасан'}`);
      return send(res, 200, { ok: true, secret: secret || undefined, otpauth: secret ? otpauth(u, secret) : undefined });
    }
    if (b.action === 'delete') {
      await A.delAdmin(u);
      await G.audit(req, 'admin_delete', u);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'action' });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

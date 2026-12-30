/*
 * /api/backup — бүх өгөгдлийн нөөц хуулбар, сэргээх, туршилтын өгөгдөл цэвэрлэх.
 *   GET                                         → .ubbak файл (эзэмшигч, «Бүрэн эрх»-тэй админ)
 *       Бүх утгыг тайлж JSON болгоод gzip-ээр шахаж, бүтэн файлыг MEMBERS_KEY-ээр (AES-256-GCM) дахин шифрлэнэ.
 *       Ирцийн ЗУРАГ ордоггүй (хэмжээ их). Тооцоолж болох түлхүүрүүдийг (код, утасны индекс) сэргээхэд дахин үүсгэнэ.
 *   GET ?info=1                                 → { groups:[{ id, name, keys, items }] } — бүлэг бүрийн хэмжээ
 *   POST { action:'restore', data, confirm:'СЭРГЭЭХ' }        — зөвхөн эзэмшигч; файлд байгаа бүлгүүдийг бүрэн солино
 *   POST { action:'clear', groups:[…], confirm:'УСТГАХ' }      — зөвхөн эзэмшигч; сонгосон бүлгийн өгөгдлийг устгана
 */
const zlib = require('zlib');
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { storeConfigured, pipeline, seal, open, phoneKey, KEYS } = require('../_lib/store');
const { normalizeInvite } = require('../_lib/members');
const live = require('../_lib/live');

/* Бүлэг: тогтмол түлхүүрүүд [нэр, төрөл], SCAN-аар олох (нөөцлөх) загвар, цэвэрлэхэд устгах нэмэлт загвар */
const GROUPS = [
  { id: 'regs', name: 'Урилгаар бүртгүүлэгчид', keys: [[KEYS.list, 'list'], [KEYS.by, 'hash'], ['ubreg:v1:trash', 'hash']], wipe: ['ubreg:v1:code:*', 'ubreg:v1:phone:*'], clear: true },
  { id: 'att', name: 'Ирц', keys: [['ubatt:v1:meta', 'hash']], scan: ['ubatt:v1:done:*'], wipe: ['ubatt:v1:done:*'], wipeClear: ['ubatt:v1:ph:*'], clear: true },
  { id: 'ann', name: 'Зарлал, арга хэмжээ', keys: [['ubann:v1', 'hash']], clear: true },
  { id: 'tasks', name: 'Ажлын хуанли', keys: [['ubtask:v1', 'hash']], clear: true },
  { id: 'surveys', name: 'Судалгаа ба хариулт', keys: [['ubsurv:v1', 'hash']], scan: ['ubsurv:v1:r:*', 'ubsurv:v1:d:*'], wipe: ['ubsurv:v1:r:*', 'ubsurv:v1:d:*'], clear: true },
  { id: 'members', name: 'Гишүүдийн засвар, устгал', keys: [['ubmem:v1:ovr', 'hash']], clear: true },
  { id: 'creds', name: 'Гишүүдийн нэвтрэх эрх', keys: [['ubcred:v1:code', 'hash'], ['ubcred:v1:user', 'hash']], clear: true },
  { id: 'leaders', name: '21 аймгийн ахлагчид', keys: [['ublead:v1', 'string']], clear: true },
  { id: 'points', name: 'Оноо (дүрэм, share-ийн хүсэлт, урамшуулал)', keys: [['ubpts:v1:rules', 'string'], ['ubpts:v1:claims', 'hash'], ['ubpts:v1:adj', 'hash'], ['ubpts:v1:ref', 'list']], clear: true },
  { id: 'settings', name: 'Тохиргоо', keys: [['ubcfg:v1', 'hash']] },
  { id: 'admins', name: 'Админ хэрэглэгчид', keys: [['ubadm:v1:users', 'hash']] },
  { id: 'logs', name: 'Аюулгүй байдал, засварын түүх', keys: [['ubaudit:v1', 'list'], ['ubhist:v1', 'list']] },
];
const enc = (v) => { const o = open(v); return o !== null ? { o } : { r: v }; };
const dec = (x) => (x && 'o' in x ? seal(x.o) : x ? x.r : null);

async function chunks(cmds, n = 400) { const out = []; for (let i = 0; i < cmds.length; i += n) out.push(...await pipeline(cmds.slice(i, i + n))); return out; }
async function scanKeys(pattern) {
  const out = []; let cur = '0';
  for (let i = 0; i < 1000; i += 1) {
    const [r] = await pipeline([['SCAN', cur, 'MATCH', pattern, 'COUNT', '1000']]);
    cur = String(r[0]); (r[1] || []).forEach((k) => out.push(k));
    if (cur === '0') break;
  }
  return [...new Set(out)];
}
async function typeOf(k) { const [t] = await pipeline([['TYPE', k]]); return t; }
async function readKey(k, type) {
  if (type === 'hash') { const [flat] = await pipeline([['HGETALL', k]]); const h = {}; for (let i = 0; i + 1 < (flat || []).length; i += 2) h[flat[i]] = enc(flat[i + 1]); return h; }
  if (type === 'list') { const [l] = await pipeline([['LRANGE', k, '0', '-1']]); return (l || []).map(enc); }
  const [v, ttl] = await pipeline([['GET', k], ['PTTL', k]]);
  return v == null ? null : { ...enc(v), ttl: Number(ttl) > 0 ? Number(ttl) : 0 };
}

async function dump() {
  const out = {};
  for (const g of GROUPS) {
    const keys = {};
    for (const [k, type] of g.keys) { const v = await readKey(k, type); if (v && (type !== 'hash' || Object.keys(v).length) && (type !== 'list' || v.length)) keys[k] = { type, v }; }
    for (const pat of g.scan || []) {
      for (const k of await scanKeys(pat)) { const type = await typeOf(k); if (type === 'none') continue; const v = await readKey(k, type); if (v) keys[k] = { type, v }; }
    }
    out[g.id] = keys;
  }
  return out;
}
const sizeOf = (keys) => Object.values(keys).reduce((s, x) => s + (x.type === 'hash' ? Object.keys(x.v).length : x.type === 'list' ? x.v.length : 1), 0);

async function wipe(g, withClearExtras) {
  const keys = g.keys.map(([k]) => k);
  for (const pat of [...(g.wipe || []), ...(withClearExtras ? g.wipeClear || [] : [])]) keys.push(...await scanKeys(pat));
  if (keys.length) await chunks(keys.map((k) => ['DEL', k]));
  return keys.length;
}
async function write(keys) {
  const cmds = [];
  Object.entries(keys).forEach(([k, { type, v }]) => {
    if (type === 'hash') { const ent = Object.entries(v); for (let i = 0; i < ent.length; i += 200) cmds.push(['HSET', k, ...ent.slice(i, i + 200).flatMap(([f, x]) => [f, dec(x)])]); }
    else if (type === 'list') { for (let i = 0; i < v.length; i += 200) cmds.push(['RPUSH', k, ...v.slice(i, i + 200).map(dec)]); }
    else if (v) cmds.push(v.ttl ? ['SET', k, dec(v), 'PX', String(v.ttl)] : ['SET', k, dec(v)]);
  });
  if (cmds.length) await chunks(cmds, 50);
}
/* Бүртгүүлэгчийн жагсаалтаас код, утасны индексийг дахин үүсгэнэ */
async function deriveRegs() {
  const [l] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
  const cmds = [];
  (l || []).forEach((s) => { const r = open(s); if (r && r.own) { const c = normalizeInvite(r.own); cmds.push(['SET', KEYS.code + c, s]); if (r.phone) cmds.push(['SET', phoneKey(r.phone), c]); } });
  if (cmds.length) await chunks(cmds);
  return cmds.length;
}

module.exports = async function handler(req, res) {
  const me = await G.adminInfo(req);
  if (!me) return G.deny(req, res);
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  try {
    if (req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams;
      const data = await dump();
      if (q.get('info') === '1') return send(res, 200, { groups: GROUPS.map((g) => ({ id: g.id, name: g.name, items: sizeOf(data[g.id] || {}), clear: !!g.clear })) });
      const now = new Date();
      const body = { app: 'ub-dashboard', v: 1, t: now.toISOString(), by: me.user, groups: data, counts: Object.fromEntries(GROUPS.map((g) => [g.id, sizeOf(data[g.id] || {})])) };
      const file = seal({ z: zlib.gzipSync(Buffer.from(JSON.stringify(body), 'utf8')).toString('base64') });
      await G.audit(req, 'backup_download', `${Math.round(file.length / 1024)} КБ`);
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="ub-backup-${stamp}.ubbak"`);
      res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.end(file);
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req, 4.4 * 1024 * 1024);
    if (b.action === 'restore') {
      if (b.confirm !== 'СЭРГЭЭХ') return send(res, 400, { error: 'confirm' });
      const o = open(String(b.data || '').trim());
      let body = null;
      try { body = o && o.z ? JSON.parse(zlib.gunzipSync(Buffer.from(o.z, 'base64')).toString('utf8')) : null; } catch (e) { body = null; }
      if (!body || body.app !== 'ub-dashboard' || body.v !== 1 || !body.groups) return send(res, 400, { error: 'bad_file' });
      const done = [];
      for (const g of GROUPS) {
        if (!(g.id in body.groups)) continue;
        await wipe(g, false);
        await write(body.groups[g.id] || {});
        if (g.id === 'regs') await deriveRegs();
        done.push(g.id);
      }
      live.invalidate(); require("../_lib/points").invalidate();
      await G.audit(req, 'backup_restore', `${body.t.slice(0, 16)} нөөцөөс · ${done.length} бүлэг`);
      return send(res, 200, { ok: true, restored: done, from: body.t, counts: body.counts });
    }
    if (b.action === 'clear') {
      if (b.confirm !== 'УСТГАХ') return send(res, 400, { error: 'confirm' });
      const ids = new Set(Array.isArray(b.groups) ? b.groups : []);
      const todo = GROUPS.filter((g) => g.clear && ids.has(g.id));
      if (!todo.length) return send(res, 400, { error: 'groups' });
      for (const g of todo) await wipe(g, true);
      live.invalidate(); require("../_lib/points").invalidate();
      await G.audit(req, 'data_clear', todo.map((g) => g.name).join(', '));
      return send(res, 200, { ok: true, cleared: todo.map((g) => g.id) });
    }
    return send(res, 400, { error: 'action' });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

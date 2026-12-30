/*
 * /api/tasks — админы ажлын хуанли (зөвхөн админ).
 *   GET                                         → { items:[{id,title,date,time,owner,note,status,progress,t,u,doneAt}], storage }
 *   POST {action:'create', title, date, time?, owner?, note?, status?, progress?}
 *   POST {action:'update', id, …ижил талбарууд}
 *   POST {action:'delete', id}
 * status: 'plan' (төлөвлөсөн) | 'doing' (хийгдэж буй) | 'done' (дууссан); progress: 0–100 (дууссан = 100).
 * Хадгалалт: Upstash Redis hash ubtask:v1, ажил бүр MEMBERS_KEY-ээр шифрлэгдэнэ. Өөрчлөлт бүр аюулгүй байдлын бүртгэлд орно.
 */
const crypto = require('crypto');
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { storeConfigured, pipeline, seal, open } = require('../_lib/store');

const KEY = 'ubtask:v1';
const MAX_ITEMS = 3000;
const LIM = { title: 140, owner: 60, note: 1500 };
const STATUS = ['plan', 'doing', 'done'];

const clean = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);
const okDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : '');
const okTime = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
const okId = (v) => (/^[a-f0-9]{16}$/.test(String(v || '')) ? String(v) : '');

function fields(b) {
  const f = { title: clean(b.title, LIM.title), owner: clean(b.owner, LIM.owner), note: clean(b.note, LIM.note),
    date: okDate(String(b.date || '')), time: okTime(String(b.time || '')) };
  if (!f.title) return { error: 'title_required' };
  if (!f.date) return { error: 'date_required' };
  let status = STATUS.includes(b.status) ? b.status : 'plan';
  let progress = Math.round(Number(b.progress));
  if (!Number.isFinite(progress)) progress = status === 'done' ? 100 : 0;
  progress = Math.max(0, Math.min(100, progress));
  if (status === 'done') progress = 100;
  else if (progress === 100) status = 'done';
  else if (progress > 0 && status === 'plan') status = 'doing';
  f.status = status; f.progress = progress;
  return { f };
}

async function all() {
  const [raw] = await pipeline([['HGETALL', KEY]]);
  const out = [];
  for (let i = 0; i + 1 < (raw || []).length; i += 2) { const r = open(raw[i + 1]); if (r && r.id) out.push(r); }
  return out.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
}

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return send(res, 401, { error: 'login_required' });
  if (req.method === 'GET') {
    if (!storeConfigured()) return send(res, 200, { items: [], storage: false });
    try { return send(res, 200, { items: await all(), storage: true }); } catch (e) { return send(res, 502, { error: 'store_error' }); }
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const b = await readJson(req, 8192);
  try {
    if (b.action === 'delete') {
      const id = okId(b.id); if (!id) return send(res, 400, { error: 'id' });
      const [old] = await pipeline([['HGET', KEY, id]]); const r = old ? open(old) : null;
      await pipeline([['HDEL', KEY, id]]);
      await G.audit(req, 'task_delete', r ? `${r.date} · ${r.title}` : id);
      return send(res, 200, { ok: true });
    }
    if (b.action !== 'create' && b.action !== 'update') return send(res, 400, { error: 'action' });
    const { f, error } = fields(b);
    if (error) return send(res, 400, { error });
    const now = new Date().toISOString();
    let rec;
    if (b.action === 'update') {
      const id = okId(b.id); if (!id) return send(res, 400, { error: 'id' });
      const [old] = await pipeline([['HGET', KEY, id]]); const prev = old ? open(old) : null;
      if (!prev) return send(res, 404, { error: 'not_found' });
      rec = { ...prev, ...f, u: now, doneAt: f.status === 'done' ? (prev.doneAt || now) : null };
      await G.audit(req, prev.status !== 'done' && f.status === 'done' ? 'task_done' : 'task_update', `${f.date} · ${f.title} · ${f.progress}%`);
    } else {
      const [n] = await pipeline([['HLEN', KEY]]);
      if (Number(n) >= MAX_ITEMS) return send(res, 409, { error: 'too_many' });
      rec = { id: crypto.randomBytes(8).toString('hex'), ...f, t: now, u: null, doneAt: f.status === 'done' ? now : null };
      await G.audit(req, 'task_create', `${f.date} · ${f.title}`);
    }
    await pipeline([['HSET', KEY, rec.id, seal(rec)]]);
    return send(res, 200, { ok: true, item: rec });
  } catch (e) { return send(res, 502, { error: 'store_error' }); }
};

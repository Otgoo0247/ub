/*
 * /api/survey — судалгаа.
 *  Бөглөгч:
 *   GET  ?id=<id>                 → { survey (асуултууд), done } — нээлттэй судалгаа. audience='members' бол нэвтэрсэн гишүүн шаардана.
 *   GET  ?list=1                  → нэвтэрсэн гишүүнд нээлттэй «гишүүдийн» судалгаанууд ({ items:[{id,title,desc,done}] })
 *   POST {action:'respond', id, answers:{<qid>: string | string[] | number}, ref?:<урилгын код>}
 *        ref — судалгааг хуваалцсан хүний код: түүнд «бөглүүлсэн» оноо (api/_lib/points.js) өгнө. Өөрийгөө ref болговол тооцохгүй.
 *        Гишүүдийн судалгаа: нэг хүн нэг удаа. anon=true бол хэн бөглөснийг ХАДГАЛАХГҮЙ (давхардлыг зөвхөн HMAC-аар шалгана).
 *        Нээлттэй (холбоостой хэн ч): IP тутамд цагт 20, нэг хөтчөөс нэг удаа (күүки).
 *  Админ:
 *   GET                           → { items:[судалгаа + хариултын тоо] }
 *   GET  ?id=<id>&results=1       → { survey, responses:[{t, who?, a}] }
 *   POST {action:'create'|'update', id?, title, desc, audience:'members'|'public', anon, questions:[…]}
 *   POST {action:'status', id, status:'draft'|'open'|'closed'} | {action:'delete', id}
 *  Асуулт: { id, type:'single'|'multi'|'scale'|'text', text, required, options:[…] (single/multi) }
 *  Хадгалалт: Upstash — ubsurv:v1 (hash), ubsurv:v1:r:<id> (хариултын жагсаалт), ubsurv:v1:d:<id> (давхардлын hash). Бүгд MEMBERS_KEY-ээр шифрлэгдэнэ.
 */
const crypto = require('crypto');
const { send, readJson } = require('./_lib/session');
const { scopeOf } = require('./_lib/regions');
const { regionIndex, regionOfCode } = require('./_lib/scope');
const G = require('./_lib/guard');
const { storeConfigured, pipeline, seal, open } = require('./_lib/store');
const { findByCode, fullName } = require('./_lib/people');
const { shortName, normalizeInvite, INVITE_RE } = require('./_lib/members');
const P = require('./_lib/points');

const KEY = 'ubsurv:v1', RK = (id) => `ubsurv:v1:r:${id}`, DK = (id) => `ubsurv:v1:d:${id}`;
const MAX_SURVEYS = 200, MAX_Q = 40, MAX_OPT = 15, MAX_RESP = 20000;
const TYPES = ['single', 'multi', 'scale', 'text'];
const clean = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);
const okId = (v) => (/^[a-f0-9]{16}$/.test(String(v || '')) ? String(v) : '');
const okQid = (v) => (/^[a-z0-9]{1,12}$/.test(String(v || '')) ? String(v) : '');
const dedupeKey = P.dedupeKey; // онооны тооцоо ч энэ түлхүүрээр оролцсон эсэхийг харна

function parseSurvey(b) {
  const s = { title: clean(b.title, 160), desc: clean(b.desc, 2000), audience: b.audience === 'public' ? 'public' : 'members', anon: !!b.anon };
  if (!s.title) return { error: 'title_required' };
  const qs = Array.isArray(b.questions) ? b.questions.slice(0, MAX_Q) : [];
  const seen = new Set();
  s.questions = [];
  for (const q of qs) {
    const type = TYPES.includes(q && q.type) ? q.type : null;
    const text = clean(q && q.text, 300);
    if (!type || !text) continue;
    let id = okQid(q.id); if (!id || seen.has(id)) id = crypto.randomBytes(4).toString('hex'); seen.add(id);
    const out = { id, type, text, required: !!q.required };
    if (type === 'single' || type === 'multi') {
      out.options = [...new Set((Array.isArray(q.options) ? q.options : []).map((o) => clean(o, 120)).filter(Boolean))].slice(0, MAX_OPT);
      if (out.options.length < 2) return { error: 'options_required', q: text };
    }
    s.questions.push(out);
  }
  if (!s.questions.length) return { error: 'questions_required' };
  return { s };
}

/* Хариултыг асуултын бүтэцтэй тулгаж цэвэрлэнэ */
function parseAnswers(sv, raw) {
  const a = {}, src = raw && typeof raw === 'object' ? raw : {};
  for (const q of sv.questions) {
    const v = src[q.id];
    let val = null;
    if (q.type === 'single') { const o = String(v == null ? '' : v); if (q.options.includes(o)) val = o; }
    else if (q.type === 'multi') { const arr = (Array.isArray(v) ? v : []).map(String).filter((o) => q.options.includes(o)); if (arr.length) val = [...new Set(arr)]; }
    else if (q.type === 'scale') { const n = Math.round(Number(v)); if (n >= 1 && n <= 5) val = n; }
    else { const t = clean(v, 1000); if (t) val = t; }
    if (val == null && q.required) return { error: 'required', q: q.id };
    if (val != null) a[q.id] = val;
  }
  if (!Object.keys(a).length) return { error: 'empty' };
  return { a };
}

async function allSurveys() {
  const [raw] = await pipeline([['HGETALL', KEY]]);
  const out = [];
  for (let i = 0; i + 1 < (raw || []).length; i += 2) { const r = open(raw[i + 1]); if (r && r.id) out.push(r); }
  return out.sort((x, y) => String(y.t).localeCompare(String(x.t)));
}
async function getSurvey(id) { const [v] = await pipeline([['HGET', KEY, id]]); return v ? open(v) : null; }
const publicView = (s) => ({ id: s.id, title: s.title, desc: s.desc, audience: s.audience, anon: s.anon, status: s.status, questions: s.questions });

module.exports = async function handler(req, res) {
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const url = new URL(req.url, 'http://x');
  const admin = await G.adminUser(req);
  try {
    if (req.method === 'GET') {
      const id = okId(url.searchParams.get('id'));
      if (url.searchParams.get('list') === '1') {
        const m = await G.memberUser(req);
        if (!m) return send(res, 401, { error: 'login_required' });
        // Гишүүдийн болон нээлттэй (холбоостой) судалгаа — нээлттэйг хуваалцаж «бөглүүлсэн» оноо авна
        const open1 = (await allSurveys()).filter((s) => s.status === 'open');
        const dk = dedupeKey(m.code);
        const done = open1.length ? await pipeline(open1.map((s) => ['HGET', DK(s.id), dk])) : [];
        return send(res, 200, { items: open1.map((s, i) => ({ id: s.id, title: s.title, desc: s.desc, n: s.questions.length, done: !!done[i], pub: s.audience === 'public' })), code: m.code });
      }
      if (!id) {
        if (!admin) return G.deny(req, res);
        const list = await allSurveys();
        const counts = list.length ? await pipeline(list.map((s) => ['LLEN', RK(s.id)])) : [];
        return send(res, 200, { items: list.map((s, i) => ({ ...s, responses: Number(counts[i] || 0) })) });
      }
      const sv = await getSurvey(id);
      if (url.searchParams.get('results') === '1') {
        if (!admin) return G.deny(req, res);
        if (!sv) return send(res, 404, { error: 'not_found' });
        const [raw] = await pipeline([['LRANGE', RK(id), '0', '-1']]);
        let responses = (raw || []).map(open).filter(Boolean);
        const sc = scopeOf(req);
        // Бүсийн админ: зөвхөн өөрийн бүсийн хүний (нэрээ үлдээсэн) хариулт
        if (sc) { const idx = await regionIndex(req); responses = responses.filter((x) => x.who && regionOfCode(idx, x.who.code) === sc); }
        return send(res, 200, { survey: sv, responses, scoped: !!sc });
      }
      if (!sv || (sv.status !== 'open' && !admin)) return send(res, 404, { error: sv && sv.status === 'closed' ? 'closed' : 'not_found' });
      let done = false;
      if (sv.audience === 'members') {
        const m = await G.memberUser(req);
        if (!m && !admin) return send(res, 401, { error: 'login_required', title: sv.title });
        if (m) { const [d] = await pipeline([['HGET', DK(id), dedupeKey(m.code)]]); done = !!d; }
      } else done = (req.headers.cookie || '').includes(`ub_sv_${id}=1`);
      return send(res, 200, { survey: publicView(sv), done, preview: !!admin && sv.status !== 'open' });
    }

    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req, 64 * 1024);

    if (b.action === 'respond') {
      const id = okId(b.id); if (!id) return send(res, 400, { error: 'id' });
      const sv = await getSurvey(id);
      if (!sv || sv.status !== 'open') return send(res, 404, { error: sv && sv.status === 'closed' ? 'closed' : 'not_found' });
      const { a, error, q } = parseAnswers(sv, b.answers);
      if (error) return send(res, 400, { error, q });
      const [n] = await pipeline([['LLEN', RK(id)]]);
      if (Number(n) >= MAX_RESP) return send(res, 409, { error: 'full' });
      const rec = { t: new Date().toISOString(), a };
      const m = await G.memberUser(req);
      if (sv.audience === 'members') {
        if (!m) return send(res, 401, { error: 'login_required' });
        const [ok] = await pipeline([['HSETNX', DK(id), dedupeKey(m.code), rec.t]]);
        if (Number(ok) !== 1) return send(res, 409, { error: 'already' });
        if (!sv.anon) { const p = await findByCode(m.code).catch(() => null); rec.who = { code: m.code, name: p ? shortName(fullName(p)) : '', kind: m.kind }; }
      } else {
        if ((req.headers.cookie || '').includes(`ub_sv_${id}=1`)) return send(res, 409, { error: 'already' });
        if (await G.limit(`sv:${id}:${G.ipOf(req)}`, 20, 3600)) return send(res, 429, { error: 'rate_limited' });
        const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
        // Нэвтэрсэн гишүүн/бүртгүүлэгч нээлттэй судалгаа бөглөвөл оноонд тооцохын тулд оролцсоныг тэмдэглэнэ
        if (m) { const [ok] = await pipeline([['HSETNX', DK(id), dedupeKey(m.code), rec.t]]); if (Number(ok) !== 1) return send(res, 409, { error: 'already' }); }
        res.setHeader('Set-Cookie', `ub_sv_${id}=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=${180 * 86400}${secure}`);
      }
      const cmds = [['RPUSH', RK(id), seal(rec)]];
      // Бөглүүлсэн хүний оноо: ref нь бүртгэлтэй хүний код, бөглөгч өөрөө биш
      const ref = normalizeInvite(b.ref || '');
      if (ref && INVITE_RE.test(ref) && (!m || m.code !== ref)) {
        const p = await findByCode(ref).catch(() => null);
        if (p) { cmds.push(['RPUSH', P.K.ref, seal({ sid: id, ref, t: rec.t, who: m ? dedupeKey(m.code) : null })]); P.invalidate(); }
      }
      if (m) P.invalidate();
      await pipeline(cmds);
      return send(res, 200, { ok: true });
    }

    if (!admin) return G.deny(req, res);
    if (b.action === 'delete') {
      const id = okId(b.id); if (!id) return send(res, 400, { error: 'id' });
      const sv = await getSurvey(id);
      await pipeline([['HDEL', KEY, id], ['DEL', RK(id)], ['DEL', DK(id)]]);
      await G.audit(req, 'survey_delete', sv ? sv.title : id);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'status') {
      const id = okId(b.id); const st = ['draft', 'open', 'closed'].includes(b.status) ? b.status : null;
      if (!id || !st) return send(res, 400, { error: 'status' });
      const sv = await getSurvey(id); if (!sv) return send(res, 404, { error: 'not_found' });
      const rec = { ...sv, status: st, u: new Date().toISOString(), openedAt: st === 'open' ? (sv.openedAt || new Date().toISOString()) : sv.openedAt };
      await pipeline([['HSET', KEY, id, seal(rec)]]);
      await G.audit(req, `survey_${st}`, sv.title);
      return send(res, 200, { ok: true, item: rec });
    }
    if (b.action !== 'create' && b.action !== 'update') return send(res, 400, { error: 'action' });
    const { s, error, q } = parseSurvey(b);
    if (error) return send(res, 400, { error, q });
    let rec;
    if (b.action === 'update') {
      const id = okId(b.id); const prev = id ? await getSurvey(id) : null;
      if (!prev) return send(res, 404, { error: 'not_found' });
      const [n] = await pipeline([['LLEN', RK(id)]]);
      // Хариулт ирсэн бол асуултын бүтцийг (төрөл, сонголтын тоо) өөрчлөхийг хориглоно — үр дүн эвдрэхээс сэргийлнэ
      if (Number(n) > 0 && JSON.stringify(prev.questions.map((x) => [x.id, x.type, (x.options || []).length])) !== JSON.stringify(s.questions.map((x) => [x.id, x.type, (x.options || []).length]))) return send(res, 409, { error: 'has_responses' });
      rec = { ...prev, ...s, u: new Date().toISOString() };
      await G.audit(req, 'survey_update', s.title);
    } else {
      const [n] = await pipeline([['HLEN', KEY]]);
      if (Number(n) >= MAX_SURVEYS) return send(res, 409, { error: 'too_many' });
      rec = { id: crypto.randomBytes(8).toString('hex'), ...s, status: 'draft', t: new Date().toISOString(), u: null };
      await G.audit(req, 'survey_create', s.title);
    }
    await pipeline([['HSET', KEY, rec.id, seal(rec)]]);
    return send(res, 200, { ok: true, item: rec });
  } catch (e) { return send(res, 502, { error: 'store_error' }); }
};

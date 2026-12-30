/*
 * /api/points — онооны удирдлага (админ). Бүсийн админ зөвхөн өөрийн бүсийн хүмүүсийг харж, батлах, оноо олгоно.
 *   GET  [?since=<ISO>]            → { rules, cats, levelNames, people:[{code,name,kind,place,region,pts,all,by,n,last,rank,level}], totals, pending }
 *   GET  ?person=<код>             → { person, entries:[{cat,pts,t,note}] }
 *   GET  ?claims=pending|all       → { items:[{id,code,name,place,kind,url,note,t,st,why,at,by}] }
 *   GET  ?adj=1                    → { items:[{id,code,name,pts,reason,t,by}] }
 *   GET  ?roster=1                 → { items:[{code,name,kind,place,region}] } (оноогүй хүмүүс ч)
 *   POST {action:'rules', rules}                               — эзэмшигч / бүрэн эрхтэй админ
 *   POST {action:'review', ids:[…], st:'ok'|'no', kind?, why?}  — share-ийн хүсэлт батлах / татгалзах (kind-ийг сольж болно)
 *   POST {action:'adjust', code, pts, reason}                  — урамшуулал (+) эсвэл хасалт (−), шалтгаан заавал
 *   POST {action:'adjust_delete', id}
 */
const crypto = require('crypto');
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { storeConfigured, pipeline, seal, open } = require('../_lib/store');
const { normalizeInvite, INVITE_RE, fmtInvite } = require('../_lib/members');
const { scopeOf } = require('../_lib/regions');
const P = require('../_lib/points');

const MAX_ADJ = 20000;
const clean = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);
const flat2 = (flat) => { const out = []; for (let i = 0; i + 1 < (flat || []).length; i += 2) out.push([flat[i], flat[i + 1]]); return out; };
const pub = (p) => ({ code: fmtInvite(p.code), name: p.name, kind: p.kind, place: p.place, region: p.region });

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return G.deny(req, res);
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const sc = scopeOf(req);
  const inScope = (p) => !!p && (!sc || p.region === sc);
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET') {
      const rules = await P.getRules();
      const data = await P.collect();
      const person = normalizeInvite(url.searchParams.get('person') || '');
      if (person) {
        const p = data.people.get(person);
        if (!inScope(p)) return send(res, 404, { error: 'not_found' });
        const sc1 = P.score(data, rules, null).get(person);
        return send(res, 200, { person: { ...pub(p), pts: sc1 ? sc1.pts : 0, by: sc1 ? sc1.by : {}, n: sc1 ? sc1.n : {}, level: P.levelOf(rules, sc1 ? sc1.pts : 0) }, entries: P.entriesOf(data, rules, person) });
      }
      // Урамшуулал олгох хүн сонгоход: бүх хүн (оноогүй ч), бүсээр
      if (url.searchParams.get('roster') === '1') {
        const items = [...data.people.values()].filter(inScope).map(pub).sort((a, b) => String(a.name).localeCompare(String(b.name), 'mn'));
        return send(res, 200, { items });
      }
      const which = url.searchParams.get('claims');
      if (which) {
        const [flat] = await pipeline([['HGETALL', P.K.claims]]);
        const items = flat2(flat).map(([id, v]) => { const r = open(v); return r ? { ...r, id } : null; }).filter(Boolean)
          .filter((r) => (which === 'all' || r.st === 'pending') && inScope(data.people.get(r.code)))
          .map((r) => { const p = data.people.get(r.code); return { id: r.id, ...pub(p), url: r.url, ckind: r.kind, note: r.note || '', t: r.t, st: r.st, why: r.why || '', at: r.at || null, by: r.by || null }; })
          // Хүлээгдэж буй нь эхэндээ (хуучнаас нь), бусад нь шинээс нь
          .sort((a, b) => (b.st === 'pending') - (a.st === 'pending') || (a.st === 'pending' ? String(a.t).localeCompare(String(b.t)) : String(b.t).localeCompare(String(a.t))));
        return send(res, 200, { items: items.slice(0, 2000), rules });
      }
      if (url.searchParams.get('adj') === '1') {
        const [flat] = await pipeline([['HGETALL', P.K.adj]]);
        const items = flat2(flat).map(([id, v]) => { const r = open(v); return r ? { ...r, id } : null; }).filter(Boolean)
          .filter((r) => inScope(data.people.get(r.code)))
          .map((r) => ({ id: r.id, ...pub(data.people.get(r.code)), pts: r.pts, reason: r.reason, t: r.t, by: r.by }))
          .sort((a, b) => String(b.t).localeCompare(String(a.t)));
        return send(res, 200, { items: items.slice(0, 2000) });
      }
      const since = url.searchParams.get('since');
      const sinceIso = since && !Number.isNaN(Date.parse(since)) ? new Date(since).toISOString() : null;
      const scored = [...P.score(data, rules, sinceIso).values()].filter((x) => x.pts !== 0 && inScope(x));
      const people = P.ranked(scored).map((x) => ({ ...pub(x), pts: x.pts, all: x.all, by: x.by, n: x.n, last: x.last, rank: x.rank, level: P.levelOf(rules, x.all).i }));
      const totals = {}; people.forEach((x) => Object.entries(x.by).forEach(([k, v]) => { totals[k] = (totals[k] || 0) + v; }));
      const [cflat] = await pipeline([['HGETALL', P.K.claims]]);
      const pending = flat2(cflat).filter(([, v]) => { const r = open(v); return r && r.st === 'pending' && inScope(data.people.get(r.code)); }).length;
      return send(res, 200, { rules, cats: P.CATS, levelNames: P.LEVEL_NAMES, people, totals, pending, scoped: !!sc });
    }

    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req, 64 * 1024);
    const who = (req.ubAdmin && req.ubAdmin.user) || 'admin';

    if (b.action === 'rules') {
      const role = req.ubAdmin && req.ubAdmin.role;
      if (role !== 'owner' && role !== 'admin') { req.ubForbidden = true; return G.deny(req, res); }
      const cur = await P.getRules();
      const next = P.cleanRules(b.rules, cur);
      await P.putRules(next);
      const ch = P.RULE_CATS.filter((k) => cur[k] !== next[k]).map((k) => `${k} ${cur[k]}→${next[k]}`);
      await G.audit(req, 'points_rules', ch.join(', ') || 'өөрчлөлтгүй');
      return send(res, 200, { ok: true, rules: next });
    }

    if (b.action === 'review') {
      const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(String).filter((x) => /^[a-f0-9]{16}$/.test(x)).slice(0, 300);
      const st = b.st === 'ok' ? 'ok' : b.st === 'no' ? 'no' : null;
      if (!ids.length || !st) return send(res, 400, { error: 'review' });
      const kind = b.kind === 'opinion' || b.kind === 'share' ? b.kind : null;
      const why = clean(b.why, 200);
      const data = await P.collect();
      const vals = await pipeline(ids.map((id) => ['HGET', P.K.claims, id]));
      const cmds = [], t = new Date().toISOString();
      let n = 0;
      ids.forEach((id, i) => {
        const r = vals[i] ? open(vals[i]) : null;
        if (!r || !inScope(data.people.get(r.code))) return;
        const next = { ...r, st, at: t, by: who, why: st === 'no' ? why : '', kind: kind || r.kind };
        cmds.push(['HSET', P.K.claims, id, seal(next)]); n += 1;
      });
      if (cmds.length) await pipeline(cmds);
      P.invalidate();
      await G.audit(req, st === 'ok' ? 'points_approve' : 'points_reject', `${n} share${kind ? ` (${kind})` : ''}`);
      return send(res, 200, { ok: true, n });
    }

    if (b.action === 'adjust') {
      const code = normalizeInvite(b.code || '');
      const pts = Math.round(Number(b.pts));
      const reason = clean(b.reason, 200);
      if (!INVITE_RE.test(code)) return send(res, 400, { error: 'code' });
      if (!Number.isFinite(pts) || !pts || Math.abs(pts) > 10000) return send(res, 400, { error: 'pts' });
      if (reason.length < 3) return send(res, 400, { error: 'reason_required' });
      const data = await P.collect();
      const p = data.people.get(code);
      if (!inScope(p)) return send(res, 404, { error: 'not_found' });
      const [n] = await pipeline([['HLEN', P.K.adj]]);
      if (Number(n) >= MAX_ADJ) return send(res, 409, { error: 'full' });
      const id = crypto.randomBytes(8).toString('hex');
      await pipeline([['HSET', P.K.adj, id, seal({ code, pts, reason, t: new Date().toISOString(), by: who })]]);
      P.invalidate();
      await G.audit(req, pts > 0 ? 'points_bonus' : 'points_penalty', `${p.name} ${pts > 0 ? '+' : ''}${pts} · ${reason}`);
      return send(res, 200, { ok: true, id });
    }

    if (b.action === 'adjust_delete') {
      const id = String(b.id || '');
      if (!/^[a-f0-9]{16}$/.test(id)) return send(res, 400, { error: 'id' });
      const [v] = await pipeline([['HGET', P.K.adj, id]]);
      const r = v ? open(v) : null;
      const data = await P.collect();
      if (!r || !inScope(data.people.get(r.code))) return send(res, 404, { error: 'not_found' });
      await pipeline([['HDEL', P.K.adj, id]]);
      P.invalidate();
      await G.audit(req, 'points_adj_delete', `${(data.people.get(r.code) || {}).name || ''} ${r.pts}`);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'action' });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

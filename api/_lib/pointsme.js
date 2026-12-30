/*
 * /api/me-ийн онооны хэсэг (гишүүн, урилгаар бүртгүүлэгч өөрийн оноог л харна — бусдын нэр ХАРАГДАХГҮЙ):
 *   GET  /api/me?points=1                         → { me:{pts, month, by, n, level, rank, of, above, top}, entries, claims, rules, cats, todayLeft }
 *   POST {action:'share_claim', url, kind:'share'|'opinion', note}  → share-ээ бүртгүүлнэ (админ баталгаажуулсны дараа оноо орно)
 *   POST {action:'share_cancel', id}                                → хүлээгдэж буй өөрийн хүсэлтийг цуцална
 */
const crypto = require('crypto');
const { send } = require('./session');
const G = require('./guard');
const { storeConfigured, pipeline, seal, open } = require('./store');
const { fmtInvite } = require('./members');
const { todayUB } = require('./ann');
const P = require('./points');

const MAX_CLAIMS = 20000, MAX_PENDING_ME = 30;
const ubDay = (iso) => new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10);
const clean = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);

/* Зөвхөн https холбоос; хэш хэсгийг хаяна. Буруу бол null */
function cleanUrl(raw) {
  let s = String(raw || '').trim();
  if (!s || s.length > 400) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.username || u.password || !/\./.test(u.hostname) || /^[\d.]+$/.test(u.hostname)) return null;
    u.protocol = 'https:'; u.hash = ''; u.hostname = u.hostname.toLowerCase();
    return u.toString().slice(0, 400);
  } catch (e) { return null; }
}
const sameUrl = (a, b) => String(a).replace(/\/+$/, '').toLowerCase() === String(b).replace(/\/+$/, '').toLowerCase();

async function myClaims(code) {
  const [flat] = await pipeline([['HGETALL', P.K.claims]]);
  const all = [];
  for (let i = 0; i + 1 < (flat || []).length; i += 2) { const r = open(flat[i + 1]); if (r) all.push({ ...r, id: flat[i] }); }
  return { all, mine: all.filter((r) => r.code === code).sort((a, b) => String(b.t).localeCompare(String(a.t))) };
}
const claimView = (r) => ({ id: r.id, kind: r.kind, url: r.url, note: r.note || '', t: r.t, st: r.st, why: r.why || '', at: r.at || null });

async function meGet(req, res, m) {
  if (!storeConfigured()) return send(res, 200, { storage: false });
  const rules = await P.getRules();
  const data = await P.collect();
  const all = P.score(data, rules, null);
  const monthStart = `${todayUB().slice(0, 7)}-01T00:00:00+08:00`;
  const month = P.score(data, rules, new Date(monthStart).toISOString());
  const ranked = P.ranked([...all.values()].filter((x) => x.pts > 0));
  const mine = ranked.find((x) => x.code === m.code);
  const pts = mine ? mine.pts : 0;
  let above = null;
  if (mine) { const up = ranked.filter((x) => x.pts > mine.pts); if (up.length) above = up[up.length - 1].pts - mine.pts; }
  const { mine: cl } = await myClaims(m.code);
  const today = todayUB();
  const usedToday = cl.filter((r) => ubDay(r.t) === today).length;
  return send(res, 200, {
    storage: true,
    me: { pts, month: (month.get(m.code) || {}).pts || 0, by: mine ? mine.by : {}, n: mine ? mine.n : {}, level: P.levelOf(rules, pts), rank: mine ? mine.rank : null, of: ranked.length, above, top: ranked.length ? ranked[0].pts : 0 },
    entries: P.entriesOf(data, rules, m.code).slice(0, 80),
    claims: cl.slice(0, 60).map(claimView),
    rules, cats: P.CATS, levelNames: P.LEVEL_NAMES, kind: m.kind,
    todayLeft: Math.max(0, rules.shareDay - usedToday),
  });
}

async function claim(req, res, m) {
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const b = req.body || {};
  const url = cleanUrl(b.url);
  if (!url) return send(res, 400, { error: 'bad_url' });
  const kind = b.kind === 'opinion' ? 'opinion' : 'share';
  const note = clean(b.note, 500);
  if (kind === 'opinion' && note.length < 10) return send(res, 400, { error: 'note_required' });
  if (await G.limit(`ptsclaim:${m.code}`, 30, 3600)) return send(res, 429, { error: 'rate_limited' });
  const rules = await P.getRules();
  const { all, mine } = await myClaims(m.code);
  if (all.length >= MAX_CLAIMS) return send(res, 409, { error: 'full' });
  const today = todayUB();
  if (mine.filter((r) => ubDay(r.t) === today).length >= rules.shareDay) return send(res, 429, { error: 'day_limit', limit: rules.shareDay });
  if (mine.filter((r) => r.st === 'pending').length >= MAX_PENDING_ME) return send(res, 429, { error: 'pending_limit' });
  if (mine.some((r) => r.st !== 'no' && sameUrl(r.url, url))) return send(res, 409, { error: 'duplicate' });
  const id = crypto.randomBytes(8).toString('hex'), t = new Date().toISOString();
  const auto = kind === 'share' && rules.autoShare;
  const rec = { code: m.code, kind, url, note, t, st: auto ? 'ok' : 'pending', at: auto ? t : null, by: auto ? 'автомат' : null };
  await pipeline([['HSET', P.K.claims, id, seal(rec)]]);
  P.invalidate();
  return send(res, 200, { ok: true, claim: claimView({ ...rec, id }), todayLeft: Math.max(0, rules.shareDay - mine.filter((r) => ubDay(r.t) === today).length - 1) });
}

async function cancel(req, res, m) {
  const id = String((req.body || {}).id || '');
  if (!/^[a-f0-9]{16}$/.test(id)) return send(res, 400, { error: 'id' });
  const [v] = await pipeline([['HGET', P.K.claims, id]]);
  const r = v ? open(v) : null;
  if (!r || r.code !== m.code) return send(res, 404, { error: 'not_found' });
  if (r.st !== 'pending') return send(res, 409, { error: 'reviewed' });
  await pipeline([['HDEL', P.K.claims, id]]);
  P.invalidate();
  return send(res, 200, { ok: true });
}

module.exports = { meGet, claim, cancel, cleanUrl, fmt: fmtInvite };

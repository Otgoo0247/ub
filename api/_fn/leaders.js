/*
 * /api/leaders — «SDS 1000 ахлагчийн нэгдсэн бүртгэл» (21 аймаг + Улаанбаатар). ЗӨВХӨН АДМИН.
 *   GET                                       → { meta, rows } эсвэл { meta:null, rows:[] }
 *   POST {action:'replace', rows, meta}       — админ хуудсанд Excel-ийг хөтөч дээр уншиж цэвэрлээд (js/leaders-clean.js) илгээнэ
 *   POST {action:'clear'}
 * РД хөтчөөс гарахгүй (зөвхөн давхардал шалгахад). Хадгалалт: Upstash Redis `ublead:v1` — gzip → MEMBERS_KEY-ээр шифрлэнэ.
 */
const zlib = require('zlib');
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { storeConfigured, pipeline, seal, open } = require('../_lib/store');

const { regionOfAimag, scopeOf } = require('../_lib/regions');
const KEY = 'ublead:v1';
const MAX_ROWS = 5000;
const AIMAGS = new Set(['Архангай', 'Баян-Өлгий', 'Баянхонгор', 'Булган', 'Говь-Алтай', 'Говьсүмбэр', 'Дархан-Уул', 'Дорноговь', 'Дорнод', 'Дундговь', 'Завхан',
  'Орхон', 'Өвөрхангай', 'Өмнөговь', 'Сүхбаатар', 'Сэлэнгэ', 'Төв', 'Увс', 'Ховд', 'Хөвсгөл', 'Хэнтий', 'Улаанбаатар']);

const str = (v, n) => (v == null ? '' : String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, n));
const num = (v, lo, hi) => { const x = Number(v); return v != null && v !== '' && Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x) : null; };
const url = (v, re) => { const s = str(v, 300); return re.test(s) ? s : null; };
const FB_RE = /^https:\/\/([a-z]+\.)?(facebook\.com|fb\.com|fb\.me)\/\S+$/i;
const IG_RE = /^https:\/\/([a-z]+\.)?instagram\.com\/\S+$/i;

/* Хөтчөөс ирсэн мөрийг цагаан жагсаалтаар шүүнэ */
function sanitize(r, i) {
  const aimag = str(r.aimag, 30);
  return {
    n: i + 1, last: str(r.last, 40), first: str(r.first, 40),
    age: num(r.age, 14, 90), ageSrc: r.ageSrc === 'reg' ? 'reg' : r.ageSrc === 'xl' ? 'xl' : null,
    gender: r.gender === 'Эмэгтэй' || r.gender === 'Эрэгтэй' ? r.gender : null, genderSrc: r.genderSrc === 'reg' ? 'reg' : r.genderSrc === 'xl' ? 'xl' : null,
    aimag: AIMAGS.has(aimag) ? aimag : '', soum: str(r.soum, 60), bag: str(r.bag, 60), cell: str(r.cell, 30),
    phone: /^[5-9]\d{7}$/.test(str(r.phone, 8)) ? str(r.phone, 8) : '', status: str(r.status, 30), move: str(r.move, 40),
    year: num(r.year, 1990, 2100), anket: num(r.anket, 0, 100),
    fb: url(r.fb, FB_RE), fbName: r.fb ? null : (str(r.fbName, 80) || null), ig: url(r.ig, IG_RE), igName: r.ig ? null : (str(r.igName, 80) || null),
    id: num(r.id, 0, 1e9),
  };
}

module.exports = async function handler(req, res) {
  const admin = await G.adminUser(req);
  if (!admin) return G.deny(req, res);
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  try {
    if (req.method === 'GET') {
      const [raw] = await pipeline([['GET', KEY]]);
      const o = raw ? open(raw) : null;
      if (!o || !o.z) return send(res, 200, { meta: null, rows: [] });
      const data = JSON.parse(zlib.gunzipSync(Buffer.from(o.z, 'base64')).toString('utf8'));
      const sc = scopeOf(req);
      if (sc) { data.rows = (data.rows || []).filter((r) => regionOfAimag(r.aimag) === sc); if (data.meta) data.meta = { t: data.meta.t, by: data.meta.by, file: data.meta.file, rows: data.rows.length }; }
      return send(res, 200, data);
    }
    if (scopeOf(req)) return send(res, 403, { error: 'forbidden' }); // бүх улсын Excel-ийг зөвхөн бүх бүсийн админ солино
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req, 4 * 1024 * 1024);
    if (b.action === 'clear') { await pipeline([['DEL', KEY]]); await G.audit(req, 'leaders_clear', ''); return send(res, 200, { ok: true }); }
    if (b.action !== 'replace') return send(res, 400, { error: 'action' });
    if (!Array.isArray(b.rows) || !b.rows.length) return send(res, 400, { error: 'empty' });
    if (b.rows.length > MAX_ROWS) return send(res, 413, { error: 'too_many' });
    const rows = b.rows.map((r, i) => sanitize(r || {}, i)).filter((r) => r.last || r.first);
    const m = b.meta || {};
    const st = m.stats || {};
    const meta = {
      t: new Date().toISOString(), by: admin, file: str(m.file, 120), sheet: str(m.sheet, 60), rows: rows.length,
      stats: { read: num(st.read, 0, 1e6), empty: num(st.empty, 0, 1e6), dupes: num(st.dupes, 0, 1e6), noAimag: num(st.noAimag, 0, 1e6), noPhone: num(st.noPhone, 0, 1e6),
        ageFromReg: num(st.ageFromReg, 0, 1e6), genderFromReg: num(st.genderFromReg, 0, 1e6), regInvalid: num(st.regInvalid, 0, 1e6),
        dupeNames: Array.isArray(st.dupeNames) ? st.dupeNames.slice(0, 30).map((x) => str(x, 90)) : [] },
    };
    const z = zlib.gzipSync(Buffer.from(JSON.stringify({ meta, rows }), 'utf8')).toString('base64');
    await pipeline([['SET', KEY, seal({ z })]]);
    await G.audit(req, 'leaders_replace', `${rows.length} мөр · ${meta.file}`);
    return send(res, 200, { ok: true, rows: rows.length, meta });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

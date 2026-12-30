/*
 * POST /api/register — урилгын холбоосоор орсон хүний бүртгэл (НИЙТЭД нээлттэй, урилгын код заавал).
 * Бие: { c, last, first, dob: 'YYYY-MM-DD', gender: 'Эрэгтэй'|'Эмэгтэй', phone, party: 'yes'|'no', partyName (party='yes' үед), addr: {type:'city', district, khoroo} | {type:'aimag', aimag, soum}, consent: true }
 * Хамгаалалт: хүчинтэй урилгын код, хаяг жагсаалтаас, утас 8 оронтой, нэг утсаар нэг удаа,
 * IP тутамд цагт 10 оролдлого, урилгын код тутамд 200 бүртгэл, далд «website» талбар (бот).
 * Амжилттай бол бүртгүүлэгчид ӨӨРИЙН шинэ урилгын код олгож, гишүүний сешн (ub_member) нээнэ → /me.
 */
const { send, readJson } = require('./_lib/session');
const { loadMembers, normalizeInvite, INVITE_RE, fmtInvite, phoneOf } = require('./_lib/members');
const { storeConfigured, pipeline, seal, phoneKey, KEYS, randomCode } = require('./_lib/store');
const { findByCode, fullName, districtOf } = require('./_lib/people');
const { shortName } = require('./_lib/members');
const { setMember } = require('./_lib/membersession');
const { cleanFbProfile } = require('./_lib/settings');
const G = require('./_lib/guard');
const ADDR = require('./_lib/address.json');

const NAME_RE = /^[\p{L}][\p{L}\s.'’-]{0,39}$/u;
const PER_IP_HOUR = 10, PER_CODE = 200;

function clean(s) { return String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim(); }
const GENDERS = ['Эрэгтэй', 'Эмэгтэй'];
function dobOf(raw) {
  const s = String(raw || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s) return null; // 2026-02-30 гэх мэт
  if (s < '1920-01-01' || d.getTime() > Date.now()) return null;
  return s;
}
function addressOf(a) {
  if (!a || typeof a !== 'object') return null;
  if (a.type === 'city') {
    const list = ADDR.city.districts[a.district];
    return list && list.includes(a.khoroo) ? { type: 'city', city: ADDR.city.name, district: a.district, khoroo: a.khoroo } : null;
  }
  if (a.type === 'aimag') {
    const list = ADDR.aimags[a.aimag];
    return list && list.includes(a.soum) ? { type: 'aimag', aimag: a.aimag, soum: a.soum } : null;
  }
  return null;
}
const ipOf = G.ipOf;

/* GET /api/register?c=7KQ2M-X9D4P — урилгын холбоосын НИЙТЭД нээлттэй шалгалт (хуучин /api/invite; Vercel-ийн 12 функцийн хязгаараас болж энд нэгтгэсэн).
   Зөвхөн урьж буй хүний товч нэр (Х. Нэр) ба дүүрэг/аймгийг буцаана; бусад мэдээлэл БУЦААХГҮЙ. */
async function inviteInfo(req, res) {
  const c = normalizeInvite(new URL(req.url, 'http://x').searchParams.get('c'));
  if (!INVITE_RE.test(c)) return send(res, 400, { error: 'format' });
  // Код таах оролдлогыг хязгаарлана: нэг IP-ээс цагт 300 шалгалт (мобайл операторын хуваалцсан IP-г бодолцов)
  if (await G.limit(`inv:${G.ipOf(req)}`, 300, 3600)) return send(res, 429, { error: 'rate_limited' });
  let p;
  try { p = await findByCode(c); } catch (e) { return send(res, e.code === 'not_configured' ? 503 : 500, { error: e.code || 'data_unreadable' }); }
  if (!p) { await new Promise((r) => setTimeout(r, 400)); return send(res, 404, { error: 'not_found' }); }
  return send(res, 200, { code: fmtInvite(c), inviter: shortName(fullName(p)), district: districtOf(p), registration: storeConfigured() });
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') return inviteInfo(req, res);
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  const b = await readJson(req);
  if (b.website) return send(res, 200, { ok: true }); // бот — чимээгүй хаяна

  const c = normalizeInvite(b.c);
  let members, inviter = null;
  try { members = loadMembers(); } catch (e) { return send(res, 503, { error: 'not_configured' }); }
  if (INVITE_RE.test(c)) inviter = await findByCode(c);
  if (!inviter) return send(res, 400, { error: 'invite', field: 'c' });

  const last = clean(b.last), first = clean(b.first), phone = phoneOf(b.phone), addr = addressOf(b.addr);
  const dob = dobOf(b.dob), gender = GENDERS.includes(b.gender) ? b.gender : null;
  const fb = cleanFbProfile(b.fb); // Facebook профайл — заавал биш
  // Өөр намд ажилладаг эсэх: заавал; «Тийм» бол намын нэр заавал
  const otherParty = b.party === 'yes' ? true : b.party === 'no' ? false : null;
  const partyName = otherParty ? clean(b.partyName).slice(0, 80) : '';
  const bad = [];
  if (!NAME_RE.test(last)) bad.push('last');
  if (!NAME_RE.test(first)) bad.push('first');
  if (!dob) bad.push('dob');
  if (!gender) bad.push('gender');
  if (!phone) bad.push('phone');
  if (!addr) bad.push('addr');
  if (fb === null) bad.push('fb');
  if (otherParty === null) bad.push('party');
  else if (otherParty && !/\p{L}/u.test(partyName)) bad.push('partyName');
  if (b.consent !== true) bad.push('consent');
  if (bad.length) return send(res, 400, { error: 'invalid', fields: bad });

  try {
    const hour = Math.floor(Date.now() / 3600000);
    const [ipCount, , codeCount] = await pipeline([
      ['INCR', `${KEYS.rate}${hour}:${ipOf(req)}`], ['EXPIRE', `${KEYS.rate}${hour}:${ipOf(req)}`, '3600'], ['HGET', KEYS.by, c],
    ]);
    if (ipCount > PER_IP_HOUR) return send(res, 429, { error: 'rate_limited' });
    if (Number(codeCount || 0) >= PER_CODE) return send(res, 429, { error: 'invite_full' });
    const [fresh] = await pipeline([['SET', phoneKey(phone), '1', 'NX']]);
    if (fresh !== 'OK') return send(res, 409, { error: 'duplicate_phone' });
    // Бүртгүүлэгчийн өөрийн урилгын код: санамсаргүй 50 бит, гишүүдийн болон бусад кодтой давхцахгүй
    let own = null;
    for (let i = 0; i < 6 && !own; i += 1) {
      const cand = randomCode();
      if (members.byInvite.has(cand)) continue;
      const [okSet] = await pipeline([['SET', KEYS.code + cand, 'pending', 'NX']]);
      if (okSet === 'OK') own = cand;
    }
    if (!own) { await pipeline([['DEL', phoneKey(phone)]]).catch(() => {}); return send(res, 502, { error: 'store_error' }); }
    const rec = { t: new Date().toISOString(), invite: fmtInvite(c), own: fmtInvite(own), last, first, dob, gender, phone, addr, fb: fb || null, otherParty, partyName: otherParty ? partyName : null };
    const sealed = seal(rec);
    try { await pipeline([['SET', KEYS.code + own, sealed], ['RPUSH', KEYS.list, sealed], ['HINCRBY', KEYS.by, c, '1'], ['SET', phoneKey(phone), own]]); }
    catch (e) { await pipeline([['DEL', phoneKey(phone)], ['DEL', KEYS.code + own]]).catch(() => {}); throw e; }
    setMember(req, res, own, 'registrant'); // дараа нь өөрийн урилгын кодоор нэвтэрнэ
    return send(res, 201, { ok: true, code: fmtInvite(own) });
  } catch (e) {
    return send(res, 502, { error: 'store_error' });
  }
};

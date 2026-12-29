/*
 * /api/invite?c=7KQ2M-X9D4P — урилгын холбоосын НИЙТЭД нээлттэй шалгалт (нэвтрэлт шаардахгүй).
 * Зөвхөн урьж буй хүний товч нэр (Х. Нэр) ба дүүрэг/аймгийг буцаана; бусад мэдээлэл БУЦААХГҮЙ.
 * Код нь Excel-ийн гишүүнийх эсвэл урилгаар бүртгүүлсэн хүний өөрийн код байж болно.
 */
const { send } = require('./_lib/session');
const { normalizeInvite, INVITE_RE, fmtInvite, shortName } = require('./_lib/members');
const { storeConfigured } = require('./_lib/store');
const { findByCode, fullName, districtOf } = require('./_lib/people');
const G = require('./_lib/guard');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'method' }); }
  const c = normalizeInvite(new URL(req.url, 'http://x').searchParams.get('c'));
  if (!INVITE_RE.test(c)) return send(res, 400, { error: 'format' });
  // Код таах (enumeration) оролдлогыг хязгаарлана: нэг IP-ээс цагт 300 шалгалт (мобайл операторын хуваалцсан IP-г бодолцов)
  if (await G.limit(`inv:${G.ipOf(req)}`, 300, 3600)) return send(res, 429, { error: 'rate_limited' });
  let p;
  try { p = await findByCode(c); } catch (e) { return send(res, e.code === 'not_configured' ? 503 : 500, { error: e.code || 'data_unreadable' }); }
  if (!p) { await new Promise((r) => setTimeout(r, 400)); return send(res, 404, { error: 'not_found' }); }
  return send(res, 200, { code: fmtInvite(c), inviter: shortName(fullName(p)), district: districtOf(p), registration: storeConfigured() });
};

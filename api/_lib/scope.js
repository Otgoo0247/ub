/* Хүний кодоор бүс олох индекс (ирц, судалгааны хариуг бүсээр шүүхэд). Нэг хүсэлтэд нэг удаа уншина. */
const { pipeline, open, KEYS } = require('./store');
const { normalizeInvite } = require('./members');
const { liveMembers } = require('./live');
const { UB, regionOfAddr } = require('./regions');

async function regionIndex(req) {
  if (req && req.ubRegionIdx) return req.ubRegionIdx;
  const idx = new Map();
  try { (await liveMembers()).byInvite.forEach((_, code) => idx.set(code, UB)); } catch (e) { /* members.enc байхгүй */ }
  const [raw] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
  (raw || []).forEach((s) => { const r = open(s); if (r && r.own) idx.set(normalizeInvite(r.own), regionOfAddr(r.addr)); });
  if (req) req.ubRegionIdx = idx;
  return idx;
}
const regionOfCode = (idx, code) => idx.get(normalizeInvite(code || '')) || '';
module.exports = { regionIndex, regionOfCode };

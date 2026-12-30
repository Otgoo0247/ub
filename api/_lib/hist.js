/*
 * Засварын түүх: хэн, хэзээ, юуг юунаас юу болгосон. Нэг жагсаалтад (ubhist:v1, сүүлийн 10 000), бичлэг бүр шифрлэгдэнэ.
 *   { t, ent: 'reg'|'member', id, a: 'edit'|'delete'|'restore'|'purge', by, name, ch: { талбар: [хуучин, шинэ] } }
 */
const { storeConfigured, pipeline, seal, open } = require('./store');

const KEY = 'ubhist:v1', MAX = 10000;
const who = (req) => (req && req.ubAdmin ? req.ubAdmin.user : req && req.ubActor ? req.ubActor : '');
const show = (v) => (v == null || v === '' ? null : typeof v === 'object' ? JSON.stringify(v) : v);
function diff(a, b, fields) {
  const ch = {};
  fields.forEach((f) => { const x = show(a ? a[f] : null), y = show(b ? b[f] : null); if (x !== y) ch[f] = [x, y]; });
  return ch;
}
async function addHist(req, ent, id, a, name, ch) {
  if (!storeConfigured()) return;
  const rec = { t: new Date().toISOString(), ent, id: String(id), a, by: who(req), name: name || '', ch: ch || {} };
  await pipeline([['LPUSH', KEY, seal(rec)], ['LTRIM', KEY, '0', String(MAX - 1)]]).catch(() => {});
}
async function histOf(ent, id, n = 50) {
  const [raw] = await pipeline([['LRANGE', KEY, '0', String(MAX - 1)]]);
  const out = [];
  for (const x of raw || []) { const o = open(x); if (o && o.ent === ent && o.id === String(id)) { out.push(o); if (out.length >= n) break; } }
  return out;
}
const REG_FIELDS = ['last', 'first', 'dob', 'gender', 'phone', 'addr', 'fb', 'otherParty', 'partyName'];
const MEM_FIELDS = ['n', 'g', 'a', 's', 'u'];
module.exports = { addHist, histOf, diff, REG_FIELDS, MEM_FIELDS, KEY };

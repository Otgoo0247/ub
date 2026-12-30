/*
 * Урилгаар бүртгүүлэгчийн бичлэгийг засах, устгах.
 * Бичлэг хоёр газар хадгалагдана: ubreg:v1:list (жагсаалт) ба ubreg:v1:code:<өөрийн код>. Утас: ubreg:v1:phone:<утас> → код.
 */
const { pipeline, seal, open, phoneKey, KEYS } = require('./store');
const { normalizeInvite } = require('./members');

async function allRegs() {
  const [raw] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
  return (raw || []).map((x, i) => ({ raw: x, i, r: open(x) })).filter((x) => x.r);
}
async function findReg(own) {
  const c = normalizeInvite(own);
  return (await allRegs()).find((x) => x.r.own && normalizeInvite(x.r.own) === c) || null;
}
const err = (code) => Object.assign(new Error(code), { code });

/* hit: findReg-ийн үр дүн, vals: editFields-ийн утгууд, by: 'admin' | 'inviter' */
async function updateReg(hit, vals, by) {
  const r = hit.r, own = normalizeInvite(r.own);
  const next = { ...r, ...vals, u: new Date().toISOString(), ub: by };
  const phoneChanged = vals.phone && vals.phone !== r.phone;
  if (phoneChanged) {
    const [ok] = await pipeline([['SET', phoneKey(vals.phone), own, 'NX']]);
    if (ok !== 'OK') throw err('duplicate_phone');
  }
  const [cur] = await pipeline([['LINDEX', KEYS.list, String(hit.i)]]);
  if (cur !== hit.raw) { if (phoneChanged) await pipeline([['DEL', phoneKey(vals.phone)]]).catch(() => {}); throw err('conflict'); }
  const sealed = seal(next);
  const cmds = [['LSET', KEYS.list, String(hit.i), sealed], ['SET', KEYS.code + own, sealed]];
  if (phoneChanged) cmds.push(['DEL', phoneKey(r.phone)]);
  await pipeline(cmds);
  return next;
}

/* Устгана: жагсаалт, кодын түлхүүр, утасны түлхүүр, урьсан хүний тоолуур. Түүний урьсан хүмүүс хэвээр үлдэнэ. */
async function deleteReg(hit) {
  const r = hit.r, own = normalizeInvite(r.own);
  const [n] = await pipeline([['LREM', KEYS.list, '1', hit.raw]]);
  if (!n) throw err('conflict');
  await pipeline([['DEL', KEYS.code + own], ['DEL', phoneKey(r.phone)], ['HINCRBY', KEYS.by, normalizeInvite(r.invite), '-1']]);
  return r;
}

module.exports = { allRegs, findReg, updateReg, deleteReg };

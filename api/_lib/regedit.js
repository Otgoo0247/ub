/*
 * Урилгаар бүртгүүлэгчийн бичлэгийг засах, устгах.
 * Бичлэг хоёр газар хадгалагдана: ubreg:v1:list (жагсаалт) ба ubreg:v1:code:<өөрийн код> (яг ижил шифрлэсэн утга).
 * Утас: ubreg:v1:phone:<hash> → код. Устгасныг ubreg:v1:trash (код → { r, dt, by }) -д 30 хоног хадгалж, сэргээж болно.
 * Хайлт: кодын түлхүүрээс утгыг аваад LPOS-оор жагсаалтын байрлалыг олно — бүх жагсаалтыг татахгүй.
 */
const { pipeline, seal, open, phoneKey, KEYS } = require('./store');
const { normalizeInvite } = require('./members');

async function allRegs() {
  const [raw] = await pipeline([['LRANGE', KEYS.list, '0', '-1']]);
  return (raw || []).map((x, i) => ({ raw: x, i, r: open(x) })).filter((x) => x.r);
}
const TRASH = 'ubreg:v1:trash', TRASH_DAYS = 30;
async function findReg(own) {
  const c = normalizeInvite(own);
  const [raw] = await pipeline([['GET', KEYS.code + c]]);
  if (raw && raw !== 'pending') {
    let i = null;
    try { [i] = await pipeline([['LPOS', KEYS.list, raw]]); } catch (e) { i = null; }
    const r = open(raw);
    if (i != null && r) return { raw, i: Number(i), r };
  }
  // Нөөц зам: (хуучин бичлэг, LPOS дэмжихгүй сан) бүх жагсаалтаас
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

/* Устгана: жагсаалт, кодын түлхүүр, утасны түлхүүр, урьсан хүний тоолуур. Түүний урьсан хүмүүс хэвээр үлдэнэ.
   Бичлэгийг хогийн саванд (30 хоног) хийнэ — restoreReg-ээр буцаана. */
async function deleteReg(hit, by) {
  const r = hit.r, own = normalizeInvite(r.own);
  const [n] = await pipeline([['LREM', KEYS.list, '1', hit.raw]]);
  if (!n) throw err('conflict');
  await pipeline([['DEL', KEYS.code + own], ['DEL', phoneKey(r.phone)], ['HINCRBY', KEYS.by, normalizeInvite(r.invite), '-1'],
    ['HSET', TRASH, own, seal({ r, dt: new Date().toISOString(), by: by || '' })]]);
  return r;
}
/* Хогийн сав: 30 хоногоос хуучныг бүрмөсөн устгана */
async function trashList() {
  const [flat] = await pipeline([['HGETALL', TRASH]]);
  const out = [], old = [], cut = Date.now() - TRASH_DAYS * 86400000;
  for (let i = 0; i + 1 < (flat || []).length; i += 2) {
    const o = open(flat[i + 1]);
    if (!o || !o.r) continue;
    if (Date.parse(o.dt) < cut) old.push(flat[i]); else out.push({ own: flat[i], ...o });
  }
  if (old.length) await pipeline(old.map((k) => ['HDEL', TRASH, k])).catch(() => {});
  return out.sort((a, b) => String(b.dt).localeCompare(String(a.dt)));
}
async function restoreReg(own) {
  const c = normalizeInvite(own);
  const [raw] = await pipeline([['HGET', TRASH, c]]);
  const o = raw ? open(raw) : null;
  if (!o || !o.r) throw err('not_found');
  const r = o.r;
  const [ok] = await pipeline([['SET', phoneKey(r.phone), c, 'NX']]);
  if (ok !== 'OK') throw err('duplicate_phone');
  const sealed = seal(r);
  await pipeline([['SET', KEYS.code + c, sealed], ['RPUSH', KEYS.list, sealed], ['HINCRBY', KEYS.by, normalizeInvite(r.invite), '1'], ['HDEL', TRASH, c]]);
  return r;
}
async function purgeReg(own) {
  const c = normalizeInvite(own);
  const [raw] = await pipeline([['HGET', TRASH, c]]);
  const o = raw ? open(raw) : null;
  if (!o) throw err('not_found');
  await pipeline([['HDEL', TRASH, c]]);
  return o.r;
}

module.exports = { allRegs, findReg, updateReg, deleteReg, trashList, restoreReg, purgeReg, TRASH };

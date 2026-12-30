/* Бүртгүүлэгчийн талбаруудыг шалгах дүрэм — /api/register, админы засвар, урьсан хүний засвар хуваалцана. */
const { phoneOf } = require('./members');
const { cleanFbProfile } = require('./settings');
const ADDR = require('./address.json');

const NAME_RE = /^[\p{L}][\p{L}\s.'’-]{0,39}$/u;
const GENDERS = ['Эрэгтэй', 'Эмэгтэй'];
function clean(s) { return String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim(); }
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
/* Засварын маягт: { last, first, dob, gender, phone?, addr, fb, party:'yes'|'no'|'', partyName }.
   withPhone=false бол утсыг огт хүлээж авахгүй (урьсан хүн засахад). Буцаах: { vals, bad } */
function editFields(b, withPhone) {
  const vals = {}, bad = [];
  const last = clean(b.last), first = clean(b.first);
  if (NAME_RE.test(last)) vals.last = last; else bad.push('last');
  if (NAME_RE.test(first)) vals.first = first; else bad.push('first');
  const dob = dobOf(b.dob); if (dob) vals.dob = dob; else bad.push('dob');
  if (GENDERS.includes(b.gender)) vals.gender = b.gender; else bad.push('gender');
  if (withPhone) { const ph = phoneOf(b.phone); if (ph) vals.phone = ph; else bad.push('phone'); }
  const addr = addressOf(b.addr); if (addr) vals.addr = addr; else bad.push('addr');
  const fb = cleanFbProfile(b.fb); if (fb === null) bad.push('fb'); else vals.fb = fb || null;
  if (b.party === 'yes') { const pn = clean(b.partyName).slice(0, 80); if (/\p{L}/u.test(pn)) { vals.otherParty = true; vals.partyName = pn; } else bad.push('partyName'); }
  else if (b.party === 'no') { vals.otherParty = false; vals.partyName = null; }
  else if (b.party === '' || b.party == null) { /* мэдээлэлгүй хэвээр */ }
  else bad.push('party');
  return { vals, bad };
}

module.exports = { NAME_RE, GENDERS, clean, dobOf, addressOf, editFields };

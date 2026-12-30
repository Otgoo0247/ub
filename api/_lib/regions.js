/*
 * Бүсчлэл (УИХ-ын 2024.06.05-ны 64-р тогтоолын 1-р хавсралт) — 7 бүс. public/js/leaders-clean.js-тэй ижил.
 * Бүсийн админ (role 'region') зөвхөн өөрийн бүсийн хүмүүсийн мэдээллийг харж, засна.
 *   регистрант → хаягаар (хот → Улаанбаатарын бүс, аймаг → тухайн аймгийн бүс)
 *   намын гишүүн (members.enc — УБ-ын хороодоор) → Улаанбаатарын бүс
 *   ахлагч → аймгаар
 */
const REGIONS = [
  { id: 'R01', name: 'Хангайн бүс', aimags: ['Архангай', 'Баянхонгор', 'Өвөрхангай'] },
  { id: 'R02', name: 'Баруун бүс', aimags: ['Баян-Өлгий', 'Говь-Алтай', 'Завхан', 'Увс', 'Ховд'] },
  { id: 'R03', name: 'Хойд бүс', aimags: ['Булган', 'Орхон', 'Хөвсгөл'] },
  { id: 'R04', name: 'Төвийн бүс', aimags: ['Дархан-Уул', 'Сэлэнгэ', 'Төв'] },
  { id: 'R05', name: 'Зүүн бүс', aimags: ['Дорнод', 'Сүхбаатар', 'Хэнтий'] },
  { id: 'R06', name: 'Говийн бүс', aimags: ['Говьсүмбэр', 'Дорноговь', 'Дундговь', 'Өмнөговь'] },
  { id: 'R07', name: 'Улаанбаатарын бүс', aimags: ['Улаанбаатар'] },
];
const UB = 'R07';
const BY_AIMAG = new Map(REGIONS.flatMap((r) => r.aimags.map((a) => [a, r.id])));
const regionOfAimag = (a) => BY_AIMAG.get(String(a || '').trim()) || '';
const regionOfAddr = (addr) => (!addr ? '' : addr.type === 'city' ? UB : addr.type === 'aimag' ? regionOfAimag(addr.aimag) : '');
const regionName = (id) => (REGIONS.find((r) => r.id === id) || {}).name || '';
const isRegion = (id) => REGIONS.some((r) => r.id === id);
/* Админы хамрах хүрээ: null — бүх бүс, 'R0x' — зөвхөн тэр бүс */
const scopeOf = (req) => (req && req.ubAdmin && req.ubAdmin.role === 'region' ? req.ubAdmin.region : null);

module.exports = { REGIONS, UB, regionOfAimag, regionOfAddr, regionName, isRegion, scopeOf };

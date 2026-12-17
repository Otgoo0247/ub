/*
 * leaders-clean.js — «SDS 1000 ахлагчийн нэгдсэн бүртгэл» Excel-ийг цэвэрлэж нэг хэлбэрт оруулна.
 * Excel өөр өөр эх сурвалжаас нийлсэн тул багана шилжсэн, хүйс/нас солигдсон, аймгийн нэр олон янзаар бичигдсэн мөрүүд бий.
 * РД-ийг зөвхөн давхардал шалгах, хоосон нас/хүйсийг нөхөхөд ашиглаж, ГАРАЛТАД ОРУУЛАХГҮЙ.
 *
 * UBLeaders.clean(rows) → { rows:[…], stats:{…} }
 * UBLeaders.AIMAGS — 21 аймаг + Улаанбаатар: { name, short, col, row } (col/row — схемчилсэн хавтан газрын зураг)
 */
(function (root) {
  'use strict';

  /* Байрлал: газарзүйн ойролцоо (баруунаас зүүн тийш 10 багана, хойноос урагш 4 мөр) */
  const AIMAGS = [
    ['Баян-Өлгий', 'Б-Өлгий', 0, 0], ['Увс', 'Увс', 1, 0], ['Хөвсгөл', 'Хөвсгөл', 3, 0], ['Булган', 'Булган', 4, 0],
    ['Орхон', 'Орхон', 5, 0], ['Дархан-Уул', 'Дархан', 6, 0], ['Сэлэнгэ', 'Сэлэнгэ', 7, 0],
    ['Ховд', 'Ховд', 1, 1], ['Завхан', 'Завхан', 2, 1], ['Архангай', 'Архангай', 4, 1], ['Төв', 'Төв', 6, 1],
    ['Улаанбаатар', 'УБ', 7, 1], ['Хэнтий', 'Хэнтий', 8, 1], ['Дорнод', 'Дорнод', 9, 1],
    ['Говь-Алтай', 'Г-Алтай', 2, 2], ['Баянхонгор', 'Б-Хонгор', 3, 2], ['Өвөрхангай', 'Ө-Хангай', 4, 2],
    ['Дундговь', 'Дундговь', 6, 2], ['Говьсүмбэр', 'Г-Сүмбэр', 7, 2], ['Сүхбаатар', 'Сүхбаатар', 9, 2],
    ['Өмнөговь', 'Өмнөговь', 5, 3], ['Дорноговь', 'Дорноговь', 8, 3],
  ].map(([name, short, col, row]) => ({ name, short, col, row }));
  /* Бүсчлэл: УИХ-ын 2024.06.05-ны 64 дүгээр тогтоолын 1 дүгээр хавсралт («Монгол Улсын бүсчилсэн хөгжлийн үзэл баримтлал») — 7 бүс */
  const REGIONS = [
    { id: 'R01', name: 'Хангайн бүс', aimags: ['Архангай', 'Баянхонгор', 'Өвөрхангай'] },
    { id: 'R02', name: 'Баруун бүс', aimags: ['Баян-Өлгий', 'Говь-Алтай', 'Завхан', 'Увс', 'Ховд'] },
    { id: 'R03', name: 'Хойд бүс', aimags: ['Булган', 'Орхон', 'Хөвсгөл'] },
    { id: 'R04', name: 'Төвийн бүс', aimags: ['Дархан-Уул', 'Сэлэнгэ', 'Төв'] },
    { id: 'R05', name: 'Зүүн бүс', aimags: ['Дорнод', 'Сүхбаатар', 'Хэнтий'] },
    { id: 'R06', name: 'Говийн бүс', aimags: ['Говьсүмбэр', 'Дорноговь', 'Дундговь', 'Өмнөговь'] },
    { id: 'R07', name: 'Улаанбаатарын бүс', aimags: ['Улаанбаатар'] },
  ];
  AIMAGS.forEach((a) => { a.region = (REGIONS.find((r) => r.aimags.includes(a.name)) || {}).name || ''; });

  const squash = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/[\s\-–—_.,()]/g, '');
  // Хайлтын түлхүүрүүд (урт нь эхэнд — «Говь-Алтай» нь «Алтай»-аас өмнө)
  const KEYS = [];
  AIMAGS.forEach((a) => KEYS.push([squash(a.name), a.name]));
  [['баянөлгий', 'Баян-Өлгий'], ['өлгий', 'Баян-Өлгий'], ['дархан', 'Дархан-Уул'], ['эрдэнэт', 'Орхон'], ['говьалтай', 'Говь-Алтай'],
    ['улаанбаатар', 'Улаанбаатар'], ['нийслэл', 'Улаанбаатар'], ['убхот', 'Улаанбаатар'], ['өвөрхангай', 'Өвөрхангай'], ['чойр', 'Говьсүмбэр'],
  ].forEach((k) => KEYS.push(k));
  KEYS.sort((a, b) => b[0].length - a[0].length);
  const UB_DISTRICTS = ['Багануур', 'Багахангай', 'Баянгол', 'Баянзүрх', 'Налайх', 'Сонгинохайрхан', 'Сүхбаатар', 'Хан-Уул', 'Чингэлтэй'];
  function aimagOf(v) {
    const s = squash(v);
    if (!s || /^\d+$/.test(s)) return null;
    if (s === 'уб') return 'Улаанбаатар';
    if (/дүүрэг/.test(s)) return 'Улаанбаатар'; // «Сүхбаатар дүүрэг» ≠ Сүхбаатар аймаг
    const hit = KEYS.find(([k]) => s.includes(k));
    return hit ? hit[1] : null;
  }

  const HDR = {
    reg: /регистр|рд\b/i, last: /^овог/i, first: /өөрийн\s*нэр|^нэр$/i, age: /^нас/i, gender: /хүйс/i, status: /төлөв/i,
    move: /хөдөлгөөний\s*төрөл/i, moveDate: /хөдөлгөөний\s*огноо/i, phone: /утас/i, aimag: /аймаг|нийслэл/i,
    soum: /сум|дүүрэг/i, bag: /баг|хороо/i, cell: /үүр/i, anket: /анкет/i, id: /member.?id/i, fb: /^fb|facebook/i, ig: /^ig|instagram/i,
  };
  const DEFAULT = { reg: 1, last: 2, first: 3, age: 4, gender: 5, status: 6, move: 7, moveDate: 8, phone: 9, aimag: 10, soum: 11, bag: 12, cell: 13, anket: 14, id: 15, fb: 16, ig: 17 };

  function headerMap(rows) {
    for (let i = 0; i < Math.min(rows.length, 10); i += 1) {
      const r = rows[i] || [];
      const cells = r.map((c) => String(c == null ? '' : c).trim());
      if (!cells.some((c) => HDR.last.test(c)) || !cells.some((c) => HDR.aimag.test(c))) continue;
      const map = {};
      Object.entries(HDR).forEach(([k, re]) => {
        const j = cells.findIndex((c, idx) => re.test(c) && !Object.values(map).includes(idx));
        if (j >= 0) map[k] = j;
      });
      return { at: i, map: { ...DEFAULT, ...map } };
    }
    return { at: 0, map: DEFAULT };
  }

  const str = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  const genderOf = (v) => { const s = str(v).toLowerCase(); return /^эм/.test(s) ? 'Эмэгтэй' : /^эр/.test(s) ? 'Эрэгтэй' : null; };
  const ageOk = (v) => { const n = typeof v === 'number' ? v : /^\d{2}$/.test(str(v)) ? Number(v) : NaN; return n >= 14 && n <= 90 ? Math.round(n) : null; };
  const REG_RE = /^[А-ЯӨҮЁ]{2}\d{8}$/;
  /* РД → төрсөн огноо, хүйс: ЖЖССӨӨ.. (2000 оноос хойш сар +20), сүүлээсээ 2 дахь орон сондгой = эрэгтэй */
  function fromReg(reg) {
    if (!REG_RE.test(reg)) return null;
    const d = reg.slice(2);
    let yy = Number(d.slice(0, 2)), mm = Number(d.slice(2, 4));
    const dd = Number(d.slice(4, 6));
    let year = 1900 + yy;
    if (mm > 20) { mm -= 20; year = 2000 + yy; }
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    const now = new Date();
    let age = now.getFullYear() - year;
    if (now.getMonth() + 1 < mm || (now.getMonth() + 1 === mm && now.getDate() < dd)) age -= 1;
    return { age: age >= 14 && age <= 90 ? age : null, gender: Number(d[6]) % 2 ? 'Эрэгтэй' : 'Эмэгтэй' };
  }
  const phoneOf = (v) => { const s = str(v).replace(/\D/g, ''); return /^[5-9]\d{7}$/.test(s) ? s : null; };
  function yearOf(v) {
    if (typeof v === 'number') { if (v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).getUTCFullYear(); if (v >= 1990 && v <= 2100) return v; return null; }
    const m = /(19|20)\d{2}/.exec(str(v)); return m ? Number(m[0]) : null;
  }
  function anketOf(v) {
    if (typeof v === 'number') return v >= 0 && v <= 1 ? Math.round(v * 100) : v > 1 && v <= 100 ? Math.round(v) : null;
    const s = str(v).toLowerCase();
    if (/бүрэн/.test(s)) return 100;
    const m = /^(\d{1,3})\s*%?$/.exec(s); return m && Number(m[1]) <= 100 ? Number(m[1]) : null;
  }
  function statusOf(v) {
    const s = str(v), l = s.toLowerCase();
    if (!s || aimagOf(s)) return '';
    if (/идэвхгүй/.test(l)) return 'Идэвхгүй';
    if (/идэвх/.test(l)) return 'Идэвхтэй';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function moveOf(v) {
    const l = str(v).toLowerCase();
    if (!l || /^идэвх/.test(l)) return '';
    if (/түр/.test(l)) return 'Түр оршин суугаа';
    if (/суурин/.test(l)) return 'Суурин';
    if (/үүр\s*солигд/.test(l)) return 'Үүр солигдсон';
    if (/хороо\s*солигд|баг\s*\/?\s*хороо/.test(l)) return 'Баг/хороо солигдсон';
    if (/сэргээ/.test(l)) return 'Гишүүнчлэл сэргээсэн';
    if (/^шинэ/.test(l)) return 'Шинэ';
    if (/^үндсэн/.test(l)) return 'Үндсэн';
    if (/улаанбаатар/.test(l)) return 'Улаанбаатарт байгаа';
    if (aimagOf(l)) return 'Шилжин суурьшсан';
    return str(v);
  }
  const isFb = (s) => /(^|\/\/|\.)(facebook\.com|fb\.com|fb\.me)\//i.test(s);
  const isIg = (s) => /(^|\/\/|\.)instagram\.com\//i.test(s);
  const https = (s) => (/^https?:\/\//i.test(s) ? s.replace(/^http:/i, 'https:') : `https://${s.replace(/^\/+/, '')}`);
  function linkOf(v, kind) {
    const s = str(v);
    if (!s || /^(-|—|байхгүй|үгүй|no|none)$/i.test(s)) return { url: null, name: null };
    if (kind === 'fb' && isFb(s)) return { url: https(s.split(/\s/)[0]).slice(0, 300), name: null };
    if (kind === 'ig' && isIg(s)) return { url: https(s.split(/\s/)[0]).slice(0, 300), name: null };
    if (kind === 'ig' && /^@?[A-Za-z0-9._]{2,30}$/.test(s)) return { url: `https://www.instagram.com/${s.replace(/^@/, '')}/`, name: null };
    return { url: null, name: s.slice(0, 80) };
  }
  /* Сум/дүүрэг: УБ-ийн дүүргийг жигд нэрлэнэ, аймгийнхаас « сум»-ыг авна */
  function soumOf(v, aimag) {
    const s = cleanPlace(v, aimag);
    if (!s) return '';
    if (aimag === 'Улаанбаатар') { const q = squash(s); const d = UB_DISTRICTS.find((x) => q.startsWith(squash(x))); return d || s; }
    let t = s.replace(/\s*сум(ын)?\s*$/i, '').trim();
    if (t.length > 3 && t === t.toUpperCase()) t = t.toLowerCase(); // «САЙНШАНД» → «Сайншанд»
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }
  const cleanPlace = (v, aimag) => {
    const s = str(v);
    if (!s || /^сонго/i.test(s) || /^(МАН|-|—)$/i.test(s) || (aimag && squash(s).startsWith(squash(aimag).slice(0, 6)) && /аймаг|хот|^[^\s]+$/i.test(s) && !/сум|дүүрэг|баг|хороо/i.test(s))) return '';
    return s.slice(0, 60);
  };

  function clean(raw) {
    const { at, map } = headerMap(raw);
    const stats = { read: 0, empty: 0, dupes: 0, dupeNames: [], noAimag: 0, noPhone: 0, ageFromReg: 0, genderFromReg: 0, regInvalid: 0, fbText: 0, igText: 0, header: at + 1 };
    const seen = new Map();
    const out = [];
    for (let i = at + 1; i < raw.length; i += 1) {
      const r = raw[i] || [];
      const g = (k) => (map[k] == null ? null : r[map[k]]);
      const last = str(g('last')), first = str(g('first'));
      if (!last && !first) { if (r.some((c) => c != null && c !== '')) stats.empty += 1; continue; }
      stats.read += 1;
      const reg = str(g('reg')).toUpperCase().replace(/\s/g, '').replace(/Ё/g, 'Е');
      const rg = fromReg(reg);
      if (reg && !rg) stats.regInvalid += 1;
      if (REG_RE.test(reg)) {
        if (seen.has(reg)) { stats.dupes += 1; if (stats.dupeNames.length < 30) stats.dupeNames.push(`${last} ${first}`.trim()); continue; }
        seen.set(reg, true);
      }
      // Нас, хүйс (солигдсон мөр бий)
      let age = ageOk(g('age')) ?? ageOk(g('gender')), ageSrc = age != null ? 'xl' : null;
      let gender = genderOf(g('gender')) || genderOf(g('age')), genderSrc = gender ? 'xl' : null;
      if (age == null && rg && rg.age != null) { age = rg.age; ageSrc = 'reg'; stats.ageFromReg += 1; }
      if (!gender && rg) { gender = rg.gender; genderSrc = 'reg'; stats.genderFromReg += 1; }
      // Аймаг: тусгай баганаас, олдохгүй бол бусад нүднээс
      let aimag = aimagOf(g('aimag'));
      if (!aimag) for (const k of ['soum', 'status', 'move', 'bag', 'cell', 'phone']) { aimag = aimagOf(g(k)); if (aimag) break; }
      if (!aimag) stats.noAimag += 1;
      // Утас: тусгай баганаас, эс бөгөөс 8 оронтой утас шиг тоо бүхий нүднээс
      let phone = phoneOf(g('phone'));
      if (!phone) for (const k of ['aimag', 'soum', 'moveDate', 'bag', 'cell', 'status', 'move']) { phone = phoneOf(g(k)); if (phone) break; }
      if (!phone) stats.noPhone += 1;
      const fb = linkOf(g('fb'), 'fb'), ig = linkOf(g('ig'), 'ig');
      if (fb.name) stats.fbText += 1;
      if (ig.name) stats.igText += 1;
      const cell = str(g('cell'));
      out.push({
        n: out.length + 1, last: last.slice(0, 40), first: first.slice(0, 40), age, ageSrc, gender, genderSrc,
        aimag: aimag || '', soum: soumOf(g('soum'), aimag), bag: typeof g('bag') === 'number' ? `${g('bag')}-р баг/хороо` : cleanPlace(g('bag'), aimag),
        cell: /үүр/i.test(cell) ? cell.slice(0, 30) : '', phone: phone || '', status: statusOf(g('status')), move: moveOf(g('move')),
        year: yearOf(g('moveDate')), anket: anketOf(g('anket')), fb: fb.url, fbName: fb.name, ig: ig.url, igName: ig.name,
        id: typeof g('id') === 'number' ? g('id') : null,
      });
    }
    return { rows: out, stats };
  }

  const api = { clean, AIMAGS, REGIONS, aimagOf, UB_DISTRICTS };
  root.UBLeaders = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

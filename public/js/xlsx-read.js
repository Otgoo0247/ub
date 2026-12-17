/*
 * xlsx-read.js — хамааралгүй, жижиг .xlsx уншигч (хөтөч ба Node 18+).
 * .xlsx = ZIP + XML. ZIP-ийг DecompressionStream('deflate-raw')-ээр задалж, sharedStrings ба эхний хуудсыг уншина.
 * UBXlsxRead.read(arrayBuffer) → Promise<{ sheet: string, rows: Array<Array<string|number|null>> }>
 * Огноо форматтай нүд тоо (Excel serial) хэвээр ирнэ — дуудагч өөрөө хөрвүүлнэ.
 */
(function (root) {
  'use strict';
  const td = new TextDecoder('utf-8');

  async function inflate(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }

  /* ZIP-ийн төв лавлахаас файлуудыг уншина */
  async function unzip(ab, want) {
    const u8 = new Uint8Array(ab), dv = new DataView(ab);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i -= 1) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('not_xlsx');
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = {};
    for (let k = 0; k < n; k += 1) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad_zip');
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (!want(name)) continue;
      const lnlen = dv.getUint16(off + 26, true), lxlen = dv.getUint16(off + 28, true);
      const data = u8.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
      out[name] = method === 0 ? data : method === 8 ? await inflate(data) : null;
    }
    return out;
  }

  const unesc = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => (
    e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : e === 'amp' ? '&'
      : e[1] === 'x' ? String.fromCodePoint(parseInt(e.slice(2), 16)) : String.fromCodePoint(parseInt(e.slice(1), 10))));
  /* <t>…</t> хэсгүүдийг нийлүүлнэ (rich text) */
  const textOf = (xml) => { let s = ''; xml.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (m, t) => { s += t; return m; }); return unesc(s); };
  const colIdx = (ref) => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + (ch.charCodeAt(0) - 64); return c - 1; };

  async function read(ab) {
    const files = await unzip(ab, (n) => /^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)$/.test(n));
    const get = (n) => (files[n] ? td.decode(files[n]) : '');
    const ss = [];
    get('xl/sharedStrings.xml').replace(/<si>([\s\S]*?)<\/si>/g, (m, si) => { ss.push(textOf(si)); return m; });
    // Эхний хуудас (workbook.xml-ийн дараалал → rels → файл)
    const wb = get('xl/workbook.xml');
    const tag = /<sheet\b[^>]*\/?>/.exec(wb);
    let path = 'xl/worksheets/sheet1.xml', sheet = 'Sheet1';
    if (tag) {
      const nm = /\bname="([^"]*)"/.exec(tag[0]), rid = /\br:id="([^"]+)"/.exec(tag[0]);
      if (nm) sheet = unesc(nm[1]);
      const rels = get('xl/_rels/workbook.xml.rels');
      const rel = rid && (rels.match(/<Relationship\b[^>]*\/?>/g) || []).find((x) => x.includes(`Id="${rid[1]}"`));
      const tgt = rel && /\bTarget="([^"]+)"/.exec(rel);
      if (tgt) path = `xl/${tgt[1].replace(/^\/?xl\//, '')}`;
    }
    const xml = get(path);
    if (!xml) throw new Error('no_sheet');
    const rows = [];
    xml.replace(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g, (m, body) => {
      const r = [];
      if (body) body.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (m2, attrs, inner) => {
        const ref = /\br="([A-Z]+)\d+"/.exec(attrs); const t = /\bt="([^"]+)"/.exec(attrs);
        const i = ref ? colIdx(ref[1]) : r.length;
        let v = null;
        if (inner) {
          const vv = /<v>([\s\S]*?)<\/v>/.exec(inner);
          const type = t ? t[1] : 'n';
          if (type === 's') v = vv ? ss[Number(vv[1])] : null;
          else if (type === 'inlineStr') v = textOf(inner);
          else if (type === 'str' || type === 'e') v = vv ? unesc(vv[1]) : null;
          else if (type === 'b') v = vv ? vv[1] === '1' : null;
          else v = vv ? Number(vv[1]) : null;
        }
        r[i] = v;
        return m2;
      });
      for (let i = 0; i < r.length; i += 1) if (r[i] === undefined) r[i] = null;
      rows.push(r);
      return m;
    });
    return { sheet, rows };
  }

  root.UBXlsxRead = { read };
  if (typeof module !== 'undefined' && module.exports) module.exports = { read };
})(typeof window !== 'undefined' ? window : globalThis);

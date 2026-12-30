/*
 * report-ooxml.js — гадны сангүйгээр хөтөч дээр Word (.docx) болон олон хуудастай,
 * жинхэнэ (засварлаж болох) графиктай Excel (.xlsx) файл үүсгэнэ.
 *   window.UBOoxml.docx(doc)  → Blob   (doc.blocks: cover, h1, h2, p, bullets, kpis, img, imgs, table, note, pagebreak)
 *   window.UBOoxml.xlsx(book) → Blob   (book.sheets: { name, cols, cells:[[row, col, value, style]], merges, heights, charts, freeze, filter })
 *   window.UBOoxml.save(blob, filename)
 */
(function () {
  'use strict';
  const enc = new TextEncoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i += 1) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = {
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    pr: 'http://schemas.openxmlformats.org/package/2006/relationships',
    ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
    w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
    c: 'http://schemas.openxmlformats.org/drawingml/2006/chart',
    s: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    xdr: 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing',
  };
  const REL = (t) => `http://schemas.openxmlformats.org/officeDocument/2006/relationships/${t}`;
  const CTYPE = (t) => `application/vnd.openxmlformats-officedocument.${t}`;

  // ZIP («stored» — PNG аль хэдийн шахагдсан, XML жижиг)
  function zip(files, mime) {
    const parts = [], central = []; let offset = 0;
    const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(({ name, data }) => {
      const bytes = typeof data === 'string' ? enc.encode(data) : data;
      const nb = enc.encode(name), crc = crc32(bytes);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
      h.setUint32(14, crc, true); h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true); h.setUint16(26, nb.length, true);
      parts.push(new Uint8Array(h.buffer), nb, bytes);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true);
      c.setUint32(16, crc, true); c.setUint32(20, bytes.length, true); c.setUint32(24, bytes.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), nb);
      offset += 30 + nb.length + bytes.length;
    });
    const csize = central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: mime });
  }
  const rels = (list) => `${XML}<Relationships xmlns="${NS.pr}">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${esc(target)}"/>`).join('')}</Relationships>`;
  const coreProps = (title) => {
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>SDS · Нэгдсэн хяналтын систем</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  };
  const pngSize = (b) => (b && b.length > 24 ? { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 } : { w: 1, h: 1 });
  const EMU = 360000; // 1 см

  /* =====================================================================
   * WORD
   * ===================================================================== */
  const FONT = 'Arial';
  const TEXTW = 9638; // A4, 2 см захтай — текстийн өргөн (twip)
  function run(text, o = {}) {
    const pr = [o.b ? '<w:b/><w:bCs/>' : '', o.color ? `<w:color w:val="${o.color}"/>` : '', o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''].join('');
    return String(text == null ? '' : text).split('\n').map((ln, i) => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(ln)}</w:t></w:r>`).join('');
  }
  function para(content, o = {}) {
    const pr = [o.style ? `<w:pStyle w:val="${o.style}"/>` : '', o.keep ? '<w:keepNext/>' : '', o.pbb ? '<w:pageBreakBefore/>' : '',
      o.border ? `<w:pBdr><w:bottom w:val="single" w:sz="${o.border.sz || 12}" w:space="6" w:color="${o.border.color}"/></w:pBdr>` : '',
      o.spacing ? `<w:spacing w:before="${o.spacing[0]}" w:after="${o.spacing[1]}"/>` : '', o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.hang || 0}"/>` : '',
      o.jc ? `<w:jc w:val="${o.jc}"/>` : ''].join('');
    return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${content}</w:p>`;
  }
  function tcell(inner, o = {}) {
    const pr = [`<w:tcW w:w="${o.w}" w:type="dxa"/>`, o.span ? `<w:gridSpan w:val="${o.span}"/>` : '',
      o.borders ? `<w:tcBorders>${o.borders}</w:tcBorders>` : '', o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : '',
      o.mar ? `<w:tcMar><w:top w:w="${o.mar[0]}" w:type="dxa"/><w:left w:w="${o.mar[1]}" w:type="dxa"/><w:bottom w:w="${o.mar[2]}" w:type="dxa"/><w:right w:w="${o.mar[3]}" w:type="dxa"/></w:tcMar>` : '',
      `<w:vAlign w:val="${o.valign || 'center'}"/>`].join('');
    return `<w:tc><w:tcPr>${pr}</w:tcPr>${inner || '<w:p/>'}</w:tc>`;
  }
  function table(widths, rowsXml, o = {}) {
    const total = widths.reduce((a, b) => a + b, 0);
    const b = o.borders || '<w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/>';
    return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${b}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rowsXml}</w:tbl>`;
  }

  function docx(doc) {
    const media = []; let pid = 0;
    const image = (png, wcm, hcm, name) => {
      const id = `rIdImg${media.length + 1}`; media.push({ id, file: `image${media.length + 1}.png`, data: png });
      if (!hcm) { const s = pngSize(png); hcm = (wcm * s.h) / s.w; }
      const cx = Math.round(wcm * EMU), cy = Math.round(hcm * EMU); pid += 1;
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pid}" name="${esc(name || `Зураг ${pid}`)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${NS.pic}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pid}" name="${esc(name || `Зураг ${pid}`)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    const line = '<w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="E3E6EC"/><w:right w:val="nil"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E3E6EC"/><w:insideV w:val="nil"/>';
    const body = [];
    (doc.blocks || []).forEach((b) => {
      switch (b.t) {
        case 'cover': {
          const logo = b.logo ? image(b.logo, 2.2, 2.2, 'SDS лого') : '';
          const left = (logo ? para(logo, { spacing: [0, 0] }) : '');
          const right = para(run(b.kicker || '', { sz: 18, color: 'E3262C', b: true }), { spacing: [0, 40] }) + para(run(b.title, { sz: 48, b: true, color: '141824' }), { spacing: [0, 60] })
            + para(run(b.subtitle || '', { sz: 22, color: '5B6170' }), { spacing: [0, 0] });
          body.push(table([1700, TEXTW - 1700], `<w:tr>${tcell(left, { w: 1700, valign: 'top' })}${tcell(right, { w: TEXTW - 1700, valign: 'center' })}</w:tr>`));
          body.push(para(run(b.meta || '', { sz: 17, color: '6B7280' }), { spacing: [160, 200], border: { color: 'E3262C', sz: 18 } }));
          break;
        }
        case 'h1': body.push(para(run(b.text), { style: 'Heading1', pbb: !!b.newPage })); break;
        case 'h2': body.push(para(run(b.text), { style: 'Heading2' })); break;
        case 'p': body.push(para(run(b.text, b.muted ? { color: '6B7280' } : {}), b.muted ? { style: 'Note' } : {})); break;
        case 'note': body.push(para(run(b.text), { style: 'Note' })); break;
        case 'bullets': (b.items || []).forEach((x) => body.push(para(run('•', { color: 'E3262C', b: true }) + run(`\u00A0\u00A0${x}`), { ind: 360, hang: 220, spacing: [0, 60] }))); break;
        case 'pagebreak': body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); break;
        case 'kpis': {
          const items = b.items.slice(0, 4), n = items.length, gap = 120, w = Math.floor((TEXTW - gap * (n - 1)) / n);
          const widths = []; const cells = [];
          items.forEach((k, i) => {
            if (i) { widths.push(gap); cells.push(tcell('<w:p/>', { w: gap })); }
            widths.push(w);
            const ink = k.brand ? 'FFFFFF' : '141824', mute = k.brand ? 'FDE2E3' : '6B7280';
            const inner = para(run(k.label, { sz: 16, color: mute, b: true }), { spacing: [0, 40] }) + para(run(k.value, { sz: 40, b: true, color: ink }), { spacing: [0, 20] })
              + para(run(k.sub || ' ', { sz: 15, color: mute }), { spacing: [0, 0] });
            cells.push(tcell(inner, { w, fill: k.brand ? 'E3262C' : 'F4F6FA', mar: [150, 170, 150, 170], valign: 'top' }));
          });
          body.push(table(widths, `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join('')}</w:tr>`));
          body.push(para('', { spacing: [0, 120] }));
          break;
        }
        case 'img':
          body.push(para(image(b.png, b.w || 17, b.h, b.caption), { spacing: [120, 40], jc: 'center', keep: !!b.caption }));
          if (b.caption) body.push(para(run(b.caption), { style: 'Caption' }));
          break;
        case 'imgs': {
          const n = b.items.length, w = Math.floor(TEXTW / n);
          const cells = b.items.map((x) => tcell(para(image(x.png, x.w || 8.2, x.h, x.caption), { spacing: [80, 40], jc: 'center', keep: true }) + (x.caption ? para(run(x.caption), { style: 'Caption' }) : ''), { w, valign: 'top' })).join('');
          body.push(table(b.items.map(() => w), `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells}</w:tr>`));
          break;
        }
        case 'table': {
          const cols = b.head.length, pct = b.widths || b.head.map(() => 1), sum = pct.reduce((x, y) => x + y, 0);
          const widths = pct.map((p) => Math.floor((TEXTW * p) / sum));
          const al = b.align || [];
          const head = `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${b.head.map((h, i) => tcell(para(run(h, { b: true, sz: 16, color: '5B6170' }), { style: 'TableText', jc: al[i] === 'r' ? 'right' : undefined }), { w: widths[i], fill: 'F4F6FA', mar: [90, 100, 90, 100] })).join('')}</w:tr>`;
          const rowsXml = (b.rows || []).map((r, ri) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.slice(0, cols).map((v, i) => tcell(para(run(v == null ? '' : v, { sz: 18, b: !!(b.boldFirst && i === 0) }), { style: 'TableText', jc: al[i] === 'r' ? 'right' : undefined }), { w: widths[i], fill: ri % 2 ? 'FAFBFC' : undefined, mar: [70, 100, 70, 100] })).join('')}</w:tr>`).join('');
          if (b.title) body.push(para(run(b.title), { style: 'Heading3' }));
          body.push(table(widths, head + rowsXml, { borders: line }));
          if (b.note) body.push(para(run(b.note), { style: 'Caption' })); else body.push(para('', { spacing: [0, 80] }));
          break;
        }
        default: break;
      }
    });
    const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdHdr"/><w:footerReference w:type="default" r:id="rIdFtr"/><w:footerReference w:type="first" r:id="rIdFtr1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr>';
    const document = `${XML}<w:document xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}"><w:body>${body.join('')}${sect}</w:body></w:document>`;
    const rpr = (o) => `<w:rPr>${o.b ? '<w:b/><w:bCs/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/></w:rPr>`;
    const st = (id, name, ppr, o, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${ppr}</w:pPr>${rpr(o)}</w:style>`;
    const styles = `${XML}<w:styles xmlns:w="${NS.w}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/><w:color w:val="1F2330"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="mn-MN" w:eastAsia="mn-MN" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
      + st('Heading1', 'heading 1', '<w:keepNext/><w:keepLines/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="E3262C"/></w:pBdr><w:spacing w:before="420" w:after="160"/><w:outlineLvl w:val="0"/>', { sz: 32, b: true, color: '141824' })
      + st('Heading2', 'heading 2', '<w:keepNext/><w:keepLines/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="1"/>', { sz: 24, b: true, color: '141824' })
      + st('Heading3', 'heading 3', '<w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/>', { sz: 20, b: true, color: '3D4250' })
      + st('Caption', 'caption', '<w:spacing w:before="0" w:after="200"/><w:jc w:val="center"/>', { sz: 16, color: '6B7280' })
      + st('Note', 'Тайлбар', '<w:spacing w:before="0" w:after="120"/>', { sz: 17, color: '6B7280' })
      + st('TableText', 'Хүснэгтийн текст', '<w:spacing w:before="0" w:after="0" w:line="252" w:lineRule="auto"/>', { sz: 18 })
      + '</w:styles>';
    const hf = (tag, inner) => `${XML}<w:${tag} xmlns:w="${NS.w}" xmlns:r="${NS.r}">${inner}</w:${tag}>`;
    const header = hf('hdr', para(run(doc.header || '', { sz: 15, color: '8A90A0' }), { jc: 'right', spacing: [0, 0] }));
    const pageNo = `${run('Хуудас ', { sz: 15, color: '8A90A0' })}<w:fldSimple w:instr=" PAGE ">${run('1', { sz: 15, color: '8A90A0' })}</w:fldSimple>${run(' / ', { sz: 15, color: '8A90A0' })}<w:fldSimple w:instr=" NUMPAGES ">${run('1', { sz: 15, color: '8A90A0' })}</w:fldSimple>`;
    const footer = hf('ftr', `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${TEXTW}"/></w:tabs><w:spacing w:before="0" w:after="0"/></w:pPr>${run(doc.footer || '', { sz: 15, color: '8A90A0' })}<w:r><w:tab/></w:r>${pageNo}</w:p>`);
    const footer1 = hf('ftr', para(pageNo, { jc: 'right', spacing: [0, 0] }));
    const settings = `${XML}<w:settings xmlns:w="${NS.w}"><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
    const files = [
      { name: '[Content_Types].xml', data: `${XML}<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${CTYPE('wordprocessingml.document.main+xml')}"/><Override PartName="/word/styles.xml" ContentType="${CTYPE('wordprocessingml.styles+xml')}"/><Override PartName="/word/settings.xml" ContentType="${CTYPE('wordprocessingml.settings+xml')}"/><Override PartName="/word/header1.xml" ContentType="${CTYPE('wordprocessingml.header+xml')}"/><Override PartName="/word/footer1.xml" ContentType="${CTYPE('wordprocessingml.footer+xml')}"/><Override PartName="/word/footer2.xml" ContentType="${CTYPE('wordprocessingml.footer+xml')}"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
      { name: '_rels/.rels', data: rels([['rId1', REL('officeDocument'), 'word/document.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml']]) },
      { name: 'docProps/core.xml', data: coreProps(doc.title || 'Тайлан') },
      { name: 'word/document.xml', data: document },
      { name: 'word/styles.xml', data: styles },
      { name: 'word/settings.xml', data: settings },
      { name: 'word/header1.xml', data: header },
      { name: 'word/footer1.xml', data: footer },
      { name: 'word/footer2.xml', data: footer1 },
      { name: 'word/_rels/document.xml.rels', data: rels([['rIdSt', REL('styles'), 'styles.xml'], ['rIdSet', REL('settings'), 'settings.xml'], ['rIdHdr', REL('header'), 'header1.xml'], ['rIdFtr', REL('footer'), 'footer1.xml'], ['rIdFtr1', REL('footer'), 'footer2.xml'], ...media.map((m) => [m.id, REL('image'), `media/${m.file}`])]) },
      ...media.map((m) => ({ name: `word/media/${m.file}`, data: m.data })),
    ];
    return zip(files, CTYPE('wordprocessingml.document'));
  }

  /* =====================================================================
   * EXCEL
   * ===================================================================== */
  const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const qsheet = (n) => `'${String(n).replace(/'/g, "''")}'`;
  // Хэв маяг (cellXfs-ийн дугаар): тайлан бүтээгч эдгээр нэрийг ашиглана
  const X = { def: 0, head: 1, title: 2, sub: 3, band: 4, klabel: 5, kvalue: 6, num: 7, pct: 8, bold: 9, wrap: 10, muted: 11, cell: 12, numCell: 13, pctCell: 14, kvalueBrand: 15, klabelBrand: 16 };
  const STYLES = `${XML}<styleSheet xmlns="${NS.s}"><fonts count="8">`
    + '<font><sz val="11"/><color rgb="FF1F2330"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><b/><sz val="10.5"/><color rgb="FF3D4250"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><b/><sz val="20"/><color rgb="FF141824"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><b/><sz val="18"/><color rgb="FF141824"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><b/><sz val="11"/><color rgb="FF1F2330"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>'
    + '</fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F7"/><bgColor indexed="64"/></patternFill></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFE3262C"/><bgColor indexed="64"/></patternFill></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFF7F8FA"/><bgColor indexed="64"/></patternFill></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFFDECEC"/><bgColor indexed="64"/></patternFill></fill>'
    + '</fills><borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left/><right/><top/><bottom style="thin"><color rgb="FFD7DBE3"/></bottom><diagonal/></border>'
    + '<border><left/><right/><top/><bottom style="hair"><color rgb="FFE6E9EF"/></bottom><diagonal/></border>'
    + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="17">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>'
    + '<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="bottom" indent="1" wrapText="1"/></xf>'
    + '<xf numFmtId="3" fontId="5" fillId="4" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>'
    + '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="3" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="9" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="3" fontId="7" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>'
    + '<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="bottom" indent="1" wrapText="1"/></xf>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  const txPr = (sz, color, b) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}"${b ? ' b="1"' : ''}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/><a:cs typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="mn-MN"/></a:p></c:txPr>`;
  const fill = (c) => `<c:spPr><a:solidFill><a:srgbClr val="${c}"/></a:solidFill></c:spPr>`;
  function chartXml(ch, sheetName) {
    const n = ch.cats.length;
    const ref = (col, r1, r2) => `${qsheet(sheetName)}!$${colName(col)}$${r1}:$${colName(col)}$${r2}`;
    const strRef = (col) => `<c:strRef><c:f>${ref(col, ch.r1, ch.r1 + n - 1)}</c:f><c:strCache><c:ptCount val="${n}"/>${ch.cats.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
    const numRef = (col, vals) => `<c:numRef><c:f>${ref(col, ch.r1, ch.r1 + n - 1)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${Number(v) || 0}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`;
    const series = ch.series || [{ name: ch.name || ch.title, col: ch.valCol, vals: ch.vals, color: ch.color || 'E3262C' }];
    const title = `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="mn-MN" sz="1200" b="1"><a:solidFill><a:srgbClr val="141824"/></a:solidFill><a:latin typeface="Calibri"/><a:cs typeface="Calibri"/></a:rPr><a:t>${esc(ch.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`;
    const dl = (pos, pct) => `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900, pct ? 'FFFFFF' : '3D4250', !!pct)}${pos ? `<c:dLblPos val="${pos}"/>` : ''}<c:showLegendKey val="0"/><c:showVal val="${pct ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${pct ? 1 : 0}"/><c:showBubbleSize val="0"/>${pct ? '<c:showLeaderLines val="0"/>' : ''}</c:dLbls>`;
    const gridLn = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E6E9EF"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>';
    const axLine = '<c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="C9CED8"/></a:solidFill></a:ln></c:spPr>';
    let plot = '', legend = '';
    if (ch.kind === 'pie' || ch.kind === 'doughnut') {
      const colors = ch.colors || [];
      const s = series[0];
      const dpts = ch.cats.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${colors[i % colors.length] || 'E3262C'}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join('');
      const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx>${dpts}${dl(null, true)}<c:cat>${strRef(ch.catCol)}</c:cat><c:val>${numRef(s.col, s.vals)}</c:val></c:ser>`;
      plot = ch.kind === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
        : `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`;
      legend = `<c:legend><c:legendPos val="r"/><c:overlay val="0"/>${txPr(1000, '3D4250')}</c:legend>`;
    } else if (ch.kind === 'line') {
      const sers = series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx><c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:marker><c:cat>${strRef(ch.catCol)}</c:cat><c:val>${numRef(s.col, s.vals)}</c:val><c:smooth val="0"/></c:ser>`).join('');
      plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/><c:axId val="500"/><c:axId val="600"/></c:lineChart>`
        + `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axLine}${txPr(900, '6B7280')}<c:crossAx val="600"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
        + `<c:valAx><c:axId val="600"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${gridLn}<c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900, '6B7280')}<c:crossAx val="500"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
      if (series.length > 1) legend = `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${txPr(1000, '3D4250')}</c:legend>`;
    } else {
      const hz = ch.kind === 'bar';
      const sers = series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx>${fill(s.color)}<c:invertIfNegative val="0"/>${dl('outEnd')}<c:cat>${strRef(ch.catCol)}</c:cat><c:val>${numRef(s.col, s.vals)}</c:val></c:ser>`).join('');
      plot = `<c:barChart><c:barDir val="${hz ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${sers}<c:gapWidth val="${hz ? 60 : 80}"/>${series.length > 1 ? '<c:overlap val="-10"/>' : ''}<c:axId val="500"/><c:axId val="600"/></c:barChart>`
        + `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="${hz ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${hz ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axLine}${txPr(900, '3D4250')}<c:crossAx val="600"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
        + `<c:valAx><c:axId val="600"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="${hz ? 1 : 0}"/><c:axPos val="${hz ? 'b' : 'l'}"/>${hz ? '' : gridLn}<c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900, '6B7280')}<c:crossAx val="500"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
      if (series.length > 1) legend = `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${txPr(1000, '3D4250')}</c:legend>`;
    }
    return `${XML}<c:chartSpace xmlns:c="${NS.c}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="E3E6EC"/></a:solidFill></a:ln></c:spPr>${txPr(1000, '3D4250')}</c:chartSpace>`;
  }

  function sheetXml(sh, si, hasDrawing) {
    const rows = new Map();
    (sh.cells || []).forEach(([r, c, v, s]) => { if (!rows.has(r)) rows.set(r, new Map()); rows.get(r).set(c, [v, s || 0]); });
    const maxR = Math.max(1, ...rows.keys()), maxC = Math.max(0, ...[...rows.values()].map((m) => Math.max(0, ...m.keys())));
    const heights = sh.heights || {};
    const rowNums = [...new Set([...rows.keys(), ...Object.keys(heights).map(Number)])].sort((a, b) => a - b);
    const data = rowNums.map((r) => {
      const cells = rows.get(r) || new Map();
      const cx = [...cells.keys()].sort((a, b) => a - b).map((c) => {
        const [v, s] = cells.get(c); const ref = `${colName(c)}${r}`, st = s ? ` s="${s}"` : '';
        if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
        if (v == null || v === '') return `<c r="${ref}"${st}/>`;
        return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }).join('');
      const ht = heights[r] ? ` ht="${heights[r]}" customHeight="1"` : '';
      return `<row r="${r}"${ht}>${cx}</row>`;
    }).join('');
    const cols = (sh.cols || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const pane = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : '';
    const filter = sh.filter ? `<autoFilter ref="${sh.filter}"/>` : '';
    const merges = (sh.merges || []).length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    return `${XML}<worksheet xmlns="${NS.s}" xmlns:r="${NS.r}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${colName(maxC)}${maxR}"/><sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ''}${sh.grid === false ? ' showGridLines="0"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${data}</sheetData>${filter}${merges}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sh.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${hasDrawing ? '<drawing r:id="rIdDr"/>' : ''}</worksheet>`;
  }

  function xlsx(book) {
    const files = [], ct = [], wbRels = [], sheetsXml = [], defined = [];
    let chartNo = 0;
    book.sheets.forEach((sh, i) => {
      const n = i + 1, name = String(sh.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
      sh.name = name;
      const charts = sh.charts || [];
      files.push({ name: `xl/worksheets/sheet${n}.xml`, data: sheetXml(sh, i, charts.length > 0) });
      ct.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${CTYPE('spreadsheetml.worksheet+xml')}"/>`);
      wbRels.push([`rId${n}`, REL('worksheet'), `worksheets/sheet${n}.xml`]);
      sheetsXml.push(`<sheet name="${esc(name)}" sheetId="${n}" r:id="rId${n}"/>`);
      if (sh.filter) defined.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(qsheet(name))}!${sh.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`);
      if (charts.length) {
        const anchors = [], drels = [];
        charts.forEach((ch, k) => {
          chartNo += 1;
          files.push({ name: `xl/charts/chart${chartNo}.xml`, data: chartXml(ch, name) });
          ct.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="${CTYPE('drawingml.chart+xml')}"/>`);
          drels.push([`rId${k + 1}`, REL('chart'), `../charts/chart${chartNo}.xml`]);
          const a = ch.anchor;
          anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${a.c}</xdr:col><xdr:colOff>${Math.round((a.dx || 0) * EMU)}</xdr:colOff><xdr:row>${a.r}</xdr:row><xdr:rowOff>${Math.round((a.dy || 0) * EMU)}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(a.w * EMU)}" cy="${Math.round(a.h * EMU)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${k + 2}" name="${esc(ch.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS.c}"><c:chart xmlns:c="${NS.c}" r:id="rId${k + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`);
        });
        files.push({ name: `xl/drawings/drawing${n}.xml`, data: `${XML}<xdr:wsDr xmlns:xdr="${NS.xdr}" xmlns:a="${NS.a}" xmlns:r="${NS.r}">${anchors.join('')}</xdr:wsDr>` });
        files.push({ name: `xl/drawings/_rels/drawing${n}.xml.rels`, data: rels(drels) });
        files.push({ name: `xl/worksheets/_rels/sheet${n}.xml.rels`, data: rels([['rIdDr', REL('drawing'), `../drawings/drawing${n}.xml`]]) });
        ct.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="${CTYPE('drawing+xml')}"/>`);
      }
    });
    const k = book.sheets.length;
    wbRels.push([`rId${k + 1}`, REL('styles'), 'styles.xml']);
    files.unshift(
      { name: '[Content_Types].xml', data: `${XML}<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CTYPE('spreadsheetml.sheet.main+xml')}"/><Override PartName="/xl/styles.xml" ContentType="${CTYPE('spreadsheetml.styles+xml')}"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${ct.join('')}</Types>` },
      { name: '_rels/.rels', data: rels([['rId1', REL('officeDocument'), 'xl/workbook.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml']]) },
      { name: 'docProps/core.xml', data: coreProps(book.title || 'Тайлан') },
      { name: 'xl/workbook.xml', data: `${XML}<workbook xmlns="${NS.s}" xmlns:r="${NS.r}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheetsXml.join('')}</sheets>${defined.length ? `<definedNames>${defined.join('')}</definedNames>` : ''}</workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', data: rels(wbRels) },
      { name: 'xl/styles.xml', data: STYLES },
    );
    return zip(files, CTYPE('spreadsheetml.sheet'));
  }

  function save(blob, filename) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  window.UBOoxml = { docx, xlsx, save, X, colName };
})();

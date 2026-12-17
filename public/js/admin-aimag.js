/*
 * admin-aimag.js — админ хуудасны «21 аймаг» таб: Excel оруулах (хөтөч дээр уншиж цэвэрлэнэ) + харагдац (aimag-view.js).
 * Excel-ийг xlsx-read.js уншиж, leaders-clean.js цэвэрлээд урьдчилан харуулна; «Хадгалах» дарвал /api/leaders-д хадгална.
 * window.UBAimag.mount()
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const st = { loaded: false, loading: false, view: null };

  function setMeta(d) {
    const m = d && d.meta;
    $('ag-meta').textContent = m ? `Сүүлд шинэчилсэн: ${stamp(m.t)} · ${m.by || ''}${m.file ? ` · ${m.file}` : ''} · ${int(m.rows)} ахлагч`
      : 'Бүртгэл оруулаагүй байна. «Excel оруулах» товчоор «SDS 1000 ахлагчийн нэгдсэн бүртгэл» файлаа сонгоно уу.';
  }

  function load(force) {
    if (st.loading || (st.loaded && !force)) return;
    st.loading = true;
    fetch('/api/leaders', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) })).then(({ status, d }) => {
      st.loading = false;
      if (status === 401) { location.assign('/admin-login?next=/admin%23aimag'); return; }
      if (status === 503) { $('ag-meta').textContent = 'Хадгалах сан (Upstash Redis) холбогдоогүй байна.'; return; }
      if (status !== 200) { $('ag-meta').textContent = 'Ачаалж чадсангүй. Дахин оролдоно уу.'; return; }
      st.loaded = true; setMeta(d); st.view.set(d);
    }).catch(() => { st.loading = false; $('ag-meta').textContent = 'Сервертэй холбогдож чадсангүй.'; });
  }

  function preview(file, parsed) {
    const box = $('ag-preview'); const { rows, stats } = parsed;
    const AIM = window.UBLeaders.AIMAGS;
    const cnt = new Map(); rows.forEach((r) => cnt.set(r.aimag || '?', (cnt.get(r.aimag || '?') || 0) + 1));
    const covered = AIM.filter((a) => a.name !== 'Улаанбаатар' && cnt.get(a.name)).length;
    box.replaceChildren(el('b', null, `«${file.name}» — ${int(rows.length)} ахлагч уншигдлаа`),
      el('p', null, `${covered}/21 аймаг, Улаанбаатар ${int(cnt.get('Улаанбаатар') || 0)} · хоосон мөр ${int(stats.empty)} · давхардсан регистр ${int(stats.dupes)} (хасав) · аймаг тодорхойгүй ${int(stats.noAimag)}`),
      el('p', 'ag-preview-note', 'Хадгалбал одоогийн бүртгэлийг бүрэн солино. Регистрийн дугаар серверт хадгалагдахгүй.'));
    const row = el('div', 'ag-preview-btns');
    const save = el('button', 'ub-mdlg-btn is-brand', 'Хадгалах'); save.type = 'button';
    const cancel = el('button', 'ub-mdlg-btn', 'Болих'); cancel.type = 'button';
    const msg = el('span', 'ann-msg');
    cancel.addEventListener('click', () => { box.hidden = true; });
    save.addEventListener('click', async () => {
      save.disabled = true; msg.textContent = 'Хадгалж байна…'; msg.className = 'ann-msg';
      try {
        const r = await fetch('/api/leaders', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'replace', rows, meta: { file: file.name, sheet: parsed.sheet, stats } }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error === 'storage_not_configured' ? 'Хадгалах сан холбогдоогүй байна.' : d.error === 'too_many' ? 'Мөр хэт олон байна (5000-аас их).' : 'Хадгалж чадсангүй.');
        box.hidden = true; st.view.reset(); load(true);
      } catch (e) { msg.textContent = e.message; msg.className = 'ann-msg is-err'; save.disabled = false; }
    });
    row.append(msg, cancel, save); box.append(row); box.hidden = false;
  }

  function mount() {
    if (!st.view) {
      st.view = window.UBAimagView.create($('ag-body'), { quality: true });
      $('ag-file').addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0]; e.target.value = '';
        if (!f) return;
        const box = $('ag-preview'); box.hidden = false; box.replaceChildren(el('p', null, `«${f.name}» уншиж байна…`));
        try {
          if (!('DecompressionStream' in window)) throw new Error('Энэ хөтөч Excel уншиж чадахгүй. Chrome, Edge, Safari-ийн шинэ хувилбарыг ашиглана уу.');
          if (f.size > 15 * 1024 * 1024) throw new Error('Файл хэт том байна (15 МБ-аас их).');
          const { sheet, rows } = await window.UBXlsxRead.read(await f.arrayBuffer());
          const parsed = window.UBLeaders.clean(rows); parsed.sheet = sheet;
          if (!parsed.rows.length) throw new Error('Файлаас ахлагч олдсонгүй. «Овог нэр», «Аймаг/нийслэл» гэсэн баганатай эсэхийг шалгана уу.');
          preview(f, parsed);
        } catch (err) { box.replaceChildren(el('p', 'ann-msg is-err', err && err.message && !/^[a-z_]+$/.test(err.message) ? err.message : 'Файлыг уншиж чадсангүй. .xlsx файл эсэхийг шалгана уу.')); }
      });
    }
    load(false);
  }

  window.UBAimag = { mount };
})();

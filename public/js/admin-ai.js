/*
 * admin-ai.js — админы AI туслах (баруун доод буланд товч → чат цонх). Сервер: /api/assistant.
 * Яриа sessionStorage-д хадгалагдана (таб хаахад арилна). Ctrl/⌘+J — нээх/хаах, Esc — хаах.
 */
(function () {
  'use strict';
  const KEY = 'ub.ai.v1';
  const TOOL_NAMES = { overview: 'Ерөнхий тойм', registrations: 'Бүртгэл', members: 'Гишүүд', find_people: 'Хүн хайх', attendance: 'Ирц', points: 'Оноо', surveys: 'Судалгаа', events: 'Арга хэмжээ' };
  const SUGGEST = ['Өнөөдрийн байдлын товч тойм', 'Энэ сард хэдэн хүн бүртгүүлсэн бэ? Өмнөх сартай харьцуул', 'Хамгийн идэвхтэй 10 хүн (оноогоор)', 'Аль дүүрэгт бүртгэл хамгийн бага байна?', 'Сүүлийн 30 хоногийн ирц арга хэмжээгээр', 'Нээлттэй судалгаануудын хариултын тоо'];
  const ERR = { not_configured: 'AI туслах тохируулаагүй байна.', rate_limited: 'Хэт олон асуулт асуулаа. Хэдэн минут хүлээгээд дахин оролдоно уу.', bad_key: 'API түлхүүр буруу байна (ANTHROPIC_API_KEY).', api_rate: 'AI үйлчилгээний хязгаарт хүрлээ. Түр хүлээгээд дахин оролдоно уу.', overloaded: 'AI үйлчилгээ түр ачаалалтай байна. Дахин оролдоно уу.', api_error: 'AI үйлчилгээтэй холбогдож чадсангүй.', forbidden: 'Танд AI туслах ашиглах эрх алга.' };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
  let msgs = [], busy = false, info = null, panel, list, ta, sendBtn;
  try { msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]').filter((m) => m && m.role && typeof m.content === 'string'); } catch (e) { msgs = []; }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch (e) { /* хувийн горим */ } };

  /* ---------- Аюулгүй жижиг markdown: эхлээд escape, дараа нь зөвхөн манай тэмдэглэгээ ---------- */
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  function md(text) {
    const lines = String(text).replace(/\r/g, '').split('\n'), out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        const row = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = row(l); i += 2; const body = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { body.push(row(lines[i])); i += 1; }
        const num = (c) => /^[-+]?[\d\s.,%]+$/.test(c);
        out.push(`<div class="ai-tw"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td${num(c) ? ' class="n"' : ''}>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }
      if (/^\s*[-*•]\s+/.test(l)) { const it = []; while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) { it.push(lines[i].replace(/^\s*[-*•]\s+/, '')); i += 1; } out.push(`<ul>${it.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`); continue; }
      if (/^\s*\d+[.)]\s+/.test(l)) { const it = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { it.push(lines[i].replace(/^\s*\d+[.)]\s+/, '')); i += 1; } out.push(`<ol>${it.map((x) => `<li>${inline(x)}</li>`).join('')}</ol>`); continue; }
      const h = /^(#{1,4})\s+(.*)$/.exec(l); if (h) { out.push(`<p class="ai-h">${inline(h[2])}</p>`); i += 1; continue; }
      if (!l.trim()) { i += 1; continue; }
      const para = [l]; i += 1;
      while (i < lines.length && lines[i].trim() && !/^\s*([-*•]|\d+[.)]|#{1,4}\s|\|)/.test(lines[i])) { para.push(lines[i]); i += 1; }
      out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    }
    return out.join('');
  }

  function bubble(m) {
    const li = el('li', `ai-msg is-${m.role}${m.err ? ' is-err' : ''}`);
    const b = el('div', 'ai-b');
    if (m.role === 'assistant' && !m.err) b.innerHTML = md(m.content); else b.textContent = m.content;
    li.append(b);
    if (m.tools && m.tools.length) { const t = el('p', 'ai-tools', `Ашигласан: ${[...new Set(m.tools)].map((x) => TOOL_NAMES[x] || x).join(', ')}`); li.append(t); }
    if (m.role === 'assistant' && !m.err) {
      const cp = el('button', 'ai-copy', 'Хуулах'); cp.type = 'button';
      cp.addEventListener('click', () => { if (navigator.clipboard) navigator.clipboard.writeText(m.content).then(() => { cp.textContent = 'Хуулагдлаа ✓'; setTimeout(() => { cp.textContent = 'Хуулах'; }, 1400); }); });
      li.append(cp);
    }
    return li;
  }
  function render() {
    list.replaceChildren();
    if (info && !info.enabled) {
      const e = el('li', 'ai-empty');
      e.append(el('p', 'ai-empty-h', 'AI туслах тохируулаагүй байна'), el('p', null, 'Эзэмшигч Vercel → Settings → Environment Variables хэсэгт ANTHROPIC_API_KEY (Anthropic-ийн API түлхүүр) нэмээд дахин deploy хийснээр ажиллана.'));
      list.append(e); ta.disabled = true; sendBtn.disabled = true; return;
    }
    if (!msgs.length) {
      const e = el('li', 'ai-empty');
      e.append(el('p', 'ai-empty-h', 'Сайн байна уу! Би танд системийн өгөгдлөөс мэдээлэл гаргаж өгнө.'),
        el('p', null, 'Бүртгэл, гишүүд, ирц, оноо, судалгаа, арга хэмжээний талаар асуугаарай. Би зөвхөн уншина — юу ч өөрчлөхгүй.'));
      const chips = el('div', 'ai-chips');
      SUGGEST.forEach((s) => { const c = el('button', 'ai-chip', s); c.type = 'button'; c.addEventListener('click', () => ask(s)); chips.append(c); });
      e.append(chips); list.append(e);
    }
    msgs.forEach((m) => list.append(bubble(m)));
    if (busy) { const w = el('li', 'ai-msg is-assistant is-wait'); const b = el('div', 'ai-b'); b.append(el('span', 'ai-dots'), document.createTextNode('Өгөгдөл шүүж байна…')); w.append(b); list.append(w); }
    list.scrollTop = list.scrollHeight;
  }

  async function ask(text) {
    const q = String(text || '').trim();
    if (!q || busy) return;
    msgs.push({ role: 'user', content: q.slice(0, 4000) }); save();
    busy = true; ta.value = ''; autosize(); sendBtn.disabled = true; render();
    try {
      const r = await fetch('/api/assistant', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: msgs.filter((m) => !m.err).map(({ role, content }) => ({ role, content })) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) msgs.push({ role: 'assistant', content: ERR[d.error] || 'Алдаа гарлаа. Дахин оролдоно уу.', err: true });
      else msgs.push({ role: 'assistant', content: d.text, tools: d.tools || [] });
    } catch (e) { msgs.push({ role: 'assistant', content: 'Сервертэй холбогдож чадсангүй.', err: true }); }
    busy = false; save(); render(); sendBtn.disabled = false; ta.focus();
  }
  function autosize() { ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; }

  function build() {
    const fab = el('button', 'ai-fab'); fab.type = 'button'; fab.setAttribute('aria-label', 'AI туслах нээх (Ctrl+J)'); fab.setAttribute('aria-expanded', 'false');
    fab.innerHTML = ICON; fab.append(el('span', null, 'AI туслах'));
    panel = el('aside', 'ai-panel'); panel.setAttribute('aria-label', 'AI туслах'); panel.hidden = true;
    const head = el('div', 'ai-head');
    const ic = el('span', 'ai-hic'); ic.innerHTML = ICON;
    const tx = el('div', 'ai-htx'); tx.append(el('b', null, 'AI туслах'), el('small', null, 'Системийн өгөгдлөөс хариулна · зөвхөн уншина'));
    const clr = el('button', 'ai-hbtn', 'Шинэ яриа'); clr.type = 'button';
    clr.addEventListener('click', () => { if (busy) return; msgs = []; save(); render(); ta.focus(); });
    const x = el('button', 'ai-hbtn ai-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Хаах');
    head.append(ic, tx, clr, x);
    list = el('ol', 'ai-list'); list.setAttribute('aria-live', 'polite');
    const form = el('form', 'ai-form');
    ta = el('textarea'); ta.rows = 1; ta.maxLength = 4000; ta.placeholder = 'Асуултаа бичнэ үү…'; ta.setAttribute('aria-label', 'Асуулт');
    sendBtn = el('button', 'ai-send'); sendBtn.type = 'submit'; sendBtn.setAttribute('aria-label', 'Илгээх');
    sendBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    const row = el('div', 'ai-row'); row.append(ta, sendBtn);
    form.append(row, el('p', 'ai-note', 'AI алдаа гаргаж болно — чухал тоог Тайлан хуудаснаас шалгаарай. Хувийн мэдээлэл (утас, РД) AI-д очихгүй.'));
    panel.append(head, list, form);
    document.body.append(fab, panel);
    const open = (v) => {
      panel.hidden = !v; fab.setAttribute('aria-expanded', String(v)); fab.classList.toggle('is-open', v);
      if (v) { render(); setTimeout(() => ta.focus(), 30); if (!info) fetch('/api/assistant', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { info = d; render(); }).catch(() => {}); }
      else fab.focus();
    };
    fab.addEventListener('click', () => open(panel.hidden));
    x.addEventListener('click', () => open(false));
    form.addEventListener('submit', (e) => { e.preventDefault(); ask(ta.value); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(ta.value); } });
    ta.addEventListener('input', autosize);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); open(panel.hidden); }
      else if (e.key === 'Escape' && !panel.hidden && !document.querySelector('dialog[open]')) open(false);
    });
  }
  // «Арга хэмжээ, ирц» эрхэд гишүүдийн өгөгдөл хаалттай тул туслах харагдахгүй
  const maybe = (s) => {
    const role = (s && s.admin && s.admin.role) || '';
    if (!s || !s.admin || role === 'events' || document.querySelector('.ai-fab')) return;
    build();
  };
  document.addEventListener('ub:role', (e) => maybe((e.detail && e.detail.session) || window.UBSession));
  if (window.UBSession) maybe(window.UBSession);
})();

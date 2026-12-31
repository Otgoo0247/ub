/*
 * /api/assistant — админы AI туслах (Anthropic Claude API, tool use).
 *   GET                          → { enabled, model, user } — ANTHROPIC_API_KEY тохируулсан эсэх
 *   POST {messages:[{role:'user'|'assistant', content:string}]} → { text, tools:[хэрэглэсэн хэрэгслийн нэр] }
 * Сервер хэрэгслүүдийг (api/_lib/assist-data.js) өөрөө ажиллуулж, эцсийн хариуг буцаана.
 * Claude руу зөвхөн НЭГТГЭСЭН тоо, нэр, байршил очно — утас, РД, Facebook, нууц үг очихгүй.
 * Тохиргоо (Vercel → Environment Variables):
 *   ANTHROPIC_API_KEY   — заавал
 *   ASSISTANT_MODEL     — заавал биш (анхдагч claude-sonnet-5-5)
 *   ANTHROPIC_BASE_URL  — заавал биш (туршилтад)
 */
const { send, readJson } = require('../_lib/session');
const G = require('../_lib/guard');
const { scopeOf, regionName } = require('../_lib/regions');
const { todayUB } = require('../_lib/ann');
const { TOOLS, run } = require('../_lib/assist-data');

const MODEL = () => process.env.ASSISTANT_MODEL || 'claude-sonnet-5-5';
const BASE = () => (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
const MAX_TURNS = 6, MAX_MSGS = 16, MAX_CHARS = 4000;

function system(req) {
  const sc = scopeOf(req), a = req.ubAdmin || {};
  return [
    'Чи SDS намын «Улаанбаатар — хүн ам, гишүүнчлэлийн дашбоард»-ын админ хэсгийн AI туслах. Монгол хэлээр, товч, тодорхой хариул.',
    `Өнөөдөр ${todayUB()} (Улаанбаатарын цаг). Хэрэглэгч: ${a.name || a.user || 'админ'} (${a.roleName || a.role || 'админ'})${sc ? `, зөвхөн «${regionName(sc)}» бүсийн өгөгдөл харна` : ''}.`,
    'Тоо, нэр, статистикийг ЗӨВХӨН хэрэгслээр (tools) авч хариул — таамаглаж, зохиож болохгүй. Хэрэгсэл хоосон буцаавал «мэдээлэл алга» гэж хэл.',
    'Хариултдаа гол тоог эхэнд нь хэл. Харьцуулалт, жагсаалт бол markdown хүснэгт эсвэл товч жагсаалт ашигла. Хувь, өсөлтийг тооцоолж болно.',
    'Утас, регистрийн дугаар, Facebook, нууц үг, нэвтрэх нэр зэрэг хувийн мэдээлэл системд байхгүй — асуувал админы холбогдох хуудсыг заа.',
    'Чи өгөгдлийг өөрчилж чадахгүй (зөвхөн унших). Засах, устгах, оноо өгөх, зарлал оруулах хүсэлтэд админы аль хуудсаар хийхийг товч заа: Гишүүнчлэл, Ирц бүртгэл, Зар мэдээлэл, Судалгаа, Оноо, Эрэмбэ, Тайлан, Тохиргоо.',
    'Улс төрийн үзэл бодол, сонгуулийн таамаглал гаргахгүй; өгөгдөл дээр тулгуурласан ажил хэргийн зөвлөмж өгч болно.',
  ].join('\n');
}

function cleanMessages(arr) {
  const msgs = (Array.isArray(arr) ? arr : []).slice(-MAX_MSGS)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  // дараалсан ижил үүргийн мессежийг нэгтгэнэ
  const out = [];
  msgs.forEach((m) => { const l = out[out.length - 1]; if (l && l.role === m.role) l.content += `\n\n${m.content}`; else out.push({ ...m }); });
  return out.length && out[out.length - 1].role === 'user' ? out : null;
}

async function claude(body) {
  const r = await fetch(`${BASE()}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((d.error && d.error.type) || `http_${r.status}`); e.status = r.status; throw e; }
  return d;
}

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return G.deny(req, res);
  const enabled = !!process.env.ANTHROPIC_API_KEY;
  if (req.method === 'GET') return send(res, 200, { enabled, model: enabled ? MODEL() : null });
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
  if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
  if (!enabled) return send(res, 503, { error: 'not_configured' });
  const who = (req.ubAdmin && req.ubAdmin.user) || 'admin';
  if (await G.limit(`assist:${who}`, 40, 600)) return send(res, 429, { error: 'rate_limited' });
  let b;
  try { b = await readJson(req, 96 * 1024); } catch (e) { return send(res, 400, { error: 'bad_json' }); }
  const messages = cleanMessages(b.messages);
  if (!messages) return send(res, 400, { error: 'messages' });
  const sc = scopeOf(req), used = [];
  const convo = messages.slice();
  try {
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      const d = await claude({ model: MODEL(), max_tokens: 1500, system: system(req), tools: TOOLS, messages: convo });
      const blocks = Array.isArray(d.content) ? d.content : [];
      const calls = blocks.filter((x) => x.type === 'tool_use');
      if (d.stop_reason !== 'tool_use' || !calls.length) {
        const text = blocks.filter((x) => x.type === 'text').map((x) => x.text).join('\n').trim();
        return send(res, 200, { text: text || 'Хариулт гаргаж чадсангүй. Асуултаа өөрөөр тавиад үзнэ үү.', tools: used });
      }
      convo.push({ role: 'assistant', content: blocks });
      const results = [];
      for (const c of calls) {
        used.push(c.name);
        let out;
        try { out = await run(c.name, c.input || {}, sc); } catch (e) { out = { error: 'tool_failed' }; }
        results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out).slice(0, 24000) });
      }
      convo.push({ role: 'user', content: results });
    }
    return send(res, 200, { text: 'Асуулт хэт олон алхам шаардлаа. Илүү тодорхой асуугаад үзнэ үү.', tools: used });
  } catch (e) {
    const st = e.status === 401 ? 'bad_key' : e.status === 429 ? 'api_rate' : e.status === 529 || e.status === 503 ? 'overloaded' : 'api_error';
    return send(res, 502, { error: st });
  }
};

/*
 * /api/settings — сайтын тохиргоо (зөвхөн админ). Одоогоор: Facebook группын холбоос.
 *   GET                                        → { fbUrl, fbText }
 *   POST {action:'set', fbUrl, fbText}         — хадгална (fbUrl хоосон бол устгана)
 *   POST {action:'att_loc', mode:'off'|'ask'|'require', geo?:{lat,lng,r}|null} — ирцийн байршлын горим, ерөнхий ирцийн газар
 *   POST {action:'photo_days', days}           — ирцийн зургийг хэдэн хоног хадгалах (0 = хугацаагүй, 30/60/90/180/365)
 * Гишүүдэд /api/me-ээр (урилгаар бүртгүүлэгчдийн /me хуудсанд) хүрнэ.
 */
const { send, readJson, sessionInfo } = require('../_lib/session');
const G = require('../_lib/guard');
const { storeConfigured, pipeline } = require('../_lib/store');
const { CFG_KEY, readGroup, cleanFbUrl, PHOTO_DAYS } = require('../_lib/settings');

module.exports = async function handler(req, res) {
  if (!(await G.adminUser(req))) return G.deny(req, res);
  if (!storeConfigured()) return send(res, 503, { error: 'storage_not_configured' });
  try {
    if (req.method === 'GET') {
      if (new URL(req.url, 'http://x').searchParams.get('audit') === '1') {
        const s = sessionInfo(req);
        const me = req.ubAdmin, all = await G.auditList(200);
        return send(res, 200, { items: me && me.role === 'region' ? all.filter((x) => x.u === me.user) : all, totp: G.totpEnabled(), session: s ? { iat: s.iat, exp: s.exp } : null, ip: G.ipOf(req) });
      }
      return send(res, 200, await readGroup());
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    if (!G.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json_only' });
    const b = await readJson(req);
    if (b.action === 'att_loc') {
      const { LOC_MODES, cleanGeo } = require('../_lib/geo');
      if (!LOC_MODES.includes(b.mode)) return send(res, 400, { error: 'mode' });
      const geo = b.geo ? cleanGeo(b.geo) : null;
      if (b.geo && !geo) return send(res, 400, { error: 'geo' });
      await pipeline([['HSET', CFG_KEY, 'locMode', b.mode, 'attGeo', JSON.stringify(geo)]]);
      await G.audit(req, 'settings_att_loc', `${b.mode}${geo ? ` · ${geo.lat}, ${geo.lng} (${geo.r} м)` : ''}`);
      return send(res, 200, { ok: true, locMode: b.mode, attGeo: geo });
    }
    if (b.action === 'photo_days') {
      const d = Number(b.days);
      if (!PHOTO_DAYS.includes(d)) return send(res, 400, { error: 'days' });
      await pipeline([['HSET', CFG_KEY, 'photoDays', String(d)]]);
      await G.audit(req, 'settings_photo_days', d ? `${d} хоног` : 'хугацаагүй');
      return send(res, 200, { ok: true, photoDays: d });
    }
    if (b.action !== 'set') return send(res, 400, { error: 'action' });
    const raw = String(b.fbUrl || '').trim();
    const text = String(b.fbText || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 200);
    if (!raw) { await pipeline([['HDEL', CFG_KEY, 'fbUrl', 'fbText']]); await G.audit(req, 'settings_fb', 'устгасан'); return send(res, 200, { ok: true, fbUrl: '', fbText: '' }); }
    const url = cleanFbUrl(raw);
    if (!url) return send(res, 400, { error: 'bad_url' });
    await pipeline([['HSET', CFG_KEY, 'fbUrl', url, 'fbText', text]]);
    await G.audit(req, 'settings_fb', url);
    return send(res, 200, { ok: true, fbUrl: url, fbText: text });
  } catch (e) { return send(res, 502, { error: 'store_error' }); }
};

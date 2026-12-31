/*
 * /api/admin — админы API-уудын нэг цэг (Vercel Hobby: нэг deploy-д 12 функц, middleware ч тоонд орно).
 * Хуучин хаягууд хэвээр: vercel.json-ийн rewrites нь /api/registrations, /api/members, /api/credentials,
 * /api/leaders, /api/settings, /api/tasks-ийг энд ?fn=<нэр>-ээр дамжуулна. Жинхэнэ код api/_fn/<нэр>.js-д
 * («_»-аар эхэлсэн хавтас функц болж тоологддоггүй). Эрхийн шалгалтыг тус бүрийн код өөрөө хийнэ (бүгд зөвхөн админ),
 * middleware.js нь эдгээр хаягийг мөн ADMIN_ONLY-д хаадаг.
 */
const { send } = require('./_lib/session');

const H = {
  registrations: require('./_fn/registrations'),
  members: require('./_fn/members'),
  credentials: require('./_fn/credentials'),
  leaders: require('./_fn/leaders'),
  settings: require('./_fn/settings'),
  tasks: require('./_fn/tasks'),
  admins: require('./_fn/admins'),
  backup: require('./_fn/backup'),
  points: require('./_fn/points'),
  assistant: require('./_fn/assistant'),
};

module.exports = async function handler(req, res) {
  const u = new URL(req.url, 'http://x');
  // Rewrite хийсний дараа req.url нь эх хаяг (/api/tasks) эсвэл зорих хаяг (/api/admin?fn=tasks) аль нь ч байж болно
  let fn = u.searchParams.get('fn');
  if (!fn) { const m = /^\/api\/([a-z]+)\/?$/.exec(u.pathname); fn = m ? m[1] : ''; }
  const h = Object.prototype.hasOwnProperty.call(H, fn) ? H[fn] : null;
  if (!h) return send(res, 404, { error: 'not_found' });
  return h(req, res);
};

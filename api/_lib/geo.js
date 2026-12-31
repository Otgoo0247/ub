/*
 * Ирцийн байршил (geofence).
 *   cleanGeo({lat,lng,r}) → {lat,lng,r} эсвэл null.  r — радиус метрээр (50 … 5000)
 *   distM(a, b) — хоёр цэгийн зай (метр, haversine)
 *   parseCoords("47.9184, 106.9177") — Google Maps-аас хуулсан координат
 *   LOC_MODES: off — байршил асуухгүй; ask — асууна, өгөхгүй байж болно; require — заавал
 */
const LOC_MODES = ['off', 'ask', 'require'];
const LOC_DEFAULT = 'ask';
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
function cleanGeo(g) {
  if (!g || typeof g !== 'object') return null;
  const lat = num(g.lat, -90, 90), lng = num(g.lng, -180, 180), r = num(g.r, 50, 5000);
  if (lat == null || lng == null) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, r: Math.round(r == null ? 200 : r) };
}
function parseCoords(s) {
  const m = /(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)/.exec(String(s || ''));
  return m ? cleanGeo({ lat: m[1], lng: m[2], r: 200 }) : null;
}
function distM(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
module.exports = { LOC_MODES, LOC_DEFAULT, cleanGeo, parseCoords, distM };

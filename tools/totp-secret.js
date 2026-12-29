#!/usr/bin/env node
/*
 * Админы 2 шатлалт нэвтрэлтийн (Google Authenticator, Microsoft Authenticator, Authy …) нууц түлхүүр үүсгэнэ.
 *   node tools/totp-secret.js
 * 1) Гарсан SECRET-ийг Vercel → Settings → Environment Variables → AUTH_TOTP_SECRET болгож нэмээд Redeploy хийнэ.
 * 2) Утасны Authenticator апп → «+» → «Түлхүүр оруулах» (Enter a setup key) → нэр: SDS админ, түлхүүр: SECRET, төрөл: цаг дээр суурилсан.
 *    (эсвэл otpauth:// холбоосыг QR болгож уншуулна — QR-ыг интернэтийн үйлчилгээгээр бүү үүсгэ.)
 * SECRET-ийг хэн нэгэнд бүү үзүүл, файлд бүү хадгал. Утсаа солиход шинээр үүсгэж Vercel-д сольно.
 */
const crypto = require('crypto');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const bytes = crypto.randomBytes(20);
let bits = '';
bytes.forEach((b) => { bits += b.toString(2).padStart(8, '0'); });
let secret = '';
for (let i = 0; i < bits.length; i += 5) secret += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
const label = encodeURIComponent(process.argv[2] || 'SDS админ');
console.log(`AUTH_TOTP_SECRET=${secret}`);
console.log(`otpauth://totp/${label}?secret=${secret}&issuer=SDS&algorithm=SHA1&digits=6&period=30`);

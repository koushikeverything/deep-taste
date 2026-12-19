// Writes the image fixtures for test/fixtures/web: photo.png (a smooth two-axis gradient, many colours),
// flat.png (two flat colours) and logo-N.svg (simple one-colour marks). Pure Node (zlib).
// photo.png is also served as photo.jpg by the media test (Chrome decodes by content, not extension).
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
const png = (W, H, px) => {
  const raw = Buffer.alloc((W * 3 + 1) * H)
  for (let y = 0; y < H; y++) { const o = y * (W * 3 + 1); raw[o] = 0; for (let x = 0; x < W; x++) raw.set(px(x, y), o + 1 + x * 3) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const dir = new URL('./img/', import.meta.url)
writeFileSync(new URL('photo.png', dir), png(160, 120, (x, y) => [x * 1.5, y * 2, 255 - x]))
writeFileSync(new URL('flat.png', dir), png(64, 64, (x) => (x < 32 ? [20, 20, 20] : [240, 240, 240])))
for (let i = 1; i <= 6; i++) writeFileSync(new URL(`logo-${i}.svg`, dir), `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="32" viewBox="0 0 120 32"><rect x="${i * 2}" y="4" width="24" height="24" rx="${i * 2}" fill="#111"/><rect x="34" y="12" width="${60 + i * 4}" height="8" fill="#111"/></svg>`)
writeFileSync(new URL('spot.svg', dir), `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150" viewBox="0 0 200 150"><circle cx="60" cy="70" r="40" fill="#f97316"/><rect x="90" y="40" width="80" height="60" rx="10" fill="#6366f1"/><path d="M10 140 L190 140" stroke="#0f172a" stroke-width="4"/></svg>`)

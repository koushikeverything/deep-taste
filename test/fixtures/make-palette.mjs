// Writes palette.png: 100×100, rows split 60 / 30 / 10 between three known colours. Pure Node (zlib).
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
const W = 100, H = 100
const bands = [[60, [0x0b, 0x0b, 0x0c]], [30, [0x3b, 0x82, 0xf6]], [10, [0xf5, 0xf5, 0xf4]]]
const raw = Buffer.alloc((W * 3 + 1) * H)
let y = 0
for (const [rows, rgb] of bands) for (let r = 0; r < rows; r++, y++) { const o = y * (W * 3 + 1); raw[o] = 0; for (let x = 0; x < W; x++) raw.set(rgb, o + 1 + x * 3) }
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2
writeFileSync(new URL('./palette.png', import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))

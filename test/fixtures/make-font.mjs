// F1 test helper: a minimal TrueType font, written here so no font file ships in the repo. Every
// printable ASCII character maps to one box glyph; the name table carries the given family.
// Only what Chrome's font sanitizer needs: cmap, glyf, head, hhea, hmtx, loca, maxp, name, OS/2, post.

/** @param {number} n */
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n & 0xffff); return b }
/** @param {number} n */
const i16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b }
/** @param {number} n */
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b }
const cat = (...b) => Buffer.concat(b)

/** @param {string} family @returns {Buffer} */
export function makeFont(family) {
  const head = cat(u32(0x00010000), u32(0x00010000), u32(0), u32(0x5f0f3cf5), u16(0x000b), u16(1000), Buffer.alloc(16), i16(0), i16(0), i16(550), i16(700), u16(0), u16(8), i16(2), i16(0), i16(0))
  const hhea = cat(u32(0x00010000), i16(800), i16(-200), i16(0), u16(600), i16(0), i16(0), i16(550), i16(1), i16(0), i16(0), Buffer.alloc(8), i16(0), u16(2))
  const maxp = cat(u32(0x00010000), u16(2), u16(4), u16(1), u16(0), u16(0), u16(2), Buffer.alloc(16))
  const hmtx = cat(u16(600), i16(0), u16(600), i16(50))
  const box = cat(i16(1), i16(50), i16(0), i16(550), i16(700), u16(3), u16(0), Buffer.from([1, 1, 1, 1]), i16(50), i16(0), i16(500), i16(0), i16(0), i16(700), i16(0), i16(-700))
  const glyf = box
  const loca = cat(u16(0), u16(0), u16(box.length / 2))
  // format 4: one segment 32..126 whose glyphIdArray maps every code to glyph 1, then the 0xFFFF end
  const ids = cat(...Array.from({ length: 95 }, () => u16(1)))
  const sub = cat(u16(4), u16(32 + ids.length), u16(0), u16(4), u16(4), u16(1), u16(0), u16(126), u16(0xffff), u16(0), u16(32), u16(0xffff), u16(0), u16(1), u16(4), u16(0), ids)
  const cmap = cat(u16(0), u16(1), u16(3), u16(1), u32(12), sub)
  const names = [[1, family], [2, 'Regular'], [3, family + ' Regular'], [4, family + ' Regular'], [6, family.replace(/\W/g, '') + '-Regular']]
  let off = 0
  const recs = [], strs = []
  for (const [id, s] of names) {
    const t = Buffer.from(String(s), 'utf16le').swap16()
    recs.push(cat(u16(3), u16(1), u16(0x409), u16(id), u16(t.length), u16(off)))
    strs.push(t)
    off += t.length
  }
  const name = cat(u16(0), u16(names.length), u16(6 + 12 * names.length), ...recs, ...strs)
  const os2 = cat(u16(4), i16(600), u16(400), u16(5), u16(0), i16(650), i16(700), i16(0), i16(140), i16(650), i16(700), i16(0), i16(480), i16(50), i16(250), i16(0), Buffer.alloc(10), u32(1), u32(0), u32(0), u32(0), Buffer.from('TSTE'), u16(0x40), u16(32), u16(126), i16(800), i16(-200), i16(0), u16(800), u16(200), u32(1), u32(0), i16(500), i16(700), u16(0), u16(32), u16(1))
  const post = cat(u32(0x00030000), u32(0), i16(-100), i16(50), u32(0), u32(0), u32(0), u32(0), u32(0))
  const tables = Object.entries({ 'OS/2': os2, cmap, glyf, head, hhea, hmtx, loca, maxp, name, post }).sort(([a], [b]) => (a < b ? -1 : 1))
  const n = tables.length
  const sum = (b) => { const p = cat(b, Buffer.alloc((4 - (b.length % 4)) % 4)); let s = 0; for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s }
  let at = 12 + 16 * n
  const dir = [], body = []
  for (const [tag, b] of tables) {
    dir.push(cat(Buffer.from(tag.padEnd(4, ' '), 'latin1'), u32(sum(b)), u32(at), u32(b.length)))
    const padded = cat(b, Buffer.alloc((4 - (b.length % 4)) % 4))
    body.push(padded)
    at += padded.length
  }
  return cat(u32(0x00010000), u16(n), u16(128), u16(3), u16(n * 16 - 128), ...dir, ...body)
}

// @ts-check
// Images measured inside Chrome: palette, labelled grid, zoomed crops, exact colours.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { evaluate, withPage } from './chrome.mjs'
import { CROP, GRID, GRIDIMAGE, PALETTE, PICK } from './page.mjs'

/** Runs code against an image decoded in the page; code sees img, and returns a value. @param {string} file @param {string} code */
export async function inImage(file, code) {
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' }[extname(file).toLowerCase()]
  if (!mime) throw new Error('Use a png, jpg, webp, gif or avif image.')
  const data = `data:${mime};base64,${readFileSync(file).toString('base64')}`
  return withPage(async (send) => evaluate(send, `(async () => { const img = new Image(); img.src = ${JSON.stringify(data)}; await img.decode(); ${code} })()`))
}

/** @param {string} file @param {string} url a data: URL */
const saveData = (file, url) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))

/** Grid lines in source pixels, labelled at the edges: read sizes and positions off the picture. @param {string} file @param {string} out */
export async function gridImage(file, out) {
  const r = await inImage(file, `${GRID}\nreturn (${GRIDIMAGE})(img)`)
  saveData(out, r.url)
  console.log(`${out}\n${r.w}×${r.h} px; a line every ${r.step} px, labelled in the image's own pixels${r.k < 1 ? ` (shown at ${Math.round(r.k * 100)}%)` : ''}.`)
}

/** @param {string} file @param {string} box x,y,w,h @param {string} out @param {number} zoom */
export async function crop(file, box, out, zoom) {
  const [x, y, w, h] = box.split(',').map(Number)
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) throw new Error('Give the region as x,y,w,h in the image’s pixels (read them off `grid`).')
  const r = await inImage(file, `${GRID}\nreturn (${CROP})(img, ${x}, ${y}, ${w}, ${h}, ${zoom})`)
  saveData(out, r.url)
  console.log(`${out}\n${w}×${h} px at ${Math.round(r.z * 10) / 10}×, nearest-neighbour; a line every ${r.step} px, labelled in the image's own pixels.`)
}

/** @param {string} file @param {string[]} points x,y strings */
export async function pick(file, points) {
  const pts = points.map((p) => p.split(',').map(Number))
  if (!pts.length || pts.some((p) => p.length !== 2 || !p.every(Number.isFinite))) throw new Error('Give points as x,y in the image’s pixels.')
  const r = await inImage(file, `return (${PICK})(img, ${JSON.stringify(pts)})`)
  console.log(r.join('\n'))
}

/** Palette with shares → palette.json, then grid.png. @param {string} file @param {string} out folder */
export async function image(file, out) {
  mkdirSync(out, { recursive: true })
  const result = await inImage(file, `return (${PALETTE})(img)`)
  writeFileSync(join(out, 'palette.json'), JSON.stringify(result, null, 2))
  console.log(`${file} · ${result.size[0]}×${result.size[1]} · ${result.light}% light, ${result.dark}% dark pixels`)
  console.log('hex       share  lum  sat')
  for (const p of result.palette) console.log(`${p.hex}  ${String(p.share).padStart(5)}%  ${String(p.lum).padStart(3)}  ${String(p.sat).padStart(3)}`)
  console.log('')
  await gridImage(file, join(out, 'grid.png'))
}

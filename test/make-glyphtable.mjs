// Makes skills/deep-taste/lib/glyphtable.json: how common Lucide figures are drawn (page/icons.js's look), for `M icons` to
// choose, among figures that mean the same, the one drawn most like the site's, and to size it. Run by hand, not by the tests:
//   node test/make-glyphtable.mjs <a folder for the downloaded files>
// Fetches the pinned lucide-static files from jsDelivr only (lib/glyphs.mjs's bounds).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { SKILL } from './helpers.mjs'

const LIST = `shopping-bag handbag shopping-cart shopping-basket user user-round circle-user circle-user-round heart star bookmark search menu text-align-justify equal text-align-start x plus minus check chevron-right chevron-left chevron-down chevron-up arrow-right arrow-left arrow-down arrow-up arrow-up-right arrow-down-right mail mail-open phone smartphone map-pin globe earth languages message-circle message-square message-circle-more message-circle-question-mark circle-question-mark info settings sliders-horizontal sliders-vertical list-filter funnel calendar clock gift truck package lock shield play circle-play pause volume-2 volume-x image camera video download upload share share-2 external-link link copy trash pencil house building store tag tags credit-card leaf sun moon cloud zap sparkles bell eye eye-off file file-text folder grid-2x2 grid-3x3 layout-grid list ellipsis ellipsis-vertical circle-plus circle-x circle-check refresh-cw rotate-ccw log-in log-out users quote award thumbs-up headphones mic wifi monitor laptop code terminal git-branch database cpu bot circle square briefcase book book-open newspaper graduation-cap plane car coffee utensils recycle ruler shirt percent badge-check circle-dollar-sign wallet chart-line chart-column move-right maximize expand`.split(' ')
const dir = resolve(process.argv[2] ?? '')
if (!process.argv[2] || !existsSync(dir)) {
  console.log('make-glyphtable: give an existing folder for the downloaded files.') // exit 0: `node --test test/` may load this file
  process.exit(0)
}
const { FILLS, VERSIONS, cleanSvg, getIcon, iconBases } = await import(join(SKILL, 'lib', 'glyphs.mjs'))
const { ICONS } = await import(join(SKILL, 'lib', 'page.mjs')).then((p) => ({ ICONS: p.ICONS ?? p.load('icons') }))
const { evaluate, viewport, withPage } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const b = iconBases()
const one = async (name) => {
  const f = join(dir, `lucide-${VERSIONS.lucide}-${name}.svg`)
  if (!existsSync(f)) {
    const r = await getIcon(`${b.lucide}icons/${name}.svg`, b)
    if (r.status !== 200) return console.log(`left out: ${name} (${r.status})`)
    writeFileSync(f, r.body)
  }
  return { name, svg: cleanSvg(readFileSync(f, 'utf8'), { current: true, width: 24, height: 24 }) }
}
const got = []
for (let i = 0; i < LIST.length; i += 8) got.push(...(await Promise.all(LIST.slice(i, i + 8).map(one))).filter(Boolean))
const table = {}
await withPage(async (send) => {
  await viewport(send, 1440, 900)
  for (const solid of [false, true]) for (let i = 0; i < got.length; i += 30) {
    const some = got.slice(i, i + 30).filter((g) => !solid || FILLS.has(g.name))
    if (!some.length) continue
    const html = some.map((g) => (solid ? g.svg.replace(' fill="none"', ' fill="currentColor"') : g.svg)).map((s) => `<p>${s}</p>`).join('')
    await evaluate(send, `document.body.innerHTML = ${JSON.stringify(html)}; 1`)
    const r = await evaluate(send, ICONS)
    const at = await evaluate(send, "[...document.querySelectorAll('svg')].map((s) => { const b = s.getBBox(); return [b.x, b.y, b.x + b.width, b.y + b.height].map((v) => Math.round(v * 100) / 100) })")
    const looks = r.items ?? r.icons
    if (looks.length !== some.length) throw new Error(`${looks.length} icons read of ${some.length}`)
    some.forEach((g, k) => { const l = looks[k].look; if (l?.grid) (table[g.name] ??= {})[solid ? 'solid' : 'line'] = solid ? l.grid : { fill: l.fill, grid: l.grid, at: at[k] } })
  }
})
writeFileSync(join(SKILL, 'lib', 'glyphtable.json'), '{\n' + Object.entries(table).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n')
console.log(`${Object.keys(table).length} figures, ${readFileSync(join(SKILL, 'lib', 'glyphtable.json')).length} bytes`)

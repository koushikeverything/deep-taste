// Makes skills/deep-taste/lib/facetable.json: the shape (page/faces.js) of open-licence families at regular and
// bold, for `M fonts` to choose a substitute by. Run by hand when the list changes, not by the tests:
//   node test/make-facetable.mjs <a folder for the downloaded files>
// Fetches from Fontsource only (lib/fonts.mjs's bounds); the font files stay in that folder.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { SKILL } from './helpers.mjs'
import { serve } from './server.mjs'

const LIST = `Inter|Inter Tight|DM Sans|Manrope|Montserrat|Nunito Sans|Jost|Space Grotesk|Figtree|Outfit|Plus Jakarta Sans|Work Sans|Poppins|Roboto|Open Sans|Lato|Source Sans 3|IBM Plex Sans|Public Sans|Libre Franklin|Hanken Grotesk|Instrument Sans|Schibsted Grotesk|Bricolage Grotesque|Kumbh Sans|Albert Sans|Urbanist|Sora|Lexend|Archivo|Geist|Mona Sans|Red Hat Display|Be Vietnam Pro|Karla|Rubik|Barlow|Oswald|Bebas Neue|Anton|Syne|Source Serif 4|Playfair Display|Merriweather|Lora|Newsreader|Fraunces|Libre Baskerville|Crimson Pro|EB Garamond|Cormorant Garamond|Libre Caslon Text|DM Serif Display|Instrument Serif|Besley|Bitter|Roboto Slab|Literata|Spectral|PT Serif|Bodoni Moda|JetBrains Mono|IBM Plex Mono|Geist Mono|Space Mono|DM Mono|Fragment Mono|Roboto Mono|Source Code Pro|Fira Code|Commissioner|Mulish|Nunito|Quicksand|Raleway|Cabin|Hind|Heebo|Assistant|Noto Sans|Fira Sans|PT Sans|Ubuntu|Oxygen|Overpass|Encode Sans|Exo 2|Titillium Web|Asap|Catamaran|Red Hat Text|Atkinson Hyperlegible|Alegreya Sans|Gantari|Onest|Golos Text|Wix Madefor Text|Reddit Sans|Host Grotesk|Funnel Sans|Afacad|Radio Canada|Anek Latin|Familjen Grotesk|Darker Grotesque|Epilogue|Questrial|Didact Gothic|Barlow Condensed|Barlow Semi Condensed|Roboto Condensed|Archivo Narrow|League Spartan|League Gothic|Unbounded|Dela Gothic One|Alegreya|Cardo|Gelasio|Domine|Zilla Slab|Noto Serif|IBM Plex Serif|Young Serif|Gupter|Rufina|Playfair|Hedvig Letters Serif|Brygada 1918|Petrona|Faustina|Aleo|Arvo|Rokkitt|Inknut Antiqua|Cormorant|Bitter|Marcellus|Cinzel|Prata|Gilda Display|Libre Bodoni|Abril Fatface|Inconsolata|Azeret Mono|Red Hat Mono|Martian Mono|Commit Mono|Sometype Mono`.split('|')
const dir = resolve(process.argv[2] ?? '')
if (!process.argv[2] || !existsSync(dir)) {
  console.log('make-facetable: give an existing folder for the downloaded files.') // exit 0: `node --test test/` may load this file
  process.exit(0)
}
const { bases, fontId, get, openLicence } = await import(join(SKILL, 'lib', 'fonts.mjs'))
const { FACES } = await import(join(SKILL, 'lib', 'page.mjs'))
const { evaluate, go, viewport, withPage } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const b = bases()
const one = async (name) => {
  const id = fontId(name)
  const meta = JSON.parse((await get(`${b.api}v1/fonts/${id}`, b)).body.toString('utf8'))
  if (!openLicence(meta.license)) throw new Error(`${name}: licence ${meta.license}`)
  const bold = meta.weights.includes(700) || meta.weights.includes(600)
  const faces = []
  for (const w of meta.variable ? [0] : bold ? [400, meta.weights.includes(700) ? 700 : 600] : [400]) {
    const file = `${id}-${w || 'wght'}.woff2`
    if (!existsSync(join(dir, file))) {
      const r = await get(w ? meta.variants[w].normal.latin.url.woff2 : `${b.cdn}fonts/${id}:vf@${meta.npmVersion}/latin-wght-normal.woff2`, b)
      if (r.status !== 200) throw new Error(`${file} answered ${r.status}`)
      writeFileSync(join(dir, file), r.body)
    }
    faces.push(`@font-face{font-family:"${name}";src:url(${file});font-weight:${w || `${Math.min(...meta.weights)} ${Math.max(...meta.weights)}`}}`)
  }
  return { name, faces, weights: bold ? [400, 700] : [400], has: meta.weights }
}
const all = []
const names = [...new Set(LIST)]
for (let i = 0; i < names.length; i += 8) all.push(...(await Promise.all(names.slice(i, i + 8).map((n) => one(n).catch((e) => console.log(`left out: ${n} (${e.message})`))))).filter(Boolean))
const server = await serve({ root: dir })
const table = {}
await withPage(async (send, events) => {
  await viewport(send, 1440, 900)
  for (const f of all) for (const w of f.weights) {
    writeFileSync(join(dir, 'face.html'), `<!doctype html><title>f</title><style>${f.faces.join('')}p{font:${w} 20px "${f.name}"}</style><p>Hamburg`)
    await go(send, events, server.url + '/face.html')
    await evaluate(send, 'document.fonts.ready.then(() => 1)')
    const [r] = await evaluate(send, FACES)
    if (r?.family !== f.name || r.weight !== w) throw new Error(`${f.name} ${w} was not measured`)
    const { form, ...m } = r.m // the proportions of the regular cut stand for the family
    ;(table[f.name] ??= {})[w] = w === 400 ? r.m : m
  }
})
for (const f of all) table[f.name].wght = f.has // the weights its file really has
await server.close()
writeFileSync(join(SKILL, 'lib', 'facetable.json'), '{\n' + Object.entries(table).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n')
console.log(`${Object.keys(table).length} families, ${readFileSync(join(SKILL, 'lib', 'facetable.json')).length} bytes`)

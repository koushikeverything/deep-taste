// @ts-check
// The gate on a built canvas, and single screenshots of a page or file.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { blueprintItems, blueprintMarkdown, blueprintPages, elementChecks, openingChecks } from './blueprint.mjs'
import { landedBar, urlBar } from './robots.mjs'
import { siteNameInPieces, audit, canvasChecks, copiedPhrases, copyGramsOf, drawnAs, leaks, loadDigest, loadSite, siteChecks, swappedWeights } from './audit.mjs'
import { evaluate, go, screenshot, sleep, viewport, withPage } from './chrome.mjs'
import { isSystemFont } from './fonts.mjs'
import { loadPatterns, motionChecks, unrecordedChecks } from './motion-check.mjs'
import { CHECK } from './page.mjs'
import { readTasteVars } from './tokens.mjs'

/** @param {string} target a URL, or a file path with an optional ?query @param {string} out png @param {number} w @param {number} h @param {boolean} full */
export async function shot(target, out, w, h, full) {
  let url = target
  if (!/^[a-z]+:\/\//i.test(target)) {
    const [path, query] = target.split('?')
    url = pathToFileURL(resolve(path)).href + (query ? '?' + query : '')
  }
  const barred = await urlBar(url)
  if (barred) throw new Error(barred)
  await withPage(async (send, events, errors) => {
    await viewport(send, w, h, false, 2)
    await go(send, events, url)
    const landed = await landedBar(url, await evaluate(send, 'location.href'))
    if (landed) throw new Error(`The address led to another page. ${landed}`)
    await sleep(1500)
    if (full) {
      const size = await evaluate(send, `({ w: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), h: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, document.body.firstElementChild?.getBoundingClientRect().height || 0) })`)
      await screenshot(send, out, { x: 0, y: 0, width: Math.min(size.w, 4000), height: Math.min(size.h, 8000) })
    } else await screenshot(send, out)
    console.log(out + (errors.length ? '\nConsole errors and warnings:\n' + errors.join('\n') : '\nNo console errors.'))
  })
}

/** A path as the user would type it: relative inside the working folder, absolute outside it. @param {string} p */
const show = (p) => { const r = relative(process.cwd(), p); return !r ? '.' : r.startsWith('..') ? p : r }

/**
 * Which app digest to hold the canvas to: <run>/app-digest.json with --run, else one beside the
 * canvas, else none (and a line saying how to turn the audit on).
 * @param {string} file index.html @param {string} [run] the walk's run folder
 * @returns {{ path: string | null, note: string }}
 */
export function findDigest(file, run) {
  if (run) {
    const p = existsSync(run) && statSync(run).isFile() ? run : join(run, 'app-digest.json')
    if (!existsSync(p)) throw new Error(`No app-digest.json in ${show(run)}. Run \`node explore.mjs merge ${show(run)}\` first, or leave out --run to check the canvas alone.`)
    return { path: p, note: '' }
  }
  const beside = join(dirname(resolve(file)), 'app-digest.json')
  if (existsSync(beside)) return { path: beside, note: '' }
  return { path: null, note: 'Measured audit skipped: no app-digest.json beside the canvas. For a whole product, add --run <R> (the walk’s run folder) to hold the canvas to the app digest.' }
}

/**
 * T6: what the walk read from the user's account: element labels (every snap's elements.json and the
 * digest's shell), the type samples and screen titles (P2-6), and the snapped URLs (snaps.jsonl). Missing or broken files count as empty.
 * docs.json's article titles and sections are the product's public words.
 * @param {string} run the run folder @returns {{ labels: string[], urls: string[], publicWords: string[] }}
 */
export function accountStrings(run) {
  const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return null } }
  const labels = []
  const snaps = join(run, 'snaps')
  if (existsSync(snaps)) for (const d of readdirSync(snaps)) { const els = read(join(snaps, d, 'elements.json')); if (Array.isArray(els)) for (const e of els) if (e && typeof e.label === 'string') labels.push(e.label) }
  const app = read(join(run, 'app-digest.json'))
  if (Array.isArray(app?.shell)) for (const s of app.shell) if (s && typeof s.label === 'string') labels.push(s.label)
  // P2-6: the text samples the digests kept for each type style (headings, names, rows the user wrote)
  // and the screens' titles are the account's words too
  const samples = (d) => [d?.type, d?.themes?.light?.type, d?.themes?.dark?.type].flatMap((rows) => (Array.isArray(rows) ? rows : [])).map((r) => r?.sample).filter((x) => typeof x === 'string')
  labels.push(...samples(app))
  if (Array.isArray(app?.screens)) for (const s of app.screens) if (typeof s?.title === 'string') labels.push(s.title)
  if (existsSync(snaps)) for (const d of readdirSync(snaps)) labels.push(...samples(read(join(snaps, d, 'digest.json'))))
  const urls = []
  const jl = join(run, 'snaps.jsonl')
  if (existsSync(jl)) for (const line of readFileSync(jl, 'utf8').split('\n')) { try { const o = JSON.parse(line); if (typeof o?.url === 'string') urls.push(o.url); if (typeof o?.title === 'string') labels.push(o.title) } catch {} }
  const docs = read(join(run, 'docs.json'))
  const publicWords = Array.isArray(docs?.articles) ? docs.articles.flatMap((a) => [a?.title, a?.section].filter((x) => typeof x === 'string')) : []
  return { labels, urls, publicWords }
}

/**
 * Was every snap taken in a website run (signed in nowhere)? snap writes it; a product run's --widths snap has
 * a sweep too, and its labels are the account's.
 * @param {string} run
 */
function publicRun(run) {
  const f = join(run, 'snaps.jsonl')
  if (!existsSync(f)) return false
  const rows = readFileSync(f, 'utf8').split('\n').filter(Boolean)
  return rows.length > 0 && rows.every((l) => { try { return JSON.parse(l).site === true } catch { return false } })
}

/**
 * W7: every snap's sweep.json copy grams (salted hashes of the site's body text), for copiedPhrases.
 * @param {string} run the run folder @returns {{ salt: string, grams: string[] }[]}
 */
export function runCopyGrams(run) {
  const snaps = join(run, 'snaps')
  if (!existsSync(snaps)) return []
  return readdirSync(snaps).map((d) => copyGramsOf(readJson(join(snaps, d, 'sweep.json')))).filter((x) => x !== null)
}

/** @param {string} f JSON, or null when missing or broken */
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return null } }

/**
 * R-03 / R-07a: the sizes page/check.js holds each [data-region=<name>] to: per region name its
 * measured box size (the light table, else the dark), the header tab bar as "tabbar", and the header
 * nav row as "navbar" (height only, w 0).
 * 1.3.1 L-4: per layout: { L1: { header: { w, h }, …, container: { w, h: 0 } }, L2: … }; a
 * [data-region] passes when it matches its name in any layout, or in the one an ancestor's
 * data-layout="L<n>" names. The container is held by its width only. An older digest (no layouts)
 * is one layout, L1, from its regions and bars.
 * @param {Pick<import('./audit.mjs').Digest, 'regions' | 'bars'> & { layouts?: import('./audit.mjs').Layout[] }} d
 * @returns {Record<string, Record<string, { w: number, h: number }>>}
 */
export function measuredSizes(d) {
  const n = (v) => (Number.isFinite(+v) ? Math.round(+v) : 0)
  /** @param {any[]} regions @param {any[]} bars @param {any} [container] */
  const sizes = (regions, bars, container) => {
    /** @type {Record<string, { w: number, h: number }>} */
    const out = {}
    for (const r of regions) if (/^[a-z]+$/.test(String(r.name)) && Array.isArray(r.box) && !out[r.name]) out[r.name] = { w: n(r.box[2]), h: n(r.box[3]) }
    const tab = bars.find((b) => b.kind === 'tablist' && b.in === 'header') ?? bars.find((b) => b.kind === 'tablist')
    if (tab) out.tabbar = { w: n(tab.width), h: n(tab.height) }
    // check DX-P3: a nav row under Bars, held by its height only (its width follows its items)
    const nav = bars.find((b) => b.kind === 'nav' && b.in === 'header') ?? bars.find((b) => b.kind === 'nav')
    if (nav) out.navbar = { w: 0, h: n(nav.height) }
    if (container && Array.isArray(container.box)) out.container = { w: n(container.box[2]), h: 0 }
    return out
  }
  if (d.layouts?.length) return Object.fromEntries(d.layouts.map((l) => [l.id, sizes(l.regions, l.bars, l.container)]))
  const one = sizes(d.regions.light.length ? d.regions.light : d.regions.dark, d.bars.light.length ? d.bars.light : d.bars.dark)
  return Object.keys(one).length ? { L1: one } : {}
}

/**
 * loop 4 U9 (R-12, A-07): the six-width pass held to the site digest. passes: page/check.js's site pass at each
 * width ({ width, pieces: [{ id, sections, roles, pages }] }). Problems: a [data-section] whose content width
 * is more than 2px off its type's at some width (where the digest gives one), a [data-text-role] more than
 * 1px off its role's measured size at some width, a section drawn in the other theme from its type's.
 * Warnings: data-section, data-page-type and data-text-role values the digest does not have. Pure.
 * @param {{ width: number, pieces: { id: string, sections: { type: string, contentWidth: number, marked: boolean, theme: string | null }[], roles: { role: string, size: number }[], pages: string[] }[] }[]} passes
 * redrawn: coverage.md's `section <digest type> · drawn as <type>: <why>` lines (drawnAs), drawn type → digest type.
 * @param {import('./audit.mjs').Site} site @param {Map<string, string>} [redrawn] @returns {{ problems: string[], warnings: string[] }}
 */
export function siteWidthChecks(passes, site, redrawn = new Map()) {
  const problems = [], warnings = []
  const types = new Map(site.sections.map((t) => [t.type, t]))
  // a `drawn as` line in coverage.md: the piece drawn as <type> is held to the digest type's widths and theme
  for (const [drawn, from] of redrawn) { const t = types.get(from); if (t) types.set(drawn, t) }
  const pageTypes = new Set(site.pageTypes)
  const roles = Object.keys(site.fluid)
  const list = (/** @type {Iterable<string>} */ xs) => [...xs].slice(0, 12).join(', ') || 'none'
  /** @type {Map<string, string[]>} */
  const off = new Map()
  const note = (/** @type {string} */ key, /** @type {string} */ what) => off.set(key, [...(off.get(key) ?? []), what])
  const unknown = new Set(), themed = new Set()
  /** @type {Map<string, any>} */
  const rowOf = new Map()
  for (const p of passes) {
    const w = p.width
    for (const it of p.pieces) {
      for (const [at, sec] of it.sections.entries()) {
        const t = types.get(sec.type)
        if (!t) { unknown.add(`${it.id}: unknown data-section "${sec.type}": use one of the digest's section types (${list(site.sections.map((x) => x.type))}).`); continue }
        // 1.4.2: held to one measured section of the type, the one it comes nearest to over all the widths
        const key0 = `${it.id}|${at}|${sec.type}`
        if (!rowOf.has(key0)) {
          const drawn = passes.map((q) => [q.width, q.pieces.find((x) => x.id === it.id)?.sections[at]?.contentWidth])
          const miss = (/** @type {Record<string, number>} */ r) => {
            // how far off it is, on average, where both are known: a row nearly met is nearer than one met once
            const gaps = drawn.filter(([v, c]) => c !== undefined && r[/** @type {number} */ (v)] !== undefined).map(([v, c]) => { const d = Math.abs(/** @type {number} */ (c) - r[/** @type {number} */ (v)]); return d > 2 ? d : 0 })
            return gaps.length ? gaps.reduce((x, y) => x + y, 0) / gaps.length : Infinity
          }
          rowOf.set(key0, (t.widthRows ?? []).reduce((/** @type {any} */ a, r) => (!a || miss(r) < miss(a) ? r : a), null))
        }
        const row = rowOf.get(key0)
        const want = row ? row[w] : t.contentWidths[w] ?? (w === 1440 ? t.contentWidth : null)
        if (want !== null && want !== undefined && Math.abs(sec.contentWidth - want) > 2) note(`${it.id}|section|${sec.type}|${sec.marked}`, `${sec.contentWidth} at ${w}, measured ${want}`)
        const tally = Object.entries(t.theme).sort((a, b) => b[1] - a[1])
        const main = tally.length && (tally.length === 1 || tally[0][1] > tally[1][1]) ? tally[0][0] : null
        const key = `${it.id}|${sec.type}`
        // 1.5.1: a type that is seen both ways on the site may be drawn either way
        if (main && sec.theme && sec.theme !== main && !(t.theme[sec.theme] > 0) && !themed.has(key)) { themed.add(key); problems.push(`${it.id}: [data-section=${sec.type}] is drawn ${sec.theme}, but the site's ${t.type} sections are ${main} (${tally.map(([k, v]) => `${k} ${v}`).join(', ')}): paint it on the ${main} ground the digest gives.`) }
      }
      for (const r of it.roles) {
        const f = site.fluid[r.role]
        if (!f) { unknown.add(`${it.id}: unknown data-text-role "${r.role}": use one of the digest's fluid roles (${list(roles)}).`); continue }
        const want = f.sizes[w]
        if (want !== undefined && Math.abs(r.size - want) > 1) note(`${it.id}|role|${r.role}`, `${r.size}px at ${w}, measured ${want}`)
      }
      for (const pt of it.pages) if (!pageTypes.has(pt)) unknown.add(`${it.id}: unknown data-page-type "${pt}": use one of the digest's page types (${list(pageTypes)}).`)
    }
  }
  for (const [key, whats] of off) {
    const [id, kind, name, marked] = key.split('|')
    if (kind === 'section') problems.push(`${id}: [data-section=${name}] content is ${whats.join('; ')}${marked === 'false' ? ' (no [data-content] column: the section\'s own width less its padding)' : ''}: draw the content column at the measured width, ±2px, and mark it data-content.`)
    else problems.push(`${id}: [data-text-role=${name}] is ${whats.join('; ')}: size it with --taste-text-${name} (the digest's fit), ±1px at every width.`)
  }
  warnings.push(...unknown)
  return { problems, warnings }
}

/** waits for what is on its way in and will end soon, in the page and in its shadow roots; loops are left alone */
const ENTERED = `(async () => {
  const roots = [document]; for (const r of roots) for (const e of r.querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot)
  const on = [...new Set(roots.flatMap((r) => r.getAnimations()))].filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime < 8000)
  await Promise.race([Promise.all(on.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 5000))])
  return on.length
})()`

/** The gate before a canvas is done: prints problems (exit 1) and warnings, then shoots every piece alone. @param {string} file index.html @param {string} out folder @param {{ run?: string }} [opts] */
export async function check(file, out, opts = {}) {
  const found = findDigest(file, opts.run)
  const digest = found.path ? loadDigest(found.path) : null
  // loop 4 U9: a website run's digest carries a site key; a product digest has none, and nothing below changes for it
  const site = found.path ? loadSite(found.path) : null
  mkdirSync(out, { recursive: true })
  const url = pathToFileURL(resolve(file)).href
  let failed = false
  await withPage(async (send, events, errors) => {
    await viewport(send, 1440, 900)
    await go(send, events, url + '?check')
    // R-03 / R-07a (loop 3 U7): the measured regions and bars, for page/check.js to hold [data-region] to
    if (digest) await evaluate(send, `window.__deepTasteMeasured = ${JSON.stringify(measuredSizes(digest))}`)
    if (site) await evaluate(send, 'window.__deepTasteSite = true')
    const r = await evaluate(send, CHECK)
    const shots = []
    for (const it of r.items) {
      await viewport(send, Math.max(it.w, 320), 900, false, 2)
      await go(send, events, `${url}?solo=${encodeURIComponent(it.id)}`)
      await sleep(900)
      // 1.5.1: an entrance that starts late is let finish (5 s at most), so that the shot shows the piece whole
      await evaluate(send, ENTERED).catch(() => {})
      let box = await evaluate(send, `(() => { const r = document.querySelector('.tc-frame').getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) } })()`)
      if (box.height > 900) {
        // a tall item gets a viewport as tall as itself, so nothing is cut at the fold
        await viewport(send, Math.max(it.w, 320), box.height, false, 2)
        await sleep(300)
        box = await evaluate(send, `(() => { const r = document.querySelector('.tc-frame').getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) } })()`)
      }
      // 1.4.4: a piece hidden at its own width has nothing to shoot; it is named, and the rest are still checked
      if (!(box.width > 0 && box.height > 0)) { r.problems.push(`${it.id}: nothing to see at its own width (${Math.max(it.w, 320)}px): a rule of the canvas hides it there (a @media rule?).`); continue }
      const f = join(out, `${it.id}.png`)
      await screenshot(send, f, box)
      shots.push(f)
    }
    // a system face (SFMono-Regular, Segoe UI, Menlo…) is the platform's own: nothing to load
    for (const f of r.missing ?? []) if (!isSystemFont(f.family)) r.problems.push(`Font not loaded, falling back: ${f.family} (in ${f.id}). Add its <link> in <head> or swap it.`)
    const errs = [...new Set(errors)]
    errs.forEach((e) => r.problems.push('Console: ' + e))
    // the source may sit beside the canvas as source.<ext>, shown whole in one Source piece only;
    // no other piece uses it or a crop of it, and no other picture file ships
    const dir = dirname(resolve(file)), pic = /\.(png|jpe?g|webp|gif|avif|heic|tiff?|bmp|mp4|mov|webm)$/i, own = /^source\.[a-z0-9]+$/i
    const html = readFileSync(resolve(file), 'utf8')
    // loop 3: logo.svg (reference only) and the icon files icons.json lists are not stray pictures;
    // any other SVG beside the canvas or in icons/ is
    const iconsJson = readJson(join(dir, 'icons', 'icons.json'))
    const listed = new Set((Array.isArray(iconsJson?.icons) ? iconsJson.icons : []).map((x) => (typeof x?.file === 'string' ? x.file.replace(/^\.\//, '') : null)).filter(Boolean))
    const extra = [
      ...readdirSync(dir).filter((n) => (pic.test(n) || (/\.svg$/i.test(n) && n !== 'logo.svg')) && !own.test(n)),
      ...(existsSync(join(dir, 'icons')) && statSync(join(dir, 'icons')).isDirectory() ? readdirSync(join(dir, 'icons')).filter((n) => (pic.test(n) || /\.svg$/i.test(n)) && !listed.has(`icons/${n}`)).map((n) => `icons/${n}`) : []),
    ]
    const kept = readdirSync(dir).filter((n) => own.test(n))
    const ignore = existsSync(join(dir, '.gitignore')) ? readFileSync(join(dir, '.gitignore'), 'utf8') : ''
    if (kept.length && !/source\.\*|source\./.test(ignore)) r.problems.push('Add a .gitignore beside the canvas with “source.*”: the source is someone else’s work, kept for comparison, never committed.')
    const logoSvg = existsSync(join(dir, 'logo.svg')) ? readFileSync(join(dir, 'logo.svg'), 'utf8') : null
    if (logoSvg !== null && !/^\s*\/?(logo\.svg|logo\.\*|\*\.svg)\s*$/m.test(ignore)) r.problems.push('Add “logo.svg” to the .gitignore beside the canvas: the logo is a trademark, kept for reference, never committed.')
    if (extra.length) r.problems.push('Picture files beside the canvas (' + extra.join(', ') + '): crops and other pictures stay in <tmp>; every picture in a piece is drawn.')
    const used = (t) => [...t.matchAll(/(?:src=|url\()\s*["']?([^"')\s>]+)|['"]([^'"\s]+\.(?:png|jpe?g|webp|gif|avif))['"]/gi)].map((m) => m[1] || m[2]).filter((u) => u && pic.test(u) && !/^(https?:|data:)/.test(u))
    for (const m of html.matchAll(/<template\b[^>]*\bid="([^"]+)"[^>]*\bdata-name="([^"]*)"[^>]*>([\s\S]*?)<\/template>/g)) {
      const refs = used(m[3]); if (!refs.length) continue
      if (!/^Source\b/i.test(m[2])) r.problems.push(m[1] + ' uses ' + refs.join(', ') + ': only the “Source · …” piece shows the source, whole; other pieces draw their pictures.')
    }
    for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) for (const u of used(m[1])) r.problems.push('A script loads ' + u + ': pieces draw their pictures; never crop the source.')
    if (r.app && !existsSync(join(dir, 'coverage.md'))) r.problems.push('The header has a Screens: line but there is no coverage.md beside the canvas: write the map with what was captured, what was skipped and why.')
    if (r.app && existsSync(join(dir, 'coverage.md')) && /\b(TODO|unvisited)\b/i.test(readFileSync(join(dir, 'coverage.md'), 'utf8'))) r.problems.push('coverage.md still has TODO or unvisited rows: visit them, or mark them skipped with a reason.')
    const covText = existsSync(join(dir, 'coverage.md')) ? readFileSync(join(dir, 'coverage.md'), 'utf8') : ''
    const cc = canvasChecks({ html, dir: show(dir), logoSvg, icons: iconsJson, coverage: covText })
    r.problems.push(...cc.problems)
    r.warnings.push(...cc.warnings)
    // T6: the run's own strings (labels, samples, titles, URL ids) and any email address never ship in
    // the canvas. P2-6: the email check runs always; an app capture (a Screens: line) must be checked
    // against its run, so without --run or an app digest beside it, check fails
    const cov = join(dir, 'coverage.md')
    const files = [{ name: 'index.html', text: html }, ...(existsSync(cov) ? [{ name: 'coverage.md', text: readFileSync(cov, 'utf8') }] : [])]
    r.problems.push(...leaks({ files, site: !!site && !r.app && publicRun(dirname(/** @type {string} */ (found.path))), ...(found.path ? accountStrings(dirname(found.path)) : {}) }))
    if (site && found.path) r.problems.push(...siteNameInPieces(html, String(readJson(join(dirname(found.path), 'app-digest.json'))?.site?.origin ?? '')))
    if (r.app && !found.path) r.problems.push('The header has a Screens: line (an app capture) but there is no run to check it against: run check again with --run <R> (the walk’s run folder), so the canvas is checked for the account’s names, text and ids.')
    if (digest) {
      const cov = join(dir, 'coverage.md')
      const a = audit({ html, digest, pairs: r.items, coverage: existsSync(cov) ? readFileSync(cov, 'utf8') : '' })
      r.problems.push(...a.problems)
      r.warnings.push(...a.warnings)
    }
    if (site) {
      // R-12 (A-07): the six-width pass. At each width the viewport is that wide (so vw resolves as on the
      // site) and so is each website piece's frame; page/check.js then only reads sizes and themes
      const ids = r.items.filter((/** @type {any} */ it) => it.site).map((/** @type {any} */ it) => it.id)
      const passes = []
      if (ids.length)
        for (const w of site.widths) {
          await viewport(send, w, 900)
          await go(send, events, url + '?check')
          await evaluate(send, `(() => { const ids = ${JSON.stringify(ids)}; for (const el of document.querySelectorAll('.tc-item')) if (ids.includes(el.dataset.id)) el.querySelector('.tc-frame').style.width = '${w}px'; window.__deepTasteSite = true; window.__deepTasteSitePass = ${w}; return true })()`)
          passes.push(await evaluate(send, CHECK))
        }
      const sw = siteWidthChecks(passes, site, drawnAs(covText))
      const sc = siteChecks({ html, coverage: covText, site })
      r.problems.push(...sc.problems, ...sw.problems)
      r.warnings.push(...sc.warnings, ...sw.warnings)
      // loop 5 U11 (R-14): held to the motion that was recorded; a run without the pass has nothing to hold to
      const mc = motionChecks({ html, coverage: covText, patterns: loadPatterns(readJson(/** @type {string} */ (found.path))?.site?.motion), vars: readTasteVars(html).light, helper: existsSync(join(dir, 'motion.js')) })
      r.problems.push(...mc.problems)
      r.warnings.push(...mc.warnings)
      const uc = unrecordedChecks(readJson(/** @type {string} */ (found.path))?.site, covText)
      r.problems.push(...uc.problems)
      r.warnings.push(...uc.warnings)
      // A-09: what is drawn, held to what was measured; a run from before 1.4.1 has no outlines, so nothing to hold
      const runDir = dirname(/** @type {string} */ (found.path))
      const bp = blueprintPages(runDir), items = blueprintItems(bp)
      if (items.size) {
        if (!existsSync(join(dir, 'blueprint.md'))) r.problems.push('No blueprint.md beside the canvas: run `node measure.mjs blueprint <taste/slug> --run <R>`; a builder needs the measured layout.')
        else if (readFileSync(join(dir, 'blueprint.md'), 'utf8') !== blueprintMarkdown(bp, String(readJson(join(runDir, 'app-digest.json'))?.site?.origin ?? ''))) r.problems.push('blueprint.md is not what this run measured (edited, from another run, or written by another version of deep-taste): write it again with `node measure.mjs blueprint <taste/slug> --run <R>`.')
        else if (!/blueprint\.md/.test(html)) r.problems.push('The canvas header does not name blueprint.md, so a builder will miss it: add “Blueprint: blueprint.md · measured layout of each page type; build from it” under Source:.')
        const at = (/** @type {number} */ w) => passes.find((/** @type {any} */ p) => p.width === w)?.pieces ?? []
        const ec = elementChecks(at(1440), items, at(375), swappedWeights(html))
        r.problems.push(...ec.problems)
        r.warnings.push(...ec.warnings, ...openingChecks(bp, [...at(1440), ...at(375)], covText))
      }
      // W7: the site's words, as the run kept them (element labels, type samples, page titles); never written anywhere
      const cp = copiedPhrases(html, accountStrings(runDir).labels, 8, runCopyGrams(runDir))
      r.problems.push(...cp.problems)
      if (!cp.ran) r.warnings.push('The copied-words check (W7) could not run: the run holds none of the site\'s text to compare against (no element label or type sample of 8 or more words, and no copy grams in any sweep.json). Read the canvas\'s copy against the site yourself: no run of 8 words may match.')
    }
    failed = r.problems.length > 0
    console.log(`${r.title} · ${r.items.length} items`)
    console.log(digest ? `Held to ${show(found.path)} (${digest.N} ${digest.theme ? digest.theme + ' ' : ''}screens${site ? `; the website part at ${site.widths.join(', ')}` : ''}).` : found.note)
    console.log(r.problems.length ? '\nFix:\n' + r.problems.map((p) => '- ' + p).join('\n') : '\nNo problems.')
    if (r.warnings.length) console.log('\nLook at:\n' + r.warnings.map((p) => '- ' + p).join('\n'))
    console.log('\nEach item alone at 1:1 (2x), to compare with the source:\n' + shots.join('\n'))
  })
  if (failed) process.exitCode = 1
}

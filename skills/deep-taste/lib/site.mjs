// @ts-check
// A live URL: desktop slices, state shots, the digest, then phone screens.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate, go, markRendered, screenshot, sleep, viewport, withPage } from './chrome.mjs'
import { digestMarkdown, quote } from './digest-format.mjs'
import { regionsSection } from './merge.mjs'
import { CONSENT, DIGEST, REGIONS, ROOTVARS, SETTLE, UNROLL } from './page.mjs'
import { consume, refusal } from './approve.mjs'
import { landedBar, urlBar } from './robots.mjs'
import { hoverShots, stateShots } from './states.mjs'
import { WINDOWED, sweep, sweepSummary } from './sweep.mjs'
import { diffMarkdown, digestsDiffer } from './themes.mjs'

/** @param {import('./chrome.mjs').Send} send @param {'light' | 'dark'} theme */
const scheme = (send, theme) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })

/**
 * @param {string} url
 * @param {string} out folder
 * @param {{ themes?: string[], states?: number, widths?: boolean, ok?: string | boolean }} [opts] themes: ['light'] or ['light', 'dark'] (default); states: how many actions to shoot (default 4);
 *   widths: loop 4 U3 (R-02), also measure the page at six widths (sweep.json and widths/<w>.png)
 */
export async function site(url, out, { themes = ['light', 'dark'], states = 4, widths = false, ok = undefined } = {}) {
  // A-09: robots.txt first; the user's one-time code passes it for a site that is theirs, or whose owner agreed
  const action = { cmd: 'site', label: '', sel: '', url }
  const barred = await urlBar(url)
  mkdirSync(out, { recursive: true })
  const approved = barred ? consume(out, ok, action) : null
  if (barred && !approved) throw refusal(out, action, barred, ok)
  await withPage(async (send, events) => {
    await viewport(send, 1440, 900)
    await scheme(send, 'light')
    await go(send, events, url)
    const landed = approved ? null : await landedBar(url, await evaluate(send, 'location.href'))
    if (landed) throw new Error(`${quote(url, 200)} led to another page. ${landed}`)
    await sleep(2500)
    const consent = await evaluate(send, CONSENT)
    if (consent) {
      await sleep(800)
      await evaluate(send, 'document.activeElement?.blur?.()') // a closed banner hands focus to the page: no stray ring in the shots
    }
    const windowed = !!(await evaluate(send, UNROLL))
    const height = await evaluate(send, SETTLE)
    const files = []
    const slices = Math.min(8, Math.ceil(height / 900))
    for (let i = 0; i < slices; i++) {
      const f = join(out, `desktop-${i + 1}.png`)
      await screenshot(send, f, { x: 0, y: i * 900, width: 1440, height: Math.min(900, height - i * 900) })
      files.push(f)
    }
    const hovers = await hoverShots(send, out, { count: states, states: true })
    const digest = await evaluate(send, DIGEST)
    await markRendered(send, digest.type) // F1: the face that actually drew each type row
    const lightVars = themes.includes('dark') ? await evaluate(send, ROOTVARS) : null // read-only: changes no output
    await evaluate(send, 'scrollTo(0, 0)')
    const lightRegions = await evaluate(send, REGIONS) // R-03: read-only; new keys, written after the old ones
    writeFileSync(join(out, 'digest.json'), JSON.stringify({ ...digest, ...lightRegions }, null, 2))
    const md = digestMarkdown(digest) + regionsSection(lightRegions, 'light') // DX P1-2: the regions and bars, as app-digest.md prints them
    writeFileSync(join(out, 'digest.md'), md)
    // focus, press, a field and disabled controls: after the digest, so they cannot change it
    const more = await stateShots(send, out)
    // loop 4 U3 (R-02): six widths, light only; 375 reloads as a phone, then the desktop comes back
    let sweepLines = []
    if (widths) {
      const sw = await sweep(send, { events, dir: out, unroll: true, original: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, userAgent: (on) => (on ? viewport(send, 375, 812, true, 2) : viewport(send, 1440, 900)) })
      writeFileSync(join(out, 'sweep.json'), JSON.stringify(sw, null, 2))
      sweepLines = sweepSummary(sw)
    }

    await viewport(send, 390, 844, true, 2)
    await go(send, events, url)
    await sleep(2500)
    await evaluate(send, UNROLL)
    const mh = await evaluate(send, SETTLE)
    for (let i = 0; i < Math.min(2, Math.ceil(mh / 844)); i++) {
      const f = join(out, `phone-${i + 1}.png`)
      await screenshot(send, f, { x: 0, y: i * 844, width: 390, height: Math.min(844, mh - i * 844) })
      files.push(f)
    }
    console.log(md)
    if (consent) console.log(consent.startsWith('declined: ') ? `\nDeclined a consent banner (clicked ${quote(consent.slice(10), 40)}) before capturing.` : '\nHid a consent banner with CSS before capturing (no decline button on a recognised cookie banner; nothing was clicked or accepted).')
    if (hovers.length) console.log('\nHover, before and after (element · its transition):\n' + hovers.join('\n'))
    console.log('\nFocus, press, fields and disabled controls:\n' + more.join('\n'))
    if (sweepLines.length) console.log('\n' + sweepLines.join('\n') + `\nSweep: ${join(out, 'sweep.json')}`)
    if (windowed) console.log('\n' + WINDOWED)
    console.log(`\nScreens (${height}px desktop page; ${slices} slices of 900px${height > slices * 900 ? ', rest not captured' : ''}):\n` + files.join('\n'))
    console.log(`Digest: ${join(out, 'digest.json')}`)

    if (!themes.includes('dark')) return
    // Dark last, so the light outputs above are exactly what they always were
    await viewport(send, 1440, 900)
    await scheme(send, 'dark')
    await go(send, events, url)
    await sleep(2500)
    if (await evaluate(send, CONSENT)) {
      await sleep(800)
      await evaluate(send, 'document.activeElement?.blur?.()')
    }
    await evaluate(send, UNROLL)
    const dh = await evaluate(send, SETTLE)
    const darkDigest = await evaluate(send, DIGEST)
    await markRendered(send, darkDigest.type) // F1
    const dark = { ...darkDigest, rootVars: await evaluate(send, ROOTVARS) }
    await evaluate(send, 'scrollTo(0, 0)') // SETTLE leaves the page scrolled; regions are read from the top, as in light
    const darkRegions = await evaluate(send, REGIONS) // R-03: per theme
    const light = { ...digest, rootVars: lightVars }
    if (!digestsDiffer(light, dark)) {
      console.log('\nno dark theme detected: the page looks the same under prefers-color-scheme: dark. A theme switched by a class or a script is not seen here; toggle it by hand, or use explore.mjs snap --theme dark after switching.')
      const stale = ['digest.dark.json', 'digest.dark.md', 'digest.diff.md'].filter((f) => existsSync(join(out, f)))
      if (stale.length) console.log(`${stale.join(', ')} in ${out} are from an earlier run and do not describe this page. Delete them, or use a fresh folder.`)
      return
    }
    writeFileSync(join(out, 'digest.dark.json'), JSON.stringify({ ...dark, ...darkRegions }, null, 2))
    writeFileSync(join(out, 'digest.dark.md'), digestMarkdown(dark) + regionsSection(darkRegions, 'dark'))
    const diff = diffMarkdown(light, dark)
    writeFileSync(join(out, 'digest.diff.md'), diff)
    const darkFiles = []
    for (let i = 0; i < Math.min(8, Math.ceil(dh / 900)); i++) {
      const f = join(out, `desktop-dark-${i + 1}.png`)
      await screenshot(send, f, { x: 0, y: i * 900, width: 1440, height: Math.min(900, dh - i * 900) })
      darkFiles.push(f)
    }
    console.log('\n' + diff)
    console.log(`Dark screens:\n${darkFiles.join('\n')}\nDark digest: ${join(out, 'digest.dark.json')} · what changes: ${join(out, 'digest.diff.md')}`)
  })
}

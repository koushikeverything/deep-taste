// @ts-check
// A live URL: desktop slices, state shots, the digest, then phone screens.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate, go, screenshot, sleep, viewport, withPage } from './chrome.mjs'
import { digestMarkdown } from './digest-format.mjs'
import { CONSENT, DIGEST, SETTLE } from './page.mjs'
import { hoverShots } from './states.mjs'

/** @param {string} url @param {string} out folder */
export async function site(url, out) {
  mkdirSync(out, { recursive: true })
  await withPage(async (send, events) => {
    await viewport(send, 1440, 900)
    await go(send, events, url)
    await sleep(2500)
    const consent = await evaluate(send, CONSENT)
    if (consent) {
      await sleep(800)
      await evaluate(send, 'document.activeElement?.blur?.()') // a closed banner hands focus to the page: no stray ring in the shots
    }
    const height = await evaluate(send, SETTLE)
    const files = []
    const slices = Math.min(8, Math.ceil(height / 900))
    for (let i = 0; i < slices; i++) {
      const f = join(out, `desktop-${i + 1}.png`)
      await screenshot(send, f, { x: 0, y: i * 900, width: 1440, height: Math.min(900, height - i * 900) })
      files.push(f)
    }
    const hovers = await hoverShots(send, out)
    const digest = await evaluate(send, DIGEST)
    writeFileSync(join(out, 'digest.json'), JSON.stringify(digest, null, 2))
    const md = digestMarkdown(digest)
    writeFileSync(join(out, 'digest.md'), md)

    await viewport(send, 390, 844, true, 2)
    await go(send, events, url)
    await sleep(2500)
    const mh = await evaluate(send, SETTLE)
    for (let i = 0; i < Math.min(2, Math.ceil(mh / 844)); i++) {
      const f = join(out, `phone-${i + 1}.png`)
      await screenshot(send, f, { x: 0, y: i * 844, width: 390, height: Math.min(844, mh - i * 844) })
      files.push(f)
    }
    console.log(md)
    if (consent) console.log(`\nClicked "${consent}" on a consent banner before capturing.`)
    if (hovers.length) console.log('\nHover, before and after (element · its transition):\n' + hovers.join('\n'))
    console.log(`\nScreens (${height}px desktop page; ${slices} slices of 900px${height > slices * 900 ? ', rest not captured' : ''}):\n` + files.join('\n'))
    console.log(`Digest: ${join(out, 'digest.json')}`)
  })
}
